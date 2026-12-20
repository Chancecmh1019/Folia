# Apple Music（`appleMusic`，macOS 與 Windows 桌面端）

Folia 內建的 Apple Music 音源模組（Folium 2.0，模組 id `apple-music`）。原來是 `src/services/onlineMusic/UPSTREAMS.md`
裡的一節和 `src/services/onlineMusic/README.md` 的「Apple Music（桌面端，companion）」一節，隨平臺搬到這裡（路徑改成
本目錄的，其餘照舊，日期是當時寫的）。建置、佈局和依賴的規矩見 `dev/sources/README.md`。

## 遷成模組後變了什麼

- **布局**：`client/` 是渲染端的音源定義（`folium.sources.register`），`main/` 是 main 入口和原樣搬來的伴侶程式
  客戶端（`companion*.cjs`、`nativeSpawn.cjs`），`native/` 是伴侶程式的原始碼（`windows/` 的 C# WebView2 宿主、
  `macos/` 的 Swift WKWebView 宿主、建置指令碼和它的 `README.md`）。`native/` 不打進模組：建置產物仍在
  `build/apple-music-native/<平台>/`，打包時照舊放進安裝包的 `resources/apple-music/`。
- **原生件**：清單的 `native` 和受信表那一行都寫著 `apple-music-companion`；main 入口經 `api.native.path` 拿到
  伴侶程式執行檔的路徑（宿主在 `electron/modSystem/nativeFiles.cjs` 里按名字找：打包后在 `resources/apple-music/`，
  開發時在 `build/apple-music-native/`，`ELECTRON_DEV=true` 時認環境變數 `FOLIA_APPLE_MUSIC_NATIVE`）。Linux 沒有，
  請求答 `runtime-unavailable`。
- **接管**：安裝包不帶 Apple Music 時也不帶伴侶程式。`npm run sources:pack -- appleMusic`（Windows x64）把
  `build/apple-music-native/windows` 那五個檔案放進包裡的 `native/apple-music-companion/win32-x64/`，接管副本的 `api.native.path`
  答這份的 `FoliaAppleMusicCompanion.exe`。macOS 的 `.app` 不帶（經 zip 解到使用者目錄後簽名和可執行位沒驗證），macOS 上接管后
  每個請求答 `runtime-unavailable`。
- **請求通道**：client 經 `folium.rpc` 的 `request` 把操作交給 main 入口（`main/index.ts`），宿主只放主視窗主框架的呼叫
  進來，和以前 `apple-music-request` 那條 IPC 的來源校驗（`companionIpc.cjs`，已刪）一樣。操作白名單仍在
  `main/companionRequests.cjs`。
- **伴侶程式的資料夾**：仍是 `userData/apple-music-companion`（受信表認領的舊目錄，`api.paths.legacy`），登入、
  storefront 和 WebView2 / WKWebView 的資料都在裡面；「清除資料」刪的就是它。
- **停用與退出**：停用（`api.onBeforeUnload`）時關掉伴侶程式；退出時（`api.onBeforeQuit`，只在伴侶程式執行時登記）
  同樣關掉，代替以前 main.cjs 在 `will-quit` 里的那一句。
- **沒人接手的播放器**：主視窗重建、新視窗沒接手時，宿主經 `api.onPlayersOrphaned` 通知，main 入口暫停伴侶程式
  （以前是 main.cjs `pauseExternalPlayersNobodyFollows` 裡直接調）。
- **Windows 隱藏宿主只在啟播時保持可見**（PR #1080）和**大陸 storefront 在頁面裡改 `storefrontId` / `playbackMode`**
  （PR #1169）都在原樣搬來的 `main/nativeSpawn.cjs`、`main/companionRequests.cjs`、`main/companionStorefront.cjs` 裡，沒有改。
- **播放**：`playback.external@1`（伴侶程式播放，宿主驅動它並跟隨它的時鐘；主視窗重建後經 `adopt` 接手仍在響的
  播放器）。沒有 `mount`、沒有 `playback.surface@1`：伴侶程式的播放器不是應用裡的畫面，有 `mount` 的音源會被當成
  畫面歌重新播放而不是接手。沒有 `routeOf`（只走外部播放）。
- **可用與否**：client 按 `navigator` 判斷系統：macOS、Windows 可用；Linux 不可用，說明是語言表的 `linuxUnsupported`。
- **文字**：短名、登入視窗的標題與說明、Linux 不支援的說明、「全部歌曲」歌單名都在 `locales/`；全名 `Apple Music`
  寫在定義裡，各語言相同。
- **歌詞**：TTML 原樣作為 `main` 交給宿主，由宿主解析（逐詞與否看檔案自己的 `itunes:timing`）；是別的歌的歌詞來源
  （`crossSource`，要登入），`prefersOwnWordByWord` 照舊。搜別名（`getSearchAlias`）去 jp 目錄查原名。

## 上游

- **上游**：Apple Music 官方網頁與頁面內 MusicKit；網頁會變化，沒有固定版本。macOS 使用系統 WKWebView，不引入獨立瀏覽器 SDK。
- **Windows SDK**：`Microsoft.Web.WebView2` 固定為 `1.0.4314.35`，在 `native/windows/FoliaAppleMusicCompanion.csproj` 用 NuGet 精確版本區間 `[1.0.4314.35]` 宣告。升級時只改這個宿主的 SDK 宣告，並重新建置及執行 Windows 驗收。
- **Windows 執行時**：使用本機 WebView2 Evergreen，獨立於 SDK 更新；不隨儲存庫分發瀏覽器。需要系統 .NET Framework 4.8。原始碼已提供，未在 Windows 編譯或驗證 DRM，預設入口停用；實驗開關與驗收見 `native/windows/README.md`。
- **哪些測試能抓到**：Vitest 覆蓋父程序請求、佇列、協議與平臺可用性分支；抓不到 C# 編譯、WebView2 登入/DRM 出聲或執行時升級造成的網頁行為變化，必須在 Windows 實機驗收。

## 平臺說明

macOS 14+ 開發版已提供系統 WKWebView companion（`native/macos/`）。編譯原生宿主後
開發版與正式打包均只使用原生宿主，保留原有 provider、請求白名單與佇列函式；通過私有管道連線，無 EVS 依賴。
實際 macOS 15.0.1 / arm64 已驗證登入、隱藏播放、重啟恢復以及控制橋的播放/暫停/跳轉/TTML/切歌。
使用者已在 Folia 主介面確認正常播放與切歌。正式打包已接入按目標架構編譯與資源分發，實際安裝包仍待驗收。
Windows 使用 WebView2 Evergreen 原生宿主，已實測登入與整首播放，隨正式安裝包分發、預設啟用。
Linux 登入行顯示「Linux 暫未支援」。建置和驗證範圍見 `native/windows/README.md`。

`client/appleMusicProvider.ts` 接入獨立 companion 里的 Apple Music 網頁會話：登入（Apple 自己的窗口）、
歌曲搜尋、個人歌單及分頁、歌單歌曲、帳號，以及 `v1/catalog/<store>/songs/<id>/syllable-lyrics` 的 TTML。
目錄歌曲與資料庫歌曲的 id 分別保留（`sourceRef.providerData.catalogId`），歌詞和播放都按目錄 id 請求。
Apple Music 已提供資料庫專輯頁籤及專輯歌曲分頁；帳號社交資料有頭像時顯示頭像，沒有時仍顯示字母。
歌曲的專輯與歌手使用目錄關係按需解析：資料庫曲目先使用其目錄對映，多藝人的關係只有 ID 時逐個取名字，
再經 Omni 開啟目錄專輯、歌手熱門歌曲和歌手專輯。真實 macOS 帳號已核驗資料庫專輯、其曲目的目錄對映、
目錄專輯及歌手端點；首頁呈現、頭像及點選導航仍需真人驗收。
喜愛歌單通過 `extend: tags` 的 `favorited` 標記識別並分頁同步；愛心寫入經 companion 的
`v1/me/favorites` POST / DELETE。`library.getSongLikeId` 將資料庫/目錄行統一到同一個喜愛 ID，
Omni 的愛心讀取、未決操作和寫入共用這個 ID，播放 ID 不變。真實帳號的雙向寫入尚待驗收。
「加入歌單」複用 Omni 的選擇器與 `updatePlaylistTracks('add')`，只接受明確可編輯的資料庫歌單，
提交前在 companion 重新核對許可權。系統喜愛歌單不作為追加目標；普通歌單刪除與建立暫未開放，
真實帳號追加結果尚待驗收。
TTML 經現有 `parseTTML` 轉成 `LyricData`：`isWordByWord` 和 `ttml.timingMode` 來自檔案的 `itunes:timing`，
逐行檔案不會標成逐詞；Apple 沒有歌詞時交出 `lyrics: null`，不報成錯誤。provider 宣告
`prefersOwnWordByWord`：自己的歌詞是逐詞時，自動匹配只先問“歌詞匹配優先順序”選的來源，它有逐詞歌詞才替換，
其他來源不再搜（#1127）；歌詞設定裡的“保留平臺自帶的逐字歌詞”關掉後，和別的歌一樣按優先順序擇優。

Apple 的音訊受 DRM 保護，不能交出地址，所以能力是 `externalPlayback: true`、`playback: false`。播放走
`src/services/onlineMusic/externalPlayback.ts` 的 `external` 路線（`PlaybackRoute` 的第三個值）：Folia 經
`omni.playSongExternally` / `pauseExternalPlayback` / `resumeExternalPlayback` / `seekExternalPlayback` 驅動
companion；聲音不經過 Folia 的增益節點，音量和靜音由 `setExternalPlaybackVolume` 交給頁面裡的 MusicKit（啟播前後各發一次，拖動時一次只發一個、最後發最新值）。`getExternalPlaybackStatus` 每 500 ms 報告一次位置和狀態，`externalPlayback` 用外推時鐘驅動歌詞和
進度條；換到別的音源、HiFi 或 Stage 時這條路線會停掉 companion 的播放器。播放器自己換到別的歌時暫停並提示。
主視窗重建（透明背景、桌布換屏等）時播放器不停：舊視窗抓完交接快照就交出（`handOverExternalPlayback`，不再輪詢、不再按答覆動作），新視窗恢復時問一次狀態，還是那首就接管（`adoptExternalPlayback`，經 `omni.adoptExternalPlayback` 讓平臺重建自己的播放嘗試），不是或沒有新視窗接管就停掉；舊視窗最後沒被重建（主程序拒絕或放棄）時把播放器收回來（`reclaimExternalPlayback`）。主程序自己發起的重建（桌布視窗按桌面架構改透明度、桌布助手放棄）同樣先向頁面要快照（`electron/main.cjs` 的 `rebuildMainWindowWithPlaybackHandoff`）；新視窗還沒恢復完就又被重建時，把收到的快照原樣交給下一個視窗，自己隨後的接管落成已交出（`handOverExternalPlaybackDuringRestore`），恢復中途有人點了別的歌則照常答自己的狀態、停掉沒人接的那首；視窗來不及聽到請求就被換掉時，主程序把它在請求發出後讀走的快照轉給下一個視窗（`windowPlaybackHandoff.cjs` 的 `carryForward`）；重建時下一個視窗什麼快照都拿不到（舊視窗沒及時回答），主程序直接暫停還在執行的外部播放器（`pauseExternalPlayersNobodyFollows`），因為換掉的舊視窗已經夠不著它們。
companion 讀到帳號後先導航到帳號的 storefront（`https://music.apple.com/<storefront>/`）再回答帳號請求：MusicKit 只按頁面地區解析目錄 id，頁面地區和帳號不同時會接受佇列卻播不出來。播放命令在 companion 裡序列執行，暫停/換歌不會被併發拒絕丟掉。Apple Music 在 macOS 和 Windows 上宣告可用（`appleMusicAvailability`），Linux 顯示暫未支援。companion 的視窗、協議和安全邊界見 `native/README.md`。

仍未完成的驗收包括：正式安裝包、Windows 編譯與 DRM 實機測試、退出清理與異常恢復全流程、
長時間和曲末行為，以及逐詞時間的覆蓋率和同步精度。收藏/歌單寫入適配已修正，真實寫入由使用者手動驗收。

Apple Music 的推薦能力已接入個人 FM（Apple personal station 持續補歌）與地區可用的直播電臺。
直播作為單個外部播放專案，無歌曲進度和拖動；卡片與曲目讀取都經 Omni。真實中國大陸會話中，個人 FM
取歌與播放時間推進已通過，直播列表為空，直播出聲尚未實測。詳細範圍見 `native/README.md`。
