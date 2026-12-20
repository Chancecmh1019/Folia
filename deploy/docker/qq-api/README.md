# QQ 音樂 API 服務（`qq-api`）

`qq-api` 是 Web 堆疊裡的 QQ 音樂後端，提供搜尋、歌詞、專輯、歌手、排行榜和新碟，微信掃碼、手機 QQ 掃碼和 QQ 音樂 App 掃碼三種登入，以及登入後的帳號歌單、我喜歡、收藏的專輯、音樂雲盤、播放連結、推薦（每日 30 首、猜您喜歡、推薦歌單、刷歌模式、相似歌曲）、往自建歌單加歌刪歌與收藏歌單。

本文只說明 Docker 映象、常駐 Node 服務、卷和狀態檔案。Cloudflare、Durable Object 與面向普通使用者的完整步驟見 [QQ 音樂部署指南](../../../docs/qq-music-deployment.md)。

服務本體來自 npm 包，本目錄只有一份鎖定版本的 `package.json` 與 `package-lock.json`，與 `kugou-api` 的做法一致，儲存庫裡不放任何後端原始碼。

| 項 | 內容 |
| --- | --- |
| npm 包 | [`@yakult-green-tea/qq-music-api`](https://www.npmjs.com/package/@yakult-green-tea/qq-music-api) |
| 版本 | `3.3.9`，鎖定在 [`package.json`](./package.json) 與 `package-lock.json` |
| 原始上游 | [Rain120/qq-music-api](https://github.com/Rain120/qq-music-api)，作者 Rain120 |
| 許可證 | MIT；全文隨包安裝在 `node_modules/@yakult-green-tea/qq-music-api/LICENSE` |
| 映象定義 | [`images/qq-api.Dockerfile`](../images/qq-api.Dockerfile) |
| 啟動入口 | `dist/src/app.js`（包的 `main`），Koa 服務 |
| Node 要求 | `>=20`；映象用 `node:24-alpine` |

該包是上游的 fork，相對上游增加了微信掃碼、手機 QQ 掃碼和 QQ 音樂 App 掃碼登入、二維碼會話的取消與搶佔、帳號歌單 / 我喜歡 / 收藏的專輯等介面，並把編譯產物釋出成可直接 `require()` 的 npm 包。完整差異見包自帶 README 的「關於本 fork」一節。

後端改動應先在 `qq-music-api` 儲存庫完成併發布新版本，再回到本目錄升級版本號並重新生成 lockfile。

## 部署方式

### Docker Compose（本儲存庫堆疊）

`qq-api` 已經寫在 [`compose.yaml`](../compose.yaml) 裡，隨整套堆疊啟動，不需要額外配置：

```bash
docker compose up -d --wait
docker compose ps qq-api
```

映象內監聽 `3000`，不釋出宿主機埠，只經 gateway 的 `/qq/` 字首暴露。健康檢查打的是容器內的 `/login/status`，從外部驗證用：

```bash
curl http://127.0.0.1:18080/qq/login/status
```

本地建置映象見 [`../README.md`](../README.md) 的「本地映象驗證」一節。

### 獨立 Docker

只想要這個 API、不需要 Folia 其餘服務時，可以單獨建置並執行。建置上下文是儲存庫根目錄：

```bash
docker build -f deploy/docker/images/qq-api.Dockerfile -t folia-qq-api:local .

docker run -d --name qq-api \
  -p 3200:3000 \
  -v qq-api-state:/app/.auth-state \
  folia-qq-api:local

curl http://127.0.0.1:3200/login/status
```

### 裸 Node（VPS / NAS）

不使用 Docker 時直接裝包執行，同樣只需要一個常駐 Node 程序：

```bash
mkdir qq-api && cd qq-api
npm init -y
npm i @yakult-green-tea/qq-music-api

PORT=3200 \
  QQ_AUTH_STATE_PATH=./.auth-state/qq-device.json \
  QQ_AUTH_SESSION_PATH=./.auth-state/qq-session.enc \
  QQ_SESSION_SECRET=REPLACE_WITH_YOUR_OWN_SECRET \
  node node_modules/@yakult-green-tea/qq-music-api/dist/src/app.js
```

該包在被 `require()` 時就會 `app.listen()`，並匯出 http server 句柄 `server`。嵌入到其他 Node 程序時應等 `listening` 事件確認埠繫結成功、掛 `error` 監聽避免繫結失敗變成未處理異常，退出時主動 `close()`；因為 `require` 有模組快取，同一程序內只應該 `require()` 一次。Electron 版走的正是這條路徑（QQ 音源模組的 main 入口，見 [`sources/qq/main/qqApiStartup.cjs`](../../../sources/qq/main/qqApiStartup.cjs)），埠動態分配，裝置狀態寫在 `userData/qq-auth-state/qq-device.json`。

### Web 版接法

把 `VITE_QQ_API_BASE` 指向您的例項，然後重啟 Vite 或重新建置前端：

```env
VITE_QQ_API_BASE=http://localhost:3200
```

該變數留空時 QQ 入口仍然可見但不可用。經 gateway 部署時前端已經通過同源的 `/qq/` 訪問，不需要設定這個變數。

## 環境變數

| 變數 | 預設值 | 用途 |
| --- | --- | --- |
| `PORT` | `3200`（映象內設為 `3000`） | HTTP 監聽埠 |
| `QQ_AUTH_STATE_PATH` | 相對工作目錄的 `.auth-state/qq-device.json` | 裝置標識的持久化路徑；設為 `memory` 則完全不落盤 |
| `QQ_AUTH_SESSION_PATH` | 未設定 | 加密登入態檔案路徑；必須與 `QQ_SESSION_SECRET` 同時設定 |
| `QQ_SESSION_SECRET` | 未設定 | 登入態加密金鑰；至少使用 32 位元組隨機值，不得提交到儲存庫或寫進映象 |
| `QQ_ENABLE_UPDATE_CHECK` | 未設定 | 設為 `true` 時啟動會向 npm registry 查詢新版本；預設不查 |
| `QQ_DISABLE_UPDATE_CHECK` | 未設定 | 設為 `true` 強制關閉版本檢查，優先順序高於上一項 |
| `AUTO_OPEN_EXPLORER` | 未設定 | 設為 `true` 時啟動自動開啟內建 API Explorer；存在 `CI` 環境變數時永不開啟 |
| `LOG_LEVEL` | `info` | 日誌級別 |

版本檢查預設關閉：這個包會被當作依賴 `require()` 進宿主程序（Docker 映象、Electron 主程序），在 import 期 spawn `npm` 是不受歡迎的副作用。已經在部署裡寫了 `QQ_DISABLE_UPDATE_CHECK=true` 的不必改，它仍然有效。

## 裝置狀態與登入態持久化

QQ 掃碼協議要求 QIMEI 引導和後續呼叫跑在同一個穩定的裝置身份上，因此該身份需要跨程序重啟保留。

Compose 里它挂在具名卷 `qq-api-state` 上（容器內 `/app/.auth-state/qq-device.json`，檔案許可權 `0600`）。該檔案**只存 Android device 識別值，不含 `musickey`、MQTT token 或任何帳號憑證**；寫入失敗時上游程式碼會降級成程序內狀態而不阻斷登入。

3.0.0 起還可以把登入態加密寫入同一個卷。預設配置保持記憶體模式；要跨容器重啟恢復登入，在 `deploy/docker/.env` 同時填寫：

```env
QQ_AUTH_SESSION_PATH=/app/.auth-state/qq-session.enc
QQ_SESSION_SECRET=REPLACE_WITH_YOUR_OWN_SECRET 32 位元組的隨機金鑰>
```

可用 `openssl rand -base64 32` 生成金鑰。服務使用 HKDF-SHA256 與 AES-256-GCM 加密會話檔案，並以臨時檔案加原子替換寫入。不要輪換或丟失金鑰；舊檔案無法用新金鑰解開，但服務仍會允許使用者重新掃碼並寫入新會話。

需要更換裝置身份時刪除該卷：

```bash
docker compose down
docker volume rm folia_qq-api-state
docker compose up -d --wait
```

二維碼掃碼過程仍只存在於當前程序中，重啟後需要重新開始尚未完成的掃碼。已確認的登入態在啟用上述兩個變數後可以恢復；未啟用時仍會在重啟後清除。

## Serverless 支援情況

Cloudflare Workers 可使用 `worker/qq.ts`。Docker 則保留獨立 Node 服務。

該包的 `./serverless` 匯出提供 Web 標準的 `handleRequest(request, env)`，執行時不含 Koa、不含長連線、不含檔案系統依賴，覆蓋 Folia 使用的登入、使用者集合、播放、歌單、歌曲、專輯和歌手路由，並用加密 sealed token 在請求之間攜帶登入態——服務端不儲存任何憑證。

### 怎麼配

| 平台 | 要做的事 |
| --- | --- |
| Cloudflare | 把 `QQ_SESSION_SECRET` 設成 Worker secret（`wrangler secret put QQ_SESSION_SECRET`）。路由已由 `wrangler.jsonc` 的 `run_worker_first: ["/api/*"]` 覆蓋 |
| 兩者共同 | 前端 `VITE_QQ_API_BASE` 填 `/api/qq` |

`QQ_SESSION_SECRET` 用一段足夠長的隨機字串，例如 `openssl rand -base64 32`。可選的 `QQ_SESSION_SECRET_PREVIOUS` 只用於驗證舊令牌，輪換 secret 時填上它可以避免把所有人一次性登出。

兩個變數都是服務端金鑰，**不加 `VITE_` 字首**——加了會被編進前端資產。改動其中任何一個都要重新部署才生效。

### QQ 音樂 App 掃碼（Cloudflare，可選）

預設的 serverless 部署有微信掃碼和手機 QQ 掃碼：3.3.3 起手機 QQ 掃碼走 QQ 互聯的網頁登入，全是普通的 HTTP 請求。QQ 音樂 App 掃碼走 MQTT over WebSocket，CONNECT 請求的是 clean session、訂閱是 unicast，斷連期間上游既不保留也不補送，一次 request-scoped 的呼叫握不住這條連線。

Cloudflare 上可以用 Durable Object 補上它——DO 能跨呼叫持有那條連線。**這是可選的，要自己加繫結**：儲存庫裡的 `wrangler.jsonc` 刻意不帶它，因為那個檔案是 README 上「Deploy to Cloudflare」按鈕消費的，DO migration 一旦入庫就會套用到每一個點按鈕的人，而且 migration 有黏性（日後想去掉還得再寫一條 delete migration）。

想要這條通道，在 `wrangler.jsonc` 里加上這兩段再部署：

```jsonc
  "durable_objects": {
    "bindings": [{ "name": "QQ_QR_CHANNEL", "class_name": "QqQrChannel" }]
  },
  "migrations": [{ "tag": "v1", "new_sqlite_classes": ["QqQrChannel"] }]
```

繫結名必須是 `QQ_QR_CHANNEL`，類名必須是 `QqQrChannel`（`worker/index.ts` 匯出的就是它）。加完之後 `GET /login/channels` 會宣告 `["qq", "wechat", "qqmusic"]`，手機 QQ 掃碼也改走這條長連線；沒加就是微信掃碼和網頁登入的手機 QQ 掃碼——**這是能力宣告，不是錯誤**，兩種情況都不會報錯，前端照這份宣告顯示登入方式。

几件需要知道的事：

- **DO 裡不存憑證。** 它只搬運登入階段的暫態：`qrcodeID`、二維碼圖，以及到目前為止收到的 MQTT 事件。憑證交換在請求側完成，登入態仍舊封在 sealed token 里。
- **按 wall-clock 計費。** 出向 WebSocket 不支持 hibernation，二維碼活著的時候（最多 3 分鐘）DO 一直算線上。單次登入上限約 23 GB-s，Workers 付費方案每月含 400,000 GB-s，個人部署基本可以忽略。取消掃碼、二維碼過期和登入完成都會立刻釋放連線。
- 二維碼在兩次輪詢之間由 DO 持有，所以關掉登入彈窗時前端發出的取消請求是有意義的——它會真的把連線關掉。

### 與常駐 Node 形態的逐條差異

| | 常駐 Node / Docker / Electron | Serverless |
| --- | --- | --- |
| 登入方式 | 手機 QQ 掃碼、微信掃碼、QQ 音樂 App 掃碼 | 微信掃碼、手機 QQ 掃碼（3.3.3 起走網頁登入）；Cloudflare 繫結 DO 后多 QQ 音樂 App 掃碼 |
| 登入態 | 服務端程序內持有，token 只是查詢鍵 | 加密封裝在 token 裡，服務端不存 |
| 登出 | 服務端真正刪除會話 | 只能由客戶端丟棄 token，舊 token 在到期前仍有效 |
| 續期 | 程序在憑證到期前自己續，token 不變 | 3.3.2 起調 `POST /login/refresh` 換新 token，從第一次掃碼算起最多 30 天 |
| 未登入播放 | 回退到匿名連結 | `/getMusicPlay` 直接回 `401` |
| 未設 secret | 不影響 | 登入路由回 `501`，曲庫路由照常 |

`GET /login/channels` 會如實聲明當前 runtime 支援哪些通道，前端據此決定是否顯示通道選擇器。

## 多例項部署

不要讓多個常駐 Node 例項共用同一份裝置或登入態檔案。Compose 之外自行編排時，各例項應各自指定 `QQ_AUTH_STATE_PATH`、`QQ_AUTH_SESSION_PATH` 和儲存卷。

二維碼掃碼過程只存在於發起它的程序：多例項前面有負載均衡時，整個掃碼流程仍必須落在同一個例項上。檔案儲存庫解決的是單例項跨重啟恢復，不是多例項即時會話同步。

## 常見錯誤

| 狀態碼 | 含義 | 處理 |
| --- | --- | --- |
| `409` | 有一個二維碼正在被手機確認中（已掃碼 / 正在換取憑證），或對同一個 key 重複呼叫了 `/login/qr/create` | 等確認完成或超時；**沒有被掃過的舊二維碼不會 409**，會被新的登入請求直接接管 |
| `404` | 二維碼會話不存在或已過期（`/login/qr/create`、`/login/qr/check`） | 重新呼叫 `/login/qr/key` 換一個 |
| `429` | 建立會話前的失敗觸發了指數退避 | 按響應裡的 `Retry-After` 等待後重試 |
| `502` | 裝置註冊（QIMEI / GetSession）或二維碼建立向上遊失敗 | 首次返回 502 並附 `Retry-After`，隨後轉為 429；屬於預期的退避行為 |

`GET /login/qr/cancel?key=<key>` 是冪等的，未知或已過期的 key 同樣返回 200：客戶端在關閉登入彈窗時會直接傳送取消而不等待結果，不應該因此收到需要處理的錯誤。已經確認成功的會話不會被取消掉，留給它自然過期，以免還在途中的輪詢把一次成功的登入讀成過期。

3.1.3 起，掃碼失敗響應包含失敗階段、原因和上游狀態；本地退避 `429` 保留前一次失敗摘要，不包含登入憑證或響應正文。Folia 把這些欄位原樣寫進掃碼時間線，QQ 登入彈窗在失敗後給出自檢結論與診斷報告。

3.1.4 起，`/getSongListDetail` 在請求帶登入會話時，會用憑據重讀匿名介面讀不到（`code: 10`）的官方演算法歌單（百萬收藏、歌手漫遊、新歌推薦等），回應形狀不變；`/user/playlist` 給收藏歌單補上原封面，官方歌單改用第一首歌的專輯圖。未登入時行為與之前相同。

3.3.0 起：

- 新增 `/user/daily-songs`、`/user/guess-you-like`、`/recommend/playlists`，Folia 的電臺頁用它們顯示每日推薦、私人 FM 與推薦歌單；`POST /user/playlist/tracks`、`POST /user/playlist/subscribe` 與 `/user/subscription-status` 支援往自建歌單加歌刪歌和收藏歌單。寫入只送一次、不自動重試。`/login/channels` 的 `data.features` 按方法宣告這些能力。
- `/getMusicPlay` 拿不到連結的條目多一個 `restriction`（上游數字碼與 `hint.key`）。Folia 把它寫進播放診斷；只有後端按實測特徵給出 `playback.maybe-membership` / `playback.maybe-region-restricted` 時，播放失敗提示才換成帶「可能」的說法，原因仍按未確認處理。
- 掃碼失敗可能帶 `upstreamErrorKey`、`failureHint` 和（手機 QQ 通道的）`primaryFailure`。登入裝置超限（`20279`）因此在網頁版也認得出來。
- 常駐服務（本映象、裸 Node、Electron）會在憑證到期前 6 小時內自動續期，`qqmusic_session` 不變；serverless 部署還沒有這個能力。
- 掃碼失敗後的冷卻固定為 15 秒，上游明確說操作頻繁時為 30 秒。

3.3.1 起：

- 新增 `POST /user/song/like` 與 `POST /user/album/subscribe`，Folia 用它們給 QQ 的歌紅心、收藏專輯；「我喜歡」裡刪歌就是取消紅心。兩條都是寫一次、讀回確認後才回成功，結果不明時回 `502`，不自動重送。
- `POST /user/playlist/tracks` 回 `changed: false` 時多一個讀回結果 `verification.status`。加歌時歌已經都在、刪歌時歌已經都不在，Folia 按成功處理；其餘照舊提示失敗。

3.3.2 起：

- 多了 QQ 音樂 App 掃碼（`qqmusic` 通道）：用 QQ 音樂 App 掃一掃就能登入，App 登的是 QQ 還是微信帳號都行。`/login/channels` 的 `channels` 多了 `qqmusic`。
- 新增 `/user/cloud`（音樂雲盤，要登入）；`/user/playlist-detail?playCount=1` 多給歌單的播放數。
- 新增 `POST /login/refresh`。本映象這類常駐服務本來就會自己續期，調它 token 也不變；這條主要是給 serverless 部署用的。
- 微信掃碼的 `/login/qr/check` 每次最多等 15 秒才回（以前約 1.5 秒），網路慢時不會再一直停在「請掃描」。想等短一點可以設環境變數 `QQ_WECHAT_POLL_BUDGET_MS`（毫秒）。
- 舊的 `/getSearchByKey` 移除了，改用 `/search`；Folia 沒用它。

3.3.3 起：

- 新增刷歌模式 `/recommend/radar`、排行榜 `/recommend/toplists` 與 `/recommend/toplist`、新碟 `/recommend/new-albums`，以及要登入的相似歌曲 `/song/similar` 和包含這首歌的歌單 `/song/related-playlists`；另外還有歌手、評論、MV、熱搜和搜尋建議、歌曲標籤一批新介面。
- 不登入也能用 `/search` 搜歌了。
- `QQ_WECHAT_POLL_BUDGET_MS` 的上限從 20000 改成 15000 毫秒（Folia 等一個登入請求 20 秒就當沒回應），設在 15001–20000 之間的會改用預設的 15 秒。
- 3.3.4 打算移除一批舊路由（`/getHotkey`、`/getSingerList` 等，都已經有新路由接手）；Folia 在用的路由不受影響。

3.3.6 起：

- 新增要登入的私人 FM `/user/personal-fm`、每日 30 首歷史 `/user/daily-songs/history/dates` 與 `/user/daily-songs/history`、歌曲不喜歡 `POST /user/blacklist/add`（拉進帳號的歌曲黑名單，寫一次、讀黑名單首屏核對，不自動重送）、聽歌排行 `/user/listening-rank`，以及客戶端首頁 feed `/recommend/feed`。
- 帳號的音樂偏好 `/user/recommendation-preferences` 與 `POST /user/recommendation-preferences/update`（只改交來的幾項，寫一次、讀回核對，不自動重送）。後端低於 3.3.6 時，偏好設定面板讀不出來。
- 猜您喜歡電臺的聽歌模式目錄 `/user/guess-you-like/modes` 與按模式取歌 `/user/guess-you-like/tracks`（只帶 pool，不改帳號的模式設定）。後端低於 3.3.6 時，猜您喜歡只有預設一種模式。
- 后端低于 3.3.6 時，私人 FM 照舊讀 `/user/guess-you-like`；每日推薦沒有歷史日期，點歌曲的不喜歡會提示失敗，探索頁沒有首頁 feed 那幾欄，歌單裡沒有聽歌排行，其他功能照舊。

3.3.8 起：

- 取播放地址時，上游明確說沒給完整檔案（104003）的歌，會換官方網頁播放器的身份再要一次。想關掉可以設環境變數 `QQ_PLAYBACK_FALLBACK_ENABLED=0`。

3.3.9 起：

- 中國大陸網路下，部分公開歌單的舊介面回 `0/4000` 時，後端會改用匿名公開介面完整重讀，最多 1500 首；匿名讀不到且請求帶會話時再用登入讀，讀不完整就保留原來的錯誤。歌單封面、空歌單與播放數字段保持相容。
- 對帶下架特徵的歌曲，`/song/replacement` 也會找其他版本，Folia 沿用現有的改播對話方塊。3.3.8 增加的會員取鏈備用方式也一併包含，官方網頁同樣拿不到音源的歌仍按原規則處理。
- 升級映象後重建並重新建立容器，保留已有狀態卷與金鑰。

排查時先看容器日誌：

```bash
docker compose logs --tail=200 qq-api
```
