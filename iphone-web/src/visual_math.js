/** Pure math helpers for YuNet decoding, NMS, PDF text-line grouping, and box deduplication (no DOM). */

export function iou(a, b) {
  const ix1 = Math.max(a.x1, b.x1);
  const iy1 = Math.max(a.y1, b.y1);
  const ix2 = Math.min(a.x2, b.x2);
  const iy2 = Math.min(a.y2, b.y2);
  const iw = Math.max(0, ix2 - ix1);
  const ih = Math.max(0, iy2 - iy1);
  const inter = iw * ih;
  if (inter <= 0) return 0;
  const areaA = Math.max(1, (a.x2 - a.x1) * (a.y2 - a.y1));
  const areaB = Math.max(1, (b.x2 - b.x1) * (b.y2 - b.y1));
  return inter / (areaA + areaB - inter);
}

export function nms(boxes, iouThreshold = 0.3) {
  if (!boxes || boxes.length === 0) return [];
  const ordered = [...boxes].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const kept = [];
  for (const box of ordered) {
    if (kept.some((k) => iou(box, k) >= iouThreshold)) continue;
    kept.push(box);
  }
  return kept;
}

export function clampDetectedBox(x1, y1, x2, y2, imgW, imgH) {
  return {
    x1: Math.max(0, Math.min(imgW - 1, Math.round(x1))),
    y1: Math.max(0, Math.min(imgH - 1, Math.round(y1))),
    x2: Math.max(1, Math.min(imgW, Math.round(x2))),
    y2: Math.max(1, Math.min(imgH, Math.round(y2))),
  };
}

/**
 * Convert an RGBA Uint8ClampedArray of size (size x size) into a CHW Float32Array
 * in BGR channel order, raw [0, 255] range (matches OpenCV cv::FaceDetectorYN).
 */
export function rgbaToYunetBgrTensor(rgba, size = 640) {
  const hw = size * size;
  const out = new Float32Array(3 * hw);
  for (let i = 0; i < hw; i++) {
    const p = i * 4;
    out[i] = rgba[p + 2]; // B
    out[hw + i] = rgba[p + 1]; // G
    out[2 * hw + i] = rgba[p]; // R
  }
  return out;
}

/**
 * Decode OpenCV YuNet ONNX outputs (strides 8, 16, 32) into image-space face boxes.
 */
export function decodeYunetOutputs(outputs, opts = {}) {
  const inputSize = opts.inputSize ?? 640;
  const scoreThreshold = opts.scoreThreshold ?? 0.6;
  const nmsThreshold = opts.nmsThreshold ?? 0.3;
  const scaleX = opts.scaleX ?? 1;
  const scaleY = opts.scaleY ?? 1;
  const imgW = opts.imgW ?? inputSize;
  const imgH = opts.imgH ?? inputSize;

  const candidates = [];
  for (const stride of [8, 16, 32]) {
    const cls = outputs[`cls_${stride}`]?.data;
    const obj = outputs[`obj_${stride}`]?.data;
    const bbox = outputs[`bbox_${stride}`]?.data;
    if (!cls || !obj || !bbox) continue;

    const cols = Math.floor(inputSize / stride);
    const rows = Math.floor(inputSize / stride);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const clsScore = Math.max(0, Math.min(1, cls[idx]));
        const objScore = Math.max(0, Math.min(1, obj[idx]));
        const score = Math.sqrt(clsScore * objScore);
        if (score < scoreThreshold) continue;

        const bi = idx * 4;
        const cx = (c + bbox[bi]) * stride;
        const cy = (r + bbox[bi + 1]) * stride;
        const bw = Math.exp(bbox[bi + 2]) * stride;
        const bh = Math.exp(bbox[bi + 3]) * stride;

        const rawX1 = (cx - bw / 2) * scaleX;
        const rawY1 = (cy - bh / 2) * scaleY;
        const rawW = bw * scaleX;
        const rawH = bh * scaleY;
        if (rawW < 8 || rawH < 8) continue;

        // Padding matches Python app/visual_detector.py
        const padX = rawW * 0.08;
        const padTop = rawH * 0.12;
        const padBottom = rawH * 0.08;
        const clamped = clampDetectedBox(
          rawX1 - padX,
          rawY1 - padTop,
          rawX1 + rawW + padX,
          rawY1 + rawH + padBottom,
          imgW,
          imgH,
        );
        candidates.push({
          ...clamped,
          score,
          category: "FACE",
          label: "人臉",
        });
      }
    }
  }

  return nms(candidates, nmsThreshold);
}

/** Approximate East Asian width weight (matches app/image_processor.py). */
function charWeight(ch) {
  if (/\s/.test(ch)) return 0.45;
  const code = ch.codePointAt(0) ?? 0;
  if (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe10 && code <= 0xfe6f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6)
  ) {
    return 1.0;
  }
  return 0.55;
}

export function computeSubBbox(line, start, end, imgW, imgH, padX = 3, padY = 2) {
  const { x1, y1, x2, y2 } = line.bbox;
  const text = line.text || "";
  if (!text || (start <= 0 && end >= text.length)) {
    return clampDetectedBox(x1 - padX, y1 - padY, x2 + padX, y2 + padY, imgW, imgH);
  }
  const s = Math.max(0, Math.min(start, text.length));
  const e = Math.max(s, Math.min(end, text.length));
  const weights = [...text].map(charWeight);
  const totalW = weights.reduce((a, b) => a + b, 0) || 1;
  let leftW = 0;
  let rightW = 0;
  for (let i = 0; i < weights.length; i++) {
    if (i < s) leftW += weights[i];
    if (i < e) rightW += weights[i];
  }
  const boxW = Math.max(1, x2 - x1);
  return clampDetectedBox(
    x1 + boxW * (leftW / totalW) - padX,
    y1 - padY,
    x1 + boxW * (rightW / totalW) + padX,
    y2 + padY,
    imgW,
    imgH,
  );
}

/**
 * Group pdf.js getTextContent() items into pixel-space lines for PII detection.
 * transform = [a, b, c, d, e, f] (2D affine matrix from PDF user space to viewport pixels).
 */
export function groupPdfTextItemsToLines(items, transformFn) {
  const runs = [];
  for (const item of items || []) {
    const str = String(item?.str ?? "");
    if (!str.trim() || !Array.isArray(item.transform) || item.transform.length < 6) continue;
    const tx = item.transform[4];
    const ty = item.transform[5];
    const fontH = Math.max(6, Math.hypot(item.transform[2], item.transform[3]) || item.height || 12);
    const wPdf = Math.max(1, item.width || str.length * fontH * 0.5);

    const p0 = transformFn(tx, ty);
    const p1 = transformFn(tx + wPdf, ty - fontH * 0.95);
    const x1 = Math.min(p0[0], p1[0]);
    const y1 = Math.min(p0[1], p1[1]);
    const x2 = Math.max(p0[0], p1[0]);
    const y2 = Math.max(p0[1], p1[1]);
    if (x2 <= x1 || y2 <= y1) continue;

    runs.push({ text: str, bbox: { x1, y1, x2, y2 } });
  }

  // Group runs sharing roughly the same horizontal baseline
  runs.sort((a, b) => a.bbox.y1 - b.bbox.y1 || a.bbox.x1 - b.bbox.x1);
  const rows = [];
  for (const run of runs) {
    const rh = Math.max(1, run.bbox.y2 - run.bbox.y1);
    let placed = false;
    for (const row of rows) {
      const ry1 = Math.min(...row.map((r) => r.bbox.y1));
      const ry2 = Math.max(...row.map((r) => r.bbox.y2));
      const rowH = Math.max(1, ry2 - ry1);
      const ov = Math.max(0, Math.min(run.bbox.y2, ry2) - Math.max(run.bbox.y1, ry1));
      if (ov / Math.min(rh, rowH) > 0.45) {
        row.push(run);
        placed = true;
        break;
      }
    }
    if (!placed) rows.push([run]);
  }

  const lines = [];
  for (const row of rows) {
    row.sort((a, b) => a.bbox.x1 - b.bbox.x1);
    let text = "";
    let bx1 = Infinity;
    let by1 = Infinity;
    let bx2 = -Infinity;
    let by2 = -Infinity;
    for (let i = 0; i < row.length; i++) {
      const r = row[i];
      if (i > 0) {
        const prev = row[i - 1];
        const gap = r.bbox.x1 - prev.bbox.x2;
        const h = Math.max(4, prev.bbox.y2 - prev.bbox.y1);
        if (gap > h * 0.25 && !text.endsWith(" ") && !r.text.startsWith(" ")) {
          text += " ";
        }
      }
      text += r.text;
      bx1 = Math.min(bx1, r.bbox.x1);
      by1 = Math.min(by1, r.bbox.y1);
      bx2 = Math.max(bx2, r.bbox.x2);
      by2 = Math.max(by2, r.bbox.y2);
    }
    const trimmed = text.trim();
    if (trimmed) {
      lines.push({ text: trimmed, bbox: { x1: bx1, y1: by1, x2: bx2, y2: by2 } });
    }
  }
  return lines;
}

export function deduplicateBoxes(boxes, iouThreshold = 0.65) {
  const ordered = [...boxes].sort((a, b) => (b.score ?? 1) - (a.score ?? 1));
  const kept = [];
  for (const box of ordered) {
    if (kept.some((k) => iou(box, k) >= iouThreshold)) continue;
    kept.push(box);
  }
  return kept;
}
