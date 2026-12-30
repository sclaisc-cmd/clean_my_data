/**
 * Memory-only batch manual keyword redaction for multiple text and PDF files.
 * Zero localStorage / sessionStorage / IndexedDB usage.
 */
import { auditImageBytes, auditPdfMeta, auditRedactedText } from "./audit.js";
import { detectText, redactText, restoreText } from "./detector.js";
import { formatRulesCsv, formatRulesTxt, parseKeywordRules } from "./keyword_rules.js";
import { redactBuffer } from "./pixels.js";
import { detectVisualPii } from "./visual.js";
import { computeSubBbox, deduplicateBoxes, groupPdfTextItemsToLines } from "./visual_math.js";
import { buildZip } from "./zip.js";

const MAX_BATCH_FILES = 20;
const MAX_TEXT_BYTES = 5 * 1024 * 1024;
const MAX_PDF_PAGES = 30;
const MAX_PAGE_SIDE = 1800;
const MAX_IMAGE_SIDE = 2400;
const JPEG_QUALITY = 0.88;
const TEXT_EXTS = new Set([".txt", ".md", ".csv", ".log", ".json", ".tsv", ".ini", ".yaml", ".yml"]);
const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp"]);

let pdfjsPromise = null;
let pdfLibPromise = null;

async function getPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import("../vendor/pdfjs/pdf.min.mjs").then((mod) => {
      mod.GlobalWorkerOptions.workerSrc = "./vendor/pdfjs/pdf.worker.min.mjs";
      return mod;
    });
  }
  return pdfjsPromise;
}

function getPdfLib() {
  if (window.PDFLib) return Promise.resolve(window.PDFLib);
  if (!pdfLibPromise) {
    pdfLibPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "./vendor/pdf-lib.min.js";
      s.async = true;
      s.onload = () => resolve(window.PDFLib);
      s.onerror = () => reject(new Error("無法載入 PDF 匯出模組"));
      document.head.appendChild(s);
    });
  }
  return pdfLibPromise;
}

function getExt(name) {
  const idx = String(name ?? "").lastIndexOf(".");
  return idx >= 0 ? String(name).slice(idx).toLowerCase() : "";
}

function makeRedactedFilename(original) {
  const ext = getExt(original);
  const base = ext ? original.slice(0, -ext.length) : original;
  return `${base || "file"}_redacted${ext || ".txt"}`;
}

function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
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

export function initBatchEditor(showToast, getSharedOptions) {
  const rulesInput = document.getElementById("batch-rules-input");
  const ruleCount = document.getElementById("batch-rule-count");
  const rulesImportInput = document.getElementById("batch-rules-import");
  const btnDownloadTemplate = document.getElementById("batch-rules-download-template");
  const btnExportCsv = document.getElementById("batch-rules-export-csv");
  const btnExportTxt = document.getElementById("batch-rules-export-txt");
  const btnClearRules = document.getElementById("batch-rules-clear");

  const chkManualOnly = document.getElementById("batch-manual-only");
  const chkCaseSensitive = document.getElementById("batch-case-sensitive");
  const imgFormatSelect = document.getElementById("batch-image-format");
  const styleSelect = document.getElementById("batch-style");

  const filesInput = document.getElementById("batch-files-input");
  const dropzone = document.getElementById("batch-dropzone");
  const btnRun = document.getElementById("batch-run");
  const selectedInfo = document.getElementById("batch-selected-info");

  const resultsWrap = document.getElementById("batch-results-wrap");
  const resultsSummary = document.getElementById("batch-results-summary");
  const auditBanner = document.getElementById("batch-audit-banner");
  const resultsList = document.getElementById("batch-results-list");
  const btnDownloadZip = document.getElementById("batch-download-zip");
  const btnClearAll = document.getElementById("batch-clear-all");

  const mappingWrap = document.getElementById("batch-mapping-wrap");
  const mappingList = document.getElementById("batch-mapping-list");
  const restoreInput = document.getElementById("batch-restore-input");
  const restoreOutput = document.getElementById("batch-restore-output");
  const btnRestore = document.getElementById("batch-restore-btn");
  const btnCopyRestore = document.getElementById("batch-copy-restore");

  if (!rulesInput || !filesInput) return;

  // Strictly memory-only state
  let queuedFiles = [];
  let batchResults = []; // [{ filename, redactedFilename, kind, hitCount, sizeBytes, blob, audit, error }]
  let sharedMappings = [];

  const getUiLang = () => (getSharedOptions?.().uiLang === "en" ? "en" : "zh");

  function getParsedRules() {
    return parseKeywordRules(rulesInput.value, { caseSensitive: chkCaseSensitive.checked });
  }

  function updateRuleCount() {
    const rules = getParsedRules();
    const mapped = rules.filter((r) => r.replacement).length;
    if (getUiLang() === "en") {
      ruleCount.textContent =
        mapped > 0
          ? `Parsed ${rules.length} rules (${mapped} aliased)`
          : `Parsed ${rules.length} keyword(s)`;
    } else {
      ruleCount.textContent =
        mapped > 0 ? `已解析 ${rules.length} 條規則（${mapped} 條指定代號）` : `已解析 ${rules.length} 條關鍵字`;
    }
  }

  function updateSelectedInfo() {
    if (queuedFiles.length === 0) {
      selectedInfo.textContent =
        getUiLang() === "en"
          ? "No files selected (text / images / PDF, max 20 files)"
          : "尚未選擇檔案（支援文字檔／圖片／PDF，上限 20 檔）";
      btnRun.disabled = true;
    } else {
      selectedInfo.textContent =
        getUiLang() === "en"
          ? `Selected ${queuedFiles.length} file(s), ready to redact`
          : `已選擇 ${queuedFiles.length} 個檔案，準備套用規則`;
      btnRun.disabled = false;
    }
  }

  function renderMappings() {
    if (sharedMappings.length === 0) {
      mappingWrap.classList.add("hidden");
      mappingList.innerHTML = "";
      return;
    }
    mappingWrap.classList.remove("hidden");
    mappingList.innerHTML = "";
    for (const m of sharedMappings) {
      const row = document.createElement("div");
      row.className = "mapping-item";
      const ph = document.createElement("span");
      ph.className = "ph";
      ph.textContent = m.placeholder;
      const orig = document.createElement("span");
      orig.className = "orig";
      orig.textContent = m.original;
      const cnt = document.createElement("span");
      cnt.className = "muted-tag";
      cnt.textContent = `×${m.count}`;
      row.append(ph, orig, cnt);
      mappingList.appendChild(row);
    }
  }

  function renderResults() {
    const en = getUiLang() === "en";
    if (batchResults.length === 0) {
      resultsWrap.classList.add("hidden");
      resultsList.innerHTML = "";
      if (auditBanner) auditBanner.classList.add("hidden");
      return;
    }
    resultsWrap.classList.remove("hidden");
    resultsList.innerHTML = "";
    const okItems = batchResults.filter((r) => !r.error);
    const totalHits = batchResults.reduce((s, r) => s + (r.hitCount || 0), 0);
    resultsSummary.textContent = en
      ? `Done ${okItems.length} / ${batchResults.length} file(s), ${totalHits} redaction(s)`
      : `完成 ${okItems.length} / ${batchResults.length} 檔，共遮蔽 ${totalHits} 處`;
    btnDownloadZip.disabled = okItems.length === 0;

    if (auditBanner) {
      const warnTotal = okItems.reduce((s, r) => s + (r.audit?.warnings?.length || 0), 0);
      const residualTextTotal = okItems.reduce((s, r) => s + (r.audit?.residualCount || 0), 0);
      const imgTotal = okItems.filter((r) => r.kind === "image").length;
      const imgClean = okItems.filter((r) => r.kind === "image" && r.audit?.exifStripped).length;
      const pdfTotal = okItems.filter((r) => r.kind === "pdf").length;
      const pdfClean = okItems.filter(
        (r) => r.kind === "pdf" && r.audit?.residualTextChars === 0 && r.audit?.metadataCleared,
      ).length;
      const parts = [];
      if (imgTotal > 0) parts.push(en ? `EXIF stripped ${imgClean}/${imgTotal}` : `圖片 EXIF 清除 ${imgClean}/${imgTotal}`);
      if (pdfTotal > 0) parts.push(en ? `PDF clean ${pdfClean}/${pdfTotal}` : `PDF 文字層清除 ${pdfClean}/${pdfTotal}`);
      if (residualTextTotal > 0) {
        parts.push(en ? `${residualTextTotal} residual text hit(s)` : `文字疑似殘留 ${residualTextTotal} 處`);
      }
      if (warnTotal > 0) {
        auditBanner.className = "audit-banner warning";
        auditBanner.textContent = en
          ? `⚠ Security check: ${parts.join(" · ")} (${warnTotal} notice(s) — please review).`
          : `⚠ 安全體檢：${parts.join(" · ")}（共 ${warnTotal} 項提醒，請人工複核）。`;
      } else {
        auditBanner.className = "audit-banner ok";
        auditBanner.textContent = en
          ? `✓ Security check passed${parts.length ? ` · ${parts.join(" · ")}` : ""}`
          : `✓ 安全體檢通過${parts.length ? ` · ${parts.join(" · ")}` : ""}`;
      }
    }

    for (const item of batchResults) {
      const row = document.createElement("div");
      row.className = item.error ? "batch-item error" : "batch-item";

      const info = document.createElement("div");
      info.className = "batch-item-info";
      const head = document.createElement("div");
      head.className = "batch-item-head";
      const nameEl = document.createElement("div");
      nameEl.className = "batch-item-name";
      nameEl.textContent = item.error ? item.filename : item.redactedFilename;
      head.appendChild(nameEl);

      if (!item.error && item.audit) {
        const hasWarn = (item.audit.warnings?.length || 0) > 0;
        const badge = document.createElement("span");
        badge.className = hasWarn ? "audit-badge warning" : "audit-badge ok";
        if (item.kind === "image") {
          badge.textContent = item.audit.exifStripped
            ? hasWarn
              ? en
                ? "⚠ Style"
                : "⚠ 樣式"
              : "✓ EXIF=0"
            : "⚠ EXIF";
        } else if (item.kind === "pdf") {
          badge.textContent =
            item.audit.residualTextChars === 0 && item.audit.metadataCleared
              ? hasWarn
                ? en
                  ? "⚠ Style"
                  : "⚠ 樣式"
                : en
                  ? "✓ Text=0"
                  : "✓ 文字層=0"
              : en
                ? "⚠ Meta"
                : "⚠ 殘留";
        } else {
          badge.textContent =
            item.audit.residualCount > 0
              ? en
                ? `⚠ ${item.audit.residualCount} left`
                : `⚠ 殘留${item.audit.residualCount}`
              : en
                ? "✓ Clean"
                : "✓ 無殘留";
        }
        if (hasWarn) badge.title = item.audit.warnings.join("\n");
        head.appendChild(badge);
      }

      const kindLabel =
        item.kind === "pdf"
          ? en
            ? "PDF (rasterized)"
            : "PDF（光柵化）"
          : item.kind === "image"
            ? en
              ? "Image"
              : "圖片"
            : en
              ? "Text"
              : "文字";
      const metaEl = document.createElement("div");
      metaEl.className = "batch-item-meta";
      metaEl.textContent = item.error
        ? `${en ? "Failed" : "失敗"}：${item.error}`
        : `${kindLabel} · ${en ? `${item.hitCount} redacted` : `遮蔽 ${item.hitCount} 處`} · ${formatBytes(item.sizeBytes)}`;
      info.append(head, metaEl);
      row.appendChild(info);

      if (!item.error && item.blob) {
        const dlBtn = document.createElement("button");
        dlBtn.type = "button";
        dlBtn.className = "btn secondary batch-dl-btn";
        dlBtn.textContent = en ? "Download" : "下載";
        dlBtn.addEventListener("click", () => triggerDownload(item.blob, item.redactedFilename));
        row.appendChild(dlBtn);
      }
      resultsList.appendChild(row);
    }
  }

  async function decodeImageFile(file) {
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
        // Fallback below.
      }
    }
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error(getUiLang() === "en" ? "Cannot decode image" : "無法載入圖片"));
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

  async function redactImageBytes(file, style, imgFormat, uiLang) {
    let decoded;
    try {
      decoded = await decodeImageFile(file);
      const longest = Math.max(decoded.width, decoded.height);
      const ratio = longest > MAX_IMAGE_SIDE ? MAX_IMAGE_SIDE / longest : 1;
      const w = Math.max(1, Math.round(decoded.width * ratio));
      const h = Math.max(1, Math.round(decoded.height * ratio));
      const off = document.createElement("canvas");
      off.width = w;
      off.height = h;
      const octx = off.getContext("2d", { willReadFrequently: true });
      octx.fillStyle = "#ffffff";
      octx.fillRect(0, 0, w, h);
      decoded.draw(octx, w, h);

      let boxes = [];
      try {
        const detected = await detectVisualPii(off);
        boxes = deduplicateBoxes(detected.boxes || [], 0.55);
      } catch {
        // Keep image export functional even if optional visual model fails.
      }

      if (boxes.length > 0) {
        const imgData = octx.getImageData(0, 0, w, h);
        redactBuffer(imgData, boxes, {
          style,
          color: "#111827",
          mosaicSize: 16,
          blurStrength: 30,
        });
        octx.putImageData(imgData, 0, 0);
      }

      const ext = getExt(file.name);
      const targetFmt =
        imgFormat === "png" || imgFormat === "jpeg"
          ? imgFormat
          : ext === ".png" || file.type === "image/png"
            ? "png"
            : "jpeg";
      const mime = targetFmt === "png" ? "image/png" : "image/jpeg";
      const quality = targetFmt === "jpeg" ? JPEG_QUALITY : undefined;
      const blob = await new Promise((resolve) => off.toBlob(resolve, mime, quality));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const audit = auditImageBytes(bytes, mime, style, uiLang);
      const base = ext ? file.name.slice(0, -ext.length) : file.name;
      const outExt = targetFmt === "png" ? ".png" : ".jpg";
      return { blob, hitCount: boxes.length, audit, outExt, base: base || "image" };
    } finally {
      decoded?.cleanup();
    }
  }

  async function redactPdfBytes(file, detectOpts, style, uiLang) {
    const pdfjs = await getPdfJs();
    const { PDFDocument } = await getPdfLib();
    const bytes = new Uint8Array(await file.arrayBuffer());
    const doc = await pdfjs.getDocument({ data: bytes }).promise;
    if (doc.numPages === 0) throw new Error(uiLang === "en" ? "PDF has no pages" : "PDF 沒有任何頁面");
    if (doc.numPages > MAX_PDF_PAGES) {
      throw new Error(uiLang === "en" ? `Exceeds ${MAX_PDF_PAGES} page limit` : `超過頁數上限 ${MAX_PDF_PAGES} 頁`);
    }

    const outDoc = await PDFDocument.create();
    let hitCount = 0;

    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const baseVp = page.getViewport({ scale: 1.0 });
      const rawScale = 1.6;
      const maxSide = Math.max(baseVp.width, baseVp.height) * rawScale;
      const scale = maxSide > MAX_PAGE_SIDE ? MAX_PAGE_SIDE / Math.max(baseVp.width, baseVp.height) : rawScale;
      const vp = page.getViewport({ scale });

      const w = Math.max(1, Math.round(vp.width));
      const h = Math.max(1, Math.round(vp.height));
      const off = document.createElement("canvas");
      off.width = w;
      off.height = h;
      const octx = off.getContext("2d", { willReadFrequently: true });
      octx.fillStyle = "#ffffff";
      octx.fillRect(0, 0, w, h);
      await page.render({ canvasContext: octx, viewport: vp }).promise;

      let boxes = [];
      try {
        const textContent = await page.getTextContent();
        const lines = groupPdfTextItemsToLines(textContent.items, (tx, ty) =>
          vp.convertToViewportPoint(tx, ty),
        );
        for (const line of lines) {
          const spans = detectText(line.text, detectOpts);
          for (const sp of spans) {
            const bb = computeSubBbox(line, sp.start, sp.end, w, h, 3, 2);
            boxes.push({ ...bb, score: sp.confidence ?? 0.9, category: sp.category });
          }
        }
        boxes = deduplicateBoxes(boxes, 0.65);
      } catch {
        // Scanned PDF without text layer.
      }

      hitCount += boxes.length;
      if (boxes.length > 0) {
        const imgData = octx.getImageData(0, 0, w, h);
        redactBuffer(imgData, boxes, {
          style,
          color: "#111827",
          mosaicSize: 16,
          blurStrength: 30,
        });
        octx.putImageData(imgData, 0, 0);
      }

      const pngBlob = await new Promise((resolve) => off.toBlob(resolve, "image/png"));
      const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
      const embedded = await outDoc.embedPng(pngBytes);
      const outPage = outDoc.addPage([w, h]);
      outPage.drawImage(embedded, { x: 0, y: 0, width: w, height: h });
    }

    outDoc.setTitle("");
    outDoc.setAuthor("");
    outDoc.setSubject("");
    outDoc.setKeywords([]);
    outDoc.setProducer("");
    outDoc.setCreator("");

    const outBytes = await outDoc.save();
    const audit = auditPdfMeta({ residualChars: 0, metadataCleared: true, style, uiLang });
    return { blob: new Blob([outBytes], { type: "application/pdf" }), hitCount, audit };
  }

  async function runBatch() {
    const uiLang = getUiLang();
    const en = uiLang === "en";
    if (queuedFiles.length === 0) {
      showToast(en ? "Please select files first" : "請先選擇要處理的檔案", "err");
      return;
    }
    const rules = getParsedRules();
    const manualOnly = chkManualOnly.checked;
    const caseSensitive = chkCaseSensitive.checked;
    if (manualOnly && rules.length === 0) {
      showToast(
        en
          ? "Enter or import keyword rules first in manual-only mode"
          : "「僅手動關鍵字」模式下，請先輸入或匯入關鍵字規則",
        "err",
      );
      return;
    }

    const shared = typeof getSharedOptions === "function" ? getSharedOptions() : {};
    const imgFormat = imgFormatSelect?.value || "auto";
    const style = styleSelect?.value || "solid";
    const detectOpts = {
      categories: shared.categories,
      customRules: rules,
      caseSensitive,
      manualOnly,
      lang: shared.lang || "zh",
    };

    btnRun.disabled = true;
    showToast(
      en
        ? `Processing ${queuedFiles.length} file(s) locally…`
        : `正在本機批次處理 ${queuedFiles.length} 個檔案…`,
    );

    const results = [];
    let mappings = [];
    const usedNames = new Set();
    const uniqueName = (name) => {
      if (!usedNames.has(name)) {
        usedNames.add(name);
        return name;
      }
      const ext = getExt(name);
      const base = ext ? name.slice(0, -ext.length) : name;
      let idx = 2;
      while (usedNames.has(`${base}_${idx}${ext}`)) idx++;
      const out = `${base}_${idx}${ext}`;
      usedNames.add(out);
      return out;
    };

    for (const file of queuedFiles) {
      const ext = getExt(file.name);
      const isImage = IMAGE_EXTS.has(ext) || file.type.startsWith("image/");
      const outName = uniqueName(makeRedactedFilename(file.name));
      try {
        if (file.size === 0) throw new Error(en ? "File is empty" : "檔案內容為空");
        if (ext === ".pdf") {
          const { blob, hitCount, audit } = await redactPdfBytes(file, detectOpts, style, uiLang);
          results.push({
            filename: file.name,
            redactedFilename: outName,
            kind: "pdf",
            hitCount,
            sizeBytes: blob.size,
            blob,
            audit,
            error: null,
          });
        } else if (isImage) {
          const { blob, hitCount, audit, outExt, base } = await redactImageBytes(
            file,
            style,
            imgFormat,
            uiLang,
          );
          const imgOutName = uniqueName(`${base}_redacted${outExt}`);
          results.push({
            filename: file.name,
            redactedFilename: imgOutName,
            kind: "image",
            hitCount,
            sizeBytes: blob.size,
            blob,
            audit,
            error: null,
          });
        } else if (TEXT_EXTS.has(ext) || file.type.startsWith("text/")) {
          if (file.size > MAX_TEXT_BYTES) {
            throw new Error(en ? "Text file too large (max 5 MB)" : "文字檔案過大（上限 5 MB）");
          }
          const text = await file.text();
          const beforeCounts = new Map(mappings.map((m) => [`${m.category}\u0000${m.original.trim()}`, m.count]));
          const res = redactText(text, { ...detectOpts, existingMappings: mappings });
          mappings = res.mappings;
          const hitCount = mappings.reduce((sum, m) => {
            const k = `${m.category}\u0000${m.original.trim()}`;
            return sum + (m.count - (beforeCounts.get(k) ?? 0));
          }, 0);
          const audit = auditRedactedText(res.redacted, {
            ...detectOpts,
            mappings,
            uiLang,
          });
          const blob = new Blob([res.redacted], { type: "text/plain;charset=utf-8" });
          results.push({
            filename: file.name,
            redactedFilename: outName,
            kind: "text",
            hitCount,
            sizeBytes: blob.size,
            blob,
            audit,
            error: null,
          });
        } else {
          throw new Error(`${en ? "Unsupported file format" : "不支援的檔案格式"}：${ext || "unknown"}`);
        }
      } catch (err) {
        results.push({
          filename: file.name,
          redactedFilename: outName,
          kind: ext === ".pdf" ? "pdf" : isImage ? "image" : "text",
          hitCount: 0,
          sizeBytes: 0,
          blob: null,
          audit: null,
          error: err?.message || String(err),
        });
      }
    }

    batchResults = results;
    sharedMappings = mappings;
    renderResults();
    renderMappings();
    btnRun.disabled = false;

    const okCount = results.filter((r) => !r.error).length;
    const totalHits = results.reduce((s, r) => s + r.hitCount, 0);
    showToast(
      en
        ? `Batch complete: ${okCount}/${results.length} file(s), ${totalHits} redaction(s)`
        : `批次去敏完成：${okCount}/${results.length} 檔，共遮蔽 ${totalHits} 處`,
      okCount > 0 ? "ok" : "err",
    );
  }

  function queueFiles(fileList) {
    const arr = [...(fileList || [])];
    if (arr.length === 0) return;
    if (arr.length > MAX_BATCH_FILES) {
      showToast(`單批最多支援 ${MAX_BATCH_FILES} 個檔案`, "err");
      queuedFiles = arr.slice(0, MAX_BATCH_FILES);
    } else {
      queuedFiles = arr;
    }
    updateSelectedInfo();
  }

  // Event listeners
  rulesInput.addEventListener("input", updateRuleCount);
  chkCaseSensitive.addEventListener("change", updateRuleCount);

  rulesImportInput.addEventListener("change", async () => {
    const file = rulesImportInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const existing = rulesInput.value.trim();
      rulesInput.value = existing ? `${existing}\n${text.trim()}` : text.trim();
      updateRuleCount();
      showToast(`已匯入規則檔（目前 ${getParsedRules().length} 條，僅存記憶體）`, "ok");
    } catch (err) {
      showToast(`匯入失敗：${err?.message || err}`, "err");
    } finally {
      rulesImportInput.value = "";
    }
  });

  if (btnDownloadTemplate) {
    btnDownloadTemplate.addEventListener("click", () => {
      const sample = [
        { keyword: "王小明", replacement: "客戶A", group: "姓名" },
        { keyword: "陳大文", replacement: "客戶B", group: "姓名" },
        { keyword: "大華有限公司", replacement: "公司A", group: "機構" },
        { keyword: "ABC Holdings Limited", replacement: "Company B", group: "機構" },
        { keyword: "秘密專案代號", replacement: "", group: "專案" },
      ];
      triggerDownload(new Blob([formatRulesCsv(sample)], { type: "text/csv;charset=utf-8" }), "keyword-rules-template.csv");
      showToast(getUiLang() === "en" ? "CSV template downloaded" : "已下載 CSV 範本", "ok");
    });
  }

  btnExportCsv.addEventListener("click", () => {
    const rules = getParsedRules();
    if (rules.length === 0) {
      showToast("目前沒有可匯出的規則", "err");
      return;
    }
    triggerDownload(new Blob([formatRulesCsv(rules)], { type: "text/csv;charset=utf-8" }), "keyword-rules.csv");
    showToast("已匯出 CSV 規則檔", "ok");
  });

  btnExportTxt.addEventListener("click", () => {
    const rules = getParsedRules();
    if (rules.length === 0) {
      showToast("目前沒有可匯出的規則", "err");
      return;
    }
    triggerDownload(new Blob([formatRulesTxt(rules)], { type: "text/plain;charset=utf-8" }), "keyword-rules.txt");
    showToast("已匯出 TXT 規則檔", "ok");
  });

  btnClearRules.addEventListener("click", () => {
    rulesInput.value = "";
    updateRuleCount();
    showToast("已清空記憶體中的關鍵字規則", "ok");
  });

  filesInput.addEventListener("change", () => {
    queueFiles(filesInput.files);
    filesInput.value = "";
  });

  dropzone.addEventListener("dragover", (ev) => ev.preventDefault());
  dropzone.addEventListener("drop", (ev) => {
    ev.preventDefault();
    queueFiles(ev.dataTransfer?.files);
  });

  btnRun.addEventListener("click", runBatch);

  btnDownloadZip.addEventListener("click", async () => {
    const okItems = batchResults.filter((r) => !r.error && r.blob);
    if (okItems.length === 0) return;
    try {
      const entries = [];
      for (const item of okItems) {
        entries.push({
          name: item.redactedFilename,
          data: new Uint8Array(await item.blob.arrayBuffer()),
        });
      }
      const zipBytes = buildZip(entries);
      const zipBlob = new Blob([zipBytes], { type: "application/zip" });
      triggerDownload(zipBlob, "clean_redacted_batch.zip");
      showToast(`已打包下載 ZIP（共 ${entries.length} 檔）`, "ok");
    } catch (err) {
      showToast(`ZIP 打包失敗：${err?.message || err}`, "err");
    }
  });

  btnClearAll.addEventListener("click", () => {
    queuedFiles = [];
    batchResults = [];
    sharedMappings = [];
    restoreInput.value = "";
    restoreOutput.value = "";
    updateSelectedInfo();
    renderResults();
    renderMappings();
    showToast("已清除批次暫存與結果", "ok");
  });

  btnRestore.addEventListener("click", () => {
    const src = restoreInput.value;
    if (!src.trim()) {
      showToast("請先貼上含有代號的 AI 回覆", "err");
      return;
    }
    if (sharedMappings.length === 0) {
      showToast("目前沒有批次代號對照表", "err");
      return;
    }
    restoreOutput.value = restoreText(src, sharedMappings);
    showToast("已還原 AI 回覆內容", "ok");
  });

  btnCopyRestore.addEventListener("click", async () => {
    const val = restoreOutput.value;
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      showToast("已複製還原結果", "ok");
    } catch {
      showToast("無法自動複製，請長按手動拷貝", "err");
    }
  });

  updateRuleCount();
  updateSelectedInfo();

  return {
    refreshLanguage() {
      updateRuleCount();
      updateSelectedInfo();
      renderResults();
    },
  };
}
