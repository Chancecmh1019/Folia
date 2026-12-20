# Folia Web Docker 部署

當前目錄提供面向 Docker 部署的完整 Web 堆疊：前端閘道器、Folia Web API、線上音樂介面和獨立的 Sync Server。對外只發布 Web 閘道器與 Sync Server 兩個埠，其餘服務僅通過 Docker 網路互訪。

Compose 檔案邊界：`compose.yaml` 是釋出版完整棧，`compose.sync.yaml` 只建置 Sync Server，`compose.build.yaml` 將服務切到本地建置映象；`backend/`、`kugou-api/`、`qq-api/` 和 `gateway/` 是內部服務實現。Web 服務從 gateway 暴露，客戶端的 Sync API 直接連線獨立 sync-server，不通過 Web gateway 轉發。

## 快速啟動

要求 Docker Engine 24+ 與 Docker Compose v2。部署不需要下載原始碼；新建一個空目錄，只下載 Compose 和環境變數模板：

```bash
mkdir folia-docker
cd folia-docker

curl -fL \
  https://raw.githubusercontent.com/chthollyphile/folia-major/main/deploy/docker/compose.yaml \
  -o compose.yaml
curl -fL \
  https://raw.githubusercontent.com/chthollyphile/folia-major/main/deploy/docker/.env.example \
  -o .env
```

也可以在瀏覽器中下載這兩個檔案並放入同一目錄。最終目錄只需要：

```text
folia-docker/
├── compose.yaml
└── .env
```

生成 Sync Token：

```bash
openssl rand -hex 32
```

編輯 `.env`，把輸出填入 `SYNC_TOKEN`。模板預設使用 `papersman` 官方映象；自建映象只需修改 `FOLIA_IMAGE_NAMESPACE`。AI 配置可留空，不影響音樂播放。確認至少包含：

```env
FOLIA_IMAGE_NAMESPACE=papersman
SYNC_TOKEN=貼上至少八位的隨機字串
```

未填寫 `FOLIA_STACK_VERSION` 和 `FOLIA_SYNC_VERSION` 時，Compose 自動使用 `latest`。

驗證配置並啟動：

```bash
docker compose config
docker compose pull
docker compose up -d --wait
docker compose ps
```

預設地址：

- Web：`http://NAS-IP:18080`
- Sync Server：`http://NAS-IP:13000/health`

酷狗、QQ 音樂和 Folia Web API 沒有宿主機埠，不能繞過 gateway 直接訪問。Sync Server 位於獨立網路，不與 Web 內部服務互通。

堆疊自帶的線上音源是酷狗和 QQ 音樂。網易雲不在堆疊裡，要用的話見下方[網易雲](#網易雲)。

當前健康檢查入口分別是 gateway 的 `/healthz`、`/api/healthz`、`/runtime-config.js`、`/kugou/`、`/qq/login/status`，以及 Sync Server 的 `/health`。本地映象驗證指令碼 `scripts/smoke-test.sh` 會檢查這些路徑、`/api/segment-lyrics` 的可達性、`FOLIA_EXTRA_SOURCES` 生成的反代和 `webSources`、gateway 拒絕保留字首，以及網路隔離。

## 環境變數

| 變數 | 預設值 | 用途 |
| --- | --- | --- |
| `FOLIA_IMAGE_NAMESPACE` | 模板為 `papersman` | Docker Hub 映象名稱空間，缺失時拒絕啟動 |
| `FOLIA_STACK_VERSION` | `latest` | 四個 Web 堆疊映象的統一版本 |
| `FOLIA_SYNC_VERSION` | `latest` | Sync Server 獨立版本 |
| `FOLIA_HTTP_BIND` / `FOLIA_HTTP_PORT` | `0.0.0.0` / `18080` | Web 閘道器監聽 |
| `FOLIA_AI_PROVIDER` | `google` | `google`、`gemini` 或 `openai`；同時決定前端呼叫哪個主題端點、backend 歌詞分詞接哪家模型 |
| `FOLIA_FORWARD_CLIENT_IP` | `false` | 是否把瀏覽器 IP 轉發給音樂平臺；保持 `false` 可避免 LAN/Docker 地址出現在登入地點 |
| `QQ_AUTH_SESSION_PATH` / `QQ_SESSION_SECRET` | 空 | 兩項同時設定後，把 QQ 登入態加密儲存到 `qq-api-state` 卷；配置方法見 [`qq-api/README.md`](./qq-api/README.md) |
| `NAVIDROME_URL` / `NAVIDROME_USERNAME` / `NAVIDROME_PASSWORD` | 空 | 三項都填後，任何新開啟的瀏覽器自動登入這個 Navidrome；見下方 [Navidrome 預置帳號](#navidrome-預置帳號) |
| `NAVIDROME_PRESET_ALLOW` | `private` | 允許讀取 Navidrome 預置憑據的來源：逗號分隔的 IP/CIDR，`private` 表示區域網，`any` 表示不限制 |
| `FOLIA_TRUSTED_PROXIES` | 空 | Folia 前面還有反向代理時填代理本身的 IP/CIDR（不接受 `private`），gateway 才能從 `X-Forwarded-For` 還原真實來源 |
| `FOLIA_EXTRA_SOURCES` | 空 | 額外的音源後端，`<id>=<上游>` 逗號分隔；見下方 [接入額外的音源後端](#接入額外的音源後端)，網易雲也走這裡（[網易雲](#網易雲)） |
| `FOLIA_SYNC_BIND` / `FOLIA_SYNC_PORT` | `0.0.0.0` / `13000` | Sync Server 監聽 |
| `FOLIA_SYNC_DATA_DIR` | `./data/sync` | SQLite 持久化目錄 |
| `SYNC_TOKEN` | 無 | Sync 客戶端 Bearer Token，至少八位，必填 |
| `DASHBOARD_TOKEN` | 空 | Sync Server 隱藏看板 Token |

AI 金鑰只傳給 backend 容器，不會寫入前端靜態檔案。`FOLIA_AI_PROVIDER` 同時被 gateway（注入前端執行時配置）和 backend（歌詞分詞選 provider）讀取，修改後重建這兩個容器即可，不需要重新建置映象：

```bash
docker compose up -d --force-recreate gateway backend
```

酷狗映象預設不把瀏覽器或 Docker 私網地址寫入上游請求，音樂平臺會根據連線本身識別 NAS 的公網出口。只有相容舊部署行為時才應設定 `FOLIA_FORWARD_CLIENT_IP=true`；這可能使登入記錄顯示為“區域網”或“未知”。QQ 音樂映象不轉發瀏覽器 IP，因此不受該開關影響。

## QQ 音樂服務

`qq-api` 由 npm 包 `@yakult-green-tea/qq-music-api` 提供，網頁端通過 gateway 的 `/qq/` 訪問，支援手機 QQ 掃碼、微信掃碼和 QQ 音樂 App 掃碼三種登入方式。獨立部署方式、環境變量表、serverless 支援情況與常見錯誤見 [`qq-api/README.md`](./qq-api/README.md)。

裝置狀態存放在具名卷 `qq-api-state`（容器內 `/app/.auth-state/qq-device.json`），只包含 Android device 識別值。配置 `QQ_AUTH_SESSION_PATH` 與 `QQ_SESSION_SECRET` 後，同一個卷還會儲存獨立的加密登入態檔案；預設不儲存帳號憑證。QIMEI 與 device session 跨容器重啟複用，因此正常更新不需要重新註冊裝置。

需要更換裝置身份時刪除該卷：

```bash
docker compose down
docker volume rm folia_qq-api-state
docker compose up -d --wait
```

同一時間只允許一個活躍掃碼會話。沒有被掃過的舊二維碼會被下一次登入請求直接接管，只有正在手機上確認的會話才會讓新請求收到 409。上游裝置註冊失敗時服務返回 502 加 `Retry-After`，隨後返回 429，屬於預期的退避行為。多例項部署不要共用同一個裝置狀態卷。

## Navidrome 預置帳號

Navidrome 憑據預設只儲存在各個瀏覽器自己的 localStorage 裡，手機、電視、電腦要各登入一次。在 `.env` 裡填上三項後，backend 通過 `/api/navidrome-preset` 下發憑據，新開啟的瀏覽器自動登入並啟用 Navidrome：

```env
NAVIDROME_URL=http://NAS-IP:4533
NAVIDROME_USERNAME=folia
NAVIDROME_PASSWORD=...
```

- `NAVIDROME_URL` 由瀏覽器直接訪問，必須是各裝置都能連上的地址，不能寫 Docker 內部主機名。Folia 走 HTTPS 時它也要是 HTTPS，否則瀏覽器會攔截混合內容。
- 這個瀏覽器以前手動關過 Navidrome 開關的，預置憑據會寫入，但開關保持關閉，需要在設定裡自己開啟。
- 瀏覽器裡手動填寫的配置優先於預置：在設定頁填別的伺服器並測試成功後，這個瀏覽器就一直用手動配置，設定頁會出現「恢復使用伺服器預置」按鈕。
- 在設定頁清除配置後，這個瀏覽器不再自動套用預置，直到點「恢復使用伺服器預置」。
- 修改 `.env` 裡的密碼或地址後，仍在使用預置的瀏覽器下次開啟時會自動跟上。修改後執行 `docker compose up -d --force-recreate backend`。
- 只填一兩項，或 `NAVIDROME_URL` 不是完整的 http(s) 地址，backend 日誌會報警告，預置不生效。

### 來源限制

Subsonic 協議要在瀏覽器裡用明文密碼計算 token，所以端點返回的是明文密碼。gateway 預設只把它交給區域網來源：迴環、`10/8`、`172.16/12`、`192.168/16`、`100.64/10`（Tailscale 等組網）、鏈路本地和對應的 IPv6。其他來源收到 403，前端當作沒有預置，回到手動登入。

```env
# 只放行某個網段，可以和 private 混用
NAVIDROME_PRESET_ALLOW=192.168.1.0/24,100.64.0.0/10
```

限制按 gateway 看到的來源地址判斷，以下兩種情況會讓它失效，需要自己確認：

- **前面有反向代理**（NAS 自帶的 HTTPS 代理、Caddy、Nginx Proxy Manager 等）：gateway 看到的來源都是代理的區域網地址，公網請求也會被放行。把代理本身的地址填進 `FOLIA_TRUSTED_PROXIES`，並確認代理會追加 `X-Forwarded-For`。gateway 只信任這些地址追加的那一段，客戶端自己偽造的 `X-Forwarded-For` 不起作用。只填代理的確切地址，不要填整個區域網段：被信任的地址發來的 `X-Forwarded-For` 會被當真，範圍填大了，客戶端就能自填一個區域網地址冒充。為此這一項不接受 `private`。
- **Docker 用 userland-proxy 轉發埠**（Docker Desktop、rootless Docker、部分 NAS 系統）：所有請求都顯示為 Docker 網橋地址 `172.x`，同樣會被當成區域網。這種環境如果要暴露到公網，把 `NAVIDROME_PRESET_ALLOW` 收窄到具體地址，或者乾脆不填 `NAVIDROME_*`。

修改後執行 `docker compose up -d --force-recreate gateway`。

> [!WARNING]
> 區域網裡能開啟 Folia 頁面的人都能讀到這組憑據。建議在 Navidrome 裡單獨建一個帳號給 Folia 用。

## 接入額外的音源後端

網頁版只帶建置時編進去的幾家平臺，不跑模組。別的平臺可以由它的維護者提供一個後端映象，部署者把它加進這套堆疊，
gateway 反代它，網頁啟動時載入它提供的外部網頁音源模組（介面見儲存庫的 `docs/folium/web-sources.md`）。

約定：後端容器在自己的 `/_folia/web.mjs` 提供這個模組（`Content-Type` 是 JavaScript），其餘路徑是模組要請求的介面。

`FOLIA_EXTRA_SOURCES` 寫 `<id>=<上游>`，多項用逗號分隔：

- `<id>`：小寫字母開頭，只含字母和數字，最長 32 個字元。它是 gateway 上的路徑字首 `/<id>/`，不能是 `kugou`、`qq`、`api`、`healthz`、`assets`，也不能和網頁靜態檔案的頂層檔案或目錄同名。它不是音源的 id，音源 id 由模組的清單決定。
- `<上游>`：`http://主機[:連接埠]` 或 `https://主機[:連接埠]`，不含路徑與結尾斜線。主機通常填入 compose 服務名；也可以是別的機器，gateway 轉發時把 `Host` 和 TLS 的 SNI 設成這個上游自己的主機名。

每一項讓 gateway：

- 加一段 `location /<id>/`，反代到 `<上游>/`，頭部處理和 `/kugou/` 一樣（大 `Set-Cookie` 先緩衝再藏掉，轉發 `Host`、`X-Forwarded-*`）；
- 在 `/runtime-config.js` 裡登記 `{module:"/<id>/_folia/web.mjs",apiBase:"/<id>"}`，網頁啟動時載入這個模組，請求發到 `/<id>/…`。

任何一項格式不對，gateway 拒絕啟動並在日誌裡說明是哪一項。

服務本身寫在一個覆蓋檔案裡，和 `compose.yaml` 放在同一目錄。例如 `compose.demo.yaml`：

```yaml
services:
  demo-api:
    image: example/demo-folia-api:1.0.0
    restart: unless-stopped
    read_only: true
    expose:
      - "3000"
    tmpfs:
      - /tmp
    healthcheck:
      # 按映象裡有的工具寫（這裡假設有 wget）
      test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:3000/_folia/web.mjs"]
      interval: 20s
      timeout: 5s
      retries: 15
    networks:
      - folia-internal   # gateway 經這個網路找到它
      - folia-egress     # 後端要訪問外網時才加
    security_opt:
      - no-new-privileges:true

  gateway:
    depends_on:
      demo-api:
        condition: service_healthy
```

`.env` 里加上：

```env
FOLIA_EXTRA_SOURCES=demo=http://demo-api:3000
```

啟動時帶上覆蓋檔案（以後每次 `pull`、`up` 都要帶）：

```bash
docker compose -f compose.yaml -f compose.demo.yaml up -d --wait
```

- gateway 要等它健康再啟動（上面的 `depends_on`）：nginx 啟動時解析上游主機名，解析不到就起不來。
- 外部模組在頁面裡執行，和網頁本身同樣能讀寫這個頁面的 localStorage（包括其他平臺的登入態），只接入您信任的映象。
  網頁裡沒有讓使用者自己填模組地址的入口，只有部署者能配置。
- 模組宣告的音源 id 和網頁版自帶的平臺重複時，網頁會拒絕載入它（瀏覽器控制台裡有 `[ExternalWebSources]` 開頭的一行）。

### 網易雲

網易雲不再隨 Folia 釋出：這套堆疊裡沒有網易雲的服務和映象，gateway 也不再有 `/netease/`。要在網頁版裡用網易雲，
接一個提供 Folia 外部網頁音源模組的網易雲後端進來。

推薦用社群模組 [folium-netease](https://github.com/irtrdr/folium-netease)：它是第三方維護的（不是 Folia 官方專案，問題請到它的儲存庫意見回饋），
同一個儲存庫同時發桌面版的模組包和 Docker 映象 `ghcr.io/irtrdr/folium-netease-api`（網易雲 API 服務，另在 `/_folia/web.mjs` 提供網頁模組），
還帶一份現成的覆蓋檔案 `docker/compose.netease.yaml`，照上一節的約定寫好了服務和 gateway 的配置：

```bash
curl -fL \
  https://raw.githubusercontent.com/irtrdr/folium-netease/main/docker/compose.netease.yaml \
  -o compose.netease.yaml
docker compose -f compose.yaml -f compose.netease.yaml pull
docker compose -f compose.yaml -f compose.netease.yaml up -d --wait
```

- 以后每次 `pull`、`up` 都帶上這個覆蓋檔案。
- 它在 gateway 的 `environment` 裡直接寫了 `FOLIA_EXTRA_SOURCES: netease=http://netease-api:3000`，會蓋掉 `.env` 里的值。
  還接了別的音源後端時，把它們一起寫進覆蓋檔案裡的這一行（逗號隔開），不要只寫在 `.env` 里。
- 映象版本由 `.env` 里的 `FOLIUM_NETEASE_VERSION` 決定，不寫是 `latest`；要釘版本就寫它 Release 的版本號。
- 它把 `.env` 里的 `FOLIA_FORWARD_CLIENT_IP` 和 `ENABLE_GENERAL_UNBLOCK`（網易雲 API 的通用解鎖，預設 `false`）傳給網易雲容器，
  含義和以前棧裡自帶網易雲時一樣。

不用它、換別的網易雲後端映象時，按上一節自己寫覆蓋檔案：服務名、映象和埠換成那個映象的，`FOLIA_EXTRA_SOURCES` 寫
`netease=http://<服務名>:<連接埠>`（字首可以就叫 `netease`，網頁版已經不帶這個平臺，不會衝突）。

網頁裡網易雲的登入狀態能不能接著用，取決於您接進來的那個模組。桌面版不用這些：在模組市場安裝網易雲的社群音源模組即可。

### 從帶網易雲的舊版本升級

Docker 1.3.x 及更早的堆疊自帶 `netease-api`。升級到不帶它的版本時：

1. **重新下載 `compose.yaml`**（命令同[快速啟動](#快速啟動)）。舊的 `compose.yaml` 還引用 `folia-netease-api` 映象，
   這個映象已經不再發布新版本。
2. `.env` 里加上 `FOLIA_EXTRA_SOURCES=`（可以對照新的 `.env.example`）；不打算接回網易雲時，`ENABLE_GENERAL_UNBLOCK` 可以刪掉，
   用上面的 folium-netease 覆蓋檔案時它仍然有用。
3. 要接回網易雲，照上面下載覆蓋檔案；不接就跳過。
4. 拉取並啟動，同時清掉舊的 `netease-api` 容器（新的 `compose.yaml` 裡已經沒有這個服務）：

   ```bash
   docker compose pull
   docker compose up -d --wait --remove-orphans
   ```

   用覆蓋檔案時兩條命令都加上 `-f compose.yaml -f compose.netease.yaml`。

## 匿名歌詞保底

某個平臺沒有音源（比如沒接網易雲）或用不了時，網頁自己匿名去平臺網頁介面取歌詞、歌曲資訊和副歌，只用於歌詞匹配和本地歌、Navidrome 歌的
資訊匹配，不搜歌、不放歌、不登入：發出的是歌名、歌手、時長（酷狗找歌詞時帶上）和平臺的歌曲 id。請求經 gateway 的 `/api/lyric-proxy`（地址上帶 `use=fallback`）交給 backend，
backend 只放行 `shared/lyricFallbackHosts.mjs` 列出的介面，頁面帶來的 cookie 不轉給平臺。不用 `FOLIA_EXTRA_SOURCES`，也不需要額外的容器。
使用者可以在網頁的「設定 → 歌詞」或命令面板裡用「匿名歌詞與資訊保底」整個關掉；Docker 映象和桌面版一樣帶三家：網易雲、QQ 音樂、酷狗
（官方公共網頁站只帶後兩家，見 [外部網頁音源模組](../../docs/folium/web-sources.md) 的第 4 節）。

只想帶其中幾家（例如不讓這臺機器去問網易雲）：backend 的中轉讀容器環境變數 `FOLIA_LYRIC_FALLBACK_PLATFORMS`（逗號隔開的
`netease`、`qq`、`kugou`；設成空是一家都不放；不設是三家都放）。`compose.yaml` 沒有把它從 `.env` 傳進去，用一個覆蓋檔案設，
例如 `compose.lyric-fallback.yaml`：

```yaml
services:
  backend:
    environment:
      FOLIA_LYRIC_FALLBACK_PLATFORMS: qq,kugou
```

```bash
docker compose -f compose.yaml -f compose.lyric-fallback.yaml up -d --wait
```

以后每次 `pull`、`up` 都帶上這個覆蓋檔案。中轉從此拒絕沒列出的那家，不會有請求到那家平臺。頁面裡編進去的仍是三家（映象建置時定的）：
沒放行的那家網頁照樣會去問（歌詞頁照樣給它標「匿名」），每次都被中轉拒絕、拿不到結果。

## HTTPS 與瀏覽器安全上下文

`http://NAS-IP:18080` 可以使用線上搜尋、播放、歌詞與大部分視覺化，但區域網 IP 上的普通 HTTP 不屬於瀏覽器安全上下文。以下能力會不可用或降級：

- File System Access API：本機音樂目錄匯入、重掃和恢復授權不可用。
- Service Worker / PWA：不能可靠安裝或離線執行。
- OPFS：封面二進位制持久快取降級。
- 音訊裝置列舉和輸出裝置選擇不可用。
- 標準 Clipboard API 不可用，只有實現舊式回退的複製入口仍可能工作。

HTTP 與 HTTPS 是不同 origin。改用 HTTPS 后，HTTP 下的 IndexedDB、登入態、設定和本地曲庫索引不會自動遷移。

正式使用本機音樂時，推薦讓 NAS 現有反向代理終止 HTTPS：

```text
https://folia.example.com/  ->  http://127.0.0.1:18080
https://sync.example.com/   ->  http://127.0.0.1:13000
```

證書必須具有瀏覽器信任的完整合法證書鏈。未在客戶端安裝根證書的自簽名證書仍不屬於可信安全上下文。建議使用獨立根域/子域，不支援將應用掛載在 `/folia/` 子路徑。

反向代理應傳遞：

```text
Host
X-Forwarded-Host
X-Forwarded-Proto: https
X-Forwarded-For
```

同時把 HTTP 請求重定向到 HTTPS。反向代理在 NAS 宿主機執行時，可將 `FOLIA_HTTP_BIND` 和 `FOLIA_SYNC_BIND` 改為 `127.0.0.1`，避免繞過代理；若反向代理本身位於 Docker，請按 NAS 平臺要求連線代理網路或通過受防火牆保護的宿主機埠訪問。

File System Access API 還取決於瀏覽器支援；當前應使用桌面版 Chromium 系瀏覽器。HTTPS 本身不會讓 Firefox 或不支援該 API 的 Safari 獲得目錄選擇能力。

## 更新、回滾和維護

更新到 `.env` 指定版本：

```bash
docker compose pull
docker compose up -d
```

模板預設使用 `latest`，但 Docker 不會自動拉取更新，仍需執行上述 `pull` 命令。回滾時在 `.env` 中加入 `FOLIA_STACK_VERSION` 或 `FOLIA_SYNC_VERSION`，將其設為先前的 `A.B.C` 標籤，再重複以上命令。需要嚴格復現部署時也可以顯式固定版本。

資料庫位於 `FOLIA_SYNC_DATA_DIR`。備份前可停止 Sync Server：

```bash
docker compose stop sync-server
tar -czf folia-sync-backup.tar.gz ./data/sync
docker compose start sync-server
```

常用診斷：

```bash
docker compose ps
docker compose logs --tail=200 gateway backend kugou-api qq-api sync-server
curl http://127.0.0.1:18080/healthz
curl http://127.0.0.1:18080/api/healthz
curl http://127.0.0.1:18080/qq/login/status
curl http://127.0.0.1:13000/health
```

若只開發或執行 Sync Server，可在儲存庫根目錄執行：

```bash
docker compose -f deploy/docker/compose.sync.yaml up -d --build
```

## 本地映象驗證

```bash
FOLIA_IMAGE_NAMESPACE=folia-local SYNC_TOKEN=docker-check-token \
  docker compose -f deploy/docker/compose.yaml -f deploy/docker/compose.build.yaml config

docker compose -f deploy/docker/compose.yaml -f deploy/docker/compose.build.yaml build
./deploy/docker/scripts/smoke-test.sh
```
