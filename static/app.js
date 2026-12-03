(() => {
  "use strict";

  const state = {
    mode: "image", // "image" | "text" | "pdf"
    categories: [],
    enabledCategories: new Set(),
    style: "solid", // "solid" | "mosaic" | "blur"
    color: "#111827",
    mosaicSize: 12,
    blurStrength: 25,

    // Image state
    imageSessionId: null,
    imageFile: null,
    imageEl: null,
    imageWidth: 0,
    imageHeight: 0,
    imageBoxes: [],

    // PDF state
    pdfSessionId: null,
    pdfFile: null,
    pdfPageCount: 0,
    pdfPageIndex: 0,
    pdfPages: [], // [{page_index, width, height, detections}]
    pdfPageImages: new Map(), // page_index -> HTMLImageElement

    // Canvas editor state
    viewMode: "boxes", // "boxes" | "preview"
    drawMode: false,
    zoom: 1,
    hoveredBoxId: null,
    dragging: null, // {startX, startY, curX, curY}

    // Text state
    textMappings: [],
    excludedTextOriginals: new Set(),
  };

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  function showToast(msg, type = "info") {
    const container = $("toast-container");
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3200);
  }

  function setLoading(active, text = "正在本機分析敏感資訊...") {
    const overlay = $("loading-overlay");
    $("loading-text").textContent = text;
    overlay.classList.toggle("hidden", !active);
  }

  function getCategoryColor(catId) {
    const found = state.categories.find((c) => c.id === catId);
    return found ? found.color : "#38bdf8";
  }

  function getCustomKeywords() {
    const raw = $("custom-keywords-input").value || "";
    return raw
      .split(/[\n,，]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function getCurrentBoxes() {
    if (state.mode === "image") {
      return state.imageBoxes;
    }
    if (state.mode === "pdf" && state.pdfPages[state.pdfPageIndex]) {
      return state.pdfPages[state.pdfPageIndex].detections;
    }
    return [];
  }

  function getCurrentCanvasImage() {
    if (state.mode === "image") {
      return state.imageEl;
    }
    if (state.mode === "pdf") {
      return state.pdfPageImages.get(state.pdfPageIndex) || null;
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // Init & Categories
  // -------------------------------------------------------------------------
  async function init() {
    try {
      const res = await fetch("/api/categories");
      state.categories = await res.json();
      state.categories.forEach((c) => {
        if (c.default_enabled && c.id !== "MANUAL") {
          state.enabledCategories.add(c.id);
        }
      });
      renderCategories();
    } catch (err) {
      showToast("無法讀取類別設定：" + err.message, "error");
    }

    bindEvents();
    updateModeUI();
  }

  function renderCategories() {
    const container = $("category-list");
    container.innerHTML = "";
    state.categories
      .filter((c) => c.id !== "MANUAL")
      .forEach((cat) => {
        const label = document.createElement("label");
        label.className = "cat-item";

        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = state.enabledCategories.has(cat.id);
        cb.addEventListener("change", () => {
          if (cb.checked) {
            state.enabledCategories.add(cat.id);
          } else {
            state.enabledCategories.delete(cat.id);
          }
        });

        const dot = document.createElement("span");
        dot.className = "cat-dot";
        dot.style.background = cat.color;

        const txt = document.createElement("span");
        txt.textContent = cat.label;

        label.append(cb, dot, txt);
        container.appendChild(label);
      });
  }

  // -------------------------------------------------------------------------
  // Mode & UI Switching
  // -------------------------------------------------------------------------
  function switchMode(mode) {
    state.mode = mode;
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      const active = btn.dataset.mode === mode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    updateModeUI();
  }

  function updateModeUI() {
    const isText = state.mode === "text";
    $("canvas-workspace").classList.toggle("hidden", isText);
    $("text-workspace").classList.toggle("hidden", !isText);
    $("redaction-style-panel").classList.toggle("hidden", isText);
    $("detection-list-panel").classList.toggle("hidden", isText);

    if (!isText) {
      const hasImage = state.mode === "image" && Boolean(state.imageSessionId && state.imageEl);
      const hasPdf = state.mode === "pdf" && Boolean(state.pdfSessionId && state.pdfPages.length);
      const showEditor = hasImage || hasPdf;

      $("dropzone-image").classList.toggle("hidden", state.mode !== "image" || hasImage);
      $("dropzone-pdf").classList.toggle("hidden", state.mode !== "pdf" || hasPdf);
      $("editor-shell").classList.toggle("hidden", !showEditor);

      $("image-export-actions").classList.toggle("hidden", state.mode !== "image");
      $("pdf-export-actions").classList.toggle("hidden", state.mode !== "pdf");
      $("pdf-pager").classList.toggle("hidden", state.mode !== "pdf");

      if (showEditor) {
        fitCanvasToViewport();
        renderCanvas();
      }
      renderDetectionList();
    }
  }

  // -------------------------------------------------------------------------
  // Image Upload / Paste / Analyze / Export
  // -------------------------------------------------------------------------
  async function loadImageFile(file) {
    if (!file || !file.type.startsWith("image/")) {
      showToast("請選擇有效的圖片檔案", "error");
      return;
    }
    state.imageFile = file;
    switchMode("image");

    // Read into HTMLImageElement for instant canvas display
    const objectUrl = URL.createObjectURL(file);
    const imgEl = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = objectUrl;
    });
    URL.revokeObjectURL(objectUrl);

    state.imageEl = imgEl;
    state.imageWidth = imgEl.naturalWidth;
    state.imageHeight = imgEl.naturalHeight;

    await analyzeCurrentImage();
  }

  async function analyzeCurrentImage() {
    if (!state.imageFile) return;
    setLoading(true, "正在執行本機 OCR、敏感詞、人臉與條碼偵測...");
    try {
      const fd = new FormData();
      fd.append("file", state.imageFile);
      fd.append("categories", JSON.stringify(Array.from(state.enabledCategories)));
      fd.append("custom_keywords", JSON.stringify(getCustomKeywords()));

      const res = await fetch("/api/image/analyze", { method: "POST", body: fd });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "圖片解析失敗");
      }
      const data = await res.json();
      state.imageSessionId = data.session_id;
      state.imageWidth = data.width;
      state.imageHeight = data.height;
      state.imageBoxes = data.detections || [];

      updateModeUI();
      showToast(`偵測完成，共找到 ${state.imageBoxes.length} 處敏感資訊`, "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  }

  async function fetchRedactedImageBlob(format = "png") {
    if (!state.imageSessionId) throw new Error("尚未載入圖片");
    const res = await fetch("/api/image/redact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        session_id: state.imageSessionId,
        boxes: state.imageBoxes,
        style: state.style,
        color: state.color,
        blur_strength: state.blurStrength,
        mosaic_size: state.mosaicSize,
        output_format: format,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "輸出失敗");
    }
    return await res.blob();
  }

  async function copyRedactedImage() {
    try {
      if (navigator.clipboard && window.ClipboardItem) {
        // Passing a Promise<Blob> keeps clipboard gesture alive across async fetch
        const blobPromise = fetchRedactedImageBlob("png");
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blobPromise })]);
        showToast("已複製遮蔽後圖片，可直接 Ctrl+V 貼給 AI！", "success");
      } else {
        throw new Error("目前瀏覽器環境不支援寫入圖片至剪貼簿，請改用「下載 PNG」");
      }
    } catch (err) {
      showToast("剪貼簿寫入受限：" + err.message + "（可改點「下載 PNG」）", "error");
    }
  }

  async function downloadRedactedImage() {
    try {
      const blob = await fetchRedactedImageBlob("png");
      triggerBlobDownload(blob, "clean_image.png");
      showToast("已匯出無 EXIF 中繼資料的乾淨圖片", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  // -------------------------------------------------------------------------
  // PDF Upload / Page Navigation / Export
  // -------------------------------------------------------------------------
  async function loadPdfFile(file) {
    if (!file) return;
    state.pdfFile = file;
    switchMode("pdf");
    await analyzeCurrentPdf();
  }

  async function analyzeCurrentPdf() {
    if (!state.pdfFile) return;
    setLoading(true, "正在解析 PDF 各頁內容與敏感資訊...");
    try {
      const fd = new FormData();
      fd.append("file", state.pdfFile);
      fd.append("categories", JSON.stringify(Array.from(state.enabledCategories)));
      fd.append("custom_keywords", JSON.stringify(getCustomKeywords()));

      const res = await fetch("/api/pdf/analyze", { method: "POST", body: fd });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "PDF 解析失敗");
      }
      const data = await res.json();
      state.pdfSessionId = data.session_id;
      state.pdfPageCount = data.page_count;
      state.pdfPages = data.pages || [];
      state.pdfPageIndex = 0;
      state.pdfPageImages.clear();

      await loadPdfPageImage(0);
      updateModeUI();

      const totalHits = state.pdfPages.reduce((sum, p) => sum + (p.detections ? p.detections.length : 0), 0);
      showToast(`PDF 解析完成（共 ${state.pdfPageCount} 頁，找到 ${totalHits} 處敏感資訊）`, "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  }

  async function loadPdfPageImage(pageIndex) {
    if (!state.pdfSessionId) return null;
    if (state.pdfPageImages.has(pageIndex)) {
      return state.pdfPageImages.get(pageIndex);
    }
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = `/api/pdf/${state.pdfSessionId}/page/${pageIndex}?t=${Date.now()}`;
    });
    state.pdfPageImages.set(pageIndex, img);
    return img;
  }

  async function goToPdfPage(newIndex) {
    if (newIndex < 0 || newIndex >= state.pdfPageCount) return;
    state.pdfPageIndex = newIndex;
    await loadPdfPageImage(newIndex);
    updatePdfPager();
    fitCanvasToViewport();
    renderCanvas();
    renderDetectionList();
  }

  function updatePdfPager() {
    const pageInfo = state.pdfPages[state.pdfPageIndex];
    const hitCount = pageInfo ? pageInfo.detections.length : 0;
    $("pdf-page-indicator").textContent = `第 ${state.pdfPageIndex + 1} / ${state.pdfPageCount} 頁（本頁 ${hitCount} 處）`;
    $("btn-pdf-prev").disabled = state.pdfPageIndex <= 0;
    $("btn-pdf-next").disabled = state.pdfPageIndex >= state.pdfPageCount - 1;
  }

  async function downloadRedactedPdf() {
    if (!state.pdfSessionId) return;
    setLoading(true, "正在產生純影像光柵化 PDF（移除文字層與中繼資料）...");
    try {
      const pagesPayload = {};
      state.pdfPages.forEach((p) => {
        pagesPayload[p.page_index] = p.detections || [];
      });
      const res = await fetch("/api/pdf/redact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: state.pdfSessionId,
          pages: pagesPayload,
          style: state.style,
          color: state.color,
          blur_strength: state.blurStrength,
          mosaic_size: state.mosaicSize,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "PDF 匯出失敗");
      }
      const blob = await res.blob();
      triggerBlobDownload(blob, "clean_document.pdf");
      showToast("已匯出乾淨 PDF（無隱藏文字層與中繼資料）", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // -------------------------------------------------------------------------
  // Canvas Rendering & Interactive Editing
  // -------------------------------------------------------------------------
  function fitCanvasToViewport() {
    const img = getCurrentCanvasImage();
    if (!img) return;
    const viewport = $("canvas-viewport");
    const availW = Math.max(200, viewport.clientWidth - 40);
    const availH = Math.max(200, viewport.clientHeight - 40);
    const scale = Math.min(1.5, availW / img.naturalWidth, availH / img.naturalHeight);
    state.zoom = Math.max(0.15, Math.round(scale * 100) / 100);
    $("zoom-label").textContent = `${Math.round(state.zoom * 100)}%`;
  }

  function renderCanvas() {
    const canvas = $("editor-canvas");
    const ctx = canvas.getContext("2d");
    const img = getCurrentCanvasImage();
    if (!img) return;

    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    canvas.style.width = `${Math.round(w * state.zoom)}px`;
    canvas.style.height = `${Math.round(h * state.zoom)}px`;

    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    const boxes = getCurrentBoxes();

    if (state.viewMode === "preview") {
      renderRedactedPreview(ctx, img, boxes);
    } else {
      renderDetectionOverlays(ctx, boxes);
    }

    if (state.dragging) {
      const { startX, startY, curX, curY } = state.dragging;
      const rx = Math.min(startX, curX);
      const ry = Math.min(startY, curY);
      const rw = Math.abs(curX - startX);
      const rh = Math.abs(curY - startY);
      ctx.save();
      ctx.strokeStyle = "#f43f5e";
      ctx.lineWidth = Math.max(2, 2 / state.zoom);
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.fillStyle = "rgba(244, 63, 94, 0.2)";
      ctx.fillRect(rx, ry, rw, rh);
      ctx.restore();
    }

    if (state.mode === "pdf") {
      updatePdfPager();
    }
  }

  function renderDetectionOverlays(ctx, boxes) {
    const lw = Math.max(2, 2 / state.zoom);
    const fontSize = Math.max(12, Math.round(13 / state.zoom));
    ctx.font = `bold ${fontSize}px sans-serif`;

    boxes.forEach((box) => {
      const [x1, y1, x2, y2] = box.bbox;
      const bw = x2 - x1;
      const bh = y2 - y1;
      const color = getCategoryColor(box.category);
      const isHovered = state.hoveredBoxId === box.id;

      ctx.save();
      if (box.enabled) {
        ctx.fillStyle = color + (isHovered ? "55" : "33");
        ctx.fillRect(x1, y1, bw, bh);
        ctx.strokeStyle = color;
        ctx.lineWidth = isHovered ? lw * 1.8 : lw;
        ctx.strokeRect(x1, y1, bw, bh);
      } else {
        ctx.strokeStyle = "rgba(148, 163, 184, 0.75)";
        ctx.lineWidth = lw;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(x1, y1, bw, bh);
      }

      // Label tag
      const tagText = box.enabled ? box.label : `${box.label} (略過)`;
      const textW = ctx.measureText(tagText).width;
      const tagH = fontSize + 6;
      const tagY = y1 - tagH >= 0 ? y1 - tagH : y1;
      ctx.fillStyle = box.enabled ? color : "#64748b";
      ctx.fillRect(x1, tagY, textW + 10, tagH);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(tagText, x1 + 5, tagY + fontSize);
      ctx.restore();
    });
  }

  function renderRedactedPreview(ctx, img, boxes) {
    const enabled = boxes.filter((b) => b.enabled);
    if (!enabled.length) return;

    enabled.forEach((box) => {
      const [x1, y1, x2, y2] = box.bbox;
      const bw = Math.max(1, x2 - x1);
      const bh = Math.max(1, y2 - y1);

      if (state.style === "solid") {
        ctx.fillStyle = state.color;
        ctx.fillRect(x1, y1, bw, bh);
      } else if (state.style === "mosaic") {
        const block = Math.max(4, state.mosaicSize);
        const sw = Math.max(1, Math.floor(bw / block));
        const sh = Math.max(1, Math.floor(bh / block));
        const tmp = document.createElement("canvas");
        tmp.width = sw;
        tmp.height = sh;
        const tctx = tmp.getContext("2d");
        tctx.drawImage(img, x1, y1, bw, bh, 0, 0, sw, sh);
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(tmp, 0, 0, sw, sh, x1, y1, bw, bh);
        ctx.restore();
      } else {
        // Blur preview
        ctx.save();
        ctx.beginPath();
        ctx.rect(x1, y1, bw, bh);
        ctx.clip();
        ctx.filter = `blur(${Math.max(4, Math.round(state.blurStrength / 2))}px)`;
        ctx.drawImage(img, 0, 0);
        ctx.restore();
      }
    });
  }

  function renderDetectionList() {
    const container = $("detection-list");
    const boxes = getCurrentBoxes();
    $("det-count").textContent = String(boxes.length);

    if (!boxes.length) {
      container.innerHTML = '<div class="empty-hint">目前沒有偵測到敏感區域；可在畫布拖曳新增手動框。</div>';
      return;
    }

    container.innerHTML = "";
    boxes.forEach((box) => {
      const row = document.createElement("div");
      row.className = "det-item" + (box.enabled ? "" : " disabled");

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = box.enabled;
      cb.addEventListener("change", () => {
        box.enabled = cb.checked;
        row.classList.toggle("disabled", !box.enabled);
        renderCanvas();
      });

      const dot = document.createElement("span");
      dot.className = "cat-dot";
      dot.style.background = getCategoryColor(box.category);

      const info = document.createElement("div");
      info.className = "det-info";

      const tag = document.createElement("div");
      tag.className = "det-tag";
      tag.textContent = box.label;

      const val = document.createElement("div");
      val.className = "det-val";
      val.textContent = box.text || `[${box.bbox.join(", ")}]`;
      val.title = val.textContent;

      info.append(tag, val);
      row.append(cb, dot, info);

      if (box.source === "manual") {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "det-del";
        delBtn.textContent = "✕";
        delBtn.title = "刪除此手動框";
        delBtn.addEventListener("click", () => {
          const list = getCurrentBoxes();
          const idx = list.findIndex((b) => b.id === box.id);
          if (idx >= 0) list.splice(idx, 1);
          renderDetectionList();
          renderCanvas();
        });
        row.appendChild(delBtn);
      }

      row.addEventListener("mouseenter", () => {
        state.hoveredBoxId = box.id;
        renderCanvas();
      });
      row.addEventListener("mouseleave", () => {
        state.hoveredBoxId = null;
        renderCanvas();
      });

      container.appendChild(row);
    });
  }

  function canvasCoordsFromEvent(ev) {
    const canvas = $("editor-canvas");
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: Math.max(0, Math.min(canvas.width, Math.round((ev.clientX - rect.left) * scaleX))),
      y: Math.max(0, Math.min(canvas.height, Math.round((ev.clientY - rect.top) * scaleY))),
    };
  }

  function findBoxAt(x, y) {
    const boxes = getCurrentBoxes();
    for (let i = boxes.length - 1; i >= 0; i--) {
      const [x1, y1, x2, y2] = boxes[i].bbox;
      if (x >= x1 && x <= x2 && y >= y1 && y <= y2) {
        return boxes[i];
      }
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // Text Redact & Restore
  // -------------------------------------------------------------------------
  async function runTextRedact() {
    const text = $("text-source").value;
    if (!text.trim()) {
      $("text-redacted").value = "";
      state.textMappings = [];
      renderTextMappings();
      return;
    }
    try {
      const res = await fetch("/api/text/redact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          categories: Array.from(state.enabledCategories),
          custom_keywords: getCustomKeywords(),
          excluded_originals: Array.from(state.excludedTextOriginals),
        }),
      });
      if (!res.ok) throw new Error("文字去敏失敗");
      const data = await res.json();
      $("text-redacted").value = data.redacted_text;
      state.textMappings = data.mappings || [];
      renderTextMappings();
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  function renderTextMappings() {
    const list = $("mapping-list");
    const summary = $("mapping-summary");
    list.innerHTML = "";

    const activeCount = state.textMappings.length;
    if (activeCount === 0 && state.excludedTextOriginals.size === 0) {
      summary.textContent = "尚未偵測到敏感資訊";
      return;
    }
    summary.textContent = `已替換 ${activeCount} 組敏感資料`;

    state.textMappings.forEach((m) => {
      const chip = document.createElement("div");
      chip.className = "mapping-chip";

      const dot = document.createElement("span");
      dot.className = "cat-dot";
      dot.style.background = getCategoryColor(m.category);

      const ph = document.createElement("span");
      ph.className = "mapping-ph";
      ph.textContent = m.placeholder;

      const arrow = document.createElement("span");
      arrow.textContent = "⇄";

      const orig = document.createElement("span");
      orig.textContent = `${m.original} (${m.count})`;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mapping-toggle";
      btn.textContent = "略過";
      btn.addEventListener("click", () => {
        state.excludedTextOriginals.add(m.original.trim());
        runTextRedact();
      });

      chip.append(dot, ph, arrow, orig, btn);
      list.appendChild(chip);
    });

    state.excludedTextOriginals.forEach((origStr) => {
      const chip = document.createElement("div");
      chip.className = "mapping-chip excluded";

      const txt = document.createElement("span");
      txt.textContent = `已略過：${origStr}`;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mapping-toggle";
      btn.textContent = "恢復遮蔽";
      btn.addEventListener("click", () => {
        state.excludedTextOriginals.delete(origStr);
        runTextRedact();
      });

      chip.append(txt, btn);
      list.appendChild(chip);
    });
  }

  async function runTextRestore() {
    const aiText = $("text-ai-reply").value;
    if (!aiText.trim()) return;
    try {
      const res = await fetch("/api/text/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: aiText,
          mappings: state.textMappings,
        }),
      });
      if (!res.ok) throw new Error("還原失敗");
      const data = await res.json();
      $("text-restored").value = data.restored_text || "";
      showToast("已還原 AI 回覆內容", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  // -------------------------------------------------------------------------
  // Event Binding & Global Paste / Drag-Drop
  // -------------------------------------------------------------------------
  function bindEvents() {
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchMode(btn.dataset.mode));
    });

    $("btn-cat-all").addEventListener("click", () => {
      state.categories.forEach((c) => {
        if (c.id !== "MANUAL") state.enabledCategories.add(c.id);
      });
      renderCategories();
    });

    $("btn-cat-none").addEventListener("click", () => {
      state.enabledCategories.clear();
      renderCategories();
    });

    $("btn-reanalyze").addEventListener("click", () => {
      if (state.mode === "image" && state.imageFile) {
        analyzeCurrentImage();
      } else if (state.mode === "pdf" && state.pdfFile) {
        analyzeCurrentPdf();
      } else if (state.mode === "text") {
        runTextRedact();
      } else {
        showToast("已更新偵測設定", "info");
      }
    });

    // Redaction style controls
    document.querySelectorAll(".pill-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.style = btn.dataset.style;
        document.querySelectorAll(".pill-btn").forEach((b) => b.classList.toggle("active", b === btn));
        $("style-opt-solid").classList.toggle("hidden", state.style !== "solid");
        $("style-opt-mosaic").classList.toggle("hidden", state.style !== "mosaic");
        $("style-opt-blur").classList.toggle("hidden", state.style !== "blur");
        renderCanvas();
      });
    });

    document.querySelectorAll(".swatch").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.color = btn.dataset.color;
        document.querySelectorAll(".swatch").forEach((b) => b.classList.toggle("active", b === btn));
        renderCanvas();
      });
    });

    $("mosaic-slider").addEventListener("input", (e) => {
      state.mosaicSize = Number(e.target.value);
      $("mosaic-val").textContent = String(state.mosaicSize);
      renderCanvas();
    });

    $("blur-slider").addEventListener("input", (e) => {
      state.blurStrength = Number(e.target.value);
      $("blur-val").textContent = String(state.blurStrength);
      renderCanvas();
    });

    $("btn-box-all").addEventListener("click", () => {
      getCurrentBoxes().forEach((b) => (b.enabled = true));
      renderDetectionList();
      renderCanvas();
    });

    $("btn-box-none").addEventListener("click", () => {
      getCurrentBoxes().forEach((b) => (b.enabled = false));
      renderDetectionList();
      renderCanvas();
    });

    // File inputs
    $("image-file-input").addEventListener("change", (e) => {
      if (e.target.files[0]) loadImageFile(e.target.files[0]);
      e.target.value = "";
    });
    $("image-file-replace").addEventListener("change", (e) => {
      if (e.target.files[0]) loadImageFile(e.target.files[0]);
      e.target.value = "";
    });
    $("pdf-file-input").addEventListener("change", (e) => {
      if (e.target.files[0]) loadPdfFile(e.target.files[0]);
      e.target.value = "";
    });
    $("pdf-file-replace").addEventListener("change", (e) => {
      if (e.target.files[0]) loadPdfFile(e.target.files[0]);
      e.target.value = "";
    });

    // Drag & drop on dropzones and canvas workspace
    const handleDroppedFile = (file) => {
      if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
        loadPdfFile(file);
      } else {
        loadImageFile(file);
      }
    };
    setupDropzone($("dropzone-image"), handleDroppedFile);
    setupDropzone($("dropzone-pdf"), handleDroppedFile);
    setupDropzone($("canvas-workspace"), handleDroppedFile);

    // Editor toolbar
    $("btn-view-boxes").addEventListener("click", () => {
      state.viewMode = "boxes";
      $("btn-view-boxes").classList.add("active");
      $("btn-view-preview").classList.remove("active");
      renderCanvas();
    });
    $("btn-view-preview").addEventListener("click", () => {
      state.viewMode = "preview";
      $("btn-view-preview").classList.add("active");
      $("btn-view-boxes").classList.remove("active");
      renderCanvas();
    });
    $("btn-draw-mode").addEventListener("click", () => {
      state.drawMode = !state.drawMode;
      $("btn-draw-mode").classList.toggle("active", state.drawMode);
    });
    $("btn-undo-manual").addEventListener("click", () => {
      const boxes = getCurrentBoxes();
      for (let i = boxes.length - 1; i >= 0; i--) {
        if (boxes[i].source === "manual") {
          boxes.splice(i, 1);
          renderDetectionList();
          renderCanvas();
          return;
        }
      }
      showToast("沒有可復原的手動框", "info");
    });

    $("btn-zoom-in").addEventListener("click", () => {
      state.zoom = Math.min(3, Math.round((state.zoom + 0.15) * 100) / 100);
      $("zoom-label").textContent = `${Math.round(state.zoom * 100)}%`;
      renderCanvas();
    });
    $("btn-zoom-out").addEventListener("click", () => {
      state.zoom = Math.max(0.15, Math.round((state.zoom - 0.15) * 100) / 100);
      $("zoom-label").textContent = `${Math.round(state.zoom * 100)}%`;
      renderCanvas();
    });
    $("btn-zoom-fit").addEventListener("click", () => {
      fitCanvasToViewport();
      renderCanvas();
    });

    $("btn-copy-image").addEventListener("click", copyRedactedImage);
    $("btn-download-image").addEventListener("click", downloadRedactedImage);
    $("btn-download-pdf").addEventListener("click", downloadRedactedPdf);

    $("btn-pdf-prev").addEventListener("click", () => goToPdfPage(state.pdfPageIndex - 1));
    $("btn-pdf-next").addEventListener("click", () => goToPdfPage(state.pdfPageIndex + 1));

    // Canvas mouse interactions (click existing box to toggle, drag to draw manual box)
    const canvas = $("editor-canvas");
    canvas.addEventListener("mousedown", (ev) => {
      if (ev.button !== 0) return;
      const pt = canvasCoordsFromEvent(ev);
      const hit = !state.drawMode ? findBoxAt(pt.x, pt.y) : null;
      state.dragging = {
        startX: pt.x,
        startY: pt.y,
        curX: pt.x,
        curY: pt.y,
        hitBox: hit,
        moved: false,
      };
    });

    window.addEventListener("mousemove", (ev) => {
      if (!state.dragging) return;
      const pt = canvasCoordsFromEvent(ev);
      if (Math.abs(pt.x - state.dragging.startX) > 4 || Math.abs(pt.y - state.dragging.startY) > 4) {
        state.dragging.moved = true;
      }
      state.dragging.curX = pt.x;
      state.dragging.curY = pt.y;
      renderCanvas();
    });

    window.addEventListener("mouseup", () => {
      if (!state.dragging) return;
      const d = state.dragging;
      state.dragging = null;

      if (!d.moved && d.hitBox) {
        d.hitBox.enabled = !d.hitBox.enabled;
        renderDetectionList();
        renderCanvas();
        return;
      }

      const x1 = Math.min(d.startX, d.curX);
      const y1 = Math.min(d.startY, d.curY);
      const x2 = Math.max(d.startX, d.curX);
      const y2 = Math.max(d.startY, d.curY);
      if (x2 - x1 >= 8 && y2 - y1 >= 8) {
        const boxes = getCurrentBoxes();
        boxes.push({
          id: "man_" + Math.random().toString(36).slice(2, 10),
          category: "MANUAL",
          label: "手動標記",
          text: `手動區域 (${x2 - x1}×${y2 - y1})`,
          bbox: [x1, y1, x2, y2],
          confidence: 1.0,
          source: "manual",
          enabled: true,
        });
        renderDetectionList();
      }
      renderCanvas();
    });

    // Text mode controls
    $("btn-text-redact").addEventListener("click", () => {
      state.excludedTextOriginals.clear();
      runTextRedact();
    });

    $("btn-text-sample").addEventListener("click", () => {
      $("text-source").value =
        "申請人姓名：陳志明，身分證字號：A123456789，出生日期：1990/05/12。\n" +
        "聯絡手機：0912-345-678，Email：ming.chen@example.com\n" +
        "通訊地址：台北市信義區松仁路100號12樓\n" +
        "備註：請王小美小姐協助確認 API Key sk-proj-abc12345678901234567890 與主機 192.168.10.25 連線設定。";
      state.excludedTextOriginals.clear();
      runTextRedact();
    });

    $("btn-copy-redacted-text").addEventListener("click", async () => {
      const val = $("text-redacted").value;
      if (!val) return;
      await navigator.clipboard.writeText(val);
      showToast("已複製去敏後文字，可直接貼給 AI！", "success");
    });

    $("btn-restore-text").addEventListener("click", runTextRestore);
    $("btn-copy-restored-text").addEventListener("click", async () => {
      const val = $("text-restored").value;
      if (!val) return;
      await navigator.clipboard.writeText(val);
      showToast("已複製還原後的完整回覆", "success");
    });

    // Clear all sessions & UI
    $("btn-clear-all").addEventListener("click", async () => {
      await fetch("/api/session/clear", { method: "POST" }).catch(() => {});
      state.imageSessionId = null;
      state.imageFile = null;
      state.imageEl = null;
      state.imageBoxes = [];
      state.pdfSessionId = null;
      state.pdfFile = null;
      state.pdfPages = [];
      state.pdfPageImages.clear();
      $("text-source").value = "";
      $("text-redacted").value = "";
      $("text-ai-reply").value = "";
      $("text-restored").value = "";
      state.textMappings = [];
      state.excludedTextOriginals.clear();
      renderTextMappings();
      updateModeUI();
      showToast("已清除所有暫存資料", "success");
    });

    // Shutdown local server and exit start.bat
    $("btn-shutdown").addEventListener("click", async () => {
      try {
        await fetch("/api/shutdown", { method: "POST" });
      } catch (_err) {
        // Ignore connection drop if server exits immediately
      }
      const overlay = document.createElement("div");
      overlay.className = "shutdown-overlay";
      const card = document.createElement("div");
      card.className = "shutdown-card";
      const h3 = document.createElement("h3");
      h3.textContent = "Clean My Data 已安全關閉";
      const p = document.createElement("p");
      p.textContent = "所有記憶體暫存已清除，本機服務與命令視窗已結束，您現在可以關閉此分頁。";
      card.append(h3, p);
      overlay.appendChild(card);
      document.body.appendChild(overlay);
      window.close();
    });

    // Global Ctrl+V clipboard paste handler (Image or Text)
    window.addEventListener("paste", (ev) => {
      const activeTag = (document.activeElement && document.activeElement.tagName) || "";
      const isTypingInInput = activeTag === "TEXTAREA" || activeTag === "INPUT";
      const cd = ev.clipboardData;
      if (!cd) return;

      // 1. Check clipboard image items first
      if (cd.items) {
        for (const item of cd.items) {
          if (item.type && item.type.startsWith("image/")) {
            const file = item.getAsFile();
            if (file) {
              ev.preventDefault();
              loadImageFile(file);
              return;
            }
          }
        }
      }

      // 2. If user pastes plain text when not focused inside an input/textarea, switch to Text mode
      if (!isTypingInInput) {
        const pastedText = cd.getData("text/plain");
        if (pastedText && pastedText.trim()) {
          ev.preventDefault();
          switchMode("text");
          $("text-source").value = pastedText;
          state.excludedTextOriginals.clear();
          runTextRedact();
        }
      }
    });
  }

  function setupDropzone(el, onFile) {
    ["dragenter", "dragover"].forEach((evt) => {
      el.addEventListener(evt, (e) => {
        e.preventDefault();
        el.classList.add("drag-over");
      });
    });
    ["dragleave", "drop"].forEach((evt) => {
      el.addEventListener(evt, (e) => {
        e.preventDefault();
        el.classList.remove("drag-over");
      });
    });
    el.addEventListener("drop", (e) => {
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) onFile(file);
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
