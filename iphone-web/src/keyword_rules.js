/**
 * Pure parser and exporter for batch manual keyword rules (zero DOM, zero storage).
 *
 * Supported formats:
 *   - Plain keyword:           王小明
 *   - Mapped rule:             王小明 => 客戶A   (also accepts -> and ：)
 *   - CSV 2-column / 3-column: keyword,replacement[,group]  (with quoted cells & header skip)
 *   - Inline list:             A, B, C  or  A、B；C
 */

function parseCsvRow(line) {
  const cols = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      cols.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  cols.push(cur);
  return cols;
}

export function escapeCsvCell(val) {
  const s = String(val ?? "");
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

const HEADER_KW = new Set(["keyword", "term", "關鍵字", "原始詞"]);
const HEADER_REPL = new Set(["replacement", "placeholder", "alias", "代號", "替換代號", "替換詞"]);

export function parseKeywordRules(input, opts = {}) {
  const caseSensitive = Boolean(opts.caseSensitive);
  const collected = [];

  const add = (keyword, replacement = null, group = "") => {
    const k = String(keyword ?? "").trim();
    if (!k) return;
    const r = String(replacement ?? "").trim() || null;
    const g = String(group ?? "").trim();
    collected.push({ keyword: k, replacement: r, group: g });
  };

  const parseToken = (token) => {
    const t = String(token ?? "").trim();
    if (!t) return;
    const m = /^(.+?)\s*(?:=>|->|：)\s*(.+)$/.exec(t);
    if (m) add(m[1], m[2]);
    else add(t, null);
  };

  if (typeof input === "string") {
    const lines = input.split(/\r?\n/);
    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx].trim();
      if (!line || line.startsWith("#")) continue;

      if (line.includes("=>") || line.includes("->") || line.includes("：")) {
        const m = /^(.+?)\s*(?:=>|->|：)\s*(.*)$/.exec(line);
        if (m) {
          add(m[1], m[2] || null);
          continue;
        }
      }

      if (
        line.includes(",") &&
        !line.includes("，") &&
        !line.includes("、") &&
        !line.includes(";") &&
        !line.includes("；")
      ) {
        const row = parseCsvRow(line);
        if (row.length === 2 || row.length === 3) {
          const c0 = row[0].trim();
          const c1 = row[1].trim();
          const c2 = (row[2] ?? "").trim();
          if (idx === 0 && HEADER_KW.has(c0.toLowerCase()) && (HEADER_REPL.has(c1.toLowerCase()) || !c1)) {
            continue;
          }
          add(c0, c1 || null, c2);
          continue;
        }
      }

      for (const part of line.split(/[,，、;；]+/)) {
        parseToken(part);
      }
    }
  } else if (Array.isArray(input)) {
    for (const item of input) {
      if (typeof item === "string") parseToken(item);
      else if (item && typeof item === "object") add(item.keyword, item.replacement, item.group);
    }
  }

  // Deduplicate keeping latest replacement/group when the same keyword appears twice
  const dedup = new Map();
  for (const r of collected) {
    const key = caseSensitive ? r.keyword : r.keyword.toLowerCase();
    const existing = dedup.get(key);
    if (!existing) {
      dedup.set(key, r);
    } else {
      if (r.replacement) existing.replacement = r.replacement;
      if (r.group) existing.group = r.group;
    }
  }

  return [...dedup.values()].sort((a, b) => b.keyword.length - a.keyword.length);
}

export function formatRulesCsv(rules) {
  const lines = ["keyword,replacement,group"];
  for (const r of rules || []) {
    if (!r || !String(r.keyword ?? "").trim()) continue;
    lines.push([escapeCsvCell(r.keyword), escapeCsvCell(r.replacement ?? ""), escapeCsvCell(r.group ?? "")].join(","));
  }
  return lines.join("\n") + "\n";
}

export function formatRulesTxt(rules) {
  const lines = [];
  for (const r of rules || []) {
    if (!r || !String(r.keyword ?? "").trim()) continue;
    lines.push(r.replacement ? `${r.keyword} => ${r.replacement}` : r.keyword);
  }
  return lines.join("\n") + (lines.length ? "\n" : "");
}
