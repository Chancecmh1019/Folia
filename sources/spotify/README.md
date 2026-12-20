# Spotify（`spotify`，僅桌面端）

Folia 內建的 Spotify 音源模組（Folium 2.0）。原來是 `src/services/onlineMusic/UPSTREAMS.md` 裡的一節和
`src/services/onlineMusic/README.md` 的 Spotify 一條，隨平臺搬到這裡（路徑改成本目錄的，其餘照舊，
日期是當時寫的）。建置、佈局和依賴的規矩見 `dev/sources/README.md`；Soloist 怎麼用見 `docs/spotify-soloist.md`。

## 遷成模組後變了什麼

- **請求通道**：client 經 `folium.rpc` 的 `request` 發操作給 main 入口（`main/index.ts`），宿主只放主視窗的呼叫進來，
  和以前 `spotify-api-request` 的來源校驗一樣。main 入口里的 `.cjs` 除了下面幾處都是原樣搬來的。
- **網路**：認領的記憶體分割槽 `folia-spotify`（`api.net.session`），第一次用時設成系統代理，請求一律 `credentials: 'omit'`。
- **登入**：仍是本機回跳 `http://127.0.0.1:5588/login`（`main/signIn.cjs` 原樣），授權頁經 `api.shell.openExternal` 在
  系統瀏覽器開啟；停用時進行中的登入取消、埠關掉。
- **librespot**：原生包不打進模組，宿主按名字解析（`electron/modSystem/nativeFiles.cjs` 的 `librespot`），main 入口經
  `api.native.load('librespot')` 在第一次要音訊時才載入；載入失敗或模組不對，取音訊報 `unavailable`，其餘功能照舊。
  安裝包不帶 Spotify 時也不帶 librespot（`build/bundledSources.mjs` 把不帶的音源的原生包排除在 app.asar 外）：`npm run sources:pack -- spotify`
  按系統把 librespot 的載入器和那個系統的 `.node` 放進包裡的 `native/librespot/<系統>/`，接管副本的 `api.native.load` 就載入這份；
  舊音訊快取目錄 `spotify` 經 `claims.legacyCacheDirs` 認領，`api.cache.legacyDir('spotify')` 照常可用。程式碼不用改。
- **音訊地址**：`folia-spotify://audio/<id>?k=<key>` 換成 `folia-mod://spotify/_media/audio/<id>?once=<key>`
  （`api.media.serve('audio')`）；宿主比較兩個地址時不看 `once`。`main/audio.cjs` 收 `audioUrl` 和 `loadLibrespot`，多了
  `serve`（拆開的一次讀取），Range 的解析搬進它自己（不再 require 宿主的 `electron/transcode/protocol.cjs`）。
  key 只在一次執行內有效，舊地址不用認。
- **快取**：加密檔案仍存在宿主快取目錄下的 `spotify/`（`api.cache.legacyDir('spotify')`，內建音源表這一行認領了它），
  經 `api.cache.provideEntries` 交給宿主，和歌曲快取一起算容量上限、統計和按最久沒用的先刪；存好一首後
  `api.cache.requestPrune()` 按宿主自己的上限修剪。「清除快取」照舊刪這些檔案；「清除音源資料」連這個目錄一起刪。
  模組停用期間宿主看不到這些檔案（不算進統計，也不被修剪），重新啟用後照舊。
- **Soloist**：程式的資料目錄在認領的 `soloist`（`api.paths.legacy`）下，選程式檔案用 `api.dialog.pickFile`（預設開啟
  使用者目錄的 `Downloads`）。在播或在啟動時 main 入口挂 `api.onBeforeQuit`，退出前把它停下；沒有在跑時不擋退出。
  主視窗重建時（例如切換透明），新視窗靠 `isStatusForSong` 認出 Soloist 還在放這首歌，接著跟它的時鐘，不重新開始；
  沒有 `adopt`、沒有 `mount`。播放器都沒了（`api.media.onPlayersOrphaned`）時暫停它。
- **儲存**：登入、Soloist 的設定與金鑰、播放方式、裝置 id 仍在主程序儲存的 `SPOTIFY_SESSION_V1`、`SPOTIFY_SOLOIST_V1`、
  `SPOTIFY_PLAYBACK_V1`、`SPOTIFY_DEVICE_ID`，經 `api.legacy.store` 讀寫、`api.seal` 加密。
- **退出與停用**：退出時續期中的令牌請求和 Soloist 收尾（`api.onBeforeQuit`，只在有事時掛上）；停用（`api.onBeforeUnload`）
  時停 Soloist、關 librespot 的連線、取消登入、作廢發出的音訊地址。
- **播放方式**：`routeOf` 按當前方式答 `audio`（librespot）或 `external`（Soloist），方式一變 `handle.changed()`。
- **語言**：模組收不到換語言的事件。語言表的 `pageLanguage` 每種語言一個詞，每次調目錄前比一下，變了就丟掉按舊語言
  讀的頁。日期按語言表的 `dateLocale` 寫。
- **文字**：短名、登入視窗的標題與說明、幾種登入失敗的說明、「已點讚的歌曲」、「新發行」、探索頁卡片的型別詞、
  「與某首歌相似」、Soloist 配置清單的全部文字都在 `locales/`；全名 `Spotify` 寫在定義裡，各語言相同。
- **歌詞**：交原始 LRC 行軌（有帶時間的行才交），由宿主解析；是別的歌的歌詞來源（`crossSource: { linesOnly: true }`，要登入）。

## 上游

- **上游**：
  - Spotify 自己應用用的兩個服務，沒有公開文件：查詢服務 `https://api-partner.spotify.com/pathfinder/v2/query` 和 `https://spclient.wg.spotify.com`（`main/spotifyApiBridge.cjs`）。公開的 Web API 對這種登入一律答 429（那個檔案開頭記著 2026-10-08 實測）。
  - 登入走 `https://accounts.spotify.com/authorize` 和 `/api/token`（`main/signIn.cjs`）。
  - 音訊：`@lox-audioserver/node-librespot`（儲存庫 lox-audioserver/node-librespot），librespot 的 Node 原生模組，用帳號連上 Spotify 拿到檔案位置和金鑰；檔案從 CDN 按範圍讀、邊讀邊解密（`main/audio.cjs`）。
  - 備用的播放方式：Spotify 官方的 Soloist 程式（文件 https://developer.spotify.com/documentation/soloist），給 Spotify 不發音訊金鑰的帳號用。用的人自己下載、自己生成 API 金鑰；Folia 啟動它、經它的本機 WebSocket 控制接口播放（`main/soloist.cjs`）。
- **版本**：
  - 查詢服務：每個查詢的名字和雜湊寫在 `spotifyApiBridge.cjs` 的 `QUERIES`（改帳號的那些在同一檔案的另一張表），註釋寫著 2026-10-08 讀到的。這就是“釘住的版本”。
  - `@lox-audioserver/node-librespot` 0.5.1，在根目錄 `package.json` 的 `optionalDependencies`：沒有現成建置的系統上裝不上也不讓整個安裝失敗。本目錄的 `package.json` 釘著同一版本、宣告成 `native`：建置核對裝著的版本，不打進模組，由宿主按名字找到（`electron/modSystem/nativeFiles.cjs` 的 `librespot`）、main 入口經 `api.native.load('librespot')` 載入。升級時兩處一起改。現成建置是 win32-x64、darwin-arm64、linux-x64 和 linux-arm64（glibc），沒有 darwin-x64；打包時這些 `.node` 文件放在 `asarUnpack` 里。
  - Soloist 不隨 Folia 分發（Spotify 不許轉發它的壓縮包和程式），也就沒有釘住的版本：用的人選哪個建置就是哪個。每個建置從建置日起 90 天后拒絕啟動（退出碼 10），版本號和建置時間從 `soloist --version` 讀（`soloistBuild.cjs`，輸出格式沒有文件，讀法是寬鬆的）。
- **我們包了什麼**：查詢和改動只能經橋接層發，頁面只能發 `QUERIES` 里的名字；token 不出主程序。歌曲快取存的是 Spotify 加密過的檔案，金鑰不落盤（`audioFiles.cjs`）。Soloist 的 API 金鑰用系統鑰匙串加密存在主程序，不回給頁面；它的控制介面只開在 `127.0.0.1` 上、埠由系統挑，頁面不知道埠。
- **上游變了怎麼跟**：
  - Spotify 換掉一個查詢時答覆裡帶 `PersistedQueryNotFound`，主程序記一行 `[Spotify] query <名字> failed`。要改的是 `QUERIES` 裡那個雜湊，以及 `client/spotifyNormalize.ts` 裡讀答覆的地方。新的雜湊從哪裡讀到，程式碼和文件都沒寫：不清楚。
  - `test/unit/spotify/` 下的測試（`spotifyApiBridge.test.ts`、`spotifyAudio.test.ts`、`spotifyAudioFiles.test.ts` 等）用替身，抓不到 Spotify 改了查詢或答覆。
  - 升級 node-librespot 前看它支援哪些系統；實測在下面「平臺說明」。
  - Soloist 的命令列引數和控制介面（`-n` 裝置名、`-k`、`-D`、`-C`、`-z`（0 或 100 以上的 MB）、`-i` 初始音量、`-w 127.0.0.1:0` 與資料目錄裡的 `ws.port`，命令 `play` / `pause` / `seek` / `set_volume` / `set_repeat_*`，事件 `auth_state` / `playback_state` / `track_changed` / `position_sync`）照 2026-11 的官方文件寫；它改了，`soloist.cjs` 跟著改。它沒有曲目結束事件、會自己續播推薦，結束是按位置判斷的；`test/unit/spotify/soloist.test.ts` 用替身，抓不到它改了協議。

## 平臺說明

- `client/spotifyProvider.ts`：Spotify 音源，僅桌面端；`client/spotifyTransport.ts` 經 `folium.rpc` 的 `request` 連線 main 入口里的 `main/spotifyApiBridge.cjs`（遷之前是受限 IPC `spotify-api-request`）。
  Spotify 的檔案各層都收在本目錄裡（`client/`、`main/`、`locales/`），測試在 `test/unit/spotify/`。
  登入在使用者自己的瀏覽器裡完成（`main/signIn.cjs`）：應用開啟 Spotify 的授權頁，使用者點“同意”，Spotify 把瀏覽器送回本機的 `http://127.0.0.1:5588/login`，主程序在一次登入期間（10 分鐘）監聽這個地址，拿到授權碼後換成令牌（authorization code + PKCE，沒有金鑰）。使用者不用輸入、不用貼上、不用自己註冊開發者應用。應用對 Spotify 用的是它官方桌面客戶端的身份（開源播放器共用的那個 client id）：自己註冊的應用最多 5 個使用者，還要在 Spotify 後臺逐個登記。授權頁上顯示的應用名因此是 Spotify 自己的。埠固定為 5588（實測 2026-10-08 可用；別的埠 Spotify 認不認沒有測到，它在使用者登入之後才檢查回跳地址），被佔用時登入報 `unavailable`。令牌由主程序用 `safeStorage` 加密保存（`main/session.cjs`），不進 renderer；renderer 拿到的帳號 id 是 Spotify 帳號名的摘要。沒有系統加密時和 YouTube Music 一樣：存著的讀不出就留著、`login_status` 報 `unavailable`，這次的新登入只在這次執行裡有效並刪掉存著的。訪問令牌一小時過期，到期前一分鐘內的請求先續期（同時到來的請求只續一次）；請求得到 401 時續期後再試一次；向 Spotify 發的每個請求 30 秒沒有答覆算失敗；Spotify 已經批准、讀帳號時網路出錯的，登入不作廢，下一次輪詢再讀；只有續期被 Spotify 以 `invalid_grant` 拒絕才清掉登入並報 `auth-required`（Spotify 的續期令牌從第一次授權起六個月失效，到時要重新登入），網路錯誤和別的拒絕都保留登入。登出只是忘掉令牌：Spotify 沒有收回授權的介面。
  資料不走 Spotify 的公開 Web API：它對這種登入從第一個請求起一律答 429（實測 2026-10-08）。讀的是 Spotify 自己的應用用的兩個服務：查詢服務（`api-partner.spotify.com/pathfinder`，一組有名字的查詢，每個查詢靠一個雜湊值認，名字和雜湊的清單是橋接層的 `QUERIES`，renderer 只能發清單裡的，其中讀帳號名的那一個只有主程序自己用）和 `spclient`（一首歌的電臺、歌詞、帳號套餐）。這兩個服務沒有公開文件，Spotify 改了就要跟著改；查詢被換掉時 Spotify 的回答裡帶著 `PersistedQueryNotFound`，主程序把它記進日誌（`[Spotify] query <名字> failed`）。請求帶應用的介面語言（`Accept-Language`：zh-TW / en / id），欄目標題和歌單名跟著變。查詢的回答原樣交給 renderer，由 `client/spotifyNormalize.ts` 轉成應用自己的歌曲和集合：Spotify 的每樣東西都有 `spotify:<種類>:<id>` 形式的 uri，應用裡的 id 是最後一段；同一首歌在不同查詢裡缺的欄位不同（喜歡的歌 uri 在歌的旁邊，專輯裡的歌不帶專輯，歌手熱門歌的專輯沒有名字），都在 `spotifySongOf` 裡處理；歌單裡不是歌的行（播客單集、讀不出的條目、uri 不是所要種類的）去掉，翻頁仍按 Spotify 自己的行數走；一整頁都不是歌時接著讀下一頁，一次呼叫最多連讀 5 頁（應用把沒有歌的一頁當作列表到頭）。
  音樂庫（`client/spotifyLibrary.ts`）：歌單一欄是帳號自己建的和收藏的歌單，最前面多一項“已點讚的歌曲”（id `liked`，帶 `isLiked`，封面用最近點贊那首的封面）；歌單卡片帶 `isOwned` 當且僅當 Spotify 說這個帳號能改它的歌（自己的和受邀協作的）。歌單和專輯按 offset 翻頁，要多少給多少（實測要 343 行，50 首的歌單整份返回），一次最多要 100 行。歌手頁的歌是 Spotify 給的十首熱門歌，沒有下一頁。
  搜索：Spotify 的搜尋翻頁不乾淨（實測 2026-10-08：每頁都給足要的行數，其中約五分之一是前面給過的；它報的總數是“頁大小加五分之一”；第二頁起一律說沒有下一頁）。所以一次搜尋從頭往下走並留著，每頁只交出沒給過的歌（`spotifyProvider.ts` 的 `searchWalks`，按搜尋詞留最近 8 個；放不下時先丟只讀過第一頁的，給歌詞找歌的搜尋只讀一頁、不會回來，翻過頁的是聽的人正在看的），最多往下讀 300 行；回到之前搜過的詞接著原來讀到的地方走，已經不留著的從頭重走到要的那一頁；同一個搜尋的呼叫排隊，不會兩次要同一段。
  探索頁（`client/spotifyExplore.ts`）全是 Spotify 自己按帳號給的內容，分四段，讀到哪段才向 Spotify 要哪段（下面的數字是實測 2026-10-08，一個很少使用的免費帳號）：（1）Spotify 官方應用的首頁（查詢 `home`）：6 欄，每欄一個標題加歌單、專輯、歌手卡片，每欄給 10 個，各欄共有 6 到 50 個；帳號自己的收聽記錄欄（型別 `HomeRecentlyPlayedSectionData`、`HomeShortsSectionData`）去掉，理由同上文“應用自己的兩欄”；一欄的“更多”用查詢 `homeSection`，它不管要哪個 offset 都給這一欄的前 20 個（換成網頁播放器現在用的雜湊也一樣），所以每欄只有一批“更多”，內容是這 20 個裡首頁沒給的那些。（2）關注歌手的新發行（查詢 `queryWhatsNewFeed`，只要專輯類：2 張），標題是應用自己的（模組語言表的 `newReleases`）；讀不到時這一欄不出現，頁面照常往下。（3）Spotify 為這個帳號生成的歌單（查詢 `browsePage`，頁面 uri `spotify:page:0JQ5DAt0tbjZptfcdMSKl3`，對所有帳號相同）：9 欄共 138 個歌單，每個都帶“為該帳號生成”的標記（每日合輯、每週新發現、反覆聆聽、按歌手和按風格的合輯），沒有一個出現在首頁上，都能用 `fetchPlaylist` 開啟（27 到 50 首）；這一頁的翻頁是真的（`sectionPagination` 的 offset 對頁面上所有欄同時生效，100 個的一欄要第 51 到 100 個，給的是另外 50 個），每欄一批 20 個，“更多”的游標記著欄的 uri 和讀到第幾個；和首頁同 uri 的欄不再出一次（一頁裡一個 id 只有一欄）；這個查詢被 Spotify 拒絕或換掉時這一段不出現，頁面照常往下到第（4）段，網路錯誤時這一頁報失敗、可以重試。（4）應用自己做的“與《某首歌》相似”的歌曲欄（那首歌的電臺：橋接操作 `radio` 給出歌單 uri，再讀它的歌；50 首，第一首是那首歌自己，再問一次是同一份；3 個電臺共 150 首里 137 首不同）。种子依次是 `listened`（聽者在應用裡聽過的 Spotify 歌）和帳號在 Spotify 點讚的歌（最近的 50 首，讀到這一段時才要一次；讀不到時先用 `listened` 的種子，下一頁再要，一個種子都沒有才報失敗）。一頁 3 欄，一次從頭讀最多 9 欄（每欄向 Spotify 發兩個請求）；一欄只收別的欄沒有的歌，去掉種子自己和電臺裡重複的行，不足 12 首不成欄，只留整批（12 首一批，一般 4 批）；這些欄帶 `changesWithRead`，欄的 id 和“更多”的游標每次讀都是新的，上一次讀的游標在這一次讀裡什麼也拿不到。點贊不到 10 首的帳號每次從頭讀用的是同一批種子，欄還是那幾欄，只是欄裡的歌換了先後。下一次從頭讀先用之前沒用過的種子，全用過了先用最久以前用過的；一欄裡先排之前各欄沒交出過的歌，再排最久以前交出過的（用過的種子和交出過的歌記在各平臺共用的 `exploreReads.ts` 裡，見 `EXPLORE_ADAPTER.md` 規則 10；實測：第二次讀到的 9 欄，首批 108 首沒有一首在第一次的首批裡）。Spotify 的欄各有一個各次讀取都不變的 uri，用作欄目 id；隔幾秒連讀兩次，首頁和帳號歌單頁的欄目、條目和順序都相同，所以每次從頭讀真正不同的是第（4）段。批的大小是配合“換一批”定的：探索頁逐批走完每一欄、所有欄都沒有新的一批了才把頁面從頭重讀，20 個一批的最長一欄（5 批）和 12 首一批的相似欄（4 批）差一次就同時走完。Spotify 的首頁和帳號歌單頁上沒有單曲，全是集合。整頁讀到底是 22 個請求。
  電臺頁（2026-10-08 接上，`client/spotifyRecommendations.ts`，能力 `recommendations: true`；2026-10-08 在一個真實的 Premium 帳號上跑過一遍讀取，7 個請求：每日合輯認出來了、50 首，推薦歌單 35 個，FM 連要 4 次各 2 首、沒有重複，丟棄一首後它所在電臺剩下的歌一併丟掉並換了種子；頁面本身還沒有人看過）：三樣東西都是 Spotify 自己按帳號給的。私人 FM：一個接一個的“歌曲電臺”（橋接操作 `radio`；種子和讀電臺的函式在 `client/spotifyRadio.ts`，和探索頁“與某首歌相似”的欄共用）。種子是帳號最近點讚的 50 首歌，加上探索頁最近一次從頭讀時交來的 `listened`（`getPersonalFm` 拿不到 `listened`，所以本次執行裡沒開啟過探索頁時只有點讚的歌）。每次從還沒用過的種子裡隨機取一首：同一首歌的電臺每次都是同一份歌單，按固定順序取的話每次啟動都從同樣的歌開始。`getPersonalFm()` 每次交出接下來的 2 首（佇列因此總知道下一首是什麼），一次執行裡一首歌只交出一次，種子本身不交出；一個電臺用完換下一個種子，種子和最後一個電臺都用完時重讀一次點讚的歌（期間新點讚的歌成為新種子）。`dislikeSong`（FM 的垃圾桶）不通知 Spotify：這首歌本次執行不再交出，它所屬電臺剩下的歌整個丟掉；已經交進播放佇列的歌（最多兩首）收不回來。紅心走通用的 `likeSong`，就是 Spotify 的點贊。一個種子都沒有（沒有點贊，也沒有聽過）時 `getPersonalFm` 交回空表，首頁不出私人 FM 卡片，不編造歌曲。不設 `personalFmModes`。每日推荐：Spotify 的第一個 Daily Mix。它每天按帳號的收聽重新生成，對得上卡片上“每天更新”的說法；Discover Weekly 一週才換一次，所以沒有用它；其餘的 Daily Mix 留在推薦歌單裡。Daily Mix 是從“為您打造”那一頁（`spotifyExplore.ts` 的 `spotifyMadeForAccount`）裡按歌單 id 的字首 `37i9dQZF1E3` 認出來的，這個字首 2026-10-08 在一個真實帳號上核對過（57 個歌單裡認出了每日合輯）；認不出時日誌寫明讀到多少個歌單、其中沒有 Daily Mix，卡片是 0 首。推薦歌單：那一頁上其餘的歌單，按 Spotify 自己的順序，最多取呼叫方要的數量。那一頁的讀取結果留一分鐘，供同時來的兩個請求和隨後開啟卡片用。Spotify 換掉查詢（非網路錯誤）時這兩樣留空，FM 照常（FM 自己讀“點讚歌曲”被拒時也一樣：用在應用裡聽過的歌做種子，一首都沒有就不出 FM 卡片，頁籤其餘部分照常）；斷網時整頁讀取失敗，回到這一頁時重讀。登出、或一次登入成功後，FM 的記錄和讀到的歌單都清掉。日推頁面上的“管理推荐”和歷史日期只在平臺有 `historyRecommendations` 能力時出現（`GridView.tsx`）：Spotify 的日推頁只有歌單、數量和重新整理。
  歌詞：Spotify 自帶的歌詞只有逐行時間（`spclient` 的 `color-lyrics`，請求必須帶 `app-platform: WebPlayer`，否則答 400），不帶時間的當作沒有，交給跨源匹配。
  Spotify 也是跨源匹配的一個歌詞來源（音源定義裡 `lyrics@1` 的 `crossSource: { linesOnly: true }` 加 `access: 'account'`，宿主據此登記歌詞來源 `spotify`；預設順序裡的位置仍是宿主 `src/utils/lyrics/lyricSources.ts` 的 `BUILT_IN_ORDER`，怎麼搜、怎麼取在 `lyricMatchSources.ts`），別的平臺、本地和 Navidrome 的歌都能用它。它只用帳號自己的登入來答，所以只在 Spotify 登入著的時候出現在“匹配歌詞”對話方塊的標籤和設定的“歌詞匹配優先順序”里（`useLyricMatchSources`），自動匹配在沒登入時不向它發請求（`isLyricMatchSourceOffered`）。自動匹配裡它只可能當逐行的備選：別的來源已經給出逐行歌詞後不再問它，每試一個歌手名最多一次搜尋加一次取詞（所有來源都落空、換另一種歌手寫法重試時再來一遍）；正在放的就是 Spotify 的歌時直接用手上那份歌詞，不發請求。把它選成首選來源時，Spotify 的歌保留自己的逐行歌詞，只有別處找到逐字歌詞才換。搜尋用的是和其他來源一樣的“歌名 - 歌手 - 專輯”（實測 2026-10-08：英文、日文、中文各取知名歌曲共 4 首，都搜到並取到帶時間的歌詞）。本地歌曲從 Spotify 匹配到歌詞時，歌名、歌手、專輯和封面也照其他來源的規矩取自 Spotify（`onlineMetadata.source` 為 `spotify`）；“匹配後設資料”對話方塊不搜 Spotify。設定裡選了 Spotify 之後登出，這一項不再顯示，自動匹配和設定頁都當作沒有選過，按預設的首選（QQ）走；存著的選擇不動，再登入就恢復。兩處留著沒改：對話方塊開著 Spotify 標籤時帳號登出，標籤消失但對話方塊還停在 Spotify 上（搜不到東西）；每次自動向 Spotify 搜歌詞都會佔掉搜尋頁留著的 8 個搜尋詞裡的一個，被擠掉的搜尋詞翻下一頁時從頭重走。
  播放（2026-10-08 接上，`main/audio.cjs`）：Spotify 自己的音訊只給付費帳號（它對所有第三方播放器的限制）。帳號是否付費在登入時讀出並存下（`vipType`），之後每次讀登入狀態時最多十分鐘重讀一次；存下的是免費帳號時，要一首歌之前先重讀一次套餐（最多 30 秒一次），所以帳號開通會員後不用重新登入，第一次點播放就能聽。讀套餐的請求還在路上時，這期間要的歌都等同一個答覆。只有 Spotify 這次執行裡親口答過“免費”才報 `subscription-required`（佇列停下並提示“Spotify 需要會員才能播放，當前帳號不是會員”；這個原因和“只能試聽”分開：平臺給試聽片段時照放片段並提示（見下面 `resourceCache.ts` 一條），免費帳號卻一段也不播；日誌裡帶它答的 `catalogue` 和 `product`）；套餐讀不到時不算免費，照常去取歌，由播放元件決定成不成；重讀時發現登入已失效報 `auth-required`。套餐讀失敗時沿用已存的，不把付費帳號記成免費。
  Spotify 把每首歌存成 CDN 上的一個加密檔案。主程序用 `@lox-audioserver/node-librespot`（librespot 的 Node 繫結，原生模組，可選依賴）以帳號的 token 連上 Spotify，問到檔案的 CDN 地址和 AES-128 金鑰（`resolveAudioFileAsync`，實測一次 0.1 到 0.4 秒，第一次連同建立連線約 1.3 秒）。音訊地址是應用自己的 `folia-mod://spotify/_media/audio/<trackId>?once=<key>`，每次 `getAudioSource` 都換一把 key；音訊元素要哪一段，主程序就按 Range 向 CDN 要哪一段，邊讀邊解密（計數器模式，可以從任意位元組開始），解密後的音訊不落盤，也不在記憶體裡留整首歌（加密檔案本身可以存檔，見下一段）。Ogg 檔案開頭有 167 位元組是 Spotify 自己的頁，不交給播放器（應用看到的檔案從它之後算起）。CDN 地址有時效：10 分鐘後或被 CDN 拒絕（401/403/404/410）時重新問一次；重新問到的檔案長度或型別變了，舊地址答 503，渲染端換新地址。連線放久了可能被 Spotify 關掉：在留著的連線上問失敗時新建一次連線再問；Spotify 明說這首歌沒有（`track is unavailable`、`no audio files available`）時報 `not-playable`，不新建。登入、登出會關掉連線並作廢所有已發出的地址。音質：`standard` 要 160 kbit/s，其餘檔位要 320 kbit/s（Ogg Vorbis；Spotify 的無損沒有接）。所以 adapter 只列兩檔（`playback.audioQualityLevels: ['standard', 'high']`）：音質選項在 Spotify 下只有 `standard` 和 `high` 兩個按鈕，存著的偏好是 `lossless` 或 `hires` 時亮的是 `high`，交給主程序的也是 `high`。用 Soloist 播放時不要檔案，音質由 Soloist 自己定：它帶 FLAC 解碼，宣告 `supports_remote_audio_quality_control`，音質在 Spotify 應用裡這臺裝置的選單上設，Folia 的接口裡沒有音質命令。所以這時 `playback.audioQualityNotice` 給出「在 Spotify 應用裡設定」，音質選項顯示這句話，不顯示按鈕。
  **Spotify 的音訊存檔時保持 Spotify 自己的加密**（2026-10-08，`main/audioFiles.cjs`）：Spotify 給的檔案本來就是加密的，歌曲快取開著時主程序把它原樣寫進快取目錄下的 `spotify/`（`<歌曲 id>-<位元速率>.bin`，先寫 `.part`，位元組數對上才改名），**金鑰不寫盤**，每次執行向 Spotify 重新要，所以盤上的檔案離開登入著的會員帳號打不開，也不能離線播放。解密後的音訊不寫盤，也不進渲染端的歌曲快取。這些檔案算進歌曲快取的容量上限（和原始音訊、轉碼一起按最久沒用的先刪）、大小統計和“清除快取”；快取目錄可能是使用者自己選的資料夾，所以列出、統計、刪除都只認自己命名的檔案，“清除快取”不動 `spotify/` 裡別的東西。只存能核對金鑰的檔案（Ogg；用這次拿到的金鑰解開頭，對不上就刪掉重新走 CDN）。讀：音訊地址的每個請求先看盤上有沒有整份（長度要和這個地址對應的檔案一致），有就讀盤，沒有照舊讀 CDN；盤上有時定位歌曲也不再向 CDN 要開頭位元組。寫：provider 的 `playback.keepAudio(url)` / `hasKeptAudio(url)`（`providerRegistry.ts` 的 `keepsOwnSongAudio`、`keepProviderSongAudio`、`hasProviderKeptSongAudio`）。兩處會要求存：automix 提前分析（`profileService.ts`，先存再讀，所以分析讀的就是盤上那份）和整首播完（`playedTrackCache.ts`）；存好後按歌曲快取寫入同樣的方式通知（`notifyAudioCached`），並帶上讀這份檔案用的地址，等著的人聲分離被喚醒：“下一首”的分離請求常常在這首歌還沒有地址時就排上了，沒有這個地址它醒來也無從讀。分析那邊每次經過這首歌都會問一遍（`profileService.ts` 的 `keepWithProvider`），包括以前測量過、這次不再讀的歌：這樣的歌檔案可能不在盤上（功能上線前測的，或被容量上限刪了），歌曲快取開著就補存。“盤上有沒有”只看硬碟，不問 Spotify。**人聲分離現在有**：`stems.ts` 仍然不下載，但盤上已有的檔案它通過這首歌的地址讀（讀的是盤，不是網路）。注意分離本身對所有歌都會把要分離的那 30 秒解碼後的取樣臨時寫到系統臨時目錄（`electron/analysis/sidecar.cjs` 的 `folia-htd-*`），跑完就刪；Spotify 的歌進了分離也一樣，這一小段是解密後的。流量：一首歌第一次播放時，如果它之前沒被當作“下一首”提前分析過，播放那一路仍從 CDN 讀，另有一次整份下載寫盤；之後的播放、拖進度、分析、分離都讀盤。
  等待都有時限（30 秒）：建立連線、問檔案位置、檔案的頭幾個位元組、CDN 的應答、讀流中途沒有資料。CDN 答的 `Content-Range` 起點和要的不一樣時按網路錯誤處理（別處的位元組用這裡的計數器解出來是噪音）。
  原生模組只有部分系統的現成建置（0.5.1：win32-x64、darwin-arm64、linux-x64/arm64 glibc；**沒有 darwin-x64**）。沒有建置的系統上模組載入失敗，`getAudioSource` 報 `unavailable`，其餘功能不受影響；所以它是 `optionalDependencies`（安裝指令碼在沒有現成建置時會嘗試用 Rust 從原始碼編譯，失敗不應讓整個安裝失敗）。打包時 `build/afterPack.cjs` 只留目標系統的那一份。原生模組自己直連 Spotify（接入點的 TCP 連線和幾個 HTTPS 請求），不走應用的系統代理設定；CDN 的請求走。
  喜歡與收藏（2026-10-08 接上，`client/spotifyMutations.ts`；三種改動都在真實帳號上各做一次、讀回、再撤回）：渲染端只說“哪個 uri、留還是不留”（橋接操作 `library`，只收 `spotify:track|album|playlist:<22 位 id>`），改動的名字和雜湊留在主程序（`CHANGES`），渲染端不能通過 `query` 發改動。歌和專輯用 `addToLibrary` / `removeFromLibrary`（變數是 `libraryItemUris`；這對改動拒收歌單），歌單用 `addItemsToRootlist` / `removeItemsFromRootlist`（變數是 `uris`）。Spotify 拒絕一個改動時答的是狀態 200 加 `errors`，所以帶 `errors` 的答覆、或者沒有帶回改動結果的答覆，一律算沒改成。能收藏的是專輯和別人的歌單；帳號自己的歌單和“已點讚的歌曲”不能（`canSubscribe`）。**把帳號自己的歌單移出音樂庫等於刪掉它**，而卡片不一定知道歌單是誰的（首頁和“為您打造”的卡片不帶這個資訊，音樂庫裡的卡片帶），所以主程序在改歌單之前先向 Spotify 讀一次這個歌單（`fetchPlaylist`）：歌單的主人是當前帳號、帳號能管理它、或者 Spotify 沒說主人是誰，都拒絕（`unsupported`）。
  讀狀態：紅心來自 `getLikedSongIds`（`fetchLibraryTracks`，一次要 500 行，按實際給的行數往下讀，讀到 Spotify 說的總數為止，最多讀 20000 行，不管要幾次請求，最後一次只要剩下的行數（一次請求一行都沒給也停）；讀到的名單和重新整理期間在應用裡點過的紅心由 omni 的那條規則對賬（上面“修改”一行）；要 1000 行的請求被接受過，但試的帳號只有 27 首，Spotify 一次最多給多少沒有量出來；沒讀到 Spotify 說的總數時記一行日誌、結果標成沒讀全（`whole: false`），這次讀取只加紅心，超出的部分紅心保持原樣；答覆裡沒有名單時拋錯，不當成空名單），由 `account/accountRead.ts` 在讀帳號時讀一次並存進帳號快照，讀失敗時紅心保持原樣。沒讀全時，正在放的歌和播放佇列裡的歌的紅心另外問（`library.areSongsLiked`，由 `account/likedChecks.ts` 發起）：`areEntitiesInLibrary` 帶歌的 uri，一次請求最多 50 首，答覆按行序對應（`lookup[i].data.saved`；行數和 uri 數不一樣時一首都不認），日誌一行 `[Spotify] areEntitiesInLibrary for <n> tracks: …`；它對歌給不給資料、一次最多收幾個 uri，都沒有用真實帳號試過。專輯是否已收藏問 `areEntitiesInLibrary`（`lookup[0].data.saved`；它對歌單不給資料），歌單是否已關注讀 `fetchPlaylist` 的 `playlistV2.following`。
  歌單裡歌曲的增刪和新建歌單（2026-10-08 接上；在為試驗建的歌單上做過並撤回，試驗歌單隨後移出音樂庫）：`updatePlaylistTracks` 走橋接操作 `playlist_edit {id, action: add|remove, tracks}`（一次最多 100 首），`createPlaylist` 走 `playlist_create {name}`（名字最長 100 字）。主程序每次改之前先把歌單整份讀一遍（`fetchPlaylist`，一次要 500 行，按實際給的行數往下讀，最多 40 次請求），一是確認 Spotify 說這個帳號能改它的歌（`currentUserCapabilities.canEditItems`，否則 `unsupported`），二是因為兩種改動都要用到歌單裡現有的行：Spotify 的 `addToPlaylist` 會把已經在裡面的歌再加一次（實測加兩次得兩行），所以只加歌單裡沒有的；`removeFromPlaylist` 按行的 `uid` 刪，不按歌的 uri，所以把這首歌的每一行都刪掉。只有整份讀到才改：Spotify 說答覆不完整（資料旁邊帶 `errors`）、答覆裡沒有行、或者歌單比讀取上限還長，都拒絕改動，否則會把已有的歌再加一次，或者把沒刪掉的歌報成已刪。沒有自己 `uid` 的行也算“歌單裡有這首歌”。兩次改動同時發給同一個歌單時不排隊，各讀各的（選擇框自己擋住了連點）。新建分兩步：`POST spclient /playlist/v2/playlist`（答 `uri`），再用 `addItemsToRootlist` 放進音樂庫；第二步失敗時歌單存在但不在任何人的音樂庫裡。新建的歌單是否公開沒有量。能加歌的是帶 `isOwned` 的歌單，“已點讚的歌曲”除外（`canAddToPlaylist`）。播放面板的“加入歌單”在 provider 有 `createPlaylist` 時帶“新建歌單”（`omni.canCreatePlaylistForSong` / `createPlaylistWithSong`，`src/components/app/AddToPlaylistHost.tsx`），目前只有 Spotify 有。加進去的是面板上顯示的那首歌，由 `AddToPlaylistHost` 交給回撥（過渡期間播放狀態裡的當前歌已經是下一首）。新建成功但加歌失敗時重新整理一次歌單列表，讓新歌單出現在選擇框裡，再試時不會建出第二個。歌已經在歌單裡時沒有東西發給 Spotify，介面照樣提示“歌單已更新”。應用裡沒有刪除歌單的操作。
  探索頁卡片的第二行，只在 Spotify 的頁面上由介面卡自己寫（`client/spotifyExplore.ts` 的 `itemOf` / `songItem`，放進條目的 `subtitle`；界面 `exploreFace.ts` 的 `faceOf` 有 `subtitle` 就用它，沒有就按各平臺共用的老規則：有名字寫名字，沒有才寫型別）：先寫這是什麼，再寫是誰的，例如“歌曲 · 歌手名”“專輯 · 歌手名”“歌單”。原因是老規則在這裡分不出東西：首頁和“為您打造”的 115 張歌單卡片主人全是 Spotify，每張都只寫“Spotify”；主人是 Spotify 時不寫名字，是別人時照寫。專輯卡片按 `albumType` 寫發行形式：Spotify 把一兩首歌的發行也當作專輯（`SINGLE`），卡片上寫“單曲專輯”，另有 EP 和合輯；首頁卡片和新發行帶 `albumType`（實測），不帶的按普通專輯寫。歌手卡片不設 `subtitle`（老規則本來就寫“歌手”）。應用自己的兩欄（最近播放、再聽一次）各平臺共用，沒有動。
  日志都以 `[Spotify]` 開頭：主程序記登入狀態的變化、失敗的請求（錯誤碼加 Spotify 的狀態碼或原話，地址和長串抹掉）、套餐變化；渲染程序記探索頁每次讀到的欄數和條目數、自帶歌詞有沒有、失敗的請求及耗時。

## 目錄

| 位置 | 是什麼 |
| --- | --- |
| `mod.json` | 清單：`folium: 2`，原生件 `librespot`，音源 `spotify`，四種語言的名字 |
| `package.json` | `ws` 釘死版本打進 main 入口（`bundle`）；node-librespot 釘死版本，`native` |
| `client/index.ts` | client 入口：接上請求通道和播放方式，在第一個 `await` 前 `folium.sources.register` |
| `client/spotifyProvider.ts` | 音源定義：`search@1`、`songs@1`、`playback.audio@1`、`playback.external@1`、`lyrics@1`、`auth@1`、`library@1`、`catalog@1`、`recommendations@1`、`explore@1`、`mutations@1` |
| `client/spotifyTransport.ts` | 經 `folium.rpc` 調 main 入口；錯誤用 `folium.sources.error` 做，main 入口說的原因掛在 `cause` 上 |
| `client/spotifyNormalize.ts` | main 入口交來的查詢答覆 → 公開契約的 DTO |
| `client/spotifyCatalog.ts`、`spotifyLibrary.ts`、`spotifyMutations.ts` | 目錄與曲庫、紅心、收藏與歌單增刪 |
| `client/spotifyExplore.ts`、`spotifyRadio.ts`、`spotifyRecommendations.ts` | 探索頁、歌曲電臺、電臺頁 |
| `client/spotifySoloistPlayback.ts`、`spotifySetup.ts` | 播放方式與 Soloist（外部播放器）、登入窗口裡的 Soloist 配置清單 |
| `client/spotifyFailure.ts`、`spotifyLoginFailure.ts` | main 入口的錯誤與原因的意思 |
| `main/index.ts` | main 入口：分割槽、音訊路由、快取、Soloist 的目錄、登入儲存接到 `api.*` |
| `main/*.cjs` | 原 `electron/spotify/` 的文件 |
| `locales/` | 短名、登入視窗、Soloist、探索頁的字，`pageLanguage`、`dateLocale`；`zh-TW.json` 由建置生成 |
