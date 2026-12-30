/** Client-side PDF PII redaction (pdf.js render + text layer PII detection + pdf-lib rasterized export). */
import { styleRiskWarning } from "./audit.js";
import { detectText, looksLikeAddressContinuation } from "./detector.js";
import { clampBox, redactBuffer } from "./pixels.js";
import { detectVisualPii } from "./visual.js";
import { computeSubBbox, deduplicateBoxes, groupPdfTextItemsToLines } from "./visual_math.js";

const MAX_PDF_PAGES = 30;
const MAX_PAGE_SIDE = 1800;
const TAP_THRESHOLD_CSS_PX = 10;
const HIT_TOLERANCE_CSS_PX = 8;
const MIN_BOX_IMAGE_PX = 8;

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

export function initPdfEditor(showToast, getDetectOptions) {
  const fileInput = document.getElementById("pdf-file-input");
  const pdfEmpty = document.getElementById("pdf-empty");
  const pdfWork = document.getElementById("pdf-work");
  const canvas = document.getElementById("pdf-editor");
  const ctx = canvas.getContext("2d");
  const hint = document.getElementById("pdf-hint");
  const pageLabel = document.getElementById("pdf-page-label");

  const btnPrev = document.getElementById("pdf-prev");
  const btnNext = document.getElementById("pdf-next");
  const btnDetectVisual = document.getElementById("pdf-detect-visual");
  const btnUndo = document.getElementById("pdf-undo");
  const btnClear = document.getElementById("pdf-clear-boxes");
  const btnPreview = document.getElementById("pdf-preview");
  const btnExport = document.getElementById("pdf-export");
  const btnDownload = document.getElementById("pdf-download");
  const btnNew = document.getElementById("pdf-new");

  const styleBtns = [...document.querySelectorAll("[data-pdf-style]")];
  const swatches = [...document.querySelectorAll(".pdf-swatch")];
  const optSolid = document.getElementById("pdf-opt-solid");
  const optMosaic = document.getElementById("pdf-opt-mosaic");
  const optBlur = document.getElementById("pdf-opt-blur");
  const mosaicRange = document.getElementById("pdf-mosaic-range");
  const mosaicVal = document.getElementById("pdf-mosaic-val");
  const blurRange = document.getElementById("pdf-blur-range");
  const blurVal = document.getElementById("pdf-blur-val");

  let pages = []; // [{ canvas, ctx, width, height, boxes }]
  let pageIndex = 0;
  let previewMode = false;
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

  function curPage() {
    return pages[pageIndex] || null;
  }

  function updateControls() {
    const p = curPage();
    if (!p) return;
    pageLabel.textContent = `第 ${pageIndex + 1} / ${pages.length} 頁（${p.boxes.length} 處）`;
    btnPrev.disabled = pageIndex <= 0;
    btnNext.disabled = pageIndex >= pages.length - 1;
    hint.textContent =
      p.boxes.length > 0
        ? `本頁有 ${p.boxes.length} 個遮蔽框；拖曳可新增，點一下現有的框可刪除。`
        : "拖曳框選要遮蔽的區域；點一下現有的框可刪除。";
  }

  function render() {
    const p = curPage();
    if (!p) return;
    const { width: w, height: h } = p;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    if (previewMode) {
      const imgData = p.ctx.getImageData(0, 0, w, h);
      if (p.boxes.length > 0) redactBuffer(imgData, p.boxes, styleOpts);
      ctx.putImageData(imgData, 0, 0);
    } else {
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(p.canvas, 0, 0);
      const scaleHint = Math.max(1, Math.round(Math.max(w, h) / 450));
      for (const b of p.boxes) {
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

    updateControls();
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

  async function loadPdfFile(file) {
    if (!file || (file.type && file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf"))) {
      showToast("請選擇有效的 PDF 檔案", "err");
      return;
    }

    showToast("正在解析 PDF 頁面與偵測個資…");
    try {
      const pdfjs = await getPdfJs();
      const bytes = new Uint8Array(await file.arrayBuffer());
      const doc = await pdfjs.getDocument({ data: bytes }).promise;
      if (doc.numPages === 0) {
        showToast("PDF 沒有任何頁面", "err");
        return;
      }
      if (doc.numPages > MAX_PDF_PAGES) {
        showToast(`手機版單次最多支援 ${MAX_PDF_PAGES} 頁（目前 ${doc.numPages} 頁）`, "err");
        return;
      }

      const opts = typeof getDetectOptions === "function" ? getDetectOptions() : {};
      const nextPages = [];
      let totalHits = 0;

      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const baseVp = page.getViewport({ scale: 1.0 });
        const rawScale = 1.6;
        const maxSide = Math.max(baseVp.width, baseVp.height) * rawScale;
        const scale = maxSide > MAX_PAGE_SIDE ? (MAX_PAGE_SIDE / Math.max(baseVp.width, baseVp.height)) : rawScale;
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

        // Extract embedded text layer and run PII detection
        let boxes = [];
        try {
          const textContent = await page.getTextContent();
          const lines = groupPdfTextItemsToLines(textContent.items, (tx, ty) =>
            vp.convertToViewportPoint(tx, ty),
          );
          for (const line of lines) {
            const spans = detectText(line.text, opts);
            for (const sp of spans) {
              const bb = computeSubBbox(line, sp.start, sp.end, w, h, 3, 2);
              boxes.push({ ...bb, score: sp.confidence ?? 0.9, category: sp.category });
            }
          }
          // Multi-line address block continuation + sandwich rule (matches desktop app PR #8/#9)
          const lineHasAddr = (ln) => {
            const { x1: lx1, y1: ly1, x2: lx2, y2: ly2 } = ln.bbox;
            const lh = Math.max(1, ly2 - ly1);
            const lArea = Math.max(1, lx2 - lx1) * lh;
            return boxes.some((d) => {
              if (d.category !== "ADDRESS") return false;
              const ix1 = Math.max(lx1, d.x1);
              const iy1 = Math.max(ly1, d.y1);
              const ix2 = Math.min(lx2, d.x2);
              const iy2 = Math.min(ly2, d.y2);
              return ix2 > ix1 && iy2 > iy1 && (iy2 - iy1) >= 0.55 * lh && (ix2 - ix1) * (iy2 - iy1) >= 0.55 * lArea;
            });
          };
          const sameCol = (a, b) => {
            const ov = Math.min(a.bbox.x2, b.bbox.x2) - Math.max(a.bbox.x1, b.bbox.x1);
            const minW = Math.max(1, Math.min(a.bbox.x2 - a.bbox.x1, b.bbox.x2 - b.bbox.x1));
            if (ov / minW >= 0.25) return true;
            const ah = Math.max(10, a.bbox.y2 - a.bbox.y1);
            return Math.abs(a.bbox.x1 - b.bbox.x1) <= Math.max(40, ah * 2.5);
          };
          const sortedLines = [...lines].sort((a, b) => a.bbox.y1 - b.bbox.y1 || a.bbox.x1 - b.bbox.x1);
          const tagged = new Set(sortedLines.filter(lineHasAddr));
          let changed = true;
          let rounds = 0;
          while (changed && rounds < 6) {
            changed = false;
            rounds++;
            for (const cur of sortedLines) {
              if (!tagged.has(cur)) continue;
              const ch = Math.max(10, cur.bbox.y2 - cur.bbox.y1);
              const cCy = (cur.bbox.y1 + cur.bbox.y2) / 2;
              for (const cand of sortedLines) {
                if (tagged.has(cand) || !sameCol(cur, cand)) continue;
                const nh = Math.max(10, cand.bbox.y2 - cand.bbox.y1);
                const nCy = (cand.bbox.y1 + cand.bbox.y2) / 2;
                const refH = Math.max(ch, nh);
                const maxGap = Math.max(18, refH * 2.4);
                const minGap = -refH * 0.65;
                const gapBelow = cand.bbox.y1 - cur.bbox.y2;
                const gapAbove = cur.bbox.y1 - cand.bbox.y2;
                const isAdj =
                  ((gapBelow >= minGap && gapBelow <= maxGap) || (gapAbove >= minGap && gapAbove <= maxGap)) &&
                  Math.abs(nCy - cCy) <= Math.max(28, refH * 3.0);
                if (!isAdj || !looksLikeAddressContinuation(cand.text)) continue;
                tagged.add(cand);
                const bb = computeSubBbox(cand, 0, cand.text.length, w, h, 3, 2);
                boxes.push({ ...bb, score: 0.84, category: "ADDRESS" });
                changed = true;
              }
            }
          }
          // Sandwich rule for short middle lines between two ADDRESS lines
          for (const cand of sortedLines) {
            if (tagged.has(cand)) continue;
            const txt = String(cand.text ?? "").trim();
            if (txt.length < 2 || txt.length > 90) continue;
            const nh = Math.max(10, cand.bbox.y2 - cand.bbox.y1);
            const nCy = (cand.bbox.y1 + cand.bbox.y2) / 2;
            let hasAbove = false;
            let hasBelow = false;
            for (const other of sortedLines) {
              if (!tagged.has(other) || other === cand || !sameCol(other, cand)) continue;
              const oh = Math.max(10, other.bbox.y2 - other.bbox.y1);
              const oCy = (other.bbox.y1 + other.bbox.y2) / 2;
              if (Math.abs(nCy - oCy) <= Math.max(32, Math.max(oh, nh) * 2.6)) {
                if (oCy < nCy) hasAbove = true;
                else if (oCy > nCy) hasBelow = true;
              }
              if (hasAbove && hasBelow) break;
            }
            if (hasAbove && hasBelow) {
              tagged.add(cand);
              const bb = computeSubBbox(cand, 0, cand.text.length, w, h, 3, 2);
              boxes.push({ ...bb, score: 0.82, category: "ADDRESS" });
            }
          }

          boxes = deduplicateBoxes(boxes, 0.65);
        } catch {
          // Scanned PDF without text layer — user can still draw boxes or detect faces/QR.
        }

        totalHits += boxes.length;
        nextPages.push({ canvas: off, ctx: octx, width: w, height: h, boxes });
      }

      pages = nextPages;
      pageIndex = 0;
      previewMode = false;
      btnPreview.setAttribute("aria-pressed", "false");
      btnPreview.textContent = "預覽結果";
      pdfEmpty.classList.add("hidden");
      pdfWork.classList.remove("hidden");
      render();

      if (totalHits > 0) {
        showToast(`PDF 解析完成（${pages.length} 頁，自動找到 ${totalHits} 處文字個資）`, "ok");
      } else {
        showToast(`PDF 已載入（${pages.length} 頁，未偵測到文字層個資，可手動補框或偵測人臉／QR）`);
      }
    } catch (err) {
      showToast(`PDF 解析失敗：${err?.message || err}`, "err");
    }
  }

  async function buildRedactedPdfBlob() {
    if (pages.length === 0) return null;
    const { PDFDocument } = await getPdfLib();
    const outDoc = await PDFDocument.create();

    for (const p of pages) {
      const temp = document.createElement("canvas");
      temp.width = p.width;
      temp.height = p.height;
      const tctx = temp.getContext("2d");
      const imgData = p.ctx.getImageData(0, 0, p.width, p.height);
      if (p.boxes.length > 0) redactBuffer(imgData, p.boxes, styleOpts);
      tctx.putImageData(imgData, 0, 0);

      const pngBlob = await new Promise((resolve) => temp.toBlob(resolve, "image/png"));
      const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
      const embedded = await outDoc.embedPng(pngBytes);

      const page = outDoc.addPage([p.width, p.height]);
      page.drawImage(embedded, { x: 0, y: 0, width: p.width, height: p.height });
    }

    // Wipe document metadata
    outDoc.setTitle("");
    outDoc.setAuthor("");
    outDoc.setSubject("");
    outDoc.setKeywords([]);
    outDoc.setProducer("");
    outDoc.setCreator("");

    const pdfBytes = await outDoc.save();
    return new Blob([pdfBytes], { type: "application/pdf" });
  }

  function triggerDownload(blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "clean-redacted.pdf";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  // Pointer events
  canvas.addEventListener("pointerdown", (ev) => {
    const p = curPage();
    if (!p || !ev.isPrimary || activePointerId !== null) return;
    ev.preventDefault();
    activePointerId = ev.pointerId;
    try {
      canvas.setPointerCapture(ev.pointerId);
    } catch {
      // Ignore synthetic events.
    }
    const pt = cssToImg(ev);
    dragStartCss = { x: ev.clientX, y: ev.clientY };
    dragStartImg = { x: pt.x, y: pt.y };
    dragCurrentImg = { x: pt.x, y: pt.y };
    maxTravelCss = 0;
  });

  canvas.addEventListener("pointermove", (ev) => {
    const p = curPage();
    if (ev.pointerId !== activePointerId || !dragStartCss || !p) return;
    ev.preventDefault();
    const dist = Math.hypot(ev.clientX - dragStartCss.x, ev.clientY - dragStartCss.y);
    if (dist > maxTravelCss) maxTravelCss = dist;
    const pt = cssToImg(ev);
    dragCurrentImg = {
      x: Math.max(0, Math.min(p.width, pt.x)),
      y: Math.max(0, Math.min(p.height, pt.y)),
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
    const p = curPage();
    const startImg = dragStartImg;
    const endImg = dragCurrentImg;
    const travel = maxTravelCss;
    activePointerId = null;
    dragStartCss = null;
    dragStartImg = null;
    dragCurrentImg = null;
    maxTravelCss = 0;

    if (cancelled || !p || !startImg || !endImg) {
      render();
      return;
    }

    if (travel < TAP_THRESHOLD_CSS_PX) {
      const pt = cssToImg(ev);
      const tolX = HIT_TOLERANCE_CSS_PX * pt.scaleX;
      const tolY = HIT_TOLERANCE_CSS_PX * pt.scaleY;
      for (let i = p.boxes.length - 1; i >= 0; i--) {
        const b = p.boxes[i];
        if (pt.x >= b.x1 - tolX && pt.x <= b.x2 + tolX && pt.y >= b.y1 - tolY && pt.y <= b.y2 + tolY) {
          p.boxes.splice(i, 1);
          render();
          showToast("已移除 1 個遮蔽框", "ok");
          return;
        }
      }
      render();
      return;
    }

    const box = clampBox({ x1: startImg.x, y1: startImg.y, x2: endImg.x, y2: endImg.y }, p.width, p.height);
    if (box.x2 - box.x1 >= MIN_BOX_IMAGE_PX && box.y2 - box.y1 >= MIN_BOX_IMAGE_PX) {
      p.boxes.push(box);
    }
    render();
  }

  canvas.addEventListener("pointerup", (ev) => finishPointer(ev, false));
  canvas.addEventListener("pointercancel", (ev) => finishPointer(ev, true));

  // Controls
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) loadPdfFile(file);
  });

  pdfEmpty.addEventListener("dragover", (ev) => ev.preventDefault());
  pdfEmpty.addEventListener("drop", (ev) => {
    ev.preventDefault();
    const file = ev.dataTransfer?.files?.[0];
    if (file) loadPdfFile(file);
  });

  btnPrev.addEventListener("click", () => {
    if (pageIndex > 0) {
      pageIndex--;
      render();
    }
  });

  btnNext.addEventListener("click", () => {
    if (pageIndex < pages.length - 1) {
      pageIndex++;
      render();
    }
  });

  btnDetectVisual.addEventListener("click", async () => {
    const p = curPage();
    if (!p) return;
    btnDetectVisual.disabled = true;
    showToast("正在偵測本頁人臉與 QR Code…");
    try {
      const { boxes, errors } = await detectVisualPii(p.canvas);
      const before = p.boxes.length;
      p.boxes = deduplicateBoxes([...p.boxes, ...boxes], 0.55);
      const added = p.boxes.length - before;
      render();
      if (added > 0) showToast(`已新增 ${added} 個視覺遮蔽框（人臉／QR）`, "ok");
      else if (errors.length > 0) showToast(`偵測受限：${errors.join("；")}`, "err");
      else showToast("本頁未偵測到新的人臉或 QR Code");
    } finally {
      btnDetectVisual.disabled = false;
    }
  });

  btnUndo.addEventListener("click", () => {
    const p = curPage();
    if (!p || p.boxes.length === 0) return;
    p.boxes.pop();
    render();
  });

  btnClear.addEventListener("click", () => {
    const p = curPage();
    if (!p || p.boxes.length === 0) return;
    p.boxes = [];
    render();
    showToast("已清除本頁所有遮蔽框", "ok");
  });

  btnPreview.addEventListener("click", () => {
    previewMode = !previewMode;
    btnPreview.setAttribute("aria-pressed", String(previewMode));
    btnPreview.textContent = previewMode ? "返回編輯" : "預覽結果";
    render();
  });

  btnNew.addEventListener("click", () => {
    pages = [];
    pageIndex = 0;
    previewMode = false;
    fileInput.value = "";
    canvas.width = 0;
    canvas.height = 0;
    btnPreview.setAttribute("aria-pressed", "false");
    btnPreview.textContent = "預覽結果";
    pdfWork.classList.add("hidden");
    pdfEmpty.classList.remove("hidden");
  });

  const pdfStyleWarnEl = document.getElementById("pdf-style-warn");
  function updateStyleWarning() {
    if (!pdfStyleWarnEl) return;
    const uiLang = getDetectOptions?.().uiLang === "en" ? "en" : "zh";
    const msg = styleRiskWarning(styleOpts.style, uiLang);
    if (msg) {
      pdfStyleWarnEl.textContent = `⚠ ${msg}`;
      pdfStyleWarnEl.classList.remove("hidden");
    } else {
      pdfStyleWarnEl.classList.add("hidden");
    }
  }

  styleBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      styleBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      styleOpts.style = btn.dataset.pdfStyle;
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

  btnExport.addEventListener("click", async () => {
    showToast("正在產生純影像光柵化 PDF…");
    try {
      const blob = await buildRedactedPdfBlob();
      if (!blob) return;
      const file = new File([blob], "clean-redacted.pdf", { type: "application/pdf" });
      if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "Clean My Data PDF" });
          return;
        } catch (err) {
          if (err?.name === "AbortError") return;
        }
      }
      triggerDownload(blob);
      showToast("已匯出乾淨 PDF（無隱藏文字層與中繼資料）", "ok");
    } catch (err) {
      showToast(`PDF 匯出失敗：${err?.message || err}`, "err");
    }
  });

  btnDownload.addEventListener("click", async () => {
    showToast("正在產生純影像光柵化 PDF…");
    try {
      const blob = await buildRedactedPdfBlob();
      if (!blob) return;
      triggerDownload(blob);
      showToast("已匯出乾淨 PDF（無隱藏文字層與中繼資料）", "ok");
    } catch (err) {
      showToast(`PDF 匯出失敗：${err?.message || err}`, "err");
    }
  });

  return {
    refreshLanguage() {
      updateStyleWarning();
    },
  };
}
