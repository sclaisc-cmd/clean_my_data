import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { detectText, redactText, restoreText } from "../src/detector.js";
import { isValidCnId, isValidHkId, isValidLuhn, isValidTwId, isValidTwTaxId } from "../src/validators.js";

const texts = (spans, cat) => spans.filter((s) => s.category === cat).map((s) => s.text);

describe("checksum validators", () => {
  it("validates TW / HK / CN IDs, Luhn and tax id", () => {
    assert.equal(isValidTwId("A123456789"), true);
    assert.equal(isValidTwId("A800000014"), true);
    assert.equal(isValidTwId("A123456780"), false);

    assert.equal(isValidHkId("A123456(3)"), true);
    assert.equal(isValidHkId("A123456(9)"), false);

    assert.equal(isValidCnId("110105199001011232"), true);
    assert.equal(isValidCnId("110105199001011239"), false);

    assert.equal(isValidLuhn("4111-1111-1111-1111"), true);
    assert.equal(isValidLuhn("4111-1111-1111-1112"), false);

    assert.equal(isValidTwTaxId("04595257"), true);
    assert.equal(isValidTwTaxId("12345679"), false);
  });
});

describe("detectText", () => {
  it("detects ids, phones, emails and addresses", () => {
    const sample =
      "身分證：A123456789，居留證：A800000014，香港證件 A123456(3)，大陸證件 110105199001011232。\n" +
      "手機 0912-345-678，市話 (02)2345-6789，香港 +852 6123 4567，Email: alice.lin@example.com。\n" +
      "台灣地址：台北市信義區松仁路100號12樓，英文地址：1600 Amphitheatre Parkway, Mountain View, CA 94043。";
    const spans = detectText(sample);

    const ids = texts(spans, "ID_NUMBER");
    assert.ok(ids.includes("A123456789"));
    assert.ok(ids.includes("A800000014"));
    assert.ok(ids.includes("A123456(3)"));
    assert.ok(ids.includes("110105199001011232"));

    const phones = texts(spans, "PHONE");
    assert.ok(phones.includes("0912-345-678"));
    assert.ok(phones.includes("(02)2345-6789"));
    assert.ok(phones.includes("+852 6123 4567"));

    assert.ok(texts(spans, "EMAIL").includes("alice.lin@example.com"));

    const addrs = texts(spans, "ADDRESS");
    assert.ok(addrs.some((a) => a.includes("台北市信義區松仁路100號12樓")));
    assert.ok(addrs.some((a) => a.includes("1600 Amphitheatre Parkway")));
  });

  it("detects names, propagates them, and avoids false positives", () => {
    const spans = detectText("申請人姓名：林志明，請陳美玲小姐確認。林志明稍後回覆。台北市政府與台灣銀行不應被當成姓名。");
    const names = texts(spans, "NAME");
    assert.equal(names.filter((n) => n === "林志明").length, 2);
    assert.ok(names.includes("陳美玲"));
    assert.ok(!names.includes("台北市"));
    assert.ok(!names.includes("台灣銀行"));
  });

  it("detects financial, secrets, birthdate and custom keywords", () => {
    const fakeOpenai = "sk-" + "proj-" + "1234567890" + "abcdefghij";
    const fakeGoogle = "AIza" + "SyD" + "0".repeat(32);
    const fakeGithub = "ghp_" + "1234567890".repeat(3) + "1234";
    const sample =
      "卡號 4111-1111-1111-1111，銀行帳號：123456789012，統編：04595257。\n" +
      `金鑰 ${fakeOpenai}，Google Key ${fakeGoogle}，\n` +
      `GitHub ${fakeGithub}，IP 10.24.55.8，版本 v1.2.3.4，套件 opencv_python_headless-5.1.0.95-cp37-abi3-macosx_15_0_arm64.whl。\n` +
      "出生日期：1992/08/15，出貨日期：2026/12/03，專案：PhoenixSecret。";
    const spans = detectText(sample, { customKeywords: ["PhoenixSecret"] });

    const fin = texts(spans, "FINANCIAL");
    assert.ok(fin.includes("4111-1111-1111-1111"));
    assert.ok(fin.includes("123456789012"));
    assert.ok(fin.includes("04595257"));

    const secrets = texts(spans, "SECRET");
    assert.ok(secrets.includes(fakeOpenai));
    assert.ok(secrets.includes(fakeGoogle));
    assert.ok(secrets.includes(fakeGithub));
    assert.ok(secrets.includes("10.24.55.8"));
    assert.ok(!secrets.includes("1.2.3.4"));
    assert.ok(!secrets.includes("5.1.0.95"));

    const births = texts(spans, "BIRTHDATE");
    assert.ok(births.includes("1992/08/15"));
    assert.ok(!births.includes("2026/12/03"));

    assert.ok(texts(spans, "CUSTOM").includes("PhoenixSecret"));
  });

  it("detects HK abbreviated addresses", () => {
    const cases = [
      "RM 1203, 12/F, WING HING HSE, 88 NATHAN RD, KOWLOON",
      "FLAT A, 5/F, BLK 3, SUNNY CRT, 18 KING ST, HONG KONG",
      "Address: Flat 5, 3/F, Lucky Hse, 10 Queen Road Central, Hong Kong",
    ];
    for (const addr of cases) {
      const found = texts(detectText("聯絡資料 " + addr + " 完"), "ADDRESS");
      assert.ok(found.length > 0, addr);
      assert.ok(found.some((f) => /HSE|CRT|Hse|RD/.test(f)), addr);
      assert.ok(found.every((f) => !f.includes("完")), addr);
    }
    const spans = detectText("RM 1203, 12/F, WING HING HSE, 88 NATHAN RD, KOWLOON");
    assert.equal(spans.length, 1);
    assert.ok(spans[0].text.startsWith("RM 1203"));
    assert.ok(spans[0].text.endsWith("KOWLOON"));
    assert.equal(
      texts(detectText("The first street is nice and the court ruled today."), "ADDRESS").length,
      0,
    );
  });

  it("detects uppercase English member names", () => {
    const spans = detectText("Member Name: CHAN TAI MAN\nTel: 2345 6789");
    assert.ok(texts(spans, "NAME").includes("CHAN TAI MAN"));
  });

  it("returns exact slice indices even when capture groups have leading whitespace", () => {
    const sample = "Address:   1600 Amphitheatre Parkway, CA\nPhone:  0912-345-678";
    const spans = detectText(sample);
    for (const s of spans) {
      assert.equal(sample.slice(s.start, s.end), s.text);
    }
  });
});

describe("redact / restore", () => {
  it("round-trips with consistent placeholders (zh)", () => {
    const text = "姓名：王小明，電話：0912-345-678。請再確認王小明的電話 0912-345-678。";
    const { redacted, mappings } = redactText(text);
    assert.ok(!redacted.includes("王小明"));
    assert.ok(!redacted.includes("0912-345-678"));
    assert.equal(redacted.split("[姓名_1]").length - 1, 2);
    assert.equal(redacted.split("[電話_1]").length - 1, 2);
    const restored = restoreText("建議先聯絡 [姓名_1]（電話 [電話_1]）補齊資料。", mappings);
    assert.equal(restored, "建議先聯絡 王小明（電話 0912-345-678）補齊資料。");
  });

  it("supports English placeholders and excluded originals", () => {
    const text = "Member Name: John Smith, Phone: 0912-345-678, Email: john@example.com";
    const { redacted, mappings } = redactText(text, { lang: "en" });
    assert.ok(redacted.includes("[NAME_1]"));
    assert.ok(redacted.includes("[PHONE_1]"));
    assert.ok(redacted.includes("[EMAIL_1]"));
    assert.equal(restoreText(redacted, mappings), text);

    const skipped = redactText(text, { lang: "en", excludedOriginals: new Set(["john@example.com"]) });
    assert.ok(skipped.redacted.includes("john@example.com"));
  });

  it("does not let [姓名_1] clobber [姓名_10]", () => {
    const mappings = [
      { placeholder: "[姓名_1]", original: "A" },
      { placeholder: "[姓名_10]", original: "B" },
    ];
    assert.equal(restoreText("[姓名_10] 與 [姓名_1]", mappings), "B 與 A");
  });

  it("supports custom replacement aliases, longest-first, caseSensitive, manualOnly, and swap-safe restore", () => {
    const src = "陳大明有限公司 聯絡陳大明，電話 0912-345-678，Secret 與 secret";
    const { redacted, mappings } = redactText(src, {
      customRules: [
        { keyword: "陳大明", replacement: "客戶A" },
        { keyword: "陳大明有限公司", replacement: "[公司_1]" },
        { keyword: "Secret", replacement: "[SEC]" },
      ],
      caseSensitive: true,
      manualOnly: true,
    });
    assert.ok(redacted.includes("[公司_1]"));
    assert.ok(redacted.includes("客戶A"));
    assert.ok(redacted.includes("0912-345-678")); // auto PII disabled in manualOnly mode
    assert.ok(redacted.includes("[SEC]"));
    assert.ok(redacted.includes("secret")); // case-sensitive preserved lowercase
    assert.equal(restoreText(redacted, mappings), src);

    // Single-pass swap safety: A <-> B must not overwrite each other
    const swapped = restoreText("A and B", [
      { placeholder: "A", original: "B" },
      { placeholder: "B", original: "A" },
    ]);
    assert.equal(swapped, "B and A");
  });

  it("detects multi-line HK/TW addresses with HOUSE, COURT, and district+region names", () => {
    const multi = "FLAT 1203 12/F\nTAK WAH HOUSE\nTAK TIN COURT\nLAM TIN KLN";
    const addrs = detectText(multi).filter((s) => s.category === "ADDRESS").map((s) => s.text);
    const joined = addrs.join(" | ");
    assert.ok(joined.includes("FLAT 1203"), joined);
    assert.ok(joined.includes("HOUSE"), joined);
    assert.ok(joined.includes("COURT"), joined);
    assert.ok(joined.includes("LAM TIN KLN"), joined);

    const standalones = [
      ["LAM TIN KLN", "LAM TIN KLN"],
      ["Room 501, Kwun Tong, Kowloon", "Kwun Tong"],
      ["Address: XINYI RD, TAIPEI", "TAIPEI"],
      ["XINYI, TAIPEI", "XINYI, TAIPEI"],
      ["Suite 1501, Two Pacific Place, 88 Queensway, Admiralty, Hong Kong", "88 Queensway"],
      ["88 Queensway, Admiralty, Hong Kong", "88 Queensway"],
      ["100 Broadway, New York, NY 10005", "100 Broadway"],
    ];
    for (const [sample, expected] of standalones) {
      const found = detectText(sample).filter((s) => s.category === "ADDRESS").map((s) => s.text);
      assert.ok(found.some((f) => f.toLowerCase().includes(expected.toLowerCase())), `${sample} -> ${JSON.stringify(found)}`);
    }

    const neg = detectText("I visited Taipei yesterday and the court ruled today.").filter((s) => s.category === "ADDRESS");
    assert.equal(neg.length, 0);
    const negAway = detectText("The shop is 2 miles away from here.").filter((s) => s.category === "ADDRESS");
    assert.equal(negAway.length, 0);
  });

  it("detects HK/TW banks, digital banks, Unicode dashes, IBKR/Futu/Firstrade, FPS, IBAN, SWIFT, BRN, NHI, and HK local phones", () => {
    const finSamples = [
      "012-345-1-234567-8",
      "588-123456-833",
      "562-1-123456-7",
      "562-1\u2013123456\u20137",
      "562\u22121\u2212123456\u22127",
      "015-12-345678-9",
      "1-2345678901-2",
      "388-123-4-56789012",
      "389-12345678901",
      "888123456-789",
      "901-12345-67",
      "U1234567",
      "DU1234567",
      "0001234-0567890",
      "000123-4 056789-0",
      "822-123456789012",
      "013-001501234567",
      "700-00012340567890",
      "GB82WEST12345698765432",
    ];
    for (const acct of finSamples) {
      const found = detectText(`備註 ${acct} 完`).filter((s) => s.category === "FINANCIAL").map((s) => s.text);
      assert.ok(found.includes(acct), `${acct} -> ${JSON.stringify(found)}`);
    }

    const ctxSamples = [
      ["「自在理財」客戶號碼 01234512345678", "FINANCIAL", "01234512345678"],
      ["Savings A/C: 588 123456 833", "FINANCIAL", "588 123456 833"],
      ["戶口號碼：004123456789", "FINANCIAL", "004123456789"],
      ["存簿帳號：00012340567890", "FINANCIAL", "00012340567890"],
      ["牛牛號：12345678", "FINANCIAL", "12345678"],
      ["Moomoo ID: 123456", "FINANCIAL", "123456"],
      ["富途賬號 87654321", "FINANCIAL", "87654321"],
      ["FPS ID: 91234567", "FINANCIAL", "91234567"],
      ["SWIFT Code: HSBCHKHHHKH", "FINANCIAL", "HSBCHKHHHKH"],
      ["BRN: 12345678-000", "ID_NUMBER", "12345678-000"],
      ["健保卡號：0001 2345 6789", "ID_NUMBER", "0001 2345 6789"],
      ["聯絡 9123 4567 查詢", "PHONE", "9123 4567"],
      ["WhatsApp: 6123-4567", "PHONE", "6123-4567"],
    ];
    for (const [line, cat, expected] of ctxSamples) {
      const found = detectText(line).filter((s) => s.category === cat).map((s) => s.text);
      assert.ok(found.includes(expected), `${line} -> ${JSON.stringify(found)}`);
    }

    for (const benign of ["日期 2026-12-30", "Tel: 852-9123-4567", "Code 123-4567"]) {
      const found = detectText(benign).filter((s) => s.category === "FINANCIAL");
      assert.equal(found.length, 0, benign);
    }
  });
});
