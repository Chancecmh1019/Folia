# 酷狗音樂（`kugou`）

Folia 內建的酷狗音樂音源模組（Folium 2.0）。原來是 `src/services/onlineMusic/UPSTREAMS.md` 裡的一節，隨平臺搬到這裡。
建置、佈局和依賴的規矩見 `dev/sources/README.md`。

- **上游**：第三方庫 KuGouMusicApi（MakcRe/KuGouMusicApi），包名 `kugoumusicapi`。另有一處直接調酷狗舊的公開手機介面
  `https://m.kugou.com/app/i/getSongInfo.php`，在 `/song/url` 拒絕一個 hash 時用來取播放地址；匿名搜尋直接調酷狗安卓客戶端的簽名搜尋
  `http://complexsearch.kugou.com/v2/search/song`（兩個請求怎麼拼在 `core/kugouRequests.ts`）。
- **版本**：v1.6.0。不是從 npm 裝的，是 GitHub 上這個標籤的原始碼包：本目錄的 `package.json`、根目錄 `package.json` 和
  `deploy/docker/kugou-api/package.json` 都寫 `https://github.com/MakcRe/KuGouMusicApi/archive/refs/tags/v1.6.0.tar.gz`
  （建置核對裝著的版本；包從儲存庫根的 `node_modules` 找）。升級時幾處一起改，連同各自的鎖檔案。
- **桌面端怎麼用**：包宣告成 `asar`（它載入時掃自己的 `module/` 目錄逐個 require，要真實的檔案佈局），建置把它和它的依賴裝進
  `deps.<指紋>.asar`。main 入口（`main/index.ts`）第一次請求前設 `process.env.platform = 'lite'`，再從歸檔載入它，交給
  `main/kugouApiBridge.cjs` 直接呼叫它的函式，不起本地服務。裝置 cookie 和登入態由橋存：`api.legacy.store` 沿用遷移前的儲存鍵
  （`KUGOU_API_SESSION_V2`，舊的明文 `KUGOU_API_SESSION_V1` 寫成 V2 後刪掉），用 `api.seal` 加密；加密不可用時只在記憶體裡。
  client 經 `folium.rpc` 的 `request` 發操作；匿名搜尋和舊播放資訊介面也由 main 去問（`anonymousSearch`、`legacyPlayInfo`，main
  自己拼地址，經 `api.net.fetch`）。窗口裡只留帳號 id 的提示（頁面儲存 `online_provider:kugou:userid`），憑據不交給視窗。
  酷狗的一個媒體 CDN（`fs.youthandroid2.kugou.com`）證書名不對：清單的 `certificateExceptions` 只放寬它的
  `ERR_CERT_COMMON_NAME_INVALID`；媒體跨域經 `api.media.allow`（`kugou.com` 與 `*.kugou.com`）。
- **網頁版怎麼用**：網頁版不載入模組，`src/services/onlineMusic/web/kugou.ts` 用 `core/` 的 `createSource` 和網頁的 transport 自己
  註冊（`src/services/onlineMusic/web/foliumWebSource.ts`）：請求發到 `VITE_KUGOU_API_BASE`，會話在頁面儲存裡（和遷移前同一組鍵），
  匿名搜尋、舊播放資訊介面和封面經歌詞代理。歌詞代理只放行 `shared/lyricProxyHosts.mjs` 列出的地址、引數和封面路徑：改了這兩個
  請求的引數或封面出現新路徑，要同時改那張表（`test/unit/services/lyricProxyRelays.test.ts` 用這裡的程式碼拼請求核對）。
- **VIP 地址**（只有桌面版）：`/song/url/new`（包的 `song_url_new`，酷狗的 `/v6/priv_url`）要 VIP 憑據 `vip_token`，掃碼登入不給，由橋在主程序裡用
  `login_token` 續期會話取得（同一帳號、同一 token 才收；每次執行續一次，之後六小時一次，有沒有拿到憑據都一樣；酷狗拒絕續期時
  十分鐘後再問，問不到或八秒沒答時一分鐘後再問）。已經存著憑據時邊用邊續期，不等；還沒有憑據時播放等續期（最多八秒），沒有憑據
  就不去問酷狗。網頁版的會話拿不到這個憑據，不走這條。加密的容器（kgm、mflac 等）跳過，退到低一檔。
  答覆裡 `priv_status` 不是正數、帶 `fail_process` 或文件小于 200 KB 的是試聽，不用。取地址的順序和試聽的判斷照
  [zzyoxml/md3Music](https://github.com/zzyoxml/md3Music)（PR #1312）。
- **我們改了什麼**：沒有改包；Docker 映象跑同一個 `patch-music-api-client-ip.mjs`，改包的 `server.js`。
- **上游變了怎麼跟**：
  - 介面的引數和答覆按 `docs/ku-go-api-docs.md` 對；開發時怎麼用真的服務對齊，見 skill `kugou-provider-alignment`。
  - 升級改幾處的原始碼包地址和各自的鎖檔案。
  - 測試：`test/unit/electron/kugouApiBridge.test.ts` 用替身代替包，`test/unit/kugou/kugouMain.test.ts` 測 main 入口接到
    `api.*` 的那一層；`test/unit/onlineMusic/kugouTransport.test.ts`、`kugouProvider.test.ts` 經註冊著的模組跑，用替身代替請求
    （`test/unit/helpers/kugouSource.ts`）：抓得到我們自己的解析錯，抓不到上游改了答覆。`test/manual/fakeSourceNetwork/kugou.mjs`
    是桌面版手測用的假網路。

## 能力

掃碼登入（概念版會員的每日領取照舊在讀帳號時做）、歌曲 / 專輯 / 歌單搜尋（沒有登入時走匿名搜尋，帶憑據搜尋空了退回匿名）、
歌曲詳情、按音質降級取地址（登入著時先問 VIP 地址 `/song/url/new`，再按音質問 `/song/url`，都不給時問收藏頁上下文和舊介面；雲盤歌走雲盤地址）、KRC 逐字歌詞與副歌段（也是別的歌的歌詞來源，
`lyrics@1.crossSource`，在來源列表裡叫 `name.lyrics`）、本地歌的後設資料匹配（`songs@1.metadataMatch`）、帳號的歌單與收藏專輯、
「我喜歡」歌單作紅心、音樂雲盤、聽歌排行（最近一週、所有時間）、歌單 / 專輯 / 歌手詳情、每日推薦、私人 FM、推荐卡片
（六張，作虛擬歌單）、歷史日推、歌單增刪歌與收藏、專輯收藏、封面按尺寸要（`covers@1`）。

歌的 id 是大寫的 hash，`lyricIds.kugou` 也是它（宿主還在頂層的 `kgHash` 讀它）。沒有酷狗 id 的歌手給 `kugou-artist-<序號>`，
不能開啟（`ref: false`）。歌的 `data` 是遷移前的 `providerData`（hash、mixSongId、albumAudioId、catalogLookupId、albumId、
fileId、originalName），舊的佇列與歷史照舊讀得回來。

要地址、讀集合沒有成功時，情況由 `core/kugouFailure.ts` 說：main 入口沒在跑或沒能載入包是 `local-service-stopped`；
酷狗答了卻沒給地址是 `no-audio`（沒有登入時可能是要登入）；帶著酷狗 error_code 的是 `refused`；到了時限的是 `unreachable`。
登入失敗由 `core/kugouLoginFailure.ts` 說。
