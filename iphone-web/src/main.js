/** Main entry point for Clean My Data iPhone-first offline PWA (Phase 1). */
import { auditRedactedText } from "./audit.js";
import { CATEGORIES } from "./categories.js";
import { redactText, restoreText } from "./detector.js";
import { applyUiLanguage, t } from "./i18n.js";
import { initImageEditor } from "./image_editor.js";
import { initBatchEditor } from "./batch_editor.js";
import { parseKeywordRules } from "./keyword_rules.js";
import { initPdfEditor } from "./pdf_editor.js";

const SAMPLE_TEXT =
  "申請人姓名：陳志明，身分證字號：A123456789，出生日期：1990/05/12。\n" +
  "聯絡手機：0912-345-678，Email：ming.chen@example.com\n" +
  "通訊地址：台北市信義區松仁路100號12樓\n" +
  "備註：請王小美小姐協助確認 API Key " + "sk-" + "proj-" + "abc12345678901234567890 與主機 192.168.10.25 連線設定。";

const toastEl = document.getElementById("toast");
let toastTimer = null;

function showToast(msg, kind = "") {
  toastEl.textContent = msg;
  toastEl.className = `toast ${kind}`.trim();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.add("hidden");
  }, 2600);
}

// ---------------------------------------------------------------------------
// Tab navigation
// ---------------------------------------------------------------------------
const tabBtns = [...document.querySelectorAll(".tab-btn")];
const tabSections = {
  text: document.getElementById("tab-text"),
  image: document.getElementById("tab-image"),
  pdf: document.getElementById("tab-pdf"),
  batch: document.getElementById("tab-batch"),
};

tabBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.tab;
    tabBtns.forEach((b) => {
      const active = b === btn;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", String(active));
    });
    Object.entries(tabSections).forEach(([key, sec]) => {
      sec.classList.toggle("active", key === target);
    });
  });
});

// ---------------------------------------------------------------------------
// Clipboard helper
// ---------------------------------------------------------------------------
async function copyText(val, okMsg) {
  if (!val) {
    showToast("目前沒有可複製的內容", "err");
    return;
  }
  try {
    await navigator.clipboard.writeText(val);
    showToast(okMsg, "ok");
    return;
  } catch {
    // Fallback for restricted clipboard contexts.
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = val;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    if (ok) showToast(okMsg, "ok");
    else showToast("無法自動複製，請長按文字框手動拷貝", "err");
  } catch {
    showToast("無法自動複製，請長按文字框手動拷貝", "err");
  }
}

// ---------------------------------------------------------------------------
// Text redaction / restoration tab
// ---------------------------------------------------------------------------
const textInput = document.getElementById("text-input");
const textOutput = document.getElementById("text-output");
const customKwInput = document.getElementById("custom-kw");
const catList = document.getElementById("cat-list");
const mappingWrap = document.getElementById("mapping-wrap");
const mappingList = document.getElementById("mapping-list");
const restoreInput = document.getElementById("restore-input");
const restoreOutput = document.getElementById("restore-output");
const langBtns = [...document.querySelectorAll("[data-lang]")];

const selectedCategories = new Set(CATEGORIES.map((c) => c.id));
const excludedOriginals = new Set();
const textAuditBanner = document.getElementById("text-audit-banner");
const uiLangBtns = [...document.querySelectorAll("[data-ui-lang]")];
let uiLang = "zh";
let lang = "zh";
let activeMappings = [];

function renderCategoryChips() {
  catList.innerHTML = "";
  for (const cat of CATEGORIES) {
    const btn = document.createElement("button");
    btn.type = "button";
    const on = selectedCategories.has(cat.id);
    btn.className = on ? "chip on" : "chip";
    btn.textContent = uiLang === "en" ? cat.labelEn : cat.label;
    btn.setAttribute("aria-pressed", String(on));
    if (on) btn.style.background = cat.color;
    btn.addEventListener("click", () => {
      if (selectedCategories.has(cat.id)) selectedCategories.delete(cat.id);
      else selectedCategories.add(cat.id);
      renderCategoryChips();
      if (textInput.value.trim()) runRedact(false);
    });
    catList.appendChild(btn);
  }
}

const textManualOnly = document.getElementById("text-manual-only");
const textCaseSensitive = document.getElementById("text-case-sensitive");

function parseRules() {
  return parseKeywordRules(customKwInput.value, {
    caseSensitive: Boolean(textCaseSensitive?.checked),
  });
}

function parseKeywords() {
  return parseRules().map((r) => r.keyword);
}

function renderMappings(allMappings, currentMappings) {
  const skippedItems = allMappings.filter((m) => excludedOriginals.has(m.original.trim()));
  if (currentMappings.length === 0 && skippedItems.length === 0) {
    mappingWrap.classList.add("hidden");
    mappingList.innerHTML = "";
    return;
  }

  mappingWrap.classList.remove("hidden");
  mappingList.innerHTML = "";

  const appendRow = (item, skipped) => {
    const row = document.createElement("div");
    row.className = skipped ? "mapping-item skipped" : "mapping-item";

    const ph = document.createElement("span");
    ph.className = "ph";
    ph.textContent = skipped ? `${item.label} (${uiLang === "en" ? "skipped" : "略過"})` : item.placeholder;

    const orig = document.createElement("span");
    orig.className = "orig";
    orig.textContent = item.original;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = skipped ? (uiLang === "en" ? "Restore" : "恢復") : uiLang === "en" ? "Skip" : "略過";
    btn.addEventListener("click", () => {
      const key = item.original.trim();
      if (skipped) excludedOriginals.delete(key);
      else excludedOriginals.add(key);
      runRedact(false);
    });

    row.append(ph, orig, btn);
    mappingList.appendChild(row);
  };

  for (const m of currentMappings) appendRow(m, false);
  for (const m of skippedItems) appendRow(m, true);
}

function renderTextAudit(res, baseOpts) {
  if (!textAuditBanner) return;
  if (!textOutput.value) {
    textAuditBanner.classList.add("hidden");
    return;
  }
  const audit = auditRedactedText(res.redacted, {
    ...baseOpts,
    mappings: res.mappings,
    uiLang,
  });
  if (audit.residualCount > 0) {
    const samples = audit.residualSamples.length
      ? uiLang === "en"
        ? ` (samples: ${audit.residualSamples.join(", ")})`
        : `（範例：${audit.residualSamples.join("、")}）`
      : "";
    textAuditBanner.className = "audit-banner warning";
    textAuditBanner.textContent = `${t("auditTextWarnPrefix", uiLang)} ${audit.residualCount} ${t("auditTextWarnMid", uiLang)}${samples}${t("auditTextWarnSuffix", uiLang)}`;
  } else {
    textAuditBanner.className = "audit-banner ok";
    textAuditBanner.textContent = t("auditTextOk", uiLang);
  }
}

function runRedact(notify = true) {
  const source = textInput.value;
  if (!source.trim()) {
    textOutput.value = "";
    activeMappings = [];
    renderMappings([], []);
    if (textAuditBanner) textAuditBanner.classList.add("hidden");
    if (notify) showToast(uiLang === "en" ? "Please enter or paste text first" : "請先輸入或貼上要處理的文字", "err");
    return;
  }

  const customRules = parseRules();
  const baseOpts = {
    categories: new Set(selectedCategories),
    customRules,
    caseSensitive: Boolean(textCaseSensitive?.checked),
    manualOnly: Boolean(textManualOnly?.checked),
    lang,
  };
  const full = redactText(source, baseOpts);
  const res =
    excludedOriginals.size > 0
      ? redactText(source, { ...baseOpts, excludedOriginals })
      : full;

  textOutput.value = res.redacted;
  activeMappings = res.mappings;
  renderMappings(full.mappings, res.mappings);
  renderTextAudit(res, baseOpts);

  if (notify) {
    if (res.mappings.length > 0) {
      showToast(
        uiLang === "en"
          ? `Redacted ${res.mappings.length} sensitive group(s)`
          : `已替換 ${res.mappings.length} 組敏感資料`,
        "ok",
      );
    } else {
      showToast(uiLang === "en" ? "No sensitive data detected" : "未偵測到敏感資料");
    }
  }
}

langBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    langBtns.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    lang = btn.dataset.lang === "en" ? "en" : "zh";
    if (textInput.value.trim()) runRedact(false);
  });
});

document.getElementById("btn-sample").addEventListener("click", () => {
  excludedOriginals.clear();
  textInput.value = SAMPLE_TEXT;
  runRedact(true);
});

document.getElementById("btn-paste").addEventListener("click", async () => {
  try {
    const pasted = await navigator.clipboard.readText();
    if (!pasted) {
      showToast("剪貼簿目前沒有文字");
      return;
    }
    textInput.value = pasted;
    runRedact(true);
  } catch {
    showToast("無法直接讀取剪貼簿，請在輸入框長按貼上", "err");
  }
});

document.getElementById("btn-clear-text").addEventListener("click", () => {
  textInput.value = "";
  textOutput.value = "";
  restoreInput.value = "";
  restoreOutput.value = "";
  excludedOriginals.clear();
  activeMappings = [];
  renderMappings([], []);
  if (textAuditBanner) textAuditBanner.classList.add("hidden");
  showToast(uiLang === "en" ? "Cleared text and placeholder map" : "已清空文字與暫存對照表", "ok");
});

document.getElementById("btn-redact").addEventListener("click", () => runRedact(true));

document.getElementById("btn-copy-out").addEventListener("click", () => {
  copyText(textOutput.value, "已複製去敏結果，可直接貼給 AI");
});

document.getElementById("btn-share-out").addEventListener("click", async () => {
  const val = textOutput.value;
  if (!val) {
    showToast("目前沒有可分享的內容", "err");
    return;
  }
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ text: val });
      return;
    } catch (err) {
      if (err?.name === "AbortError") return;
    }
  }
  copyText(val, "目前環境不支援分享，已改為複製去敏結果");
});

document.getElementById("btn-restore").addEventListener("click", () => {
  const src = restoreInput.value;
  if (!src.trim()) {
    showToast("請先貼上含有代號的 AI 回覆", "err");
    return;
  }
  if (activeMappings.length === 0) {
    showToast("尚未產生代號對照表，請先執行文字去敏", "err");
    return;
  }
  restoreOutput.value = restoreText(src, activeMappings);
  showToast("已還原 AI 回覆內容", "ok");
});

document.getElementById("btn-copy-restore").addEventListener("click", () => {
  copyText(restoreOutput.value, "已複製還原結果");
});

textManualOnly?.addEventListener("change", () => {
  if (textInput.value.trim()) runRedact(false);
});
textCaseSensitive?.addEventListener("change", () => {
  if (textInput.value.trim()) runRedact(false);
});

// Initialize
applyUiLanguage(uiLang);
renderCategoryChips();
const imageEditor = initImageEditor(showToast, () => uiLang);
const pdfEditor = initPdfEditor(showToast, () => ({
  categories: new Set(selectedCategories),
  customRules: parseRules(),
  caseSensitive: Boolean(textCaseSensitive?.checked),
  manualOnly: Boolean(textManualOnly?.checked),
  uiLang,
}));
const batchEditor = initBatchEditor(showToast, () => ({
  categories: new Set(selectedCategories),
  lang,
  uiLang,
}));

uiLangBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    uiLang = btn.dataset.uiLang === "en" ? "en" : "zh";
    uiLangBtns.forEach((b) => b.classList.toggle("active", b === btn));
    applyUiLanguage(uiLang);
    renderCategoryChips();
    if (textInput.value.trim()) runRedact(false);
    imageEditor?.refreshLanguage?.();
    pdfEditor?.refreshLanguage?.();
    batchEditor?.refreshLanguage?.();
  });
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch(() => {
      // Ignore registration failures on non-HTTPS local preview origins.
    });
  });
}
