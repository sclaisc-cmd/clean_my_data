/**
 * Zero-dependency UI internationalization (Traditional Chinese / English) for the offline Web App.
 * Language state lives strictly in memory (zero localStorage / sessionStorage usage).
 */

export const I18N = {
  zh: {
    brandSub: "資料只在此裝置本機處理，不會上傳",
    tabText: "文字去敏",
    tabImage: "圖片遮蔽",
    tabPdf: "PDF 去敏",
    tabBatch: "批次去敏",

    // Text tab
    textInputLabel: "原始文字",
    textInputPlaceholder: "貼上要問 AI 的對話、報表、Log 或程式碼…",
    btnSample: "範例",
    btnPaste: "貼上",
    btnClearText: "清空",
    optsDetectSummary: "偵測設定",
    customKwLabel: "自訂敏感詞（支援「關鍵字 => 代號」或換行／逗號分隔）",
    customKwPlaceholder: "王小明 => 客戶A\nABC公司, 專案代號",
    chkManualOnly: "僅手動關鍵字",
    chkCaseSensitive: "區分大小寫",
    placeholderLangLabel: "代號語言",
    btnRedact: "立即去敏",
    textOutputLabel: "去敏結果（可貼給 AI）",
    textOutputPlaceholder: "結果會顯示在這裡",
    btnCopyOut: "複製結果",
    btnShareOut: "分享",
    mappingLabel: "代號對照表（點「略過」可取消該項遮蔽）",
    restoreSummary: "還原 AI 回覆",
    restoreInputLabel: "貼上含代號的 AI 回覆",
    restoreInputPlaceholder: "例如：請聯絡 [姓名_1]…",
    btnRestore: "一鍵還原",
    restoreOutputLabel: "還原結果",
    btnCopyRestore: "複製還原結果",
    auditTextOk: "✓ 二次掃描完成：未發現疑似殘留敏感資訊。",
    auditTextWarnPrefix: "⚠ 二次掃描發現",
    auditTextWarnMid: "處疑似殘留敏感資訊",
    auditTextWarnSuffix: "，請人工複核後再貼給 AI。",

    // Image tab
    imgDzTitle: "選擇要遮蔽的圖片",
    imgDzSub: "匯出時會重新繪製像素，自動移除 EXIF／GPS 等中繼資料",
    btnPickPhoto: "拍照或相簿",
    btnPasteImage: "貼上圖片",
    pasteZonePlaceholder: "長按這裡選「貼上」（支援截圖／網頁圖片）",
    imgHintDefault: "用手指在圖片上拖曳框選要遮蔽的區域；點一下現有的框可刪除。",
    btnDetectVisual: "自動偵測人臉／QR",
    btnUndo: "復原",
    btnClearBoxes: "清除全部",
    btnPreview: "預覽結果",
    btnBackEdit: "返回編輯",
    styleLabel: "遮蔽樣式",
    styleSolid: "實心",
    styleMosaic: "馬賽克",
    styleBlur: "模糊",
    colorLabel: "顏色",
    mosaicLabel: "顆粒",
    blurLabel: "強度",
    exportFormatLabel: "匯出格式",
    fmtJpg: "JPG（較小）",
    fmtPng: "PNG（清晰）",
    btnExportImg: "分享／儲存圖片",
    btnDownloadJpg: "下載 JPG",
    btnDownloadPng: "下載 PNG",
    btnNewImage: "換一張圖片",

    // PDF tab
    pdfDzTitle: "選擇要保護的 PDF",
    pdfDzSub: "自動偵測文字層個資，並支援人臉／QR 偵測；匯出為純影像光柵化 PDF，徹底清除隱藏文字與中繼資料（上限 30 頁）",
    btnPickPdf: "選擇 PDF 檔案",
    pdfPrev: "上一頁",
    pdfNext: "下一頁",
    pdfHintDefault: "拖曳框選要遮蔽的區域；點一下現有的框可刪除。",
    pdfDetectVisual: "偵測本頁人臉／QR",
    pdfClearPage: "清除本頁",
    pdfExport: "分享／儲存 PDF",
    pdfDownload: "下載乾淨 PDF",
    pdfNew: "換一份 PDF",

    // Batch tab
    batchStep1Label: "1. 手動關鍵字規則（僅存記憶體，關閉分頁即清空）",
    batchRulesPlaceholder: "每行一條，支援以下格式：\n王小明 => 客戶A\nABC有限公司 -> [公司_1]\n機密專案代號\n或匯入 CSV（關鍵字,代號）",
    batchImportRules: "匯入 .txt/.csv",
    batchDownloadTemplate: "下載範本",
    batchExportCsv: "匯出 CSV",
    batchExportTxt: "匯出 TXT",
    batchClearRules: "清空",
    batchManualOnly: "僅手動關鍵字（停用自動個資偵測）",
    batchStep2Label: "2. 選擇多個文字檔、圖片或 PDF 批次去敏",
    batchDzTitle: "拖放多個檔案至此，或點擊選擇",
    batchSelectedEmpty: "尚未選擇檔案（支援文字檔／圖片／PDF，上限 20 檔）",
    batchPickFiles: "選擇多個檔案",
    batchImgFmtLabel: "圖片輸出格式",
    batchImgFmtAuto: "自動（保留 JPG/PNG）",
    batchStyleLabel: "圖片／PDF 遮蔽樣式",
    batchRun: "開始批次去敏",
    batchDownloadZip: "打包下載 ZIP",
    batchClearAll: "清除暫存",
    batchMappingLabel: "批次合併代號對照表（僅存記憶體）",
    batchRestoreSummary: "還原 AI 回覆（批次對照表）",
    batchRestoreInputLabel: "貼上含代號或自訂名稱的 AI 回覆",
    batchRestorePlaceholder: "例如：請通知 客戶A 或 [姓名_1]…",
  },
  en: {
    brandSub: "Processed locally on this device — never uploaded",
    tabText: "Text",
    tabImage: "Image",
    tabPdf: "PDF",
    tabBatch: "Batch",

    // Text tab
    textInputLabel: "Original Text",
    textInputPlaceholder: "Paste chats, reports, logs, or code before sharing with AI…",
    btnSample: "Sample",
    btnPaste: "Paste",
    btnClearText: "Clear",
    optsDetectSummary: "Detection Settings",
    customKwLabel: "Custom Keywords (supports \"term => alias\" or newline/comma list)",
    customKwPlaceholder: "John Doe => Client A\nAcme Corp, ProjectX",
    chkManualOnly: "Manual keywords only",
    chkCaseSensitive: "Case sensitive",
    placeholderLangLabel: "Placeholder Language",
    btnRedact: "Redact Now",
    textOutputLabel: "Redacted Output (safe to paste to AI)",
    textOutputPlaceholder: "Redacted result will appear here",
    btnCopyOut: "Copy Result",
    btnShareOut: "Share",
    mappingLabel: "Placeholder Map (tap \"Skip\" to exclude an item)",
    restoreSummary: "Restore AI Reply",
    restoreInputLabel: "Paste AI reply containing placeholders",
    restoreInputPlaceholder: "e.g. Please contact [NAME_1]…",
    btnRestore: "Restore",
    restoreOutputLabel: "Restored Output",
    btnCopyRestore: "Copy Restored",
    auditTextOk: "✓ Secondary scan complete: no residual PII detected.",
    auditTextWarnPrefix: "⚠ Secondary scan found",
    auditTextWarnMid: "possible residual item(s)",
    auditTextWarnSuffix: ". Please review before sharing.",

    // Image tab
    imgDzTitle: "Select an Image to Redact",
    imgDzSub: "Pixels are re-rendered on export, stripping EXIF/GPS metadata automatically",
    btnPickPhoto: "Camera / Photos",
    btnPasteImage: "Paste Image",
    pasteZonePlaceholder: "Long-press here → Paste (screenshots / web images)",
    imgHintDefault: "Drag to draw a redaction box; tap an existing box to remove it.",
    btnDetectVisual: "Detect Faces / QR",
    btnUndo: "Undo",
    btnClearBoxes: "Clear All",
    btnPreview: "Preview",
    btnBackEdit: "Edit",
    styleLabel: "Redaction Style",
    styleSolid: "Solid",
    styleMosaic: "Mosaic",
    styleBlur: "Blur",
    colorLabel: "Color",
    mosaicLabel: "Block",
    blurLabel: "Strength",
    exportFormatLabel: "Export Format",
    fmtJpg: "JPG (Smaller)",
    fmtPng: "PNG (Sharp)",
    btnExportImg: "Share / Save Image",
    btnDownloadJpg: "Download JPG",
    btnDownloadPng: "Download PNG",
    btnNewImage: "Change Image",

    // PDF tab
    pdfDzTitle: "Select a PDF to Protect",
    pdfDzSub: "Auto-detects text-layer PII plus faces/QR; exports a rasterized image PDF with zero hidden text or metadata (max 30 pages)",
    btnPickPdf: "Choose PDF File",
    pdfPrev: "Prev",
    pdfNext: "Next",
    pdfHintDefault: "Drag to draw a redaction box; tap an existing box to remove it.",
    pdfDetectVisual: "Detect Faces / QR",
    pdfClearPage: "Clear Page",
    pdfExport: "Share / Save PDF",
    pdfDownload: "Download Clean PDF",
    pdfNew: "Change PDF",

    // Batch tab
    batchStep1Label: "1. Manual Keyword Rules (memory-only, cleared on close)",
    batchRulesPlaceholder: "One rule per line:\nJohn Doe => Client A\nAcme Ltd -> [COMPANY_1]\nSecretCode\nOr import CSV (keyword,alias)",
    batchImportRules: "Import .txt/.csv",
    batchDownloadTemplate: "Template",
    batchExportCsv: "Export CSV",
    batchExportTxt: "Export TXT",
    batchClearRules: "Clear",
    batchManualOnly: "Manual keywords only (disable auto PII detection)",
    batchStep2Label: "2. Select multiple text files, images, or PDFs",
    batchDzTitle: "Drop files here or tap to select",
    batchSelectedEmpty: "No files selected (text / images / PDF, max 20 files)",
    batchPickFiles: "Select Files",
    batchImgFmtLabel: "Image Export Format",
    batchImgFmtAuto: "Auto (keep JPG/PNG)",
    batchStyleLabel: "Image / PDF Style",
    batchRun: "Start Batch Redaction",
    batchDownloadZip: "Download ZIP",
    batchClearAll: "Clear All",
    batchMappingLabel: "Merged Placeholder Map (memory-only)",
    batchRestoreSummary: "Restore AI Reply (Batch Map)",
    batchRestoreInputLabel: "Paste AI reply with placeholders or custom aliases",
    batchRestorePlaceholder: "e.g. Notify Client A or [NAME_1]…",
  },
};

export function t(key, uiLang = "zh") {
  const dict = I18N[uiLang === "en" ? "en" : "zh"];
  return dict[key] ?? I18N.zh[key] ?? key;
}

export function applyUiLanguage(uiLang = "zh", root = document) {
  const lang = uiLang === "en" ? "en" : "zh";
  document.documentElement.lang = lang === "en" ? "en" : "zh-Hant";
  root.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key) el.textContent = t(key, lang);
  });
  root.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (key) el.setAttribute("placeholder", t(key, lang));
  });
  root.querySelectorAll("[data-i18n-data-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-data-placeholder");
    if (key) el.setAttribute("data-placeholder", t(key, lang));
  });
  root.querySelectorAll("[data-i18n-aria]").forEach((el) => {
    const key = el.getAttribute("data-i18n-aria");
    if (key) el.setAttribute("aria-label", t(key, lang));
  });
}
