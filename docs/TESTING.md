# 測試規範與指南

## 測試框架

| 工具 | 用途 |
|------|------|
| [Vitest](https://vitest.dev/) | 測試執行器（相容 Jest API） |
| [supertest](https://github.com/ladjs/supertest) | HTTP 請求測試（對 `tests/setup.js` 啟動的測試伺服器發請求，不需要先執行 `server.js`） |

## 執行指令

```bash
# 執行全部測試
npm run test

# 等同於
npx vitest run
```

## CI

GitHub Actions（`.github/workflows/ci.yml`）於 PR 與 push 至 main 時，以 Node 24 執行 `npm ci` → `npm run css:build` → `npm test`。CI 以測試用假值注入 `JWT_SECRET`；測試 DB 為 in-memory（見下方 `DB_PATH` 設定），每個測試檔各自建表並植入種子資料。

## E2E（綠界付款）

結帳到綠界付款完成的瀏覽器 E2E 不在 Vitest／CI 內（依賴外部綠界 stage 環境），由 Claude Code skill [`.claude/skills/e2e-ecpay-checkout/SKILL.md`](../.claude/skills/e2e-ecpay-checkout/SKILL.md) 以 Playwright MCP 執行：登入 seed admin → 加入購物車 → 結帳 → 綠界「網路ATM」＋台灣土地銀行模擬付款 → 以 API 驗證訂單 `paid`、購物車清空、庫存減 1，截圖存 `.playwright-mcp/e2e-ecpay-checkout/<timestamp>/`。每次執行會寫入開發用 `database.sqlite`（新增訂單、扣庫存）。

需要影片時改用 [`.claude/skills/e2e-ecpay-recording/SKILL.md`](../.claude/skills/e2e-ecpay-recording/SKILL.md)：以 Playwright `page.screencast` 錄下上述整段流程，輸出 WebM（VP8，可直接上傳 YouTube）與截圖存同一目錄。首次使用需下載 Playwright 自帶的 ffmpeg（下載約 1 MiB，安裝後約 2.5 MB）。

## 測試設定

**設定檔**：`vitest.config.js`

```javascript
export default defineConfig({
  test: {
    globals: true,          // describe/it/expect 為全域變數，無需 import
    fileParallelism: false, // 停用檔案平行執行（循序執行）
    hookTimeout: 10000,     // beforeAll/afterAll 等 hook 的逾時時間（10 秒）
    env: { DB_PATH: ':memory:' }, // 測試用 in-memory DB，不碰開發用 database.sqlite
  },
});
```

## 測試檔案表

| 檔案 | 測試範圍 | 依賴 |
|------|----------|------|
| `tests/setup.js` | 輔助函式（非測試檔案） | — |
| `tests/auth.test.js` | 註冊、登入、重複 email、個人資料 | 無（種子資料由 `database.js` 初始化時建立） |
| `tests/products.test.js` | 商品列表、分頁、詳情、404 | 依賴種子商品存在 |
| `tests/cart.test.js` | 加入購物車、查看、更新數量、刪除、訪客 vs 登入 | 依賴商品存在 + 使用者認證 |
| `tests/cartErrors.test.js` | 購物車認證、欄位、庫存與跨訪客操作錯誤（401／400／404），寫入遭拒後兩位訪客的購物車維持原狀 | 種子商品庫存至少 2，每個案例使用兩個獨立訪客 session，其中一人預先加入 2 件商品 |
| `tests/orders.test.js` | 建立訂單、空購物車、認證要求、訂單列表、詳情、付款 | `beforeAll` 自建購物車品項 |
| `tests/ordersErrors.test.js` | 建立訂單缺少收件欄位、Email 格式錯誤、購物車數量超過庫存（400），遭拒後購物車、訂單與庫存維持原狀；查看他人訂單（404）、訂單列表只含自己的訂單 | `beforeAll` 自建商品（庫存 3）、兩位使用者與其中一人的訂單 |
| `tests/ecpayPayment.test.js` | 綠界付款嘗試 `POST /api/orders/:id/payment-attempt`：換號（MerchantTradeNo 不重複、check-payment 由新到舊查至原始編號）、未登入 401／他人訂單 404／舊公開路由不再換號、目前編號已付款不換號（409）、`10200047`／`10200095` 照常換號、查詢失敗／未簽章錯誤回應／缺 TradeStatus／未知代碼／他筆交易回應時不換號（503）、併發兩請求只有一個取得新編號、查詢期間已付款不回傳表單參數、查到原始編號的查詢順序、第 99 次後回 400 但仍可偵測已付款、較早編號查詢失敗或回非預期代碼時不換號、已存編號序號非數字時不換號（503）、較早編號在換號後才付款時付款嘗試（409）與 check-payment 皆標記 paid 並記錄該編號；回應被竄改或挪用他筆交易時 check-payment 回 500、付款嘗試回 503 且皆不標記 paid（stub 全域 `fetch` 回傳已簽章回應，不連綠界）；另以綠界 staging 真實回應原文（含 ItemName 帶 `+`、`%` 的交易、從未送出編號的 `10200047`）驗證解析與簽章算法相容 | 依賴商品存在 + 使用者認證 |
| `tests/adminProducts.test.js` | 後台商品列表、新增、更新、刪除、權限檢查；新增／更新欄位驗證失敗（400）、更新／刪除不存在的商品（404）、刪除 pending 訂單或購物車中的商品（409） | 依賴 admin 帳號；錯誤回應測試於 `beforeAll` 自建商品 |
| `tests/adminOrders.test.js` | 後台訂單列表、詳情、狀態篩選、權限檢查（未登入 401、一般使用者 403）；詳情查無訂單（404）、分頁與超出範圍的 `page`／`limit`、未知 `status` 不篩選 | `beforeAll` 自建訂單（含一筆已付款）+ admin 帳號 |

## 執行順序

Vitest 依預設 include 自動收集 `*.test.js`，檔案順序不固定。各檔有獨立的 `:memory:` DB，順序不影響結果。

**為何要循序執行**：`fileParallelism: false` 使測試檔案逐一執行。由於 `DB_PATH=:memory:` 且 Vitest 預設 forks pool 每個測試檔各跑一個 process，各檔拿到獨立、剛建表並植入種子資料的 DB，檔案之間不共享資料；各檔所需的購物車、訂單等前置資料皆於自身 `beforeAll` 建立。

## 輔助函式說明

**檔案**：`tests/setup.js`

### `getAdminToken()`

```javascript
async function getAdminToken()
```

- **用途**：以種子管理員帳號（`admin@hexschool.com` / `12345678`）登入，回傳 JWT token
- **回傳**：`string`（JWT token）
- **使用場景**：所有需要 admin 權限的測試

### `registerUser(overrides?)`

```javascript
async function registerUser(overrides = {})
```

- **用途**：註冊新測試使用者並回傳認證資訊
- **參數**：
  - `overrides.email`：自訂 email（預設：`test-{timestamp}-{random}@example.com`）
  - `overrides.password`：自訂密碼（預設：`password123`）
  - `overrides.name`：自訂名稱（預設：`測試使用者`）
- **回傳**：`{ token: string, user: { id, email, name, role } }`
- **使用場景**：需要一般使用者 token 的測試

### 共用匯出

```javascript
module.exports = { app: server, request, getAdminToken, registerUser };
```

- `app`：包住 `../app` 的 HTTP server，每個測試檔各自在 `beforeAll` 綁定 `127.0.0.1` 的臨時埠，`afterAll` 關閉
- `request`：supertest 函式，以 `request(app)` 使用

## 撰寫新測試的步驟

### 1. 建立測試檔案

在 `tests/` 下建立 `yourFeature.test.js`：

```javascript
const { app, request, getAdminToken, registerUser } = require('./setup');

describe('Your Feature', () => {
  let token;
  let adminToken;

  beforeAll(async () => {
    // 取得測試用 token
    const { token: userToken } = await registerUser();
    token = userToken;
    adminToken = await getAdminToken();
  });

  describe('GET /api/your-endpoint', () => {
    it('should return data successfully', async () => {
      const res = await request(app)
        .get('/api/your-endpoint')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toBeDefined();
      expect(res.body.error).toBeNull();
    });

    it('should return 401 without token', async () => {
      const res = await request(app)
        .get('/api/your-endpoint');

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('UNAUTHORIZED');
    });
  });
});
```

### 2. 新測試檔無需登錄

Vitest 依預設 include 自動收集 `*.test.js`，新檔案無需登錄。各檔有獨立的 `:memory:` DB，前置資料在同檔 `beforeAll` 建立，勿依賴其他檔案的資料。

### 3. 測試模式

```javascript
// 測試成功案例
it('should create resource', async () => {
  const res = await request(app)
    .post('/api/resource')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'test', value: 123 });

  expect(res.status).toBe(201);
  expect(res.body.data.name).toBe('test');
});

// 測試驗證錯誤
it('should return 400 for missing fields', async () => {
  const res = await request(app)
    .post('/api/resource')
    .set('Authorization', `Bearer ${token}`)
    .send({});

  expect(res.status).toBe(400);
  expect(res.body.error).toBe('VALIDATION_ERROR');
});

// 測試權限
it('should return 403 for non-admin', async () => {
  const res = await request(app)
    .get('/api/admin/resource')
    .set('Authorization', `Bearer ${token}`);  // 一般使用者

  expect(res.status).toBe(403);
  expect(res.body.error).toBe('FORBIDDEN');
});

// 測試訪客模式（X-Session-Id）
it('should work with session ID', async () => {
  const sessionId = 'test-session-' + Date.now();
  const res = await request(app)
    .get('/api/cart')
    .set('X-Session-Id', sessionId);

  expect(res.status).toBe(200);
});
```

## 常見陷阱

### 1. 跨檔資料依賴

各測試檔的 DB 彼此獨立，無法依賴其他檔案建立的資料。新測試需要的使用者、購物車、訂單等前置資料，應在同檔的 `beforeAll` 自行建立。

### 2. 同檔內共用資料庫狀態

同一測試檔內的測試共用同一個 in-memory DB，前面測試寫入的資料（例如扣減的庫存）會影響同檔後續測試。設計測試時應考慮：
- 使用唯一的 email/名稱，避免衝突
- `registerUser()` 已自動生成唯一 email（含 timestamp + random）

### 3. bcrypt 速度

測試環境下 `NODE_ENV=test` 會將 bcrypt salt rounds 降至 1，加速密碼雜湊。若未設定 `NODE_ENV=test`，每次註冊/登入會使用 10 rounds，顯著拖慢測試速度。

> **注意**：seed admin 的 bcrypt rounds 取決於 `database.js` 首次執行時的 `NODE_ENV`。但 `authRoutes.js` 中的 `register` 端點固定使用 `bcrypt.hashSync(password, 10)`（寫死 10 rounds），不受 NODE_ENV 影響。

### 4. hookTimeout 設定

`hookTimeout: 10000`（10 秒）。若 `beforeAll` 中需要多次 HTTP 請求（如註冊 + 登入 + 加入購物車），應注意是否超時。

### 5. 資料清理非必要

除 `orders.test.js` 運費測試的 `afterAll` 外，測試未實作資料清理，也不需要：in-memory DB 隨測試 process 結束而消失，每次執行都從種子資料重新開始，不會累積到開發用的 `database.sqlite`（先前共用該檔時，重複執行會耗盡種子商品庫存而連鎖失敗）。

### 6. 測試伺服器與埠號

`request(app)` 的 `app` 來自 `tests/setup.js`，是已綁定 `127.0.0.1` 臨時埠的 HTTP server：
- 埠號由系統分配，不需要自行指定
- 不要把 `../app` 直接傳給 `request()`：supertest 會改在萬用位址另開臨時埠，本機其他程式占用 `127.0.0.1` 的同一個埠時，請求會送到那個程式，測試因此隨機失敗
- 請求要在 hook 或測試內發送，不要在檔案頂層或 `describe` 本體直接發送：server 到 `beforeAll` 才開始監聽
- 不會觸發 `server.js` 中的 `app.listen()`
- `database.js` 在 `require('../app')` 時即初始化（建表 + 種子資料）；路徑取自 `DB_PATH` 環境變數，未設定時為專案根目錄的 `database.sqlite`
