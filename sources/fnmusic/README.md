# 飛牛音樂（`fnmusic`，僅桌面端）

Folia 內建的飛牛音樂音源模組（Folium 2.0）。原來是 `src/services/onlineMusic/UPSTREAMS.md` 裡的一節和
`docs/fnmusic-protocol.md`（現在是本目錄的 `PROTOCOL.md`），隨平臺搬到這裡。建置、佈局和依賴的規矩見 `dev/sources/README.md`。

- **上游**：使用者自己的飛牛（fnOS）NAS 上的飛牛音樂服務，走其網頁端 HTTP API（`/music/api/v1/...`，fnOS 內網服務）。登入 `POST /music/api/v1/user/password-login`（SHA-256 密碼摘要 + 32hex deviceId；2026-10-28 實測不需要 `authx` 簽名），後續請求帶裝置 Cookie（`music-token`）。介面路徑與答覆欄位見 `PROTOCOL.md`。
- **版本**：無外部 npm 包；協議按使用者機器上執行的 fnOS 網頁端實測。沒有要裝的依賴，`package.json` 裡沒有 `dependencies`。
- **怎麼用**：main 入口（`main/index.ts`）在主程序裡調 `main/fnmusicApiBridge.cjs` 的 `createFnmusicApiBridge({ store, safeStorage, mediaUrl })`：伺服器地址、token 與裝置 id 經 `api.legacy.store` 沿用遷移前的儲存鍵（`fnmusic-config`、`fnmusic-device-id`），配置用 `api.seal` 加密（加密不可用時只在本次執行內儲存）。請求由橋自己用 Node 的 `http` / `https` 發：私網地址（區域網 NAS 常見的自簽名證書）放行證書校驗，公網（FN Connect 中繼）嚴格校驗；`api.net.fetch` 是 Chromium 的網路棧，放不過自簽名證書，所以不用它。清單裡 `sources[].selfSignedUserServers: true` 如實宣告這一點：第三方與覆蓋副本的啟用確認窗口裡列出，內建副本不經確認，在「設定 → 音源」它那一行寫明。這只是宣告，放行與否仍由橋按私網 / 公網判斷，宿主管不到 Node 直連。播放與封面是兩條 `_media` 路由（`api.media.serve('stream')`、`api.media.serve('cover')`）：地址 `folia-mod://fnmusic/_media/stream?guid=…`、`…/cover?coverId=…&size=…` 不帶憑據，路由轉發到 NAS 時帶上 Cookie 與 Range，回答帶 `Access-Control-Allow-Origin: *`。遷移前存下的 `folia-fnmusic://` 地址由宿主交到同樣的路由（受信表的 `legacyMediaSchemes`）；只交給這個內建模組，別的模組接管短 id `fnmusic`（takeover）時這些舊地址回 404。client 經 `folium.rpc` 的 `request` 發操作名（`login`、`logout`、`request`、`stream`、`getStatus`），不經手憑據與 token。
- **我們不改上游**：Folia 不覆蓋 fnOS 網頁端檔案，不保留客戶端標識、簽名或協議實現，只適配其公開 HTTP 接口。
- **上游變了怎麼跟**：fnOS 網頁端改介面或欄位後，`main/fnmusicApiBridge.cjs` 的請求與 `client/fnmusicProvider.ts` 的歸一化要跟著改；登入失敗、介面返回變化以 `[FnMusic]` 字首日誌為準。
- **測試**：`test/unit/fnmusic/fnmusicProvider.test.ts` 經註冊著的模組音源（`test/unit/helpers/fnmusicSource.ts`）覆蓋歸一化、登入引數、翻頁、歌詞和封面地址；`test/unit/electron/fnmusicApiBridge.test.ts` 用替身測伺服器地址識別、中繼 Cookie、加密配置恢復和兩條媒體路由，並用假的 `api` 與假的 fnOS 服務測 main 入口接到 `api.*` 的那一層。

## 能力

表單登入（伺服器地址、帳號、密碼；地址可以是區域網 IP[:連接埠]、帶協議的地址，或一個純 FN ID——依次試 `https://<fnid>.5ddd.com`、`https://<fnid>.fnos.net`）、歌曲搜索、按 id 讀歌、歌詞（飛牛給的是 Folia 歌詞文件，交成 `folia` 格式的行軌，由宿主解析）、播放（原始檔案，只列一檔音質）、我的歌單與專輯列表、紅心、歌單 / 專輯 / 歌手的歌曲與詳情、紅心增刪、歌單加刪歌、建歌單。沒有推薦、探索頁、收藏歌單（網頁端沒有這個功能）。不是別的歌的歌詞來源。搜尋在沒登入時不列（`search@1` 的 `access: 'account'`，和遷移前「有登入的平臺算要帳號」一致）。

登入表單的文字和錯誤提示都在本目錄的 `locales/`：錯誤按錯誤碼顯示（`auth-required` 帳號或密碼錯，`network` 連不上，`unavailable` 地址不成形，`invalid-response` 讀不懂的答覆）。

## 目錄

| 位置 | 是什麼 |
| --- | --- |
| `mod.json` | 清單：`folium: 2`，音源 `fnmusic`，四種語言的名字 |
| `client/index.ts` | client 入口：接上請求通道，在第一個 `await` 前 `folium.sources.register` |
| `client/fnmusicProvider.ts` | 音源定義：`search@1`、`songs@1`、`playback.audio@1`、`lyrics@1`、`auth@1`、`library@1`、`catalog@1`、`mutations@1`，以及歸一化 |
| `client/fnmusicTransport.ts` | 經 `folium.rpc` 調 main 入口，橋的失敗翻成宿主的錯誤碼；封面路由的地址 |
| `main/index.ts` | main 入口：儲存、加密、兩條媒體路由與操作接到 `api.*` |
| `main/fnmusicApiBridge.cjs` | 原 `electron/fnmusic/fnmusicApiBridge.cjs`，協議換成媒體路由 |
| `locales/` | 短名、登入視窗、登入表單與它的錯誤提示；`zh-TW.json` 由建置生成 |
| `PROTOCOL.md` | 飛牛音樂伺服器協議的實測記錄 |
