"""API endpoint tests and strict offline asset verification."""

from __future__ import annotations

import io
from pathlib import Path

import pymupdf as fitz
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont

from app.main import app

client = TestClient(app)
BASE_DIR = Path(__file__).resolve().parent.parent


def test_frontend_has_no_external_urls():
    for fname in ("index.html", "styles.css", "app.js"):
        content = (BASE_DIR / "static" / fname).read_text(encoding="utf-8")
        assert "http://" not in content, f"{fname} contains external http:// reference"
        assert "https://" not in content, f"{fname} contains external https:// reference"


def test_health_categories_and_index():
    r_index = client.get("/")
    assert r_index.status_code == 200
    assert "Clean My Data" in r_index.text

    r_health = client.get("/api/health")
    assert r_health.status_code == 200
    data = r_health.json()
    assert data["status"] == "ok"
    assert data["offline"] is True
    assert data["features"]["ocr"] is True

    r_cats = client.get("/api/categories")
    assert r_cats.status_code == 200
    cats = r_cats.json()
    assert len(cats) >= 10
    assert all("label_en" in c for c in cats)


def test_text_redact_and_restore_api():
    resp = client.post(
        "/api/text/redact",
        json={"text": "姓名：林志明，電話：0912-345-678，Email：lin@example.com"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert "林志明" not in body["redacted_text"]
    assert "0912-345-678" not in body["redacted_text"]
    assert "lin@example.com" not in body["redacted_text"]

    restore_resp = client.post(
        "/api/text/restore",
        json={"text": f"已收到：{body['redacted_text']}", "mappings": body["mappings"]},
    )
    assert restore_resp.status_code == 200
    assert "林志明" in restore_resp.json()["restored_text"]

    # English placeholder mode
    en_resp = client.post(
        "/api/text/redact",
        json={
            "text": "Member Name: John Smith, Phone: 0912-345-678, Email: john@example.com",
            "lang": "en",
        },
    )
    assert en_resp.status_code == 200
    en_body = en_resp.json()
    assert "[NAME_1]" in en_body["redacted_text"]
    assert "[PHONE_1]" in en_body["redacted_text"]
    assert "[EMAIL_1]" in en_body["redacted_text"]

    en_restore = client.post(
        "/api/text/restore",
        json={"text": en_body["redacted_text"], "mappings": en_body["mappings"]},
    )
    assert en_restore.status_code == 200
    assert "John Smith" in en_restore.json()["restored_text"]


def test_image_and_pdf_api_lifecycle():
    img = Image.new("RGB", (900, 180), (255, 255, 255))
    d = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype(r"C:\Windows\Fonts\arial.ttf", 36)
    except Exception:
        font = ImageFont.load_default(size=36)
    d.text((30, 60), "ID: A123456789   Tel: 0912-345-678", fill=(0, 0, 0), font=font)
    buf = io.BytesIO()
    img.save(buf, format="PNG")

    ana = client.post(
        "/api/image/analyze",
        files={"file": ("test.png", buf.getvalue(), "image/png")},
    )
    assert ana.status_code == 200
    ana_data = ana.json()
    assert len(ana_data["detections"]) >= 2

    red = client.post(
        "/api/image/redact",
        json={
            "session_id": ana_data["session_id"],
            "boxes": ana_data["detections"],
            "style": "solid",
        },
    )
    assert red.status_code == 200
    assert red.headers["content-type"] == "image/png"
    assert red.headers.get("cache-control") == "no-store"

    del_res = client.delete(f"/api/session/{ana_data['session_id']}")
    assert del_res.status_code == 200
    assert del_res.json()["deleted"] is True

    # PDF flow
    doc = fitz.open()
    page = doc.new_page(width=400, height=300)
    page.insert_text((40, 80), "ID: A123456789", fontsize=14)
    pdf_bytes = doc.tobytes()
    doc.close()

    pdf_ana = client.post(
        "/api/pdf/analyze",
        files={"file": ("sample.pdf", pdf_bytes, "application/pdf")},
    )
    assert pdf_ana.status_code == 200
    pdf_data = pdf_ana.json()
    assert pdf_data["page_count"] == 1

    preview = client.get(f"/api/pdf/{pdf_data['session_id']}/page/0")
    assert preview.status_code == 200
    assert preview.headers["content-type"] == "image/png"
    assert preview.headers.get("cache-control") == "no-store"

    pages_map = {str(p["page_index"]): p["detections"] for p in pdf_data["pages"]}
    pdf_red = client.post(
        "/api/pdf/redact",
        json={"session_id": pdf_data["session_id"], "pages": pages_map, "style": "solid"},
    )
    assert pdf_red.status_code == 200
    assert pdf_red.headers["content-type"] == "application/pdf"
    assert pdf_red.headers.get("cache-control") == "no-store"


def test_shutdown_endpoint():
    import threading
    from app.image_processor import SESSION_STORE

    sid = SESSION_STORE.put_image(Image.new("RGB", (10, 10), (255, 255, 255)))
    called = threading.Event()
    app.state.shutdown_handler = called.set
    try:
        resp = client.post("/api/shutdown")
        assert resp.status_code == 200
        assert resp.json() == {"shutting_down": True}
        assert SESSION_STORE.get_image(sid) is None
        assert called.wait(timeout=1.5)
    finally:
        app.state.shutdown_handler = None
