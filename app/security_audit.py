"""Non-blocking post-redaction security audit helpers for text, images, and PDFs."""

from __future__ import annotations

import io

import pymupdf as fitz
from PIL import Image

from app.models import SecurityAudit

_STYLE_WARNING_TEXT = (
    "目前使用馬賽克／模糊樣式，可能被 AI 模型反推還原；高敏感資料建議改用「實心色塊」。"
)


def style_risk_warning(style: str) -> str | None:
    """Return a non-blocking warning when a potentially reversible redaction style is used."""
    if str(style or "").lower() in {"mosaic", "blur"}:
        return _STYLE_WARNING_TEXT
    return None


def mask_sample(text: str) -> str:
    """Mask a sensitive sample string so audit reports never leak full values."""
    s = str(text or "").strip()
    if len(s) <= 2:
        return "*" * len(s)
    if len(s) <= 5:
        return s[0] + "*" * (len(s) - 2) + s[-1]
    return s[:2] + "*" * min(6, len(s) - 4) + s[-2:]


def audit_image_bytes(image_bytes: bytes, style: str = "solid") -> SecurityAudit:
    """Verify exported image bytes have zero EXIF/XMP metadata and flag reversible styles."""
    warnings: list[str] = []
    style_warn = style_risk_warning(style)
    if style_warn:
        warnings.append(style_warn)

    exif_stripped = True
    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            has_exif_obj = len(img.getexif()) > 0
            has_exif_info = bool(img.info.get("exif")) or bool(img.info.get("xmp"))
            if has_exif_obj or has_exif_info:
                exif_stripped = False
                warnings.append("偵測到匯出圖片仍殘留 EXIF 或 XMP 中繼資料。")
    except Exception as exc:
        exif_stripped = False
        warnings.append(f"無法檢查匯出圖片中繼資料：{exc}")

    return SecurityAudit(
        passed=exif_stripped and style_warn is None,
        style_warning=style_warn,
        exif_stripped=exif_stripped,
        warnings=warnings,
    )


def audit_pdf_bytes(pdf_bytes: bytes, style: str = "solid") -> SecurityAudit:
    """Verify rasterized PDF has zero residual text layer and wiped metadata."""
    warnings: list[str] = []
    style_warn = style_risk_warning(style)
    if style_warn:
        warnings.append(style_warn)

    residual_chars = 0
    metadata_cleared = True
    try:
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
        try:
            for idx in range(doc.page_count):
                residual_chars += len(doc.load_page(idx).get_text().strip())
            meta = doc.metadata or {}
            for key in ("author", "title", "subject", "creator", "producer", "keywords"):
                if str(meta.get(key) or "").strip():
                    metadata_cleared = False
                    break
        finally:
            doc.close()
    except Exception as exc:
        metadata_cleared = False
        warnings.append(f"無法檢查匯出 PDF：{exc}")

    if residual_chars > 0:
        warnings.append(f"匯出 PDF 仍偵測到 {residual_chars} 個隱藏文字字元。")
    if not metadata_cleared:
        warnings.append("匯出 PDF 仍殘留文件屬性中繼資料。")

    return SecurityAudit(
        passed=(residual_chars == 0 and metadata_cleared and style_warn is None),
        style_warning=style_warn,
        residual_text_chars=residual_chars,
        metadata_cleared=metadata_cleared,
        warnings=warnings,
    )
