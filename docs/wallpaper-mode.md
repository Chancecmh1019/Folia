# Folia 桌布模式

Folia 渲染為桌面歌詞桌布，視窗常駐桌面最底層。三平臺各成一條互不干擾的實現路徑：Windows 經 Rust helper 把窗口 `SetParent` 挂入 WorkerW 層；Linux 經 `windowtolayer` 放進 `wlr-layer-shell` bottom 層或用 X11 桌面窗口；macOS 無邊框視窗原地沉到 Finder 圖示層之下、系統桌布之上。

平臺共享桌布模式的設定鍵、渲染端門控與互動邊界；視窗建立、尺寸處理與互動限制各自適配本平臺視窗系統。程式碼位於 `electron/`（主程序接線）、`packaging/`（helper 建置）與渲染端設定卡。

## 一、三平臺對照與共享約定

### 1. 機制對照

| 平台 | 承接方式 | 切換/啟動方式 | 附加程序/二進位制 |
| --- | --- | --- | --- |
| Windows | `SetParent` 掛入圖示層之下的 WorkerW 層 | **不重啟程序**，開關模式時重建視窗 | `folia-wallpaper-helper.exe`（Rust 常駐） |
| Linux | Wayland：`windowtolayer` → `wlr-layer-shell` bottom；X11：`_NET_WM_WINDOW_TYPE_DESKTOP` | **relaunch**：跳板程序經 `windowtolayer` 包裝後重啟 Folia | `windowtolayer`（隨 Linux 包分發） |
| macOS | 無邊框視窗原地沉到 `kCGDesktopIconWindowLevelKey - 1` | **原地切換**：不 relaunch、無 helper；通常不重建視窗，僅當視窗曾被 Electron `setAlwaysOnTop` 碰過時進入前重建一次 | 無（koffi FFI） |

### 2. 共享設定鍵與入口

store 中平臺共享的持久化鍵：

| 鍵 | 預設 | 說明 |
| --- | --- | --- |
| `wallpaper_mode` | — | 桌布模式開關；renderer 據此隱藏自繪標題欄等 |
| `wallpaper_entry_confirmed` | 關 | 第一次進入前確認是否已確認過。首次進入或托盤直進的首次記錄後不再提示；renderer 與主程序各存一份，主程序據它決定托盤是否還要請求渲染端彈窗 |
| `wallpaper_forward_mouse` | 開 | 是否轉發桌面滑鼠輸入（無 UI，變更即時生效） |
| `wallpaper_display` | `null` | 桌布用哪一塊顯示器：`null`（或沒有這個鍵）是自動，否則是 `{ id, bounds: { x, y, width, height }, label }`。Wayland 不讀它 |

平臺專屬鍵見各自章節。啟動開關入口三平臺一致：托盤「Wallpaper Mode」、設定裡「桌面」頁的那一行（`src/components/modal/settings/pages/DesktopPage.tsx`）與命令面板 `settings-wallpaper-mode` / `desktop-toggle-wallpaper-mode`，統一由 `isWallpaperModeSupportedPlatform()` 門控（darwin / win32 / linux）。

**進入前確認（僅首次）**：使用者第一次進入桌布模式時（設定卡片、命令面板、托盤）先彈一次確認（`useDesktopSettingsStore.handleToggleWallpaperMode` → `wallpaperEntryConfirmOpen` → `AppDialogs` 里的 `ConfirmDialog`），文案寫明進入後的限制與托盤退出方式。確認進入（或托盤在渲染端不可用時直接進入）會寫下 `wallpaper_entry_confirmed`，之後的進入直接生效、不再彈窗；托盤在主程序裡讀同一個鍵，已確認後不再經 `wallpaper-entry-requested`（`electron/wallpaper/wallpaperEntryRequest.cjs`）請求渲染端，也不為一次不會出現的對話方塊把視窗提到前面。取消不進入、不記已確認，下次仍會提示。退出不確認。啟動恢復、當機過載、降級等程式性路徑不經過確認（渲染端走 `setDesktopPreferenceSnapshot`，主程序直接讀 `wallpaper_mode`）。

**選顯示器**（Windows、macOS、Linux X11；規則在 `electron/wallpaper/wallpaperDisplay.cjs`，純函式，不引 Electron）：

- 存的是 `wallpaper_display`。找這塊屏：先按 Electron 的 display id，id 找不到（或 id 不可用）再按 bounds 完全相同；找不到就當沒選，各平臺回到沒有這個設定時的規則（「自動」）：Windows 跟主視窗所在的屏（見 Windows 節），macOS 和 X11 用主屏。
- 設定裡「桌面」頁桌布模式開關下面那一行（`src/components/modal/settings/pages/desktop/`）：接了不止一塊屏、且不是 Wayland 時才畫。畫的是各塊屏的實際排布（編號按從左到右、從上到下，不是系統設定裡的編號），外加「自動」。桌布模式關著時也能選，下次進入時用。
- 頁面和主程序之間三樣（`preload.cjs` 里是 `getWallpaperDisplays` / `setWallpaperDisplay` / `onWallpaperDisplaysChanged`）：
  - `wallpaper-displays-get`（invoke）→ `{ displays: [{ id, label, bounds, scaleFactor, primary }], choice, chosenId, activeId }`。`chosenId` 是選中的那塊在已接顯示器裡的 id（沒選或沒接著是 `null`），`activeId` 是桌布現在在的那塊、或者現在進入會去的那塊。
  - `wallpaper-display-set`（invoke，引數是一個 display id 或 `null`）：主程序只認 id，bounds 和 label 取自己手裡那塊已接的屏；id 不在已接的屏裡就什麼都不改。存好之後立刻應用，返回同上的狀態。
  - `wallpaper-displays-changed`（主程序 → 頁面，內容同上）：顯示器接上、拔掉、改了解析度或排布，或者選的那一塊變了。
- 桌布模式開著時什麼時候搬屏（`applyWallpaperDisplayChoice`）：
  - 設定裡換了選擇：按「現在進入桌布模式會去哪塊屏」算，和桌布現在所在的屏不同就搬。選了一塊屏就去那塊；選「自動」：macOS 和 X11 回到主屏；Windows 的自動規則是跟主視窗，桌布開著時沒有主視窗可跟，桌布留在原地，下次進入時再按主視窗所在的屏定。
  - 顯示器接上、拔掉、改了：只有選了屏、而且選的那塊被拔掉（桌布正在它上面）或者接回來時才搬（`shouldMoveWallpaper`）。沒有選屏時顯示器變化不搬視窗，各平臺和原來一樣。
  - 怎麼搬：Windows 走重建視窗那條路（`recreateMainWindowWithTransparencyMode`，新視窗先建在目標屏上，helper attach 時鋪滿視窗所在的屏；helper 沒有改）；X11 走已有的 relaunch；macOS 重跑鋪滿那一步（`applyMacWallpaperFrame`）。
- Windows 和 X11 上搬一次屏，頁面會過載一次（播放經 `requestWindowPlaybackHandoff` 交接），和開關桌布模式一樣。所以選的那塊屏每斷開一次、每接回一次，頁面各過載一次。

### 3. 渲染端與命令門控

- 桌布模式下自繪標題欄整體停用：`usesCustomWindowChrome = isElectronWindow && !wallpaperMode`，視窗控制按鈕、拖拽區、穿透開關都不渲染。
- 命令面板隱藏 `browser-fullscreen` 與 `desktop-toggle-main-window-always-on-top`（navigation 上下文 `isWallpaperMode` 門控）；主程序對應 IPC（minimize/maximize/fullscreen/close/always-on-top/overlay 預設）一律拒絕；桌布視窗建立時帶 `movable:false`。
- 三語文案（zh-TW / en / in）與本地儲存契約快照（`storeContract.test.ts.snap`）隨新鍵同步。
- Windows classic 桌面下透明背景視窗被拒絕並 toast（見 Windows 節）。

### 4. 互動邊界

- **鍵盤/IME 不可達**：桌布模式下鍵盤一律不轉發，退出或控制走托盤等入口。
- **滑鼠轉發統一經主程序 `webContents.sendInputEvent` 注入**：主程序把系統事件換算成視窗相對座標後注入渲染端。直接給 Chromium 視窗投遞視窗訊息（如 PostMessage）會讓 TrackMouseEvent 因真實游標位於桌面圖示層而立刻回發 WM_MOUSELEAVE，hover 在每兩條 move 之間被清空。
- **桌面點過濾**：只轉發落在「裸桌面」上的事件；點在應用自己的視窗、Dock/工作列或其他浮層上時不轉發。

### 5. 會話恢復與退出清理

- **渲染當機原地 reload**：視窗幾何與在 WorkerW/桌面層中的位置隨 BrowserWindow 存活，controller/helper/tap 不重啟。
- **主動退出走優雅清理**：`before-quit` 同步還原系統狀態（macOS 停 tap 並 `restoreDockSync()`；Windows 對 helper 走 `detach()` 而非 kill，避免桌面上殘留最後一幀）。
- **連續失敗自動降級**：啟動/掛載失敗達閾值後清除 `wallpaper_mode` 並還原為普通視窗，打斷反覆當機的迴圈；普通啟動或穩定執行一段時間後清除失敗計數。
- **區分主動退出與外部銷燬**：`isAppQuitting` 區分關閉應用與被系統連帶銷燬，避免把外部銷燬誤判成關機直接退出整個應用。

## 二、Windows 桌布模式

### 1. 架構

```
Electron 主程序 (main.cjs)，下面三個檔案在 electron/wallpaper/
  ├─ windowsWallpaperTarget.cjs          目標顯示器判定（設定裡選的屏，沒選就是主視窗所在屏）
  ├─ windowsWallpaperMouse.cjs           helper 物理座標 → Chromium DIP → sendInputEvent
  └─ windowsWallpaperController.cjs      spawn/心跳看門狗/重掛排程/crash-loop breaker
       └─ folia-wallpaper-helper.exe     Rust 常駐程序（packaging/windows/wallpaper-helper/）
            ├─ attach.rs        WorkerW 雙探測（classic + 24H2 raised）→ SetParent + 目標屏幾何
            ├─ mouse_forward.rs Raw Input → JSONL 滑鼠/滾輪事件（物理畫素、前臺過濾）
            └─ monitor.rs       WinEvent + TaskbarCreated → 自動重掛 / z 序守衛 / 心跳
```

不重啟程序。開關模式時視窗被重建（程序不變），以套用桌布模式專用視窗選項（`thickFrame:false` 等）；重建期間播放狀態經 `requestWindowPlaybackHandoff` 交接。

### 2. helper 協議（`packaging/windows/wallpaper-helper/`）

- CLI：`attach --hwnd <n> [--forward-mouse] [--zguard]`（常駐）、`move --hwnd <n>`、`detach --hwnd <n>`、`refresh`（一次性，重應用當前桌布）。stdin 收到 `detach`（或 EOF，防孤兒桌布）先還原視窗再退出。未知選項直接報錯退出，避免主程序拼錯引數被靜默忽略。
- stdout JSONL 事件（主程序 `parseHelperEventLine` 解析）：`attached{mode:"classic"|"raised"}` / `heartbeat`(5s) / `workerw-destroyed` / `explorer-restarted` / `reasserted` / `moved` / `detached` / `error{message, kind?}`。`kind:"window-destroyed"` 是結構化契約（Folia 視窗隨 WorkerW 一併銷燬、主程序必須重建），`message` 只給人讀、主程序不得解析其文本。滑鼠事件座標為**物理屏幕像素**（helper 程序級 per-monitor DPI 感知，無座標虛擬化）：`mousemove{x,y}`（WM_INPUT 直髮，兩條至少隔 4ms，被間隔或前臺過濾壓下的末位置由 16ms 定時器補發；Win11 上后台 RIDEV_INPUTSINK 收到的 Raw Input 實測被限在 125Hz，這就是桌布模式 move 的上限）/ `mousedown` / `mouseup` / `mousewheel{x,y,deltaX,deltaY}`。
- 實現約束（來自上游踩坑）：
  - **`EnumWindows` 的 windows-rs `Result` 語義是反的**——回撥返回 0 提前停止列舉會讓 raw API 返回 FALSE、對映為 `Err`；探測結果必須以回撥寫入的指標為準，不得用 `is_ok()` 判定成敗。Win10 classic 路徑曾因此永遠探測失敗，且每次失敗多發一次 0x052C，在桌面上堆積廢棄 WorkerW。
  - **0x052C 只在 WorkerW 缺失時傳送**——對已存在的 raised WorkerW 重發會讓 Explorer 重建整個層級並連帶銷燬已掛入視窗（Seelen UI 陷阱修復）。classic 重探帶 10×100ms 重試：WorkerW 建立在 Explorer 側是非同步的，單次立即重探在全新桌面上會競態失敗。
  - **滑鼠註入必須走主程序 `sendInputEvent`**（見「互動邊界」）；前臺過濾（Lively `IsDesktop()`）：僅當 `GetForegroundWindow()` 是 Progman、持有 `SHELLDLL_DefView` 的圖示層 WorkerW（classic 桌面點選落點）或桌布 WorkerW 才上報；mousedown 與滾輪另要求游標下的頂層視窗是桌面（`WindowFromPoint` → `GA_ROOT`）——Raw Input 先於點選啟用到達，從桌面點進別的視窗時前臺仍是桌面，只看前臺會把這次點選漏給桌布。mousedown 只看游標下、不看前臺：同樣因為 Raw Input 先於啟用，從別的視窗點到桌面那一下前臺還不是桌面，加上前臺條件會吞掉這一下，前臺被常駐窗口占著時會吞掉每一下（#1042）。move 一律受前臺過濾（別的窗口裡拖拽不再平移桌布）；只有補發的 mouseup 豁免，避免渲染端卡在按下狀態。
  - **`SetParent` 不改變子視窗的父客戶區座標**——重掛後窗口的螢幕位置會平移到宿主 WorkerW 的原點，所以「視窗現在在哪塊屏」在重掛後失去意義。目標屏必須在 `SetParent` 之前取，宿主也按該屏挑選（見主程序接入節）；這是多屏下桌布只鋪一塊屏的根因。
  - **explorer 重啟** = `TaskbarCreated` 广播 + `Shell_TrayWnd` PID 變化（DPI 變化也廣播該訊息，只有 PID 變化才算重啟）。
  - **z 序守衛**：WinEvent `EVENT_OBJECT_REORDER` + 10s 低頻重申，可關。
  - **滾輪轉發為 Folia 自研**——上游三家均未實現（Lively 該路徑被註釋、electron-as-wallpaper 吞掉 HWHEEL）。delta ±120/notch，垂直軸直傳。
- 許可：AGPL-3.0（Seelen UI 部分）、GPL-3.0（Lively 譯碼部分）、MIT（electron-as-wallpaper 骨架）；模組級歸屬見各檔案頭與 helper README。

### 3. 主程序接入（`electron/main.cjs` + `electron/wallpaper/windowsWallpaperController.cjs`）

- `resolveWallpaperHelperPath()`：`FOLIA_WALLPAPER_HELPER_PATH` 覆蓋 → `resources/folia-wallpaper-helper.exe`；缺失時停用桌布模式並通知渲染端。
- 控制器狀態機：spawn → 心跳看門狗（5s/15s 超時）→ 異常退出重掛（2s 退避）→ 連續 3 次失敗降級（清 `wallpaper_mode`、原位還原普通視窗，不重啟程序）。要點：**主動 detach 后的 helper 退出不得觸發重掛**（否則關閉模式後新視窗被殭屍重掛拖回 WorkerW 層）；遲到 exit 事件以 `helperProcess === child` 判定歸屬（否則 kill+attach 競態會在同一 hwnd 上掛兩個 helper、滑鼠雙份注入）；`attach()` 在 `wallpaper_mode=false` 時拒絕啟動；**從未 attached 的早夭/心跳掛死會話同樣計入降級**（否則損壞的 helper 秒退會無限 2s respawn）；失敗計數持久化 `wallpaper_windows_failure_count`，健康 60s 清零。
- `error.kind === "window-destroyed"` → 走窗口重建而非普通重挂；renderer 當機 → 原地 reload；視窗隨 WorkerW 連帶銷燬時 `window-all-closed` 同樣觸發重建（`isAppQuitting` 區分）。helper 的滑鼠轉發註冊失敗是致命契約（發 error 后立即退出——其下方圖示層使桌布頁收不到任何真實系統輸入，無滑鼠的桌布頁不可互動），反覆失敗由降級閂鎖關閉桌布模式。
- `display-metrics-changed` 按平台（win32）註冊、回撥內判模式——不能掛在啟動時的 `isWindowsWallpaperMode()` 分支：Windows 開關模式不重啟程序，執行時開啟後監聽必須仍在。
- **目標顯示器（多屏）**：設定裡選了一塊屏、而且它接著，桌布視窗就鋪在那塊屏上；沒有選（自動）時鋪在**主視窗所在的那塊屏**上。判定順序（`electron/wallpaper/windowsWallpaperTarget.cjs`）：① 設定裡選的屏（`wallpaper_display`，接著才算；見一、2「選顯示器」）→ ② 仍在的普通主視窗所在屏（覆蓋「視窗最大化在副屏」——最大化不更新 `WINDOW_BOUNDS`）→ ③ 本會話已解析的目標屏（會話內粘性）→ ④ `WINDOW_BOUNDS`（桌布幾何從不寫入它，見 `saveWindowState`，即「上次普通窗口位置」）→ ⑤ 主屏（無可用原點，或視窗幾何與任何屏都不相交）。關閉桌布模式時清空會話目標，下次開啟重新推導。桌布所在的屏被拔掉時分兩種：選了屏的，主程序在顯示器變化時重跑判定，把視窗重建到回落的那塊屏上（桌布視窗不算普通視窗，所以落在 ④ 或 ⑤），選的屏接回來再重建回去；沒有選屏的，顯示器變化只讓 helper `move`（helper 鋪滿視窗此刻所在的、或離它最近的那塊屏），會話目標要到下一次重建視窗時才重新推導。自動規則本身不需要 store 鍵：`WINDOW_BOUNDS` 就是記憶。
- **helper 選宿主 WorkerW（多屏關鍵）**：`SetParent` **保留子視窗的父客戶區座標**，所以視窗一旦被塞進某塊屏的 WorkerW，就會視覺跳到那塊屏上——之後任何「視窗在哪塊屏」的查詢都只會回答宿主屏，桌布於是永遠只鋪那一塊屏（初版單主屏時正好蒙對；24H2+ raised 桌面每塊屏一個 WorkerW，選錯宿主必然鋪錯屏）。因此 `attach_window` 在 `SetParent` **之前**取視窗所在顯示器作為目標，並優先選擇**覆蓋該顯示器的那個 WorkerW**（`EnumWindows` + Progman 子視窗列舉，排除承載 `SHELLDLL_DefView` 的圖示層，按矩形覆蓋率 ≥80% 匹配）；找不到匹配候選（例如 classic 桌面只有一個跨虛擬屏的 WorkerW）就回退原有的「classic sibling → raised Progman child」探測，此時一個宿主服務所有屏，幾何換算照舊。幾何重申一律以該目標屏的 `rcMonitor` 為準（`ScreenToClient(實際父視窗)` 換算）。
- 几何重申（`move` / attach 后）用 `GetAncestor(GA_PARENT)` 取父窗口（WorkerW）做 `ScreenToClient` 換算 monitor 原點——對 Folia 視窗自身換算只在「視窗位於父客戶區 (0,0)」時碰巧正確，多屏虛擬屏原點非 (0,0) 時會掛錯顯示器。**因此已掛載視窗的幾何只由 helper 負責**：顯示器變化時主程序不 `setBounds`（對 WorkerW 的子窗口 setBounds 會被 Windows 按父客戶區解釋，等於把桌布搬到宿主屏），只 spawn `move`；桌布要換一塊屏時（設定裡換了選擇，或者選的屏被拔掉、接回）不是挪視窗，而是整個重建視窗再 attach，讓 helper 重新挑宿主。
- 開關路徑：`scheduleWallpaperModeRelaunch`（300ms 合併）→ win32 分支**重建窗口**（含 handoff）；顯示器變化（200ms 合併）→ 選的屏被拔掉或接回時重建視窗並重新 attach（含 handoff），其余只 spawn helper `move` 重設物理幾何（`move` 不帶顯示器引數，helper 按視窗所在的屏鋪）。
- 桌布視窗建立約束：目標屏 bounds（全屏，含工作列區域）、`thickFrame:false`、`resizable:false`、不可 click-through。
- 設定鍵：`wallpaper_mode`、`wallpaper_forward_mouse`（預設開）、`wallpaper_zguard`（預設開）。後兩者無 UI，變更會 kill + 重 attach helper（視窗全程不脫層）。
- **透明背景 × 桌布模式**：透明窗口（`WS_EX_LAYERED`）只有在 raised（Win11 24H2+）桌面能活過 `SetParent` 持續呈現；classic（Win10/早期 Win11）下重掛即黑屏。主程序持久化 `attached.mode`（`wallpaper_windows_attach_mode`，classic 為預設）：classic 下桌布視窗一律按不透明建置、`setMainWindowTransparentMode(true)` 直接拒絕（`wallpaper-transparent-refused` 事件 + 渲染端 toast）。
- **退出清理**：`before-quit` 與視窗重建路徑對 helper 走 `detach()` 而非 `killHelper()`——掛載狀態下銷燬視窗會在桌面殘留最後一幀。helper detach 時 `InvalidateRect` WorkerW 兜底，最后一步 `refresh_desktop_wallpaper` 重刷桌布：classic 的 0x052C WorkerW 層在視窗離開後不再繪製桌布、只剩灰色空表面，必須顯式觸發 Explorer 重繪（個別 MSIX 環境可能讓 Explorer 重建層級，此時已無掛載視窗、重建無害，故放清理順序最後）。退出桌布模式路徑等 helper 的 `detached` 事件（500ms 兜底超時）再銷燬舊 hwnd。降級閂鎖等無優雅 detach 可走的路徑由主程序 best-effort spawn 一次性 `refresh` 子命令兜底。
- 滑鼠註入（`electron/wallpaper/windowsWallpaperMouse.cjs`）：helper 座標是物理螢幕畫素，主程序先用 `screen.screenToDipPoint` 轉成 Chromium 的 DIP 空間再減視窗內容原點——兩端都出自 Chromium 自己的映射，混合 DPI 下不再依賴「helper 虛擬化空間 == Electron DIP 空間」這個在異縮放多屏下不成立的假設。move/wheel 越界丟棄；mousedown 同樣越界丟棄（桌布只覆蓋一塊屏，點其它屏的桌面不該注入點選），mouseup 一律放行以免按住態卡死；clickCount 由主程序按 DIP 合成；拖拽期間為 move 附加 `leftbuttondown` modifier；滾輪 ~100px/notch，垂直軸直傳。DPI：桌布視窗必須 `thickFrame:false`（WS_THICKFRAME 會把客戶區內縮一個邊框寬）；helper 程序級 PMv2（`main.rs`），`reassert_geometry` 另有一次執行緒級重申。

### 4. 渲染端 / 建置

- 設定卡片 Linux/Windows 同樣式（單開關）；命令面板 `desktop-toggle-wallpaper-mode`（platform `'win'`）；三語文案。
- `npm run build:wallpaper-helper` → `build/folia-wallpaper-helper.exe`（非 Windows no-op）；electron-builder `win.extraResources` 單獨打包；CI windows-latest 裝 Rust + cargo 快取。
- 前端建置必須在 `ELECTRON=true` 下執行（base 變 `./`），否則 file:// 載入 404。

### 5. 已知局限

1. 鍵盤/IME、右/中/側鍵不轉發。
2. z 序只能「最後調整者在上」，與 WE 的競爭靠低頻守衛兜底。
3. 只建立一塊桌布視窗：桌布只鋪在目標屏上，其它顯示器保持系統桌布，點它們的桌面不轉發給 Folia（屬預期）。
4. 換屏在設定「桌面」頁裡選（見一、2「選顯示器」），桌布模式開著也能換，換的時候視窗重建一次。選「自動」時目標屏仍只在**進入桌布模式時**確定（桌布視窗 `movable:false`，不可拖動）：要換屏需先退出桌布模式、把視窗拖到目標屏再重新開啟。
5. 目標屏判定依賴 Electron 的顯示器幾何，落地依賴 helper 選中該屏的 WorkerW 宿主；宿主匹配失敗時回退到「唯一的 WorkerW + 視窗所在屏」，多屏異縮放佈局下可能落到相鄰屏（桌布與視窗實際所在屏一致，屬可接受偏差）。
6. 安全桌面/RDP 會話切換期間桌布不可見屬預期。

### 6. 參考來源

- **Seelen UI**（AGPL-3.0）@`b4708a1c1f`：attach 雙探測、0x052C 陷阱修復、樣式規範化。
- **Lively Wallpaper**（GPL-3.0）@`c1036feb`：前臺過濾、輸入轉發行為基準、TaskbarCreated+PID 恢復。
- **electron-as-wallpaper**（MIT）@`4d76f1bf`：Raw Input Rust 骨架（已裁剪鍵盤/中側鍵；滾輪轉發為 Folia 自研補充）。

## 三、Linux 桌布模式

- **顯示層**：Wayland 經 `windowtolayer` 程序把 Electron 窗口放到 `wlr-layer-shell` bottom 層；X11 用 `_NET_WM_WINDOW_TYPE_DESKTOP` 桌面視窗覆蓋一塊顯示器：設定裡選的那塊，沒選或者它沒接著就是主顯示器。Wayland 不讀 `wallpaper_display`，放在哪塊屏由 `windowtolayer` 和合成器決定，設定頁也不畫選顯示器那一行。Folia 本身只負責渲染內容與處理設定；兩套共享桌布模式設定，視窗建立/尺寸/交互限制各自适配。
- **啟動與切換**：啟動先讀桌布模式與會話型別再決定是否起包裝程序；跳板程序只在包裝程序成功建立後才退出。包裝缺失或啟動失敗時清除桌布模式、以普通視窗啟動。執行中切換寫入持久化配置、短暫合併連續操作，等渲染端返回播放快照後 relaunch（環境標記 + 清理一次性 Wayland socket 與包裝標記）；快照以短 TTL 臨時持久化，重啟後恢復歌曲、佇列、進度與播放狀態。
- **故障恢復**（`electron/wallpaper/wallpaperWatchdog.cjs`）：包裝狀態下監視父程序存活，同時處理視窗建立失敗與 renderer 當機；以固定父程序身份 + 存在性檢查識別包裝退出，恢復冪等、避免多故障事件重複拉起。連續啟動失敗達閾值自動關閉桌布模式；正常啟動或穩定執行後清計數。Wayland 程序模型：跳板 spawn `windowtolayer`（wtl），wtl 再 spawn 真正的包裝 Folia（`WAYLAND_SOCKET=<fd>`）；包裝子程序的父程序是 wtl，wtl 一死 socketpair EOF、Chromium 通常毫秒級當機、watchdog 來不及響應——watchdog 的价值在于 wtl 非致命退出時的恢復與當機迴圈 breaker。計數鍵 `wallpaper_wrapped_crash_count`。
- **X11 特殊處理**：桌面視窗取目標顯示器（設定裡選的，否則主顯示器）完整 bounds 且在首次對映前完成尺寸設定（防顯示縮放導致的工作區裁剪）；設定裡換了選擇，或者選的那塊屏被拔掉、接回來時，走和開關桌布模式一樣的 relaunch；沒有選屏時顯示器變化不處理（和原來一樣）；不參與普通視窗尺寸記憶（防止退出桌布模式後把全屏桌面尺寸帶回普通視窗）；無背景合成層、透明區域顯示為黑；不用 watchdog，異常靠下次啟動自愈。
- **KDE 面板**：Plasma 的「避讓視窗」只看任務列表裡的視窗，layer-shell 桌布和 X11 桌面視窗都不在其中，所以避讓面板會照常顯示在桌布上，和系統桌布一樣。Folia 不改使用者的面板設定（#802 的方案未合入：要改全局 Plasma 配置，當機後還得自己恢復）。不想讓面板擋住歌詞，請把面板設為「自動隱藏」。
- **打包**：`windowtolayer` 用固定上游提交 + 儲存庫補丁建置（`packaging/linux/build-windowtolayer.mjs` + `packaging/linux/patches/`），補丁無法應用直接失敗；產物及許可證隨 Linux 包放 `resources`。聯調：`npm run build:windowtolayer` → `build/windowtolayer`（或 `npm run dev:electron:wallpaper`，`dev:electron*` 注入 `FOLIA_WINDOWTOLAYER_PATH=build/windowtolayer`）；二進位制缺失時開關自動回退關閉。

## 四、macOS 桌布模式

> 無邊框 Electron 主窗口原地沉到「Finder 圖示層之下、系統桌布之上」，視覺上充當桌布；桌面圖示保持可見。互動通過 **listen-only CGEventTap 全域性滑鼠監聽 + 桌面點過濾 + `webContents.sendInputEvent` 注入** 實現。不新建 helper 子程序、不 relaunch（與 Windows/Linux 的既有路徑並列，互不干擾）；通常不重建視窗，僅當視窗曾被 Electron `setAlwaysOnTop` 碰過（見 §2 開關路徑「開」）時，進入前重建一次。

### 1. 依賴與模組

- 設計對照 Mineradio-macOS 上游（`macupstream/main`）`desktop/` 三文件：`mac-window-level.js`（`CGWindowLevelForKey(kCGDesktopIconWindowLevelKey) - 1` 沉/浮 level、`setCollectionBehavior`、occlusion、全程 fail-soft）、`mac-event-tap.js`（listen-only session tap、`isDesktopPoint()`、move 節流、tap-disabled 重武裝、Input Monitoring 許可權流）、`main.js`（Dock 自動隱藏/恢復、simple-fullscreen 滿幅、互動預設開啟等語義來源）。
- `package.json` 新增 `koffi`（^3.2.0，僅 darwin 執行時使用；N-API 預編譯，無需 electron-rebuild）。原生 `.node` 經 OS 門控可選包 `@koromix/koffi-<platform>-<arch>` 分發，`build.asarUnpack` 已含 `node_modules/@koromix/koffi-*/**/*.node`。
- 新增 `electron/wallpaper/macWallpaperController.cjs`（darwin-only、依賴注入、無 Electron 硬依賴），與 Windows 控制器同為「純邏輯 + `main.cjs` 接線」結構；`main.cjs` 頂部無條件 require（模組自身按 darwin 門控 FFI，非 darwin 不載入原生依賴）。職責：
  - **level**：`isAvailable()/desktopLevel()/normalLevel()/setLevel(win,level)/setCollectionBehavior(win,mask)/getLevel(win)/getOcclusionState(win)`；FFI 失敗一律 no-op 返回；`objc_msgSend` 按具體簽名宣告多個原型（arm64 要求）。collection behavior 優先走 Electron `setVisibleOnAllWorkspaces(true,{visibleOnFullScreen:true})`，不用裸 `setCollectionBehavior(81)`（會丟掉 FullScreenAuxiliary 位）。
  - **presentation**：`clearAutoHidePresentationOptions()`——經 `objc_getClass('NSApplication')`/`sharedApplication` 清除 NSApp **應用級** AutoHideDock|AutoHideMenuBar 位。背景：Electron simple-FS 進入時以 `[NSApp setPresentationOptions:]` 設定這兩位、退出時恢復「進入時捕獲的值」；若視窗在 simple-FS 中被直接銷燬（視窗關閉/透明切換重建），無退出恢復，位會殘留並被下一次進入捕獲為髒值，之後每次退出「恢復」的仍是髒值——表現為聚焦本應用即隱藏選單欄/Dock（實測）。**只清 AutoHide 兩位，絕不碰 FullScreen 位**（原生全屏過渡期由系統持有；舊修復連 FullScreen 一起清導致死迴圈，已移除）。僅在桌布會話完全拆除後呼叫。
  - **tap**：`hasPermission()/requestPermission()/start(forward)/stop()/isRunning()`；mask 覆蓋 left/right down/up/dragged、mouseMoved、scroll。`CGEventType` 必須按 `uint32` 宣告（tap-disabled 哨兵 0xFFFFFFFE/0xFFFFFFFF 若按 int 會變 -2/-1 而失配）；tap 被系統停用收到哨兵後自動 `CGEventTapEnable` 重武裝。許可權探測抽為閉包 `listenAccessGranted()`，`start()` 與對外 `hasPermission()` 共用。
  - **桌面點過濾** `isDesktopPoint(x,y)`：列舉 `CGWindowListCopyWindowInfo(onScreenOnly)`，只讀 `kCGWindowLayer`/`kCGWindowBounds`/`kCGWindowOwnerPID`（不讀 window name，避免觸發螢幕錄製許可權）。除「任何層高於 Finder 桌面層且覆蓋該點的視窗 → 非桌面」外，還排除兩類會把整屏「蓋住」的視窗（實測所得，否則所有點都會被判 covered）：本程序的全屏呈現視窗（simple-fullscreen 下 WindowServer 按 layer≥101 報告，儘管 NSWindow 邏輯 level 是桌面層，按 `ownerPID === process.pid && layer >= 101` 跳過）與 Dock 程序的追蹤視窗（自動隱藏態 layer≈20、bounds 鋪滿全屏，Dock pid 用 `pgrep -x Dock` 惰性解析並快取、失效自動重新整理）。
  - **Dock 自動隱藏**：`setDockAutohide(on)/restoreDock()/restoreDockSync()/recoverStrandedDock()/configureDockRecovery()`，配合 marker 文件 `.wallpaper-dock-autohidden` 做當機恢復。
- 單元測試 `test/unit/electron/macWallpaperController.test.ts`：覆蓋純邏輯（事件 kind 歸一化、level 換算、test-mode 判定）與 Dock 狀態機（注入 `defaults`/`killall`/fs 假件），FFI 層留真機驗證。

### 2. 主程序接入（`electron/main.cjs`）

- **平臺門**：`isWallpaperModeSupportedPlatform()` 已含 `darwin`，托盤「Wallpaper Mode」項、設定卡片與命令面板隨之出現。
- **開關路徑**：`relaunchForWallpaperModeChange()`/`scheduleWallpaperModeRelaunch()` 增加 darwin 分支——與 Windows 重建窗口、Linux relaunch 不同，**原地切換**：
  - 開（`enterMacWallpaperMode`，姿態收在 `applyMacWallpaperPosture`）：
    - 記錄 bounds/resizable/movable/maximizable/native-blur → `isMacWallpaperActive = true`、click-through 復位、always-on-top 只翻儲存狀態位（**不調** Electron `setAlwaysOnTop`——它會毒化本視窗後續的 simple-FS 呈現，實測內容被呈現為下移選單欄高度、頂部空條露出系統桌布，且對視窗生命週期粘性）；
    - 若視窗帶 `__macAlwaysOnTopElectronTouched` 標記（曾被 Electron `setAlwaysOnTop` 碰過，含托盤開啟路徑的歷史呼叫）→ 先重建窗口（`windowPlaybackHandoff` 保音訊）再進入，保證桌布永遠跑在「從未被毒化」的新視窗上（啟動路徑天然滿足）；
    - 若在原生/simple 全屏中：**推遲整個姿態**到退出動畫落地（`leave-full-screen` 一次性觸發 + 有界輪詢兜底，超時回滾模式而非強行下沉；舊實現「邊退邊鋪 + 事後重斷言」會在競態下把視窗卡在 visibleFrame，頂部選單欄條外露）；
    - 鋪滿：**先** `setSimpleFullScreen(true)`（Electron 一步動畫到全屏 frame）→ **后** ambient（`setVisibleOnAllWorkspaces(true,{visibleOnFullScreen:true})` → `setLevel(desktopLevel)` → `setIgnoreMouseEvents(true,{forward:true})`）。**不再**先 `setBounds(display.bounds)`——macOS 會把它鉗制到 workArea（y=選單欄高、高度不變、底部出屏），隨後的上移 origin 動畫會讓內容檢視殘留 33pt 偏移；ambient 后置同理（aux/全空間位在 simple-FS 中生效會觸發同樣的內容下移）。鋪完做有界 settle 校驗（幀不符冪等重鋪，定時器驅動、絕不掛 resize 事件——曾因此死迴圈）。鋪到哪一塊屏：`applyMacWallpaperFrame` 和 settle 校驗用同一個目標幀，`getChosenOrPrimaryWallpaperDisplay().bounds`——設定裡選的屏接著就是它，否則主屏（沒有這個設定時一直是主屏）。視窗不在目標屏上時，靠進了 simple-FS 之后那一步 `setBounds(target)` 把它搬過去（進入前的幀和目標幀不同就會跑這一步；視窗在副屏上進入、要回主屏時走的也是它）。選了副屏的情形只讀過程式碼，沒有在 Mac 上跑過；
    - 按開關隱藏 Dock → 預設開啟互動（tap）→ `store.set('wallpaper_mode', true)` → 推送 `wallpaper-mode-changed`。
  - 關（`exitMacWallpaperMode`）：恢復幀在退出 simple-FS **之前**先 `setBounds` 到目標幀（Electron 的退出動畫飛向「進入時記錄的幀」——鉗制幀而非使用者視窗幀，事後 setBounds 會輸給動畫）→ `setSimpleFullScreen(false)` → 逆序還原 level/几何/ignoreMouseEvents/all-workspaces、恢復 resizable/movable/maximizable 與 vibrancy → 收尾 `clearMacWallpaperAutoHideLeftovers()`（視窗已銷燬/非活躍早退/正常恢復三路都清，見 §1 presentation）。
- **會話生命週期**：renderer crash 原地 reload（mac 的 level/几何在 BrowserWindow 上，不會隨頁面當機丟失，無需重掛 tap）；視窗被銷燬時 `closed` 處理退出會話（停 tap、還原 Dock、清 `wallpaper_mode`）；`activate`/啟動重建視窗後按需重進。
- **殘留清理**：啟動時 `wallpaper_mode=true` 且本次無法進入 mac 桌布會話（FFI 不可用/許可權未生效）→ 清掉該標誌，避免 renderer 誤關自繪標題欄、視窗控制 IPC 全被拒。
- **退出清理**：`before-quit` 同步停 tap、`restoreDockSync()`（Dock/圖示屬系統狀態，程序可能在非同步鏈中途退出）。
- **顯示屏熱插拔/解析度變化**：mac 分支監聽 display 事件，桌布會話存活時延遲重斷言滿幅 frame 與 level。目標幀每次現算，所以選的屏被拔掉時這一步把視窗搬到主屏，接回來時再搬回去；設定裡換了選擇時跑的也是這兩步（不重建視窗，頁面不過載）。
- **設定熱更**：mac 會話中改 `wallpaper_forward_mouse` 即時 start/stop tap；改 `wallpaper_mac_autohide_dock` 即時隱藏/還原 Dock。

### 3. 交互接入

- **授權**：開啟桌布模式前置檢查 `hasPermission()`（Input Monitoring）；未授權時呼叫 `requestPermission()` 彈系統授權，renderer toast + 設定頁文案指引「系統設定 → 隱私與安全性 → 輸入監控」，並保持模式關閉。macOS 對已勾選但未重啟的程序仍可能報未授權，需完全退出重開生效。
- **轉發 `forwardMacWallpaperMouse(evt)`**：僅轉發 `isDesktopPoint` 判定的裸桌面事件（點在 App/Dock/小元件上不轉發）；down 記憶起點、期間 drag 持續、up 結束（含右鍵）；`mouseMoved` 時間節流 ~40ms；scroll 讀 `ScrollWheelEventDeltaAxis1/2`。
- **注入 `sendMacWallpaperMouseEvent(evt)`**：螢幕點換算為視窗內容點後 `webContents.sendInputEvent`；down/up → `mouseDown/mouseUp`（clickCount 500ms/8px 雙擊合成），drag/move → `mouseMove`（拖拽時帶 `leftbuttondown` modifier 維持 buttons=1），scroll → `mouseWheel`（增量 ×16，軸向/倍率需真機校準）。drag 事件合併到最新位置後 ~16ms flush。
- **tap 生命周期**：進桌布預設開（`wallpaper_forward_mouse !== false`），`start/stop` 即開關；tap 啟動失敗計數達到閾值 → 降級為非互動桌布並提示。
- **臺前排程與接點面板（#698）**：listen-only tap 只是旁聽，點選照樣落到 Finder 的桌面視窗；開著臺前排程時，系統把這當成「點了桌面」，把別的程式視窗彈到前面。所以控制元件顯示在螢幕上時，主程序在每個控制元件上方各放一個**完全透明、無邊框、不啟用應用的 NSPanel**（`electron/wallpaper/macWallpaperHitPanels.cjs`，koffi 直接建 AppKit 視窗，不開渲染程序）。它的層級比 Finder 圖示高一層、低於所有普通視窗。點選落在 Folia 自己的面板上，不會啟用 Folia，Finder 收不到，臺前排程也就不會反應（macOS 15.3 開著臺前排程實測）；tap 照樣看到這次點選，`isDesktopPoint` 把 Folia 自己在負層級的視窗當桌面放行，所以轉發不變。不吞點選，也不需要輔助功能許可權（對比 PR #709）。
  - 蓋哪裡：渲染端 `src/hooks/useMacWallpaperHitRegions.ts` 訂閱現成的播放頁浮層佈局（`services/playerOverlayLayout.ts`，控制元件自己登記、80ms 去抖），取 `kind === 'control'` 的矩形，有變化才經 `wallpaper-hit-regions` 發給主程序；主程序按視窗原點與頁面縮放換成螢幕點（`toScreenHitRects`），最多 `MAX_HIT_PANELS` 個。
  - 蓋得到的：底部膠囊、右下角面板開關和展開的面板、播放提示卡片。蓋不到的：只有播放頁登記了這份佈局，主頁沒有；左上角返回按鈕；monet / pendolo 點歌詞行跳轉。點這些地方仍然轉發，只是臺前排程照常反應。
  - 臺前排程開著時，只蓋控制元件不夠：歌詞、空白處、控制元件設成始終隱藏時的整張桌布，點下去都還是點在 Finder 桌面上。按臺前排程的設定（`com.apple.WindowManager` 的 `GloballyEnabled` / `HideDesktop`，`readStageManagerDesktop` 經 CFPreferences 讀，不起子程序）分兩種：
    - **臺前排程中隱藏桌面專案**：桌面上沒有圖示可點，一個面板蓋住整張桌布，不需要任何許可權。代價：點桌布不再是「顯示桌面」，右鍵也不再出 Finder 的桌面選單。
    - **顯示桌面圖示**：載入 `libfolia_click_guard.dylib`（`packaging/macos/desktop-click-guard/ClickGuard.swift`，由 `electron/wallpaper/macDesktopClickGuard.cjs` 通過 koffi 載入 Folia 主程序）。它在自己的原生執行緒上掛一個排在會話最後的 active tap：左鍵手勢（按下、拖動、抬起一起）從桌布範圍內的裸桌面開始時吞掉，Finder 收不到，臺前排程不反應（macOS 15.3 實測：吞掉的點選不收走視窗，沒吞的照常收走）。點在桌面圖示或圖示名字上（訪達輔助功能樹裡的 `AXImage`，后台每 12 秒重新整理，按下時快取沒命中再即時問一次）、任何視窗上、桌布外、右鍵和 Ctrl+點選（觸控板的輔助點按，桌面選單照常彈出），都放行。程式塢在視窗列表裡任何狀態下都是一整塊鋪滿螢幕的層，分不出圖示欄在哪，所以判成裸桌面後再問一次程式塢自己的輔助功能樹，點在程式塢上就放行（實測：不問時點程式塢圖示會被吞）；Folia 自己全屏展示時的桌布視窗不算遮擋（與控制器的 `isDesktopPoint` 同一規則）。Folia 自己的 listen-only tap 排在它前面，照樣看到並轉發這次點選。判斷全在原生程式碼裡，點選路徑上沒有 JavaScript；查不到或超時一律放行；讀訪達資料只做檢查過的型別轉換，不會在 Folia 程序裡當機。為什麼不用單獨程序：macOS 按子程序自己的身份判斷輔助功能許可權，Folia 已授權、它派生的 helper 仍然不被信任（實測）；載入主程序後用的就是 Folia 自己那一項。需要「輔助功能」許可權；沒有時只蓋控制元件，提示一次並彈系統授權框（問過一次就記進設定，之後不再彈），不關桌布模式；執行中剛授權時 macOS 可能要等 Folia 重啟才放行 tap，提示裡寫了重啟。已知：拖桌面圖示時，Folia 的 listen-only tap 仍會把這次拖動轉發進桌布（新版 macOS 的圖示不是獨立視窗，轉發判斷分不出圖示和空白），與本修復無關，暫不處理。代價：在裸桌面上拉框多選會被吞掉。對比 PR #709：那版在 koffi worker 里挂 tap 並回調 JavaScript 判斷，所有 Mac 使用者都要授權，只吞按下抬起不吞拖動，退出不關 tap。
    - 設定和許可權在桌布接收輸入期間每 3 秒重讀一次，改了不用重啟。桌面小元件沒有實測。
  - 什麼時候在：只在 tap 執行時存在（面板把點選從 Finder 那里拿走，只有 tap 會把它交給桌布；沒有 tap 時面板會讓控制元件點不動）。控制元件自動隱藏後面板跟著撤掉，下面的桌面圖示照常能點；控制元件顯示期間，被蓋住的圖示點不到。退出桌布模式時收起，退出應用時釋放。
- **鍵盤不轉發**：與 Windows 互動邊界一致，桌布模式下鍵盤不可達；退出/控制走托盤等入口。
- **Dock**：`wallpaper_mac_autohide_dock`（mac 專屬，**預設開**）。位置感知：僅在 Dock 位於螢幕底部時，桌布會話期間自動隱藏 Dock、置 `autohide-delay=0`（貼邊立即喚出）；左/右側 Dock 不動。開關是顯式覆蓋：關閉後即使 Dock 在底部也不隱藏。退出桌布/退出應用恢復使用者原值；marker 防當機殘留，下次啟動對賬恢復。

### 4. 渲染與文案

- `src/components/modal/settings/pages/DesktopPage.tsx`：`HAS_WALLPAPER_MODE` 判定放開 Wallpaper Mode 那一行；mac 下（`IS_MAC`）它下面多一行「自動隱藏 Dock 欄」開關（預設開，實際僅在 Dock 位於底部時生效），這一行下方顯示輸入監控指引。
- 命令面板 `settingsCommands.ts`：`settings-wallpaper-mode` 與 `desktop-toggle-wallpaper-mode` 的 `platform` 含 `'mac'`；`browser-fullscreen`、always-on-top 等隱藏項已由 `isWallpaperMode` 門控，無需改動。
- 三語文案（zh-TW / en / in）：`options.wallpaperModeMacPermissionHint`、`options.wallpaperMacAutohideDock(Desc)`、`notifications.macWallpaperAutohideDockOn/Off`、`notifications.macWallpaperInputMonitoringNeeded`。mac 下 toggle 與 Windows/Linux 走同一 `handleToggleWallpaperMode` 路徑。
- 本地儲存契約快照（`storeContract.test.ts.snap`）新增 `wallpaper_mac_autohide_dock`。

### 5. 打包

- mac 打包無需 helper 二進位制；`koffi` 的 `@koromix/koffi-*` 可選依賴按建置主機的 CPU 安裝。`beforePack` 按目標架構取得與鎖檔案一致的原生包，校驗完整性與 Mach-O CPU 型別，再通過 mac `extraResources` 放入 Koffi 支持的 `resources/koffi/darwin_<arch>/koffi.node` 查詢路徑；`afterPack` 檢查實際產物，缺失或架構/版本錯誤時終止打包。實現入口為 [`prepareBundledKoffi` / `verifyBundledKoffi`](../packaging/macos/prepare-koffi.mjs)。
