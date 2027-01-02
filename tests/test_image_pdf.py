"""Integration tests for image OCR + EXIF stripping and PDF rasterized redaction."""

from __future__ import annotations

import io
from pathlib import Path

import numpy as np
import pymupdf as fitz
from PIL import Image, ImageDraw, ImageFont

from app.image_processor import analyze_image, redact_image
from app.models import PIICategory
from app.pdf_processor import analyze_pdf, redact_pdf
from app.image_processor import SESSION_STORE
from app.visual_detector import VisualDetector


def _load_font(size: int = 28):
    for font_path in (
        r"C:\Windows\Fonts\msjh.ttc",
        r"C:\Windows\Fonts\mingliu.ttc",
        r"C:\Windows\Fonts\arial.ttf",
    ):
        if Path(font_path).is_file():
            try:
                return ImageFont.truetype(font_path, size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def test_image_analyze_redact_and_strip_exif():
    img = Image.new("RGB", (900, 320), (255, 255, 255))
    draw = ImageDraw.Draw(img)
    font = _load_font(30)
    draw.text((40, 40), "Name: Alice Lin", fill=(0, 0, 0), font=font)
    draw.text((40, 110), "ID: A123456789", fill=(0, 0, 0), font=font)
    draw.text((40, 180), "Tel: 0912-345-678", fill=(0, 0, 0), font=font)
    draw.text((40, 245), "Email: alice@example.com", fill=(0, 0, 0), font=font)

    # Inject synthetic EXIF metadata into JPEG bytes
    exif = Image.Exif()
    exif[0x010F] = "SecretCameraMake"
    exif[0x0110] = "SecretPhoneModel"
    buf = io.BytesIO()
    img.save(buf, format="JPEG", exif=exif.tobytes())
    raw_bytes = buf.getvalue()

    res = analyze_image(raw_bytes)
    assert res.width == 900
    assert res.height == 320
    assert res.ocr_line_count >= 3

    cats = {d.category for d in res.detections}
    assert PIICategory.ID_NUMBER.value in cats
    assert PIICategory.PHONE.value in cats
    assert PIICategory.EMAIL.value in cats

    stored_img = SESSION_STORE.get_image(res.session_id)
    assert stored_img is not None

    out_png = redact_image(stored_img, res.detections, style="solid", color="#000000")
    with Image.open(io.BytesIO(out_png)) as redacted_img:
        assert len(redacted_img.getexif()) == 0
        assert not redacted_img.info.get("exif")
        # Verify at least one detected box region actually changed to black
        x1, y1, x2, y2 = res.detections[0].bbox
        cx = (x1 + x2) // 2
        cy = (y1 + y2) // 2
        assert redacted_img.getpixel((cx, cy)) == (0, 0, 0)

    # Also exercise mosaic & blur styles
    out_mosaic = redact_image(stored_img, res.detections, style="mosaic", mosaic_size=10)
    out_blur = redact_image(stored_img, res.detections, style="blur", blur_strength=25)
    assert len(out_mosaic) > 0 and len(out_blur) > 0


def test_visual_detector_on_synthetic_image():
    vd = VisualDetector()
    assert vd.face_detector_ready is True
    blank = np.full((240, 240, 3), 255, dtype=np.uint8)
    assert vd.detect_faces(blank) == []
    assert vd.detect_barcodes_and_qr(blank) == []


def test_pdf_analyze_and_rasterized_redact():
    doc = fitz.open()
    p1 = doc.new_page(width=595, height=842)
    p1.insert_text((72, 100), "Name: John Doe", fontsize=16)
    p1.insert_text((72, 140), "ID: A123456789", fontsize=16)
    p2 = doc.new_page(width=595, height=842)
    p2.insert_text((72, 100), "Phone: 0912-345-678", fontsize=16)
    p2.insert_text((72, 140), "Email: john.doe@example.com", fontsize=16)
    doc.set_metadata({"author": "SecretAuthor", "title": "Confidential"})
    pdf_bytes = doc.tobytes()
    doc.close()

    res = analyze_pdf(pdf_bytes)
    assert res.page_count == 2
    p1_cats = {d.category for d in res.pages[0].detections}
    p2_cats = {d.category for d in res.pages[1].detections}
    assert PIICategory.ID_NUMBER.value in p1_cats
    assert PIICategory.PHONE.value in p2_cats
    assert PIICategory.EMAIL.value in p2_cats

    pdf_data = SESSION_STORE.get_pdf(res.session_id)
    assert pdf_data is not None

    pages_map = {p.page_index: p.detections for p in res.pages}
    redacted_pdf_bytes = redact_pdf(pdf_data, pages_map, style="solid", color="#111827")

    out_doc = fitz.open(stream=redacted_pdf_bytes, filetype="pdf")
    try:
        assert out_doc.page_count == 2
        # Rasterized PDF must contain zero residual text layer
        for idx in range(out_doc.page_count):
            assert out_doc.load_page(idx).get_text().strip() == ""
        # Metadata author/title must be wiped
        meta = out_doc.metadata or {}
        assert not meta.get("author")
        assert not meta.get("title")
    finally:
        out_doc.close()


def test_pdf_table_label_value_cells_and_hk_address():
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)
    page.insert_text((72, 100), '成員姓名', fontsize=14, fontname='china-t')
    page.insert_text((220, 100), 'CHAN TAI MAN', fontsize=14)
    page.insert_text((72, 140), '聯絡地址', fontsize=14, fontname='china-t')
    page.insert_text((220, 140), 'FLAT A, 5/F, BLK 3, SUNNY CRT,', fontsize=12)
    page.insert_text((220, 158), 'RM 1203, WING HING HSE, 88 NATHAN RD, KLN', fontsize=12)
    pdf_bytes = doc.tobytes()
    doc.close()

    res = analyze_pdf(pdf_bytes)
    dets = res.pages[0].detections
    scale = 150 / 72.0

    def covered(x_pt, y_pt):
        px, py = x_pt * scale, y_pt * scale
        return any(d.enabled and d.bbox[0] <= px <= d.bbox[2] and d.bbox[1] <= py <= d.bbox[3] for d in dets)

    # Name value (not just the label) must be covered
    assert covered(260, 96), [(d.label, d.text, d.bbox) for d in dets]
    # Both address lines (CRT / HSE / RD / RM) must be covered
    assert covered(300, 136), [(d.label, d.text, d.bbox) for d in dets]
    assert covered(300, 154), [(d.label, d.text, d.bbox) for d in dets]


def test_security_audit_image_and_pdf():
    from app.security_audit import audit_image_bytes, audit_pdf_bytes

    img = Image.new("RGB", (60, 60), (255, 255, 255))
    exif = Image.Exif()
    exif[0x010F] = "LeakCam"
    buf_dirty = io.BytesIO()
    img.save(buf_dirty, format="JPEG", exif=exif.tobytes())
    dirty_res = audit_image_bytes(buf_dirty.getvalue(), style="solid")
    assert dirty_res.exif_stripped is False
    assert dirty_res.passed is False

    buf_clean = io.BytesIO()
    img.save(buf_clean, format="PNG")
    clean_res = audit_image_bytes(buf_clean.getvalue(), style="solid")
    assert clean_res.exif_stripped is True
    assert clean_res.passed is True

    blur_res = audit_image_bytes(buf_clean.getvalue(), style="blur")
    assert blur_res.exif_stripped is True
    assert blur_res.style_warning is not None
    assert blur_res.passed is False

    # Dirty PDF with text & metadata
    doc = fitz.open()
    p = doc.new_page(width=200, height=200)
    p.insert_text((20, 40), "Hidden text", fontsize=12)
    doc.set_metadata({"author": "SecretAuthor"})
    pdf_dirty = doc.tobytes()
    doc.close()

    pdf_res = audit_pdf_bytes(pdf_dirty, style="solid")
    assert pdf_res.residual_text_chars > 0
    assert pdf_res.metadata_cleared is False
    assert pdf_res.passed is False


def test_pdf_multiline_house_court_lam_tin_kln():
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)
    page.insert_text((100, 100), "FLAT 1203 12/F", fontsize=12)
    page.insert_text((100, 118), "TAK WAH HOUSE", fontsize=12)
    page.insert_text((100, 136), "TAK TIN COURT", fontsize=12)
    page.insert_text((100, 154), "LAM TIN KLN", fontsize=12)
    pdf_bytes = doc.tobytes()
    doc.close()

    res = analyze_pdf(pdf_bytes)
    dets = [d for d in res.pages[0].detections if d.category == "ADDRESS"]
    texts = " | ".join(d.text for d in dets)
    assert "FLAT 1203" in texts, texts
    assert "HOUSE" in texts, texts
    assert "COURT" in texts, texts
    assert "LAM TIN KLN" in texts, texts

def test_overlapping_multiline_address_and_sandwich_rule():
    from app.image_processor import detect_pii_on_lines
    from app.ocr_engine import OCRLine

    def _line(text: str, bbox: list[int], conf: float = 0.98) -> OCRLine:
        x1, y1, x2, y2 = bbox
        return OCRLine(text=text, bbox=bbox, polygon=[[x1, y1], [x2, y1], [x2, y2], [x1, y2]], confidence=conf)

    # Simulate tightly packed Courier OCR lines overlapping by 7px vertically,
    # including an OCR typo ("C0URT") sandwiched between HOUSE and LAM TIN KLN.
    lines = [
        _line("FLAT 1203 12/F", [100, 100, 260, 124]),
        _line("TAK WAH HOUSE", [100, 117, 250, 141]),
        _line("TAK TIN C0URT", [100, 134, 248, 158], 0.95),
        _line("LAM TIN KLN", [100, 151, 220, 175]),
    ]
    dets = detect_pii_on_lines(lines, img_w=600, img_h=400)
    addr_texts = [d.text for d in dets if d.category == "ADDRESS"]
    joined = " | ".join(addr_texts)
    assert "FLAT 1203" in joined, joined
    assert "HOUSE" in joined, joined
    assert "C0URT" in joined, joined
    assert "LAM TIN KLN" in joined, joined

def test_visual_detector_multiple_barcodes_and_qr():
    import numpy as np
    import zxingcpp

    from app.visual_detector import VisualDetector

    canvas = np.full((700, 900, 3), 255, dtype=np.uint8)

    def _paste(bc_arr, x, y, rotate_90=False):
        img = np.asarray(bc_arr, dtype=np.uint8)
        if img.ndim == 2:
            img = np.stack([img] * 3, axis=-1)
        if rotate_90:
            img = np.rot90(img)
        bh, bw = img.shape[:2]
        canvas[y : y + bh, x : x + bw] = img

    def _make(fmt, text, scale=2):
        res = zxingcpp.create_barcode(text, fmt) if hasattr(zxingcpp, "create_barcode") else zxingcpp.write_barcode(fmt, text)
        if hasattr(res, "to_image"):
            arr = np.asarray(res.to_image(scale=scale), dtype=np.uint8)
        else:
            arr = np.asarray(res, dtype=np.uint8)
        return arr

    # Try modern zxingcpp 3.x API or 2.x fallback gracefully
    def _gen(fmt, text, w, h):
        if hasattr(zxingcpp, "write_barcode"):
            return np.asarray(zxingcpp.write_barcode(fmt, text, width=w, height=h), dtype=np.uint8)
        return _make(fmt, text)

    _paste(_gen(zxingcpp.BarcodeFormat.QRCode, "https://secret.example/u/123", 140, 140), 40, 40)
    _paste(_gen(zxingcpp.BarcodeFormat.Code128, "ACCT-987654", 260, 80), 240, 50)
    _paste(_gen(zxingcpp.BarcodeFormat.Code39, "INV202601", 280, 80), 540, 50)
    _paste(_gen(zxingcpp.BarcodeFormat.PDF417, "ID:A1234567;NAME:CHAN", 320, 110), 40, 240)
    _paste(_gen(zxingcpp.BarcodeFormat.Code128, "ROTATED-99", 220, 70), 520, 240, rotate_90=True)

    det = VisualDetector()
    boxes = det.detect_barcodes_and_qr(canvas)
    texts = [b.text for b in boxes]
    assert len(boxes) >= 5, texts
    joined = " | ".join(texts)
    for expected in ["https://secret.example/u/123", "ACCT-987654", "INV202601", "ID:A1234567", "ROTATED-99"]:
        assert expected in joined, (expected, texts)

def test_visual_detector_dense_small_datamatrix_fallback():
    import cv2
    import numpy as np

    from app.visual_detector import VisualDetector

    canvas = np.full((520, 600, 3), 255, dtype=np.uint8)
    # 1. Synthetic tiny dense 44x44 monochrome 2D code (simulating undecodable BOC DataMatrix)
    rng = np.random.default_rng(42)
    patch = (rng.integers(0, 2, size=(44, 44)) * 255).astype(np.uint8)
    patch[:, 0] = 0
    patch[-1, :] = 0
    canvas[285:329, 360:404] = np.stack([patch] * 3, axis=-1)

    # 2. Colorful blue logo square (should NOT trigger)
    logo = np.full((50, 50, 3), (220, 150, 20), dtype=np.uint8)
    logo[::2, ::2] = (255, 255, 255)
    canvas[40:90, 320:370] = logo

    # 3. Ordinary text line (should NOT trigger)
    cv2.putText(canvas, "Statement 2022/02/28", (120, 180), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 0), 2)

    det = VisualDetector()
    boxes = det.detect_barcodes_and_qr(canvas)
    assert len(boxes) == 1, [(b.text, b.bbox) for b in boxes]
    bx1, by1, bx2, by2 = boxes[0].bbox
    assert bx1 <= 362 and by1 <= 287 and bx2 >= 402 and by2 >= 327, boxes[0].bbox


def test_pdf_rotated_pages_align_bboxes():
    import pymupdf as fitz
    import numpy as np

    from app.pdf_processor import _extract_pdf_text_lines

    for rot in (90, 270):
        doc = fitz.open()
        page = doc.new_page(width=612, height=792)
        page.set_rotation(rot)
        page.insert_text((100, 150), "TEST1234", fontsize=18, rotate=rot)
        dpi = 72
        pix = page.get_pixmap(dpi=dpi, alpha=False)
        arr = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3)
        ys, xs = np.where(arr.mean(axis=2) < 200)
        px_x1, px_y1, px_x2, px_y2 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1

        lines = _extract_pdf_text_lines(page, scale=dpi / 72.0, img_w=pix.width, img_h=pix.height)
        assert len(lines) == 1
        bx1, by1, bx2, by2 = lines[0].bbox
        # Must be horizontal (wider than tall) and overlap the rendered dark pixels
        assert (bx2 - bx1) > (by2 - by1), (rot, lines[0].bbox)
        assert abs(bx1 - px_x1) <= 6 and abs(bx2 - px_x2) <= 6, (rot, lines[0].bbox, (px_x1, px_y1, px_x2, px_y2))
        assert by1 <= px_y1 and by2 >= px_y2, (rot, lines[0].bbox, (px_x1, px_y1, px_x2, px_y2))
        doc.close()

