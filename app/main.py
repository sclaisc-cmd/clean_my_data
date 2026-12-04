"""FastAPI application for Clean My Data (100% local offline PII redaction)."""

from __future__ import annotations

import io
import json
import os
import threading
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles

from app.image_processor import SESSION_STORE, _VISUAL, analyze_image, redact_image
from app.models import (
    CATEGORY_META,
    ImageAnalyzeResponse,
    ImageRedactRequest,
    PDFAnalyzeResponse,
    PDFRedactRequest,
    TextRedactRequest,
    TextRedactResponse,
    TextRestoreRequest,
)
from app.ocr_engine import OCREngine
from app.pdf_processor import analyze_pdf, redact_pdf
from app.pii_detector import PIIDetector, _JIEBA_AVAILABLE

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"

_MAX_IMAGE_BYTES = 25 * 1024 * 1024  # 25 MB
_MAX_PDF_BYTES = 50 * 1024 * 1024  # 50 MB

app = FastAPI(title="Clean My Data", version="1.0.0")
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

_DETECTOR = PIIDetector()


def _parse_json_list(raw: str | None) -> list[str] | None:
    if raw is None or not raw.strip():
        return None
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return [str(x) for x in parsed if str(x).strip()]
    except json.JSONDecodeError:
        pass
    return None


@app.get("/", include_in_schema=False)
async def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html", headers={"Cache-Control": "no-cache"})


@app.get("/api/health")
async def health() -> dict:
    ocr_ready = OCREngine.get_instance().is_available()
    return {
        "status": "ok",
        "offline": True,
        "features": {
            "ocr": ocr_ready,
            "face": _VISUAL.face_detector_ready,
            "barcode": True,
            "pdf": True,
            "ner": _JIEBA_AVAILABLE,
        },
    }


@app.get("/api/categories")
async def get_categories() -> list[dict]:
    return CATEGORY_META


@app.post("/api/text/redact", response_model=TextRedactResponse)
async def api_text_redact(payload: TextRedactRequest) -> TextRedactResponse:
    categories = set(payload.categories) if payload.categories is not None else None
    excluded = set(payload.excluded_originals) if payload.excluded_originals else None
    redacted, mappings = _DETECTOR.redact_text(
        text=payload.text,
        categories=categories,
        custom_keywords=payload.custom_keywords,
        excluded_originals=excluded,
        lang=payload.lang,
    )
    return TextRedactResponse(redacted_text=redacted, mappings=mappings)


@app.post("/api/text/restore")
async def api_text_restore(payload: TextRestoreRequest) -> dict:
    restored = _DETECTOR.restore_text(payload.text, payload.mappings)
    return {"restored_text": restored}


@app.post("/api/image/analyze", response_model=ImageAnalyzeResponse)
async def api_image_analyze(
    file: UploadFile = File(...),
    categories: str | None = Form(default=None),
    custom_keywords: str | None = Form(default=None),
) -> ImageAnalyzeResponse:
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="圖片內容為空")
    if len(raw) > _MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="圖片檔案過大（上限 25 MB）")
    cat_list = _parse_json_list(categories)
    kw_list = _parse_json_list(custom_keywords) or []
    try:
        return analyze_image(
            image_bytes=raw,
            categories=set(cat_list) if cat_list is not None else None,
            custom_keywords=kw_list,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"無法解析圖片：{exc}") from exc


@app.post("/api/image/redact")
async def api_image_redact(payload: ImageRedactRequest) -> Response:
    pil_img = SESSION_STORE.get_image(payload.session_id)
    if pil_img is None:
        raise HTTPException(status_code=404, detail="找不到圖片工作階段（可能已過期或已清除）")
    out_bytes = redact_image(
        pil_image=pil_img,
        boxes=payload.boxes,
        style=payload.style,
        color=payload.color,
        blur_strength=payload.blur_strength,
        mosaic_size=payload.mosaic_size,
        output_format=payload.output_format,
    )
    media = "image/jpeg" if payload.output_format == "jpeg" else "image/png"
    ext = "jpg" if payload.output_format == "jpeg" else "png"
    return Response(
        content=out_bytes,
        media_type=media,
        headers={
            "Content-Disposition": f'attachment; filename="redacted.{ext}"',
            "Cache-Control": "no-store",
        },
    )


@app.post("/api/pdf/analyze", response_model=PDFAnalyzeResponse)
async def api_pdf_analyze(
    file: UploadFile = File(...),
    categories: str | None = Form(default=None),
    custom_keywords: str | None = Form(default=None),
) -> PDFAnalyzeResponse:
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="PDF 內容為空")
    if len(raw) > _MAX_PDF_BYTES:
        raise HTTPException(status_code=413, detail="PDF 檔案過大（上限 50 MB）")
    cat_list = _parse_json_list(categories)
    kw_list = _parse_json_list(custom_keywords) or []
    try:
        return analyze_pdf(
            pdf_bytes=raw,
            categories=set(cat_list) if cat_list is not None else None,
            custom_keywords=kw_list,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"無法解析 PDF：{exc}") from exc


@app.get("/api/pdf/{session_id}/page/{page_index}")
async def api_pdf_page_preview(session_id: str, page_index: int) -> Response:
    pdf_data = SESSION_STORE.get_pdf(session_id)
    if pdf_data is None:
        raise HTTPException(status_code=404, detail="找不到 PDF 工作階段")
    if page_index < 0 or page_index >= len(pdf_data.pages):
        raise HTTPException(status_code=404, detail="頁碼超出範圍")
    buf = io.BytesIO()
    pdf_data.pages[page_index].save(buf, format="PNG")
    return Response(
        content=buf.getvalue(),
        media_type="image/png",
        headers={"Cache-Control": "no-store"},
    )


@app.post("/api/pdf/redact")
async def api_pdf_redact(payload: PDFRedactRequest) -> Response:
    pdf_data = SESSION_STORE.get_pdf(payload.session_id)
    if pdf_data is None:
        raise HTTPException(status_code=404, detail="找不到 PDF 工作階段")
    pdf_bytes = redact_pdf(
        pdf_data=pdf_data,
        pages_boxes=payload.pages,
        style=payload.style,
        color=payload.color,
        blur_strength=payload.blur_strength,
        mosaic_size=payload.mosaic_size,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="redacted.pdf"',
            "Cache-Control": "no-store",
        },
    )


@app.delete("/api/session/{session_id}")
async def api_delete_session(session_id: str) -> dict:
    removed = SESSION_STORE.delete(session_id)
    return {"deleted": removed}


@app.post("/api/session/clear")
async def api_clear_sessions() -> dict:
    SESSION_STORE.clear_all()
    return {"cleared": True}


@app.post("/api/shutdown")
async def api_shutdown() -> dict:
    """Clear all in-memory sessions and trigger clean server exit."""
    SESSION_STORE.clear_all()
    handler = getattr(app.state, "shutdown_handler", None)
    if callable(handler):
        timer = threading.Timer(0.2, handler)
        timer.daemon = True
        timer.start()
    elif "PYTEST_CURRENT_TEST" not in os.environ:
        timer = threading.Timer(0.35, lambda: os._exit(0))
        timer.daemon = True
        timer.start()
    return {"shutting_down": True}
