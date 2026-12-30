"""Data models and PII category metadata."""

from __future__ import annotations

from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field


class PIICategory(str, Enum):
    ID_NUMBER = "ID_NUMBER"
    PHONE = "PHONE"
    EMAIL = "EMAIL"
    ADDRESS = "ADDRESS"
    NAME = "NAME"
    ORG = "ORG"
    FINANCIAL = "FINANCIAL"
    SECRET = "SECRET"
    BIRTHDATE = "BIRTHDATE"
    CUSTOM = "CUSTOM"
    FACE = "FACE"
    BARCODE_QR = "BARCODE_QR"
    MANUAL = "MANUAL"


CATEGORY_META: list[dict] = [
    {
        "id": PIICategory.ID_NUMBER.value,
        "label": "證件號碼",
        "label_en": "ID Number",
        "placeholder_tag": "證件",
        "placeholder_tag_en": "ID",
        "color": "#ef4444",
        "default_enabled": True,
        "applies_to": ["text", "image", "pdf"],
    },
    {
        "id": PIICategory.PHONE.value,
        "label": "電話號碼",
        "label_en": "Phone",
        "placeholder_tag": "電話",
        "placeholder_tag_en": "PHONE",
        "color": "#f97316",
        "default_enabled": True,
        "applies_to": ["text", "image", "pdf"],
    },
    {
        "id": PIICategory.EMAIL.value,
        "label": "電子郵件",
        "label_en": "Email",
        "placeholder_tag": "Email",
        "placeholder_tag_en": "EMAIL",
        "color": "#eab308",
        "default_enabled": True,
        "applies_to": ["text", "image", "pdf"],
    },
    {
        "id": PIICategory.ADDRESS.value,
        "label": "地址",
        "label_en": "Address",
        "placeholder_tag": "地址",
        "placeholder_tag_en": "ADDRESS",
        "color": "#a855f7",
        "default_enabled": True,
        "applies_to": ["text", "image", "pdf"],
    },
    {
        "id": PIICategory.NAME.value,
        "label": "姓名",
        "label_en": "Name",
        "placeholder_tag": "姓名",
        "placeholder_tag_en": "NAME",
        "color": "#3b82f6",
        "default_enabled": True,
        "applies_to": ["text", "image", "pdf"],
    },
    {
        "id": PIICategory.ORG.value,
        "label": "公司／機構",
        "label_en": "Organization",
        "placeholder_tag": "機構",
        "placeholder_tag_en": "ORG",
        "color": "#84cc16",
        "default_enabled": True,
        "applies_to": ["text", "image", "pdf"],
    },
    {
        "id": PIICategory.FINANCIAL.value,
        "label": "金融／卡號",
        "label_en": "Financial / Card",
        "placeholder_tag": "金融",
        "placeholder_tag_en": "FINANCIAL",
        "color": "#ec4899",
        "default_enabled": True,
        "applies_to": ["text", "image", "pdf"],
    },
    {
        "id": PIICategory.SECRET.value,
        "label": "金鑰／IP",
        "label_en": "Secret / IP",
        "placeholder_tag": "機密",
        "placeholder_tag_en": "SECRET",
        "color": "#06b6d4",
        "default_enabled": True,
        "applies_to": ["text", "image", "pdf"],
    },
    {
        "id": PIICategory.BIRTHDATE.value,
        "label": "出生日期",
        "label_en": "Birthdate",
        "placeholder_tag": "生日",
        "placeholder_tag_en": "DOB",
        "color": "#64748b",
        "default_enabled": True,
        "applies_to": ["text", "image", "pdf"],
    },
    {
        "id": PIICategory.FACE.value,
        "label": "人臉",
        "label_en": "Face",
        "placeholder_tag": "人臉",
        "placeholder_tag_en": "FACE",
        "color": "#10b981",
        "default_enabled": True,
        "applies_to": ["image", "pdf"],
    },
    {
        "id": PIICategory.BARCODE_QR.value,
        "label": "條碼／QR",
        "label_en": "Barcode / QR",
        "placeholder_tag": "條碼",
        "placeholder_tag_en": "CODE",
        "color": "#6366f1",
        "default_enabled": True,
        "applies_to": ["image", "pdf"],
    },
    {
        "id": PIICategory.CUSTOM.value,
        "label": "自訂關鍵字",
        "label_en": "Custom",
        "placeholder_tag": "自訂",
        "placeholder_tag_en": "CUSTOM",
        "color": "#14b8a6",
        "default_enabled": True,
        "applies_to": ["text", "image", "pdf"],
    },
    {
        "id": PIICategory.MANUAL.value,
        "label": "手動標記",
        "label_en": "Manual",
        "placeholder_tag": "手動",
        "placeholder_tag_en": "MANUAL",
        "color": "#f43f5e",
        "default_enabled": True,
        "applies_to": ["image", "pdf"],
    },
]

CATEGORY_LOOKUP: dict[str, dict] = {item["id"]: item for item in CATEGORY_META}

RedactionStyle = Literal["solid", "mosaic", "blur"]


class TextSpan(BaseModel):
    start: int
    end: int
    category: str
    text: str
    confidence: float = 0.95
    source: str = "regex"


class DetectionBox(BaseModel):
    id: str
    category: str
    label: str
    text: str = ""
    bbox: list[int] = Field(..., min_length=4, max_length=4)
    confidence: float = 0.95
    source: str = "ocr"
    enabled: bool = True


class CustomKeywordRule(BaseModel):
    keyword: str
    replacement: str | None = None
    group: str = ""


class TextRedactRequest(BaseModel):
    text: str
    categories: list[str] | None = None
    custom_keywords: list[str] = Field(default_factory=list)
    custom_rules: list[CustomKeywordRule] = Field(default_factory=list)
    excluded_originals: list[str] = Field(default_factory=list)
    lang: Literal["zh", "en"] = "zh"
    case_sensitive: bool = False
    manual_only: bool = False


class TextMapping(BaseModel):
    placeholder: str
    original: str
    category: str
    label: str
    count: int
    spans: list[dict] = Field(default_factory=list)


class SecurityAudit(BaseModel):
    passed: bool = True
    style_warning: str | None = None
    residual_pii_count: int = 0
    residual_samples: list[str] = Field(default_factory=list)
    exif_stripped: bool | None = None
    residual_text_chars: int | None = None
    metadata_cleared: bool | None = None
    warnings: list[str] = Field(default_factory=list)


class TextRedactResponse(BaseModel):
    redacted_text: str
    mappings: list[TextMapping]
    audit: SecurityAudit | None = None


class TextRestoreRequest(BaseModel):
    text: str
    mappings: list[dict] = Field(default_factory=list)


class ImageAnalyzeResponse(BaseModel):
    session_id: str
    width: int
    height: int
    detections: list[DetectionBox]
    ocr_line_count: int = 0


class ImageRedactRequest(BaseModel):
    session_id: str
    boxes: list[DetectionBox] = Field(default_factory=list)
    style: RedactionStyle = "solid"
    color: str = "#111827"
    blur_strength: int = Field(default=25, ge=3, le=99)
    mosaic_size: int = Field(default=12, ge=4, le=64)
    output_format: Literal["png", "jpeg"] = "png"


class PDFPageInfo(BaseModel):
    page_index: int
    width: int
    height: int
    detections: list[DetectionBox] = Field(default_factory=list)


class PDFAnalyzeResponse(BaseModel):
    session_id: str
    page_count: int
    pages: list[PDFPageInfo]


class PDFRedactRequest(BaseModel):
    session_id: str
    pages: dict[int, list[DetectionBox]] = Field(default_factory=dict)
    style: RedactionStyle = "solid"
    color: str = "#111827"
    blur_strength: int = Field(default=25, ge=3, le=99)
    mosaic_size: int = Field(default=12, ge=4, le=64)


class BatchFileResult(BaseModel):
    file_id: str
    filename: str
    redacted_filename: str
    kind: Literal["text", "pdf", "image"]
    hit_count: int = 0
    size_bytes: int = 0
    audit: SecurityAudit | None = None
    error: str | None = None


class BatchRedactResponse(BaseModel):
    batch_id: str
    files: list[BatchFileResult]
    mappings: list[TextMapping]
    total_hits: int = 0
    audit_summary: dict = Field(default_factory=dict)
