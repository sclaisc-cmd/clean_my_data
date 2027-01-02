"""Unit tests for offline PII detection, checksum validators, and reversible text redaction."""

from app.models import PIICategory
from app.pii_detector import (
    PIIDetector,
    is_valid_cn_id,
    is_valid_hk_id,
    is_valid_luhn,
    is_valid_tw_id,
    is_valid_tw_tax_id,
)

detector = PIIDetector()


def test_checksum_validators():
    assert is_valid_tw_id("A123456789") is True
    assert is_valid_tw_id("A800000014") is True
    assert is_valid_tw_id("A123456780") is False

    assert is_valid_hk_id("A123456(3)") is True
    assert is_valid_hk_id("A123456(9)") is False

    assert is_valid_cn_id("110105199001011232") is True
    assert is_valid_cn_id("110105199001011239") is False

    assert is_valid_luhn("4111-1111-1111-1111") is True
    assert is_valid_luhn("4111-1111-1111-1112") is False

    assert is_valid_tw_tax_id("04595257") is True
    assert is_valid_tw_tax_id("12345679") is False


def test_detect_ids_phones_emails_addresses():
    sample = (
        "身分證：A123456789，居留證：A800000014，香港證件 A123456(3)，大陸證件 110105199001011232。\n"
        "手機 0912-345-678，市話 (02)2345-6789，香港 +852 6123 4567，Email: alice.lin@example.com。\n"
        "台灣地址：台北市信義區松仁路100號12樓，英文地址：1600 Amphitheatre Parkway, Mountain View, CA 94043。"
    )
    spans = detector.detect_text(sample)
    cats_texts = {(s.category, s.text) for s in spans}

    assert (PIICategory.ID_NUMBER.value, "A123456789") in cats_texts
    assert (PIICategory.ID_NUMBER.value, "A800000014") in cats_texts
    assert (PIICategory.ID_NUMBER.value, "A123456(3)") in cats_texts
    assert (PIICategory.ID_NUMBER.value, "110105199001011232") in cats_texts
    assert (PIICategory.PHONE.value, "0912-345-678") in cats_texts
    assert (PIICategory.PHONE.value, "(02)2345-6789") in cats_texts
    assert (PIICategory.PHONE.value, "+852 6123 4567") in cats_texts
    assert (PIICategory.EMAIL.value, "alice.lin@example.com") in cats_texts

    addr_texts = [s.text for s in spans if s.category == PIICategory.ADDRESS.value]
    assert any("台北市信義區松仁路100號12樓" in a for a in addr_texts)
    assert any("1600 Amphitheatre Parkway" in a for a in addr_texts)


def test_detect_names_and_avoid_false_positives():
    sample = "申請人姓名：林志明，請陳美玲小姐確認。台北市政府與台灣銀行不應被當成姓名。"
    spans = detector.detect_text(sample)
    names = [s.text for s in spans if s.category == PIICategory.NAME.value]
    assert "林志明" in names
    assert "陳美玲" in names
    assert "台北市" not in names
    assert "台灣銀行" not in names


def test_detect_financial_secrets_birthdate_and_custom():
    fake_openai = "sk-" + "proj-" + "1234567890" + "abcdefghij"
    fake_google = "AIza" + "SyD" + "0" * 32
    fake_github = "ghp_" + "1234567890" * 3 + "1234"
    sample = (
        "卡號 4111-1111-1111-1111，銀行帳號：123456789012，統編：04595257。\n"
        f"金鑰 {fake_openai}，Google Key {fake_google}，\n"
        f"GitHub {fake_github}，IP 10.24.55.8，版本 v1.2.3.4，套件 opencv_python_headless-5.1.0.95-cp37-abi3-macosx_15_0_arm64.whl。\n"
        "出生日期：1992/08/15，出貨日期：2026/12/03，專案：PhoenixSecret。"
    )
    spans = detector.detect_text(sample, custom_keywords=["PhoenixSecret"])
    by_cat = {}
    for s in spans:
        by_cat.setdefault(s.category, []).append(s.text)

    assert "4111-1111-1111-1111" in by_cat.get(PIICategory.FINANCIAL.value, [])
    assert "123456789012" in by_cat.get(PIICategory.FINANCIAL.value, [])
    assert "04595257" in by_cat.get(PIICategory.FINANCIAL.value, [])

    secrets = by_cat.get(PIICategory.SECRET.value, [])
    assert fake_openai in secrets
    assert fake_google in secrets
    assert fake_github in secrets
    assert "10.24.55.8" in secrets
    assert "1.2.3.4" not in secrets
    assert "5.1.0.95" not in secrets

    birthdates = by_cat.get(PIICategory.BIRTHDATE.value, [])
    assert "1992/08/15" in birthdates
    assert "2026/12/03" not in birthdates

    assert "PhoenixSecret" in by_cat.get(PIICategory.CUSTOM.value, [])


def test_redact_and_restore_roundtrip():
    text = "姓名：王小明，電話：0912-345-678。請再確認王小明的電話 0912-345-678。"
    redacted, mappings = detector.redact_text(text)

    assert "王小明" not in redacted
    assert "0912-345-678" not in redacted
    assert redacted.count("[姓名_1]") == 2
    assert redacted.count("[電話_1]") == 2

    ai_reply = "建議先聯絡 [姓名_1]（電話 [電話_1]）補齊資料。"
    restored = detector.restore_text(ai_reply, mappings)
    assert restored == "建議先聯絡 王小明（電話 0912-345-678）補齊資料。"


def test_hk_abbreviated_addresses():
    cases = [
        'RM 1203, 12/F, WING HING HSE, 88 NATHAN RD, KOWLOON',
        'FLAT A, 5/F, BLK 3, SUNNY CRT, 18 KING ST, HONG KONG',
        'Address: Flat 5, 3/F, Lucky Hse, 10 Queen Road Central, Hong Kong',
    ]
    for addr in cases:
        spans = detector.detect_text('聯絡資料 ' + addr + ' 完')
        found = [s.text for s in spans if s.category == PIICategory.ADDRESS.value]
        assert found, addr
        assert any(('HSE' in f or 'CRT' in f or 'Hse' in f) or 'RD' in f for f in found), (addr, found)
        assert all('完' not in f for f in found)
    # RM / HSE / CRT must be inside the redacted region
    spans = detector.detect_text('RM 1203, 12/F, WING HING HSE, 88 NATHAN RD, KOWLOON')
    assert len(spans) == 1 and spans[0].text.startswith('RM 1203') and spans[0].text.endswith('KOWLOON')
    # No false positive on ordinary English
    assert not [s for s in detector.detect_text('The first street is nice and the court ruled today.') if s.category == PIICategory.ADDRESS.value]


def test_english_uppercase_member_name():
    spans = detector.detect_text("Member Name: CHAN TAI MAN\nTel: 2345 6789")
    assert 'CHAN TAI MAN' in [s.text for s in spans if s.category == PIICategory.NAME.value]


def test_batch_custom_keyword_rules_and_swap_safe_restore():
    from app.pii_detector import parse_custom_keyword_rules

    raw = """
# comment
keyword,replacement
"Acme, Inc.",[COMPANY_1]
陳大明 => 客戶A
陳大明有限公司 -> [公司_1]
Secret：[SEC]
"""
    rules = parse_custom_keyword_rules(raw_text=raw, case_sensitive=True)
    assert rules[0]["keyword"] == "Acme, Inc."
    assert any(r["keyword"] == "陳大明有限公司" and r["replacement"] == "[公司_1]" for r in rules)

    src = "陳大明有限公司 聯絡陳大明，電話 0912-345-678，Secret 與 secret，Acme, Inc."
    redacted, mappings = detector.redact_text(
        src,
        custom_rules=rules,
        case_sensitive=True,
        manual_only=True,
    )
    assert "[公司_1]" in redacted
    assert "客戶A" in redacted
    assert "[COMPANY_1]" in redacted
    assert "[SEC]" in redacted
    assert "secret" in redacted  # case-sensitive kept lowercase
    assert "0912-345-678" in redacted  # manual_only skipped auto phone detection
    assert detector.restore_text(redacted, mappings) == src

    # Swap safety: single-pass restore must not overwrite A<->B
    swapped = detector.restore_text(
        "A and B",
        [{"placeholder": "A", "original": "B"}, {"placeholder": "B", "original": "A"}],
    )
    assert swapped == "B and A"


def test_hk_tw_enhanced_patterns_and_text_audit():
    from app.pii_detector import is_valid_iban

    assert is_valid_iban("GB82WEST12345698765432") is True
    assert is_valid_iban("GB00WEST12345698765432") is False

    sample = (
        "香港聯絡：9123 4567，公司：香港科技發展有限公司 與 Acme Global Holdings Ltd.，本公司不應誤抓。\n"
        "商業登記證：12345678-000，健保卡號：0001 2345 6789。\n"
        "FPS ID: 91234567，SWIFT: HSBCHKHHHKH，IBAN: GB82WEST12345698765432。\n"
        "日期 2026-12-30 不應誤判成電話。"
    )
    spans = detector.detect_text(sample)
    by_cat: dict[str, list[str]] = {}
    for s in spans:
        by_cat.setdefault(s.category, []).append(s.text)

    assert "9123 4567" in by_cat.get(PIICategory.PHONE.value, [])
    assert "2026-12-30" not in by_cat.get(PIICategory.PHONE.value, [])

    orgs = by_cat.get(PIICategory.ORG.value, [])
    assert any("香港科技發展有限公司" in o for o in orgs)
    assert any("Acme Global Holdings Ltd." in o for o in orgs)
    assert "本公司" not in orgs

    ids = by_cat.get(PIICategory.ID_NUMBER.value, [])
    assert "12345678-000" in ids
    assert "0001 2345 6789" in ids

    fin = by_cat.get(PIICategory.FINANCIAL.value, [])
    assert "91234567" in fin
    assert "HSBCHKHHHKH" in fin
    assert "GB82WEST12345698765432" in fin

    # Secondary audit: clean redacted output passes
    redacted, mappings = detector.redact_text(sample)
    clean_audit = detector.audit_redacted_text(redacted, mappings=mappings)
    assert clean_audit["passed"] is True
    assert clean_audit["residual_pii_count"] == 0

    # Secondary audit: unredacted phone triggers warning with masked sample
    dirty_audit = detector.audit_redacted_text("遺漏電話 9123 4567", mappings=mappings)
    assert dirty_audit["passed"] is False
    assert dirty_audit["residual_pii_count"] == 1
    assert dirty_audit["residual_samples"] and "9123 4567" not in dirty_audit["residual_samples"][0]


def test_multiline_hk_tw_address_and_districts():
    multi = "FLAT 1203 12/F\nTAK WAH HOUSE\nTAK TIN COURT\nLAM TIN KLN"
    addrs = [s.text for s in detector.detect_text(multi) if s.category == PIICategory.ADDRESS.value]
    assert addrs, multi
    joined = " | ".join(addrs)
    assert "FLAT 1203" in joined
    assert "HOUSE" in joined
    assert "COURT" in joined
    assert "LAM TIN KLN" in joined

    for sample, expected in [
        ("LAM TIN KLN", "LAM TIN KLN"),
        ("Room 501, Kwun Tong, Kowloon", "Kwun Tong"),
        ("Address: XINYI RD, TAIPEI", "TAIPEI"),
        ("XINYI, TAIPEI", "XINYI, TAIPEI"),
        ("Suite 1501, Two Pacific Place, 88 Queensway, Admiralty, Hong Kong", "88 Queensway"),
        ("88 Queensway, Admiralty, Hong Kong", "88 Queensway"),
        ("100 Broadway, New York, NY 10005", "100 Broadway"),
    ]:
        found = [s.text for s in detector.detect_text(sample) if s.category == PIICategory.ADDRESS.value]
        assert any(expected.lower() in f.lower() for f in found), (sample, found)

    # No false positive on ordinary prose mentioning a city, court, or "away"
    assert not [s for s in detector.detect_text("I visited Taipei yesterday and the court ruled today.") if s.category == PIICategory.ADDRESS.value]
    assert not [s for s in detector.detect_text("The shop is 2 miles away from here.") if s.category == PIICategory.ADDRESS.value]

def test_hk_tw_bank_account_patterns():
    samples = [
        # HK standalone structured (no context label)
        "012-345-1-234567-8",       # BOCHK (3-3-1-6-1)
        "588-123456-833",           # HSBC / Hang Seng (3-6-3)
        "562-1-234567-8",           # Standard Chartered (3-1-6-1)
        "562-1\u2013123456\u20137", # Standard Chartered with en-dash (–)
        "562\u22121\u2212123456\u22127",  # Standard Chartered with minus sign (−)
        "015-12-345678-9",          # BEA / other (3-2-6-1)
        "1-2345678901-2",           # DBS HK (1-10-1)
        "388-123-4-56789012",       # livi bank (3-3-1-8)
        "389-12345678901",          # Mox Bank (3-11)
        "888123456-789",            # ZA Bank (9-3)
        "901-12345-67",             # Firstrade (3-5-2)
        "U1234567",                 # IBKR live
        "DU1234567",                # IBKR paper
        # TW standalone structured
        "0001234-0567890",          # Chunghwa Post 7-7
        "000123-4 056789-0",        # Chunghwa Post 6-1 6-1
        "822-123456789012",         # CTBC 822 + 12 digits
        "013-001501234567",         # Cathay United 013 + 12 digits
        "700-00012340567890",       # Post 700 + 14 digits
    ]
    for acct in samples:
        found = [s.text for s in detector.detect_text(f"備註 {acct} 完") if s.category == PIICategory.FINANCIAL.value]
        assert acct in found, (acct, found)

    # HK/TW statement & brokerage context labels
    for line, expected in [
        ("「自在理財」客戶號碼 01234512345678", "01234512345678"),
        ("Savings A/C: 588 123456 833", "588 123456 833"),
        ("戶口號碼：004123456789", "004123456789"),
        ("存簿帳號：00012340567890", "00012340567890"),
        ("牛牛號：12345678", "12345678"),
        ("Moomoo ID: 123456", "123456"),
        ("富途賬號 87654321", "87654321"),
    ]:
        found = [s.text for s in detector.detect_text(line) if s.category == PIICategory.FINANCIAL.value]
        assert expected in found, (line, found)

    # No false positives on dates or HK phones
    for benign in ["日期 2026-12-30", "Tel: 852-9123-4567", "Code 123-4567"]:
        assert not [s for s in detector.detect_text(benign) if s.category == PIICategory.FINANCIAL.value], benign
