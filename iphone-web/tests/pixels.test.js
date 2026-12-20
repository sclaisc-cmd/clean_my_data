import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyBlur, applyMosaic, clampBox, parseHexColor, redactBuffer } from "../src/pixels.js";

function makeBuf(w, h, fill) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = fill(x, y);
      const i = (y * w + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return { data, width: w, height: h };
}

const px = (b, x, y) => {
  const i = (y * b.width + x) * 4;
  return [b.data[i], b.data[i + 1], b.data[i + 2]];
};

describe("pixel redaction", () => {
  it("parses hex colors with fallback", () => {
    assert.deepEqual(parseHexColor("#000000"), [0, 0, 0]);
    assert.deepEqual(parseHexColor("#fff"), [255, 255, 255]);
    assert.deepEqual(parseHexColor("nonsense"), [17, 24, 39]);
  });

  it("clamps and normalizes boxes", () => {
    assert.deepEqual(clampBox({ x1: 50, y1: 40, x2: -10, y2: 500 }, 100, 100), {
      x1: 0,
      y1: 40,
      x2: 50,
      y2: 100,
    });
    const tiny = clampBox({ x1: 5, y1: 5, x2: 5, y2: 5 }, 100, 100);
    assert.ok(tiny.x2 - tiny.x1 >= 1);
  });

  it("solid fill only touches the box", () => {
    const buf = makeBuf(20, 20, () => [200, 200, 200]);
    redactBuffer(buf, [{ x1: 5, y1: 5, x2: 10, y2: 10 }], {
      style: "solid",
      color: "#000000",
      mosaicSize: 8,
      blurStrength: 15,
    });
    assert.deepEqual(px(buf, 7, 7), [0, 0, 0]);
    assert.deepEqual(px(buf, 4, 4), [200, 200, 200]);
    assert.deepEqual(px(buf, 10, 10), [200, 200, 200]);
  });

  it("mosaic averages each block", () => {
    const buf = makeBuf(8, 8, (x) => (x < 4 ? [0, 0, 0] : [100, 100, 100]));
    applyMosaic(buf, { x1: 0, y1: 0, x2: 8, y2: 8 }, 8);
    assert.deepEqual(px(buf, 0, 0), [50, 50, 50]);
    assert.deepEqual(px(buf, 7, 7), [50, 50, 50]);
  });

  it("blur smooths a sharp edge but keeps outside untouched", () => {
    const buf = makeBuf(40, 10, (x) => (x < 20 ? [0, 0, 0] : [255, 255, 255]));
    applyBlur(buf, { x1: 5, y1: 0, x2: 35, y2: 10 }, 15);
    const edge = px(buf, 20, 5)[0];
    assert.ok(edge > 0);
    assert.ok(edge < 255);
    assert.deepEqual(px(buf, 2, 5), [0, 0, 0]);
    assert.deepEqual(px(buf, 38, 5), [255, 255, 255]);
  });
});
