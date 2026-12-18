Folia Linux 可攜版使用說明
==========================

此壓縮檔包含以下項目：

- `chancecmh1019-folia`：應用程式執行檔
- `resources/linux/icon.png`：應用程式圖示
- `resources/linux/chancecmh1019-folia.desktop`：桌面啟動器範本

建立桌面啟動器：

1. 請將桌面啟動器範本複製到：
   `~/.local/share/applications/chancecmh1019-folia.desktop`

2. 開啟複製後的檔案，將下列預留文字替換為實際路徑：
   `__APP_PATH__`  -> `chancecmh1019-folia` 執行檔的絕對路徑
   `__ICON_PATH__` -> `resources/linux/icon.png` 的絕對路徑

範例：
`Exec=/home/yourname/Apps/Folia/chancecmh1019-folia`
`Icon=/home/yourname/Apps/Folia/resources/linux/icon.png`

3. 若您的桌面環境有此要求，請將該 `.desktop` 檔案標記為可信任或可執行。

Linux 圖形相容性：

- `electron/main.cjs` 預設停用 Vulkan；AppImage 預設使用 `swiftshader`，一般執行環境則預設使用系統圖形處理方式。
- 若啟動後出現黑畫面、透明度或模糊效果異常，或 GPU 程序當機，您可嘗試：
  `FOLIA_LINUX_GRAPHICS_MODE=swiftshader ./chancecmh1019-folia`
- 若仍不穩定，您可改用較保守的軟體算繪方式：
  `FOLIA_LINUX_GRAPHICS_MODE=software ./chancecmh1019-folia`
- 設定 `FOLIA_LINUX_GRAPHICS_MODE=system` 可恢復使用系統圖形處理方式。偵錯非標準的 AppImage 執行環境時，可設定 `ELECTRON_LINUX_PACKAGED_GRAPHICS=true`。
- 若在 X11 下使用智慧動感模式時顯示 WebGPU 無法使用，您可手動啟用 Vulkan：
  `FOLIA_LINUX_VULKAN=1 ./chancecmh1019-folia --ozone-platform=x11`
  此設定只在 X11（含 XWayland，即 `--ozone-platform=x11`）及系統圖形處理方式下生效。原生 Wayland 不需啟用 Vulkan 即可使用 WebGPU；啟用反而可能導致 GPU 程序當機，因此 Wayland 會忽略此變數。

這些變數只影響 Electron 在 Linux 上的啟動參數，不會變更網頁版或同步服務的設定。排查問題時，請先確認執行檔與 `resources/` 位於同一個可攜版資料夾。

桌布模式（桌面歌詞桌布）：

- 請在「選項 → 桌面端」啟用「桌布模式」。Folia 視窗會放在一般視窗下方，成為桌面歌詞桌布。
- 此模式需要支援 `wlr-layer-shell` 協定的 Wayland 合成器（GNOME 不支援）。切換後，應用程式會自動重新啟動。
- 在 Wayland（例如 niri、KWin、Hyprland）上，Folia 會透過 `resources/windowtolayer` 將視窗放在 `wlr-layer-shell` 的 bottom 層；在 X11 上，主視窗會成為桌面視窗（`_NET_WM_WINDOW_TYPE_DESKTOP`）。
