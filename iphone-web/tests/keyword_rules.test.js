import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatRulesCsv, formatRulesTxt, parseKeywordRules } from "../src/keyword_rules.js";

describe("keyword_rules parser & exporter", () => {
  it("parses arrows, fullwidth colons, plain lists, comments, and sorts longest first", () => {
    const raw = `
# comment line
陳大明 => 客戶A
陳大明有限公司 -> [公司_1]
機密專案：PX9
alpha, beta、gamma；delta
`;
    const rules = parseKeywordRules(raw);
    assert.equal(rules[0].keyword, "陳大明有限公司");
    assert.equal(rules[0].replacement, "[公司_1]");
    const byKw = new Map(rules.map((r) => [r.keyword, r.replacement]));
    assert.equal(byKw.get("陳大明"), "客戶A");
    assert.equal(byKw.get("機密專案"), "PX9");
    assert.equal(byKw.get("alpha"), null);
    assert.equal(byKw.get("delta"), null);
  });

  it("parses CSV two/three-column input with quoted values and skips header", () => {
    const csv = `keyword,replacement,group
"Acme, Inc.",[COMPANY_1],client
王小明,客戶A,vip
`;
    const rules = parseKeywordRules(csv);
    assert.equal(rules.length, 2);
    const acme = rules.find((r) => r.keyword === "Acme, Inc.");
    assert.equal(acme.replacement, "[COMPANY_1]");
    assert.equal(acme.group, "client");
  });

  it("deduplicates respecting caseSensitive and round-trips CSV/TXT export", () => {
    const ci = parseKeywordRules("Acme => A1\nacme => A2", { caseSensitive: false });
    assert.equal(ci.length, 1);
    assert.equal(ci[0].replacement, "A2");

    const cs = parseKeywordRules("Acme => A1\nacme => A2", { caseSensitive: true });
    assert.equal(cs.length, 2);

    const csv = formatRulesCsv(cs);
    const reCsv = parseKeywordRules(csv, { caseSensitive: true });
    assert.equal(reCsv.length, 2);

    const txt = formatRulesTxt(cs);
    assert.ok(txt.includes("Acme => A1"));
    assert.ok(txt.includes("acme => A2"));
  });
});
