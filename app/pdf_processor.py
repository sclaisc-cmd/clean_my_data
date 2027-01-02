"""PDF PII analysis (embedded text layer + scanned OCR fallback) and fully rasterized export."""

from __future__ import annotations

import io

import cv2
import pymupdf as fitz
import numpy as np
from PIL import Image

from app.image_processor import (
    PDFSessionData,
    SESSION_STORE,
    apply_redactions_to_pil,
    deduplicate_boxes,
    detect_pii_on_lines,
)
from app.models import (
    CATEGORY_LOOKUP,
    DetectionBox,
    PDFAnalyzeResponse,
    PDFPageInfo,
    PIICategory,
)
from app.ocr_engine import OCREngine, OCRLine
from app.visual_detector import VisualDetector

_VISUAL = VisualDetector()
_MAX_PDF_PAGES = 50


def _extract_pdf_text_lines(
    page: fitz.Page,
    scale: float,
    img_w: int | None = None,
    img_h: int | None = None,
) -> list[OCRLine]:
    """Extract embedded PDF text lines scaled from points to rendered pixel coordinates.

    PyMuPDF's ``get_text("dict")`` returns bounding boxes in unrotated PDF space,
    whereas ``get_pixmap()`` renders the rotated/cropped page. Multiply by
    ``page.rotation_matrix`` so landscape/rotated statements (e.g. /Rotate 90 or 270)
    align exactly with the rendered image.
    """
    lines: list[OCRLine] = []
    rot_mat = page.rotation_matrix
    max_w = img_w if img_w is not None else int(round(page.rect.width * scale))
    max_h = img_h if img_h is not None else int(round(page.rect.height * scale))
    text_dict = page.get_text("dict")
    for block in text_dict.get("blocks", []):
        if block.get("type", 0) != 0:
            continue
        for line in block.get("lines", []):
            spans = line.get("spans", [])
            if not spans:
                continue
            text_str = "".join(str(sp.get("text", "")) for sp in spans).strip()
            if not text_str:
                continue
            bx0, by0, bx1, by1 = line.get("bbox", (0, 0, 0, 0))
            rot_rect = (fitz.Rect(bx0, by0, bx1, by1) * rot_mat).normalize()
            x1 = max(0, min(max_w - 1, int(round(rot_rect.x0 * scale))))
            y1 = max(0, min(max_h - 1, int(round(rot_rect.y0 * scale))))
            x2 = max(0, min(max_w, int(round(rot_rect.x1 * scale))))
            y2 = max(0, min(max_h, int(round(rot_rect.y1 * scale))))
            if x2 <= x1 or y2 <= y1:
                continue
            poly = [[float(x1), float(y1)], [float(x2), float(y1)], [float(x2), float(y2)], [float(x1), float(y2)]]
            lines.append(
                OCRLine(
                    polygon=poly,
                    bbox=[x1, y1, x2, y2],
                    text=text_str,
                    confidence=0.98,
                )
            )
    return lines


def analyze_pdf(
    pdf_bytes: bytes,
    categories: set[str] | None = None,
    custom_keywords: list[str] | None = None,
    dpi: int = 150,
    custom_rules: list[dict | object] | None = None,
    case_sensitive: bool = False,
    manual_only: bool = False,
) -> PDFAnalyzeResponse:
    """Analyze every page of a PDF (native text or OCR fallback + visual detectors) in RAM."""
    if manual_only:
        enabled = {PIICategory.CUSTOM.value}
    else:
        enabled = categories if categories is not None else {
            c_id for c_id, meta in CATEGORY_LOOKUP.items() if "pdf" in meta["applies_to"]
        }
    scale = dpi / 72.0

    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        if doc.page_count == 0:
            raise ValueError("PDF 檔案沒有任何頁面")
        if doc.page_count > _MAX_PDF_PAGES:
            raise ValueError(f"單次最多支援 {_MAX_PDF_PAGES} 頁 PDF（目前 {doc.page_count} 頁）")

        rendered_images: list[Image.Image] = []
        page_sizes: list[tuple[int, int]] = []
        page_infos: list[PDFPageInfo] = []

        for page_index in range(doc.page_count):
            page = doc.load_page(page_index)
            pix = page.get_pixmap(dpi=dpi, alpha=False)
            pil_img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
            clean_img = Image.new("RGB", pil_img.size)
            clean_img.paste(pil_img)

            rendered_images.append(clean_img)
            page_sizes.append((pix.width, pix.height))

            img_bgr = cv2.cvtColor(np.array(clean_img), cv2.COLOR_RGB2BGR)

            # Use embedded PDF text when available; otherwise fall back to RapidOCR
            pdf_lines = _extract_pdf_text_lines(page, scale=scale, img_w=pix.width, img_h=pix.height)
            if len("".join(l.text for l in pdf_lines).strip()) >= 4:
                lines_for_detection = pdf_lines
            else:
                lines_for_detection = OCREngine.get_instance().run(img_bgr)

            detections = detect_pii_on_lines(
                ocr_lines=lines_for_detection,
                img_w=pix.width,
                img_h=pix.height,
                categories=enabled,
                custom_keywords=custom_keywords,
                custom_rules=custom_rules,
                case_sensitive=case_sensitive,
                manual_only=manual_only,
            )

            if not manual_only and PIICategory.FACE.value in enabled:
                detections.extend(_VISUAL.detect_faces(img_bgr))
            if not manual_only and PIICategory.BARCODE_QR.value in enabled:
                detections.extend(_VISUAL.detect_barcodes_and_qr(img_bgr))

            detections = deduplicate_boxes(detections)
            page_infos.append(
                PDFPageInfo(
                    page_index=page_index,
                    width=pix.width,
                    height=pix.height,
                    detections=detections,
                )
            )
    finally:
        doc.close()

    session_id = SESSION_STORE.put_pdf(PDFSessionData(pages=rendered_images, page_sizes=page_sizes))
    return PDFAnalyzeResponse(
        session_id=session_id,
        page_count=len(page_infos),
        pages=page_infos,
    )


def redact_pdf(
    pdf_data: PDFSessionData,
    pages_boxes: dict[int, list[DetectionBox]],
    style: str = "solid",
    color: str = "#111827",
    blur_strength: int = 25,
    mosaic_size: int = 12,
    dpi: int = 150,
) -> bytes:
    """Rasterize every page after applying redactions so zero original text layer or metadata remains."""
    out_doc = fitz.open()
    try:
        for page_idx, page_img in enumerate(pdf_data.pages):
            boxes = pages_boxes.get(page_idx, [])
            redacted_pil = apply_redactions_to_pil(
                pil_image=page_img,
                boxes=boxes,
                style=style,
                color=color,
                blur_strength=blur_strength,
                mosaic_size=mosaic_size,
            )
            buf = io.BytesIO()
            redacted_pil.save(buf, format="PNG")
            png_bytes = buf.getvalue()

            w_px, h_px = redacted_pil.size
            pt_w = w_px * 72.0 / dpi
            pt_h = h_px * 72.0 / dpi
            new_page = out_doc.new_page(width=pt_w, height=pt_h)
            new_page.insert_image(fitz.Rect(0, 0, pt_w, pt_h), stream=png_bytes)

        out_doc.set_metadata({})
        return out_doc.tobytes(garbage=4, deflate=True)
    finally:
        out_doc.close()
