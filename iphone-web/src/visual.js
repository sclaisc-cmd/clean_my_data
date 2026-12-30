/** Lazy-loaded offline visual detectors: YuNet face detection (ONNX WASM) + QR/Barcode detection. */
import {
  clampDetectedBox,
  decodeYunetOutputs,
  deduplicateBoxes,
  detectDense2dCodeBlobs,
  rgbaToYunetBgrTensor,
} from "./visual_math.js";

const YUNET_INPUT_SIZE = 640;
let ortModulePromise = null;
let yunetSessionPromise = null;
let jsqrLoadPromise = null;

function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-vendor-src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === "1") resolve();
      else {
        existing.addEventListener("load", () => resolve(), { once: true });
        existing.addEventListener("error", () => reject(new Error(`無法載入 ${src}`)), { once: true });
      }
      return;
    }
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.dataset.vendorSrc = src;
    s.addEventListener("load", () => {
      s.dataset.loaded = "1";
      resolve();
    });
    s.addEventListener("error", () => reject(new Error(`無法載入 ${src}`)));
    document.head.appendChild(s);
  });
}

async function getOrtAndSession() {
  if (!ortModulePromise) {
    ortModulePromise = import("../vendor/ort/ort.wasm.min.mjs").then((mod) => {
      mod.env.wasm.wasmPaths = new URL("./vendor/ort/", window.location.href).href;
      // Single-threaded WASM avoids requiring COOP/COEP SharedArrayBuffer headers.
      mod.env.wasm.numThreads = 1;
      return mod;
    });
  }
  const ort = await ortModulePromise;
  if (!yunetSessionPromise) {
    yunetSessionPromise = ort.InferenceSession.create("./assets/face_detection_yunet_2023mar.onnx", {
      executionProviders: ["wasm"],
    });
  }
  const session = await yunetSessionPromise;
  return { ort, session };
}

async function ensureJsQr() {
  if (typeof window.jsQR === "function") return window.jsQR;
  if (!jsqrLoadPromise) {
    jsqrLoadPromise = loadScriptOnce("./vendor/jsQR.js");
  }
  await jsqrLoadPromise;
  return window.jsQR;
}

/** Detect faces on a canvas using local YuNet ONNX model (letterboxed to 640x640). */
export async function detectFacesInCanvas(sourceCanvas) {
  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;
  if (!srcW || !srcH) return [];

  const { ort, session } = await getOrtAndSession();

  // Preserve aspect ratio by letterboxing into the top-left corner of a 640x640 canvas
  const scale = Math.min(YUNET_INPUT_SIZE / srcW, YUNET_INPUT_SIZE / srcH);
  const drawW = Math.max(1, Math.round(srcW * scale));
  const drawH = Math.max(1, Math.round(srcH * scale));

  const work = document.createElement("canvas");
  work.width = YUNET_INPUT_SIZE;
  work.height = YUNET_INPUT_SIZE;
  const wctx = work.getContext("2d", { willReadFrequently: true });
  wctx.fillStyle = "#000000";
  wctx.fillRect(0, 0, YUNET_INPUT_SIZE, YUNET_INPUT_SIZE);
  wctx.drawImage(sourceCanvas, 0, 0, drawW, drawH);

  const imgData = wctx.getImageData(0, 0, YUNET_INPUT_SIZE, YUNET_INPUT_SIZE);
  const bgrData = rgbaToYunetBgrTensor(imgData.data, YUNET_INPUT_SIZE);
  const inputTensor = new ort.Tensor("float32", bgrData, [1, 3, YUNET_INPUT_SIZE, YUNET_INPUT_SIZE]);

  const outputs = await session.run({ input: inputTensor });
  const invScale = 1 / scale;
  return decodeYunetOutputs(outputs, {
    inputSize: YUNET_INPUT_SIZE,
    scoreThreshold: 0.6,
    nmsThreshold: 0.3,
    scaleX: invScale,
    scaleY: invScale,
    imgW: srcW,
    imgH: srcH,
  });
}

let zxingReaderPromise = null;

async function ensureZxingReader() {
  if (!zxingReaderPromise) {
    zxingReaderPromise = (async () => {
      const mod = await import("../vendor/zxing/reader/index.js");
      const base = new URL("./vendor/zxing/", window.location.href).href;
      await mod.prepareZXingModule({
        overrides: {
          locateFile: (file) => `${base}${file}`,
        },
        fireImmediately: true,
      });
      return mod;
    })().catch((err) => {
      zxingReaderPromise = null;
      throw err;
    });
  }
  return zxingReaderPromise;
}

/** Detect QR codes & barcodes using offline zxing-wasm (multi-format 1D/2D), BarcodeDetector, jsQR, and dense 2D visual fallback. */
export async function detectQrInCanvas(sourceCanvas) {
  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;
  if (!srcW || !srcH) return [];

  const found = [];

  // 1. Offline zxing-wasm (QR, MicroQR, Code128, Code39, Code93, EAN/UPC, ITF, PDF417, DataMatrix, Aztec, multiple codes)
  let zxingOk = false;
  try {
    const zxing = await ensureZxingReader();
    const maxDim = 2400;
    const ratio = Math.max(srcW, srcH) > maxDim ? maxDim / Math.max(srcW, srcH) : 1;
    const tw = Math.max(1, Math.round(srcW * ratio));
    const th = Math.max(1, Math.round(srcH * ratio));
    const scan = document.createElement("canvas");
    scan.width = tw;
    scan.height = th;
    const sctx = scan.getContext("2d", { willReadFrequently: true });
    sctx.drawImage(sourceCanvas, 0, 0, tw, th);
    const imgData = sctx.getImageData(0, 0, tw, th);
    const results = await zxing.readBarcodes(imgData, {
      tryRotate: true,
      tryDownscale: true,
      tryInvert: true,
      maxNumberOfSymbols: 32,
    });
    zxingOk = true;
    const inv = 1 / ratio;
    for (const res of results || []) {
      const pos = res?.position;
      if (!pos) continue;
      const pts = [pos.topLeft, pos.topRight, pos.bottomRight, pos.bottomLeft].filter(Boolean);
      if (pts.length < 4) continue;
      const xs = pts.map((p) => p.x * inv);
      const ys = pts.map((p) => p.y * inv);
      const bx1 = Math.min(...xs);
      const by1 = Math.min(...ys);
      const bx2 = Math.max(...xs);
      const by2 = Math.max(...ys);
      const pad = Math.max(6, Math.round(Math.min(Math.max(1, bx2 - bx1), Math.max(1, by2 - by1)) * 0.08));
      const clamped = clampDetectedBox(bx1 - pad, by1 - pad, bx2 + pad, by2 + pad, srcW, srcH);
      if (clamped.x2 - clamped.x1 >= 10 && clamped.y2 - clamped.y1 >= 10) {
        const fmt = res.format ? String(res.format) : "條碼／QR";
        found.push({ ...clamped, score: 0.97, category: "BARCODE_QR", label: fmt });
      }
    }
  } catch {
    // Fall through to native BarcodeDetector / jsQR.
  }

  // 2. Native BarcodeDetector when supported
  if (typeof window.BarcodeDetector === "function") {
    try {
      const detector = new window.BarcodeDetector();
      const codes = await detector.detect(sourceCanvas);
      for (const code of codes || []) {
        const bb = code.boundingBox;
        if (!bb) continue;
        const clamped = clampDetectedBox(bb.x - 4, bb.y - 4, bb.x + bb.width + 4, bb.y + bb.height + 4, srcW, srcH);
        found.push({ ...clamped, score: 0.96, category: "BARCODE_QR", label: "條碼／QR" });
      }
    } catch {
      // Fall through to jsQR.
    }
  }

  // 3. jsQR fallback (only needed if zxing-wasm failed or found nothing)
  if (!zxingOk || found.length === 0) {
    try {
      const jsQR = await ensureJsQr();
      if (typeof jsQR === "function") {
        // Downscale very large images for fast QR scanning
        const maxDim = 1280;
        const ratio = Math.max(srcW, srcH) > maxDim ? maxDim / Math.max(srcW, srcH) : 1;
        const tw = Math.max(1, Math.round(srcW * ratio));
        const th = Math.max(1, Math.round(srcH * ratio));
        const scan = document.createElement("canvas");
        scan.width = tw;
        scan.height = th;
        const sctx = scan.getContext("2d", { willReadFrequently: true });
        sctx.drawImage(sourceCanvas, 0, 0, tw, th);
        const data = sctx.getImageData(0, 0, tw, th);
        const res = jsQR(data.data, tw, th, { inversionAttempts: "attemptBoth" });
        if (res && res.location) {
          const pts = [
            res.location.topLeftCorner,
            res.location.topRightCorner,
            res.location.bottomRightCorner,
            res.location.bottomLeftCorner,
          ];
          const inv = 1 / ratio;
          const xs = pts.map((p) => p.x * inv);
          const ys = pts.map((p) => p.y * inv);
          const clamped = clampDetectedBox(
            Math.min(...xs) - 6,
            Math.min(...ys) - 6,
            Math.max(...xs) + 6,
            Math.max(...ys) + 6,
            srcW,
            srcH,
          );
          found.push({ ...clamped, score: 0.95, category: "BARCODE_QR", label: "QR Code" });
        }
      }
    } catch {
      // Ignore jsQR errors gracefully.
    }
  }

  // 4. Visual fallback for tiny/dense/low-res 2D codes (e.g. bank statement DataMatrix / dense QR)
  try {
    const sctx = sourceCanvas.getContext("2d", { willReadFrequently: true });
    if (sctx) {
      const fullData = sctx.getImageData(0, 0, srcW, srcH);
      const blobs = detectDense2dCodeBlobs(fullData.data, srcW, srcH);
      for (const b of blobs) {
        found.push({ ...b, score: 0.9, category: "BARCODE_QR", label: "2D 條碼 / DataMatrix" });
      }
    }
  } catch {
    // Ignore fallback scan errors gracefully.
  }

  return deduplicateBoxes(found, 0.45);
}

/** Run both face and QR/barcode detectors on a canvas and return deduplicated boxes. */
export async function detectVisualPii(sourceCanvas) {
  const results = [];
  const errors = [];

  try {
    const qrBoxes = await detectQrInCanvas(sourceCanvas);
    results.push(...qrBoxes);
  } catch (err) {
    errors.push(`QR: ${err?.message || err}`);
  }

  try {
    const faceBoxes = await detectFacesInCanvas(sourceCanvas);
    results.push(...faceBoxes);
  } catch (err) {
    errors.push(`人臉: ${err?.message || err}`);
  }

  return { boxes: deduplicateBoxes(results, 0.55), errors };
}
