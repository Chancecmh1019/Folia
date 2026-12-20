# folia-wallpaper-helper

Windows 桌面桌布模式的輔助程序。由 Electron 主程序（`electron/wallpaper/windowsWallpaperController.cjs`）
spawn，負責把 Folia 主視窗掛入桌面圖示層之下的 WorkerW 層、轉發桌面滑鼠輸入，並在 explorer
重啟 / WorkerW 重建時自行重掛。

協議（詳見 `src/cli.rs` 與 `src/events.rs`）：

- 命令行：`attach --hwnd <n> [--forward-mouse] [--zguard]`（常駐）、`move --hwnd <n>`、
  `detach --hwnd <n>`（一次性）。未知選項直接報錯退出，避免主程序拼錯引數被靜默忽略。
- **選屏**：helper 不接受選屏引數，但選宿主 WorkerW 是它的職責。它在 `SetParent` **之前**取窗口
  所在顯示器作為目標，再挑選**覆蓋該顯示器的 WorkerW**作為宿主（24H2+ raised 桌面每塊屏一個
  WorkerW），並按該屏 `rcMonitor` 擺好視窗。原因：`SetParent` 保留子視窗的父客戶區座標，視窗會
  視覺平移到宿主 WorkerW 的原點——選錯宿主就會把桌布永遠鋪在宿主那塊屏上。找不到匹配宿主
  （classic 桌面只有一個跨虛擬屏的 WorkerW）時回退原有的「classic sibling → raised Progman
  child」探測，幾何換算照舊。
- stdin：`detach`（常駐程序退出前先還原視窗）。stdin EOF 同樣觸發還原。
- stdout：JSONL 事件
  `{"event": "attached"|"heartbeat"|"workerw-destroyed"|"explorer-restarted"|"reasserted"|"moved"|"detached"|"mousemove"|"mousedown"|"mouseup"|"mousewheel"|"error", ...}`。
  `attached` 附帶 `mode`（"classic"|"raised"，桌面架構）。
- 滑鼠事件座標為**物理屏幕像素**（helper 程序內 `SetProcessDpiAwarenessContext(PMv2)`，不做任何
  座標虛擬化；滑鼠讀取執行緒另有一次執行緒級重申）。主程序用 `screen.screenToDipPoint` 換算成
  Chromium 的 DIP 空間後再 `webContents.sendInputEvent` 注入渲染端；不能直接 PostMessage 給
  Chromium 窗口——TrackMouseEvent 會因真實游標位於圖示層而立刻回發 WM_MOUSELEAVE，導致 hover
  在每兩條 move 之間被清空。此前「helper 非感知虛擬化空間恰好等於 Electron DIP 空間」的假設在
  混合 DPI 多屏下不成立，故改為兩個程序各自負責自己一側的座標定義。

建置：Windows 上 `cargo build --release`（由 `packaging/windows/build-wallpaper-helper.mjs`
驅動）；純邏輯單測（CLI 解析、JSONL 事件）可在任意平台 `cargo test`，Windows 相關模組
被 `#[cfg(windows)]` 門控。

## 程式碼來源與許可

本 crate 隨 Folia 以 **AGPL-3.0** 釋出。取用的上游實現：

| 模組 | 來源 | 許可證 |
| --- | --- | --- |
| `attach.rs` | Seelen UI `wallpaper_manager/{mod,handlers}.rs` | AGPL-3.0 |
| `attach.rs` | Lively Wallpaper `DesktopUtil.cs` | GPL-3.0 |
| `mouse_forward.rs` | 行為基準 Lively 機械骨架 electron-as-wallpaper  | GPL-3.0 + MIT |
| `monitor.rs` | TaskbarCreated + PID 比對邏輯譯自 Lively `WinDesktopCore.cs`| GPL-3.0 |

上游版權宣告已保留在對應檔案頭中。
