# Clean My Data

**100% 本地離線個資去敏工具 — 在上傳資料問 AI 前先清除敏感資訊**  
**100% Local Offline PII Redaction Tool — Sanitize Images, Text, and PDFs Before Sharing with AI**

[繁體中文](#繁體中文) | [English](#english)

---

<a id="繁體中文"></a>
## 繁體中文

**Clean My Data** 是一個完全在個人電腦本機執行的去敏工具。所有 OCR 文字辨識、敏感資訊偵測、人臉／條碼偵測與影像遮蔽都在 `127.0.0.1` 本機記憶體內完成，**不會將任何檔案或文字上傳到外部網路**。

### 系統需求

- **Python 3.10–3.14**（已於 Windows 與 macOS Apple Silicon Python 3.14 驗證；`onnxruntime` 目前尚未提供 Python 3.15 預編譯套件）
- 支援 **Windows**、**macOS**、**Linux**

---

### 下載專案

#### 方法 A：直接下載 ZIP（最簡單，不需安裝 Git）
1. 點擊 GitHub 頁面右上角綠色的 **Code** 按鈕 → 選擇 **Download ZIP**。
2. 將壓縮檔解壓縮到任意資料夾（例如桌面或文件資料夾）。

#### 方法 B：使用 Git 下載
```bash
git clone https://github.com/sclaisc-cmd/clean_my_data.git
cd clean_my_data
```

---

### 快速啟動與操作流程

#### Windows
1. 在專案資料夾內直接**雙擊 `start.bat`**。
2. 首次啟動會自動建立 `.venv` 虛擬環境並安裝離線模型與套件（安裝完成後即可完全斷網使用）。
3. 啟動完成後，瀏覽器會自動開啟 `http://127.0.0.1:8765`。

> 也可於 PowerShell 手動啟動：`.\.venv\Scripts\python.exe run.py`

#### macOS
1. 在專案資料夾內**雙擊 `start.command`**（會自動尋找 Python 3.14～3.10 建立虛擬環境並開啟瀏覽器）。
   - 若透過 **Download ZIP** 下載，首次雙擊前請先在終端機切換到專案資料夾執行一次：
     ```bash
     chmod +x start.command
     ```
   - 若 macOS 跳出安全性提示，請在 `start.command` 上按**右鍵 → 打開**。

#### macOS / Linux（命令列啟動）
```bash
python3.14 -m venv .venv   # 或改用本機已安裝的 python3（3.10–3.14）
source .venv/bin/activate
pip install -r requirements.txt
python run.py
```

#### 用完後如何安全關閉
- 直接點擊網頁右上角的「**退出程式**」按鈕，系統會自動清空所有記憶體暫存、關閉本機伺服器並自動關閉啟動視窗（`start.bat` / `start.command`），接著關閉瀏覽器分頁即可。

---

### 三大核心模式

#### 1. 圖片去敏（支援 `Ctrl+V` 直接貼上截圖）
- **自動偵測**：使用本機 RapidOCR 辨識繁體中文／簡體中文／英文，結合規則、校驗碼與視覺模型自動標記：
  - **證件號碼**：台灣身分證／居留證、香港身分證、中國大陸身分證、護照／健保卡
  - **聯絡方式**：台灣／香港／中國手機與市話、Email
  - **地址**：台灣／香港／中國／英文地址（支援 `RM`、`HSE`、`CRT`、`BLK`、`RD`、`ST` 等縮寫）
  - **姓名**：欄位上下文、稱謂語境、表格鄰近欄與中文詞性辨識
  - **金融資訊**：Luhn 校驗信用卡號、銀行帳號、統一編號
  - **金鑰／IP**：API Key、Token、密碼、IPv4（已排除常見版本號）
  - **出生日期**、**自訂敏感詞**
  - **人臉**（證件照與合照）與 **QR Code／條碼**
- **互動微調**：
  - **點擊任何色框**：立即啟用或取消遮蔽（輕鬆修正誤判）。
  - **空白處拖曳滑鼠**：手動補上遮蔽框；支援實心色塊、馬賽克、高斯模糊。
- **安心匯出**：一鍵「**複製遮蔽圖片**」（直接 `Ctrl+V` 貼給 AI）或「**下載 PNG**」（自動剝除全部 EXIF／GPS／裝置中繼資料）。

#### 2. 文字去敏與 AI 回覆還原
- 直接貼上聊天紀錄、報表、Log 或程式碼，自動將敏感資訊替換為一致的代號（例如 `[姓名_1]`、`[電話_1]`、`[機密_1]`），讓 AI 仍能準確理解上下文。
- 下方提供**代號對照表**（僅存於本機瀏覽器），可單筆略過不想遮蔽的項目。
- 取得 AI 回答後，貼入「**還原 AI 回覆**」欄位，一鍵還原成原本的真實名稱。

#### 3. PDF 去敏（純影像光柵化匯出）
- 支援含文字層 PDF 與純掃描 PDF（自動切換 RapidOCR）。
- 支援逐頁檢視、取消誤抓與手動補框。
- 匯出時將每頁轉換為**純影像光柵化 PDF** 並清空文件屬性，確保底層不會殘留隱藏文字或中繼資料。

---

### 執行測試

```powershell
# Windows
.\.venv\Scripts\pytest.exe -v

# macOS / Linux
.venv/bin/pytest -v
```

### 免責聲明與授權

- **使用提醒**：自動化偵測（OCR、規則、詞性辨識）僅供輔助加速，無法保證 100% 零漏抓；在上傳或分享給外部 AI 前，**請務必使用「即時遮蔽預覽」進行人工複核**。
- **授權條款**：本專案採 [GNU AGPL-3.0](LICENSE) 授權。主要第三方開源套件包含 PyMuPDF（AGPL-3.0）、RapidOCR（Apache-2.0）、OpenCV（Apache-2.0）、FastAPI（MIT）。

---

<a id="english"></a>
## English

**Clean My Data** is a 100% local, offline PII redaction workspace designed to sanitize screenshots, text, and PDFs **before** pasting or uploading them to AI tools. All OCR, PII detection, face/barcode detection, and image redaction happen strictly in memory on `127.0.0.1` — nothing is ever sent to external servers.

### Requirements

- **Python 3.10–3.14** (verified on Windows and macOS Apple Silicon with Python 3.14; `onnxruntime` does not yet ship prebuilt wheels for Python 3.15)
- Supports **Windows**, **macOS**, and **Linux**

---

### Download

#### Option A: Download ZIP (No Git required)
1. Click the green **Code** button at the top right of this repository → **Download ZIP**.
2. Extract the ZIP archive to any folder.

#### Option B: Clone with Git
```bash
git clone https://github.com/sclaisc-cmd/clean_my_data.git
cd clean_my_data
```

---

### Quick Start & Clean Exit

#### Windows
1. **Double-click `start.bat`** inside the project folder.
2. On first run, it automatically creates a `.venv` virtual environment and installs all offline dependencies and OCR models (after setup, it works completely offline).
3. Your browser opens automatically at `http://127.0.0.1:8765`.

> Manual launch via PowerShell: `.\.venv\Scripts\python.exe run.py`

#### macOS
1. **Double-click `start.command`** inside the project folder (automatically locates Python 3.14–3.10, sets up `.venv`, and opens your browser).
   - If you downloaded the project via **Download ZIP**, make the script executable once in Terminal:
     ```bash
     chmod +x start.command
     ```
   - If macOS Gatekeeper prompts on first launch, **right-click `start.command` → Open**.

#### macOS / Linux (Command Line)
```bash
python3.14 -m venv .venv   # or your local python3 (3.10–3.14)
source .venv/bin/activate
pip install -r requirements.txt
python run.py
```

#### Exiting Safely
- Click the **「退出程式」 (Exit)** button in the top-right corner of the web UI. It clears all in-memory sessions, shuts down the local server cleanly, and closes the launcher window (`start.bat` / `start.command`).

---

### Three Core Modes

#### 1. Image Redaction (`Ctrl+V` Screenshot Paste)
- **Offline Detection**: Local RapidOCR (Traditional/Simplified Chinese & English) + regex/checksum validators + visual detectors:
  - **ID Numbers**: Taiwan National ID / ARC, Hong Kong ID, PRC Resident ID, Passport / NHI
  - **Contact Info**: TW/HK/CN mobile & landline numbers, Email addresses
  - **Addresses**: TW/HK/CN/English addresses (including HK abbreviations like `RM`, `HSE`, `CRT`, `BLK`, `RD`, `ST`)
  - **Names**: Context labels, salutations, adjacent form/table cells, and Chinese NER
  - **Financial**: Luhn-validated credit cards, bank accounts, Taiwan Unified Business Numbers
  - **Secrets & IPs**: API keys, tokens, passwords, IPv4 addresses
  - **Birthdates**, **Custom Keywords**, **Faces**, and **QR Codes / Barcodes**
- **Interactive Review**:
  - **Click any bounding box** to toggle it on/off.
  - **Drag on empty canvas space** to draw manual redaction boxes; choose between solid fill, mosaic, or Gaussian blur.
- **Safe Export**: One-click **Copy Redacted Image** (ready to `Ctrl+V` into AI chats) or **Download PNG** with all EXIF/GPS metadata stripped.

#### 2. Text Redaction & AI Reply Restoration
- Paste chats, logs, reports, or code to replace sensitive values with consistent placeholders (`[姓名_1]`, `[電話_1]`, `[機密_1]`, etc.) so AI keeps full context.
- Exclude false positives with one click in the local mapping table.
- Paste the AI's response into the **Restore** box to swap placeholders back to the original values locally.

#### 3. PDF Redaction (Fully Rasterized Export)
- Supports both text-layer PDFs and scanned PDFs (automatic RapidOCR fallback).
- Review and adjust boxes page by page.
- Exports a **fully rasterized PDF** with wiped document metadata, ensuring zero hidden text layer remains.

---

### Running Tests

```powershell
# Windows
.\.venv\Scripts\pytest.exe -v

# macOS / Linux
.venv/bin/pytest -v
```

### Disclaimer & License

- **Disclaimer**: Automated detection (OCR, regex, NER) is assistive and cannot guarantee 100% recall. **Always verify using the live redaction preview before sharing files with external AI services.**
- **License**: Released under [GNU AGPL-3.0](LICENSE). Key open-source dependencies include PyMuPDF (AGPL-3.0), RapidOCR (Apache-2.0), OpenCV (Apache-2.0), and FastAPI (MIT).
