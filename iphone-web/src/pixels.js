/** Pure pixel operations on RGBA buffers (no DOM), so they can be unit-tested in Node. */

export function parseHexColor(color) {
  let c = String(color ?? "").trim().replace(/^#/, "");
  if (c.length === 3) c = [...c].map((ch) => ch + ch).join("");
  if (!/^[0-9a-fA-F]{6}$/.test(c)) return [17, 24, 39];
  return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)];
}

export function clampBox(b, w, h) {
  const x1 = Math.max(0, Math.min(w - 1, Math.round(Math.min(b.x1, b.x2))));
  const y1 = Math.max(0, Math.min(h - 1, Math.round(Math.min(b.y1, b.y2))));
  const x2 = Math.max(x1 + 1, Math.min(w, Math.round(Math.max(b.x1, b.x2))));
  const y2 = Math.max(y1 + 1, Math.min(h, Math.round(Math.max(b.y1, b.y2))));
  return { x1, y1, x2, y2 };
}

export function fillSolid(buf, box, rgb) {
  const { data, width } = buf;
  for (let y = box.y1; y < box.y2; y++) {
    for (let x = box.x1; x < box.x2; x++) {
      const i = (y * width + x) * 4;
      data[i] = rgb[0];
      data[i + 1] = rgb[1];
      data[i + 2] = rgb[2];
      data[i + 3] = 255;
    }
  }
}

export function applyMosaic(buf, box, block) {
  const { data, width } = buf;
  const size = Math.max(2, Math.round(block));
  for (let by = box.y1; by < box.y2; by += size) {
    for (let bx = box.x1; bx < box.x2; bx += size) {
      const ex = Math.min(bx + size, box.x2);
      const ey = Math.min(by + size, box.y2);
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let y = by; y < ey; y++) {
        for (let x = bx; x < ex; x++) {
          const i = (y * width + x) * 4;
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          n++;
        }
      }
      if (n === 0) continue;
      r = Math.round(r / n);
      g = Math.round(g / n);
      b = Math.round(b / n);
      for (let y = by; y < ey; y++) {
        for (let x = bx; x < ex; x++) {
          const i = (y * width + x) * 4;
          data[i] = r;
          data[i + 1] = g;
          data[i + 2] = b;
          data[i + 3] = 255;
        }
      }
    }
  }
}

/** Blur a 1-D line of `n` values with a clamped-edge box window, using prefix sums. */
function blurLine(src, dst, n, radius) {
  const prefix = new Float32Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + src[i];
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - radius);
    const hi = Math.min(n, i + radius + 1);
    dst[i] = (prefix[hi] - prefix[lo]) / (hi - lo);
  }
}

/** Approximate Gaussian blur: 3 successive box blurs (horizontal + vertical) restricted to the box. */
export function applyBlur(buf, box, strength) {
  const { data, width } = buf;
  const rw = box.x2 - box.x1;
  const rh = box.y2 - box.y1;
  const radius = Math.max(2, Math.round(strength / 3));
  const channels = new Array(3);
  for (let c = 0; c < 3; c++) {
    const plane = new Float32Array(rw * rh);
    for (let y = 0; y < rh; y++) {
      for (let x = 0; x < rw; x++) {
        plane[y * rw + x] = data[((box.y1 + y) * width + box.x1 + x) * 4 + c];
      }
    }
    channels[c] = plane;
  }
  const rowSrc = new Float32Array(rw);
  const rowDst = new Float32Array(rw);
  const colSrc = new Float32Array(rh);
  const colDst = new Float32Array(rh);
  for (let c = 0; c < 3; c++) {
    const plane = channels[c];
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < rh; y++) {
        for (let x = 0; x < rw; x++) rowSrc[x] = plane[y * rw + x];
        blurLine(rowSrc, rowDst, rw, radius);
        for (let x = 0; x < rw; x++) plane[y * rw + x] = rowDst[x];
      }
      for (let x = 0; x < rw; x++) {
        for (let y = 0; y < rh; y++) colSrc[y] = plane[y * rw + x];
        blurLine(colSrc, colDst, rh, radius);
        for (let y = 0; y < rh; y++) plane[y * rw + x] = colDst[y];
      }
    }
  }
  for (let y = 0; y < rh; y++) {
    for (let x = 0; x < rw; x++) {
      const i = ((box.y1 + y) * width + box.x1 + x) * 4;
      for (let c = 0; c < 3; c++) data[i + c] = Math.round(channels[c][y * rw + x]);
      data[i + 3] = 255;
    }
  }
}

/** Apply redaction to every box, in place. */
export function redactBuffer(buf, boxes, opts) {
  const rgb = parseHexColor(opts.color);
  for (const raw of boxes) {
    const box = clampBox(raw, buf.width, buf.height);
    if (opts.style === "solid") fillSolid(buf, box, rgb);
    else if (opts.style === "mosaic") applyMosaic(buf, box, opts.mosaicSize);
    else applyBlur(buf, box, opts.blurStrength);
  }
}
