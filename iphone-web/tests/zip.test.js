import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildZip, crc32 } from "../src/zip.js";

describe("zip builder", () => {
  it("computes standard CRC-32 for '123456789'", () => {
    const bytes = new TextEncoder().encode("123456789");
    assert.equal(crc32(bytes), 0xcbf43926);
  });

  it("builds a valid ZIP archive with UTF-8 filenames", () => {
    const enc = new TextEncoder();
    const zip = buildZip([
      { name: "報告_redacted.txt", data: enc.encode("hello world") },
      { name: "notes_redacted.md", data: enc.encode("客戶A") },
    ]);
    const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    // Local file header signature
    assert.equal(dv.getUint32(0, true), 0x04034b50);
    // UTF-8 flag set
    assert.equal(dv.getUint16(6, true), 0x0800);
    // End of central directory record at end
    const eocdOffset = zip.length - 22;
    assert.equal(dv.getUint32(eocdOffset, true), 0x06054b50);
    assert.equal(dv.getUint16(eocdOffset + 10, true), 2);
  });
});
