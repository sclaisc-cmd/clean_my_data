"""Thread-safe lazy singleton wrapper for RapidOCR (100% local offline CPU inference)."""

from __future__ import annotations

import threading
from dataclasses import dataclass

import numpy as np


@dataclass
class OCRLine:
    polygon: list[list[float]]
    bbox: list[int]  # [x1, y1, x2, y2]
    text: str
    confidence: float


def _polygon_to_bbox(poly: list[list[float]] | np.ndarray) -> tuple[list[list[float]], list[int]]:
    pts = [[float(p[0]), float(p[1])] for p in poly]
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    bbox = [int(round(min(xs))), int(round(min(ys))), int(round(max(xs))), int(round(max(ys)))]
    return pts, bbox


class OCREngine:
    """Lazy-initialized RapidOCR wrapper supporting rapidocr and rapidocr-onnxruntime."""

    _instance: "OCREngine | None" = None
    _lock = threading.Lock()

    def __init__(self) -> None:
        self._engine = None
        self._init_lock = threading.Lock()
        self._available: bool | None = None
        self._error: str | None = None

    @classmethod
    def get_instance(cls) -> "OCREngine":
        if cls._instance is None:
            with cls._lock:
                if cls._instance is None:
                    cls._instance = cls()
        return cls._instance

    def _ensure_loaded(self) -> None:
        if self._engine is not None or self._available is False:
            return
        with self._init_lock:
            if self._engine is not None or self._available is False:
                return
            try:
                try:
                    from rapidocr import RapidOCR  # type: ignore

                    self._engine = RapidOCR()
                except ImportError:
                    from rapidocr_onnxruntime import RapidOCR  # type: ignore

                    self._engine = RapidOCR()
                self._available = True
            except Exception as exc:  # pragma: no cover - defensive fallback
                self._available = False
                self._error = str(exc)

    def is_available(self) -> bool:
        self._ensure_loaded()
        return bool(self._available)

    @property
    def last_error(self) -> str | None:
        return self._error

    def run(self, image_bgr: np.ndarray) -> list[OCRLine]:
        self._ensure_loaded()
        if not self._available or self._engine is None:
            return []

        result = self._engine(image_bgr)
        lines: list[OCRLine] = []

        # Case 1: newer `rapidocr` (>=2.0) returns RapidOCROutput with .boxes, .txts, .scores
        if hasattr(result, "boxes") and hasattr(result, "txts"):
            boxes = result.boxes if result.boxes is not None else []
            txts = result.txts if result.txts is not None else []
            scores = result.scores if getattr(result, "scores", None) is not None else [1.0] * len(txts)
            for poly, txt, score in zip(boxes, txts, scores):
                text_str = str(txt).strip()
                if not text_str:
                    continue
                pts, bbox = _polygon_to_bbox(poly)
                lines.append(
                    OCRLine(
                        polygon=pts,
                        bbox=bbox,
                        text=text_str,
                        confidence=float(score) if score is not None else 0.9,
                    )
                )
            return lines

        # Case 2: `rapidocr-onnxruntime` returns (items, elapse) where each item is [poly, text, score]
        items = result[0] if isinstance(result, tuple) else result
        if not items:
            return lines

        for item in items:
            if not item or len(item) < 2:
                continue
            poly = item[0]
            txt = str(item[1]).strip()
            if not txt:
                continue
            score = float(item[2]) if len(item) > 2 and item[2] is not None else 0.9
            pts, bbox = _polygon_to_bbox(poly)
            lines.append(
                OCRLine(
                    polygon=pts,
                    bbox=bbox,
                    text=txt,
                    confidence=score,
                )
            )
        return lines
