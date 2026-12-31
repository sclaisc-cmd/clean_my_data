import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeSubBbox,
  decodeYunetOutputs,
  deduplicateBoxes,
  detectDense2dCodeBlobs,
  enhanceGrayscaleContrastInPlace,
  groupPdfTextItemsToLines,
  iou,
  nms,
  rgbaToYunetBgrTensor,
} from "../src/visual_math.js";

describe("visual math helpers", () => {
  it("computes IoU and NMS accurately", () => {
    const a = { x1: 0, y1: 0, x2: 10, y2: 10, score: 0.9 };
    const b = { x1: 0, y1: 0, x2: 10, y2: 10, score: 0.7 };
    const c = { x1: 50, y1: 50, x2: 60, y2: 60, score: 0.8 };
    assert.equal(iou(a, b), 1);
    assert.equal(iou(a, c), 0);
    const kept = nms([b, c, a], 0.3);
    assert.equal(kept.length, 2);
    assert.equal(kept[0].score, 0.9);
    assert.equal(kept[1].score, 0.8);
  });

  it("converts RGBA into BGR CHW float32 tensor", () => {
    // 2x2 image, pixel 0 = (R=10, G=20, B=30, A=255)
    const rgba = new Uint8ClampedArray([
      10, 20, 30, 255,
      40, 50, 60, 255,
      70, 80, 90, 255,
      100, 110, 120, 255,
    ]);
    const t = rgbaToYunetBgrTensor(rgba, 2);
    assert.equal(t.length, 12);
    // B plane
    assert.deepEqual([...t.slice(0, 4)], [30, 60, 90, 120]);
    // G plane
    assert.deepEqual([...t.slice(4, 8)], [20, 50, 80, 110]);
    // R plane
    assert.deepEqual([...t.slice(8, 12)], [10, 40, 70, 100]);
  });

  it("decodes YuNet stride 32 face detection and scales back", () => {
    const cls32 = new Float32Array(400);
    const obj32 = new Float32Array(400);
    const bbox32 = new Float32Array(400 * 4);
    // Grid cell (c=5, r=4) -> center = (5*32, 4*32) = (160, 128), size = 64x64
    const idx = 4 * 20 + 5;
    cls32[idx] = 0.9;
    obj32[idx] = 0.9;
    bbox32[idx * 4 + 0] = 0;
    bbox32[idx * 4 + 1] = 0;
    bbox32[idx * 4 + 2] = Math.log(2); // 2 * 32 = 64
    bbox32[idx * 4 + 3] = Math.log(2);

    const boxes = decodeYunetOutputs(
      {
        cls_8: { data: new Float32Array(6400) },
        obj_8: { data: new Float32Array(6400) },
        bbox_8: { data: new Float32Array(6400 * 4) },
        cls_16: { data: new Float32Array(1600) },
        obj_16: { data: new Float32Array(1600) },
        bbox_16: { data: new Float32Array(1600 * 4) },
        cls_32: { data: cls32 },
        obj_32: { data: obj32 },
        bbox_32: { data: bbox32 },
      },
      { inputSize: 640, scaleX: 2, scaleY: 2, imgW: 1280, imgH: 1280 },
    );

    assert.equal(boxes.length, 1);
    assert.equal(boxes[0].category, "FACE");
    // Unpadded region would be x=[256, 384], y=[192, 320]; padded should enclose it
    assert.ok(boxes[0].x1 < 256 && boxes[0].x2 > 384);
    assert.ok(boxes[0].y1 < 192 && boxes[0].y2 > 320);
  });

  it("groups PDF text items on the same row and computes sub-bbox", () => {
    const items = [
      { str: "ID:", transform: [1, 0, 0, 1, 50, 700], width: 20, height: 12 },
      { str: "A123456789", transform: [1, 0, 0, 1, 78, 700], width: 80, height: 12 },
      { str: "Other line", transform: [1, 0, 0, 1, 50, 650], width: 70, height: 12 },
    ];
    // Simple flip-Y viewport transform
    const lines = groupPdfTextItemsToLines(items, (x, y) => [x * 2, (800 - y) * 2]);
    assert.equal(lines.length, 2);
    assert.equal(lines[0].text, "ID: A123456789");
    // Baseline y=700 maps to viewport y=(800-700)*2=200; ascenders sit above (<200), descenders just below (>200).
    assert.ok(lines[0].bbox.y1 < 185, `expected y1 < 185, got ${lines[0].bbox.y1}`);
    assert.ok(lines[0].bbox.y2 > 200 && lines[0].bbox.y2 < 210, `expected y2 near 204.8, got ${lines[0].bbox.y2}`);

    const sub = computeSubBbox(lines[0], 4, 14, 1000, 1600, 0, 0);
    assert.ok(sub.x1 > lines[0].bbox.x1);
    assert.ok(sub.x2 <= Math.ceil(lines[0].bbox.x2));

    const deduped = deduplicateBoxes([
      { x1: 0, y1: 0, x2: 100, y2: 100, score: 0.9 },
      { x1: 2, y1: 2, x2: 98, y2: 98, score: 0.5 },
    ]);
    assert.equal(deduped.length, 1);
  });

  it("splits wide table columns into separate PDF line segments", () => {
    const items = [
      { str: "AK HSE", transform: [10, 0, 0, 10, 40, 700], width: 45, height: 10 },
      { str: "月結單日期", transform: [10, 0, 0, 10, 320, 700], width: 55, height: 10 },
      { str: "2026/06/30", transform: [10, 0, 0, 10, 385, 700], width: 60, height: 10 },
    ];
    const lines = groupPdfTextItemsToLines(items, (x, y) => [x * 2, (800 - y) * 2]);
    assert.equal(lines.length, 2);
    assert.equal(lines[0].text, "AK HSE");
    assert.ok(lines[0].bbox.x2 <= 175, `left column should not stretch right, got x2=${lines[0].bbox.x2}`);
    assert.equal(lines[1].text, "月結單日期 2026/06/30");
    assert.ok(lines[1].bbox.x1 >= 635, `right column should start at x=640, got x1=${lines[1].bbox.x1}`);
  });

  it("detects tiny dense monochrome 2D code blobs and ignores colored squares", () => {
    const w = 600;
    const h = 520;
    const rgba = new Uint8ClampedArray(w * h * 4).fill(255);

    const setPx = (x, y, r, g, b) => {
      const i = (y * w + x) * 4;
      rgba[i] = r;
      rgba[i + 1] = g;
      rgba[i + 2] = b;
      rgba[i + 3] = 255;
    };

    // 1. Deterministic 44x44 dense monochrome 2D code at (360, 285)
    for (let dy = 0; dy < 44; dy++) {
      for (let dx = 0; dx < 44; dx++) {
        const isBorder = dx === 0 || dy === 43;
        const hash = ((dx * 37 + dy * 17 + dx * dy) & 1) === 0;
        const v = isBorder || hash ? 0 : 255;
        setPx(360 + dx, 285 + dy, v, v, v);
      }
    }

    // 2. Colorful blue checkerboard logo at (320, 40) — should be ignored
    for (let dy = 0; dy < 48; dy++) {
      for (let dx = 0; dx < 48; dx++) {
        if ((dx + dy) % 2 === 0) setPx(320 + dx, 40 + dy, 20, 150, 220);
      }
    }

    const boxes = detectDense2dCodeBlobs(rgba, w, h);
    assert.equal(boxes.length, 1, JSON.stringify(boxes));
    assert.ok(boxes[0].x1 <= 362 && boxes[0].y1 <= 287 && boxes[0].x2 >= 402 && boxes[0].y2 >= 327, JSON.stringify(boxes[0]));
  });

  it("stretches low-contrast RGBA to full-range grayscale in place", () => {
    const count = 200;
    const rgba = new Uint8ClampedArray(count * 4);
    for (let i = 0; i < count; i++) {
      const v = i < count / 2 ? 120 : 180;
      const o = i * 4;
      rgba[o] = v;
      rgba[o + 1] = v;
      rgba[o + 2] = v;
      rgba[o + 3] = 200;
    }
    enhanceGrayscaleContrastInPlace(rgba);
    // Low half stretches to 0, high half stretches to 255, alpha set to 255
    assert.equal(rgba[0], 0);
    assert.equal(rgba[1], 0);
    assert.equal(rgba[2], 0);
    assert.equal(rgba[3], 255);
    const last = (count - 1) * 4;
    assert.equal(rgba[last], 255);
    assert.equal(rgba[last + 1], 255);
    assert.equal(rgba[last + 2], 255);
    assert.equal(rgba[last + 3], 255);
  });
});
