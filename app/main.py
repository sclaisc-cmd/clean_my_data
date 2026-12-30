"""FastAPI application for Clean My Data (100% local offline PII redaction)."""

from __future__ import annotations

import io
import json
import os
import threading
import uuid
import zipfile
from pathlib import Path
from urllib.parse import quote

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles

from app.image_processor import BATCH_STORE, SESSION_STORE, _VISUAL, analyze_image, redact_image
from app.models import (
    CATEGORY_META,
    BatchFileResult,
    BatchRedactResponse,
    ImageAnalyzeResponse,
    ImageRedactRequest,
    PDFAnalyzeResponse,
    PDFRedactRequest,
    TextMapping,
    TextRedactRequest,
    TextRedactResponse,
    TextRestoreRequest,
)
from app.ocr_engine import OCREngine
from app.pdf_processor import analyze_pdf, redact_pdf
from app.pii_detector import PIIDetector, _JIEBA_AVAILABLE, parse_custom_keyword_rules

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"

_MAX_IMAGE_BYTES = 25 * 1024 * 1024  # 25 MB
_MAX_PDF_BYTES = 50 * 1024 * 1024  # 50 MB
_MAX_TEXT_BYTES = 5 * 1024 * 1024  # 5 MB per text file in batch
_MAX_BATCH_FILES = 20
_TEXT_EXTENSIONS = {".txt", ".md", ".csv", ".log", ".json", ".tsv", ".ini", ".yaml", ".yml"}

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
        custom_rules=payload.custom_rules,
        excluded_originals=excluded,
        lang=payload.lang,
        case_sensitive=payload.case_sensitive,
        manual_only=payload.manual_only,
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


def _redacted_filename(original: str) -> str:
    p = Path(original or "file.txt")
    stem = p.stem or "file"
    suffix = p.suffix or ".txt"
    return f"{stem}_redacted{suffix}"


def _parse_bool_form(raw: str | None) -> bool:
    return str(raw or "").strip().lower() in {"1", "true", "yes", "on"}


@app.post("/api/batch/redact", response_model=BatchRedactResponse)
async def api_batch_redact(
    files: list[UploadFile] = File(...),
    categories: str | None = Form(default=None),
    custom_keywords: str | None = Form(default=None),
    custom_rules: str | None = Form(default=None),
    case_sensitive: str | None = Form(default="false"),
    manual_only: str | None = Form(default="false"),
    lang: str = Form(default="zh"),
    style: str = Form(default="solid"),
    color: str = Form(default="#111827"),
    blur_strength: int = Form(default=25),
    mosaic_size: int = Form(default=12),
) -> BatchRedactResponse:
    if not files:
        raise HTTPException(status_code=400, detail="請至少選擇一個檔案")
    if len(files) > _MAX_BATCH_FILES:
        raise HTTPException(status_code=400, detail=f"單批最多支援 {_MAX_BATCH_FILES} 個檔案")

    cat_list = _parse_json_list(categories)
    cat_set = set(cat_list) if cat_list is not None else None
    kw_list = _parse_json_list(custom_keywords) or []

    parsed_rules: list[dict] = []
    if custom_rules and custom_rules.strip():
        try:
            loaded = json.loads(custom_rules)
            if isinstance(loaded, list):
                parsed_rules = [r for r in loaded if isinstance(r, dict)]
        except json.JSONDecodeError:
            parsed_rules = parse_custom_keyword_rules(raw_text=custom_rules)

    cs = _parse_bool_form(case_sensitive)
    mo = _parse_bool_form(manual_only)
    use_lang = "en" if lang == "en" else "zh"

    stored_files: dict[str, tuple[str, bytes, str]] = {}
    results: list[BatchFileResult] = []
    shared_mappings: list[dict] = []
    total_hits = 0

    used_names: set[str] = set()

    def _unique_name(name: str) -> str:
        if name not in used_names:
            used_names.add(name)
            return name
        p = Path(name)
        idx = 2
        while True:
            cand = f"{p.stem}_{idx}{p.suffix}"
            if cand not in used_names:
                used_names.add(cand)
                return cand
            idx += 1

    for upload in files:
        orig_name = Path(upload.filename or "file.txt").name
        ext = Path(orig_name).suffix.lower()
        file_id = uuid.uuid4().hex[:12]
        out_name = _unique_name(_redacted_filename(orig_name))

        try:
            raw = await upload.read()
            if not raw:
                raise ValueError("檔案內容為空")

            if ext == ".pdf":
                if len(raw) > _MAX_PDF_BYTES:
                    raise ValueError("PDF 檔案過大（上限 50 MB）")
                ana = analyze_pdf(
                    pdf_bytes=raw,
                    categories=cat_set,
                    custom_keywords=kw_list,
                    custom_rules=parsed_rules,
                    case_sensitive=cs,
                    manual_only=mo,
                )
                pdf_data = SESSION_STORE.get_pdf(ana.session_id)
                if pdf_data is None:
                    raise ValueError("PDF 工作階段遺失")
                try:
                    pages_map = {p.page_index: p.detections for p in ana.pages}
                    hit_count = sum(len(p.detections) for p in ana.pages)
                    out_bytes = redact_pdf(
                        pdf_data=pdf_data,
                        pages_boxes=pages_map,
                        style=style if style in {"solid", "mosaic", "blur"} else "solid",
                        color=color,
                        blur_strength=max(3, min(99, int(blur_strength))),
                        mosaic_size=max(4, min(64, int(mosaic_size))),
                    )
                finally:
                    SESSION_STORE.delete(ana.session_id)

                stored_files[file_id] = (out_name, out_bytes, "application/pdf")
                total_hits += hit_count
                results.append(
                    BatchFileResult(
                        file_id=file_id,
                        filename=orig_name,
                        redacted_filename=out_name,
                        kind="pdf",
                        hit_count=hit_count,
                        size_bytes=len(out_bytes),
                    )
                )
            elif ext in _TEXT_EXTENSIONS or (upload.content_type or "").startswith("text/"):
                if len(raw) > _MAX_TEXT_BYTES:
                    raise ValueError("文字檔案過大（上限 5 MB）")
                try:
                    text = raw.decode("utf-8-sig")
                except UnicodeDecodeError:
                    text = raw.decode("cp950", errors="replace")

                before_counts = {
                    (m["category"], m["original"].strip()): m["count"] for m in shared_mappings
                }
                redacted, shared_mappings = _DETECTOR.redact_text(
                    text=text,
                    categories=cat_set,
                    custom_keywords=kw_list,
                    custom_rules=parsed_rules,
                    lang=use_lang,
                    case_sensitive=cs,
                    manual_only=mo,
                    existing_mappings=shared_mappings,
                )
                hit_count = sum(
                    m["count"] - before_counts.get((m["category"], m["original"].strip()), 0)
                    for m in shared_mappings
                )
                out_bytes = redacted.encode("utf-8")
                stored_files[file_id] = (out_name, out_bytes, "text/plain; charset=utf-8")
                total_hits += hit_count
                results.append(
                    BatchFileResult(
                        file_id=file_id,
                        filename=orig_name,
                        redacted_filename=out_name,
                        kind="text",
                        hit_count=hit_count,
                        size_bytes=len(out_bytes),
                    )
                )
            else:
                raise ValueError(f"不支援的檔案格式：{ext or 'unknown'}")
        except Exception as exc:
            results.append(
                BatchFileResult(
                    file_id=file_id,
                    filename=orig_name,
                    redacted_filename=out_name,
                    kind="pdf" if ext == ".pdf" else "text",
                    error=str(exc),
                )
            )

    batch_id = BATCH_STORE.put_batch(stored_files)
    return BatchRedactResponse(
        batch_id=batch_id,
        files=results,
        mappings=[TextMapping(**m) for m in shared_mappings],
        total_hits=total_hits,
    )


@app.get("/api/batch/{batch_id}/download")
async def api_batch_download_zip(batch_id: str) -> Response:
    batch = BATCH_STORE.get_batch(batch_id)
    if batch is None:
        raise HTTPException(status_code=404, detail="找不到批次工作階段（可能已過期或已清除）")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        for _fid, (fname, content, _media) in batch.items():
            zf.writestr(fname, content)
    return Response(
        content=buf.getvalue(),
        media_type="application/zip",
        headers={
            "Content-Disposition": 'attachment; filename="clean_redacted_batch.zip"',
            "Cache-Control": "no-store",
        },
    )


@app.get("/api/batch/{batch_id}/file/{file_id}")
async def api_batch_download_file(batch_id: str, file_id: str) -> Response:
    entry = BATCH_STORE.get_file(batch_id, file_id)
    if entry is None:
        raise HTTPException(status_code=404, detail="找不到該批次檔案")
    fname, content, media = entry
    encoded = quote(fname)
    return Response(
        content=content,
        media_type=media,
        headers={
            "Content-Disposition": f"attachment; filename=\"redacted\"; filename*=UTF-8''{encoded}",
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
    BATCH_STORE.clear_all()
    return {"cleared": True}


@app.post("/api/shutdown")
async def api_shutdown() -> dict:
    """Clear all in-memory sessions and trigger clean server exit."""
    SESSION_STORE.clear_all()
    BATCH_STORE.clear_all()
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
