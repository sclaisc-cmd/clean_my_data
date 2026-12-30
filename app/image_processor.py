"""Image PII detection, same-line OCR merging, label-adjacent detection, and EXIF-free redaction."""

from __future__ import annotations

import io
import re
import threading
import unicodedata
import uuid
from collections import OrderedDict
from dataclasses import dataclass

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageOps

from app.models import (
    CATEGORY_LOOKUP,
    DetectionBox,
    ImageAnalyzeResponse,
    PIICategory,
)
from app.ocr_engine import OCREngine, OCRLine
from app.pii_detector import PIIDetector, looks_like_address_continuation
from app.visual_detector import VisualDetector, _iou


@dataclass
class PDFSessionData:
    pages: list[Image.Image]
    page_sizes: list[tuple[int, int]]


class SessionStore:
    """Thread-safe in-memory LRU session store. Unredacted files are never written to disk."""

    def __init__(self, max_images: int = 20, max_pdfs: int = 5) -> None:
        self._lock = threading.Lock()
        self._images: OrderedDict[str, Image.Image] = OrderedDict()
        self._pdfs: OrderedDict[str, PDFSessionData] = OrderedDict()
        self._max_images = max_images
        self._max_pdfs = max_pdfs

    def put_image(self, image: Image.Image) -> str:
        sid = uuid.uuid4().hex
        with self._lock:
            self._images[sid] = image
            self._images.move_to_end(sid)
            while len(self._images) > self._max_images:
                self._images.popitem(last=False)
        return sid

    def get_image(self, session_id: str) -> Image.Image | None:
        with self._lock:
            img = self._images.get(session_id)
            if img is not None:
                self._images.move_to_end(session_id)
            return img

    def put_pdf(self, data: PDFSessionData) -> str:
        sid = uuid.uuid4().hex
        with self._lock:
            self._pdfs[sid] = data
            self._pdfs.move_to_end(sid)
            while len(self._pdfs) > self._max_pdfs:
                self._pdfs.popitem(last=False)
        return sid

    def get_pdf(self, session_id: str) -> PDFSessionData | None:
        with self._lock:
            data = self._pdfs.get(session_id)
            if data is not None:
                self._pdfs.move_to_end(session_id)
            return data

    def delete(self, session_id: str) -> bool:
        with self._lock:
            removed = False
            if session_id in self._images:
                del self._images[session_id]
                removed = True
            if session_id in self._pdfs:
                del self._pdfs[session_id]
                removed = True
            return removed

    def clear_all(self) -> None:
        with self._lock:
            self._images.clear()
            self._pdfs.clear()


class BatchStore:
    """Thread-safe in-memory LRU store for redacted batch file outputs."""

    def __init__(self, max_batches: int = 5) -> None:
        self._lock = threading.Lock()
        self._batches: OrderedDict[str, dict[str, tuple[str, bytes, str]]] = OrderedDict()
        self._max_batches = max_batches

    def put_batch(self, files: dict[str, tuple[str, bytes, str]]) -> str:
        """Store mapping of file_id -> (redacted_filename, content_bytes, media_type)."""
        bid = uuid.uuid4().hex
        with self._lock:
            self._batches[bid] = files
            self._batches.move_to_end(bid)
            while len(self._batches) > self._max_batches:
                self._batches.popitem(last=False)
        return bid

    def get_batch(self, batch_id: str) -> dict[str, tuple[str, bytes, str]] | None:
        with self._lock:
            data = self._batches.get(batch_id)
            if data is not None:
                self._batches.move_to_end(batch_id)
            return data

    def get_file(self, batch_id: str, file_id: str) -> tuple[str, bytes, str] | None:
        batch = self.get_batch(batch_id)
        if batch is None:
            return None
        return batch.get(file_id)

    def clear_all(self) -> None:
        with self._lock:
            self._batches.clear()


SESSION_STORE = SessionStore()
BATCH_STORE = BatchStore()

_DETECTOR = PIIDetector()
_VISUAL = VisualDetector()

# Standalone field label lookup for spatial label-adjacent detection
_FIELD_LABEL_RULES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"^(?:姓名|名字|收件人|寄件人|申請人|立書人|病人姓名?|患者姓名?|聯絡人|連絡人|戶名|持卡人|簽收人|負責人|Full\s*Name|Patient\s*Name|Recipient|Name)\s*[:：]?$", re.IGNORECASE), PIICategory.NAME.value),
    (re.compile(r"^(?:身分證字號|身份證字號|身分證號|身份證號|身分證|身份證|證號|護照號碼?|居留證號?|健保卡號?|ID\s*No\.?|Passport\s*No\.?)\s*[:：]?$", re.IGNORECASE), PIICategory.ID_NUMBER.value),
    (re.compile(r"^(?:電話|手機|行動電話|市話|傳真|聯絡電話|連絡電話|Tel|Telephone|Phone|Mobile|Cell)\s*[:：]?$", re.IGNORECASE), PIICategory.PHONE.value),
    (re.compile(r"^(?:地址|住址|戶籍地址|通訊地址|收件地址|寄送地址|聯絡地址|Address)\s*[:：]?$", re.IGNORECASE), PIICategory.ADDRESS.value),
    (re.compile(r"^(?:電子郵件|電子信箱|信箱|E-?mail)\s*[:：]?$", re.IGNORECASE), PIICategory.EMAIL.value),
    (re.compile(r"^(?:出生日期|出生年月日|生日|DOB|Date\s*of\s*Birth|Birthday)\s*[:：]?$", re.IGNORECASE), PIICategory.BIRTHDATE.value),
    (re.compile(r"^(?:統一編號|統編|銀行帳號|匯款帳號|轉帳帳號|帳戶號碼?|帳號|戶號|卡號|Account)\s*[:：]?$", re.IGNORECASE), PIICategory.FINANCIAL.value),
]


def _is_known_label(text: str) -> str | None:
    cleaned = text.strip()
    if not cleaned or len(cleaned) > 24:
        return None
    # Allow short qualifier prefixes such as 成員姓名 / 公司地址 / 緊急聯絡電話 / Member Name
    for skip in range(0, min(7, len(cleaned))):
        prefix = cleaned[:skip]
        if prefix and not re.fullmatch(r"[\u4e00-\u9fffA-Za-z ]+", prefix):
            break
        rest = cleaned[skip:]
        for pat, cat in _FIELD_LABEL_RULES:
            if pat.match(rest):
                return cat
    return None


def _char_weight(ch: str) -> float:
    if ch.isspace():
        return 0.45
    ea = unicodedata.east_asian_width(ch)
    if ea in ("F", "W"):
        return 1.0
    return 0.55


def compute_sub_bbox(
    ocr_line: OCRLine,
    start: int,
    end: int,
    img_w: int,
    img_h: int,
    pad_x: int = 3,
    pad_y: int = 2,
) -> list[int]:
    """Interpolate weighted character sub-bounding box inside an OCRLine."""
    x1, y1, x2, y2 = ocr_line.bbox
    text = ocr_line.text
    if not text or (start <= 0 and end >= len(text)):
        return [
            max(0, x1 - pad_x),
            max(0, y1 - pad_y),
            min(img_w, x2 + pad_x),
            min(img_h, y2 + pad_y),
        ]

    start = max(0, min(start, len(text)))
    end = max(start, min(end, len(text)))
    weights = [_char_weight(ch) for ch in text]
    total_w = sum(weights) or 1.0
    left_w = sum(weights[:start])
    right_w = sum(weights[:end])

    box_w = max(1, x2 - x1)
    sx1 = int(round(x1 + box_w * (left_w / total_w))) - pad_x
    sx2 = int(round(x1 + box_w * (right_w / total_w))) + pad_x
    return [
        max(0, min(img_w - 1, sx1)),
        max(0, min(img_h - 1, y1 - pad_y)),
        max(1, min(img_w, sx2)),
        max(1, min(img_h, y2 + pad_y)),
    ]


def _group_same_row_lines(ocr_lines: list[OCRLine]) -> list[list[OCRLine]]:
    """Group OCR boxes lying on roughly the same horizontal row, sorted left-to-right."""
    if not ocr_lines:
        return []
    sorted_lines = sorted(ocr_lines, key=lambda l: (l.bbox[1], l.bbox[0]))
    rows: list[list[OCRLine]] = []

    for line in sorted_lines:
        ly1, ly2 = line.bbox[1], line.bbox[3]
        lh = max(1, ly2 - ly1)
        placed = False
        for row in rows:
            # Compare against the row's average vertical span
            ry1 = min(item.bbox[1] for item in row)
            ry2 = max(item.bbox[3] for item in row)
            rh = max(1, ry2 - ry1)
            v_overlap = max(0, min(ly2, ry2) - max(ly1, ry1))
            if v_overlap / float(min(lh, rh)) > 0.48:
                row.append(line)
                placed = True
                break
        if not placed:
            rows.append([line])

    for row in rows:
        row.sort(key=lambda l: l.bbox[0])
    return rows


def detect_pii_on_lines(
    ocr_lines: list[OCRLine],
    img_w: int,
    img_h: int,
    categories: set[str] | None = None,
    custom_keywords: list[str] | None = None,
    detector: PIIDetector | None = None,
    custom_rules: list[dict | object] | None = None,
    case_sensitive: bool = False,
    manual_only: bool = False,
) -> list[DetectionBox]:
    """Run PII detection across individual lines, merged same-row lines, and spatial label-value pairs."""
    if not ocr_lines:
        return []

    det = detector or _DETECTOR
    if manual_only:
        enabled = {PIICategory.CUSTOM.value}
    else:
        enabled = categories if categories is not None else {
            c_id for c_id, meta in CATEGORY_LOOKUP.items() if "image" in meta["applies_to"]
        }

    detections: list[DetectionBox] = []

    # 1. Per-line detection
    for line in ocr_lines:
        spans = det.detect_text(
            line.text,
            categories=enabled,
            custom_keywords=custom_keywords,
            custom_rules=custom_rules,
            case_sensitive=case_sensitive,
            manual_only=manual_only,
        )
        for sp in spans:
            bbox = compute_sub_bbox(line, sp.start, sp.end, img_w, img_h)
            meta = CATEGORY_LOOKUP.get(sp.category, {})
            detections.append(
                DetectionBox(
                    id=f"pii_{uuid.uuid4().hex[:8]}",
                    category=sp.category,
                    label=meta.get("label", sp.category),
                    text=sp.text,
                    bbox=bbox,
                    confidence=sp.confidence,
                    source=sp.source,
                    enabled=True,
                )
            )

    # 2. Same-row merged line detection (handles split boxes like "姓名：" + "王小明" or split address parts)
    rows = _group_same_row_lines(ocr_lines)
    for row in rows:
        if len(row) < 2:
            continue
        # Merge boxes that aren't separated by a huge gap
        segments: list[list[OCRLine]] = [[row[0]]]
        for prev_box, cur_box in zip(row, row[1:]):
            row_h = max(1, prev_box.bbox[3] - prev_box.bbox[1])
            gap = cur_box.bbox[0] - prev_box.bbox[2]
            if gap <= max(80, row_h * 4):
                segments[-1].append(cur_box)
            else:
                segments.append([cur_box])

        for seg in segments:
            if len(seg) < 2:
                continue
            combined_parts: list[str] = []
            # Map each char range in combined string back to (OCRLine, local_start, local_end)
            ranges: list[tuple[int, int, OCRLine]] = []
            cursor = 0
            for idx, box in enumerate(seg):
                if idx > 0:
                    prev_box = seg[idx - 1]
                    gap = box.bbox[0] - prev_box.bbox[2]
                    # Insert space if boxes have noticeable gap and ASCII boundary
                    sep = " " if gap > max(6, int((box.bbox[3] - box.bbox[1]) * 0.25)) else ""
                    if sep:
                        combined_parts.append(sep)
                        cursor += len(sep)
                start_c = cursor
                combined_parts.append(box.text)
                cursor += len(box.text)
                ranges.append((start_c, cursor, box))

            combined_text = "".join(combined_parts)
            spans = det.detect_text(
                combined_text,
                categories=enabled,
                custom_keywords=custom_keywords,
                custom_rules=custom_rules,
                case_sensitive=case_sensitive,
                manual_only=manual_only,
            )
            for sp in spans:
                # Find intersecting OCR boxes
                overlapping_boxes: list[list[int]] = []
                for r_start, r_end, ocr_box in ranges:
                    ov_start = max(sp.start, r_start)
                    ov_end = min(sp.end, r_end)
                    if ov_start < ov_end:
                        local_s = ov_start - r_start
                        local_e = ov_end - r_start
                        overlapping_boxes.append(
                            compute_sub_bbox(ocr_box, local_s, local_e, img_w, img_h)
                        )
                if not overlapping_boxes:
                    continue
                merged_bbox = [
                    min(b[0] for b in overlapping_boxes),
                    min(b[1] for b in overlapping_boxes),
                    max(b[2] for b in overlapping_boxes),
                    max(b[3] for b in overlapping_boxes),
                ]
                meta = CATEGORY_LOOKUP.get(sp.category, {})
                detections.append(
                    DetectionBox(
                        id=f"pii_{uuid.uuid4().hex[:8]}",
                        category=sp.category,
                        label=meta.get("label", sp.category),
                        text=sp.text,
                        bbox=merged_bbox,
                        confidence=sp.confidence,
                        source=f"merged_{sp.source}",
                        enabled=True,
                    )
                )

    # 3. Spatial label-adjacent detection (standalone label box -> nearest value box right or below)
    for label_line in ocr_lines:
        cat = _is_known_label(label_line.text)
        if not cat or cat not in enabled:
            continue
        lx1, ly1, lx2, ly2 = label_line.bbox
        lh = max(10, ly2 - ly1)
        l_cy = (ly1 + ly2) / 2.0

        best_right: tuple[float, OCRLine] | None = None
        best_below: tuple[float, OCRLine] | None = None

        for cand in ocr_lines:
            if cand is label_line:
                continue
            if _is_known_label(cand.text) is not None:
                continue
            cx1, cy1, cx2, cy2 = cand.bbox
            c_cy = (cy1 + cy2) / 2.0
            ch = max(10, cy2 - cy1)

            # Check right neighbor on same row (skip if another known label sits in between)
            v_overlap = max(0, min(ly2, cy2) - max(ly1, cy1))
            gap_x = cx1 - lx2
            if v_overlap / float(min(lh, ch)) > 0.45 and -4 <= gap_x <= max(420, lh * 10.0):
                blocked = False
                for other in ocr_lines:
                    if other is label_line or other is cand:
                        continue
                    ox1, oy1, ox2, oy2 = other.bbox
                    if (
                        ox1 >= lx2 - 4
                        and ox2 <= cx1 + 4
                        and max(0, min(ly2, oy2) - max(ly1, oy1)) / float(lh) > 0.45
                        and _is_known_label(other.text) is not None
                    ):
                        blocked = True
                        break
                if not blocked and (best_right is None or gap_x < best_right[0]):
                    best_right = (gap_x, cand)

            # Check directly below neighbor (table cell / stacked form layout)
            h_overlap = max(0, min(lx2 + 60, cx2) - max(lx1 - 20, cx1))
            gap_y = cy1 - ly2
            if h_overlap > 0 and 0 <= gap_y <= lh * 2.6 and abs(c_cy - l_cy) <= lh * 3.8:
                if best_below is None or gap_y < best_below[0]:
                    best_below = (gap_y, cand)

        chosen = best_right[1] if best_right is not None else (best_below[1] if best_below is not None else None)
        if chosen is not None and len(chosen.text.strip()) >= 2:
            val_text = chosen.text.strip()
            # Avoid false tagging pure punctuation or placeholders
            if re.fullmatch(r"[\W_]+", val_text):
                continue
            meta = CATEGORY_LOOKUP.get(cat, {})
            detections.append(
                DetectionBox(
                    id=f"adj_{uuid.uuid4().hex[:8]}",
                    category=cat,
                    label=meta.get("label", cat),
                    text=val_text,
                    bbox=compute_sub_bbox(chosen, 0, len(chosen.text), img_w, img_h),
                    confidence=0.84,
                    source="label_adjacent",
                    enabled=True,
                )
            )

    # 4. Multi-line address block continuation (e.g. FLAT 12A / XXX HOUSE / YYY COURT / LAM TIN KLN)
    if PIICategory.ADDRESS.value in enabled and ocr_lines:
        addr_meta = CATEGORY_LOOKUP.get(PIICategory.ADDRESS.value, {})

        def _line_has_addr(ocr_line: OCRLine) -> bool:
            lx1, ly1, lx2, ly2 = ocr_line.bbox
            lw = max(1, lx2 - lx1)
            lh = max(1, ly2 - ly1)
            l_area = lw * lh
            for d in detections:
                if d.category != PIICategory.ADDRESS.value:
                    continue
                dx1, dy1, dx2, dy2 = d.bbox
                ix1, iy1 = max(lx1, dx1), max(ly1, dy1)
                ix2, iy2 = min(lx2, dx2), min(ly2, dy2)
                if ix2 > ix1 and iy2 > iy1:
                    if (iy2 - iy1) >= 0.55 * lh and (ix2 - ix1) * (iy2 - iy1) >= 0.55 * l_area:
                        return True
            return False

        def _same_col(a: OCRLine, b: OCRLine) -> bool:
            ax1, _, ax2, _ = a.bbox
            bx1, _, bx2, _ = b.bbox
            ov = min(ax2, bx2) - max(ax1, bx1)
            min_w = max(1, min(ax2 - ax1, bx2 - bx1))
            if ov / float(min_w) >= 0.25:
                return True
            ah = max(10, a.bbox[3] - a.bbox[1])
            return abs(ax1 - bx1) <= max(40, ah * 2.5)

        sorted_lines = sorted(ocr_lines, key=lambda ln: (ln.bbox[1], ln.bbox[0]))
        tagged_ids: set[int] = {id(ln) for ln in sorted_lines if _line_has_addr(ln)}
        changed = True
        rounds = 0
        while changed and rounds < 6:
            changed = False
            rounds += 1
            for cur in sorted_lines:
                if id(cur) not in tagged_ids:
                    continue
                cx1, cy1, cx2, cy2 = cur.bbox
                ch = max(10, cy2 - cy1)
                c_cy = (cy1 + cy2) / 2.0
                for cand in sorted_lines:
                    if id(cand) in tagged_ids or _is_known_label(cand.text) is not None:
                        continue
                    if not _same_col(cur, cand):
                        continue
                    nx1, ny1, nx2, ny2 = cand.bbox
                    nh = max(10, ny2 - ny1)
                    n_cy = (ny1 + ny2) / 2.0
                    ref_h = max(ch, nh)
                    max_gap = max(18.0, ref_h * 2.4)
                    # Allow tightly overlapping OCR/PDF line boxes (e.g. Courier ascender/descender padding)
                    min_gap = -ref_h * 0.65
                    gap_below = ny1 - cy2
                    gap_above = cy1 - ny2
                    is_adj = (
                        (min_gap <= gap_below <= max_gap or min_gap <= gap_above <= max_gap)
                        and abs(n_cy - c_cy) <= max(28.0, ref_h * 3.0)
                    )
                    if not is_adj:
                        continue
                    if not looks_like_address_continuation(cand.text):
                        continue
                    tagged_ids.add(id(cand))
                    detections.append(
                        DetectionBox(
                            id=f"maddr_{uuid.uuid4().hex[:8]}",
                            category=PIICategory.ADDRESS.value,
                            label=addr_meta.get("label", PIICategory.ADDRESS.value),
                            text=cand.text.strip(),
                            bbox=compute_sub_bbox(cand, 0, len(cand.text), img_w, img_h),
                            confidence=0.84,
                            source="multiline_address",
                            enabled=True,
                        )
                    )
                    changed = True

        # Sandwich rule: if a short non-label line sits tightly between two ADDRESS lines
        # in the same column (e.g. OCR misread "COURT" or unknown estate name), mark it too.
        for cand in sorted_lines:
            if id(cand) in tagged_ids or _is_known_label(cand.text) is not None:
                continue
            cand_text = (cand.text or "").strip()
            if len(cand_text) < 2 or len(cand_text) > 90:
                continue
            _, ny1, _, ny2 = cand.bbox
            nh = max(10, ny2 - ny1)
            n_cy = (ny1 + ny2) / 2.0
            has_above = False
            has_below = False
            for other in sorted_lines:
                if id(other) not in tagged_ids or other is cand:
                    continue
                if not _same_col(other, cand):
                    continue
                _, oy1, _, oy2 = other.bbox
                oh = max(10, oy2 - oy1)
                o_cy = (oy1 + oy2) / 2.0
                ref_h = max(oh, nh)
                dist = abs(n_cy - o_cy)
                if dist <= max(32.0, ref_h * 2.6):
                    if o_cy < n_cy:
                        has_above = True
                    elif o_cy > n_cy:
                        has_below = True
                if has_above and has_below:
                    break
            if has_above and has_below:
                tagged_ids.add(id(cand))
                detections.append(
                    DetectionBox(
                        id=f"maddr_gap_{uuid.uuid4().hex[:8]}",
                        category=PIICategory.ADDRESS.value,
                        label=addr_meta.get("label", PIICategory.ADDRESS.value),
                        text=cand_text,
                        bbox=compute_sub_bbox(cand, 0, len(cand.text), img_w, img_h),
                        confidence=0.82,
                        source="multiline_address_gap",
                        enabled=True,
                    )
                )

    return deduplicate_boxes(detections)


def deduplicate_boxes(boxes: list[DetectionBox], iou_threshold: float = 0.68) -> list[DetectionBox]:
    """Deduplicate overlapping boxes of the same category (or heavily overlapping OCR hits)."""
    if not boxes:
        return []
    ordered = sorted(boxes, key=lambda b: (b.confidence, (b.bbox[2] - b.bbox[0]) * (b.bbox[3] - b.bbox[1])), reverse=True)
    kept: list[DetectionBox] = []
    for box in ordered:
        dup = False
        for k in kept:
            overlap = _iou(box.bbox, k.bbox)
            if box.category == k.category and overlap >= iou_threshold:
                dup = True
                break
            if overlap >= 0.88 and box.source != "visual" and k.source != "visual":
                dup = True
                break
        if not dup:
            kept.append(box)
    kept.sort(key=lambda b: (b.bbox[1], b.bbox[0]))
    return kept


def load_clean_rgb_image(image_bytes: bytes) -> Image.Image:
    """Decode image bytes, apply EXIF orientation, and strip metadata into a clean RGB Image."""
    with Image.open(io.BytesIO(image_bytes)) as src:
        transposed = ImageOps.exif_transpose(src)
        if transposed.mode in ("RGBA", "LA") or (transposed.mode == "P" and "transparency" in transposed.info):
            rgba = transposed.convert("RGBA")
            bg = Image.new("RGB", rgba.size, (255, 255, 255))
            bg.paste(rgba, mask=rgba.split()[3])
            return bg
        rgb = transposed.convert("RGB")
        clean = Image.new("RGB", rgb.size)
        clean.paste(rgb)
        return clean


def analyze_image(
    image_bytes: bytes,
    categories: set[str] | None = None,
    custom_keywords: list[str] | None = None,
    custom_rules: list[dict | object] | None = None,
    case_sensitive: bool = False,
    manual_only: bool = False,
) -> ImageAnalyzeResponse:
    """Analyze an image in memory (OCR + text PII + face + QR/barcode) and store session in RAM."""
    pil_img = load_clean_rgb_image(image_bytes)
    img_w, img_h = pil_img.size
    session_id = SESSION_STORE.put_image(pil_img)

    if manual_only:
        enabled = {PIICategory.CUSTOM.value}
    else:
        enabled = categories if categories is not None else {
            c_id for c_id, meta in CATEGORY_LOOKUP.items() if "image" in meta["applies_to"]
        }

    img_rgb = np.array(pil_img)
    img_bgr = cv2.cvtColor(img_rgb, cv2.COLOR_RGB2BGR)

    ocr_lines = OCREngine.get_instance().run(img_bgr)
    detections = detect_pii_on_lines(
        ocr_lines=ocr_lines,
        img_w=img_w,
        img_h=img_h,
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
    return ImageAnalyzeResponse(
        session_id=session_id,
        width=img_w,
        height=img_h,
        detections=detections,
        ocr_line_count=len(ocr_lines),
    )


def _parse_hex_color(color: str) -> tuple[int, int, int]:
    c = color.strip().lstrip("#")
    if len(c) == 3:
        c = "".join(ch * 2 for ch in c)
    if len(c) != 6:
        return (17, 24, 39)
    try:
        return (int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16))
    except ValueError:
        return (17, 24, 39)


def apply_redactions_to_pil(
    pil_image: Image.Image,
    boxes: list[DetectionBox],
    style: str = "solid",
    color: str = "#111827",
    blur_strength: int = 25,
    mosaic_size: int = 12,
) -> Image.Image:
    """Return a brand-new metadata-free RGB PIL Image with enabled boxes redacted."""
    out_img = Image.new("RGB", pil_image.size)
    out_img.paste(pil_image)

    img_w, img_h = out_img.size
    enabled_boxes = [b for b in boxes if b.enabled]
    if not enabled_boxes:
        return out_img

    if style == "solid":
        draw = ImageDraw.Draw(out_img)
        rgb_color = _parse_hex_color(color)
        for box in enabled_boxes:
            x1, y1, x2, y2 = box.bbox
            x1, y1 = max(0, min(img_w - 1, x1)), max(0, min(img_h - 1, y1))
            x2, y2 = max(x1 + 1, min(img_w, x2)), max(y1 + 1, min(img_h, y2))
            draw.rectangle([x1, y1, x2, y2], fill=rgb_color)
        return out_img

    np_rgb = np.array(out_img)
    for box in enabled_boxes:
        x1, y1, x2, y2 = box.bbox
        x1, y1 = max(0, min(img_w - 1, x1)), max(0, min(img_h - 1, y1))
        x2, y2 = max(x1 + 1, min(img_w, x2)), max(y1 + 1, min(img_h, y2))
        roi = np_rgb[y1:y2, x1:x2]
        if roi.size == 0:
            continue
        rh, rw = roi.shape[:2]

        if style == "mosaic":
            block = max(4, int(mosaic_size))
            small_w = max(1, rw // block)
            small_h = max(1, rh // block)
            pil_roi = Image.fromarray(roi)
            small = pil_roi.resize((small_w, small_h), Image.Resampling.BILINEAR)
            pixelated = small.resize((rw, rh), Image.Resampling.NEAREST)
            np_rgb[y1:y2, x1:x2] = np.array(pixelated)
        else:  # blur
            k = max(3, int(blur_strength))
            if k % 2 == 0:
                k += 1
            kx = min(k, rw if rw % 2 == 1 else max(3, rw - 1))
            ky = min(k, rh if rh % 2 == 1 else max(3, rh - 1))
            if kx % 2 == 0:
                kx = max(3, kx - 1)
            if ky % 2 == 0:
                ky = max(3, ky - 1)
            blurred = cv2.GaussianBlur(roi, (kx, ky), 0)
            blurred = cv2.GaussianBlur(blurred, (kx, ky), 0)
            np_rgb[y1:y2, x1:x2] = blurred

    return Image.fromarray(np_rgb, mode="RGB")


def redact_image(
    pil_image: Image.Image,
    boxes: list[DetectionBox],
    style: str = "solid",
    color: str = "#111827",
    blur_strength: int = 25,
    mosaic_size: int = 12,
    output_format: str = "png",
) -> bytes:
    """Apply redactions and encode to EXIF-free PNG or JPEG bytes."""
    clean_out = apply_redactions_to_pil(
        pil_image=pil_image,
        boxes=boxes,
        style=style,
        color=color,
        blur_strength=blur_strength,
        mosaic_size=mosaic_size,
    )
    buf = io.BytesIO()
    fmt = "JPEG" if output_format.lower() in ("jpg", "jpeg") else "PNG"
    if fmt == "JPEG":
        clean_out.save(buf, format="JPEG", quality=92)
    else:
        clean_out.save(buf, format="PNG")
    return buf.getvalue()
