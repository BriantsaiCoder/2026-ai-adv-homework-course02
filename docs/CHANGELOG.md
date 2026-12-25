# 更新日誌

所有重大變更皆記錄於此文件。格式參考 [Keep a Changelog](https://keepachangelog.com/)。

## [Unreleased]

### Added
- 綠界 ECPay AIO 金流串接：結帳後導向綠界付款頁面完成真實付款流程
- 新增 `src/utils/ecpay.js` 工具模組：CheckMacValue 簽章產生/驗證、ECPay 專用 URL 編碼、QueryTradeInfo API 查詢
- 新增 `POST /api/orders/:id/payment-attempt` API（需登入且限訂單擁有者）：建立付款嘗試並回傳 ECPay AIO 表單參數，由訂單詳情頁建立表單送出至綠界
- 新增 `POST /api/orders/:id/check-payment` API：透過 QueryTradeInfo API 主動查詢付款狀態（取代本地端無法接收的 Server Notify）
- 訂單新增 `merchant_trade_no` 欄位：對應綠界 MerchantTradeNo，由 order_no 去除連字號產生
- 前台設計稿（`docs/design/`，desktop 1440／mobile 390）與依稿切版之八頁前台：首頁（本季主打、四欄商品格）、商品頁（麵包屑、你可能也喜歡）、購物車（免運進度）、結帳（步驟條、付款方式）、訂單確認／付款完成／付款未完成、登入、我的訂單、404
- mobile 漢堡選單與 sticky 購買／結帳列
- GitHub Actions CI（`.github/workflows/ci.yml`）：PR 與 push 至 main 時執行 `npm ci` → `npm run css:build` → `npm test`
- E2E skill `.claude/skills/e2e-ecpay-checkout/`：以 Playwright MCP 跑登入 → 加入購物車 → 結帳 → 綠界網路ATM（台灣土地銀行）模擬付款，API 驗證並附各步驟截圖；`.gitignore` 忽略 `.playwright-mcp/`
- 錄影 skill `.claude/skills/e2e-ecpay-recording/`：以 Playwright `page.screencast` 錄下 `e2e-ecpay-checkout` 全程，輸出可上傳 YouTube 的 WebM 影片

### Changed
- 訂單金額計入運費：小計未滿 NT$ 500 加收 NT$ 150（`total_amount` 與綠界 `TotalAmount` 一致）
- 結帳送出後改導向訂單確認頁 `/orders/:id`，由該頁前往綠界付款；自綠界返站後仍未付款即顯示「付款未完成」
- `src/database.js` 支援 `DB_PATH` 環境變數覆寫資料庫路徑（未設定時維持 `database.sqlite`）；`vitest.config.js` 設 `DB_PATH=:memory:`，測試不再寫入開發用資料庫，修正重複執行耗盡種子商品庫存導致的連鎖失敗
- `vitest.config.js` 移除無作用的 `sequence.files`（Vitest 2.1.9 不讀此鍵），測試檔由 Vitest 自動收集；`docs/DEVELOPMENT.md` 補註 `DB_PATH` 相對路徑以啟動時 process cwd 為基準，建議用絕對路徑
- 訂單詳情頁面（order-detail.ejs / order-detail.js）：原「付款成功/失敗」模擬按鈕改為「查詢付款狀態」與「前往付款」按鈕；從綠界導回時自動觸發付款狀態查詢

### Fixed
- 後台商品 API 的錯誤回應：刪除仍在購物車中的商品改回 409（先前違反外鍵而回 500）；更新時 `name` 為 `null` 或非字串改回 400（先前回 500）；新增時 `name` 為非字串或只有空白改回 400（先前會新增成功或回 500）
- 訪客購物車於登入／註冊後遺失：`POST /api/auth/login`、`POST /api/auth/register` 帶 `X-Session-Id` 時，於 transaction 內將訪客品項併入使用者購物車（同商品數量相加、上限為庫存），結帳頁不再因空購物車被導回 `/cart`
- 註冊時建立帳號與合併訪客購物車改為同一 transaction：合併失敗不再留下已建立的帳號（先前回 500 後重試會得 409）
- 重新前往綠界付款被拒（10300028「訂單編號重覆」）：付款嘗試（`POST /api/orders/:id/payment-attempt`）每次改發新的 MerchantTradeNo（order_no 去除連字號 + 兩位數遞增序號，最多 99 次）並寫回訂單；換號前先查詢已付款則直接標記 `paid`，避免重複扣款（查詢範圍見下一條）；僅在未付款（`0`）、交易失敗（`10200095`）或從未送出（`10200047`）時換號，查詢失敗、逾時（`queryTradeInfo` 加 10 秒逾時）、驗簽失敗、回應缺 TradeStatus 或其他代碼時不換號，回 503 並於訂單頁顯示「暫時無法連線綠界」；換號以條件式更新寫入，併發請求不會取得同一編號
- 換號後才在較早編號完成的付款被漏記（兩個分頁、或在較早嘗試取得的 ATM／超商代碼於換號後繳費）：付款嘗試與 `check-payment` 改為由新到舊查詢訂單曾發出的每個 MerchantTradeNo（`queryIssuedTrades`），任一已付款即標記 `paid` 並記錄該編號；付款嘗試上限 99 次，每次請求最多查 100 次
- QueryTradeInfo 回應未驗證簽章即採信 TradeStatus：`queryTradeInfo` 改為驗證回應 CheckMacValue（不符或缺少即 throw），並要求回應的 MerchantTradeNo 等於查詢編號，`check-payment` 與付款換號流程皆不再依未驗證的回應標記 `paid`；回應改按原文解析（綠界回應值未經 URL 編碼，`URLSearchParams` 會把商品名稱中的 `+`、`%XX` 解錯而誤判驗簽失敗）

## [1.0.0] - 2026-04-12

### 新增
- 使用者註冊、登入、個人資料 API
- 商品列表與詳情 API（公開）
- 購物車 CRUD API（雙模式認證：JWT / X-Session-Id）
- 訂單建立、查詢、模擬付款 API
- 後台商品管理 API（CRUD）
- 後台訂單查詢 API（含狀態篩選）
- EJS 前台頁面（首頁、商品詳情、購物車、結帳、訂單）
- EJS 後台頁面（商品管理、訂單管理）
- SQLite 資料庫自動初始化與種子資料
- Vitest 測試套件（6 個測試檔案，循序執行）
- Swagger/OpenAPI 文件生成
- Tailwind CSS 樣式系統
- 專案文件結構建立
