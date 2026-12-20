# Omni 線上音樂層

`src/services/onlineMusic/omni.ts` 是普通線上歌曲資料的唯一公開入口。元件、hook、store 和普通 app service 不得直接呼叫具體 provider、registry、transport 或 raw API；只有明确的跨 provider 編排，或 provider adapter/transport 自身，才可以使用 provider-explicit 層。

## Layer map

```text
UI / hooks / stores / app services
  -> omni.ts
       -> providerRegistry.ts
            -> 內建音源模組（sources/<id>/，經 folium.sources 註冊；網頁版由 web/<id>.ts 註冊 core）
       -> account/（各平臺帳號共用的邏輯，只從 omni 進入）
       -> login/（登入失敗的分類和請求時限，不認識任何平臺）
       -> providerAccountCache.ts / providerStorage.ts
  -> src/types/onlineMusic.ts（共享合同）
```

各平台的 `<id>Provider.ts` 和 `<id>Transport.ts` 都在各自音源模組的 `sources/<id>/core/` 里（例如 `sources/qq/core/qqProvider.ts`）。網易雲不隨包（受信表 `electron/modSystem/builtinSources.cjs` 里是 `external` 行），由外部音源模組接管。

內建平臺都已遷成音源模組（網易雲不再隨包，見受信表的 external 行），宿主 registry 不再靜態註冊任何一家（`BUILT_IN_SOURCE_ORDER` 只留它們的順序）。波點接入狀態、介面與剩餘驗收見
[`docs/bodian.md`](../../../docs/bodian.md)；支援喜歡與自建歌單歌曲增刪，收藏寫入尚未實現。Navidrome 是獨立的 Subsonic 服務，入口是 `src/services/navidromeService.ts`，不屬於 Omni provider。

登入的分工：provider 把后端的回答翻成 `LoginState`。失敗帶著平臺的原話（`message`）和事實（`failure`：碼、原話、HTTP 狀態、要等多久，或者直接點名的情況，比如 QQ 的登入裝置超限 `device-limit`）；這一次檢查在網路這一層沒拿到回答、碼在平臺那邊還有效時標 `transient`，登入接著檢查。要碼與生成二維碼拿不到 key / 圖片時直接拋錯，不交出空值。情況怎麼分在 `login/loginFailureCase.ts`，平臺自己的碼是什麼意思由它的 `describeLoginFailure` 說。登入失敗後由登入呼叫一次 `omni.runLoginSelfCheck` 主動自檢（平臺的 `auth@1.runLoginSelfCheck`，例如 `sources/qq/core/qqSelfCheck.ts`），結果進診斷報告；`omni.getLoginDiagnostics` 的 provider 段每一行都由 `login/loginDiagnosticReport.ts` 的 `diagnosticLine` 寫，放進去的文字先洗過：登入憑據、IP 和帳號不進報告。

識別網路層失敗用 `shared/networkErrorText`（`.mjs` 給渲染程序，`.cjs` 給主程序，內容一致）。

要地址、讀集合沒有成功時，失敗分成有名字的情況（`failure/onlineFailureCase.ts`，不認識任何平臺；平臺自己的碼是什麼意思由它的 `describeFailure` 說），提示條按情況說發生了什麼、該做什麼，再引平臺的原話（`failure/onlineFailureTexts.ts`）。要地址連不上時先自己再要兩次（到了時限的請求只再要一次），並提示正在重試；平臺要求稍後再試而說了等多久時，到點之前這個平臺的地址點歌和預取都不再去要；沒說多久、或平臺的服務出了錯（5xx）時只讓預取先停 30 秒（`failure/onlineRequestCooldown.ts`）。播放時失敗只按情況說，從不回寫歌曲的可用性、預取或快取。

每個平臺靠哪個庫或哪個服務拿資料、版本釘在哪、上游變了怎麼跟，見同目錄 [`UPSTREAMS.md`](UPSTREAMS.md)。

## 接入一個新平臺

Folium 2 起一個平臺就是一個**音源模組**：儲存庫裡的放在 `sources/<id>/`，經 `folium.sources.register` 註冊進宿主的登入檔，宿主自己的程式碼裡沒有任何一家的靜態註冊、主程序塊或 preload 通道。以前「`src/services/onlineMusic/<id>/` 加 `electron/<id>/`、在 `providerRegistry.ts` 里 import 並登記、在 `main.cjs` / `preload.cjs` / `vite-env.d.ts` 加通道」的做法全部作廢。

先讀這三份：[`docs/folium/sources.md`](../../../docs/folium/sources.md)（音源模組怎麼寫、能力、`playback.surface`、main 入口的 `api`）、[`sources/README.md`](../../../sources/README.md)（儲存庫裡的音源要守的規矩）、[`dev/sources/README.md`](../../../dev/sources/README.md)（建置、依賴的做法、打包）。簽名以生成的 [`docs/folium/api.md`](../../../docs/folium/api.md) 為準。現成的例子：只在桌面、依賴打進 bundle 的 `sources/bodian/`（最短）、帶 core 和網頁版的 `sources/kugou/`、帶依賴歸檔的 `sources/qq/`。

下面用 `foo` 代表新平台的短 id。`OnlineProviderId` 是開放的字串，不用改型別。

### 必須做的

1. **目錄**：`sources/foo/`，目錄名就是短 id。里面是 `mod.json`（`folium: 2`、`sources[{ id: 'foo', name: 四種語言, requires }]`、`client`、`main`、`locales`）、`package.json`（上游庫釘死版本，`folia.dependencies` 寫做法）、`README.md`（這一家靠哪個上游、版本釘在哪、我們改了什麼、上游變了怎麼跟，見 `UPSTREAMS.md` 的規矩）、`locales/` 的 zh-TW、en、ja、ko 四份。原始碼只能 import 自己目錄裡的檔案、`@folia/folium`（型別）、`@folia/folium-source-kit` 和聲明瞭的包，不 import `src/`、`electron/`（Dedicatus D130）。
2. **受信表**：`electron/modSystem/builtinSources.cjs` 加一行：模組 id → 短 id，以及它要認領的舊 electron-store 鍵、session 分割槽、userData 目錄、原生件（新平臺一般都是空的）。內建清單校驗要求模組 id 在這張表裡、目錄名是那一行的短 id（`dev/sources/manifestCheck.mjs`）。
3. **client**（`client/index.ts`）：`activate(folium)` 裡先接上請求通道（`folium.rpc`），在第一個 `await` 之前 `folium.sources.register(...)`。音源定義按能力族寫成員（`search@1`、`songs@1`、`playback.audio@1`、`lyrics@1`、`auth@1`……），宿主的開關由實現了哪些能力推導；平臺的錯誤換成 `folium.sources.error(code, …)`；介面文字全走模組自己的語言表（`folium.i18n.key`），宿主語言包裡不加這一家的 key；記號是一個字加一個顏色，不用平臺的商標圖。
4. **main**（`main/index.ts`，要在主程序裡請求時才有）：`activate(api)` 只做接線。請求用 `api.net`（Electron `net`，可用自己的分割槽），憑據用 `api.seal` 加密后放 `api.legacy.store` 認領的鍵或清單 `secrets` 的槽，不交給視窗；音訊要特殊請求頭、跨域或會重定向的用 `api.media.allow`，要自己出流的用 `api.media.serve`；收尾用 `api.onBeforeUnload` / `onBeforeQuit`。視窗經 `folium.rpc` 調它（`api.rpc.handle`），宿主只放主視窗的呼叫進來。
5. **順序**：九家內建音源在切換器、登入視窗、搜尋命令裡的位置由 `providerRegistry.ts` 的 `BUILT_IN_SOURCE_ORDER` 定，沒列進去的排在它們後面、按註冊先後。新的內建平臺要固定位置就加進去；是歌詞來源的，歌詞來源表 `src/utils/lyrics/lyricSources.ts` 的 `BUILT_IN_ORDER` 同理。
6. **架構檢查要認得新平臺**（D123）：`dev/dedicatus/checks/platformNames.mjs` 的 `PLATFORM_NAMES` 加上平台的名字（id 和中文名）；平臺目錄之外提到它的檔案在 `dev/dedicatus/platformNamePlaces.mjs` 裡登記行數和原因（`node dev/dedicatus/checks/platformNames.mjs --files` 列出這些檔案和數字，數字降了用 `npm run dedicatus -- --prune` 收）。界面、hook、store 不能 import `sources/` 的規則（D131）已經擋住所有平臺，不用再加名字。新的儲存鍵登記進 `dev/dedicatus/storageKeys.mjs`（主程序和平臺會話的鍵）或 `src/services/settingsTransfer/settingDestinations.ts`（渲染程序的鍵，寫明去向）（D507），寫登入憑據的函式登記進 `dev/dedicatus/credentialWriters.mjs`（D604）。
7. **測試**放 `test/unit/foo/`：歸一化、翻頁、錯誤答覆這些用的人看不出來的邏輯，用量到的最小答覆做資料；main 入口用假的 `api` 驅動（升級來的會話照讀、只碰認領的鍵、請求走哪條 net、媒體規則）。要經宿主登入檔測的檔案第一行寫 `// @builtin-sources`，`test/unit/helpers/builtinSources.ts` 會在 `beforeAll` 裡註冊儲存庫裡的音源（測試檔案頂層還拿不到）。
8. **建置與實測**：`npm run sources:build` 出 `dist-mods/foo/`（`npm run dev:electron` 會 watch 著建置），開發版以內建層級載入它；桌面實測按 `run-desktop` skill 走。拿不到真帳號時可以照 `test/manual/fakeSourceNetwork/` 給它寫一張假網路路由表，驗證的是管道，不是真實介面。

### 網頁版

網頁版沒有模組執行時。要在網頁版也能用的平臺，把區分桌面與網頁的那部分抽成 `sources/foo/core/`：`createSource(env)`，桌面的 client 注入 `folium.rpc` 和 `folium.sources.pageStore`，網頁由 `src/services/onlineMusic/web/foo.ts` 注入 `VITE_FOO_API_BASE` 的 HTTP 傳輸和 `providerStorage`（照 `web/kugou.ts`）。宿主只有 `src/services/onlineMusic/web/*` 可以 import `sources/*/core`（D131）。安裝包和網頁版帶哪幾家由建置引數決定，見 `dev/sources/README.md`。

沒編進建置的平臺，網頁版還可以在啟動時載入部署者配置的外部網頁音源模組（`web/externalWebSources.ts`），介面和配置見 [`docs/folium/web-sources.md`](../../../docs/folium/web-sources.md)。

### 按需要做的

- 探索頁：見同目錄 `EXPLORE_ADAPTER.md`（`explore@1`）。
- 電臺頁籤和音質檔位：見 `EXPLORE_ADAPTER.md` 最後一節。
- 推薦偏好（帳號上那份會影響推薦的設定）：見下面「推薦偏好」。
- 應用開著時要盯著的東西（比如本地服務起不來）：`handle.notify(...)`，由 `src/components/app/useProviderNotices.ts` 統一顯示。
- 登入要靠的本地服務：`auth@1.localService`，登入視窗會顯示它的錯誤和重啟按鈕；登入診斷與自檢用 main 入口的 `api.diagnostics`。
- 跨源歌詞匹配的來源：`lyrics@1.crossSource`（只知道 id 時直接取歌詞再加 `songIdOf`）。哪個來源此刻參加匹配由 `crossSource.ts` 統一判斷（沒註冊、沒配好、要帳號沒登入的都跳過）。
- 跨源歌詞匹配搜不到時換個名字再搜：`lyrics@1.getSearchAlias` 回原名和歌手，`getAlternateArtistName` 回歌手在別處的寫法。歌名去掉的部分是伴奏一類標記時不換名字搜；歌名的譯名和說明常是「某劇主題曲」一類文字，不當別名。
- 本地歌匹配線上資訊：`songs@1.metadataMatch`（要有 `search@1`）。匿名就能配歌詞或資訊的音源，使用者可以把它設成「只用於匹配」；內建的在清單裡標 `keepForMatching`，全新安裝沒勾它時落到這個狀態。
- 命令面板：「搜某平台的歌」（`search-<id>`）和「啟用 / 只用于匹配 / 停用某平台」（`source-*-<id>`）按登入檔和主程序的音源狀態自動生成，不用改。
- 封面按尺寸取圖：`covers@1`。認不出的封面按原圖用。
- 新的快取鍵：用 `providerStorage.ts` 的 `online_provider_<id>_...` 字首就不用改（「清除資料」按這個字首清）；新的字首要登記到 `src/services/repositories/cacheRepository.ts` 的 `getCacheTableName` 和 `matchesCategory`。

### 不用改的

- 登入介面 `src/components/login/`：平臺的記號、標題、說明、失敗說明都由音源宣告，介面經 omni 去問。
- 登入失敗的分類和請求時限（`login/`）。
- 帳號狀態：`src/stores/useOnlineProviderAccountStore.ts`、`providerAccountCache.ts`、`account/accountRead.ts`。
- 平臺切換：`omni.ts` 的 `getProviderSummaries` 按登入檔列出，只列音源狀態（`sourceStates.ts`）是啟用的；只用於匹配的音源只在 `getMatchingProviderSummaries` 裡（按沒登入給出），見下表“provider 狀態”一行。
- 設定頁（「設定 → 音源」按主程序的音源狀態列出每個音源）。
- 探索頁的介面和頁面資料（`src/components/app/home/explore/`、`src/stores/useExploreFeedStore.ts`）。
- `electron/main.cjs`、`electron/preload.cjs`、`src/vite-env.d.ts`：音源只經模組系統的 `folium.rpc` 和 `api.*`，不加平臺專屬的主程序塊和通道。

### 第三方的音源模組

不進 Folia 儲存庫、由第三方釋出的音源模組用的是同一套介面，見 [`docs/folium/sources.md`](../../../docs/folium/sources.md)；它沒有受信表的那一行（不能認領內建平臺的舊資料），裝在使用者的模組目錄裡，啟用要經使用者確認。Folium 1 的實驗介面 `omni.providers` 還能用，能力少得多，遷過來的步驟在同一份文件裡。

## Public contract

呼叫前先看 `omni.ts` 的方法和 `src/types/onlineMusic.ts` 的型別。常用入口按能力分組：

| 能力 | Omni 方法/區域 | 結果/邊界 |
| --- | --- | --- |
| provider 狀態 | `getProviderSummaries`、`getMatchingProviderSummaries`、`isProviderShown`、`getActiveProviderSummary`、`getProviderCapabilities` | `useOnlineProviderAccountStore` 提供 active provider 與帳號快照。兩種列表（Folium 2.0 方案 §5.3）：`getProviderSummaries` 給介面和模組，只含啟用的音源；`getMatchingProviderSummaries` 給歌詞與後設資料匹配，另含只用於匹配的音源，它們按沒登入給出（不讀、不顯示帳號）。只用於匹配的音源不能成為生效音源（存著的選擇不改寫）、不讀帳號（`readAccount` 回 `not asked`）、它的歌不放（`canPlaySong` 為 false，`getAudioSource` 拋 `unavailable`）。`subscribeProviders` / `getProviderRegistryVersion` 同時跟登入檔和音源狀態表，狀態一切換就通知 |
| 帳號/二維碼 | `readAccount`、`signOutAccount`、`startLogin`、`checkLogin`、`confirmsLoginInBrowser`、`openLoginPage` | provider auth adapter；不要在 UI 直接保留 raw session。登入有兩種樣子，輪詢、取消、過期是同一套：掃二維碼（provider 有 `createQr`）、只在瀏覽器裡確認（provider 有 `openLoginPage`、沒有 `createQr`，`startLogin` 回的圖片是空串；登入一開始介面就開啟那個頁面，彈窗裡只留一個“重新開啟瀏覽器”的按鈕；provider 自己已經開啟頁面的（`opensLoginPageItself`），介面不再開啟，也沒有這個按鈕）。Spotify 和 YouTube Music 是後一種。平臺自己的記號（`mark`）、登入標題和說明、只在它身上才說得通的失敗說明（`getLoginTexts`）、可以在登入窗口裡重啟的本地服務（`localService`）都由 adapter 宣告，介面經 `getProviderMark`、`getLoginTexts`、`getLoginLocalService` 來問；`src/components/login/` 裡不出現任何平臺的名字。登入為什麼沒成功：某一步拋了錯時 facade 問 provider 的 `describeLoginFailure`，`checkLogin` 回 error 狀態時 provider 自己帶上 `failure`；provider 把自己的錯誤說成共用的事實或者點名是哪一種情況，`login/loginFailureCase.ts` 再分成有名字的情況（它不認識任何平臺），登入會話（`library/core/account/providerLoginSession.service.ts`）把它放進帳戶快照的 `login.failure`，交給登入視窗。登入等著的請求裡自己沒有時限的（網易雲、QQ、酷狗的取 key、取二維碼、檢查這三個），由各自的 transport 套上 `login/loginRequestLimit.ts` 的 20 秒時限，到點算作「沒有回應」；要一首歌的地址、讀集合歌曲的請求（網易雲的 song/url/v1、playlist/track/all、album，QQ 的 music_play、song_list_detail、user_playlist_detail、user_liked_songs、album_info；QQ 要地址時一檔超時就不再試下一檔），套上 `failure/onlineRequestLimit.ts` 的時限，到點算作「連不上」；時限比那個平臺的後端最慢的正常回答還長，由各自的 transport 定（網易雲 60 秒，QQ 70 秒，原因寫在那裡）；別的請求不加 |
| 搜索 | `searchSongs`、`searchProviderSongs` | 普通搜索按 active provider；顯式 provider 或跨 provider 用第二個方法。可選的 `context` 引數（`ProviderSearchContext`；`searchSongs` 的第三個、`searchProviderSongs` 的第四個引數）裡的 `session` 把翻頁互不干擾的呼叫方分開，不給就是宿主自己的介面：在兩頁之間留著讀到哪兒的 adapter 按會話分開存，別的 adapter 不看它 |
| 使用者庫 | `getUserPlaylists`、`getUserAlbums`、`getLikedSongIds`、`getProviderLikedSongIds`、`accountMoment`、`getCloudCollection` | 統一 `OmniCollection` / page 型別，帳號快照可先展示再靜默重新整理。喜歡的歌讀回來是 `{ ids, whole }`：adapter 在自己的上限處停下、或者說不準讀沒讀到底時 `whole` 是 `false`；讀不出來的一頁必須拋錯，不能當成更短的或空的列表交回。讀帳號的地方不自己寫 `likedSongIds`：`account/accountRead.ts` 把讀到的結果交給 `applyLikedRead`，由“修改”一行說的那條規則決定帳號裡留下什麼；讀失敗就不交，帳號裡的保持原樣；快照隨後按 store 里此刻的 `likedSongIds` 存。回到 Folia 的視窗、進入主頁這兩個時機（`accountMoment`）不直接讀整份：先向當前平臺要“喜歡的歌”的數目（adapter 的 `getLikedSongCount`，一次請求，沒有便宜辦法的 adapter 不實現它），和手上的數目不一樣才把喜歡的 id 整份讀一遍；什麼時候讀只在 `account/readMoments.ts` 一處決定（見下面 `account/` 一條） |
| 推荐 | `getHomeFeed`、`getPersonalFm`、`supportsDailySongs`、`getDailySongs`、`getRecommendationHistory*`、`dislikeSong` | 首頁推薦與歷史推薦仍由 Omni 路由；日推入口按能力顯示，空結果不隱藏入口；私人 FM 一首歌都沒交回時不出這張卡片（點了也沒有可播的歌） |
| 推荐偏好 | `supportsRecommendationPreferences`、`getRecommendationPreferenceEntries`、`getRecommendationPreferences`、`saveRecommendationPreferences` | 宣告 `recommendationPreferences`、兩個成員都有才算支援；偏好項只有選項式和比例兩種，整理規則在 `recommendationPreferences.ts`。見下面「推薦偏好」 |
| 播放/歌詞 | `getSongDetail`、`getSongDetails`、`canPlaySong`、`getAudioSource`、`getAudioQualityLevels`、`resolveAudioQuality`、`getLyrics`、`getChorusRanges`、`getLyricSearchAlias`、`getAlternateArtistName` | 輸出 `OmniAudioSource` / `OmniLyricsResult`；Navidrome 歌詞走獨立 service。`getSongDetail` / `getSongDetails` 收這首歌的 `UnifiedSong.id`，也收它的 `sourceRef.mediaId`，兩者不同的平臺在自己的目錄裡兩種都接受。`getSongDetails(providerId, ids, { run? })` 按 id 查多首，每個 id 按入參順序回一項 `OmniSongDetail`：`found`、`missing`（provider 答了、沒有這首）、`failed`（為它發的那次請求失敗，帶 provider 的錯；逐首問時一首失敗不影響後面的）、`skipped`（呼叫方的 `run` 拒絕了這次或之前的請求、或不再等它，帶 `run` 的拒絕；後面的都不再問）。adapter 有 `playback.getSongDetails` 就成批問：一批最多 `playback.songDetailsPerRequest` 個（不寫就是全部一批），一批接一批，每批經 `run` 一次、一批失敗不影響別的批（它拒絕的回答要拋錯，不能回一串 null），沒有就逐首問 `getSongDetail`，不併發；`run`（可選，`OmniRequestRunner`）包住 omni 對 adapter 的每一次呼叫（一次批次、或一首），由呼叫方計數和限流（`folium.omni` 的閘門）；`capabilities.songDetail` 為 false 的 provider 不能按 id 查歌（不寫按能查）。`getLyrics` 的 `extensionHooks: false` 交出 provider 的歌詞（副歌已標），不經擴充套件層改寫。音質檔位：檔位從低到高是 `standard`、`high`、`ultra`、`lossless`、`hires`。`OnlinePlaybackProvider.audioQualityLevels`（可選）列出這個 provider 真正分得開的檔位，不寫就是 `standard`、`high`、`lossless`、`hires` 四檔；`ultra` 只屬於把它列出來的 provider（現在只有 YouTube Music，而且只對會員列出），列表可以隨帳號變，所以每次用到時現讀。控制面板的音質選項只顯示當前 provider 列出的檔位（`getAudioQualityLevels`）。存的偏好仍是一個與 provider 無關的值，不遷移；它不在某個 provider 的列表裡時，亮起的按鈕和實際去要的檔位都是不高於它的最近一檔（`resolveAudioQuality`；`getAudioSource` 按歌曲所屬的 provider 統一換算後再交給 adapter），所以存着 `ultra` 時，沒列它的 provider 都按 `high` 去要。`getAudioSource` 交出地址時記下這個地址是按哪一檔去要的、provider 有沒有把它標成試聽片段（`ProviderAudioSource.preview`；記憶體裡，最近 200 個），`levelOfAudioSource(url)` 和 `isPreviewAudioSource(url)` 按地址查；擴充套件換進來的地址檔位不明，也不算試聽。片段還可能從歌中間開始：provider 在 `ProviderAudioSource.clipStartMs` 裡寫起點（毫秒，只在 `preview` 時有意義，不寫就是從歌頭開始），omni 按同一個地址記下（`previewClipStartMsOfAudioSource`），播放的歌詞時鐘加上這個偏移（`usePlaybackVisualizerBridge.ts`），遠端視窗和 OBS 複用同一份地址記錄；記錄更新或淘汰時，主視窗按 `audioSourceMetadataVersion` 失效本地快取。進度和時長仍是片段自己的，手動歌詞偏移不被改寫。有一個例外（2026-10-09）：列出了檔位的 provider 在交回的 `quality` 裡寫的是它列出的另一檔時，記的是它寫的那一檔（YouTube Music 的歌在 `ultra` 取不到、按 `high` 給的時候）；不這樣的話，那份檔案會頂著去要的那一檔的名字存進媒體快取，以後一直當那一檔播。沒列檔位的 provider 不變，仍記去要的那一檔。媒體快取存一首歌時用它記下檔位，播放只用和選項同一檔的那一份，見下面 `resourceCache.ts` 一條 |
| 聽歌上報 | `canReportPlayback`、`reportPlayback` | 只有宣告 `playbackReports` 的 provider 支援（當前僅網易雲）；時長必須是真實累計播放秒數，頻控在 `playbackReportGate.ts` |
| 可用性 | `getSongAvailability`、`getSongReplacement` | 靜態可用性只由 provider 的顯式訊號給出，`state: 'unavailable'` 只表示下架（taken-down），許可權 / 付費 / 地區限制是 `unknown` + `reason: 'restricted'`；一次播放失敗按 `failure/onlineFailureCase.ts` 分成有名字的情況，永不回寫可用性、預取或快取 |
| 集合詳情 | `getCollectionTracks`、`getCollectionDetail`、`getAlbumDetail`、`getArtistDetail`、`getArtistSongs`、`getArtistAlbums` | 按 collection 的 `providerId` 路由 |
| 探索 | `supportsExplore`、`getExploreFeed`、`getExploreSectionItems` | 給新平臺接探索頁，先讀 `EXPLORE_ADAPTER.md`（一頁）。provider 自己的推薦頁：若干欄，每欄一個標題加歌曲或集合卡片（`OmniExploreSection`）。欄目是什麼由 provider 決定，翻頁游標對呼叫方不透明。帳號自己的收聽記錄（“最近播放”“再聽一次”這類欄）不屬於這一頁：探索頁這兩欄由應用自己的播放記錄給出，各平臺一樣，provider 的頁面裡有這類欄時由它的適配層去掉。首頁“探索”分頁只看 active provider 的 `capabilities.explore`（`src/library/core/home/homeSources.ts` 的 `canUseExplore`），所以 `explore` 成員和這個開關要一起加；`supportsExplore` 兩樣都看，但介面沒有用它，只有測試在用。頁面資料在 `src/stores/useExploreFeedStore.ts`，界面在 `src/components/app/home/explore/`（第一欄放大第一條、其餘列在旁邊；其後每欄一排橫向滾動的圖，只有一條的欄顯示成一條橫幅）。條目帶 `wideCoverUrl` 時表示它的圖是寬圖（影片截圖），介面放進 16:9 的框裡顯示；不帶時用條目自己的封面，按方圖顯示；歌手一律用自己的封面，顯示成圓圖。從頭讀這一頁時，探索頁把聽者在應用裡聽過的歌（`listened`，常聽的在前）交給 provider，provider 可以拿它們自己做欄目。用 `listened` 的有 YouTube Music 和 Spotify（Spotify 的探索頁見下文 `sources/spotify/client/spotifyProvider.ts` 一條）。YouTube Music 的推薦頁是固定的三百來條，所以在 YouTube 自己的欄目之間和之後加“與某首歌相似”的欄（那首歌的電臺，50 首），种子依次是 `listened`、YouTube 自己記的收聽記錄欄裡的歌、頁面上其他的歌；一欄只在讀到它那一頁時向 YouTube 要一次，一次從頭讀最多 12 欄；這些欄帶 `changesWithRead` 標記（每次從頭讀都換標題、換內容的欄）：“換一批”把頁面從頭重讀時，其餘的欄先按 id 認（provider 交回的欄和頁面上的欄 id 相同就是同一欄，標題變了也是：Spotify 的欄 id 是它的 uri；往下讀到的新一頁裡的欄也這樣認，id 已經在頁面上的不再加一次），認不上的再按標題認；新讀到的這種欄按順序頂替頁面上已有的這種欄的位置，多出來的才接在最後，頁面不因此變長（例外：重讀中途有一頁讀失敗、之後又接著往下讀時，那一頁的新欄會接在最後，舊欄留著）（`sources/ytm/client/ytmExplore.ts`、`useExploreFeedStore.ts` 的 `freshOf`） |
| 修改 | `pressSongLike`、`likeSong`、`toggleSongLike`、`beginLikedListRead` / `endLikedListRead`、`getSubscriptionStatus`、`subscribe`、`updateCollectionTracks` | mutation 按歌曲/集合所屬 provider 執行並更新 account cache。點贊（2026-10-09，只跑過單元測試）：`pressSongLike` 先讓心形變（account store 的 `wantedLikes`，`isSongLiked` 先讀它），請求隨後發出，同一首歌一次只發一個，請求失敗心形回到帳號裡存的狀態，20 秒沒有答覆也算失敗（之後才到的答覆什麼都不寫），規則在 `src/utils/likePresses.ts`；請求答覆時帳號已經登出或換了人的，也什麼都不寫（發出時帳號還沒有名字、答覆時有了的，算同一個帳號：應用剛啟動時會這樣）；`likeSong` / `toggleSongLike` 走同一條路、等到結果才返回，請求期間心形又被按過、平臺最後停在另一個狀態時報錯。從平臺讀回來的喜歡的歌和聽者在應用裡按過的心形怎麼對賬，只有一條規則（2026-10-09，只跑過單元測試），在 `account/keptAfterRead.ts`，所有把讀到的結果寫進 `likedSongIds` 的地方都走它（`omni.ts` 的 `applyLikedRead`）：讀整個帳號時讀的 id（`account/accountRead.ts`）、往“我喜歡”歌單加歌之後的重讀、回到視窗或進入主頁時數目變了的那次重讀（`accountMoment`）、帳號自己的“我喜歡”歌單（帶 `isLiked`、在帳號的歌單列表裡）從第一頁起讀的歌（`beginLikedListRead` / `endLikedListRead`）。規則：請求還沒落定的歌、讀開始前 5 秒以內有請求被平臺接受的歌，保持帳號裡存的狀態（請求失敗或 20 秒沒有答覆的不算：那時帳號裡存的並不比讀到的新）（平臺的列表多久跟上一次點贊沒有量過，5 秒是估的）；帳號離開（退出登入、登入失效、平臺說沒人登入）或者平臺報出另一個人時，之前按過的紅心全部忘掉（`likePresses.ts` 的 `forget`，由 `account/accountRead.ts` 調），不擋下一個帳號的讀取，當時還沒答覆的請求之後答覆了也不記、不再接著發；其餘的歌以讀到的為準；沒讀全的（`whole` 為 `false`）只加不減；比它晚開始的一次讀全了的讀取已經先被採用、或者登入的人已經不是開始讀時的那個，整份丟掉（晚開始的那次一直沒讀完、讀失敗或沒讀全，不擋別的讀取）。讀全了卻一首都沒有、而帳號裡存著點讚的：不採用（獨立檢查查出三個平臺上讀不出來的一頁會變成空列表：YouTube Music 的第一頁、QQ 經過它的後端、酷狗沒有列表的一頁；照單全收會把所有紅心滅掉並存盤）。只有一個例外（2026-10-17，起因是 QQ 上實測到的：在 QQ 裡取消最後一首喜歡，這裡的紅心一直不滅）：回到視窗或進入主頁時，平臺剛數出的喜歡數也是 0（`account/readMoments.ts`），兩個答覆對得上，就採用空列表。有數目的幾個 adapter 在答覆裡沒有列表時都會拋錯，QQ 的後端在上游報出任何錯誤碼時也會拋錯，剩下的空列表就是平臺自己說的空。YouTube Music 另有一條自己的（`sources/ytm/client/ytmLibrary.ts`）：滿 100 行卻沒有下一頁標記的一頁不當作末尾（標記的位置 2026-10-07 變過一次），這次讀取算沒讀全。每採用一次記一行 `[Like] <平台>: liked songs read (whole 或 not whole, <個數> ids) applied: <加> added, <減> removed, <個數> kept because pressed`，不採用時記原因。酷狗的歌單內行號不在 account store 里，由它的 adapter 自己記（`sources/kugou/core/kugouProvider.ts` 的 `kugouLikedRowIds`，按歌的 hash）：讀喜歡的歌時記下每首的行號，這次讀取開始之後發過喜歡或取消請求的歌不記，讀回來的列表裡沒有的歌不留；發喜歡或取消的請求時取出來用一次就丟，沒有記著的就先到列表裡找；退出登入、換帳號時全部清掉，不跨會話。網易雲的歌單沒有 `isLiked` 標記，開啟“我喜歡”歌單不會觸發讀取，它的心形跟帳號重新整理走，也跟回到視窗、進入主頁時數目變了的那次重讀走 |
| 外鏈與引用 | `canResolveCatalogRef`、`resolveCatalogRefs`、`getSongCatalogRefs`、`getSongPageUrl` | 共享 `catalogRefs.ts` 的 provider-aware 引用；`getSongCatalogRefs(song)` 一次讀出一首歌的專輯和各歌手能開啟的引用（帶歌曲上的名字），provider 的 resolver 只問一次 |

#### 額外電臺（station）

平台除私人 FM 之外還有別的電臺流（獨立的取歌端）時，用 station 區分，不另建第二套模式機制：

- 電臺卡片在 `getRecommendedCollections` 返回的集合上寫 `personalFm: { mode, scene, station }`；`station` 是平臺自己的電臺 id。沒有 `station` 的卡片（私人 FM、場景卡）行為不變。
- `getPersonalFmCatalog(station?)`：不傳是私人 FM 的模式目錄；傳 `station` 是這個電臺自己的目錄，經 `omni.getPersonalFmStationCatalog(providerId, station)` 讀取，平臺沒有該電臺時是 `null`。電臺的模式沿用 `PersonalFmCatalog` 的 modes／scenes／categories，不加新的模式 id；目錄可以帶 `name`（電臺自己的名字），電臺播著時模式選擇器的標題和命令面板的標籤都寫成「某某模式」，沒有就照舊是「私人 FM 模式」。命令面板裡電臺和私人 FM 各有一個命令（「電臺模式」`playback-station-mode`、「私人 FM 模式」`playback-fm-mode`），共用同一個選擇器，同一時間只出現一個：電臺播著時是前者，否則是後者；FM 面板的按鈕開啟當下那一個，提示文字也跟著電臺的名字走。
- `getPersonalFm(options)` 的 `PersonalFmRequestOptions.station` 帶著當前電臺；不帶就是私人 FM。點電臺卡片、在電臺裡切模式、電臺的續歌補批會帶；首頁 feed、集合頁讀私人 FM 時不帶。
- 正在播的電臺和它的模式選擇只放記憶體（`usePersonalFmModeStore` 的 `stations`），不寫儲存：換電臺、FM 結束、重開都回到電臺卡片帶的預設。私人 FM 原有的本機記憶（`folia.personalFm.selection`、`folia.personalFm.providerSelections`）不變。
- 點電臺卡片、拿到歌之後才算該電臺開播；點私人 FM 卡片（或它的場景卡）拿到歌就讓電臺下線。FM 沒開時電臺狀態不起作用。
- 換視窗時（重建主視窗、桌布模式重啟）交接資料帶著“佇列來自哪個電臺”（`WindowPlaybackHandoff.fmStations`），也帶正播放佇列已經生效的模式。新視窗只恢復該佇列所屬的平臺；若新目錄沒有這個場景，再回到預設模式。舊格式只含電臺 ID 時按預設處理。普通關閉再開啟仍不還原 FM。
- Bravais 首頁直達入口為電臺卡片多一種 `fm-station`（圖示 `RadioTower`），入口顯示卡片自己的名字（`libraryBravaisHome.special.fm-station` 只在卡片沒名字時用）；同一個來源裡每種只列第一張，平臺有多個電臺時只有第一個有直達入口。


共享型別包括 `UnifiedSong`、`OmniCollection`、`OmniPage`、`OmniLyricsResult`、`OmniAudioSource`、`OmniUser`、`OmniError`、`OmniSongUnavailableReason`、`OmniProviderCapabilities`。呼叫方不能依賴 provider 的 raw field、numeric id 單獨比較或 raw response envelope。

### 推荐偏好

平臺的帳號上有一份會影響推薦的偏好時，可以接上這一項；沒宣告的平臺什麼都不變，介面不出現任何入口。

- 宣告 `capabilities.recommendationPreferences`，在 `recommendations` 上實現 `getRecommendationPreferences` 和 `saveRecommendationPreferences`，三樣都有才算支援。
- `preferenceEntries` 宣告入口放在哪幾處：`explore`（Bravais 探索頁資訊條）、`personal-fm`（私人 FM 頁籤，放在模式按鈕的位置）、`daily`（每日推薦的控制列，放在「預設推薦 / 風格推薦」的位置）。命令面板只要支援就有。
- 偏好項兩種：`choice`（選項個數不限）和 `ratio`（`min`、`max`、`defaultValue`，可選 `snapWithin`：離預設這麼近就算預設）。滑桿旁顯示「減少推薦 / 預設 / 增加推薦」，拖動時拇指上方顯示在滑桿上的位置（0–100%）。名字用 `{ labelKey, labelFallback }`：有譯文用譯文，沒有就顯示平臺原文。
- `note` 是面板標題下那一行說明，寫清楚這份偏好影響到哪裡（各平臺不一樣）；不給就只寫「儲存在帳號上」。
- 開啟偏好面板時，命令面板的輸入框只讀。焦點在按鈕等非輸入控制元件上時，按 Backspace 回到命令列表；按 Esc 關閉面板。
- 儲存只交有改動的項（`key → value`），平臺自己決定怎麼寫：整份寫回，或者只寫改了的欄位。「重置」直接提交與當前帳號值不同的預設值，已經是預設值時直接關閉。存了但讀回對不上時回 `confirmed: false`；沒存成就拋錯，面板留著。
- 分數怎麼換算、選項對應哪個值，只寫在平臺自己的 adapter 裡，共用層不寫死任何平臺的數字。
- omni 會把平臺交來的偏好整理一遍（`recommendationPreferences.ts`）：不認識的種類、缺欄位的項、重複的 key 丟掉；比例的值夾回範圍裡；選項式的值不在選項裡時退回預設。以後加新的種類，已經接好的平臺不受影響。

## Provider and cache files

- `providerRegistry.ts`：註冊、查詢、按歌曲 `sourceRef` 選擇 provider、能力檢查。它不靜態 import 任何平臺：音源模組經適配層註冊進來（`src/mods/folium/registries/sources.ts`），網頁版由 `web/` 註冊；`BUILT_IN_SOURCE_ORDER` 只定九家內建音源在列表裡的位置。
- 波點已遷成音源模組：`sources/bodian/`（client 里的 `bodianProvider.ts`、`bodianTransport.ts` 等，main 入口經 `api.net.request` 調固定版本的 `bodian-music-api`，會話經 `api.legacy.store` 與 `api.seal` 加密儲存，憑據不交給視窗），平臺細節見 `sources/bodian/README.md` 和 `docs/bodian.md`。
- 網易雲音樂不隨包（受信表 `electron/modSystem/builtinSources.cjs` 里是 `external` 行），由外部音源模組接管短 id `netease` 和舊登入。
- 酷狗已遷成音源模組：`sources/kugou/`（core 里的 `kugouProvider.ts`、`kugouTransport.ts`），具體介面需結合 `docs/ku-go-api-docs.md` 和 `skills/kugou-provider-alignment`。
- QQ 音樂已遷成音源模組：`sources/qq/`（core 里的 `qqProvider.ts`、`qqTransport.ts` 等，main 入口裡內嵌的 qq-music-api），掃碼登入、會話、推薦、寫入、探索頁這些平臺細節見 `sources/qq/README.md`。
- `account/`：各平臺帳號共用的邏輯，只從 `omni.ts` 進入，平鋪。`accountRead.ts`（2026-10-09，只跑過單元測試，沒有用真實帳號試過）：從平臺讀一個帳號的唯一函式，不認識任何平臺，規則寫在檔案頭。經 `omni.readAccount(平台, 原因)` 進來，原因是應用啟動（`src/hooks/useAccountReads.ts`）、登入完成、切換平臺（這兩個在 `src/library/core/account/providerAccountDeps.service.ts` 的 `readProviderAccount`，由 `providerAccountController.service.ts` 調）、同步按鈕（`src/App.tsx`）；依次問 adapter 誰登入了（`auth.getLoginStatus`）、歌單（`library.getUserPlaylists`，一頁 50 個）、喜歡的 id（`library.getLikedSongIds`，結果走 `applyLikedRead` 那條規則），寫進 account store 並存快照。一個平臺同時只有一次讀取：讀取進行中再來的請求等同一次的結果，不另發；登入完成是例外（進行中的那次可能是登入之前問的），它讓進行中的那次作廢、重新讀。退出登入（`omni.signOutAccount`）或登入失效之後才到的答覆什麼都不寫，也不存檔。誰登入了問不到（60 秒沒有答覆也算）、歌單讀不到：帳號保持原樣、標成失敗，不退出任何人；喜歡的歌讀不到：紅心保持原樣，歌單照常顯示和儲存。平臺說沒人登入，或者以登入失效（`auth-required`）拒絕時帳號才離開；被拒絕的是歌單時先再問一次誰登入了，平臺仍然報出這個人就不退出。帳號離開前先告訴 adapter（退出登入是 `auth.logout`，它在第一次等待之前丟掉自己記的東西；登入失效是可選的 `auth.signInRanOut`），再清 store。磁碟上存的帳號要等平臺報出同一個人之後才顯示；adapter 寫了 `auth.showsKeptAccountAtStart` 的平台（酷狗、QQ：登入狀態和頁面裡存的東西是一起的；Apple Music：登入狀態存在 companion 程序的本機 profile 裡）啟動時先把存著的帳號顯示出來（經 adapter 的 `normalizeUser` / `normalizeCollection` 讀一遍），同時去問平臺，問不到就一直顯示著；磁碟上沒有快照時，adapter 寫了 `auth.oldKeptAccount` 的先把它給的帳號存成快照再用（現在沒有平臺寫它）；所有平臺在沒人顯示、正在詢問登入狀態時都顯示“正在確認登入狀態…”（包括啟動、同步、登入完成及進主頁後的重試）；這只是狀態提示，登入視窗的平臺行仍可通過滑鼠或鍵盤選中並開始登入，不必等待讀取結束或超時。平臺有云盤入口的（adapter 有 `library.getCloudCollection`：酷狗、QQ）讀完歌單讀它，讀不到就留著手上的那個。只讀歌單的那一路（`omni.refreshProviderPlaylists`：在 Folia 裡改了歌單之後）也在這個檔案裡；進入主頁時讀歌單是 `readAtHome`（經 `omni.accountMoment('home-entered')`）：有讀取正在進行時不讀，距上次開始讀歌單不到 5 秒不讀，失敗後下一次進主頁立刻再讀；被平臺以登入失效拒絕時同樣先問一次誰登入了，平臺說沒人就讓帳號離開並提示“登入已過期”（原來只有酷狗在這裡檢查登入）。誰登入了沒問到、所以沒人顯示時，進主頁改為整份讀一次帳號（有讀取正在進行就等它；距上次沒問到不到 5 秒不讀，連著沒問到的每多一次，這段間隔翻一倍，最長一分鐘：這次執行裡一直讀不出的儲存不會每次進主頁都去問），平臺能連上了帳號就回來（2026-10-22）。回到視窗、進入主頁的時機要讀喜歡的歌時，如果這個平臺的整份讀取正在進行，就等它的結果，不讀第二遍。日誌以 `[Account] <平台>: <原因>:` 開頭，每次讀取一行。六個平臺都走這個函式（網易雲 2026-10-10 搬過來，同樣只跑過單元測試）；`src/hooks/useNeteaseLibrary.ts` 已在 Folium 2.0 S1 刪除，首頁帳戶只取帳號摘要。`keptAfterRead.ts`：從平臺讀回來的喜歡的歌和聽者按過的心形怎麼對賬的那一條規則（純函式，規則寫在檔案頭；見上面“修改”一行）。`readMoments.ts`（2026-10-09，只跑過單元測試，沒有用真實帳號試過）：在平臺自己的應用裡改了喜歡的歌之後，什麼時候把喜歡的 id 再讀一遍，只在這一處決定（`decideLikedRead` 是純函式；`createAccountMoments` 負責要數目、發起讀取、記日誌）。時機兩個，由 `src/hooks/useAccountReads.ts` 監聽、經 `omni.accountMoment` 報進來：回到 Folia 的視窗（頁面的 `focus`，以及頁面重新可見；桌面版的主視窗關了後臺節流，隱藏或最小化時頁面一直算可見，所以桌面版只靠 `focus`；從托盤恢復時 `focus` 來不來沒有在應用裡試過）、進入主頁（主頁上沒有開啟的歌單；這個時機同時把歌單再讀一遍，見上面 `accountRead.ts`）。每個時機只管當前平臺：先要“喜歡的歌”的數目（adapter 的 `getLikedSongCount`，一次請求），和手上的數目不一樣才整份讀（`getLikedSongIds`，結果走 `applyLikedRead` 那條規則，變了就存快照）；數目一樣、平臺沒給數目、adapter 沒有 `getLikedSongCount`、沒人登入，都不讀。沒有定時器。一個平臺同時只有一次檢查在跑，兩次檢查的開始至少隔 5 秒（回到視窗一次會連著來幾個事件；沒有人能在 5 秒裡去別的應用改一次再回來；和主頁歌單重新整理是同一個間隔）。“手上的數目”是帳號裡存的喜歡 id 的個數加一個差值：上一次由這裡發起的讀取之後，平臺報的數目比 id 個數多多少（只在記憶體裡，按帳號記）。平臺的數目和讀回來的 id 個數長期對不上時（波點的數目把列表裡不給的歌也算進去，Spotify 把不是歌的行也算進去）只多讀一次，不是每次檢查都讀；在 Folia 裡點的紅心讓兩邊一起變，不引起讀取。代價：在別處同時點一首、取消一首，數目不變，這裡看不到，要開啟“我喜歡”歌單或按同步；數目對不上的帳號每次啟動後的第一次檢查會多讀一次整份；讀取失敗時什麼都不記，下一個時機再讀。應用啟動、登入、切換平臺、同步按鈕、開啟“我喜歡”歌單照舊整份讀，不經過這裡；時機落在整份讀取途中時等那一次讀喜歡的結果，不讀第二遍（喜歡的歌在時機到來之前已經開始讀的，這次不記差值，下一個時機再比一次數）。各平臺的數目從哪來：QQ 是 `/user/liked-songs` 第一頁的 `total`；酷狗是 `user_playlist` 第一頁裡“我喜歡”那一行的數目（和歌單卡片的數目同一個欄位，不是整份讀取走的 `playlist_track_all`，兩者可能不等）；波點是 `liked_songs` 第一頁的 `total`；Spotify 是 `fetchLibraryTracks` 要 1 行時的 `totalCount`；YouTube Music 是“喜歡的音樂”第一頁的頁頭寫的首數（`sources/ytm/client/ytmLibrary.ts` 的 `getLikedSongCount`，頁頭由 `sources/ytm/main/webPages.cjs` 的 `playlistCountOf` 讀），頁頭沒寫首數時是 `null`；第一頁沒有歌曲那一欄、頁頭卻寫著大於 0 的首數時，讀取拋錯（`sources/ytm/main/ytmApiBridge.cjs` 的 `playlistPageOf`），不當作空列表。日誌：每次檢查一行 `[Like] <平台>: <window-returned 或 home-entered>: the liked list counts <平臺報的>, <手上的> held: the liked songs are read whole`（不讀時結尾是 `are not read`，沒有數目時前半句寫原因），要數目或讀取失敗時是一行警告。讀到的必須是平臺此刻的答覆：酷狗讀帳號的喜歡列表時不用它自己那份 10 秒的快取（那份快取留給取消喜歡時找行號）。`answeredWithin.ts`：給發往平臺的一個請求定時限的小函式，`accountRead.ts`（問誰登入了，60 秒）和 `readMoments.ts`（要數目、重讀，各 20 秒）共用。`likedChecks.ts`（2026-10-16，只跑過單元測試，沒有用真實帳號試過）：喜歡的 id 最近一次被採用的讀取沒讀全（`getLikedSongIds` 答 `whole: false`，例如 Spotify 超過 20000 首；從第一頁讀帳號自己的“我喜歡”歌單（`endLikedListRead`）也算這樣一次讀取：沒讀全就問，讀全了就不問）的平臺，正在放的歌和播放佇列裡的歌的紅心逐首問平臺（adapter 的 `library.areSongsLiked`；沒有這一項的平臺不問）。歌由 `src/hooks/useAccountReads.ts` 從播放的 store 聽到、經 `omni.songsInPlay` 報進來，正在放的排第一。一個平臺同時只有一個請求在路上，一次最多 50 首，一次接一次地發：每次發的時候從當時在放、在排的歌裡取還沒問過的，正在放的排第一，輪到之前已經不在佇列裡的歌不問；每個答覆到了就按 `keptAfterRead.ts` 那條規則對賬（多了 `notKept`：問到不喜歡的去掉紅心，按過的除外）。請求在路上時有一次喜歡的 id 的讀取被採用了，這個答覆丟掉、不對賬，不管兩者哪個先開始（那次讀取可能顯示這首歌是喜歡的，更早問的答覆卻說不喜歡，照收會把紅心滅掉）；那次讀取沒讀全的，歌重新問，讀全了的不再問。每首歌在兩次讀取喜歡的 id 之間只問一次（讀取跟在“可能在別處改過”的時機、同步按鈕、登入之後）；請求失敗就停，到下一次讀取喜歡的 id 之前什麼都不再問（失敗過的請求多半還會失敗，不能每次歌變了都再發一遍）；平臺對某首什麼都沒說的不再問。日誌：對賬一行 `[Like] <平台>: hearts of <n> songs in play checked (<m> liked) applied: …`，失敗一行警告。代價：問到的紅心讓手上的 id 個數變了，下一個時機數目對不上，會整份再讀一次。
- `providerAccountCache.ts`：按 provider 儲存使用者、集合、點贊 ID、hydration/freshness 快照；重新整理失敗保留舊快照。
- `listeningRank.ts`：帳號的聽歌排行（#1019，能力 `listeningRank`）。平臺按帳號收聽記錄排出的歌，不是應用自己的播放記錄。每個時間範圍（最近一週、所有時間）是一個只讀條目（型別 `listening_rank`，`listeningRank` 記範圍，id 帶使用者 id），由 `account/accountRead.ts` 跟雲盤條目一起讀，排在第一個歌單和雲盤後面；沒有歌或平臺不給看的範圍沒有條目。歌由 `catalog.getListeningRankTracks` 整份讀出，再按頁切；每首帶平臺給的播放次數 `listenCount`。omni 不給它收藏和編輯。網易雲走 `/user/record`（type 1 最近一周、0 所有時間）。2026-11-03 用真帳號驗過：一週 14 首、所有時間 100 首。只讀當前帳號自己的排行，所以 code -2（無許可權訪問；匿名請求也是這麼答的）和別的拒絕一樣按讀取失敗處理，不當成沒有歌。酷狗走 `/user/listen`（type 0 最近一周、1 所有時間，各前 120 首），2026-11-03 用一個概念版帳號實測：外殼是 `data.lists`；換一個壞 token 答 20018，說明 token 確實校驗過；`/user/history`（最近播放）有記錄，但排行服務對這個帳號答 `total_history: 0`、`lists: []`，所以沒有條目。條目的次數字段 `listen_count` 是同一模組的其他客戶端在真帳號上看到的，我們還沒看到過。 QQ 走 qq-music-api 3.3.6 的 `/user/listening-rank`：「最近一週」對應 QQ 的本週（從週一算起，這一週沒過完只算到今天）；QQ 沒有所有時間的排行，這一欄暫時用年榜，統計的是去年一整年（1 月 1 日到 12 月 31 日），名字和說明都寫明是年榜，不冒充歷史總排行。年榜和真正的「所有時間」不是一回事，之後另開 issue 討論怎麼讓平臺宣告自己支援哪些時段。
- `providerStorage.ts`：renderer 的 provider session/account 持久化邊界。QQ 這裡只儲存 opaque `qqmusic_session`；真實 credential 始終由 QQ API 后端持有。桌面版由 QQ 音源模組的 main 入口加密存著跨重啟恢復，獨立 Node / Docker 后端可用 `QQ_AUTH_SESSION_PATH` 與 `QQ_SESSION_SECRET` 啟用加密檔案儲存庫；serverless 形態下 credential 加密在 token 裡，服務端不存。桌面版這次沒有系統加密、讀不出儲存庫時（`sources/qq/main/qqAuthSessionRepository.cjs`），存着的 session 這次不帶（按遊客請求）也不刪，讀帳號報 `unavailable`；只有登入才有的欄目、推薦、收藏狀態、試聽按遊客走（`hasUsableQqSession`）。這次執行裡一掃碼登入，儲存庫就把讀不出的那份刪掉（和別的平臺一樣，新登入替掉舊登入，下次啟動不會回到它），main 入口從此答「讀得出」（rpc `status` 的 `sessionStoreUnreadable` 每次現問），新 session 照常帶，頁面重新載入以後也帶。過期的會話只在到期 30 天以內多給一小時去試續期：這一小時不寫盤、每次啟動重給，到期更久的照包的規則刪掉。別的路由回 401 時 transport 先問一次 `login_status`（同一時間只問一次），後端不再認出這個使用者、存著的又還是那個 session 才刪（`sources/qq/core/qqTransport.ts`）；這樣刪掉時帳號層不知道，介面上的帳號到下一次讀帳號（進首頁、同步、重啟）才離開。送出方式按部署形態分岔：同源 base 用 `X-QQ-Session` header 送裸 token，外部 URL 與 Electron 維持 `?cookie=` 送整串 cookie，兩者語義不同不可互換。酷狗 Web transport 仍在這裡儲存遠端 API 請求所需的 session；Electron transport 只保留非敏感 `userid` 提示，`token`、cookie 與 `dfid` 由主程序加密持有，不得複製到 renderer。主程序這次沒有系統加密、讀不出存著的會話時，它留著不被覆蓋，這次也還沒有新登入時登入檢查報 `unavailable`；退出登入（登入失效也走這裡）時連同舊版本的明文會話一起從磁碟刪掉（`sources/kugou/main/kugouApiBridge.cjs`）。舊版本的明文會話寫成 V2 之後才刪；這次執行沒有系統加密時，讀進記憶體後馬上從磁碟刪掉（旁邊留著讀不出的 V2 時也刪），只在這次執行有效，磁碟上不留不加密的登入。沒有系統加密時的新登入同樣只在這次執行有效，並刪掉存著的 V2，下次啟動不會回到舊帳號；這個刪除一次執行只做一次（每次刪除都要重寫整份配置檔案），刪不掉只記一行警告，請求照常。加密能用、只是這一次寫不進去時，存著的留著等下一次存；是另一個帳號的就刪掉。
- `resourceCache.ts` / `resourceKeys.ts`：線上資源快取鍵和快取層。當前 kind：`audio`、`lyric`、`cover`、`theme`、`replayGain`。**新增 kind 必須同時在 `src/services/repositories/cacheRepository.ts` 的 `getCacheTableName` 與 `matchesCategory` 裡登記字首**，否則條目會靜默落進 `api_cache` 兜底表、不屬於任何一個「清除快取」分類，變成清不掉的孤兒；若該 kind 是按歌曲存一份，還要確認它沒有被計進 `mediaCount`（那個數字的語義是「已快取歌曲數」，會翻倍）。`audio` 旁邊另有一個鍵 `audioLevel_<歌曲鍵>`（不是 `SongResourceKind`，鍵在 `resourceCache.ts` 里拼，`saveSongAudioLevel` 寫）：這份音訊取自哪一檔。`getCachedSongAudioBlob(song, level?)` 和 `hasCachedSongAudio(song, level?)` 帶著檔位問時，記著別的檔位的那一份算沒有；沒記檔位的（記檔位之前存下的、網易雲舊鍵的）問哪一檔都算有；不帶檔位和以前一樣。帶檔位的是播放、預取和播完寫入，不帶的是自動混音分析和人聲分離。試聽片段（2026-10-17，只跑過單元測試）：平臺可能拿比整首短的檔案應答一首歌，帳號只能試聽時給的就是試聽片段。adapter 照交地址，在 `ProviderAudioSource.preview` 上標出來，omni 按地址記下（`isPreviewAudioSource`）；播放照放，放完接着放下一首。提示 `status.songPreviewOnly`（info；provider 寫了 `playback.previewNoticeKey` 時換成它自己的那一句，經 `omni.previewNoticeKey` 取）只從一處來：活動播放器開始放一個標成試聽的地址時（App.tsx 的 `playing` → `previewNotice.ts` 的 `notePreviewPlaying`），同一首歌每開始一次只提示一次（按 `currentSong.ts` 的 `startOfAskedSong` 分）：暫停再放、卡頓後接著放、播放中換地址（recovery）、過渡被暫停或拖動取消而回到上一首、一次放歌中途放棄而回到原來那首（後兩種是 `askForSong(…, { putBack: true })`，那首歌拿回自己原來的那次開始）都不再提示，再放一次這首歌才再提示；只認播放器放的是當前那首歌、當前那個地址的時候，換歌途中上一首的地址報的 playing 不算，不會把新歌的那次提示用掉；啟動時恢復上一首而不自動播放時不提示，按下播放才提示。自動混音的下一首放的是預取的地址，也從這裡提示。舊視窗交給新視窗的地址（`useElectronWindowPlaybackHandoff.ts` 的退路）新窗口的 omni 不認識，不提示。長度的規則（`wholeSongCheck.ts`）有兩個數，放在一處：檔案頭裡的播放時長不到歌曲 `durationMs` 的一半，算“不是這首歌”（試聽片段大約是 3 到 5 分鐘歌裡的 30 秒）；到 90%，算“證明是整首”。分開是因為 `durationMs` 可能是另一個版本的：拿 90% 去拒收、刪除、跳過分析，會把一首整歌當成片段丟掉，離線時它的副本被刪就放不了。只有“不是這首歌”拿來對付檔案；“證明是整首”只用來決定能不能蓋掉磁碟上已有的那份。存音訊的兩處（播完寫入 `playedTrackCache.ts`、自動混音分析整首讀下來那一次 `profileService.ts`）存之前過同一個檢查（`mayStoreSongAudio`）：標成試聽的地址一律不存，兩處都在下載之前就停（`whyPreviewClip`），片段不白下；用一個不出聲的 `Audio` 元素讀檔案頭裡的播放時長（5 秒為限），不到一半的也不存，磁碟上沒有檔案時也一樣；別的檔案（一半到 90% 之間，或讀不出時長、沒有 `Audio`、元素報錯、5 秒沒有結果、時長不是有限的數，或歌曲沒有 `durationMs`），磁碟上沒有檔案就照舊存，要蓋掉一份已經在磁碟上的檔案（不論它是哪一檔）就不蓋，原來那份留著，只有證明是整首的檔案才蓋（日誌 `[Cache] Copy of <歌曲鍵> kept, … play length <秒數或 unknown>, stated length <秒數或 unknown>`；沒有舊檔案而不存時是 `[Cache] <歌曲鍵> not stored, …`）。播放拿快取副本時（`loadOnlineSongAudioSource`：同一檔的那份，和拿不到地址時別的檔位的那份）也讀一次檔案頭，300 毫秒為限：不到一半的連同 `audioLevel_` 一起刪掉（舊鍵下的也刪），照沒有快取那樣向平臺要地址，以前版本存下的試聽片段就這樣清掉；別的副本照播，讀不出或超時也照播。只刪量過的那份：渲染端把讀到的大小交給主程序（`remove-audio-cache`，`electron/audioCacheRemove.cjs`），磁碟上的檔案大小變了（這期間播完寫入寫進了整首）就不刪，檔位也不刪；IndexedDB 裡的副本同樣按大小比。檔案刪不掉時（Windows 上文件被占用，EBUSY、EPERM）主程序報錯，副本和它的後設資料、檔位都留著，下次從快取開始播時再查。日誌在刪完之後打，帶結果（`[Cache] Copy of "<歌名>" deleted: …`、`left, a newer file is there: …`，刪不掉是 `not deleted (…)`）。自動混音從音訊量出來、按歌留下的東西用同一條規則（`whyNotTheSong`、`whyNotTheSongPlayed`）：分析結果（`profileService.ts` 存的 `automix_profile_<鍵>`，節拍網格、響度、開頭結尾都在裡面）對標成試聽的地址不下載、不分析，對不到一半的檔案（整首讀下來的，或媒體快取裡的副本）不分析；存著的整首分析量的那個檔案不到這首歌的一半時（以前版本從片段量的）不用，重新量；播完一首用播放器聽到的響度補上只有開頭的分析時，播的是片段就不補；問自己存檔案的 provider 存不存時（`keepWithProvider`），試聽地址不問。這些跳過在這次執行裡記住（下載按歌和地址，快取副本按歌），每次預取不再重新下載、重新讀同一個檔案；快取副本在這首歌的音訊寫入、或副本不在了時忘掉；別的跳過（還沒有地址、下載失敗）照舊下次再試。人聲分離的視窗（`stems.ts`，只在記憶體裡）不從不到一半的快取副本切，請求等這首歌自己的檔案存進來再做。正在放的片段也不用記憶體裡的分析：記憶體裡有了分析，這次執行就不再量這首歌，開會員以後整首也會用片段的；沒有分析時過渡照沒有分析的歌那樣做（讀播放器的現場響度）。實測讀檔案頭的代價（2026-10-17，在一個空的 Electron 窗口裡讀本機媒體快取的 324 個檔案，不是在應用裡）：中位 6 毫秒，90% 在 20 毫秒內，5 MB 以下的檔案（試聽片段都在這裡）最多 7 毫秒，每次執行第一次 126 毫秒；只用 E 核時中位 9 毫秒、第一次 282 毫秒，偶有和檔案大小無關的停頓到 1.6 秒（超過 300 毫秒就照播，下次再查）。蓋的時候先刪 `audioLevel_`、再寫音訊、最後寫新檔位：中途失敗留下的是一份沒有檔位的檔案（哪一檔都播它），不是新檔案掛著舊檔位。播完寫入和自動混音分析這兩處，寫入音訊後都跟一次 `saveSongAudioLevel`：地址的檔位查不到時不記，並刪掉這首歌以前記的（網易雲舊鍵搬到新鍵那一處不跟，那份檔案本來就沒有檔位）。字首已在上面兩處登記：和歌曲一起清、一起計大小，不計進 `mediaCount`。拿不到地址時（斷網、登入失效、歌曲下架）例外：`loadOnlineSongAudioSource` 改播那份別的檔位的副本，日誌 `[Cache] No URL for "<歌名>": its copy of another level plays`。
- `watch`（adapter 的可選成員）：應用開著時這個平臺自己要盯著的東西。應用起來之後由 `omni.watchProviders` 一起開始（只管當時註冊了的平臺），平臺要告訴用的人的話（i18n key）由 `src/components/app/useProviderNotices.ts` 顯示成底部訊息。音源模組的 `watch` 由 adapter 給，轉達模組經 `handle.notify` 說的話。
- `playbackReportGate.ts`：聽歌上報的頻控與可用性判斷。上報寫的是使用者真實帳號，突發的不可能記錄會觸發風控，所以這裡限制最小間隔與每小時上限、序列傳送，並給設定面板和命令面板提供同一個 `isPlaybackReportReady()`（有一個聲明瞭 `playbackReports`、此刻可用的平臺，而且它的帳號登入著；給它一首歌時只問這首歌所屬的平臺）。某一首歌報不報得了由平臺自己說（`playbackReports.canReport`，網易雲不報雲盤裡的歌和 id 不是正整數的歌），經 `omni.canReportPlayback` 來問。真實播放秒數的計量在 `src/utils/playbackListenTracker.ts`，接線在 `src/components/app/playback/bridges/usePlaybackReporter.ts`。
- `songMetadata.ts` / `songAvailability.ts`：歌曲後設資料、可播放性和替代歌曲相關共享邏輯。
- `catalogRefs.ts`：歌曲、歌單、專輯、歌手的 provider-aware catalog 引用。
- 應用自己的播放記錄不在這個目錄：`recentPlays.ts`、寫它的 `useRecentPlaysRecorder.ts` 和用它做出探索頁兩欄的 `ownSections.ts` 都在探索頁自己的目錄 `src/components/app/home/explore/`（見上文“應用自己的兩欄”）。
- 探索頁跨會話記住的兩件事也不在這個目錄，在探索頁 store 的旁邊 `src/stores/exploreFeedMemory.ts`（localStorage 鍵 `folia_explore_memory`）：每一頁欄目標題的先後，和聽眾在應用裡取消收藏的集合（七天）。只由 `src/stores/useExploreFeedStore.ts` 使用。
- `exploreReads.ts`：各平臺的探索頁 adapter 共用的兩樣，不認平臺（規則見 `EXPLORE_ADAPTER.md` 規則 3 和規則 10）。一，`createHandedOut()`：記前幾次讀取用過什麼（一欄交過的條目、拿來問過的歌），按 adapter 自己定的範圍記；`inTurn` 把候選排成“沒用過的在前，其餘最久以前用過的在前”，`note` 把這一次用的按先後記下（後記的算後用的，所以長短不一的列表都輪得勻）；每個範圍最多 5000 個，超出時忘掉最久以前用過的；只在記憶體裡。二，`stampCursor` / `cursorWords`：在游標前面寫上、讀出讀取的序號，用來認出上一次讀取的游標。用它的是 `sources/qq/core/qqExplore.ts`、`sources/ytm/client/ytmExplore.ts`、`sources/spotify/client/spotifyExplore.ts`（Spotify 只用第一樣：它的游標不帶序號；音源模組也可以經 `@folia/folium-source-kit` 用同樣的兩樣）；YouTube Music 只記問過的歌，它的欄不記交過的條目。

`omni.ts` 的 active-provider 呼叫帶 request generation 檢查：`withActiveProvider` 會丟棄 provider 切換後返回的舊響應，切換事務需要 `invalidateActiveRequests()`。不要在呼叫方重新實現一套取消/晚到響應防護。

## Routing rules

### 先分清是哪一种

- **單平臺**（預設）：瀏覽、播放、編輯的是當前平臺的資料，或一首歌、一個集合所屬平臺的資料。用按 active provider、歌曲來源或集合平臺路由的 omni 方法。
- **使用者選了一個平臺**：仍然走 omni，用 `searchProviderSongs`、`getProviderCapabilities` 這類帶 `providerId` 的方法。讓使用者選平臺不是繞過 omni 的理由。
- **跨平台**：產品行為明確要合併兩家以上（比較、聯邦搜尋、跨平臺 fallback、查重、遷移）。寫成 app / service 層的編排，調 omni 帶 `providerId` 的方法，每條結果留著來源；原因從函式名看不出來時寫一句註釋。需求沒明說跨平臺就按單平臺做，不因為註冊了多家就推斷要跨。
- **平臺實現**：只有音源模組自己的 provider 和 transport（`sources/<id>/`）碰這家的原始介面，原始資料在這一層歸一成共享型別，不漏給呼叫方。

omni 缺一個普通能力時，擴充套件 `src/types/onlineMusic.ts` 和 `omni.ts`，再在適用的平臺裡實現，不另開一條繞過它的路。一個平臺的規則留在那個平臺裡：共用程式碼問能力或 adapter 成員，不問平臺 id（平臺目錄外點名平臺的行數由 D123 登記，只減不增）；兩家的程式碼只是長得像時不合並。

其它要守的：

- 修改按歌曲或集合所屬的平臺執行。不把一家的歌加進另一家的歌單，除非功能明確做了跨平臺對應並讓使用者確認。
- 不支援的操作不是空的成功結果：照 omni 現有的報錯 / 空頁約定，保留能力和可用性檢查。
- 平臺不用會員標籤、網路失敗或空地址推斷下架；`unavailable` code 不表示下架；`upstreamCode` 和 `stage` 只用於診斷。

### Ordinary single-provider flow

```ts
import { omni } from '@/services/onlineMusic/omni';

const page = await omni.searchSongs(query, { limit: 30, offset: 0 });
const song = page.items[0];
if (song) {
    const lyrics = await omni.getLyrics(song);
    const audio = await omni.getAudioSource(song, 'high');
}
```

歌曲已經帶有 provider identity 時，使用 song-aware 方法：

```ts
await omni.toggleSongLike(song);
await omni.getCollectionTracks(collection, { limit: 50, offset: 0 });
```

### Explicit cross-provider flow

歌詞匹配、本地後設資料匹配、聯邦搜尋、fallback、比較和遷移才是跨 provider。使用 `searchProviderSongs(providerId, ...)` 等顯式方法，並保留每條結果的 `sourceRef.providerId`。不要為了“當前有兩個 provider”就直接併發呼叫 raw adapter。

### Identity

線上歌曲身份是 `(sourceRef.kind='online', sourceRef.providerId, sourceRef.mediaId)`，不是 `song.id` 單值。比較、去重、替代、入隊前優先使用：

- `src/utils/appPlaybackGuards.ts`：`getPlaybackSourceRef`、`getPlaybackSongKey`、`isSamePlaybackSong`
- `src/utils/appPlaybackHelpers.ts`：播放結構和來源相關派生

跨 provider 的 numeric id 不可直接去重；`online:netease:123` 與 `online:kugou:123` 預設是兩個播放身份。

## Fast lookup

```powershell
rg -n "export const omni|searchSongs|getLyrics|getAudioSource|updateCollectionTracks" src/services/onlineMusic/omni.ts
rg -n "OnlineMusicProvider|OmniProvider|UnifiedSong|OmniLyricsResult|OmniAudioSource" src/types/onlineMusic.ts
rg -n "registerOnlineMusicProvider|BUILT_IN_SOURCE_ORDER|providerSupports" src/services/onlineMusic/providerRegistry.ts
rg -n "folium.sources.register" sources/*/client/index.ts
```

先確認 Omni 是否已有能力；沒有時擴充套件 `types/onlineMusic.ts`、`omni.ts` 和适用 adapter，不要新增第二條公開 bypass。加一整個平臺，按上面的“接入一個新平臺”做。
