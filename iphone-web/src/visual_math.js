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

  // Use exact per-run bboxes when available (prevents stretching across table spacing).
  if (Array.isArray(line.runs) && line.runs.length > 0) {
    let ux1 = Infinity;
    let uy1 = Infinity;
    let ux2 = -Infinity;
    let uy2 = -Infinity;
    for (const run of line.runs) {
      if (run.end <= s || run.start >= e) continue;
      const runLen = Math.max(1, run.end - run.start);
      const localS = Math.max(0, s - run.start);
      const localE = Math.min(runLen, e - run.start);
      const sliceText = run.text || text.slice(run.start, run.end);
      const weights = [...sliceText].map(charWeight);
      const totalW = weights.reduce((a, b) => a + b, 0) || 1;
      let leftW = 0;
      let rightW = 0;
      for (let i = 0; i < weights.length; i++) {
        if (i < localS) leftW += weights[i];
        if (i < localE) rightW += weights[i];
      }
      const rw = Math.max(1, run.bbox.x2 - run.bbox.x1);
      ux1 = Math.min(ux1, run.bbox.x1 + rw * (leftW / totalW));
      uy1 = Math.min(uy1, run.bbox.y1);
      ux2 = Math.max(ux2, run.bbox.x1 + rw * (rightW / totalW));
      uy2 = Math.max(uy2, run.bbox.y2);
    }
    if (ux1 < ux2 && uy1 < uy2) {
      return clampDetectedBox(ux1 - padX, uy1 - padY, ux2 + padX, uy2 + padY, imgW, imgH);
    }
  }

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
 * Group pdf.js getTextContent() items into pixel-space lines (split by column gaps) for PII detection.
 * transform = [a, b, c, d, e, f] (2D affine matrix from PDF user space to viewport pixels).
 */
export function groupPdfTextItemsToLines(items, transformFn) {
  const runs = [];
  for (const item of items || []) {
    const str = String(item?.str ?? "");
    if (!str.trim() || !Array.isArray(item.transform) || item.transform.length < 6) continue;
    const tx = item.transform[4];
    const ty = item.transform[5];
    const fontH = Math.max(6, item.height || Math.hypot(item.transform[2], item.transform[3]) || 12);
    const wPdf = Math.max(1, item.width || str.length * fontH * 0.5);

    // PDF user space Y points UP: baseline is ty, ascenders are at +Y, descenders at -Y.
    const p0 = transformFn(tx, ty - fontH * 0.2);
    const p1 = transformFn(tx + wPdf, ty + fontH * 0.9);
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

    // Split row into separate column segments when horizontal gap is large (matches desktop app).
    const segments = [[row[0]]];
    for (let i = 1; i < row.length; i++) {
      const prev = row[i - 1];
      const cur = row[i];
      const rowH = Math.max(4, prev.bbox.y2 - prev.bbox.y1);
      const gap = cur.bbox.x1 - prev.bbox.x2;
      if (gap <= Math.max(24, rowH * 3.0)) {
        segments[segments.length - 1].push(cur);
      } else {
        segments.push([cur]);
      }
    }

    for (const seg of segments) {
      let text = "";
      let bx1 = Infinity;
      let by1 = Infinity;
      let bx2 = -Infinity;
      let by2 = -Infinity;
      const segRuns = [];
      for (let i = 0; i < seg.length; i++) {
        const r = seg[i];
        if (i > 0) {
          const prev = seg[i - 1];
          const gap = r.bbox.x1 - prev.bbox.x2;
          const h = Math.max(4, prev.bbox.y2 - prev.bbox.y1);
          if (gap > h * 0.25 && !text.endsWith(" ") && !r.text.startsWith(" ")) {
            text += " ";
          }
        }
        const startIdx = text.length;
        text += r.text;
        segRuns.push({ start: startIdx, end: text.length, text: r.text, bbox: r.bbox });
        bx1 = Math.min(bx1, r.bbox.x1);
        by1 = Math.min(by1, r.bbox.y1);
        bx2 = Math.max(bx2, r.bbox.x2);
        by2 = Math.max(by2, r.bbox.y2);
      }
      const trimmed = text.trim();
      if (!trimmed) continue;
      const leading = text.indexOf(trimmed);
      const adjustedRuns =
        leading > 0
          ? segRuns.map((sr) => ({
              start: Math.max(0, sr.start - leading),
              end: Math.max(0, sr.end - leading),
              text: sr.text,
              bbox: sr.bbox,
            }))
          : segRuns;
      lines.push({ text: trimmed, bbox: { x1: bx1, y1: by1, x2: bx2, y2: by2 }, runs: adjustedRuns });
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

/**
 * Pure-JS fallback detector for tiny/dense/low-res monochrome square 2D codes
 * (e.g. bank statement DataMatrix / dense QR codes that decoders miss).
 */
export function detectDense2dCodeBlobs(rgba, width, height) {
  if (!rgba || !width || !height || width < 32 || height < 32) return [];

  // Downscale very large images for speed & stable kernel sizing (keep crisp for dense 2D codes)
  const maxWork = 1200;
  const scale = Math.max(width, height) > maxWork ? maxWork / Math.max(width, height) : 1;
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const n = w * h;

  const gray = new Uint8Array(n);
  const sat = new Uint8Array(n);
  const hist = new Uint32Array(256);

  for (let y = 0; y < h; y++) {
    const sy = Math.min(height - 1, Math.floor(y / scale));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(width - 1, Math.floor(x / scale));
      const si = (sy * width + sx) * 4;
      const r = rgba[si];
      const g = rgba[si + 1];
      const b = rgba[si + 2];
      const lum = (77 * r + 150 * g + 29 * b) >> 8;
      const di = y * w + x;
      gray[di] = lum;
      hist[lum]++;
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      sat[di] = mx > 0 ? Math.round(((mx - mn) * 255) / mx) : 0;
    }
  }

  // Otsu threshold
  let sumAll = 0;
  for (let i = 0; i < 256; i++) sumAll += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let varMax = -1;
  let thresh = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = n - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > varMax) {
      varMax = between;
      thresh = t;
    }
  }

  const bw = new Uint8Array(n);
  for (let i = 0; i < n; i++) bw[i] = gray[i] <= thresh ? 1 : 0;

  // Separable morphological dilation (radius 1..2) merges dense 2D modules without bridging to nearby borders
  const rad = Math.max(1, Math.min(2, Math.round(Math.max(w, h) / 450)));
  const tmp = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      let on = 0;
      const x0 = Math.max(0, x - rad);
      const x1 = Math.min(w - 1, x + rad);
      for (let xx = x0; xx <= x1; xx++) {
        if (bw[rowOff + xx]) {
          on = 1;
          break;
        }
      }
      tmp[rowOff + x] = on;
    }
  }
  const closed = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - rad);
    const y1 = Math.min(h - 1, y + rad);
    for (let x = 0; x < w; x++) {
      let on = 0;
      for (let yy = y0; yy <= y1; yy++) {
        if (tmp[yy * w + x]) {
          on = 1;
          break;
        }
      }
      closed[y * w + x] = on;
    }
  }

  // BFS connected components
  const visited = new Uint8Array(n);
  const queue = new Int32Array(n);
  const minSide = Math.max(18, Math.floor(Math.min(w, h) * 0.02));
  const maxSide = Math.max(minSide + 1, Math.floor(Math.min(w, h) * 0.35));
  const results = [];

  for (let i = 0; i < n; i++) {
    if (!closed[i] || visited[i]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    visited[i] = 1;

    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    let area = 0;

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % w;
      const y = (idx - x) / w;
      area++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      if (x > 0 && closed[idx - 1] && !visited[idx - 1]) {
        visited[idx - 1] = 1;
        queue[tail++] = idx - 1;
      }
      if (x + 1 < w && closed[idx + 1] && !visited[idx + 1]) {
        visited[idx + 1] = 1;
        queue[tail++] = idx + 1;
      }
      if (y > 0 && closed[idx - w] && !visited[idx - w]) {
        visited[idx - w] = 1;
        queue[tail++] = idx - w;
      }
      if (y + 1 < h && closed[idx + w] && !visited[idx + w]) {
        visited[idx + w] = 1;
        queue[tail++] = idx + w;
      }
    }

    const bwW = maxX - minX + 1;
    const bwH = maxY - minY + 1;
    if (bwW < minSide || bwH < minSide || bwW > maxSide || bwH > maxSide) continue;
    const ar = bwW / bwH;
    if (ar < 0.78 || ar > 1.28) continue;

    // Account for dilation padding (approx. rad pixels on each side)
    const cx1 = Math.min(maxX, minX + rad);
    const cy1 = Math.min(maxY, minY + rad);
    const cx2 = Math.max(cx1, maxX - rad);
    const cy2 = Math.max(cy1, maxY - rad);
    const cw = cx2 - cx1 + 1;
    const ch = cy2 - cy1 + 1;
    if (cw < 16 || ch < 16) continue;

    const rectFill = area / (bwW * bwH);
    if (rectFill < 0.75) continue;

    // Re-threshold candidate ROI with its own local Otsu threshold so page-wide
    // brightness (e.g. light-gray statement boxes) cannot collapse dense QR modules to black.
    const locHist = new Uint32Array(256);
    const totalPx = cw * ch;
    let locSumAll = 0;
    for (let y = cy1; y <= cy2; y++) {
      const rowOff = y * w;
      for (let x = cx1; x <= cx2; x++) {
        const g = gray[rowOff + x];
        locHist[g]++;
        locSumAll += g;
      }
    }
    let locSumB = 0;
    let locWB = 0;
    let locVarMax = -1;
    let locThresh = thresh;
    for (let t = 0; t < 256; t++) {
      locWB += locHist[t];
      if (locWB === 0) continue;
      const locWF = totalPx - locWB;
      if (locWF === 0) break;
      locSumB += t * locHist[t];
      const mB = locSumB / locWB;
      const mF = (locSumAll - locSumB) / locWF;
      const between = locWB * locWF * (mB - mF) * (mB - mF);
      if (between > locVarMax) {
        locVarMax = between;
        locThresh = t;
      }
    }

    const midX = cx1 + (cw >> 1);
    const midY = cy1 + (ch >> 1);
    let inkSum = 0;
    let satSum = 0;
    let q0 = 0;
    let q1 = 0;
    let q2 = 0;
    let q3 = 0;
    let c0 = 0;
    let c1 = 0;
    let c2 = 0;
    let c3 = 0;
    let hxDiff = 0;
    let hxCnt = 0;
    let vyDiff = 0;
    let vyCnt = 0;

    for (let y = cy1; y <= cy2; y++) {
      const rowOff = y * w;
      for (let x = cx1; x <= cx2; x++) {
        const idx = rowOff + x;
        const v = gray[idx] <= locThresh ? 1 : 0;
        inkSum += v;
        satSum += sat[idx];
        if (y < midY) {
          if (x < midX) {
            q0 += v;
            c0++;
          } else {
            q1 += v;
            c1++;
          }
        } else {
          if (x < midX) {
            q2 += v;
            c2++;
          } else {
            q3 += v;
            c3++;
          }
        }
        if (x < cx2) {
          const vR = gray[idx + 1] <= locThresh ? 1 : 0;
          hxDiff += v !== vR ? 1 : 0;
          hxCnt++;
        }
        if (y < cy2) {
          const vD = gray[idx + w] <= locThresh ? 1 : 0;
          vyDiff += v !== vD ? 1 : 0;
          vyCnt++;
        }
      }
    }

    const ink = inkSum / totalPx;
    if (ink < 0.20 || ink > 0.82) continue;
    const qMin = Math.min(q0 / Math.max(1, c0), q1 / Math.max(1, c1), q2 / Math.max(1, c2), q3 / Math.max(1, c3));
    if (qMin < 0.16) continue;
    if (satSum / totalPx > 35) continue;
    if (hxDiff / Math.max(1, hxCnt) < 0.15 || vyDiff / Math.max(1, vyCnt) < 0.15) continue;

    // Quiet zone check outside the dilated component
    const ring = Math.max(3, Math.round(Math.min(cw, ch) * 0.1));
    const rx1 = Math.max(0, cx1 - ring);
    const ry1 = Math.max(0, cy1 - ring);
    const rx2 = Math.min(w - 1, cx2 + ring);
    const ry2 = Math.min(h - 1, cy2 + ring);
    let outerSum = 0;
    let outerCnt = 0;
    for (let y = ry1; y <= ry2; y++) {
      const rowOff = y * w;
      for (let x = rx1; x <= rx2; x++) {
        if (x >= cx1 && x <= cx2 && y >= cy1 && y <= cy2) continue;
        outerSum += gray[rowOff + x];
        outerCnt++;
      }
    }
    if (outerCnt > 0 && outerSum / outerCnt < 185) continue;

    const pad = Math.max(6, Math.round(Math.min(cw, ch) * 0.08));
    const inv = 1 / scale;
    results.push(
      clampDetectedBox(
        (cx1 - pad) * inv,
        (cy1 - pad) * inv,
        (cx2 + 1 + pad) * inv,
        (cy2 + 1 + pad) * inv,
        width,
        height,
      ),
    );
  }

  return results;
}

/**
 * Convert RGBA pixels to grayscale and stretch contrast in place using 1%-99% percentiles.
 * Used as an automatic second pass for faint/low-contrast or upscaled QR/barcode scans
 * while avoiding extra RGBA buffer allocations on mobile browsers.
 */
export function enhanceGrayscaleContrastInPlace(rgba) {
  const n = Math.floor(rgba.length / 4);
  if (n <= 0) return rgba;

  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const g = (rgba[o] * 77 + rgba[o + 1] * 150 + rgba[o + 2] * 29) >> 8;
    rgba[o] = g;
    hist[g]++;
  }

  const loTarget = Math.floor(n * 0.01);
  const hiTarget = Math.floor(n * 0.99);
  let acc = 0;
  let lo = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= loTarget) {
      lo = v;
      break;
    }
  }
  acc = 0;
  let hi = 255;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= hiTarget) {
      hi = v;
      break;
    }
  }

  const span = hi - lo;
  const doStretch = span >= 12 && (lo > 12 || hi < 243);
  const scale = doStretch ? 255 / span : 1;

  for (let i = 0; i < n; i++) {
    const o = i * 4;
    let v = rgba[o];
    if (doStretch) {
      v = v <= lo ? 0 : v >= hi ? 255 : Math.round((v - lo) * scale);
    }
    rgba[o] = v;
    rgba[o + 1] = v;
    rgba[o + 2] = v;
    rgba[o + 3] = 255;
  }
  return rgba;
}

