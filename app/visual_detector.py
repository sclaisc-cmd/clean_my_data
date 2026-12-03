"""Offline visual PII detector for faces, QR codes, and barcodes."""

from __future__ import annotations

import uuid
from pathlib import Path

import cv2
import numpy as np

from app.models import CATEGORY_LOOKUP, DetectionBox, PIICategory

try:
    import zxingcpp  # type: ignore

    _ZXING_AVAILABLE = True
except Exception:
    zxingcpp = None
    _ZXING_AVAILABLE = False


def _iou(box_a: list[int], box_b: list[int]) -> float:
    ax1, ay1, ax2, ay2 = box_a
    bx1, by1, bx2, by2 = box_b
    ix1 = max(ax1, bx1)
    iy1 = max(ay1, by1)
    ix2 = min(ax2, bx2)
    iy2 = min(ay2, by2)
    iw = max(0, ix2 - ix1)
    ih = max(0, iy2 - iy1)
    inter = iw * ih
    if inter <= 0:
        return 0.0
    area_a = max(1, (ax2 - ax1) * (ay2 - ay1))
    area_b = max(1, (bx2 - bx1) * (by2 - by1))
    return inter / float(area_a + area_b - inter)


def _nms_boxes(boxes: list[list[int]], iou_threshold: float = 0.35) -> list[list[int]]:
    if not boxes:
        return []
    ordered = sorted(boxes, key=lambda b: (b[2] - b[0]) * (b[3] - b[1]), reverse=True)
    kept: list[list[int]] = []
    for box in ordered:
        if any(_iou(box, k) >= iou_threshold for k in kept):
            continue
        kept.append(box)
    return kept


def _clamp_box(x1: int, y1: int, x2: int, y2: int, w: int, h: int) -> list[int]:
    return [
        max(0, min(w - 1, x1)),
        max(0, min(h - 1, y1)),
        max(1, min(w, x2)),
        max(1, min(h, y2)),
    ]


class VisualDetector:
    """Detects faces and QR/barcodes using bundled OpenCV models (100% offline)."""

    def __init__(self) -> None:
        self._face_cascades: list[cv2.CascadeClassifier] = []
        haar_dir = Path(getattr(cv2.data, "haarcascades", ""))
        for fname in ("haarcascade_frontalface_alt2.xml", "haarcascade_frontalface_default.xml"):
            fpath = haar_dir / fname
            if fpath.is_file():
                clf = cv2.CascadeClassifier(str(fpath))
                if not clf.empty():
                    self._face_cascades.append(clf)

        self._qr_detector = cv2.QRCodeDetector()
        self._barcode_detector = None
        if hasattr(cv2, "barcode") and hasattr(cv2.barcode, "BarcodeDetector"):
            try:
                self._barcode_detector = cv2.barcode.BarcodeDetector()
            except Exception:
                self._barcode_detector = None

    def detect_faces(self, image_bgr: np.ndarray) -> list[DetectionBox]:
        if image_bgr is None or image_bgr.size == 0 or not self._face_cascades:
            return []
        h, w = image_bgr.shape[:2]
        gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
        gray = cv2.equalizeHist(gray)

        raw_boxes: list[list[int]] = []
        min_side = max(24, int(min(h, w) * 0.04))
        for clf in self._face_cascades:
            detected = clf.detectMultiScale(
                gray,
                scaleFactor=1.12,
                minNeighbors=5,
                minSize=(min_side, min_side),
            )
            if len(detected) > 0:
                for x, y, bw, bh in detected:
                    pad_x = int(bw * 0.1)
                    pad_y = int(bh * 0.12)
                    raw_boxes.append(_clamp_box(x - pad_x, y - pad_y, x + bw + pad_x, y + bh + pad_y, w, h))

        merged = _nms_boxes(raw_boxes, iou_threshold=0.35)
        label = CATEGORY_LOOKUP[PIICategory.FACE.value]["label"]
        return [
            DetectionBox(
                id=f"face_{uuid.uuid4().hex[:8]}",
                category=PIICategory.FACE.value,
                label=label,
                text="偵測到人臉",
                bbox=box,
                confidence=0.85,
                source="face",
                enabled=True,
            )
            for box in merged
        ]

    def detect_barcodes_and_qr(self, image_bgr: np.ndarray) -> list[DetectionBox]:
        if image_bgr is None or image_bgr.size == 0:
            return []
        h, w = image_bgr.shape[:2]
        candidates: list[tuple[list[int], str]] = []

        # 1. OpenCV QRCodeDetector
        try:
            retval, decoded_info, points, _ = self._qr_detector.detectAndDecodeMulti(image_bgr)
            if retval and points is not None:
                for idx, pts in enumerate(points):
                    xs = [float(p[0]) for p in pts]
                    ys = [float(p[1]) for p in pts]
                    box = _clamp_box(
                        int(min(xs)) - 4,
                        int(min(ys)) - 4,
                        int(max(xs)) + 4,
                        int(max(ys)) + 4,
                        w,
                        h,
                    )
                    if box[2] - box[0] >= 12 and box[3] - box[1] >= 12:
                        txt = decoded_info[idx] if decoded_info and idx < len(decoded_info) else ""
                        candidates.append((box, txt or "QR Code"))
        except Exception:
            pass

        # 2. OpenCV BarcodeDetector
        if self._barcode_detector is not None:
            try:
                res = self._barcode_detector.detectAndDecodeWithType(image_bgr)
                if isinstance(res, tuple) and len(res) >= 4:
                    ok, decoded_info, decoded_type, points = res[:4]
                    if ok and points is not None:
                        for idx, pts in enumerate(points):
                            xs = [float(p[0]) for p in pts]
                            ys = [float(p[1]) for p in pts]
                            box = _clamp_box(
                                int(min(xs)) - 4,
                                int(min(ys)) - 4,
                                int(max(xs)) + 4,
                                int(max(ys)) + 4,
                                w,
                                h,
                            )
                            if box[2] - box[0] >= 12 and box[3] - box[1] >= 12:
                                txt = decoded_info[idx] if decoded_info and idx < len(decoded_info) else ""
                                btype = decoded_type[idx] if decoded_type and idx < len(decoded_type) else "條碼"
                                candidates.append((box, txt or str(btype)))
            except Exception:
                pass

        # 3. Optional zxingcpp
        if _ZXING_AVAILABLE and zxingcpp is not None:
            try:
                results = zxingcpp.read_barcodes(image_bgr)
                for res in results:
                    pos = res.position
                    pts = [pos.top_left, pos.top_right, pos.bottom_right, pos.bottom_left]
                    xs = [p.x for p in pts]
                    ys = [p.y for p in pts]
                    box = _clamp_box(
                        int(min(xs)) - 4,
                        int(min(ys)) - 4,
                        int(max(xs)) + 4,
                        int(max(ys)) + 4,
                        w,
                        h,
                    )
                    candidates.append((box, res.text or str(res.format)))
            except Exception:
                pass

        # Deduplicate overlapping codes
        kept: list[tuple[list[int], str]] = []
        for box, txt in candidates:
            if not any(_iou(box, kbox) >= 0.45 for kbox, _ in kept):
                kept.append((box, txt))

        label = CATEGORY_LOOKUP[PIICategory.BARCODE_QR.value]["label"]
        return [
            DetectionBox(
                id=f"qr_{uuid.uuid4().hex[:8]}",
                category=PIICategory.BARCODE_QR.value,
                label=label,
                text=txt[:40] if txt else "QR / 條碼",
                bbox=box,
                confidence=0.95,
                source="visual",
                enabled=True,
            )
            for box, txt in kept
        ]
