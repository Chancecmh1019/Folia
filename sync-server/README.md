# Folia Sync Server

這是 Folia 的官方同步服務端實現。本服務以“多端同構”為目標設計，底層邏輯完全一致。

目前支援三種部署方案，您可以根據自己的需求任選其一：
- **Cloudflare D1 / Workers 部署 (推荐)**: 免費、免運維、高可用，依託 Cloudflare 全球邊緣網路。
- **Docker 部署**: 適合有自己伺服器或 VPS 的使用者，一鍵啟動，開箱即用。
- **自托管部署 (Node.js)**: 使用 SQLite，适合在本地或不方便使用 Docker 的環境執行。

## 🔐 Token 指南

無論您採用哪種部署方案，本服務都依賴以下兩種 Token 進行安全驗證。在開始前，請先了解它們的用途：

> [!IMPORTANT]  
> 強烈建議在部署完成後，將您生成的 Token **妥善儲存在密碼管理器中**。特別是對於 Cloudflare 部署，部署后的 Token 是加密狀態，無法回讀。

| Token | 用途 | 是否必填 | 推薦長度 | 忘記了怎麼辦 |
| --- | --- | --- | --- | --- |
| `SYNC_TOKEN` | 用於客戶端鑑權。Folia 客戶端必須擁有此 Token 才能讀取和覆蓋同步資料。 | **必填** | 8 ~ 32 位隨機字元 | 重新生成並覆蓋環境變數 |
| `DASHBOARD_TOKEN` | 用於在瀏覽器中檢視服務狀態和資料庫統計（防掃描的隱藏看板）。 | 選填 | 16 位以上的隨機字元 | 重新生成並覆蓋環境變數 |

### 如何生成高強度 Token？

您可以使用以下任意一種快速生成的方式：

**方法 1：瀏覽器控制台 (最簡單)**
按 `F12` 開啟瀏覽器控制台 (Console)，輸入並執行：
```javascript
crypto.randomUUID()
```

**方法 2：Node.js 終端**
在終端中執行：
```bash
node -e "console.log(crypto.randomBytes(16).toString('hex'))"
```

**方法 3：OpenSSL (Linux/macOS 終端)**
在終端中執行：
```bash
openssl rand -hex 16
```

> [!WARNING]  
> 為防止被掃描器字典爆破，服務端**強制要求 `SYNC_TOKEN` 的長度必須大於等於 8 位**，否則服務將拒絕啟動（或持續報錯）。
> 對於暴露在公網的服務，強烈建議在邊緣層（如 Cloudflare WAF 或 Nginx）配置 **Rate Limiting (頻率限制)** 防範高頻猜測攻擊。

---

## 方案一：Cloudflare Workers 部署 (推荐)

零成本、免伺服器的 Serverless 部署。當前儲存庫已經提供安裝指令碼，可以自動完成 D1 建立、`wrangler.local.toml` 生成、Secret 注入和最終部署，推薦優先使用指令碼。

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/chthollyphile/folia-major/tree/main/sync-server)

> [!WARNING]
> 一鍵部署按鈕可能無法自動完成 D1 資料庫的繫結與 Token 注入。如果使用一鍵部署按鈕，您需要**在部署后**前往 Cloudflare 控制台手動建立 D1 資料庫、重新配置繫結變數，並設定 `SYNC_TOKEN` 環境變數。因此，**更推薦使用下方的安裝指令碼**。

### 前置要求
- 註冊 Cloudflare 帳號
- 本機可用 Node.js 24 或更高版本以及 `npm`

### 1. 執行安裝指令碼

進入 `sync-server` 目錄後，根據您的系統執行：

```bash
cd sync-server
```

Linux / macOS / WSL / Git Bash:

```bash
bash ./install.sh
```

Windows PowerShell / PowerShell 7:

```powershell
.\install.ps1
```

如果遇到執行策略攔截，可以改用：

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

指令碼啟動後都會顯示部署選單：

```text
1) Node (PM2)
2) Docker
3) Cloudflare Workers
```

輸入 `3`，進入 Workers 部署流程。

### 2. 按提示完成 Cloudflare 部署

指令碼會自動執行以下步驟：

- 安裝專案依賴
- 呼叫 `npx wrangler d1 create folia-sync -c wrangler.toml` 建立 D1 資料庫
- 如果資料庫已存在，則自動查詢已有資料庫 ID
- 基于 `wrangler.toml` 生成 `wrangler.local.toml`
- 將真實的 `database_id` 寫入 `wrangler.local.toml`
- 提示您輸入 `SYNC_TOKEN`
- 自動生成 `DASHBOARD_TOKEN`
- 通過 `wrangler secret put` 將兩個 Token 注入 Cloudflare
- 執行 `npm run deploy:cf -- --config wrangler.local.toml` 完成釋出

> [!NOTE]
> 首次執行時，Wrangler 可能會要求您在瀏覽器中登入 Cloudflare 並授權，這是正常現象。

### 3. 儲存部署結果

指令碼部署完成後會輸出：

- Worker 的訪問域名
- 自動生成的 `DASHBOARD_TOKEN`
- 看板訪問連結格式 `https://<您的Worker域名>/?token=<DASHBOARD_TOKEN>`

其中 `DASHBOARD_TOKEN` 只會在部署時明文顯示一次，務必立即儲存。

### 4. 指令碼生成的本地檔案

指令碼會在當前目錄生成 `wrangler.local.toml`，用於儲存當前環境對應的 D1 配置。

- 這個檔案已經被 `.gitignore` 忽略
- 不要把它提交到儲存庫
- 如果您後續需要重新部署，可以繼續複用這個檔案

### 手動部署說明

如果您不想使用安裝指令碼，也可以按下面的步驟手動部署。

#### 1. 安裝依賴並登入 Cloudflare

```bash
cd sync-server
npm install
npx wrangler login
```

首次登入時，Wrangler 會拉起瀏覽器完成授權。

#### 2. 建立 D1 資料庫

```bash
npx wrangler d1 create folia-sync -c wrangler.toml
```

命令成功後，記下輸出中的 `database_id`。

如果您已經建立過同名資料庫，可以改用下面的命令檢視列表：

```bash
npx wrangler d1 list
```

#### 3. 生成本地部署配置

複製模板檔案：

```bash
cp wrangler.toml wrangler.local.toml
```

然後開啟 `wrangler.local.toml`，把下面這一項：

```toml
database_id = "replace-with-your-d1-database-id"
```

替換成您剛才拿到的真實 `database_id`。

#### 4. 注入 Cloudflare Secrets

先準備兩個 Token：

- `SYNC_TOKEN`：必填，至少 8 位
- `DASHBOARD_TOKEN`：建議自行生成一個 16 位以上隨機字串

然後執行：

```bash
npx wrangler secret put SYNC_TOKEN --config wrangler.local.toml
npx wrangler secret put DASHBOARD_TOKEN --config wrangler.local.toml
```

命令執行後，終端會提示您分別輸入對應的 Token 值。

#### 5. 部署到 Workers

```bash
npm run deploy:cf -- --config wrangler.local.toml
```

部署成功后，Wrangler 會輸出您的 Worker 域名。此時可以使用下面的格式訪問隱藏看板：

```text
https://<您的Worker域名>/?token=<DASHBOARD_TOKEN>
```

#### 6. 後續更新部署

如果只是更新程式碼，通常不需要重新建立 D1，也不需要重新設定 Secret，直接重新執行：

```bash
npm run deploy:cf -- --config wrangler.local.toml
```

---

## 方案二：Docker 部署

Docker 資產已統一遷移到儲存庫的 `deploy/docker` 目錄。完整 Web 堆疊與 HTTPS 說明見 [`deploy/docker/README.md`](../deploy/docker/README.md)；這裡只保留 Sync Server 單獨建置方式。

### 1. 準備配置

進入 Sync Server 目錄並建立 `.env`：

```bash
cd sync-server
touch .env
```

在同級目錄下新建 `.env` 文件，配置 Token：

```env
# 必填：客戶端鑑權 Token (至少 8 位)
SYNC_TOKEN="您的_SYNC_TOKEN"

# 選填：網頁看板訪問 Token (至少 16 位)
DASHBOARD_TOKEN="您的_DASHBOARD_TOKEN"
```

### 2. 從儲存庫根目錄啟動服務

```bash
cd ..
docker compose -f deploy/docker/compose.sync.yaml up -d --build
```
啟動後，服務監聽容器內的 `3000` 埠，並對映到宿主機的 `13000` 埠；資料庫檔案持久化在 `sync-server/data/folia-sync.db`。

---

## 方案三：Node.js 自托管部署

使用 Node.js 執行，底層使用 `better-sqlite3`。

### 前置要求
- Node.js >= 24（與根專案和 `sync-server/package.json` 的 engine 一致）
- npm / pnpm

### 1. 配置環境變數

在 `sync-server` 目錄下建立一個 `.env` 檔案，填入您的 Token 和配置：

```env
# 必填：客戶端同步金鑰（最少 8 位）
SYNC_TOKEN="您的_SYNC_TOKEN"

# 選填：網頁看板的訪問金鑰
DASHBOARD_TOKEN="您的_DASHBOARD_TOKEN"

# 選填：服務執行埠（預設 3000）
PORT=3000

# 選填：SQLite 資料庫儲存路徑（預設在當前目錄生成 folia-sync.db）
DB_PATH="./folia-sync.db"
```

### 2. 安裝並啟動

```bash
cd sync-server
npm install
npm run start:node
```

您可以使用 PM2 或 Docker 來進行持久化管理。

---

## 客戶端接入與 API

Folia 客戶端的“儲存設定”使用 `workerBaseUrl` 和 `SYNC_TOKEN` 連線服務端。地址填寫服務根地址，例如：

```text
https://folia-sync.example.workers.dev
http://127.0.0.1:13000
```

`SYNC_TOKEN` 通過 `Authorization: Bearer <SYNC_TOKEN>` 傳送。除 `GET /health` 外，API 均需要鑑權；根路徑 `/?token=<DASHBOARD_TOKEN>` 是唯讀網頁看板，不是客戶端 API。

當前 API：

| 方法 | 路徑 | 用途 |
| --- | --- | --- |
| `GET` | `/health` | 連通性和 schema 版本檢查 |
| `GET` | `/state` | 讀取設定/主題更新時間和主題數量 |
| `GET` / `PUT` | `/settings` | 讀取或按時間戳更新視覺設定快照 |
| `GET` | `/themes/manifest` | 讀取 256 個主題 bucket 摘要 |
| `POST` | `/themes/get` | 按穩定 fingerprint 讀取主題 |
| `POST` | `/themes/put` | 批次寫入主題，舊時間戳不會覆蓋新記錄 |
| `POST` | `/themes/bucket` | 按 bucket 拉取主題，用於增量同步 |
| `POST` | `/themes/list` | 分頁讀取完整主題庫，用於匯出 |

客戶端是本地優先的：AI 主題和主題同步 registry 儲存在本機 IndexedDB，啟動時會自動做主題同步；視覺設定的拉取/推送、完整 sync library 的 zip 匯入匯出由儲存設定頁面或命令面板觸發。主題 registry 從舊 localStorage 遷移到 IndexedDB 時會執行一次性相容遷移。

服務端實現位於 `src/app.ts`，Node 入口位于 `src/node.ts`，Cloudflare 入口位于 `src/cloudflare.ts`；`src/d1-emulator.ts` 為 Node 環境提供 D1 相容實現。三種部署方式共用同一套路由和 D1/SQLite 相容的資料訪問模型。Cloudflare 配置模板是 `wrangler.toml`，安裝指令碼生成的 `wrangler.local.toml` 不應提交。

實現定位：

- `src/app.ts`：Hono 路由、Bearer/dashboard 鑑權、schema 版本、設定和主題同步 API。
- `src/node.ts`：Node server 與 SQLite 啟動入口。
- `src/cloudflare.ts`：Worker/D1 适配入口。
- `src/d1-emulator.ts`：本地 Node 對 D1 風格儲存的相容層。
- `install.sh` / `install.ps1`：Node、Docker、Cloudflare 三種部署選單。

當前協議約束：schema version 為 `1`，主題 manifest 固定為 `256` 個 bucket；主題批次寫入上限為 `500`，bucket 請求最多 `32` 個，完整主題 list 最多 `1000` 條。修改這些限制或路由時必須同步客戶端 `src/services/sync/*` 和本 README。

---

## 🖥 網頁看板與跨端配置

如果您在部署時配置了 `DASHBOARD_TOKEN`，您可以通過瀏覽器訪問隱藏看板：

**訪問地址**: `http://您的服務域名/?token=您的_DASHBOARD_TOKEN`

如果 Token 正確，您將看到一個極簡的狀態看板，展示當前資料庫中儲存的主題數量和最近更新時間。此頁面僅作資訊展示，無任何敏感互動。
