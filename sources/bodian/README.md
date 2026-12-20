# 波點（`bodian`，僅桌面端）

Folia 內建的波點音樂音源模組（Folium 2.0）。原來是 `src/services/onlineMusic/UPSTREAMS.md` 裡的一節，隨平臺搬到這裡。
建置、佈局和依賴的規矩見 `dev/sources/README.md`。

- **上游**：庫 `bodian-music-api`（儲存庫 Mintcolour/bodian-music-api），請求籤名、掃碼、目錄、播放、曲庫、寫入和歌詞解碼都在包裡。
- **版本**：0.1.2，釘死在本目錄的 `package.json`（建置核對裝著的版本）和根目錄 `package.json`（包從儲存庫根的 `node_modules` 找）。升級時兩處一起改。網頁版沒有波點，Docker 裡也沒有。
- **怎麼用**：main 入口（`main/index.ts`）在主程序裡直接調包，不起服務也不開埠，包打進 `index.cjs`；client 經 `folium.rpc` 的 `request` 發操作，main 入口只放行包匯出的 `BODIAN_OPERATIONS` 里的操作（`main/bodianApiBridge.cjs`）。桌面介面簽名的是「GET 帶 JSON 正文」，所以請求走 `api.net.request`（Electron 的 ClientRequest，web fetch 不許 GET 帶正文）。會話存在 `main/session.cjs`，經 `api.legacy.store` 沿用遷移前的鍵（`BODIAN_SESSION_V2`、`BODIAN_DEVICE_ID`），用 `api.seal` 加密；音訊和封面的跨域在 `main/mediaCors.cjs`，經 `api.media.allow` 的 `test` 登記。
- **我們改了什麼**：不改包。協議上的問題在包的儲存庫裡修好、發新版本，Folia 再升級依賴。
- **上游變了怎麼跟**：規則和驗收步驟見 [`docs/bodian.md`](../../docs/bodian.md) 的“會話”“驗證”兩節（版本必須釘死，鎖檔案只用 npm 上的版本）。測試裡 `test/unit/onlineMusic/bodianAlbumPaging.test.ts`、`test/unit/gridView/bodianCollectionPaging.test.ts`、`test/unit/onlineMusic/loginFailurePlatforms.test.ts` 用真的 `createBodianApi`，只把發請求的那一層換成測試裡寫好的答覆：包的介面或翻頁規則變了，這幾條會失敗。`test/unit/electron/bodianApiBridge.test.ts` 管會話、操作白名單和 main 入口的接線。

## 目錄

| 位置 | 是什麼 |
| --- | --- |
| `mod.json` | 清單：`folium: 2`，音源 `bodian`，四種語言的名字 |
| `client/index.ts` | client 入口：接上請求通道，在第一個 `await` 前 `folium.sources.register` |
| `client/bodianProvider.ts` | 音源定義：每個能力族一組成員（`search@1`、`songs@1`、`playback.audio@1`、`lyrics@1`、`auth@1`、`library@1`、`catalog@1`、`mutations@1`、`recommendations@1`、`covers@1`） |
| `client/bodianTransport.ts` | 經 `folium.rpc` 調 main 入口，包的錯誤碼與原話原樣交給宿主 |
| `client/bodianNormalize.ts` | 原始記錄 → 公開契約的 DTO |
| `client/bodianCatalog.ts`、`bodianLibrary.ts`、`bodianMutations.ts` | 目錄、曲庫、紅心與歌單增刪 |
| `client/bodianLyrics.ts` | 歌詞交原始文本軌（LRC、逐字的 awlrc），純音樂按宿主的規則判 |
| `client/bodianCovers.ts` | 酷我圖床的尺寸規則（原宿主 `coverUrl.ts` 的 `kuwo` 一行） |
| `client/bodianFailure.ts` | 包的錯誤碼與原話的意思 |
| `main/index.ts` | main 入口：會話、請求、媒體跨域接到 `api.*` |
| `main/bodianApiBridge.cjs`、`session.cjs`、`mediaCors.cjs` | 原 `electron/bodian/` 的三個檔案，原樣搬來 |
| `locales/` | 短名和登入視窗的文字；`zh-TW.json` 由建置生成 |
