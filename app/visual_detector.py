"""Offline visual PII detector for faces (OpenCV YuNet), QR codes, and barcodes."""

from __future__ import annotations

import threading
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

_YUNET_MODEL_PATH = Path(__file__).resolve().parent / "assets" / "face_detection_yunet_2023mar.onnx"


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
    """Detects faces (OpenCV YuNet ONNX) and QR/barcodes (100% offline)."""

    def __init__(self) -> None:
        self._yunet_lock = threading.Lock()
        self._yunet = None
        if hasattr(cv2, "FaceDetectorYN") and _YUNET_MODEL_PATH.is_file():
            try:
                self._yunet = cv2.FaceDetectorYN.create(
                    str(_YUNET_MODEL_PATH),
                    "",
                    (320, 320),
                    0.6,
                    0.3,
                    500,
                )
            except Exception:
                self._yunet = None

        # Optional Haar cascade fallback if YuNet is unavailable
        self._face_cascades: list[cv2.CascadeClassifier] = []
        if self._yunet is None:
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

    @property
    def face_detector_ready(self) -> bool:
        return self._yunet is not None or bool(self._face_cascades)

    def detect_faces(self, image_bgr: np.ndarray) -> list[DetectionBox]:
        if image_bgr is None or image_bgr.size == 0 or not self.face_detector_ready:
            return []
        h, w = image_bgr.shape[:2]
        label = CATEGORY_LOOKUP[PIICategory.FACE.value]["label"]

        if self._yunet is not None:
            # Downscale very large photos (e.g. 4000px phone JPG) for speed & anchor accuracy
            max_side = 1280
            scale = 1.0
            if max(h, w) > max_side:
                scale = max_side / float(max(h, w))
                rw = max(1, int(round(w * scale)))
                rh = max(1, int(round(h * scale)))
                work_img = cv2.resize(image_bgr, (rw, rh), interpolation=cv2.INTER_AREA)
            else:
                rw, rh = w, h
                work_img = image_bgr

            with self._yunet_lock:
                self._yunet.setInputSize((rw, rh))
                _, faces = self._yunet.detect(work_img)

            if faces is None or len(faces) == 0:
                return []

            results: list[DetectionBox] = []
            for row in faces:
                fx, fy, fw, fh = float(row[0]), float(row[1]), float(row[2]), float(row[3])
                score = float(row[-1]) if len(row) >= 15 else 0.85
                if fw < 8 or fh < 8:
                    continue
                x1 = int(round(fx / scale))
                y1 = int(round(fy / scale))
                bw = int(round(fw / scale))
                bh = int(round(fh / scale))
                pad_x = int(round(bw * 0.08))
                pad_top = int(round(bh * 0.12))
                pad_bottom = int(round(bh * 0.08))
                box = _clamp_box(x1 - pad_x, y1 - pad_top, x1 + bw + pad_x, y1 + bh + pad_bottom, w, h)
                results.append(
                    DetectionBox(
                        id=f"face_{uuid.uuid4().hex[:8]}",
                        category=PIICategory.FACE.value,
                        label=label,
                        text="偵測到人臉",
                        bbox=box,
                        confidence=round(min(0.99, max(0.5, score)), 3),
                        source="face_yunet",
                        enabled=True,
                    )
                )
            return results

        # Haar cascade fallback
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

        # 3. zxing-cpp (handles QR, MicroQR, Code128, Code39, Code93, EAN/UPC, ITF, PDF417, DataMatrix, Aztec, multiple codes)
        if _ZXING_AVAILABLE and zxingcpp is not None:
            def _scan_zxing(img: np.ndarray, scale: float = 1.0, denoise: bool = False) -> None:
                kwargs: dict[str, object] = {
                    "try_rotate": True,
                    "try_downscale": True,
                    "try_invert": True,
                }
                if denoise:
                    kwargs["try_denoise"] = True
                try:
                    results = zxingcpp.read_barcodes(img, **kwargs)
                except TypeError:
                    # Older zxing-cpp versions may not support try_denoise
                    kwargs.pop("try_denoise", None)
                    results = zxingcpp.read_barcodes(img, **kwargs)
                for res in results:
                    pos = res.position
                    pts = [pos.top_left, pos.top_right, pos.bottom_right, pos.bottom_left]
                    xs = [p.x / scale for p in pts]
                    ys = [p.y / scale for p in pts]
                    bx1, by1, bx2, by2 = min(xs), min(ys), max(xs), max(ys)
                    pad = max(6, int(round(min(max(1.0, bx2 - bx1), max(1.0, by2 - by1)) * 0.08)))
                    box = _clamp_box(
                        int(bx1) - pad,
                        int(by1) - pad,
                        int(bx2) + pad,
                        int(by2) + pad,
                        w,
                        h,
                    )
                    if box[2] - box[0] >= 10 and box[3] - box[1] >= 10:
                        fmt = str(res.format)
                        label_txt = res.text or fmt
                        candidates.append((box, label_txt))

            try:
                _scan_zxing(image_bgr, scale=1.0, denoise=False)
            except Exception:
                pass

            # Contrast-enhanced grayscale pass (catches faint/low-contrast/scanned bill barcodes)
            try:
                gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
                clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
                enhanced = clahe.apply(gray)
                _scan_zxing(enhanced, scale=1.0, denoise=True)
            except Exception:
                pass

            # 2x upscaled grayscale pass for small barcodes/QRs on typical screenshots/forms
            if max(h, w) <= 1800:
                try:
                    gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
                    up = cv2.resize(gray, None, fx=2.0, fy=2.0, interpolation=cv2.INTER_CUBIC)
                    _scan_zxing(up, scale=2.0, denoise=False)
                except Exception:
                    pass

        # 4. Visual fallback for tiny/dense/low-res 2D codes (e.g. bank statement DataMatrix / dense QR)
        #    that cannot be decoded at screenshot/150-DPI resolution.
        for box in self._detect_dense_2d_code_blobs(image_bgr):
            candidates.append((box, "2D 條碼 / DataMatrix"))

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

    @staticmethod
    def _detect_dense_2d_code_blobs(image_bgr: np.ndarray) -> list[list[int]]:
        """Detect isolated monochrome high-frequency square 2D code blobs (e.g. tiny DataMatrix / QR)."""
        if image_bgr is None or image_bgr.size == 0:
            return []
        h, w = image_bgr.shape[:2]
        gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
        hsv = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2HSV)

        # Adaptive-friendly binarization via Otsu on grayscale
        _, bw = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
        ksize = max(3, min(9, int(round(max(h, w) / 140.0))))
        if ksize % 2 == 0:
            ksize += 1
        kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (ksize, ksize))
        closed = cv2.morphologyEx(bw, cv2.MORPH_CLOSE, kernel)

        contours, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        min_side = max(18, int(min(h, w) * 0.02))
        max_side = max(min_side + 1, int(min(h, w) * 0.35))

        found: list[list[int]] = []
        for cnt in contours:
            x, y, bw_w, bw_h = cv2.boundingRect(cnt)
            if bw_w < min_side or bw_h < min_side or bw_w > max_side or bw_h > max_side:
                continue
            ar = bw_w / float(bw_h)
            if not (0.78 <= ar <= 1.28):
                continue

            rect_fill = cv2.contourArea(cnt) / float(bw_w * bw_h)
            if rect_fill < 0.78:
                continue

            # Re-threshold candidate ROI locally so light-gray boxes elsewhere on the
            # page cannot shift global Otsu and collapse dense QR modules into solid black.
            roi_gray = gray[y : y + bw_h, x : x + bw_w]
            _, roi_loc_bw = cv2.threshold(roi_gray, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
            roi_bw = (roi_loc_bw > 0).astype(np.int8)
            ink = float(roi_bw.mean())
            if not (0.20 <= ink <= 0.82):
                continue

            # All 4 quadrants must be densely populated
            mh, mw = bw_h // 2, bw_w // 2
            if mh < 6 or mw < 6:
                continue
            q_min = min(
                float(roi_bw[:mh, :mw].mean()),
                float(roi_bw[:mh, mw:].mean()),
                float(roi_bw[mh:, :mw].mean()),
                float(roi_bw[mh:, mw:].mean()),
            )
            if q_min < 0.22:
                continue

            # Reject colorful logos / red or blue stamps
            roi_sat = hsv[y : y + bw_h, x : x + bw_w, 1]
            if float(roi_sat.mean()) > 35.0:
                continue

            # High-frequency checkerboard transitions in BOTH X and Y
            hx = float(np.abs(np.diff(roi_bw, axis=1)).mean())
            vy = float(np.abs(np.diff(roi_bw, axis=0)).mean())
            # When zoomed/high-DPI, module width is larger so transition density is slightly lower
            if hx < 0.20 or vy < 0.20:
                continue

            # Quiet zone check: narrow outer ring should be relatively light (avoid dark photos)
            ring = max(3, int(round(min(bw_w, bw_h) * 0.1)))
            rx1, ry1 = max(0, x - ring), max(0, y - ring)
            rx2, ry2 = min(w, x + bw_w + ring), min(h, y + bw_h + ring)
            outer = gray[ry1:ry2, rx1:rx2]
            if outer.size > bw_w * bw_h:
                mask = np.ones(outer.shape, dtype=bool)
                mask[y - ry1 : y - ry1 + bw_h, x - rx1 : x - rx1 + bw_w] = False
                if float(outer[mask].mean()) < 185.0:
                    continue

            pad = max(6, int(round(min(bw_w, bw_h) * 0.08)))
            found.append(_clamp_box(x - pad, y - pad, x + bw_w + pad, y + bw_h + pad, w, h))

        return found
