# Clean My Data — iPhone Web App（第一階段）

專為 iPhone Safari 設計的**零建置（Zero-Build）、純前端離線 PWA**，所有偵測、遮蔽與去 EXIF 都在手機本機記憶體完成，**不會上傳任何文字或圖片**。本資料夾完全獨立，不影響原本的 Python 桌面版專案。

## 第一階段功能

- **文字去敏／還原**：
  - 內建規則與校驗碼偵測（台灣身分證／居留證、香港身分證、中國大陸身分證、台港中電話、Email、台港中英文與香港縮寫地址、信用卡 Luhn、銀行帳號、統編、API Key／Token／IPv4、出生日期、姓名與自訂關鍵字）。
  - 偵測到姓名後會自動延伸遮蔽全文重複出現的相同姓名（取代桌面版 `jieba` 斷詞）。
  - 支援繁中 `[姓名_1]` 與英文 `[NAME_1]` 代號、單筆「略過／恢復」、一鍵複製／分享與貼回 AI 回覆還原。
- **圖片遮蔽＋去 EXIF＋自動偵測**：
  - 支援拍照／相簿選取、拖放與貼上圖片，自動依 EXIF 方向轉正並限制最大邊長 `2400px` 以符合 iOS Safari 記憶體限制。
  - 內建本機 **人臉偵測**（YuNet ONNX + `onnxruntime-web` WASM）與 **QR／條碼偵測**（原生 `BarcodeDetector` + `jsQR` 備援），按一下「自動偵測人臉／QR」即可自動框選。
  - 支援單指拖曳框選、點一下現有框刪除、復原、清除全部與「預覽結果」。
  - 支援實心色塊（黑／灰／白）、馬賽克與高斯模糊。
  - 匯出時重新繪製像素輸出純淨 PNG（剝除所有 EXIF／GPS／裝置中繼資料），支援 iOS 原生 Web Share「分享／儲存圖片」與下載 PNG。
- **PDF 去敏（純影像光柵化匯出）**：
  - 使用本機內嵌 `pdf.js` 渲染頁面並擷取文字層座標，自動偵測文字個資（共用文字分頁的類別與自訂關鍵字設定），並支援單頁「偵測本頁人臉／QR」（上限 30 頁）。
  - 支援逐頁切換、拖曳補框與點選刪除；匯出時以 `pdf-lib` 產生**純影像光柵化 PDF**，徹底清除隱藏文字層與所有文件屬性，並支援 Web Share 分享／下載。
- **離線 PWA**：
  - 內建 `manifest.webmanifest`、`sw.js`（核心介面預快取，`./vendor/` 與 `./assets/` 首次使用時自動快取）與 `_headers`（CSP 僅允許同源資源與 `'wasm-unsafe-eval'`，阻擋任何外部連線）。

## 本機預覽

```bash
cd iphone-web
python3 -m http.server 8080
```

在瀏覽器開啟 `http://localhost:8080`。

## 執行測試

需要 Node.js 22+（零外部相依，不需 `npm install`）：

```bash
cd iphone-web
npm test
```

## 部署到 Cloudflare Pages

因為是零建置純靜態 ES Modules，不需要任何建置指令：

### 方法 A：連接 Git 儲存庫
- **Build command**：留空
- **Build output directory**：`iphone-web`

### 方法 B：直接拖放上傳（Direct Upload）
- 在 Cloudflare Dashboard 建立 Pages 專案並選擇 **Upload assets**，直接上傳 `iphone-web` 資料夾內容即可（請確保包含 `_headers`、`sw.js`、`manifest.webmanifest`、圖示與 `src/`）。

## iPhone 加入主畫面步驟

1. 用 iPhone **Safari** 開啟部署後的 Cloudflare Pages 網址。
2. 點擊底部「分享」圖示 → 選擇「**加入主畫面**」。
3. 從主畫面開啟「去敏」圖示，首次載入完成後即可在飛航／離線狀態下使用。
