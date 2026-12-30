/** Touch-first manual image redaction editor with EXIF-free PNG export and Web Share. */
import { styleRiskWarning } from "./audit.js";
import { clampBox, redactBuffer } from "./pixels.js";
import { detectVisualPii } from "./visual.js";
import { deduplicateBoxes } from "./visual_math.js";

const MAX_SIDE = 2400; // Keep well under iOS Safari canvas memory limits.
const TAP_THRESHOLD_CSS_PX = 10;
const HIT_TOLERANCE_CSS_PX = 8;
const MIN_BOX_IMAGE_PX = 8;
const DEFAULT_HINT = "用手指在圖片上拖曳框選要遮蔽的區域；點一下現有的框可刪除。";

export function initImageEditor(showToast, getUiLang = () => "zh") {
  const fileInput = document.getElementById("file-input");
  const imgEmpty = document.getElementById("img-empty");
  const imgWork = document.getElementById("img-work");
  const canvas = document.getElementById("editor");
  const ctx = canvas.getContext("2d");
  const hint = document.getElementById("img-hint");

  const btnUndo = document.getElementById("btn-undo");
  const btnClearBoxes = document.getElementById("btn-clear-boxes");
  const btnPreview = document.getElementById("btn-preview");
  const btnDetectVisual = document.getElementById("btn-detect-visual");
  const btnExport = document.getElementById("btn-export");
  const btnDownload = document.getElementById("btn-download");
  const btnNewImage = document.getElementById("btn-new-image");
  const btnPasteImage = document.getElementById("btn-paste-image");
  const imgPasteZone = document.getElementById("img-paste-zone");
  const styleWarnEl = document.getElementById("img-style-warn");

  const styleBtns = [...document.querySelectorAll("[data-style]")];
  const formatBtns = [...document.querySelectorAll("[data-format]")];
  const swatches = [...document.querySelectorAll(".swatch")];
  const optSolid = document.getElementById("opt-solid");
  const optMosaic = document.getElementById("opt-mosaic");
  const optBlur = document.getElementById("opt-blur");
  const mosaicRange = document.getElementById("mosaic-range");
  const mosaicVal = document.getElementById("mosaic-val");
  const blurRange = document.getElementById("blur-range");
  const blurVal = document.getElementById("blur-val");

  let baseCanvas = null;
  let baseCtx = null;
  let boxes = [];
  let previewMode = false;
  let exportFormat = "jpeg";

  const JPEG_QUALITY = 0.88;

  function setExportFormat(fmt) {
    exportFormat = fmt === "png" ? "png" : "jpeg";
    formatBtns.forEach((b) => b.classList.toggle("active", b.dataset.format === exportFormat));
    const en = getUiLang() === "en";
    btnDownload.textContent = exportFormat === "png" ? (en ? "Download PNG" : "下載 PNG") : en ? "Download JPG" : "下載 JPG";
  }

  function updateStyleWarning() {
    if (!styleWarnEl) return;
    const msg = styleRiskWarning(styleOpts.style, getUiLang());
    if (msg) {
      styleWarnEl.textContent = `⚠ ${msg}`;
      styleWarnEl.classList.remove("hidden");
    } else {
      styleWarnEl.classList.add("hidden");
    }
  }

  const styleOpts = {
    style: "solid",
    color: "#111827",
    mosaicSize: Number(mosaicRange.value) || 16,
    blurStrength: Number(blurRange.value) || 30,
  };

  let activePointerId = null;
  let dragStartCss = null;
  let dragStartImg = null;
  let dragCurrentImg = null;
  let maxTravelCss = 0;

  function updateHint() {
    if (boxes.length > 0) {
      hint.textContent = `目前已框選 ${boxes.length} 個區域；拖曳可新增，點一下現有的框可刪除。`;
    } else {
      hint.textContent = DEFAULT_HINT;
    }
  }

  function render() {
    if (!baseCanvas || !baseCtx) return;
    const w = baseCanvas.width;
    const h = baseCanvas.height;

    if (previewMode) {
      const imgData = baseCtx.getImageData(0, 0, w, h);
      if (boxes.length > 0) {
        redactBuffer(imgData, boxes, styleOpts);
      }
      ctx.putImageData(imgData, 0, 0);
    } else {
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(baseCanvas, 0, 0);
      const scaleHint = Math.max(1, Math.round(Math.max(w, h) / 450));
      for (const b of boxes) {
        const cb = clampBox(b, w, h);
        const bw = cb.x2 - cb.x1;
        const bh = cb.y2 - cb.y1;
        ctx.fillStyle = "rgba(239, 68, 68, 0.28)";
        ctx.fillRect(cb.x1, cb.y1, bw, bh);
        ctx.save();
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 2 * scaleHint;
        ctx.setLineDash([6 * scaleHint, 4 * scaleHint]);
        ctx.strokeRect(cb.x1, cb.y1, bw, bh);
        ctx.restore();
      }
    }

    if (dragStartImg && dragCurrentImg && maxTravelCss >= TAP_THRESHOLD_CSS_PX) {
      const scaleHint = Math.max(1, Math.round(Math.max(w, h) / 450));
      const x = Math.min(dragStartImg.x, dragCurrentImg.x);
      const y = Math.min(dragStartImg.y, dragCurrentImg.y);
      const bw = Math.abs(dragCurrentImg.x - dragStartImg.x);
      const bh = Math.abs(dragCurrentImg.y - dragStartImg.y);
      ctx.save();
      ctx.fillStyle = "rgba(56, 189, 248, 0.22)";
      ctx.fillRect(x, y, bw, bh);
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2 * scaleHint;
      ctx.setLineDash([6 * scaleHint, 4 * scaleHint]);
      ctx.strokeRect(x, y, bw, bh);
      ctx.restore();
    }

    updateHint();
  }

  function cssToImg(ev) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (ev.clientX - rect.left) * scaleX,
      y: (ev.clientY - rect.top) * scaleY,
      scaleX,
      scaleY,
    };
  }

  async function decodeImage(file) {
    if (typeof createImageBitmap === "function") {
      try {
        const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
        return {
          width: bitmap.width,
          height: bitmap.height,
          draw: (c, w, h) => c.drawImage(bitmap, 0, 0, w, h),
          cleanup: () => bitmap.close(),
        };
      } catch {
        // Fallback for browsers rejecting the options object or format.
      }
    }
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("無法載入圖片"));
        el.src = url;
      });
      return {
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (c, w, h) => c.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(url),
      };
    } catch (err) {
      URL.revokeObjectURL(url);
      throw err;
    }
  }

  async function loadImageFile(file) {
    if (!file || !file.type.startsWith("image/")) {
      showToast("請選擇有效的圖片檔案", "err");
      return;
    }
    let decoded;
    try {
      decoded = await decodeImage(file);
      const longest = Math.max(decoded.width, decoded.height);
      const ratio = longest > MAX_SIDE ? MAX_SIDE / longest : 1;
      const w = Math.max(1, Math.round(decoded.width * ratio));
      const h = Math.max(1, Math.round(decoded.height * ratio));

      const off = document.createElement("canvas");
      off.width = w;
      off.height = h;
      const offCtx = off.getContext("2d", { willReadFrequently: true });
      offCtx.fillStyle = "#ffffff";
      offCtx.fillRect(0, 0, w, h);
      decoded.draw(offCtx, w, h);

      baseCanvas = off;
      baseCtx = offCtx;
      canvas.width = w;
      canvas.height = h;
      boxes = [];
      previewMode = false;
      setExportFormat(file.type === "image/png" ? "png" : "jpeg");
      btnPreview.setAttribute("aria-pressed", "false");
      btnPreview.textContent = "預覽結果";

      imgEmpty.classList.add("hidden");
      imgWork.classList.remove("hidden");
      render();

      if (ratio < 1) {
        showToast(`圖片已自動縮放至 ${w}×${h} 以維持手機流暢度`, "ok");
      }
    } catch (err) {
      showToast(`無法讀取圖片：${err?.message || err}`, "err");
    } finally {
      decoded?.cleanup();
    }
  }

  function resetEditor() {
    baseCanvas = null;
    baseCtx = null;
    boxes = [];
    previewMode = false;
    activePointerId = null;
    dragStartCss = null;
    dragStartImg = null;
    dragCurrentImg = null;
    maxTravelCss = 0;
    fileInput.value = "";
    canvas.width = 0;
    canvas.height = 0;
    btnPreview.setAttribute("aria-pressed", "false");
    btnPreview.textContent = "預覽結果";
    imgWork.classList.add("hidden");
    imgEmpty.classList.remove("hidden");
    updateHint();
  }

  function exportMeta() {
    if (exportFormat === "png") {
      return { mime: "image/png", filename: "clean-redacted.png", label: "PNG", quality: undefined };
    }
    return { mime: "image/jpeg", filename: "clean-redacted.jpg", label: "JPG", quality: JPEG_QUALITY };
  }

  function renderRedactedBlob() {
    if (!baseCanvas || !baseCtx) return Promise.resolve(null);
    const w = baseCanvas.width;
    const h = baseCanvas.height;
    const temp = document.createElement("canvas");
    temp.width = w;
    temp.height = h;
    const tctx = temp.getContext("2d");
    const imgData = baseCtx.getImageData(0, 0, w, h);
    if (boxes.length > 0) {
      redactBuffer(imgData, boxes, styleOpts);
    }
    tctx.putImageData(imgData, 0, 0);
    const { mime, quality } = exportMeta();
    return new Promise((resolve) => temp.toBlob((blob) => resolve(blob), mime, quality));
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  // Pointer events (touch + mouse unified)
  canvas.addEventListener("pointerdown", (ev) => {
    if (!baseCanvas || !ev.isPrimary || activePointerId !== null) return;
    ev.preventDefault();
    activePointerId = ev.pointerId;
    try {
      canvas.setPointerCapture(ev.pointerId);
    } catch {
      // Ignore synthetic events without active pointer id.
    }
    const p = cssToImg(ev);
    dragStartCss = { x: ev.clientX, y: ev.clientY };
    dragStartImg = { x: p.x, y: p.y };
    dragCurrentImg = { x: p.x, y: p.y };
    maxTravelCss = 0;
  });

  canvas.addEventListener("pointermove", (ev) => {
    if (ev.pointerId !== activePointerId || !dragStartCss || !baseCanvas) return;
    ev.preventDefault();
    const dist = Math.hypot(ev.clientX - dragStartCss.x, ev.clientY - dragStartCss.y);
    if (dist > maxTravelCss) maxTravelCss = dist;
    const p = cssToImg(ev);
    dragCurrentImg = {
      x: Math.max(0, Math.min(baseCanvas.width, p.x)),
      y: Math.max(0, Math.min(baseCanvas.height, p.y)),
    };
    if (maxTravelCss >= TAP_THRESHOLD_CSS_PX) render();
  });

  function finishPointer(ev, cancelled) {
    if (ev.pointerId !== activePointerId) return;
    try {
      if (canvas.hasPointerCapture?.(ev.pointerId)) canvas.releasePointerCapture(ev.pointerId);
    } catch {
      // Ignore.
    }
    const startImg = dragStartImg;
    const endImg = dragCurrentImg;
    const travel = maxTravelCss;
    activePointerId = null;
    dragStartCss = null;
    dragStartImg = null;
    dragCurrentImg = null;
    maxTravelCss = 0;

    if (cancelled || !baseCanvas || !startImg || !endImg) {
      render();
      return;
    }

    if (travel < TAP_THRESHOLD_CSS_PX) {
      const p = cssToImg(ev);
      const tolX = HIT_TOLERANCE_CSS_PX * p.scaleX;
      const tolY = HIT_TOLERANCE_CSS_PX * p.scaleY;
      for (let i = boxes.length - 1; i >= 0; i--) {
        const b = boxes[i];
        if (p.x >= b.x1 - tolX && p.x <= b.x2 + tolX && p.y >= b.y1 - tolY && p.y <= b.y2 + tolY) {
          boxes.splice(i, 1);
          render();
          showToast("已移除 1 個遮蔽框", "ok");
          return;
        }
      }
      render();
      return;
    }

    const box = clampBox(
      { x1: startImg.x, y1: startImg.y, x2: endImg.x, y2: endImg.y },
      baseCanvas.width,
      baseCanvas.height,
    );
    if (box.x2 - box.x1 >= MIN_BOX_IMAGE_PX && box.y2 - box.y1 >= MIN_BOX_IMAGE_PX) {
      boxes.push(box);
    }
    render();
  }

  canvas.addEventListener("pointerup", (ev) => finishPointer(ev, false));
  canvas.addEventListener("pointercancel", (ev) => finishPointer(ev, true));

  // File input, drag-and-drop, and clipboard image paste
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) loadImageFile(file);
  });

  imgEmpty.addEventListener("dragover", (ev) => {
    ev.preventDefault();
  });
  imgEmpty.addEventListener("drop", (ev) => {
    ev.preventDefault();
    const file = ev.dataTransfer?.files?.[0];
    if (file) loadImageFile(file);
  });

  function dataUrlToImageFile(dataUrl) {
    const match = /^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
    if (!match) return null;
    const mime = match[1].toLowerCase();
    const bin = atob(match[2].replace(/\s+/g, ""));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const ext = mime.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "png";
    return new File([bytes], `pasted.${ext}`, { type: mime });
  }

  function extractUriScheme(text) {
    const line = String(text || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith("#"));
    if (!line) return "";
    const m = /^([a-z][a-z0-9+.-]*:)/i.exec(line);
    return m ? m[1].toLowerCase() : "";
  }

  function extractFirstDataImageFromUriList(text) {
    const lines = String(text || "").split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      if (line.toLowerCase().startsWith("data:image/")) {
        const file = dataUrlToImageFile(line);
        if (file) return file;
      }
    }
    return null;
  }

  function handlePasteEvent(ev, fromZone = false) {
    const imageTab = document.getElementById("tab-image");
    if (!imageTab?.classList.contains("active")) return;

    const files = ev.clipboardData?.files;
    if (files?.length) {
      for (const file of files) {
        if (file.type.startsWith("image/")) {
          ev.preventDefault();
          loadImageFile(file);
          return;
        }
      }
    }

    const items = ev.clipboardData?.items;
    if (items?.length) {
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            ev.preventDefault();
            loadImageFile(file);
            return;
          }
        }
      }
    }

    const uriList = ev.clipboardData?.getData?.("text/uri-list") || "";
    const dataFile = extractFirstDataImageFromUriList(uriList);
    if (dataFile) {
      ev.preventDefault();
      loadImageFile(dataFile);
      return;
    }

    if (fromZone) {
      ev.preventDefault();
      const types = ev.clipboardData?.types ? [...ev.clipboardData.types] : [];
      const scheme = extractUriScheme(uriList);
      const detail = scheme
        ? `（text/uri-list：${scheme}）`
        : types.length
          ? `（格式：${types.join(", ")}）`
          : "";
      showToast(`貼上區未收到圖片資料${detail}，請改用「拍照或相簿」`, "err");
    }
  }

  document.addEventListener("paste", (ev) => {
    if (ev.target === imgPasteZone) return;
    handlePasteEvent(ev, false);
  });

  if (imgPasteZone) {
    imgPasteZone.addEventListener("paste", (ev) => {
      handlePasteEvent(ev, true);
      imgPasteZone.textContent = "";
      imgPasteZone.blur?.();
    });
    imgPasteZone.addEventListener("beforeinput", (ev) => {
      if (ev.inputType !== "insertFromPaste") ev.preventDefault();
    });
    imgPasteZone.addEventListener("input", () => {
      imgPasteZone.textContent = "";
    });
  }

  let guideTimer = null;
  function guidePasteZone() {
    if (!imgPasteZone) return;
    imgPasteZone.classList.add("guided");
    clearTimeout(guideTimer);
    guideTimer = setTimeout(() => imgPasteZone.classList.remove("guided"), 2400);
    imgPasteZone.focus?.({ preventScroll: false });
    imgPasteZone.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  }

  function extractFirstDataImageFromHtml(html) {
    const match = /<img[^>]+src=["'](data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=\s]+)["']/i.exec(String(html || ""));
    return match ? dataUrlToImageFile(match[1]) : null;
  }

  if (btnPasteImage) {
    btnPasteImage.addEventListener("click", async () => {
      if (typeof navigator.clipboard?.read !== "function") {
        guidePasteZone();
        showToast("目前瀏覽器不支援按鈕讀取剪貼簿，請長按下方虛線框選「貼上」", "err");
        return;
      }
      try {
        const items = await navigator.clipboard.read();
        const preferred = ["image/png", "image/jpeg", "image/webp", "image/gif"];
        for (const item of items) {
          const imgType =
            preferred.find((p) => item.types.some((t) => t.toLowerCase() === p)) ||
            item.types.find((t) => t.toLowerCase().startsWith("image/"));
          if (imgType) {
            const actualType = item.types.find((t) => t.toLowerCase() === imgType.toLowerCase()) || imgType;
            const blob = await item.getType(actualType);
            const ext = actualType.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "png";
            const file = new File([blob], `pasted.${ext}`, { type: actualType });
            await loadImageFile(file);
            return;
          }
        }

        let uriScheme = "";
        for (const item of items) {
          if (item.types.includes("text/uri-list")) {
            const blob = await item.getType("text/uri-list");
            const text = await blob.text();
            const dataFile = extractFirstDataImageFromUriList(text);
            if (dataFile) {
              await loadImageFile(dataFile);
              return;
            }
            if (!uriScheme) uriScheme = extractUriScheme(text);
          }
          if (item.types.includes("text/html")) {
            const blob = await item.getType("text/html");
            const html = await blob.text();
            const dataFile = extractFirstDataImageFromHtml(html);
            if (dataFile) {
              await loadImageFile(dataFile);
              return;
            }
          }
        }

        guidePasteZone();
        const detail = uriScheme
          ? `（Safari 未開放此圖片，僅回傳 ${uriScheme}）`
          : "";
        showToast(`請改為長按下方高亮框選「貼上」${detail}`, "err");
      } catch (err) {
        guidePasteZone();
        const reason = err?.name ? `（${err.name}）` : "";
        showToast(`無法透過按鈕讀取剪貼簿${reason}，請長按下方高亮框選「貼上」`, "err");
      }
    });
  }

  // Toolbar controls
  btnUndo.addEventListener("click", () => {
    if (boxes.length === 0) return;
    boxes.pop();
    render();
  });

  btnClearBoxes.addEventListener("click", () => {
    if (boxes.length === 0) return;
    boxes = [];
    render();
    showToast("已清除所有遮蔽框", "ok");
  });

  btnPreview.addEventListener("click", () => {
    previewMode = !previewMode;
    btnPreview.setAttribute("aria-pressed", String(previewMode));
    btnPreview.textContent = previewMode ? "返回編輯" : "預覽結果";
    render();
  });

  btnNewImage.addEventListener("click", resetEditor);

  if (btnDetectVisual) {
    btnDetectVisual.addEventListener("click", async () => {
      if (!baseCanvas) {
        showToast("尚未載入圖片", "err");
        return;
      }
      btnDetectVisual.disabled = true;
      showToast("正在本機偵測人臉與 QR Code…");
      try {
        const { boxes: detected, errors } = await detectVisualPii(baseCanvas);
        const before = boxes.length;
        boxes = deduplicateBoxes([...boxes, ...detected], 0.55);
        const added = boxes.length - before;
        render();
        if (added > 0) showToast(`已新增 ${added} 個遮蔽框（人臉／QR）`, "ok");
        else if (errors.length > 0) showToast(`偵測受限：${errors.join("；")}`, "err");
        else showToast("未偵測到人臉或 QR Code");
      } finally {
        btnDetectVisual.disabled = false;
      }
    });
  }

  // Style controls
  styleBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      styleBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      styleOpts.style = btn.dataset.style;
      optSolid.classList.toggle("hidden", styleOpts.style !== "solid");
      optMosaic.classList.toggle("hidden", styleOpts.style !== "mosaic");
      optBlur.classList.toggle("hidden", styleOpts.style !== "blur");
      updateStyleWarning();
      if (previewMode) render();
    });
  });

  swatches.forEach((sw) => {
    sw.addEventListener("click", () => {
      swatches.forEach((s) => s.classList.remove("active"));
      sw.classList.add("active");
      styleOpts.color = sw.dataset.color;
      if (previewMode) render();
    });
  });

  mosaicRange.addEventListener("input", () => {
    styleOpts.mosaicSize = Number(mosaicRange.value);
    mosaicVal.textContent = String(styleOpts.mosaicSize);
    if (previewMode) render();
  });

  blurRange.addEventListener("input", () => {
    styleOpts.blurStrength = Number(blurRange.value);
    blurVal.textContent = String(styleOpts.blurStrength);
    if (previewMode) render();
  });

  formatBtns.forEach((btn) => {
    btn.addEventListener("click", () => setExportFormat(btn.dataset.format));
  });

  // Export actions
  btnExport.addEventListener("click", async () => {
    const blob = await renderRedactedBlob();
    if (!blob) {
      showToast("尚未載入圖片", "err");
      return;
    }
    const { mime, filename, label } = exportMeta();
    const file = new File([blob], filename, { type: mime });
    if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "Clean My Data" });
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    }
    triggerDownload(blob, filename);
    showToast(`目前環境不支援檔案分享，已改為下載無 EXIF 的 ${label}`, "ok");
  });

  btnDownload.addEventListener("click", async () => {
    const blob = await renderRedactedBlob();
    if (!blob) {
      showToast("尚未載入圖片", "err");
      return;
    }
    const { filename, label } = exportMeta();
    triggerDownload(blob, filename);
    showToast(`已匯出無 EXIF 中繼資料的乾淨 ${label}`, "ok");
  });

  return {
    refreshLanguage() {
      setExportFormat(exportFormat);
      updateStyleWarning();
    },
  };
}
