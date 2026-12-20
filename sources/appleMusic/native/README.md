# Apple Music companion

Folia 的主 Electron 不變。獨立系統 WebView 載入 `music.apple.com`，由 Apple 官方頁面完成登入和 DRM 播放。
Folia 通過私有 stdin/stdout 管道請求搜尋、資料庫、歌詞與播放控制；憑據保留在獨立 profile，不返回渲染程序。

## macOS 14+

```sh
sh sources/appleMusic/native/macos/buildCompanion.sh
npm run dev:electron
```

開發與生產只使用原生 WKWebView，不再支持 CastLabs 或舊的 Electron 執行時環境變數。
開發輸出為 `build/apple-music-native/FoliaAppleMusicCompanion.app`，可用 `FOLIA_APPLE_MUSIC_NATIVE`
指定絕對執行檔路徑。未編譯時返回執行時不可用，不回退到其他瀏覽器。

正式打包的 `beforePack` 按目標架構編譯獨立宿主，複製到 Resources/apple-music；`afterPack` 檢查檔案完整性。
支持 x64/arm64 分開建置，不復用當前機器架構的產物。宿主的 `electron/modSystem/nativeFiles.cjs` 在安裝包中只解析 Resources 路徑，
忽略開發環境覆蓋。宿主預設隱藏、無 Dock 圖示；僅登入時顯示，登入結束後隱藏全部所屬視窗。

真實 macOS 開發版已驗證登入、隱藏播放、會話恢復、暫停/跳轉/切歌與歌詞結構，使用者確認 Folia 播放與切歌正常。
正式安裝包的安裝、簽名/公證、Intel 和系統版本相容性仍須驗收；系統 WebView 不需要 EVS，
這不免除應用分發本身的簽名/公證工作。
[macOS 驗證說明](../../test/manual/appleMusic/macos/README.md)。

## Windows 與 Linux

Windows 使用 .NET Framework 4.8 / WebView2 Evergreen 宿主，2026-11-04 起在 Windows 11 實測登入與整首播放，
從 0.7.26 起預設啟用：打包時 `build/beforePack.cjs` 用 MSBuild 編譯（只支援 x64），隨安裝包放進
`resources/apple-music/windows/`，`build/afterPack.cjs` 核對檔案齊全。[建置與驗收說明](windows/README.md)。
Linux 入口顯示「Linux 暫未支援」，不保留備用瀏覽器執行時。

## 模組

- `companionClient.cjs`：請求關聯、超時和啟動/退出；只啟動原生宿主。
- `electron/modSystem/nativeFiles.cjs`（宿主）：開發輸出、正式資源與平臺啟用策略。
- `nativeSpawn.cjs`：私有管道適配、文件代數、退出登入清理與超時換頁恢復。
- `macos/`、`windows/`：各自系統 WebView、導航白名單和登入視窗管理。
- `companionRequests.cjs`：操作白名單、引數驗證、序列排程與注入頁面的受限讀取函式。音量（`setVolume`，0–1 線性）也在這裡寫進頁面的 MusicKit，和播放命令同一條序列鏈。
- `companionQueue.cjs`：最多兩首後繼的佇列預備和複用。
- `companionFavorites.cjs`、`companionPlaylist.cjs`：喜愛與歌單寫入，不自動重試可能已成功的追加。
- `companionStorefront.cjs`：將頁面地區跟隨帳號。頁面地區與帳號不同時，MusicKit 只放試聽片段或拒播該地區沒有的歌。
  中國大陸出口訪問時，Apple 把 `/cn` 以外的頁面都重定向回 `/cn`，頁面移不過去：起播與預備佇列前在頁面內把 MusicKit 的
  `storefrontId` 改為帳號地區，帳號有訂閱時把 PREVIEW_ONLY 改回 MIXED_CONTENT（#1150、#1151）。被重定向過的地區本次執行不再跳轉，
  以免整頁過載打斷播放。新起播（不復用預備佇列）的 `playSong` 應答帶 `previewOnly`、實際播放地區與訂閱答覆 `subscribed`，
  見執行日誌的 `[AppleMusic] play started`。
- 起播失敗（#1336）：MusicKit 放棄一首歌時，原因只經 `mediaPlaybackError` 事件告訴頁面，`play()` 照樣可能成功返回。
  頁面每個播放器只掛一次這個監聽：還沒出聲的起播收到它就算失敗，錯誤碼（如 `MEDIA_LICENSE`，只留碼不留 Apple 的文字）
  隨 `playbackStatus` 的 `playback-failed` 帶回。沒有事件、但起播兩秒後播放器已停下（state 4）並丟掉載入過的這首
  （`play()` 已結束時不論載入過沒有），或 `play()` 已結束卻什麼也沒載入（state 0），也算失敗，碼為 `stopped` /
  `nothing-loaded`，不再顯示成一直暫停或轉圈。這兩種推斷出來的失敗（事件、停下）先當作起播中保留 3 秒再報出：
  一報失敗，Windows 的可見釘住就解除，渲染程序也會提示失敗，而播放器可能自己重試成功。之後真出聲就撤回；
  `play()` 被拒的失敗當場報、不撤回。“出聲”和可見釘住同一口徑：連續兩次答覆都在播且位置前進，MusicKit 載入前那一下
  “在播”不算。新起播清掉上一首的錯誤碼。
  主程序日誌各記一次：`[AppleMusic] start failed`（起播失敗）與 `[AppleMusic] player error`（出聲之後的錯誤）。

網頁不能呼叫本地控制介面或檔案操作；導航僅允許 Apple 音樂與登入主機。退出登入先銷燬舊頁面再清空宿主會話。
原生 named store 與舊瀏覽器資料分開，不復制或刪除使用者舊憑據。
收藏/歌單寫入引數相容已修正，真實寫入仍由使用者手動驗收；單測替身通過不代表上游介面始終可用。

## 搜尋與電臺

搜尋使用當前選取的平臺；播放 Apple Music 歌曲不會改變目前的搜尋來源。
選擇 Apple Music 後，搜尋經 Omni → Apple Music provider → companion → Apple 目錄搜尋。

Apple Music 的電臺頁提供個人 FM 與當前地區可用的直播電臺卡片。個人 FM 讀取帳號自己的 personal station，
通過 Apple MusicKit 使用的固定 `stations/next-tracks` POST 取得每批兩首，沿用 Folia 補歌與歌曲佇列；
讀取推薦不會呼叫 setQueue 或中斷當前播放。直播卡片先進入只有一個直播專案的集合，播放時使用 MusicKit station 引數，
持續跟隨該臺，不將節目歌曲變化當成 Folia 換歌。直播無歌曲長度、逐詞歌詞與拖動時間軸，暫停/繼續仍走原生播放器。

2026-11-03：真實 macOS 中國大陸會話驗證 Apple Music 搜尋返回 3 項、個人 FM 返回 2 首，
實際播放首首後 isPlaying=true、位置推進到 2 秒，再暫停。該地區 featured live radio 返回空陣列，
因此直播的真實出聲、節目切換與地區覆蓋仍須在 Apple 提供直播電臺的帳號地區驗收；不硬編碼或切換地區繞過結果。

## 慢網路下的啟動與列表

歌曲佇列準備完成後，起播請求不等待 `play()` 的緩衝完成；延後拒絕經播放狀態查詢報告。
暫停、恢復與手動跳轉會更新當前起播嘗試，舊回撥不能覆蓋較新的操作。
資料讀取複用當前頁面的 storefront；帳號狀態檢查強制重新整理，頁面替換或退出登入後不沿用舊快取。
歌單預設先返回列表，不等待逐張歌曲數量請求。未知數量保持未設定；顯式數量讀取仍可啟用，
目前沒有後臺數量補齊的介面通知機制。

中文地區的拉丁字母歌曲，在原名稱沒有可靠的自動歌詞匹配時，可按目錄 ID 只讀查詢日本目錄的日文曲名與歌手，
並以這一對名稱重試；已有原生逐詞歌詞時不查詢。結果（包括未找到）在當前網頁會話中按目錄 ID 快取；暫時請求錯誤不快取，播放地區不變。
中國大陸真實帳號已驗證歌曲 1588262504 的日本目錄返回所需原文；匹配結果仍取決於歌詞來源及曲庫。
