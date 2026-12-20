/** PII category metadata (ported from app/models.py). */

export const CATEGORIES = [
  { id: "ID_NUMBER", label: "證件號碼", labelEn: "ID Number", tag: "證件", tagEn: "ID", color: "#ef4444" },
  { id: "PHONE", label: "電話號碼", labelEn: "Phone", tag: "電話", tagEn: "PHONE", color: "#f97316" },
  { id: "EMAIL", label: "電子郵件", labelEn: "Email", tag: "Email", tagEn: "EMAIL", color: "#eab308" },
  { id: "ADDRESS", label: "地址", labelEn: "Address", tag: "地址", tagEn: "ADDRESS", color: "#a855f7" },
  { id: "NAME", label: "姓名", labelEn: "Name", tag: "姓名", tagEn: "NAME", color: "#3b82f6" },
  { id: "FINANCIAL", label: "金融／卡號", labelEn: "Financial / Card", tag: "金融", tagEn: "FINANCIAL", color: "#ec4899" },
  { id: "SECRET", label: "金鑰／IP", labelEn: "Secret / IP", tag: "機密", tagEn: "SECRET", color: "#06b6d4" },
  { id: "BIRTHDATE", label: "出生日期", labelEn: "Birthdate", tag: "生日", tagEn: "DOB", color: "#64748b" },
  { id: "CUSTOM", label: "自訂關鍵字", labelEn: "Custom", tag: "自訂", tagEn: "CUSTOM", color: "#14b8a6" },
];

export const CATEGORY_LOOKUP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
