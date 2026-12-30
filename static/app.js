(() => {
  "use strict";

  const I18N = {
    zh: {
      page_title: "Clean My Data — 本地離線個資去敏工具",
      brand_sub: "問 AI 前的本地個資去敏工作室",
      offline_badge: "100% 本地離線模式",
      offline_tooltip: "所有 OCR、偵測與遮蔽皆在 127.0.0.1 本機完成，不上傳任何資料",
      tab_image: "圖片去敏",
      tab_text: "文字去敏／還原",
      tab_pdf: "PDF 去敏",
      tab_batch: "批次去敏",
      batch_rules_title: "1. 手動關鍵字規則（僅存記憶體）",
      btn_import_rules: "匯入 .txt/.csv",
      btn_csv_template: "下載範本",
      btn_export_csv: "匯出 CSV",
      btn_export_txt: "匯出 TXT",
      btn_clear_rules: "清空",
      batch_rules_placeholder: "每行一條，支援：\n王小明 => 客戶A\nABC公司 -> [公司_1]\n專案代號\n或匯入 CSV（關鍵字,代號）",
      opt_manual_only: "僅手動關鍵字（停用自動個資偵測）",
      opt_case_sensitive: "區分大小寫",
      batch_files_title: "2. 選擇多個文字、圖片或 PDF 批次去敏",
      btn_batch_run: "開始批次去敏",
      batch_files_hint: "拖放或選擇多個檔案（文字 / 圖片 / PDF，上限 20 檔）",
      opt_batch_img_fmt: "圖片匯出格式：",
      fmt_auto: "自動（照片→JPG／截圖→PNG）",
      style_risk_hint: "提醒：馬賽克／模糊可能被 AI 反推還原；高敏感資料建議改用「實心色塊」。",
      btn_choose_batch_files: "選擇多個檔案",
      batch_results_title: "處理結果",
      btn_download_zip: "打包下載 ZIP",
      batch_mapping_title: "批次合併代號對照表（僅保留於本機記憶體）",
      batch_restore_title: "還原 AI 回覆（套用批次對照表）",
      btn_clear: "清除暫存",
      btn_clear_title: "清除記憶體暫存與目前工作內容",
      btn_shutdown: "退出程式",
      btn_shutdown_title: "清除暫存並關閉本機程式",
      sec_categories: "偵測類別",
      btn_select_all: "全選",
      btn_select_none: "全關",
      sec_custom: "自訂敏感詞",
      custom_placeholder: "每行或以逗號分隔輸入（例如：公司名稱、專案代號、特定人名）",
      btn_reanalyze: "套用設定並重新偵測",
      sec_style: "遮蔽樣式",
      style_solid: "實心色塊",
      style_mosaic: "馬賽克",
      style_blur: "高斯模糊",
      opt_color: "色塊顏色",
      color_black: "純黑",
      color_gray: "深灰",
      color_white: "純白",
      opt_mosaic: "顆粒度：",
      opt_blur: "模糊強度：",
      sec_detections: "偵測項目",
      btn_enable_all: "全啟用",
      btn_disable_all: "全取消",
      det_empty_initial: "載入圖片或 PDF 後，偵測到的敏感區域會顯示於此。",
      det_empty_none: "目前沒有偵測到敏感區域；可在畫布拖曳新增手動框。",
      drop_image_desc: "自動執行本機 OCR、繁簡中英文個資偵測、人臉與 QR Code／條碼辨識",
      btn_choose_image: "選擇圖片檔案",
      drop_pdf_title: "拖放 PDF 文件至此，或點擊選擇檔案",
      drop_pdf_desc: "支援內嵌文字層與掃描型 PDF，逐頁確認後匯出為「純影像光柵化 PDF」，徹底清除隱藏文字與中繼資料",
      btn_choose_pdf: "選擇 PDF 檔案",
      btn_view_boxes: "標記框檢視",
      btn_view_preview: "即時遮蔽預覽",
      btn_draw_mode: "+ 手動補框",
      btn_draw_mode_title: "也可直接在空白處拖曳框選",
      btn_undo_manual: "復原補框",
      btn_undo_manual_title: "復原最後一個手動框",
      btn_prev_page: "上一頁",
      btn_next_page: "下一頁",
      btn_zoom_fit: "適應",
      btn_replace_image: "換一張",
      btn_copy_image: "複製遮蔽圖片",
      btn_download_image: "下載 PNG",
      btn_replace_pdf: "換一份 PDF",
      btn_download_pdf: "匯出乾淨 PDF",
      canvas_tip: "提示：點擊色框可快速切換「啟用／取消」以修正誤判；拖曳空白處可直接新增手動遮蔽框。",
      text_source_title: "原始文字（支援 Ctrl+V 直接貼上）",
      btn_text_sample: "載入範例",
      btn_text_redact: "立即去敏",
      text_source_placeholder: "貼上準備問 AI 的對話紀錄、報表、Log 或程式碼片段（含姓名、電話、地址、身分證、API Key 等）...",
      text_redacted_title: "去敏結果（可直接貼給 AI）",
      btn_copy_redacted_text: "複製去敏文字",
      text_redacted_placeholder: "去敏後的文字會顯示在此，敏感資訊會被替換為一致的代號（例如 [姓名_1]、[電話_1]）...",
      mapping_title: "代號對照表（僅保留於本機瀏覽器，不會傳給 AI）",
      mapping_empty: "尚未偵測到敏感資訊",
      restore_title: "還原 AI 回覆（將 [姓名_1] 等代號還原成原始資料）",
      btn_restore_text: "一鍵還原",
      btn_copy_restored_text: "複製還原結果",
      restore_input_placeholder: "把 AI 回答（含 [姓名_1]、[地址_1] 等代號）貼到這裡...",
      restore_output_placeholder: "還原後的完整回覆會顯示於此...",
      loading_default: "正在本機分析敏感資訊...",
      loading_image: "正在執行本機 OCR、敏感詞、人臉與條碼偵測...",
      loading_pdf: "正在解析 PDF 各頁內容與敏感資訊...",
      loading_pdf_export: "正在產生純影像光柵化 PDF（移除文字層與中繼資料）...",
      toast_cat_err: "無法讀取類別設定：",
      toast_invalid_img: "請選擇有效的圖片檔案",
      toast_img_err: "圖片解析失敗",
      toast_img_done: (n) => `偵測完成，共找到 ${n} 處敏感資訊`,
      toast_no_img: "尚未載入圖片",
      toast_export_err: "輸出失敗",
      toast_copy_img_ok: "已複製遮蔽後圖片，可直接 Ctrl+V 貼給 AI！",
      toast_copy_img_unsupported: "目前瀏覽器環境不支援寫入圖片至剪貼簿，請改用「下載 PNG」",
      toast_copy_img_fail: (msg) => `剪貼簿寫入受限：${msg}（可改點「下載 PNG」）`,
      toast_dl_img_ok: "已匯出無 EXIF 中繼資料的乾淨圖片",
      toast_pdf_err: "PDF 解析失敗",
      toast_pdf_done: (pages, hits) => `PDF 解析完成（共 ${pages} 頁，找到 ${hits} 處敏感資訊）`,
      toast_pdf_export_err: "PDF 匯出失敗",
      toast_pdf_export_ok: "已匯出乾淨 PDF（無隱藏文字層與中繼資料）",
      toast_settings_updated: "已更新偵測設定",
      toast_no_manual_undo: "沒有可復原的手動框",
      toast_text_err: "文字去敏失敗",
      toast_restore_err: "還原失敗",
      toast_restore_ok: "已還原 AI 回覆內容",
      toast_copy_text_ok: "已複製去敏後文字，可直接貼給 AI！",
      toast_copy_restored_ok: "已複製還原後的完整回覆",
      toast_cleared: "已清除所有暫存資料",
      tag_skipped: (lbl) => `${lbl} (略過)`,
      del_manual_title: "刪除此手動框",
      manual_label: "手動標記",
      manual_region: (w, h) => `手動區域 (${w}×${h})`,
      pdf_page_label: (cur, total, hits) => `第 ${cur} / ${total} 頁（本頁 ${hits} 處）`,
      mapping_count: (n) => `已替換 ${n} 組敏感資料`,
      mapping_skip: "略過",
      mapping_skipped_prefix: (s) => `已略過：${s}`,
      mapping_restore_mask: "恢復遮蔽",
      shutdown_title: "Clean My Data 已安全關閉",
      shutdown_desc: "所有記憶體暫存已清除，本機服務與命令視窗已結束，您現在可以關閉此分頁。",
      sample_text:
        "申請人姓名：陳志明，身分證字號：A123456789，出生日期：1990/05/12。\n" +
        "聯絡手機：0912-345-678，Email：ming.chen@example.com\n" +
        "通訊地址：台北市信義區松仁路100號12樓\n" +
        "備註：請王小美小姐協助確認 API Key " + "sk-" + "proj-" + "abc12345678901234567890 與主機 192.168.10.25 連線設定。",
    },
    en: {
      page_title: "Clean My Data — Local Offline PII Redaction Tool",
      brand_sub: "Local PII Redaction Studio Before Sharing with AI",
      offline_badge: "100% Local Offline",
      offline_tooltip: "All OCR, detection, and redaction run locally on 127.0.0.1 with zero uploads",
      tab_image: "Image Redact",
      tab_text: "Text Redact / Restore",
      tab_pdf: "PDF Redact",
      tab_batch: "Batch",
      batch_rules_title: "1. Manual Keyword Rules (Memory Only)",
      btn_import_rules: "Import .txt/.csv",
      btn_csv_template: "CSV Template",
      btn_export_csv: "Export CSV",
      btn_export_txt: "Export TXT",
      btn_clear_rules: "Clear",
      batch_rules_placeholder: "One rule per line:\nAlice => ClientA\nAcme Corp -> [COMPANY_1]\nProjectCodename\nOr import CSV (keyword,replacement)",
      opt_manual_only: "Manual keywords only (disable auto PII)",
      opt_case_sensitive: "Case sensitive",
      batch_files_title: "2. Select Multiple Text, Image, or PDF Files",
      btn_batch_run: "Run Batch Redact",
      batch_files_hint: "Drop or choose files (Text / Image / PDF, max 20)",
      opt_batch_img_fmt: "Image Format: ",
      fmt_auto: "Auto (Photo→JPG / Screenshot→PNG)",
      style_risk_hint: "Note: Mosaic/blur may be reversible by AI. Use Solid fill for highly sensitive data.",
      btn_choose_batch_files: "Choose Files",
      batch_results_title: "Results",
      btn_download_zip: "Download ZIP",
      batch_mapping_title: "Combined Mapping Table (Memory Only)",
      batch_restore_title: "Restore AI Reply (Batch Mapping)",
      btn_clear: "Clear",
      btn_clear_title: "Clear all in-memory sessions and current workspace",
      btn_shutdown: "Exit",
      btn_shutdown_title: "Clear memory and shut down the local server",
      sec_categories: "Detection Categories",
      btn_select_all: "All",
      btn_select_none: "None",
      sec_custom: "Custom Keywords",
      custom_placeholder: "Separate by newline or comma (e.g. company name, project codename, specific names)",
      btn_reanalyze: "Apply & Re-detect",
      sec_style: "Redaction Style",
      style_solid: "Solid",
      style_mosaic: "Mosaic",
      style_blur: "Blur",
      opt_color: "Fill Color",
      color_black: "Black",
      color_gray: "Dark Gray",
      color_white: "White",
      opt_mosaic: "Block Size: ",
      opt_blur: "Blur Strength: ",
      sec_detections: "Detections",
      btn_enable_all: "Enable All",
      btn_disable_all: "Disable All",
      det_empty_initial: "Load an image or PDF to inspect detected sensitive regions here.",
      det_empty_none: "No sensitive regions detected. Drag on the canvas to draw manual boxes.",
      drop_image_desc: "Runs local OCR, Chinese/English PII rules, YuNet face detection, and QR / barcode detection",
      btn_choose_image: "Choose Image",
      drop_pdf_title: "Drop a PDF file here, or click to select",
      drop_pdf_desc: "Supports text-layer and scanned PDFs. Exports a fully rasterized PDF with zero hidden text or metadata.",
      btn_choose_pdf: "Choose PDF",
      btn_view_boxes: "Detection Boxes",
      btn_view_preview: "Live Redact Preview",
      btn_draw_mode: "+ Draw Box",
      btn_draw_mode_title: "You can also drag directly on empty canvas space",
      btn_undo_manual: "Undo Box",
      btn_undo_manual_title: "Remove last manual box",
      btn_prev_page: "Prev",
      btn_next_page: "Next",
      btn_zoom_fit: "Fit",
      btn_replace_image: "Change Image",
      btn_copy_image: "Copy Redacted",
      btn_download_image: "Download PNG",
      btn_replace_pdf: "Change PDF",
      btn_download_pdf: "Export Clean PDF",
      canvas_tip: "Tip: Click any box to toggle it on/off; drag on empty canvas space to add a manual redaction box.",
      text_source_title: "Original Text (supports Ctrl+V paste)",
      btn_text_sample: "Load Sample",
      btn_text_redact: "Redact Now",
      text_source_placeholder: "Paste chats, logs, reports, or code snippets containing names, phones, addresses, IDs, or API keys...",
      text_redacted_title: "Redacted Output (ready for AI)",
      btn_copy_redacted_text: "Copy Redacted",
      text_redacted_placeholder: "Redacted text appears here with consistent placeholders (e.g. [NAME_1], [PHONE_1])...",
      mapping_title: "Placeholder Mapping (kept locally in your browser only)",
      mapping_empty: "No sensitive data detected yet",
      restore_title: "Restore AI Reply (replace [NAME_1] placeholders back to original values)",
      btn_restore_text: "Restore",
      btn_copy_restored_text: "Copy Restored",
      restore_input_placeholder: "Paste the AI response containing [NAME_1], [ADDRESS_1], etc. here...",
      restore_output_placeholder: "Restored response appears here...",
      loading_default: "Analyzing sensitive data locally...",
      loading_image: "Running local OCR, PII, face, and barcode detection...",
      loading_pdf: "Analyzing PDF pages locally...",
      loading_pdf_export: "Generating rasterized PDF (removing text layer & metadata)...",
      toast_cat_err: "Failed to load categories: ",
      toast_invalid_img: "Please select a valid image file",
      toast_img_err: "Image analysis failed",
      toast_img_done: (n) => `Analysis complete: ${n} sensitive item(s) detected`,
      toast_no_img: "No image loaded",
      toast_export_err: "Export failed",
      toast_copy_img_ok: "Copied redacted image! Paste directly into AI with Ctrl+V.",
      toast_copy_img_unsupported: "Clipboard image write is not supported here; please use Download PNG",
      toast_copy_img_fail: (msg) => `Clipboard blocked: ${msg} (use Download PNG instead)`,
      toast_dl_img_ok: "Exported clean PNG with EXIF metadata stripped",
      toast_pdf_err: "PDF analysis failed",
      toast_pdf_done: (pages, hits) => `PDF analyzed (${pages} page(s), ${hits} item(s) detected)`,
      toast_pdf_export_err: "PDF export failed",
      toast_pdf_export_ok: "Exported clean rasterized PDF (no text layer or metadata)",
      toast_settings_updated: "Detection settings updated",
      toast_no_manual_undo: "No manual box to undo",
      toast_text_err: "Text redaction failed",
      toast_restore_err: "Restore failed",
      toast_restore_ok: "AI reply restored locally",
      toast_copy_text_ok: "Copied redacted text! Ready to paste into AI.",
      toast_copy_restored_ok: "Copied restored response",
      toast_cleared: "All in-memory sessions cleared",
      tag_skipped: (lbl) => `${lbl} (off)`,
      del_manual_title: "Delete manual box",
      manual_label: "Manual",
      manual_region: (w, h) => `Manual (${w}×${h})`,
      pdf_page_label: (cur, total, hits) => `Page ${cur} / ${total} (${hits} detected)`,
      mapping_count: (n) => `Replaced ${n} unique sensitive item(s)`,
      mapping_skip: "Skip",
      mapping_skipped_prefix: (s) => `Skipped: ${s}`,
      mapping_restore_mask: "Re-mask",
      shutdown_title: "Clean My Data Closed Safely",
      shutdown_desc: "All in-memory sessions were cleared and the local server has stopped. You may close this tab.",
      sample_text:
        "Member Name: John Smith, ID: A123456789, DOB: 1990/05/12.\n" +
        "Phone: 0912-345-678, Email: john.smith@example.com\n" +
        "Address: RM 1203, 12/F, WING HING HSE, 88 NATHAN RD, KOWLOON\n" +
        "Notes: Please verify API Key " + "sk-" + "proj-" + "abc12345678901234567890 on server 192.168.10.25.",
    },
  };

  function detectInitialLang() {
    try {
      const saved = localStorage.getItem("cmd_lang");
      if (saved === "zh" || saved === "en") return saved;
    } catch (_e) {
      // ignore storage errors
    }
    const navLang = (navigator.language || "zh").toLowerCase();
    return navLang.startsWith("zh") ? "zh" : "en";
  }

  const state = {
    lang: detectInitialLang(),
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
    dragging: null,

    // Text state
    textMappings: [],
    excludedTextOriginals: new Set(),
  };

  const $ = (id) => document.getElementById(id);

  function t(key, ...args) {
    const dict = I18N[state.lang] || I18N.zh;
    const val = dict[key] !== undefined ? dict[key] : I18N.zh[key];
    return typeof val === "function" ? val(...args) : val;
  }

  function applyLanguage(lang) {
    state.lang = lang === "en" ? "en" : "zh";
    try {
      localStorage.setItem("cmd_lang", state.lang);
    } catch (_e) {
      // ignore
    }
    document.documentElement.lang = state.lang === "en" ? "en" : "zh-Hant";
    document.title = t("page_title");

    document.querySelectorAll(".lang-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.lang === state.lang);
    });

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const k = el.getAttribute("data-i18n");
      if (k) el.textContent = t(k);
    });

    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      const k = el.getAttribute("data-i18n-placeholder");
      if (k) el.setAttribute("placeholder", t(k));
    });

    document.querySelectorAll("[data-i18n-title]").forEach((el) => {
      const k = el.getAttribute("data-i18n-title");
      if (k) el.setAttribute("title", t(k));
    });

    // Dropzone image heading with <kbd>
    const dropTitle = $("drop-image-title");
    if (dropTitle) {
      dropTitle.textContent = "";
      if (state.lang === "en") {
        dropTitle.append("Press ");
        const k1 = document.createElement("kbd");
        k1.textContent = "Ctrl";
        const k2 = document.createElement("kbd");
        k2.textContent = "V";
        dropTitle.append(k1, " + ", k2, " to paste a screenshot, or drop an image here");
      } else {
        dropTitle.append("按 ");
        const k1 = document.createElement("kbd");
        k1.textContent = "Ctrl";
        const k2 = document.createElement("kbd");
        k2.textContent = "V";
        dropTitle.append(k1, " + ", k2, " 直接貼上截圖，或拖放圖片至此");
      }
    }

    renderCategories();
    renderDetectionList();
    renderTextMappings();
    if (getCurrentCanvasImage()) {
      renderCanvas();
    }
  }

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

  function setLoading(active, text) {
    const overlay = $("loading-overlay");
    $("loading-text").textContent = text || t("loading_default");
    overlay.classList.toggle("hidden", !active);
  }

  function getCategoryColor(catId) {
    const found = state.categories.find((c) => c.id === catId);
    return found ? found.color : "#38bdf8";
  }

  function getCategoryLabel(catId, fallback = "") {
    const found = state.categories.find((c) => c.id === catId);
    if (found) {
      return state.lang === "en" ? found.label_en || found.label : found.label;
    }
    return fallback || catId;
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
    } catch (err) {
      showToast(t("toast_cat_err") + err.message, "error");
    }

    bindEvents();
    applyLanguage(state.lang);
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
        txt.textContent = state.lang === "en" ? cat.label_en || cat.label : cat.label;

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
    const isBatch = state.mode === "batch";
    $("canvas-workspace").classList.toggle("hidden", isText || isBatch);
    $("text-workspace").classList.toggle("hidden", !isText);
    const batchWs = $("batch-workspace");
    if (batchWs) batchWs.classList.toggle("hidden", !isBatch);
    $("redaction-style-panel").classList.toggle("hidden", isText);
    $("detection-list-panel").classList.toggle("hidden", isText || isBatch);

    if (!isText && !isBatch) {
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
      showToast(t("toast_invalid_img"), "error");
      return;
    }
    state.imageFile = file;
    switchMode("image");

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
    setLoading(true, t("loading_image"));
    try {
      const fd = new FormData();
      fd.append("file", state.imageFile);
      fd.append("categories", JSON.stringify(Array.from(state.enabledCategories)));
      fd.append("custom_keywords", JSON.stringify(getCustomKeywords()));

      const res = await fetch("/api/image/analyze", { method: "POST", body: fd });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || t("toast_img_err"));
      }
      const data = await res.json();
      state.imageSessionId = data.session_id;
      state.imageWidth = data.width;
      state.imageHeight = data.height;
      state.imageBoxes = data.detections || [];

      updateModeUI();
      showToast(t("toast_img_done", state.imageBoxes.length), "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  }

  async function fetchRedactedImageBlob(format = "png") {
    if (!state.imageSessionId) throw new Error(t("toast_no_img"));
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
      throw new Error(err.detail || t("toast_export_err"));
    }
    return await res.blob();
  }

  async function copyRedactedImage() {
    try {
      if (navigator.clipboard && window.ClipboardItem) {
        const blobPromise = fetchRedactedImageBlob("png");
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blobPromise })]);
        showToast(t("toast_copy_img_ok"), "success");
      } else {
        throw new Error(t("toast_copy_img_unsupported"));
      }
    } catch (err) {
      showToast(t("toast_copy_img_fail", err.message), "error");
    }
  }

  async function downloadRedactedImage() {
    try {
      const blob = await fetchRedactedImageBlob("png");
      triggerBlobDownload(blob, "clean_image.png");
      showToast(t("toast_dl_img_ok"), "success");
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
    setLoading(true, t("loading_pdf"));
    try {
      const fd = new FormData();
      fd.append("file", state.pdfFile);
      fd.append("categories", JSON.stringify(Array.from(state.enabledCategories)));
      fd.append("custom_keywords", JSON.stringify(getCustomKeywords()));

      const res = await fetch("/api/pdf/analyze", { method: "POST", body: fd });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || t("toast_pdf_err"));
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
      showToast(t("toast_pdf_done", state.pdfPageCount, totalHits), "success");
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
    $("pdf-page-indicator").textContent = t("pdf_page_label", state.pdfPageIndex + 1, state.pdfPageCount, hitCount);
    $("btn-pdf-prev").disabled = state.pdfPageIndex <= 0;
    $("btn-pdf-next").disabled = state.pdfPageIndex >= state.pdfPageCount - 1;
  }

  async function downloadRedactedPdf() {
    if (!state.pdfSessionId) return;
    setLoading(true, t("loading_pdf_export"));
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
        throw new Error(err.detail || t("toast_pdf_export_err"));
      }
      const blob = await res.blob();
      triggerBlobDownload(blob, "clean_document.pdf");
      showToast(t("toast_pdf_export_ok"), "success");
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
      const displayLabel = getCategoryLabel(box.category, box.label);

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

      const tagText = box.enabled ? displayLabel : t("tag_skipped", displayLabel);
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
      const hasDoc = Boolean(getCurrentCanvasImage());
      container.innerHTML = "";
      const hint = document.createElement("div");
      hint.className = "empty-hint";
      hint.textContent = hasDoc ? t("det_empty_none") : t("det_empty_initial");
      container.appendChild(hint);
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
      tag.textContent = getCategoryLabel(box.category, box.label);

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
        delBtn.title = t("del_manual_title");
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
          lang: state.lang,
        }),
      });
      if (!res.ok) throw new Error(t("toast_text_err"));
      const data = await res.json();
      $("text-redacted").value = data.redacted_text;
      state.textMappings = data.mappings || [];
      renderTextMappings();

      const banner = $("text-audit-banner");
      if (banner && data.audit) {
        banner.classList.remove("hidden", "ok", "warning");
        if (data.audit.residual_pii_count > 0) {
          banner.classList.add("warning");
          const samples = (data.audit.residual_samples || []).join("、");
          banner.textContent = `⚠ 二次掃描發現 ${data.audit.residual_pii_count} 處疑似殘留敏感資訊${samples ? `（範例：${samples}）` : ""}，請人工複核後再貼給 AI。`;
        } else {
          banner.classList.add("ok");
          banner.textContent = "✓ 安全稽核通過：二次掃描未發現殘留敏感資訊。";
        }
      }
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
      summary.textContent = t("mapping_empty");
      return;
    }
    summary.textContent = t("mapping_count", activeCount);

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
      btn.textContent = t("mapping_skip");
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
      txt.textContent = t("mapping_skipped_prefix", origStr);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mapping-toggle";
      btn.textContent = t("mapping_restore_mask");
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
      if (!res.ok) throw new Error(t("toast_restore_err"));
      const data = await res.json();
      $("text-restored").value = data.restored_text || "";
      showToast(t("toast_restore_ok"), "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  // -------------------------------------------------------------------------
  // Event Binding & Global Paste / Drag-Drop
  // -------------------------------------------------------------------------
  function bindEvents() {
    document.querySelectorAll(".lang-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        applyLanguage(btn.dataset.lang);
        if (state.mode === "text" && $("text-source").value.trim()) {
          runTextRedact();
        }
      });
    });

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
        showToast(t("toast_settings_updated"), "info");
      }
    });

    document.querySelectorAll(".pill-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.style = btn.dataset.style;
        document.querySelectorAll(".pill-btn").forEach((b) => b.classList.toggle("active", b === btn));
        $("style-opt-solid").classList.toggle("hidden", state.style !== "solid");
        $("style-opt-mosaic").classList.toggle("hidden", state.style !== "mosaic");
        $("style-opt-blur").classList.toggle("hidden", state.style !== "blur");
        const riskHint = $("style-risk-hint");
        if (riskHint) riskHint.classList.toggle("hidden", state.style === "solid");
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
      showToast(t("toast_no_manual_undo"), "info");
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
          label: t("manual_label"),
          text: t("manual_region", x2 - x1, y2 - y1),
          bbox: [x1, y1, x2, y2],
          confidence: 1.0,
          source: "manual",
          enabled: true,
        });
        renderDetectionList();
      }
      renderCanvas();
    });

    $("btn-text-redact").addEventListener("click", () => {
      state.excludedTextOriginals.clear();
      runTextRedact();
    });

    $("btn-text-sample").addEventListener("click", () => {
      $("text-source").value = t("sample_text");
      state.excludedTextOriginals.clear();
      runTextRedact();
    });

    $("btn-copy-redacted-text").addEventListener("click", async () => {
      const val = $("text-redacted").value;
      if (!val) return;
      await navigator.clipboard.writeText(val);
      showToast(t("toast_copy_text_ok"), "success");
    });

    $("btn-restore-text").addEventListener("click", runTextRestore);
    $("btn-copy-restored-text").addEventListener("click", async () => {
      const val = $("text-restored").value;
      if (!val) return;
      await navigator.clipboard.writeText(val);
      showToast(t("toast_copy_restored_ok"), "success");
    });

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
      showToast(t("toast_cleared"), "success");
    });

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
      h3.textContent = t("shutdown_title");
      const p = document.createElement("p");
      p.textContent = t("shutdown_desc");
      card.append(h3, p);
      overlay.appendChild(card);
      document.body.appendChild(overlay);
      window.close();
    });

    window.addEventListener("paste", (ev) => {
      const activeTag = (document.activeElement && document.activeElement.tagName) || "";
      const isTypingInInput = activeTag === "TEXTAREA" || activeTag === "INPUT";
      const cd = ev.clipboardData;
      if (!cd) return;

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

  // -------------------------------------------------------------------------
  // Batch Manual Keyword Redaction (memory-only, zero localStorage)
  // -------------------------------------------------------------------------
  const batchState = {
    files: [],
    batchId: null,
    mappings: [],
  };

  function parseBatchRulesLocal(rawText, caseSensitive) {
    const collected = [];
    const lines = String(rawText || "").split(/\r?\n/);
    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx].trim();
      if (!line || line.startsWith("#")) continue;
      if (line.includes("=>") || line.includes("->") || line.includes("：")) {
        const m = /^(.+?)\s*(?:=>|->|：)\s*(.*)$/.exec(line);
        if (m && m[1].trim()) {
          collected.push({ keyword: m[1].trim(), replacement: (m[2] || "").trim() || null });
          continue;
        }
      }
      if (line.includes(",") && !line.includes("，") && !line.includes("、") && !line.includes(";") && !line.includes("；")) {
        const cols = line.split(",").map((c) => c.trim().replace(/^"(.*)"$/, "$1").replace(/""/g, '"'));
        if (cols.length === 2 || cols.length === 3) {
          if (idx === 0 && ["keyword", "term", "關鍵字", "原始詞"].includes(cols[0].toLowerCase())) continue;
          if (cols[0]) {
            collected.push({ keyword: cols[0], replacement: cols[1] || null, group: cols[2] || "" });
            continue;
          }
        }
      }
      line.split(/[,，、;；]+/).forEach((part) => {
        const t = part.trim();
        if (t) collected.push({ keyword: t, replacement: null });
      });
    }
    const dedup = new Map();
    for (const r of collected) {
      const k = caseSensitive ? r.keyword : r.keyword.toLowerCase();
      dedup.set(k, r);
    }
    return [...dedup.values()].sort((a, b) => b.keyword.length - a.keyword.length);
  }

  function initBatchMode() {
    const rulesInput = $("batch-rules-input");
    const ruleCount = $("batch-rule-count");
    const rulesImport = $("batch-rules-import");
    const btnDownloadTemplate = $("batch-rules-download-template");
    const btnExportCsv = $("batch-rules-export-csv");
    const btnExportTxt = $("batch-rules-export-txt");
    const btnClearRules = $("batch-rules-clear");
    const chkManualOnly = $("batch-manual-only");
    const chkCaseSensitive = $("batch-case-sensitive");
    const filesInput = $("batch-files-input");
    const dropzone = $("batch-dropzone");
    const selectedInfo = $("batch-selected-info");
    const btnRun = $("btn-batch-run");
    const resultsCard = $("batch-results-card");
    const resultsSummary = $("batch-results-summary");
    const resultsList = $("batch-results-list");
    const btnZip = $("btn-batch-download-zip");
    const mappingCard = $("batch-mapping-card");
    const mappingList = $("batch-mapping-list");
    const aiReply = $("batch-ai-reply");
    const restoredOut = $("batch-restored");
    const btnRestore = $("btn-batch-restore");
    const btnCopyRestore = $("btn-batch-copy-restore");

    if (!rulesInput || !filesInput) return;

    function updateCount() {
      const rules = parseBatchRulesLocal(rulesInput.value, chkCaseSensitive.checked);
      const mapped = rules.filter((r) => r.replacement).length;
      ruleCount.textContent = mapped > 0
        ? `已解析 ${rules.length} 條規則（${mapped} 條指定代號）`
        : `已解析 ${rules.length} 條關鍵字`;
    }

    function updateFilesUI() {
      if (batchState.files.length === 0) {
        selectedInfo.textContent = t("batch_files_hint");
        btnRun.disabled = true;
      } else {
        selectedInfo.textContent = `已選擇 ${batchState.files.length} 個檔案`;
        btnRun.disabled = false;
      }
    }

    function escapeCsv(v) {
      const s = String(v ?? "");
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }

    function downloadText(content, filename, mime) {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1200);
    }

    rulesInput.addEventListener("input", updateCount);
    chkCaseSensitive.addEventListener("change", updateCount);

    rulesImport.addEventListener("change", async () => {
      const file = rulesImport.files && rulesImport.files[0];
      if (!file) return;
      const text = await file.text();
      const prev = rulesInput.value.trim();
      rulesInput.value = prev ? `${prev}\n${text.trim()}` : text.trim();
      rulesImport.value = "";
      updateCount();
      showToast("已匯入規則檔（僅存記憶體）", "success");
    });

    if (btnDownloadTemplate) {
      btnDownloadTemplate.addEventListener("click", () => {
        const csv = [
          "keyword,replacement,group",
          "王小明,客戶A,姓名",
          "陳大文,客戶B,姓名",
          "大華有限公司,公司A,機構",
          "ABC Holdings Limited,Company B,機構",
          "秘密專案代號,,專案",
        ].join("\n") + "\n";
        downloadText(csv, "keyword-rules-template.csv", "text/csv;charset=utf-8");
        showToast("已下載 CSV 範本", "success");
      });
    }

    btnExportCsv.addEventListener("click", () => {
      const rules = parseBatchRulesLocal(rulesInput.value, chkCaseSensitive.checked);
      if (!rules.length) return showToast("沒有可匯出的規則", "error");
      const lines = ["keyword,replacement,group", ...rules.map((r) => [escapeCsv(r.keyword), escapeCsv(r.replacement || ""), escapeCsv(r.group || "")].join(","))];
      downloadText(lines.join("\n") + "\n", "keyword-rules.csv", "text/csv;charset=utf-8");
    });

    btnExportTxt.addEventListener("click", () => {
      const rules = parseBatchRulesLocal(rulesInput.value, chkCaseSensitive.checked);
      if (!rules.length) return showToast("沒有可匯出的規則", "error");
      const lines = rules.map((r) => (r.replacement ? `${r.keyword} => ${r.replacement}` : r.keyword));
      downloadText(lines.join("\n") + "\n", "keyword-rules.txt", "text/plain;charset=utf-8");
    });

    btnClearRules.addEventListener("click", () => {
      rulesInput.value = "";
      updateCount();
    });

    function queueFiles(list) {
      batchState.files = Array.from(list || []).slice(0, 20);
      updateFilesUI();
    }

    filesInput.addEventListener("change", () => {
      queueFiles(filesInput.files);
      filesInput.value = "";
    });
    ["dragenter", "dragover"].forEach((evt) => dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.add("drag-over"); }));
    ["dragleave", "drop"].forEach((evt) => dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.remove("drag-over"); }));
    dropzone.addEventListener("drop", (e) => queueFiles(e.dataTransfer && e.dataTransfer.files));

    btnRun.addEventListener("click", async () => {
      if (!batchState.files.length) return;
      const rules = parseBatchRulesLocal(rulesInput.value, chkCaseSensitive.checked);
      const fd = new FormData();
      batchState.files.forEach((f) => fd.append("files", f));
      fd.append("categories", JSON.stringify([...state.enabledCategories]));
      fd.append("custom_rules", JSON.stringify(rules));
      fd.append("case_sensitive", String(chkCaseSensitive.checked));
      fd.append("manual_only", String(chkManualOnly.checked));
      fd.append("lang", state.lang);
      fd.append("style", state.style);
      fd.append("color", state.color);
      fd.append("blur_strength", String(state.blurStrength));
      fd.append("mosaic_size", String(state.mosaicSize));

      const imgFmtSelect = $("batch-image-format");
      if (imgFmtSelect) fd.append("image_output_format", imgFmtSelect.value || "auto");

      showLoading("正在批次去敏檔案...");
      try {
        const res = await fetch("/api/batch/redact", { method: "POST", body: fd });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail || "批次去敏失敗");
        }
        const data = await res.json();
        batchState.batchId = data.batch_id;
        batchState.mappings = data.mappings || [];

        resultsCard.classList.remove("hidden");
        resultsList.innerHTML = "";
        const okCount = data.files.filter((f) => !f.error).length;
        resultsSummary.textContent = `完成 ${okCount} / ${data.files.length} 檔，共 ${data.total_hits} 處`;
        btnZip.disabled = okCount === 0;

        const batchBanner = $("batch-audit-banner");
        const sum = data.audit_summary || {};
        if (batchBanner) {
          const parts = [];
          if (sum.exif_checked > 0) parts.push(`EXIF 已清除 ${sum.exif_clean}/${sum.exif_checked}`);
          if (sum.pdf_checked > 0) parts.push(`PDF 零文字層 ${sum.pdf_clean}/${sum.pdf_checked}`);
          if (sum.residual_text_total > 0) parts.push(`疑似殘留敏感字 ${sum.residual_text_total} 處`);
          if (sum.style === "mosaic" || sum.style === "blur") parts.push("馬賽克／模糊可能被 AI 反推");
          batchBanner.classList.remove("hidden", "ok", "warning");
          if (sum.warnings_total > 0) {
            batchBanner.classList.add("warning");
            batchBanner.textContent = `⚠ 安全稽核提醒：${parts.join(" · ") || `${sum.warnings_total} 項警示`}`;
          } else {
            batchBanner.classList.add("ok");
            batchBanner.textContent = `✓ 安全稽核通過${parts.length ? `：${parts.join(" · ")}` : ""}`;
          }
        }

        data.files.forEach((item) => {
          const row = document.createElement("div");
          row.className = item.error ? "batch-result-row error" : "batch-result-row";
          const left = document.createElement("div");
          const title = document.createElement("div");
          title.textContent = item.error ? item.filename : item.redacted_filename;
          if (!item.error && item.audit) {
            const badge = document.createElement("span");
            const hasWarn = item.audit.warnings && item.audit.warnings.length > 0;
            badge.className = hasWarn ? "audit-badge warning" : "audit-badge ok";
            if (item.kind === "image") {
              badge.textContent = item.audit.exif_stripped ? (hasWarn ? "⚠ 樣式" : "✓ EXIF=0") : "⚠ EXIF";
            } else if (item.kind === "pdf") {
              badge.textContent = (item.audit.residual_text_chars === 0 && item.audit.metadata_cleared)
                ? (hasWarn ? "⚠ 樣式" : "✓ 零文字層")
                : "⚠ 檢查";
            } else {
              badge.textContent = item.audit.residual_pii_count > 0 ? `⚠ 殘留${item.audit.residual_pii_count}` : "✓ 無殘留";
            }
            if (hasWarn) badge.title = item.audit.warnings.join("\n");
            title.appendChild(badge);
          }
          const meta = document.createElement("div");
          meta.className = "batch-result-meta";
          const kindLabel = item.kind === "pdf" ? "PDF（光柵化）" : (item.kind === "image" ? "圖片（無 EXIF）" : "文字");
          meta.textContent = item.error
            ? `失敗：${item.error}`
            : `${kindLabel} · 遮蔽 ${item.hit_count} 處 · ${(item.size_bytes / 1024).toFixed(1)} KB`;
          left.append(title, meta);
          row.appendChild(left);
          if (!item.error) {
            const dl = document.createElement("a");
            dl.className = "btn btn-secondary btn-sm";
            dl.href = `/api/batch/${data.batch_id}/file/${item.file_id}`;
            dl.download = item.redacted_filename;
            dl.textContent = "下載";
            row.appendChild(dl);
          }
          resultsList.appendChild(row);
        });

        mappingList.innerHTML = "";
        if (batchState.mappings.length > 0) {
          mappingCard.classList.remove("hidden");
          batchState.mappings.forEach((m) => {
            const chip = document.createElement("div");
            chip.className = "mapping-chip";
            const ph = document.createElement("span");
            ph.className = "mapping-ph";
            ph.textContent = m.placeholder;
            const orig = document.createElement("span");
            orig.textContent = `${m.original} (×${m.count})`;
            chip.append(ph, orig);
            mappingList.appendChild(chip);
          });
        } else {
          mappingCard.classList.add("hidden");
        }
        showToast(`批次去敏完成：${okCount}/${data.files.length} 檔`, "success");
      } catch (err) {
        showToast(err.message || "批次去敏失敗", "error");
      } finally {
        hideLoading();
      }
    });

    btnZip.addEventListener("click", () => {
      if (!batchState.batchId) return;
      window.location.href = `/api/batch/${batchState.batchId}/download`;
    });

    btnRestore.addEventListener("click", async () => {
      const text = aiReply.value || "";
      if (!text.trim() || !batchState.mappings.length) return;
      try {
        const res = await fetch("/api/text/restore", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, mappings: batchState.mappings }),
        });
        if (!res.ok) throw new Error("還原失敗");
        const data = await res.json();
        restoredOut.value = data.restored_text || "";
        showToast(t("toast_restore_ok"), "success");
      } catch (err) {
        showToast(err.message || "還原失敗", "error");
      }
    });

    btnCopyRestore.addEventListener("click", async () => {
      if (!restoredOut.value) return;
      try {
        await navigator.clipboard.writeText(restoredOut.value);
        showToast(t("toast_copy_restored_ok"), "success");
      } catch {
        showToast("複製失敗", "error");
      }
    });

    updateCount();
    updateFilesUI();
  }

  document.addEventListener("DOMContentLoaded", () => {
    init();
    initBatchMode();
  });
})();
