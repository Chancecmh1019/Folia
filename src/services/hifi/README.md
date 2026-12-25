# HiFi 原生直通（mpv）

桌面版可選的第二套音訊引擎。本地曲庫和（可選的）Navidrome 歌曲交給 mpv 子程序，由 Electron 主程序經 JSON IPC 控制，按原始檔的格式直接送到輸出裝置；線上歌曲和 Stage 推來的歌照舊走 `<audio>` + Web Audio。當前這首走哪套引擎記在 `usePlaybackStore` 的 `playbackRoute`（`'web' | 'hifi' | 'external'`，不持久化，每次起播重新判；`external` 是 Apple Music companion 那條路線，見 `src/services/onlineMusic/README.md`）。網頁版沒有 `window.electron.hifi`，本目錄的每個方法都回安全的預設值，不拋錯。

跨程序的形狀（引擎狀態、載入請求、錯誤碼、訊號鏈路）都在 `src/types/hifi.ts`。主程序只回錯誤碼，文案在渲染端按 `hifi.errors.<code>` 取。

## 結構

```text
src/components/hifi/useHifiPlaybackBridge.ts（App 里挂一次）
  -> src/services/hifi/hifiPlayback.ts（判路線、起播、接管、守衛）
       -> hifiEngine.ts ──window.electron.hifi（preload）──> electron/hifi/hifiIpc.cjs
                                                               -> mpvSession.cjs ──JSON IPC──> mpv 子程序
       <── hifi:state / hifi:clock / hifi:error 推送 ───────────────┘
mpv ──HTTP（Range）──> electron/hifi/sourceBridge.cjs（127.0.0.1，每個源一個隨機令牌）
                        ├─ 本地文件：hifi:read ──> 渲染端 hifiSourceResponder.ts（File.slice）
                        └─ Navidrome：主程序 net.fetch 帶憑據的 stream 地址
```

### 主程序 `electron/hifi/`

- `hifiErrors.cjs`：錯誤碼錶（和 `HifiErrorCode` 一致）、帶碼的 Error；把 mpv 的日志行和 `end-file` 歸到錯誤碼；給日誌的說明去掉查詢串。
- `mpvArgs.cjs`：啟動引數和 `loadfile` 命令（純函式）。命令列上的裝置永遠是 `auto`；裝置名只認白名單裡的字元，ALSA 會執行或寫檔案的外掛（`file:`、`pipe` 等）一律回落 `auto`。Linux 上永遠不請求獨佔（`effectiveExclusive`）。
- `mpvIpcClient.cjs`：JSON IPC 客戶端，一行一個 JSON，按 `request_id` 配對回覆、按 observe id 分發屬性變化；Windows 命名管道的連線。
- `mpvRuntime.cjs`：找 mpv、探版本（最低 0.39.0）、判能不能做 DoP，結果是 `HifiRuntimeStatus`。
- `mpvRuntimeInstaller.cjs`：按清單下載 mpv（先 GitHub 原址，不行再換清單 `mirrors` 里的 gh-proxy），邊下邊算 sha256，核對後解壓到 `userData/hifi-runtime/mpv/<version>/`，只留最新兩個版本。
- `approvedMpvPath.cjs`：主程序從系統檔案框拿到的手動 mpv 路徑，單獨存在 `userData/hifi-runtime/approved-mpv-path.json`。
- `sourceBridge.cjs`：只聽 127.0.0.1 的來源橋（見下面“為什麼要來源橋”）。
- `mpvSession.cjs`：會話狀態機：按需拉起 mpv、載入、走帶、無縫預載、時鐘節流（約 4 Hz）、空閒 5 分鐘退出、當機熔斷；Linux 上從 `/proc/asound` 補 hw: 直連裝置。
- `hifiIpc.cjs`：只認主視窗的呼叫、校驗每個載荷，把狀態推回主視窗，替來源橋向持有 File 的渲染程序要位元組，開檔案框批准手動路徑。
- `pipewireProbe.cjs`：Linux 上用 `pw-dump` 讀 mpv 那路流（`--audio-client-name="Folia HiFi"`）在 PipeWire 裡的去向，結果是 `HifiOutputProbe`（`hifi:probe-output`，渲染端 `window.electron.hifi.probeOutput()`）。見下面“Linux：PipeWire 報的取樣率”。
- `mpris/`：Linux 上 HiFi 的系統媒體控制，見下面“Linux：主程序登記 MPRIS”。`dbusWire.cjs` 是 D-Bus 線上格式（按簽名編解碼、拼拆訊息、匯流排地址、EXTERNAL 認證行，純函式）；`dbusConnection.cjs` 是會話匯流排客戶端（unix 套接字、認證、Hello、方法呼叫和訊號）；`mprisService.cjs` 是 `/org/mpris/MediaPlayer2` 那個物件；`mprisIpc.cjs` 校驗渲染端推來的狀態和封面（`hifi:mpris-state`、`hifi:mpris-artwork`），按鍵經 `hifi:mpris-command` 推回主視窗。沒有引入 D-Bus 的庫。

下載用的清單在 `shared/mpvRuntimeManifest.json`。主程序的接線只在三處：`electron/main.cjs`（建 runtime、installer、bridge、session，`registerHifiIpc`；Linux 上 `registerMprisIpc`，`will-quit` 時 `dispose()`；退出的每條路都 `killSync()`；主頁面一去不回時 `stop()`）、`electron/preload.cjs`（`window.electron.hifi`，型別在 `src/vite-env.d.ts`）、`electron/debug/crashLog.cjs`（`installCrashHandlers` 的 `beforeExit`，當機退出前殺掉 mpv）。

### 契約和設定

- `src/types/hifi.ts`：跨程序契約。
- `src/stores/useHifiSettingsStore.ts`：`folia_hifi_*` 設定鍵（預設：關、裝置 `auto`、獨佔開、DSD 轉 PCM、Navidrome 也走 HiFi、軟體音量關）；`selectHifiEngineConfig` 拼出推給主程序的 `HifiEngineConfig`。主程序不讀這些鍵。
- `src/stores/usePlaybackStore.ts`：`playbackRoute` 和 `setPlaybackRoute`。

### 渲染端服務 `src/services/hifi/`

- `hifiEligibility.ts`：一首歌走哪套引擎（`playbackKindOfSong`、`resolvePlaybackRoute`）。
- `hifiEngine.ts`：包住 `window.electron.hifi` 的客戶端單例，寫 `useHifiEngineStore`，分發時鐘、錯誤和狀態，記本次會話回落過的歌；`probeOutput(trackKey)` 問一次 PipeWire 探測，只收當前這首、最晚發出的那次。
- `hifiEngineRules.ts`：客戶端的對外形狀和純規則（取消的載入、說明 mpv 不能用的錯誤碼、兩份配置算不算一樣、哪些輸出驅動落在 PipeWire 上、探測結果收不收）。
- `hifiEngineStore.ts`：`useHifiEngineStore`：支不支援、執行時、引擎狀態、安裝進度、裝置、最近的錯誤、熔斷、最近一次 PipeWire 探測（`outputProbe`，帶著替哪個 trackKey 探的）。
- `hifiPlayback.ts`：資料流入口：`hifiRouteFor`、`beginHifiTrack`（起播，或接管視窗重建前還在放的那首）、`installHifiPlayback`；相鄰檔案的對外函式經它匯出。
- `hifiTrackStore.ts`：當前曲目、載入到哪一步、源格式，和外推的播放時鐘（`getHifiPosition`）。
- `hifiTrackLoad.ts`：拼載入請求、剛離開 Web 引擎時 `DEVICE_BUSY` 的重試、停著的恢復先不載入、被換下的曲目何時撤檔案。
- `hifiTrackDriver.ts`：主程序推來的狀態和時鐘 → 播放時鐘和 shim，只認當前曲目。
- `hifiRouteGuard.ts`：離開 HiFi 路線的唯一齣口；也管上一個視窗留下、這個視窗沒接管的那一首。
- `hifiTransport.ts`：播放、暫停、跳轉：發 IPC，先把 shim 和時鐘改成預期的樣子。
- `hifiGapless.ts`：無縫接播：`loadfile append` 預載下一首、下一首變了就撤、mpv 接上時換成當前曲目。
- `hifiClock.ts`：按 `performance.now()` 外推 mpv 約 4 Hz 推來的位置。
- `hifiMediaShim.ts`：給 Media Session、聽歌上報、scrobble 這些只讀觀察者一個像 `<audio>` 的物件；`getObservedMedia()` 在 HiFi 路線上返回它，在 `external` 路線上返回 companion 路線註冊進來的那份。通用的 shim 類在 `src/services/mediaShim.ts`。
- `hifiSourceResponder.ts`：`sourceKey` → `File`，按來源橋的請求切片回送。
- `sourceSpec.ts`：原始檔本身的格式：本地讀檔案頭（music-metadata），Navidrome 用 Subsonic 返回的字段。
- `signalPath.ts`：源 → 傳輸 → 解碼 → 處理 → 輸出逐級比對，判斷是不是原生直通；Linux 上有 PipeWire 探測時再加 `system` 一級。
- `signalPathSystem.ts`：`system` 一級本身：拿 PipeWire 探測和 mpv 交出的格式逐項比（取樣率、濾波鏈、軟體音量、別的流、聲道）。

### React 一側 `src/components/hifi/`

- `useHifiPlaybackBridge.ts`：裝上推送驅動，把設定和迴圈推給主程序，載入好了自動播放，引擎狀態寫回播放 store，放完換下一首（隊尾停掉 mpv），失敗或關掉 HiFi 時讓這首在 Web 引擎上接着放。
- `hifiRouteTransport.ts`：傳輸控制用的 `resumeHifiPlayback` / `seekHifiRoute`，播放意圖、隊尾重放，以及把這首挪去 Web 引擎。
- `useHifiGaplessPreload.ts`：按佇列、迴圈和私人 FM 算出下一首，當前這首就緒滿 2 秒後交給 `hifiGapless` 預載。
- `useHifiAutomixGate.ts`：當前或下一首走 HiFi 時關掉智慧過渡。
- `useWebEngineYield.ts`：切到 HiFi 的那一下停掉過渡、卸下兩個 deck、挂起 AudioContext；切回 Web 時恢復它。
- `useHifiMediaSessionKeepAlive.ts`：Windows、macOS 共享輸出時迴圈放一段靜音，讓系統媒體控制一直在；Linux 上不放。
- `useHifiMpris.ts`：Linux 上把當前曲目、播放狀態、位置和封面推給主程序的 MPRIS，收它轉來的按鍵（和 `useMediaSessionBridge` 用同一組選項）。
- `useHifiSignalPath.ts`：播放介面讀訊號鏈路的 hook，另有 `useIsHifiRoute`。
- `useHifiOutputProbe.ts`：什麼時候問 PipeWire 探測（見下面“Linux：PipeWire 報的取樣率”），挂在 `HifiSignalPathPanel` 裡，面板關著也在跑。
- `hifiSignalText.ts`：徽標和麵板上的文字。
- `hifiSystemText.ts`：PipeWire 那一級的文字：逐項檢查、沒切取樣率的原因、要放進配置的那一行或要在終端執行的命令。
- `HifiBadge.tsx`：播放膠囊進度條旁的小牌子（`HifiProgressRow`），點一下開啟鏈路面板。
- `HifiSignalPathPanel.tsx`：訊號鏈路面板，在 `src/components/app/overlays/AppOverlays.tsx` 掛一次；開關在 `hifiPanelStore.ts`。
- `HifiSystemReport.tsx`：面板里 PipeWire 那一級的檢查、原因、可複製的配置行或命令，和麵板底下“以上是 PipeWire 報告的狀態…”那句。
- `HifiBypassNotice.tsx`：音訊效果器視窗頂上的“HiFi 繞過了均衡器和音效”。

### 設定

沒有單獨的 HiFi 分割槽：桌面版「播放控制」頁（`pages/PlaybackPage.tsx`）最上面畫 `pages/hifi/HifiSettings.tsx`，兩組：

- `HifiEngineGroup.tsx`「播放引擎」：本地文件和 Navidrome 用 Web Audio 還是 mpv（二選一，存的仍是 `folia_hifi_enabled`），寫明只對本地檔案和 Navidrome 生效、線上歌曲始終用 Web Audio；第一次選 mpv 先問滿音量。選了 mpv 才出現：mpv 會停用哪些 Web Audio 功能（均衡器、音效、ReplayGain、淡入淡出、智慧過渡、頻譜、歌詞影片匯出）、mpv 狀態和下載 / 更新 / 重新檢測、Linux 的包管理器命令、手動指定 mpv、Navidrome 也用 mpv。
- `HifiOutputGroup.tsx`「mpv 輸出」，只在選了 mpv 時畫：輸出裝置（Linux 標「直連」）、獨佔模式（Windows / macOS，提示獨佔時系統媒體控制不可用；Linux 不畫）、軟體音量、`HifiDsdRows.tsx`（轉 PCM 或 DoP，只在 Windows 畫，別處存著 DoP 時也畫出來好改回）。

已知限制那一組和幾段長說明（Linux 沒有獨佔、PipeWire 的 allowed-rates、ASIO、mpv 路徑的解釋）去掉了：被繞過的功能並進了選 mpv 后的那句提示，PipeWire 沒切取樣率時訊號鏈路面板自己給原因和配置。`options.ts` 宣告組和選項，組 id 就是錨點（`hifiEngine`、`hifiOutput`，都在 `playback` 分割槽）；mpv 的行和輸出組的 `available` 跟著當前選的引擎走，選 Web Audio 時設定搜尋也搜不到它們。`runtimeState.ts` 是設定和命令面板共用的執行時判斷。

### 命令

`src/components/command-palette/commands/hifiCommands.ts`：`hifi-toggle`、`hifi-settings`、`hifi-exclusive-toggle`、`hifi-navidrome-toggle`、`hifi-software-volume-toggle`、`hifi-redetect-mpv`、`hifi-download-mpv`、`hifi-signal-path`（只在 HiFi 路線上可用）。DoP 故意沒有命令：不支援 DoP 的 DAC 會放出噪聲，這個選擇只在設定頁的警示旁邊做。音量命令在 HiFi 固定音量時只提示“音量由您的 DAC 或功放控制”（`surfaces/volumeSurface.ts` 的 `isHifiVolumeFixed`）。

### 目錄外接線點

| 位置 | 做什麼 |
| --- | --- |
| `src/App.tsx` | 挂 `useHifiPlaybackBridge`、`useWebEngineYield`、`useHifiMediaSessionKeepAlive`、`useHifiMpris`（和 `useMediaSessionBridge` 共用 `mediaSessionOptions`）；`useHifiAutomixGate` 進 automix 的 `isEnabled`；跳轉攔截先走 `seekHifiRoute`；HiFi 路線上 deck 不給 src，deck 的事件處理直接返回 |
| `src/components/app/playback/start/useLibraryPlaybackController.ts` | 本地 / Navidrome 起播：讀檔案前先 `hifiRouteFor`，HiFi 不做 blob URL，改調 `beginHifiTrack` |
| `src/components/app/playback/source/songAudioSource.ts` | `loadLocalSongHifiSource`；Navidrome 用 `getStreamUrl(config, id, 'raw')` |
| `src/components/app/playback/restore/*` | 恢復和視窗交接的 HiFi 分支（`adoptRunning`、延後載入、`releaseUnclaimedHifiTrack`、交接時的位置取 `getHifiPosition()`） |
| `src/components/app/playback/useStagePlaybackController.ts` | Stage 快照記下路線，回來時先卸掉 deck，再重新按 HiFi 起播 |
| `src/components/app/playback/bridges/` | 傳輸控制、空格鍵、遙控跳轉的 HiFi 分支；`usePlaybackVisualizerBridge.ts` 在 HiFi 上按 `getHifiPosition()` 走時鐘，頻譜停在待機動畫 |
| `useMediaSessionBridge`、`usePlaybackReporter`、`useNavidromeScrobbleReporter`、`useRecentPlaysRecorder`、`useObsBrowserSourcePublisher`、`useElectronPlaybackBridge` | 讀 `getObservedMedia()`，路線變了重新繫結 |
| `src/components/FloatingPlayerControls.tsx`、`src/components/panelTab/`（`controls/SoundTiles.tsx`、`controls/VolumeRow.tsx`、`AudioEqualizerDialog.tsx`、`ReplayGainControl.tsx`） | 進度條旁的徽標；鏈路入口代替智慧過渡和均衡器兩格；音量行停用；繞過說明 |
| `src/hooks/useElectronVideoExportController.ts` | HiFi 路線上拒絕匯出影片 |
| `src/library/app/createLibraryAccountPort.ts` | 切換資料庫平臺時 `leaveHifiRoute()` |

## 為什麼用 mpv

- 有先例：Feishin（Electron 的 Navidrome / Jellyfin 客戶端）在主程序裡起 mpv、走 IPC 控制；Supersonic（Subsonic / Jellyfin 桌面客戶端）用 libmpv；Jellyfin Media Player 內嵌 mpv。拿 mpv 當桌面音樂後端是走過的路。
- 獨佔輸出是現成的：WASAPI 獨佔、Core Audio 獨佔（hog 模式）只是 `audio-device` 和 `audio-exclusive` 兩個屬性，ALSA hw: 直連只是選一個 hw: 裝置。不設 `--audio-samplerate` / `--audio-format`，mpv 就按源的格式開輸出。
- 格式它自己解：FLAC、ALAC、DSD（DSF / DFF）等都由 mpv 解碼，HiFi 路線不去找瀏覽器能放的副本。
- 鏈路看得見：`audio-params`（解碼出的格式）、`audio-out-params`（送進裝置的格式）、`current-ao`（實際用的輸出驅動）、`audio-device-list`（裝置）、`track-list`（編碼名和 demux 取樣率，用來認 DSD）這五個屬性夠判斷每一級，`signalPath.ts` 拿它們和源格式逐級比，不靠猜。`request_log_messages warn` 收到的日誌行再把失敗歸到錯誤碼（`hifiErrors.cjs`：`AUDCLNT_E_DEVICE_IN_USE`、ALSA 的 busy、hog mode → `DEVICE_BUSY`；PipeWire / PulseAudio 輸出斷流的「no target node available」「Stream in error state」也算，否則 mpv 會丟幀快進、假裝放完）。
- 子程序 + JSON IPC：不用給 Electron 編原生模組；mpv 崩了不帶走應用。Unix 上 IPC 是 fd 3 上的 socketpair（`--input-ipc-client=fd://3`），連線一斷 mpv 就退出，不留孤兒程序；Windows 用隨機名字的命名管道 `\\.\pipe\folia-hifi-<hex>`。

啟動引數（`mpvArgs.cjs`）先關掉一切會碰聲音和介面的東西：`--no-config`（不讀使用者的 mpv.conf）、`--af=`、`--replaygain=no`、`--audio-pitch-correction=no`、`--audio-normalize-downmix=no`、`--volume=100 --volume-max=100`。`--audio-fallback-to-null=no`：裝置開不了就報錯，不悄悄放進空輸出。`--gapless-audio=weak`：下一首格式變了就按新格式重開輸出；`yes` 會把後面的歌都重取樣成第一首的格式。源從不上命令列，只經 IPC 的 `loadfile` 下發。

## 為什麼要來源橋（127.0.0.1）

- 本地曲庫經 File System Access 讀（`src/services/localMusicService.ts` 的 `showDirectoryPicker`、`getFile()`），拿到的 `File` 在渲染端沒有磁碟路徑：`window.electron.webUtils.getPathForFile(file)` 對它返回 `''`，OPFS 裡的檔案本來就沒有路徑。mpv 也讀不了 `blob:` 地址。
- 所以本地檔案按塊走：mpv 請求 `http://127.0.0.1:<port>/<token>/<文件名>` → `sourceBridge.cjs` 發 `hifi:read` 給持有這個 File 的渲染程序 → `hifiSourceResponder.ts` 用 `file.slice()` 讀出那一段回送（每塊最多 1 MiB，按背壓寫）。不往磁碟寫臨時副本。
- Navidrome 的 stream 地址（`format=raw`，原檔案不轉碼）查詢串裡帶著 `u` / `t` / `s`（或 `p` / `apiKey`）。主程序用 `net.fetch` 取它再轉給 mpv：mpv 的引數、`loadfile` 和日志里只有 127.0.0.1 的令牌地址；橋的日誌只寫伺服器的 host，報錯先去掉憑據。伺服器回 JSON / XML / HTML（Subsonic 的錯誤體、登入頁）時報 `SOURCE_REJECTED`，不讓 mpv 當音訊去解。
- 只聽 127.0.0.1、隨機埠；每個源一個 128 位隨機令牌，換下的曲目撤掉令牌；只認 GET / HEAD 和單段 Range。URL 裡的檔名只幫 mpv 認格式，路由只看令牌。
- 視窗重建時新頁面還沒把 File 登記回來：橋收到 `unknown-source` 每 250 ms 再問一次，最多 8 秒。

## 哪些歌走 HiFi

`hifiEligibility.ts` 的 `resolvePlaybackRoute`，起播時（讀檔案之前）判一次：

1. 下面任一條不滿足就走 Web：桌面版有 `window.electron.hifi`；設定裡開了 HiFi；找到了可用的 mpv；本次會話沒有熔斷；這首歌本次會話沒回落過。
2. 本地曲庫的歌走 HiFi。
3. Navidrome 的歌在「Navidrome 歌曲」開著時走 HiFi（預設開）。
4. 線上歌曲和 Stage 推來的歌一律走 Web。

- **按歌回落**：載入失敗或放到一半報致命錯誤時，提示 `hifi.errors.<code>`，`markSongForcedWeb` 記下這首本次會話走 Web，再讓它在 Web 引擎上從原來的位置、按原來的播停接著放。只記在渲染端的記憶體裡，重啟應用、視窗重建後就清掉。被更新的載入頂替、被 stop 取消的載入（`superseded`、`stopped`）不算失敗。剛從有源的 Web 路線換過來的 6 秒內報 `DEVICE_BUSY`（AudioContext 掛起後系統要過一會兒才關掉那條流），先隔 1.5 秒重試，最多三次。
- **裝置被別的程式獨佔時停住等重試**（Windows、macOS）：重試完仍是 `DEVICE_BUSY` 時不回落：這首留在 HiFi 路線上停著，提示 `hifi.notice.deviceBusyHeld`，不記 forcedWeb。之后按播放（`resumeHifiPlayback` → `retryBusyHifiTrack`）從時鐘的位置再載一次，等著時的跳轉只挪時鐘；還忙就再停住、再提示。原因是 #353 的 Windows 實測：別的程式獨佔著 DAC 時回落到 Web，Chromium 要麼改從系統預設裝置出聲，要麼卡在 0:00，裝置放開後也不會自己恢復。Linux 上忙多半是 PipeWire 佔著音效卡的 hw: 裝置，Web 引擎經 PipeWire 照樣出聲，照舊回落。
- **線上歌曲提示一次**：開著 HiFi、mpv 可用時，本次會話第一首開始放的線上歌曲提示它不經過 HiFi、從播放設定裡的裝置出聲（`useHifiWebRouteNotice.ts`），開著獨佔（非 Linux）時說明獨佔只管本地曲庫和 Navidrome。
- **會話熔斷**：60 秒內 mpv 出事三次（程序退出、IPC 斷開、命令超時、拉不起來）時主程序開啟熔斷，這次會話剩下的時間裡載入都回 `CIRCUIT_OPEN`，只提示一次，所有歌走 Web。重啟應用才恢復。
- `MPV_NOT_FOUND`、`MPV_SPAWN_FAILED`、`MPV_TOO_OLD` 會順帶重新整理執行時狀態，之後的歌直接判 Web。
- **進出路線**：切到 HiFi 時 `useWebEngineYield` 讓 Web 引擎讓位（Windows 上 Chromium 在同一裝置上的共享流會擋住 WASAPI 獨佔）。離開只經 `hifiRouteGuard.ts`：Web 引擎拿到源、Stage 接管、或別處把路線改回 web 時，在 zustand 的 setState 里同步停掉 mpv，早于 React 渲染和 `<audio>` 換源，獨佔的裝置先放開。放著時關掉 HiFi（或放着 Navidrome 歌時關掉「Navidrome 歌曲」），這首當場挪去 Web 引擎接著放，不算回落，再開啟時照樣走 mpv。
- 隊尾放完時 `hifiEngine.stop()`，裝置當場放開；mpv 程序空閒 5 分鐘後自己退出。

## 恢復和視窗重建

- mpv 住在主程序那邊，視窗重建（例如開關「播放頁透明背景」）時接著放。新頁面恢復時 `beginHifiTrack({ adoptRunning: true })` 先問 `getSnapshot()`：同一首（songKey 相同、mpv 在放或暫停著它）就接管：File 登記回原來的 `localSourceKey`，時鐘按快照擺好，不重新載入。恢復落空時 `releaseUnclaimedHifiTrack` 停掉上一個視窗留下的那一首。
- 主頁面一去不回（視窗關了、渲染程序沒了又不過載）時主程序停掉 mpv，和 Web 引擎隨頁面停下一樣。
- 冷啟動恢復出來的暫停曲目先不載入（`loadState: 'deferred'`），按下播放才交給 mpv，啟動時不佔裝置。

## HiFi 繞過了什麼

| 功能 | 為什麼 | 界面上 |
| --- | --- | --- |
| 智慧過渡（automix / 交叉淡入淡出） | 要兩個 `<audio>` deck 同時出聲，mpv 不在這兩個 deck 里 | 當前或下一首走 HiFi 時關掉（`useHifiAutomixGate.ts`） |
| 均衡器、音效、ReplayGain、淡入淡出 | 都是 deck 上的 Web Audio 節點；mpv 用 `--af=`、`--replaygain=no`，樣本不經任何處理 | 設定保留給 Web 引擎；效果器視窗顯示繞過說明，ReplayGain 顯示“HiFi 下已繞過” |
| 頻譜 | mpv 的輸出上沒有分析器 | 頻譜停在待機動畫 |
| 歌詞影片匯出 | 錄製從 deck 的 `captureStream()` 取聲音 | HiFi 路線上拒絕匯出（`hifi.videoExportUnavailable`） |
| 應用音量 | mpv 固定 100%，響度由 DAC / 功放調 | 第一次開 HiFi 時確認；音量行停用。開「軟體音量」後 mpv 跟隨應用音量（下發立方根 × 100，和 mpv 的三次方曲線抵消），這一路不再原生直通。靜音總是下發給 mpv 的 `mute`，不靜音時不碰樣本 |

## 各平臺的原生直通條件

`signalPath.ts` 的判定：原生直通（bit-perfect）、經 DoP 原生輸出 DSD（dop）、取樣率直通（經 PipeWire）（rate-passthrough，只在 Linux 有 PipeWire 探測時，見下一節）、途中經過轉換（converted）、經過系統混音器（shared-mixer）、尚未確認（unknown，mpv 還沒報 `audio-out-params`）。

| 系統 | 原生直通要的輸出 | 經過系統混音器的情況 |
| --- | --- | --- |
| Windows | WASAPI 獨佔：「獨佔模式」開著 | 獨佔關著（WASAPI 共享模式） |
| macOS | Core Audio 獨佔（hog 模式）：「獨佔模式」開著，mpv 改用 `coreaudio_exclusive`，按源格式切換裝置的取樣率 | 獨佔關著 |
| Linux | 只有 ALSA 的 hw: 直連裝置（設定裡標「直連」） | PipeWire、PulseAudio、JACK 一律混音（PipeWire 報告裝置取樣率和 mpv 的一致時判取樣率直通，仍不算原生直通）；mpv 在 Linux 上固定 `--audio-exclusive=no`（PipeWire 下獨佔會讓 mpv 的流連不上別的流在用的輸出，丟幀快進），設定裡不畫獨佔開關；`plughw` 會在 mpv 背後轉格式，不算直連 |

除此之外每一級都要原樣：

- 解碼出的取樣率、聲道數和送進裝置的一樣；不一樣就是重取樣或聲道轉換（裝置收不下源的格式時 mpv 會換成它收得下的）。
- 取樣格式一樣，或者只是整數低位補零（s16 → s24 / s32、s24 → s32）。mpv 把 24 位 FLAC 解成 s32，仍算直通。
  32 位浮點（含 mp3、AAC 這類解成 floatp 的）送成 s32 單獨記一項 `float-to-int`：±1.0 以內每個取樣的數值不變，只有超過 0 dBFS 的被截頂。很多 USB DAC 獨佔時只收整數 PCM，mpv 只能這樣轉。轉成浮點而數值不變的記 `to-float`：有效位數不超過尾數的整數轉浮點（16 / 24 bit 轉 float，32 bit 轉 double）、float 轉 double。這兩種送到 DAC 的資料格式都和檔案不同，判定仍是“途中經過轉換”，不算原生直通；但途中只有這兩種改動、PipeWire 那一級（有的話）也沒改動時（`isValuePreservingPath`），進度條旁的徽標和麵板頂上用提示圖示 `BadgeInfo` 和強調色，不用警告的 `TriangleAlert`，PipeWire 那一級有一項檢查沒過時徽標改用次要色（和取樣率直通一樣）。float 轉 s24 / s16、double 轉 float 或整數、32 bit 整數轉 float 會丟精度，仍記 `format`，照舊警告。
- 軟體音量關著。

Linux 的 hw: 裝置 mpv 的 `audio-device-list` 裡沒有（它都濾掉了），`mpvSession.cjs` 從 `/proc/asound/cards` 和 `/proc/asound/pcm` 補上；mpv 一個 `alsa/` 裝置都沒列（沒編 ALSA 輸出）時不補。用 hw: 直連時別的程式用不了這塊音效卡；PipeWire 正在這塊音效卡上放音時它是被佔的（`DEVICE_BUSY`），要選 PipeWire 沒在用的音效卡，或把它的配置檔案設為關。

DSD：預設轉 PCM，mpv 把 DSD 解成 PCM（DSD64 → 352.8 kHz 浮點），判“途中經過轉換”。DoP（`--audio-spdif=dsd`）只在 Windows 的 WASAPI 獨佔下有，而且要比 0.41.0 新的 mpv（`mpvRuntime.cjs` 的 `isDopCapable`）。應用下載的官方 0.42.0 建置在 Windows 上能做 DoP（0.42.0 的 WASAPI 加了 DoP 輸出）；舊的官方 0.41.0 建置報的是 `0.41.0-dev-g…`，按 0.41.0 算，不能做 DoP。DoP 幀的取樣率是 DSD 位速率的 1/16（DSD64 → 176.4 kHz，DSD128 → 352.8 kHz），整數 24 / 32 位。不支持 DoP 的 DAC 收到 DoP 放出的是沙沙的噪聲。

沒有 ASIO：mpv 沒有 ASIO 輸出。Windows 上 WASAPI 獨佔能做到同樣的原生直通。

## Linux：PipeWire 報的取樣率

> **這一節的功能成不成立，只能在實機上由人確認：看 DAC 自己的取樣率指示（或聽），不能用單元測試、smoke、AI 驅動的自動化測試代替。** 下面的單元測試只證明“拿到這樣的 pw-dump 資料會怎麼判、怎麼寫”，證明不了 DAC 真的收到了這個取樣率。沒有人在實機上過完“手動測試矩陣”裡標著這句話的幾行之前，不能說這個功能做成了。

Linux 上預設輸出（`pipewire`，或經 pipewire-pulse 的 `pulse`）時，mpv 只知道它交給 PipeWire 的格式。PipeWire 按圖的時鐘取樣率（`default.clock.rate`，通常 48000）驅動裝置，流的取樣率不一樣就重取樣；只有 `default.clock.allowed-rates` 裡列著這首的取樣率、而且裝置空閒時，PipeWire 才把裝置切到這首的取樣率（issue #835）。所以以前 Linux 上的鏈路一律寫“經過系統混音器”。

現在渲染端問主程序要一次 `pw-dump` 的結果（`pipewireProbe.cjs` → `HifiOutputProbe`），照 PipeWire 報的原樣列出來：

- **什麼時候探**（`useHifiOutputProbe.ts`，挂在 `HifiSignalPathPanel` 裡，面板關著也在跑，徽標的結論要用它）：只在 `window.electron.platform === 'linux'`、HiFi 路線、`currentAo` 為 `pipewire` 或 `pulse`、引擎放的正是當前這首（`status === 'playing'`）時。開始放約 1.5 秒后一次（PipeWire 要先把流接上裝置、決定取樣率）；`audio-out-params` 或 trackKey 變了（換格式、無縫換曲）再等 1.5 秒探一次；暫停後再放也重探；訊號鏈路面板開著時開啟那一下探一次，之後每 2 秒一次。只訂閱幾個離散的值，不逐幀。
- **只收當前這首的**：`hifiEngine.probeOutput(trackKey)` 回來時 mpv 已經不在放這個 trackKey、或者更晚發出的一次已經先回來，就丟掉；`useHifiSignalPath` 讀的時候再核對一次 trackKey。除了讀取時刻都一樣的結果不重寫 store。呼叫失敗、主程序回的不是探測結果時記成“沒有探測”，不留舊的；連著失敗只記一行日誌。PipeWire 那邊的摘要變了才記一行 `[HiFi] PipeWire reports`。
- **怎麼認裝置**（`pipewireProbe.cjs` 的 `classifySink`）：從 mpv 的流順著連線走。帶 `device.id`，或帶 `api.*` 屬性、`factory.name` 是 `api.*`（`api.alsa.pcm.sink`）的 sink 是音效卡；帶 `node.link-group` 的 sink 是濾波鏈（均衡器、remap、loopback），跳到同組的輸出那一半接著走；別的 sink（EasyEffects 的 `easyeffects_sink` 這類 `factory.name` 為 `support.null-audio-sink` 的空 sink）是虛擬裝置：記進 `filters`，走到它為止，`device` 為 null。`node.driver` 不算音效卡的憑據，空 sink 自己也當驅動。
- **`system` 一級**（`signalPathSystem.ts`，在 `output` 之後；結論在 `signalPath.ts`）：格式是裝置的取樣率、格式、聲道，說明是裝置名。逐項檢查（`HifiSystemReport.checks`）：
  - `rate`：裝置取樣率等於 mpv 的 `audio-out-params` 取樣率；不等時 `96000 → 48000`。裝置沒報取樣率算不等。
  - `filters`：mpv 和裝置之間沒有虛擬節點（濾波鏈、虛擬裝置）；有就列名字，這一級加一處 `filter` 改動。
  - `streamVolume`：mpv 那路流的總音量、每聲道音量、軟體音量都在 100% ± 1e-4 內，也沒靜音；不是就寫百分比，這一級加一處 `volume` 改動。流沒報音量時不出這一項。
  - `deviceVolume`：裝置的軟體音量（`softVolumes`，硬體音量調不到的部分由 PipeWire 在軟體里乘上去）≈ 100%、沒有 `softMute`；不是就寫百分比，這一級加一處 `volume` 改動。硬體音量（`channelVolumes`）是音效卡自己的事，不算。沒報軟體音量時不出這一項。
  - `otherStreams`：同一裝置上沒有別的正在放的流；有就列名字，Folia 自己程序的流（Web 引擎的）標出來。
  - `channels`：裝置聲道數等於 mpv 交出的；不等時這一級加一處 `channels` 改動。
  - 面板裡這一級只列這些檢查，不再把 `resample`、`filter`、`volume` 這些改動另列一遍。
- **停在虛擬裝置上**（`device` 為 null、`filters` 不空：進了 EasyEffects 這類虛擬裝置，或濾波鏈的輸出那一半沒接上）：`system` 一級照出，沒有格式，說明是最後那個虛擬節點的名字；`rate` 一項記 `unknown`（不通過），面板寫“聲音進了虛擬裝置……PipeWire 的報告到這裡為止，不知道最後接到哪塊音效卡、以什麼取樣率執行”；`filters` 照列，流的音量照報；不出 `deviceVolume`、`otherStreams`、`channels`（看不見裝置）。結論是經過系統混音器，大字下面說聲音進了虛擬裝置或音效程式。PipeWire 沒報的不推：不給 allowed-rates、裝置被佔這幾條原因。
- **過時的探測**：探測裡 mpv 那路流的取樣率或聲道（PipeWire 報了的那項）和 mpv 現在的 `audio-out-params` 不一樣時，那是 mpv 換格式之前的探測，不用它：`system` 為 null，和沒有探測一樣，不把舊的裝置取樣率說成重取樣。
- **結論**：mpv 自己改過資料（DSD 轉 PCM、重取樣、轉格式、改聲道、軟體音量）→ 途中經過轉換，和以前一樣；否則 `rate` 通過 → **取樣率直通（經 PipeWire）**（`rate-passthrough`），別的檢查只作提醒，不改結論；`rate` 不通過 → 經過系統混音器，`system` 一級記一處 `resample`（停在虛擬裝置上時不記：不知道裝置的取樣率）。沒有探測（非 Linux、沒有 pw-dump、找不到流、流哪裡都沒連上）或探測過時，和以前完全一樣，`system` 為 null。有 `system` 一級時，輸出級不再掛“可能被系統混音器改動”，那件事由 `system` 一級照 PipeWire 報的實情寫。
- **為什麼不叫原生直通**：PipeWire 在圖裡按浮點處理取樣再轉回裝置格式，這一段是不是逐位不變，`pw-dump` 看不出來；裝置節點報的格式也只是 PipeWire 開啟 ALSA 裝置時用的，DAC 實際收到什麼它不知道。所以這個結論只說“PipeWire 沒換取樣率”，大字下面那句以“按 PipeWire 的報告”開頭。顏色和圖示：徽標上（`HifiBadge`，`signalPathTone`）取樣率直通的圖示是 `BadgeInfo`，不是原生直通的 `BadgeCheck`；PipeWire 那一級每項都過時和原生直通同為強調色（`--text-accent`），有一項沒過（濾波器、音量、別的流、聲道）就用次要色（`--text-secondary`）。面板頂上（`HifiSignalPathPanel` 的 `VERDICT_LOOK`）原生直通是綠色（`--st-ok`）的 `BadgeCheck`，取樣率直通是強調色（`--st-accent`）的 `BadgeInfo`，不隨檢查變。面板裡只要有 PipeWire 那一級，底下總有一句“以上是 PipeWire 報告的狀態。Folia 只讀得到 PipeWire 報的內容，確認不了 DAC 實際收到的取樣率：請看 DAC 的取樣率指示，或者用耳朵聽”。
- **沒切取樣率時面板給的原因**（`hifiSystemText.ts` 的 `systemRateHints`，按資料推，只給一條）：`clock.force-rate` 設成了別的取樣率（`HifiSystemReport.forceRate`）→ “clock.force-rate 把取樣率固定在……”，附可複製的取消命令 `pw-metadata -n settings 0 clock.force-rate 0`；鏈路停在虛擬裝置上時只看這一條；`clock.allowed-rates` 裡沒有 mpv 的取樣率 → “PipeWire 不允許切到這個取樣率”，附可複製的配置；允許、但裝置上還有別的流在放 → “PipeWire 只在裝置空閒時切換取樣率”，點名那些流，其中有 Folia 自己的流時說明是 Folia 的 Web 引擎還開著一路聲音；都不是 → 說它沒切，也許裝置不支援（讀不到 allowed-rates 時也附上配置）。

#835 的配置，存成 `~/.config/pipewire/pipewire.conf.d/` 裡的一個 `.conf` 檔案，再重啟 PipeWire（`systemctl --user restart pipewire`，或登出重登）：

```text
context.properties = { default.clock.allowed-rates = [ 44100 48000 88200 96000 176400 192000 ] }
```

mpv 的取樣率不在這張表裡時（DSD 轉出的 352.8 kHz 這類），面板給的那一行會把它補上。

**靜音保活和取樣率切換**：以前共享輸出時 `useHifiMediaSessionKeepAlive.ts` 在同一裝置上放一路 Chromium 的靜音流，好讓 MPRIS 一直在。#835 實測（2026-10-26，本機 PipeWire 1.6.8，放開 allowed-rates 的虛擬 sink，`paplay` 代替 Chromium 那一路）：裝置上有這樣一路流在放時，mpv 換到別的取樣率 PipeWire 不切，第二首起一直停在第一首的取樣率；第一首也要看誰先連上裝置。所以 Linux 上不再放保活，系統媒體控制改由主程序登記（見下一節）。

### Linux：主程序登記 MPRIS

HiFi 在放時（HiFi 路線、有曲目），主程序自己在會話總線上要 `org.mpris.MediaPlayer2.folia`（被另一個 Folia 占了就加 `.instance<pid>`），離開 HiFi 路線時交還，Web 路線上照舊由 Chromium 自己登記，面板裡不會同時有兩個 Folia。

- **狀態從渲染端來**：`useHifiMpris.ts` 在曲目、播放狀態、時長變了，以及 shim 的 `playing`、`pause`、`seeked` 時推一次（帶著取位置的時刻）；主程序在放時按這個時刻往後外推 `Position`。屬性變了只為變的那幾個發 `PropertiesChanged`，不為 `Position` 發；跳轉發 `Seeked`。
- **按鍵回渲染端**：Play、Pause、PlayPause、Stop（當暫停）、Next、Previous 經 `hifi:mpris-command` 交給和頁面 Media Session 一樣的處理（`mediaSessionPlayRef` 等），被禁用（Stage 接管）時不動。Raise 把主窗口拿到前面。`CanSeek` 為假，Seek、SetPosition 按規範什麼也不做：頁面的 Media Session 也沒登記跳轉。Rate、Volume 可寫但不生效，HiFi 的音量在 Folia 裡調。
- **封面**：頁面先把封面讀成位元組（`blob:` 和本地封面的自定義協議在主程序外打不開），主程序寫進 `userData/mpris-artwork/`（檔名是內容的 sha1，許可權 0600，只留當前這首，離開 HiFi 時刪掉），`mpris:artUrl` 給 `file://`。讀不到時 http(s) 的封面交原址（Navidrome 的 `getCoverArt` 帶著憑據，只進 MPRIS 屬性，不進日誌）。
- **連不上匯流排**：記一行日誌，30 秒內不再試；匯流排斷開後下一次推送重連。Chromium 自己的 MPRIS 也走同一條會話匯流排，連不上時 Web 路線一樣沒有系統媒體控制。
- **為什麼不用庫**：用得到的只有一小塊（unix 套接字、EXTERNAL 認證、幾種型別的編組），現成的 `dbus-next` 多年沒有釋出。`dbusWire.cjs` 的位元組和 GLib（`Gio.DBusMessage`）編出來的對照過，`busctl --user introspect`、`gdbus monitor` 對著真的會話匯流排驗過屬性、方法和訊號。

## mpv 從哪來

`mpvRuntime.cjs` 的 `detect` 按這個順序找，每個候選跑一次 `mpv --version`，比 0.39.0 舊的跳過（`--media-controls` 是 0.39.0 才有的；只找到舊的時報 `MPV_TOO_OLD`）：

1. **手動路徑**：只認主程序自己從系統檔案框（`hifi:pick-runtime-path`）拿到的那個，存在 `approvedMpvPath.cjs` 那份檔案裡。渲染端經 `hifi:configure` 只能用它或清掉它，不能另報一個程式給主程序執行；通用的 save-settings 寫不到它。路徑不存在、不是 mpv 或太舊時 `manualPathRejected`，接着找下面的。
2. **下載的執行時**：`mpvRuntimeInstaller.cjs` 按 `shared/mpvRuntimeManifest.json` 下載 mpv-player/mpv 官方 GitHub release 的資產（現在推薦 0.42.0，有 win32-x64、win32-arm64、darwin-arm64、darwin-x64），版本、位元組數和 sha256 都釘在清單裡，核對不上就刪掉、報 `INSTALL_CHECKSUM_MISMATCH`。下載源依次是原址和清單 `mirrors` 套出來的映象（現在只有 `https://gh-proxy.com/{url}`）：後面還有源時，響應頭 15 s 沒到、20 s 沒來資料、下了 10 s 平均不到 256 KiB/s，或者下完核對不上，都換下一個源，進度從 0 重新算；最後一個源不設這些線，一直等到使用者取消。映象是第三方的，位元組照樣按清單核對。設定頁在還沒有 mpv、正在下載或下載失敗時多給一行網盤（夸克、百度，是 mpv 自己的分享，不是安裝包那個；清單列的官方 zip 原樣放在「原生音訊元件」資料夾裡，換版本時要一起換），使用者下了自己解壓，再用「指定 mpv」選上。檢測只認清單列出的版本目錄，新的在前。macOS 的建置寫著最低系統版本（`minOsVersion`）：推薦版本裝不上時 `resolveInstallTarget` 退到清單裡裝得上的最新舊版本（macOS 14 的 Apple Silicon 退回 0.41.0；0.42.0 的 macOS 建置都要 15），一個都裝不上時不提供下載。Linux 沒有下載，報 `UNSUPPORTED_PLATFORM`，設定頁給包管理器的安裝命令；部分長期支援版的發行版儲存庫裡 mpv 比 0.39 舊。
3. **系統的 mpv**：環境變數 `FOLIA_MPV_PATH`、`PATH`，再是常見位置（Homebrew、`/Applications/mpv.app`、scoop、Chocolatey、`%ProgramFiles%\mpv`、`/usr/bin`、`/usr/local/bin`、`/snap/bin`）。

## 已知限制

- **Windows、macOS 上系统媒体控制只在共享输出时有**：mpv 发声时页面里没有在放的媒体元素，Chromium 就不登记媒体会话。`useHifiMediaSessionKeepAlive.ts` 在 HiFi 放着时循环一段音量为 0 的 6 秒静音，让 Windows 的 SMTC、macOS 的「正在播放」一直在。开着独占时不放：页面里多开一路流会和 mpv 抢设备，系统媒体控制和媒体键这时没有。Linux 上不靠保活，由主进程登记 MPRIS，任何输出设备（包括 hw: 直连）都有系统媒体控制。Windows 上打开「设置 → 桌面 → 系统媒体控制 → 由 Folia 自己登记系统媒体控制」（#1506，重启生效）后同样不靠保活：主进程用 WinRT 自己登记 SMTC（`electron/systemMediaControls/`，状态和封面校验复用 `mpris/mprisIpc.cjs`），独占输出时也有媒体键和系统浮窗，封面还能按选的挡位给大图；没打开时照旧。
- 不能导出歌词视频，没有频谱（见上表）。
- **设备被占**：别的程序占着输出设备（独占时尤其）时载入报 `DEVICE_BUSY`；Windows、macOS 上这首停着等按播放重试，Linux 上回落 Web 引擎。不会自己在设备放开时重试：Folia 看不到别的程序什么时候放开。Linux 上 PipeWire 正在用的声卡的 hw: 设备也算被占；放着放着输出断流也报 `DEVICE_BUSY`。
- **设备名只认设备表里的**：设置里的设备要在这个 mpv 列出的设备表里（Linux 再加主进程补的 hw:）才交给 mpv，不在就留在 `auto` 并记日志；之后每次载入（至少隔 5 秒）再核对一次，DAC 插上了就换过去。
- 没有 ASIO；DoP 只在 Windows，要比 0.41.0 新的 mpv。
- 格式变化处的无缝接播会有一下输出重开（`--gapless-audio=weak`）；同格式的两首才严丝合缝。
- 只有本地曲库和 Navidrome；在线歌曲不走 HiFi。
- **Linux 经 PipeWire 时只能说 PipeWire 报了什么**：采样率直通（经 PipeWire）只说 PipeWire 报的设备采样率和 mpv 的一致，不是原生直通，DAC 实际收到的要看 DAC 的指示；PipeWire 只在 `default.clock.allowed-rates` 允许、设备空闲时才切采样率（别的程序在同一设备上出声就不切）。流接到 EasyEffects 这类虚拟设备时，连声音最后到了哪块声卡都看不出。
- **恢复出来的那首的起播凭据**：会话恢复、窗口重建接过来的那首拿的是 `startRestore()` 的答案，它在任何一次点播（包括被顶替的点播撤回时那一下）之后就一直是 false。很窄的连点竞态下，这首随后会丢掉无缝跟进、失败回落和关掉 HiFi 时的换引擎；换一首歌就恢复。

## 測試

單元測試（Vitest，預設 node 環境，用到 DOM 的檔案第一行寫 `// @vitest-environment jsdom`）：

```bash
npx vitest run -c vitest.config.ts test/unit/hifi test/unit/electron/hifi test/unit/electron/ipcSecurity test/unit/settings/hifi test/unit/command-palette/hifi
```

Node 25 上前面要加 `NODE_OPTIONS=--no-experimental-webstorage`，不然 localStorage 相關的測試報錯一片。

- `test/unit/electron/hifi*.test.ts`：主程序每個模組一份，用 `createRequire` 載入、注入假的 spawn / net / fs / 定時器，不起 Electron、不要真 mpv。`hifiMainWiring.test.ts` 從 `main.cjs` 原始碼裡核對接線；`hifiMprisDbusWire.test.ts` 拿 GLib 編出的位元組對照編組，`hifiMprisDbusConnection.test.ts` 對著一個本機 unix 套接字上的假匯流排走認證和收發；`ipcSecurity.test.ts` 核對手動 mpv 路徑只能經檔案框批准。
- `test/unit/hifi/*.test.ts`：渲染端服務和 React 一側：路線判定、時鐘、shim、載入與回落、無縫接播、訊號鏈路判定和文字、徽標和麵板、保活和 MPRIS 推送（`useHifiMpris.test.ts`）、Web 引擎讓位、設定 store。PipeWire 那一級：`hifiPipewireProbe.test.ts` 讀 `fixtures/pipewireDump.json`（一臺真機的 pw-dump 刪減版），EasyEffects 那種虛擬裝置用按它常見屬性手造的物件（沒在裝著 EasyEffects 的真機上取過 pw-dump）；`signalPath.test.ts` 和 `hifiSignalText.test.ts` 用 `pipewireProbeFixture.ts` 里照那份 pw-dump（mpv 交出 96 kHz，揚聲器停在 48 kHz，途中有均衡器和 remap）手寫的 `HifiOutputProbe` 表驅動；`useHifiOutputProbe.test.ts` 管什麼時候探，`hifiEngine.test.ts` 管收哪次結果，`hifiPlayerSurfaces.test.ts` 管面板、徽標和腳註。這些測試只證明拿到這樣的資料會怎麼判、怎麼寫，**證明不了 DAC 收到了什麼取樣率：PipeWire 那一級必須在實機上由人確認（看 DAC 取樣率指示），不能用自動化測試代替**。
- 播放鏈路裡的 HiFi 分支在 `test/unit/playback/`（如 `currentSongRestoreRoutes.test.ts`、`playbackTransportController.test.ts`、`playbackInteractionHifi.test.ts`、`stageHifiSnapshot.test.ts`）；`test/unit/stores/storeContract.test.ts` 釘著 `folia_hifi_*` 鍵。

`test/manual/hifiMpvSmoke.mjs` 用真的 mpv 跑主程序那幾塊（`mpvSession.cjs`、`sourceBridge.cjs`、`mpvIpcClient.cjs`），不起 Electron：渲染端換成從磁碟讀位元組的假實現，輸出用 `--ao=null`，不出聲也不佔裝置。它走一遍載入、時鐘節流、跳轉、暫停繼續、stop、無縫換曲、預載項的撤和頂替、放到底、源讀不出、源中途斷掉和 `killSync`，每步打 PASS / FAIL，全部通過時退出碼 0。兩首取樣率不同才看得出換曲時輸出按新格式重開：

```bash
ffmpeg -f lavfi -i "sine=frequency=440:sample_rate=44100:duration=4" -ac 2 -sample_fmt s16 a44.flac
ffmpeg -f lavfi -i "sine=frequency=440:sample_rate=96000:duration=6" -ac 2 -sample_fmt s32 -bits_per_raw_sample 24 b96.flac
node test/manual/hifiMpvSmoke.mjs a44.flac b96.flac --mpv /usr/bin/mpv
```

`--mpv` 預設 `/usr/bin/mpv`，Windows、macOS 上傳實際路徑；第二首也可以是 DSD64 的 `.dsf`。

## 手動測試矩陣

單元測試和 smoke 都不碰真的輸出裝置，下面這些要在真機上過。標著“必須在實機上由人確認”的几行（Linux 的 PipeWire 取樣率）決定那個功能成不成立：要由人對著 DAC 的取樣率指示（或聽）確認，不能交給單元測試、smoke 或 AI 驅動的自動化測試，那些只能讀到 PipeWire 自己報的狀態。看結果的地方：播放膠囊上的徽標和點開的訊號鏈路面板；「設定 → 開發者」的執行日誌（主程序每次載入成功記一行 `[HiFi] loaded local <trackKey> -> <ao> <取樣率> Hz <格式> <聲道>`）；DAC 自己的取樣率顯示。除特別寫明外，軟體音量關著。

| 系統 | 場景 | 怎麼做 | 應該看到 |
| --- | --- | --- | --- |
| Windows | WASAPI 獨佔 44.1 kHz | 輸出裝置選 DAC，獨佔開，放 44.1 kHz / 16 bit FLAC | 判原生直通；日志 `-> wasapi 44100 Hz s16`；DAC 顯示 44.1 kHz；放著時別的程式出不了聲；隊尾放完後設備放開 |
| Windows | WASAPI 獨佔 96 kHz | 同上，放 96 kHz / 24 bit FLAC | 判原生直通，輸出 96000 Hz s32；DAC 切到 96 kHz |
| Windows | WASAPI 獨佔 192 kHz | 同上，放 192 kHz / 24 bit FLAC | DAC 支援時同上、切到 192 kHz；不支援時判途中經過轉換，面板寫明重取樣 |
| Windows | DoP DSD64 | 手動選一個比 0.41.0 新的 mpv（引擎組顯示能做 DoP），DSD 選 DoP，獨佔開；接支援 DoP 的 DAC，放 DSD64 `.dsf` | 判經 DoP 原生輸出 DSD；輸出 176400 Hz、24 / 32 位整數；DAC 亮 DSD 指示 |
| Windows | DoP DSD128 | 同上，放 DSD128 | 輸出 352800 Hz；DAC 顯示 DSD128 |
| Windows | 裝置被佔 | 先讓別的程式以 WASAPI 獨佔佔住這塊 DAC，再放一首本地歌；然後讓那個程式放開裝置，再按播放 | 提示裝置被別的程式獨佔（`hifi.notice.deviceBusyHeld`），這首停著，電視或系統預設裝置上**不出聲**；放開後按播放，這首從停下的位置經 mpv 獨佔播放 |
| macOS | hog 模式切取樣率 | 獨佔開，依次放 44.1 kHz 和 96 kHz 的歌 | 日誌裡的輸出驅動是 `coreaudio_exclusive`，判原生直通；「音訊 MIDI 設定」裡裝置格式跟著切到 44.1 / 96 kHz；放著時別的程式沒有聲音 |
| Linux | hw: 直連 | 輸出裝置選標「直連」的 hw: 裝置（PipeWire 沒在用的音效卡，如配置檔案設為關的 USB DAC），放 96 kHz / 24 bit | 日志 `-> alsa 96000 Hz`，判原生直通；`/proc/asound/card<N>/pcm<D>p/sub0/hw_params` 顯示 `rate: 96000` |
| Linux | PipeWire 佔著音效卡 | 選 PipeWire 正在放音的那塊音效卡的 hw: 裝置 | 提示裝置被佔，這首回落 Web 引擎；換回預設裝置（pipewire）判經過系統混音器 |
| Linux | PipeWire 沒配 allowed-rates | 預設裝置（pipewire），PipeWire 用預設配置（`pw-metadata -n settings` 里 `clock.allowed-rates` 只有 48000），放 96 kHz / 24 bit，開啟訊號鏈路面板 | 判經過系統混音器；輸出之後多一級 PipeWire，取樣率一項寫 96 kHz → 48 kHz，下面提示 PipeWire 不允許切到 96 kHz，附 #835 的配置行（可複製）；底下有“以上是 PipeWire 報告的狀態…”那句；DAC 顯示 48 kHz。**必須在實機上由人確認（看 DAC 取樣率指示），不能用自動化測試代替** |
| Linux | PipeWire 跟著歌切取樣率 | 按 #835 把配置存進 `~/.config/pipewire/pipewire.conf.d/`，重啟 PipeWire；別的程式都不出聲；依次放 44.1 kHz、96 kHz、192 kHz 的歌 | 每首開始放約 1.5 秒後徽標換成「取樣率直通」（圖示和原生直通不同），面板裡裝置取樣率跟著變；**DAC 的取樣率指示依次顯示 44.1 / 96 / 192 kHz，這一條才說明功能成立**。**必須在實機上由人確認（看 DAC 取樣率指示），不能用自動化測試代替** |
| Linux | 系統媒體控制不擋切換 | 同上配好 allowed-rates，HiFi 走預設裝置；先放 48 kHz 的歌，再換 96 kHz 的歌（點播一次、無縫換曲一次）；再停掉、直接從 96 kHz 的歌起播 | 每種情況下 DAC 都跟着切；面板的“同裝置上別的流”裡沒有 Folia 自己的流。同時看系統媒體面板（GNOME / KDE 的媒體控制元件，或 `playerctl -p folia metadata`）：曲名、歌手、封面對，播放 / 暫停、上一首、下一首能用，離開 HiFi（放一首線上歌）後 `org.mpris.MediaPlayer2.folia` 消失、換成 Chromium 的。**必須在實機上由人確認（看 DAC 取樣率指示），不能用自動化測試代替** |
| Linux | 別的程式佔著裝置 | 配好 allowed-rates，瀏覽器裡放著聲音，再在 Folia 里放 96 kHz 的歌 | 判經過系統混音器；原因寫 PipeWire 只在裝置空閒時切換，點名瀏覽器的流；DAC 停在原來的取樣率；關掉瀏覽器的聲音、換一首歌后再看 DAC。**必須在實機上由人確認（看 DAC 取樣率指示），不能用自動化測試代替** |
| Linux | 途中有 filter-chain 均衡器 | PipeWire 的 filter-chain 均衡器（帶 `node.link-group` 的虛擬 sink）設為預設輸出，取樣率對得上（48 kHz 的歌，或配好 allowed-rates） | 面板 PipeWire 那一級照裝置報的寫取樣率，濾波器一項列出濾波節點名（如 Equalizer Sink）、說它改了聲音，結論仍是取樣率直通；徽標圖示是 `BadgeInfo`、顏色是次要色（不是強調色）；裝置軟體音量不到 100% 時也有一條提醒。DAC 顯示的取樣率要和麵板一致。**必須在實機上由人確認（看 DAC 取樣率指示），不能用自動化測試代替** |
| Linux | 開著 EasyEffects | EasyEffects 在跑，Folia 的流接到 `easyeffects_sink`（EasyEffects 的預設做法） | 面板 PipeWire 那一級不寫裝置的格式，取樣率一項說聲音進了虛擬裝置 Easy Effects Sink、不知道最後接到哪塊音效卡和取樣率，濾波器一項列出它；結論是經過系統混音器，大字下面說聲音進了虛擬裝置或音效程式；徽標是次要色；不給 allowed-rates、裝置被佔那幾條原因。面板說不出 DAC 實際的取樣率，只能看 DAC 自己的指示；面板寫的和上面不一樣（比如列出了一塊音效卡），回報那份 `pw-dump`。**必須在實機上由人確認（看 DAC 取樣率指示），不能用自動化測試代替** |
| 任意 | 窗口重建接管 | HiFi 放著時開關「播放頁透明背景」 | mpv 程序號不變，主程序日誌沒有新的 `loaded` 行；渲染端日志 `[HiFi] adopted the track mpv is still playing`；位置、歌詞接著走，和 mpv 對得上 |
| 任意 | 無縫 44.1 → 96 | 佇列裡連著兩首本地歌（44.1 kHz / 16 bit，然后 96 kHz / 24 bit），第一首放滿 2 秒後拖到快結尾 | 渲染端 `[HiFi] queued the next song for a gapless switch`、主程序 `[HiFi] gapless switch to …`；兩首之間沒有一次 ended；輸出按 96 kHz 重開（weak 無縫在這裡有一下重開），徽標換成 96 kHz |
