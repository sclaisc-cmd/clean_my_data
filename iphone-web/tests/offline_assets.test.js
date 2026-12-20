import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("offline PWA assets", () => {
  it("contains zero external http:// or https:// URLs in app files", () => {
    const srcFiles = fs
      .readdirSync(path.join(ROOT, "src"))
      .filter((f) => f.endsWith(".js") || f.endsWith(".css"))
      .map((f) => path.join("src", f));
    const files = ["index.html", "manifest.webmanifest", "sw.js", ...srcFiles];

    for (const rel of files) {
      const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
      assert.ok(!content.includes("http://"), `${rel} contains http://`);
      assert.ok(!content.includes("https://"), `${rel} contains https://`);
    }
  });

  it("precaches only existing files in sw.js SHELL", () => {
    const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
    const match = sw.match(/const\s+SHELL\s*=\s*\[([\s\S]*?)\];/);
    assert.ok(match, "SHELL array not found in sw.js");
    const entries = [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    assert.ok(entries.length >= 10, "expected SHELL to list all app files");

    for (const entry of entries) {
      if (entry === "./") continue;
      const fullPath = path.join(ROOT, entry.replace(/^\.\//, ""));
      assert.ok(fs.existsSync(fullPath), `Missing precached asset: ${entry}`);
    }
  });

  it("ships valid PNG icons", () => {
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    for (const icon of ["apple-touch-icon.png", "icon-192.png", "icon-512.png"]) {
      const fullPath = path.join(ROOT, icon);
      assert.ok(fs.existsSync(fullPath), `Missing icon: ${icon}`);
      const buf = fs.readFileSync(fullPath);
      assert.ok(buf.length > 100, `Icon too small: ${icon}`);
      assert.ok(buf.subarray(0, 4).equals(pngSig), `Invalid PNG signature: ${icon}`);
    }
  });
});
