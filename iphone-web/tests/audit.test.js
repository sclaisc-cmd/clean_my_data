import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  auditImageBytes,
  auditPdfMeta,
  auditRedactedText,
  hasJpegExifOrXmp,
  hasPngExifOrXmp,
  maskSample,
  styleRiskWarning,
} from "../src/audit.js";
import { I18N, t } from "../src/i18n.js";

describe("security audit helpers", () => {
  it("masks samples without leaking full sensitive strings", () => {
    assert.equal(maskSample("ab"), "**");
    assert.equal(maskSample("12345"), "1***5");
    assert.equal(maskSample("A123456789"), "A1******89");
  });

  it("flags mosaic and blur styles in both zh and en without blocking solid", () => {
    assert.equal(styleRiskWarning("solid", "zh"), null);
    assert.equal(styleRiskWarning("solid", "en"), null);
    assert.ok(styleRiskWarning("mosaic", "zh")?.includes("實心色塊"));
    assert.ok(styleRiskWarning("blur", "en")?.includes("solid block"));
  });

  it("re-scans redacted text, ignores placeholders, and flags residual PII", () => {
    const clean = auditRedactedText("請聯絡 [姓名_1]，手機 [電話_1]。", {
      mappings: [
        { placeholder: "[姓名_1]", original: "王小明" },
        { placeholder: "[電話_1]", original: "0912-345-678" },
      ],
    });
    assert.equal(clean.passed, true);
    assert.equal(clean.residualCount, 0);

    const leaky = auditRedactedText("請聯絡 [姓名_1]，Email: test@example.com", {
      mappings: [{ placeholder: "[姓名_1]", original: "王小明" }],
      uiLang: "en",
    });
    assert.equal(leaky.passed, false);
    assert.equal(leaky.residualCount, 1);
    assert.equal(leaky.residualSamples.length, 1);
    assert.ok(!leaky.residualSamples[0].includes("test@example.com"));
  });

  it("detects EXIF APP1 in JPEG bytes and eXIf chunk in PNG bytes", () => {
    const cleanJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0xff, 0xd9]);
    assert.equal(hasJpegExifOrXmp(cleanJpeg), false);
    assert.equal(auditImageBytes(cleanJpeg, "image/jpeg", "solid").passed, true);

    const exifJpeg = new Uint8Array([
      0xff, 0xd8,
      0xff, 0xe1, 0x00, 0x08, // APP1 length 8
      0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // "Exif\0\0"
      0xff, 0xd9,
    ]);
    assert.equal(hasJpegExifOrXmp(exifJpeg), true);
    const exifAudit = auditImageBytes(exifJpeg, "image/jpeg", "solid", "zh");
    assert.equal(exifAudit.exifStripped, false);
    assert.equal(exifAudit.passed, false);

    const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const cleanPng = new Uint8Array([
      ...pngSig,
      0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0x00, 0x00, 0x00, 0x00,
    ]);
    assert.equal(hasPngExifOrXmp(cleanPng), false);

    const exifPng = new Uint8Array([
      ...pngSig,
      0x00, 0x00, 0x00, 0x04, // length 4
      0x65, 0x58, 0x49, 0x66, // "eXIf"
      0x01, 0x02, 0x03, 0x04,
      0x00, 0x00, 0x00, 0x00, // crc
      0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0x00, 0x00, 0x00, 0x00,
    ]);
    assert.equal(hasPngExifOrXmp(exifPng), true);
  });

  it("audits rasterized PDF metadata and style warnings", () => {
    const ok = auditPdfMeta({ residualChars: 0, metadataCleared: true, style: "solid" });
    assert.equal(ok.passed, true);
    assert.equal(ok.warnings.length, 0);

    const warn = auditPdfMeta({ residualChars: 5, metadataCleared: false, style: "mosaic", uiLang: "en" });
    assert.equal(warn.passed, false);
    assert.equal(warn.warnings.length, 3);
  });
});

describe("i18n dictionary", () => {
  it("keeps exact key parity between zh and en", () => {
    const zhKeys = Object.keys(I18N.zh).sort();
    const enKeys = Object.keys(I18N.en).sort();
    assert.deepEqual(enKeys, zhKeys);
    assert.equal(t("tabBatch", "en"), "Batch");
    assert.equal(t("tabBatch", "zh"), "批次去敏");
  });
});
