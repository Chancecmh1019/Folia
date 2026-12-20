# QQ 音樂（`qq`）

Folia 內建的 QQ 音樂音源模組（Folium 2.0）。原來是 `src/services/onlineMusic/UPSTREAMS.md` 裡的一節和
`src/services/onlineMusic/README.md` 里 QQ 的幾段，隨平臺搬到這裡。建置、佈局和依賴的規矩見 `dev/sources/README.md`。

- **上游**：第三方庫 `@yakult-green-tea/qq-music-api`（儲存庫 yakult-green-tea/qq-music-api），代我們向 QQ 音樂的介面發請求。
- **版本**：3.3.9。本目錄的 `package.json`、根目錄 `package.json`（網頁版的 serverless 入口和單測用，釘死）和
  `deploy/docker/qq-api/package.json` 都是；升級時幾處一起改，連同各自的鎖檔案。
- **桌面端怎麼用**：包宣告成 `asar`，建置把它和它的依賴裝進 `deps.<指紋>.asar`。包在載入時自己起一個 HTTP 服務，所以 main 入口
  （`main/index.ts`）不在啟動時載入它：client 第一次問 `status`（要向後端發請求）時才拉起（`main/qqBackend.cjs` 的 `start`：找空連接埠、
  設好環境變數、從歸檔載入包、裝診斷鉤子，`main/qqApiStartup.cjs`），以後照答；頁面向 `http://127.0.0.1:<連接埠>` 發請求
  （`core/qqTransport.ts`）。狀態每次變化經 `folium.rpc` 的 `status` 推給 client。只用於匹配歌詞時宿主同樣一啟動就載入
  main 入口，後端同樣等第一次 `status`；歌詞與匿名搜歌（`musicu`）不用後端。模組停下（`onBeforeUnload`）或應用退出時關掉服務；再啟用時宿主清掉模組目錄的
  模組快取（含歸檔裡的包），`status` 拉起的是新的一個。
  - 登入會話由 `main/qqAuthSessionRepository.cjs` 存：`api.legacy.store` 沿用遷移前的儲存鍵（`QQ_API_AUTH_SESSION_V1`），用
    `api.seal` 加密；包的裝置標識檔案照舊在 `<userData>/qq-auth-state/qq-device.json`（受信表認領的資料夾）。窗口裡只有 opaque 的
    `qqmusic_session`（頁面儲存 `online_provider:qq:cookie`），QQ 的憑據不交給視窗。
  - 診斷與自檢：後端登記在 `api.diagnostics`，登入視窗的診斷報告與自檢經 rpc 的 `diagnostics`、`selfCheck` 取（上游連線由宿主按
    域名補上）；報告裡 QQ 這一份由 `core/qqLoginDiagnostics.ts` 排，自檢在 `core/qqSelfCheck.ts`。
  - 媒體跨域經 `api.media.allow`（`qq.com`、`*.qq.com` 與 `y.gtimg.cn`）。
- **網頁版怎麼用**：網頁版不載入模組，`src/services/onlineMusic/web/qq.ts` 用 `core/` 的 `createSource` 和網頁的 transport 自己註冊
  （`src/services/onlineMusic/web/foliumWebSource.ts`）。伺服器使用套件的 `./serverless` 匯出，Cloudflare 入口是 `worker/qq.ts`，掃碼登入通道在 `worker/qqQrChannel.ts`。兩邊都掛在 `/api/qq`，`VITE_QQ_API_BASE` 填
  `/api/qq`；沒配置時這個音源列為沒配好。
- **不經後端的請求**：匿名搜歌與歌詞（`core/qqLyricProvider.ts`）、按數字 songid 查歌和批次查歌、歌手別名（`core/qqArtistAliases.ts`，
  `GetSingerDetail` 的 `ex_info.foreign_name`，給宿主跨源匹配用）（後兩種經 `core/qqTransport.ts` 的
  `requestQqMusicu`）直接向 QQ 的 musicu 發匿名請求。桌面端由 main 入口發（rpc `musicu`：只發這一個固定地址，不帶會話，經
  `api.net.fetch`），網頁版經前端同源的 `/api/lyric-proxy`。網頁中轉只放行 `shared/lyricProxyHosts.mjs` 列出的 musicu 子請求和
  引數範圍：每種子請求（module 與 method）先登記在 `core/qqMusicuCalls.ts`（型別上只收登記過的），多發一種、改了引數，要同時改那張表
  （`test/unit/services/lyricProxyRelays.test.ts` 用這裡的程式碼拼請求核對，並核對登記表與放行表一一對應）。
- **我們改了什麼**：不改包。`worker/qq.ts` 只把宿主的路徑還原成包認識的路徑。部署細節（Cloudflare、
  Docker、裸 Node 四种）在 [`docs/qq-music-deployment.md`](../../docs/qq-music-deployment.md)。
- **上游變了怎麼跟**：
  - `test/unit/onlineMusic/qqServerlessClosure.test.ts` 讀真的包：`./serverless` 的依賴裡不能有別的 npm 包和 `node:*`，
    `process.env.*` 要能在編譯時換掉。升級後這條最先告訴您網頁版還能不能部署。
  - `test/unit/onlineMusic/qqServerlessAdapter.test.ts`、`qqTransport.test.ts`、`test/unit/electron/qqApiStartup.test.ts` 用替身，
    抓不到包的介面變化；`qqTransport.test.ts` 這些經註冊著的模組跑（`test/unit/helpers/qqSource.ts`）。
  - 包的路徑（`/getMusicPlay/:songmid` 這類）寫在 `core/qqTransport.ts` 開頭的操作表裡，包改了路徑要跟著改這張表。
  - 升級改幾處的版本和鎖檔案，並驗證 Worker 路由。
  - 按數字 songid 查歌不走后端：3.3.3 的 `/getSongInfo` 把 songid 當字串交給 QQ，QQ 只認數字（2026-10-21 實測），serverless 的
    這條路由 songmid 必填。上游修好後也不改回來：使用者自己部署的後端版本跟不上。QQ 改了 musicu 的協議或子請求上限時，用
    `node test/manual/qq_musicu_song_detail_probe.mjs` 複查（加 `--relay <網頁部署的源>` 查中轉出口）。

- **已知情況（暫不處理）**：上游包載入時調 `app.listen(PORT)`，不帶地址，所以本地後端監聽所有網路卡，不只 `127.0.0.1`：同一區域網裡
  的別的裝置在系統防火牆放行時也能連上它（埠每次拉起時找一個空的）。頁面只向 `127.0.0.1:<連接埠>` 發請求。遷移成模組之前就是這樣；
  要改得替換包的 `app.listen` 或在載入前改寫監聽地址，維護者 2026-11-21 定：暫不處理，不改程式碼。

## 能力

掃碼登入（QQ、微信、QQ 音樂 App）、歌曲 / 專輯 / 歌單搜尋、歌曲詳情、按音質降級取地址（都不給時要試聽片段）、QRC 逐字歌詞
（也是別的歌的歌詞來源，`lyrics@1.crossSource`，在來源列表裡叫 `name.lyrics`；停用后仍可只用于匹配，`keepForMatching`）、
本地歌的後設資料匹配（`songs@1.metadataMatch`）、帳號的歌單與收藏、紅心、音樂雲盤、聽歌排行（本週、年度）、歌單 / 專輯 / 歌手詳情、
每日推荐、私人 FM、猜您喜歡電臺（帶模式）、推薦歌單、音樂偏好、探索頁、歌單增刪歌與收藏、建歌單、封面按尺寸要（`covers@1`）。

歌的 id 是 songmid，`lyricIds.qq` 也是它；數字 songid 記在歌的 `data`（`songId`），歌詞與單曲詳情按它問。集合身份一律用 mid，
數字 `albumid` / `singer.id` 會被上游拒收（返回 HTTP 200 但 `code` 非 0，只表現成空白頁）；沒有 mid 的歌手、專輯 `ref: false`。
歌的 `data` 是遷移前的 `providerData`，舊的佇列與歷史照舊讀得回來。

- 掃碼登入（`core/qqProvider.ts` 里的 `auth`，加上 `core/qqLoginFailure.ts`、`core/qqBackendDeclaration.ts`、`core/qqSessionRefresh.ts`）：
  后端宣告了 `qqmusic`（QQ 音樂 App 掃碼）、會話又不是 `sealed`（桌面版、Docker、Node）時只給這一種、直接出碼，手機 QQ、微信、
  QQ 音樂 App 都能掃；Serverless 照宣告給選項。`/login/channels` 的 `sessionMode` 由 `qqBackendDeclaration.ts` 記下。
  `qqSessionRefresh.ts` 確認登入還在後調一次 `/login/refresh`、之後每小時一次：`sealed` 的後端換了 token 就存下來，stored 後端在同一個
  token 下續期（答 `rotated: false`）；沒有這條路由的舊後端第一次回 404，之後不再問。後端認出的失敗原因（`failureHint`）由
  `qqLoginFailure.ts` 分成稍後再試、平臺拒絕和掃錯 App；登入裝置滿了時，登入視窗第二行說去 QQ 音樂 App 哪裡移除裝置（桌面版另看
  後端快照裡換憑據那一步的上游碼）。登入方式的圖示在 `core/qqLoginIcons.ts`（字和顏色，不用平臺的商標）。
- 會話：同源 base 用 `X-QQ-Session` header 送裸 token，外部 URL 與桌面版維持 `?cookie=` 送整串 cookie，兩者語義不同不可互換。
  桌面版這次沒有系統加密、讀不出儲存庫時，存著的 session 這次不帶（按遊客請求）也不刪，讀帳號報 `unavailable`；只有登入才有的欄目、
  推薦、收藏狀態、試聽按遊客走（`hasUsableQqSession`）。這次執行裡一掃碼登入，儲存庫就把讀不出的那份刪掉，main 入口從此答「讀得出」
  （`status` 的 `sessionStoreUnreadable` 每次現問）。別的路由回 401 時 transport 先問一次 `login_status`（同一時間只問一次），
  後端不再認出這個使用者、存著的又還是那個 session 才刪。
- 請求與歸一化：`core/qqTransport.ts`（操作表、兩種 transport、會話）、`core/qqNormalize.ts`；推薦（日推、猜您喜歡、推薦歌單、
  音樂偏好）在 `core/qqRecommendations.ts`、`core/qqGuessYouLike.ts`、`core/qqPreferences.ts`；寫入（自建歌單加歌刪歌、收藏歌單、
  收藏狀態、紅心、收藏專輯、建歌單）在 `core/qqMutations.ts`，寫入走 POST + JSON 正文，只送一次、不重試；只有本人的普通目錄
  （1–199，非「我喜歡」、無系統標記）可以加歌刪歌，「我喜歡」走紅心。單曲詳情在 `core/qqSongDetail.ts`（按數字 songid 直髮 musicu，
  一批 25 個）。搜歌在 `core/qqSearch.ts`：有會話時走後端的 `/search` 帶會話搜（匿名搜歌常被上游以 2001 風控拒絕），沒有會話或後端
  用不了時退回匿名直連；被拒一律報錯，不當成搜不到。
- 試聽：所有音質都沒給連結、又有會話時，多要一次試聽檔案，拿到就交出 `preview: true` 的片段（`core/qqPreview.ts`）；有檔連不上、
  標準音質又沒回空連結時不要試聽，照「連不上」報，交給播放那邊再要。失敗的情況由 `core/qqFailure.ts` 說。取連結只認請求的那首
  自己的條目：後端 3.3.7 起一定給它（拿不到時是空連結），回包裡別的條目是別首歌，不拿來頂替。
- 下架與替代版本（`core/qqAvailability.ts`）：歌曲條目的 `action.switch` 帶 bit 27（`0x8000000`）時，官方各端都放不了（下架，
  多數只剩 MV），歸一時記成 `data.takenDown`，`songs@1.getAvailability` 答 `unavailable` / `taken-down`；別的歌一律 `unknown`，
  會員、地區這些限制照舊在播放時才知道。宿主遇到下架的歌會先問 `getReplacement`，它問後端的 `/song/replacement`（要會話；
  后端 3.3.9 起下架的歌也會找），找到能放的其他版本就由宿主的對話方塊讓聽的人選；沒會話、舊後端（404）或沒有能放的版本時回 null。
- `core/qqLists.ts`：當成集合開啟的排行榜、電臺（探索頁的卡片，`data.list` 記是哪一種）和音樂雲盤（`/user/cloud`，只列對得上曲庫、
  `playable` 的歌）。`core/qqListeningRank.ts`：聽歌排行。
- `core/qqExplore.ts`：QQ 的探索頁，個人化的在前（刷歌模式 `/recommend/radar`、每日 30 首、客戶端首頁 feed、推薦歌單與榜單），
  往下相似歌曲和公開的欄交替（新歌速遞與新碟上架、榜單的歌、歌單分類、登入後的電臺）。第一頁宣告 `refreshReadsAnew`：每次換一批
  整頁重讀。
