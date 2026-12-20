# 部署 QQ 音樂服務

這篇指南會帶您為 Folia Web 版啟用 QQ 音樂，包括登入、歌單、收藏專輯、我喜歡、播放，電臺頁的每日推薦、私人 FM 和推薦歌單，以及探索頁、音樂雲盤和會員等級。

桌面版已經內建 QQ 音樂服務，不需要按照本文額外部署。本文主要面向 Cloudflare、Docker 和裸 Node.js 使用者。

## 先說結論

QQ 音樂提供三種掃碼登入方式：微信掃碼、QQ 掃碼（用手機 QQ 掃）和 QQ 音樂 App 掃碼（用 QQ 音樂 App 的掃一掃，App 登的是 QQ 還是微信帳號都行）。不同平臺支援的登入方式如下：

| 部署方式 | 微信掃碼 | QQ 掃碼 | QQ 音樂 App 掃碼 | 登入態儲存方式 | 適合場景 |
| --- | --- | --- | --- | --- | --- |
| Cloudflare（預設） | 支持 | 支援（網頁登入） | 不支持 | 加密令牌 | 已經使用 Cloudflare 的使用者 |
| Cloudflare + Durable Object | 支持 | 支持 | 支持 | 加密令牌 | 希望 Web 版支援全部掃碼方式 |
| Docker / Node.js | 支持 | 支持 | 支持 | 服務端會話，可選加密檔案持久化 | VPS、NAS 或長期自託管 |
| Electron 桌面版 | 支持 | 支持 | 支持 | 系統安全儲存 | 無需自行部署 |

Docker、Node.js 和桌面版的后端有 QQ 音樂 App 掃碼時（3.3.2 或更高版本），Folia 只給這一種：開啟登入就直接顯示二維碼，用手機 QQ、微信、QQ 音樂 App 哪個掃都能登入，不用先選。後端低於 3.3.2 時照舊讓您選 QQ 掃碼或微信掃碼。Cloudflare 這類 serverless 部署照舊按支援的方式讓您選。

> [!IMPORTANT]
> 未啟用 Durable Object 時不支援 QQ 音樂 App 掃碼是平臺能力限制，不是配置錯誤：它需要在二維碼有效期內一直保持 MQTT WebSocket，須使用 Durable Object 維持連線。未啟用 Durable Object 的 Cloudflare 上，QQ 掃碼改走 QQ 互聯的網頁登入（和 QQ 音樂官網的「QQ 登入」是同一套），需要 `@yakult-green-tea/qq-music-api` 3.3.3 或更高版本，細節見下面的 [Serverless 上的掃碼登入](#serverless-上的掃碼登入)。

## 開始前準備

請先準備：

- 一個 GitHub 帳號；
- 目標平臺帳號，例如 Cloudflare；
- 一段只儲存在服務端的隨機金鑰 `QQ_SESSION_SECRET`；
- 如果要在 預設的 Cloudflare 上使用 QQ 掃碼登入，Folia 必須使用包含 `@yakult-green-tea/qq-music-api` 3.3.3 或更高版本的程式碼；用 Durable Object 的 Cloudflare 需要 3.1.0 或更高版本。

可以任選一種方式生成金鑰：

```bash
openssl rand -base64 32
```

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

> [!WARNING]
> `QQ_SESSION_SECRET` 不要加 `VITE_` 字首，不要寫進儲存庫、截圖、建置日誌或映象。帶 `VITE_` 字首的變數會被編進前端資源。

## 先認識三個配置項

| 配置項 | 用途 | 是否必需 |
| --- | --- | --- |
| `VITE_QQ_API_BASE` | Folia 前端請求 QQ 音樂 API 的地址 | Web 版需要 |
| `QQ_SESSION_SECRET` | 加密 serverless 登入態；也是常駐服務啟用登入態檔案時的金鑰 | 使用內建 serverless 或持久化登入態時需要 |
| `QQ_SESSION_SECRET_PREVIOUS` | 輪換金鑰時臨時驗證舊令牌，避免所有使用者同時退出 | 可選 |

使用 Folia 內建的 Cloudflare 介面時，`VITE_QQ_API_BASE` 固定填寫：

```env
VITE_QQ_API_BASE=/api/qq
```

如果 QQ 音樂 API 是單獨部署的常駐服務，則填寫完整地址，例如：

```env
VITE_QQ_API_BASE=https://qq-api.example.com
```

## 部署到 Cloudflare

Cloudflare 預設提供微信掃碼和 QQ 掃碼（網頁登入）。需要增加 QQ 音樂 App 掃碼時，再啟用 Durable Object。

### 方式 A：一鍵部署

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/chthollyphile/folia-major)

部署完成后，在 Worker 的變數和金鑰設定中新增：

```env
VITE_QQ_API_BASE=/api/qq
QQ_SESSION_SECRET=REPLACE_WITH_YOUR_OWN_SECRET
```

`VITE_QQ_API_BASE` 是建置時變數，修改後必須重新建置並部署。`QQ_SESSION_SECRET` 應儲存為 Secret。

### 方式 B：使用 Wrangler 手動部署

先克隆並安裝依賴：

```bash
git clone https://github.com/chthollyphile/folia-major.git
cd folia-major
npm install
```

PowerShell：

```powershell
$env:VITE_QQ_API_BASE='/api/qq'
npm run build
npx wrangler deploy
npx wrangler secret put QQ_SESSION_SECRET
npx wrangler deploy
```

macOS / Linux：

```bash
VITE_QQ_API_BASE=/api/qq npm run build
npx wrangler deploy
npx wrangler secret put QQ_SESSION_SECRET
npx wrangler deploy
```

Wrangler 會要求您輸入 Secret。不要把金鑰直接寫在命令引數裡。

部署後開啟：

```text
https://您的-worker.workers.dev/api/qq/login/channels
```

預設應返回 `qq` 和 `wechat`。

> [!NOTE]
> 新建 Worker 后，正式 `workers.dev` 域名可能比 Deployment Preview 晚幾分鐘生效。若 Preview 正常、正式域名暫時返回 Cloudflare 1042，不要反覆重建 Worker；先等待域名傳播，再用同一版本複查。

## Cloudflare 啟用 QQ 音樂 App 掃碼登入

QQ 音樂 App 掃碼需要 Durable Object 在二維碼有效期內持有 MQTT WebSocket。啟用後 QQ 掃碼也改走這條連線，不再用網頁登入。該功能不會長期儲存帳號憑證，二維碼取消、成功或過期時都會關閉連線。

開啟儲存庫根目錄的 `wrangler.jsonc`，在頂層加入：

```jsonc
"durable_objects": {
  "bindings": [
    { "name": "QQ_QR_CHANNEL", "class_name": "QqQrChannel" }
  ]
},
"migrations": [
  { "tag": "v1", "new_sqlite_classes": ["QqQrChannel"] }
]
```

然後重新建置並部署：

```powershell
$env:VITE_QQ_API_BASE='/api/qq'
npm run build
npx wrangler deploy
```

再次請求：

```text
https://您的-worker.workers.dev/api/qq/login/channels
```

期望 `channels` 變為：

```json
["qq","wechat","qqmusic"]
```

Folia 會自動顯示 QQ、微信和 QQ 音樂 App 三個選項，不需要修改前端程式碼。

> [!IMPORTANT]
> 繫結名必須是 `QQ_QR_CHANNEL`，類名必須是 `QqQrChannel`。儲存庫預設的 `wrangler.jsonc` 刻意不包含這兩段，以免所有一鍵部署使用者都自動建立有黏性的 Durable Object migration。

### Durable Object 成本說明

QQ 二維碼最多存活約 3 分鐘。出向 WebSocket 期間 Durable Object 不能休眠，因此會按線上時間計費；個人偶爾登入通常影響很小。關閉登入彈窗時，前端會呼叫取消介面並立即釋放連線。

如果要退回預設的登入方式（微信掃碼和網頁登入的 QQ 掃碼），移除 `QQ_QR_CHANNEL` 的 `durable_objects.bindings` 後重新部署即可。已經執行過的 migration 屬於部署歷史，不要重寫或複用它的 tag；失去 binding 后 Durable Object 不再收到請求，也不會繼續維持 MQTT 連線。`QQ_SESSION_SECRET` 和其他 QQ API 路由不需要改動。

## Serverless 上的掃碼登入

這一節說的是 未啟用 Durable Object 的 Cloudflare。

**QQ 掃碼走網頁登入。** 這兩個平臺撐不住長連線，所以 QQ 掃碼改走 QQ 互聯的網頁登入，不需要另外配儲存。用起來和桌面版有幾點不同：

- 二維碼大約 120 秒就失效（桌面版、Docker 是 180 秒），過期後重新整理二維碼再掃就好。
- 手機上確認之後，後端要多跑幾步換登入憑證，這一次會慢一些，最多 15 秒；沒換完會提示失敗，重新掃一次即可。
- 這是相容做法：QQ 改了網頁登入流程，或者 QQ 攔下部署平臺機房發出的請求時，可能會失敗。想要最穩定的 QQ 掃碼，就用 Docker、Node 或桌面版。

**每個新部署對 QQ 來說都是一臺新裝置。** Serverless 沒有裝置檔案，裝置身份是從 `QQ_SESSION_SECRET` 推匯出來的：換一個部署、或者換了金鑰，就算一臺新裝置。帳號的登入裝置滿了的話，第一次掃碼會提示裝置超限，先到 QQ 音樂 App「設定」最下面的「裝置管理」移除不用的裝置再掃。所以金鑰定下來以後別隨便換。

**登入能保持多久。** Serverless 的登入態裝在加密令牌裡，跟著 QQ 給的憑證壽命走，目前大約 3 天。后端 3.3.2 起有續期介面 `POST /api/qq/login/refresh`：Folia 網頁版確認登入還在之後會問一次，之後開著時每小時問一次；離到期不到 6 小時時，後端才換一個新令牌，Folia 存下來接著用。所以只有在快到期的最後幾個小時裡開著 Folia 網頁版，登入才會續上，續上之後又能用大約 3 天；從第一次掃碼算起最多 30 天，之後要重新掃碼。那幾個小時裡沒有開著 Folia，或者后端低于 3.3.2，大約 3 天就要重掃。

## 方案三：Docker Compose

Folia 的完整 Docker 堆疊已經包含 `qq-api`，不需要單獨安裝 npm 包：

```bash
cd deploy/docker
cp .env.example .env
docker compose up -d --wait
docker compose ps qq-api
```

外部驗證：

```bash
curl http://localhost:18080/qq/login/status
```

Docker / NAS、HTTPS、反向代理和本地映象驗證見 [Docker 全棧部署文件](../deploy/docker/README.md)。QQ 服務的卷、環境變數和獨立映象說明見 [QQ API 容器文件](../deploy/docker/qq-api/README.md)。

## 方案四：裸 Node.js

需要 Node.js 20 或更高版本：

```bash
mkdir qq-api
cd qq-api
npm init -y
npm install @yakult-green-tea/qq-music-api@3.3.9
```

macOS / Linux：

```bash
PORT=3200 \
QQ_AUTH_STATE_PATH=./.auth-state/qq-device.json \
QQ_AUTH_SESSION_PATH=./.auth-state/qq-session.enc \
QQ_SESSION_SECRET=REPLACE_WITH_YOUR_OWN_SECRET \
node node_modules/@yakult-green-tea/qq-music-api/dist/src/app.js
```

PowerShell：

```powershell
$env:PORT='3200'
$env:QQ_AUTH_STATE_PATH='./.auth-state/qq-device.json'
$env:QQ_AUTH_SESSION_PATH='./.auth-state/qq-session.enc'
$env:QQ_SESSION_SECRET=REPLACE_WITH_YOUR_OWN_SECRET
node .\node_modules\@yakult-green-tea\qq-music-api\dist\src\app.js
```

然后在 Folia 的建置環境中設定：

```env
VITE_QQ_API_BASE=https://您的-qq-api-域名
```

常駐 Node 服務支援 QQ 掃碼、微信掃碼和 QQ 音樂 App 掃碼；後端 3.3.2 起，Folia 只顯示 QQ 音樂 App 掃碼的二維碼，手機 QQ、微信、QQ 音樂 App 都能掃。`QQ_AUTH_STATE_PATH` 儲存非憑證的裝置標識；`QQ_AUTH_SESSION_PATH` 保存使用 `QQ_SESSION_SECRET` 加密後的登入態。不要讓多個例項共用同一份狀態檔案。

Folia 的每日推荐、私人 FM、推薦歌單、往自建歌單加歌刪歌和收藏歌單用到 3.3.0 新增的介面，紅心和收藏專輯用到 3.3.1 新增的接口。Folia 現在鎖定 3.3.9，自行部署的舊服務請升級到這個版本或更高。3.3.9 修復中國大陸網路下部分公開歌單的 `0/4000` 讀取失敗，補上播放數，併為帶下架特徵的歌查詢其他版本。3.3.6 起提供獨立的私人 FM、每日推薦歷史、歌曲不喜歡、探索頁首頁 feed 和聽歌排行。3.3.0 起常駐服務會在登入憑證到期前自動續期，不用再隔幾天重新掃碼；Cloudflare 這類 serverless 部署從 3.3.2 起由開著的 Folia 網頁版在快到期時續期，最多 30 天（見 [Serverless 上的掃碼登入](#serverless-上的掃碼登入)）。

探索頁、音樂雲盤和會員等級用到 3.3.3 才齊的介面（`/recommend/radar`、`/recommend/toplists`、`/recommend/new-albums`、`/song/similar`、`/user/cloud` 等）。后端低于 3.3.3 時，探索頁讀不出 QQ 的內容，歌單裡沒有音樂雲盤，會員帳號不顯示皇冠，其他功能照舊。

## 部署后接入 Folia

1. 開啟 Folia。
2. 切換到 QQ 音樂音源。
3. 點選連線帳號。
4. 掃碼登入。Docker、Node.js 和桌面版直接顯示 QQ 音樂 App 掃碼的二維碼，用手機 QQ、微信或 QQ 音樂 App 掃都行；serverless 部署按平臺能力選擇 QQ 掃碼、微信掃碼或 QQ 音樂 App 掃碼（後端只提供一種時不顯示選擇）。
5. 登入後確認歌單、收藏專輯、我喜歡和播放功能，再到電臺頁確認每日推薦、私人 FM 和推薦歌單。

建議同時檢查 API：

```text
GET /api/qq/login/channels
GET /api/qq/login/status
GET /api/qq/getSongInfo/0039MnYb0qxYhV
```

前兩條用於確認通道和登入服務；歌曲詳情用於確認匿名曲庫路由沒有被登入配置拖垮。

## 掃碼失敗診斷

QQ 掃碼失敗後，登入介面與其它平臺一樣在二維碼旁邊給出失敗幫助：先是兩條簡單辦法（重啟 Folia 再掃碼；換個網路，例如手機熱點，再重啟 Folia），然後是自動檢查（本地服務、憑據儲存、DNS、IPv4 / IPv6 的 TCP 與 TLS 握手、HTTPS、代理、系統時間）的一句結論與逐項結果，最後才是收起的「還是不行？」——展開後有「複製診斷」「意見回饋」（TUI 登入框裡排在最後，F4 複製）。在手機上取消不跑自檢、不給這塊幫助。

后端 3.3.3 起會在認得出原因的失敗裡帶上 `failureHint`：登入太頻繁時按「稍後再試」處理；被拒絕時，狀態行顯示平臺拒絕並引用後端給的原話；帳號被封、暫時受限或繫結有問題時，狀態行顯示平臺拒絕，再說明是哪一種：被封的無法登入，受限的暫時不能登入，繫結有問題的要到 QQ 音樂 App 裡檢查帳號繫結；用 QQ 音樂 App 掃了 QQ 掃碼的二維碼時，狀態行說掃碼用的 App 不對，並提示改選「QQ 音樂 App 掃碼」（部署沒有這種方式時，提示用手機 QQ 掃）。QQ 音樂 App 掃碼的二維碼三種 App 都能掃，那邊就算後端這樣說也不提示掃錯 App，按普通的失敗處理。

帳號的登入裝置數已達上限（憑據交換返回 `20279`）時，登入視窗直接說明裝置超限，下面一行告訴使用者去哪裡清：開啟 QQ 音樂 App，進入「設定」，滑到最下面點「裝置管理」，移除不用的裝置後再掃碼；自動檢查照常跑。微信通道的 `20279` 直接出現在響應的 `upstreamCode` 上（3.3.0 起還有 `upstreamErrorKey: auth.device-limit`）；QQ 掃碼和 QQ 音樂 App 掃碼交換失敗後，後端會用 MQTT 憑據再驗一次，頂層只剩驗證那一步的碼，3.3.0 起被蓋掉的換憑證結果放在 `primaryFailure` 裡，網頁版和桌面版都能認出來。後端低於 3.3.0 時，只有桌面版能從主程序記下的本輪 `qq-auth.upstream-result` 裡認出來，網頁版仍按普通失敗處理，以排錯表為準。

報告分三段：本輪掃碼的時間線（每一步的錯誤原文、HTTP 狀態、後端原始響應，包括 `failureStage`、`failureReason`、`upstreamCode`、`retryAfterMs`、`lastFailure`、`upstreamErrorKey`、`failureHint`、`primaryFailure` 等欄位，後端新增的類別也原樣保留）、自檢結果、`qq details`。`qq details` 來自主程序：應用與系統環境、憑據加密後端（Linux 上為 `basic_text` 時 QQ 登入態無法儲存，自檢會直接給出這個結論）、QQ 本地服務的狀態與拉起步驟、包內掃碼服務的原始失敗（掛在 `failSession` / `failBootstrap` 上的鉤子記下的錯誤名、原文、錯誤碼、上游 HTTP 狀態與棧頂幾行）、`qq-auth.*` 事件、上游連線記錄（`u.y.qq.com`、`mu.y.qq.com` 的 MQTT 等，含連上的地址與斷在哪一步），以及最近一次登入態檢查的結論。報告不做隱私脫敏，介面會告知其中包含版本、網路卡與 IP、請求記錄與錯誤原文；登入憑據（session 的值）不在其中。

沒掃過碼就自然過期不算失敗：後端回 `failureReason=qr-timeout`，或會話已被清掉、回一個不帶任何失敗欄位的 `800` 時，會話記為過期、不跑自檢。判定只看這些結構化欄位，不比對後端文案；帶失敗欄位的 `800`（上游拒絕、MQTT 斷開、憑據交換失敗等）一律算失敗。關閉登入框、二維碼到期時 Folia 取消當前二維碼，之後才回來的輪詢結果作廢。

## 一句話排錯表

| 現象 | 優先檢查 |
| --- | --- |
| 頁面顯示 `Login Error` | `/api/qq/login/channels` 是否返回 JSON，而不是 Folia HTML 或平臺登入頁 |
| 返回 `501` | `QQ_SESSION_SECRET` 未設定，或設定後沒有重新部署 |
| Cloudflare 只有微信掃碼 | 后端低于 3.3.3 |
| Cloudflare 沒有 QQ 音樂 App 掃碼 | 檢查 `QQ_QR_CHANNEL` binding、`QqQrChannel` 類名和 migration |
| 網頁版大約 3 天就要重新掃碼 | 兩種原因：後端低於 3.3.2，沒有續期介面；或者登入快到期的最後 6 小時裡沒有開著 Folia 網頁版，沒續上。到了 30 天要重掃是正常的 |
| Cloudflare QQ 二維碼打不開 | 確認依賴為 3.1.0 或更高版本，並檢查 Worker 日志中的 WebSocket 錯誤 |
| 正式 `workers.dev` 返回 1042，但 Preview 正常 | 等待新域名傳播，不要因為這個現象修改 Static Assets 或 MQTT 程式碼 |
| 中國大陸網路下部分公開歌單讀不到，日誌裡有 `subcode 4000` | 升級後端到 3.3.9，後端會換公開介面完整重讀，最多 1500 首；Folia 的舊後端回退仍保留 |
| 自建歌單打不開，提示不是公開歌單 | 後端版本過舊，缺少帶憑據的 `/user/playlist-detail` 路由；升級 `@yakult-green-tea/qq-music-api` 後即可讀取不公開的自建歌單 |
| 收藏的「百萬收藏」「歌手漫遊」等官方歌單打不開，報 `code 10` | 后端低于 3.1.4，或 serverless 部署未設定 `QQ_SESSION_SECRET`；這類歌單只能帶登入會話讀取 |
| 掃碼後上遊返回 `20279` | 帳號的登入裝置滿了：開啟 QQ 音樂 App，進入「設定」，滑到最下面點「裝置管理」，移除不用的裝置後再掃碼。serverless 部署換一次 `QQ_SESSION_SECRET` 或換一個部署，對 QQ 來說就是一臺新裝置 |
| 電臺頁的每日推薦、私人 FM、推薦歌單都是空的，加歌、收藏歌單按鈕點了提示失敗 | 后端低于 3.3.0，缺少這些介面（Folia 不按後端版本隱藏這些入口）；內建的 Cloudflare、Docker 入口鎖定 3.3.9，自行部署的 Node 服務需要升級 |
| QQ 的歌點紅心、專輯點收藏提示失敗，其他功能正常 | 后端低于 3.3.1，缺少 `/user/song/like`、`/user/album/subscribe`；升級到 3.3.1 或更高版本 |
| 網頁版個別歌曲提示「暫時無法播放」，桌面版同一帳號能播 | serverless 由平臺機房向 QQ 取連結，QQ 看到的是機房的網路；見下面「Serverless 部署的網路」 |
| 修改 `VITE_QQ_API_BASE` 後仍請求舊地址 | 該變數在建置時寫入前端，必須重新建置；同時檢查 `.env.local` 是否覆蓋平臺配置 |
| 關閉二維碼後仍擔心計費 | 檢視日誌是否出現取消請求，以及 Durable Object 的 `/open`、`/close` 是否成對出現 |
| 探索頁讀不出 QQ 的內容，歌單裡沒有音樂雲盤，會員帳號沒有皇冠 | 后端低于 3.3.3，缺少 `/recommend/radar`、`/user/cloud`、`/user/vip` 等介面；升級到 3.3.3 或更高版本 |
| 網頁版搜歌有時一首都搜不到，換個時間又好了 | serverless 由平臺機房向 QQ 搜，QQ 對機房來的請求有時只回空結果；見下面「Serverless 部署的網路」 |
| QQ 的歌詞、未登入時的搜歌、模組按 id 找回 QQ 的歌都失敗 | 前端沒有 `/api/lyric-proxy`：這三樣（和歌單詳情的回退）不經 QQ 後端，經前端同源的這個中轉。Cloudflare、Docker 都帶著它，只託管靜態檔案的部署沒有。中轉只放行 `shared/lyricProxyHosts.mjs` 表裡的請求，它自己拒絕或失敗的回答帶 `X-Folia-Relay` 頭：中轉和前端不是同一次部署時，兩邊的版本要對得上 |

## Serverless 部署的網路

部署到 Cloudflare 時，向 QQ 發請求的是平臺的機房，QQ 看到的是機房的網路，不是您自己的網路。所以網頁版可能遇到桌面版、Docker 和 Node 不會遇到的兩種情況：

- **搜歌偶爾一首都搜不到。** QQ 對機房來的搜尋有時只回一個空結果，不報錯。過一會兒再搜，或者換個關鍵字；經常這樣的話，改用 Docker、Node 或桌面版。
- **個別歌曲提示「暫時無法播放」，桌面版同一帳號能播。** QQ 按請求來自哪裡決定給不給這首歌的播放連結，機房拿不到的歌，在家裡的網路往往拿得到。

這兩種都是部署形態的限制，不是配置錯了，改環境變數也沒有用。想讓能搜到、能播的歌最多，就用 Docker、Node 或桌面版。

## 安全說明

- 不要記錄或分享 cookie、`musickey`、`refresh_key`、二維碼 key、sealed token 或完整登入請求 URL。
- 不要把 `QQ_SESSION_SECRET` 寫入 Git、前端變數、Dockerfile 或公開 CI 日志。
- serverless 登入態由客戶端持有加密令牌；常駐 Node 登入態由服務端會話管理，兩者不要混用。
- 本專案及相關介面僅供個人學習、技術交流與非營利測試使用。請尊重數字版權，並在條件允許時通過官方平臺支援正版音樂。
