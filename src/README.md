# `src/` 的啟動和裝配

哪個功能在哪個檔案，看自動生成的 [`docs/CODEMAP.md`](../docs/CODEMAP.md)；這裡只寫程式碼地圖給不出的啟動順序和裝配關係。

## 啟動

```text
src/index.tsx
  -> 安裝 Buffer 與 visualizer frame-rate limiter
  -> src/bootstrap.tsx
       -> index.css / i18n
       -> /obs、?remote=1 等特殊入口
       -> App.tsx
```

`src/bootstrap.tsx` 根据 URL 選擇：

- 普通應用：`src/App.tsx`
- OBS 歌詞：`components/obs/ObsBrowserSourceApp.tsx`
- OBS Now Playing：`components/obs/ObsNowPlayingSourceApp.tsx`
- OBS PlayerCap：`components/obs/ObsPlayerCapSourceApp.tsx`
- Remote：`components/remote/RemoteControlApp.tsx`

## 普通應用的裝配

```text
App.tsx
  -> AppShell（窗口 chrome + audio 節點）
  -> Home（GridViewOverlayHost + Grid3D）
  -> VisualizerRenderer（registry mode + background + harmony overlay）
  -> AppOverlays（搜尋、浮動控制、debug）
  -> PlayerPanel（UnifiedPanel 的 app-level model）
  -> AppDialogs（設定、歌詞匹配、替代歌曲、toast 等）
  -> CommandPalette / ThemeQuickEditorHost / UserGuideModal
```

`App.tsx` 只做組裝：新行為放進相鄰的 `components/app/*`、hooks、stores、services（規則見根目錄 `docs/repository-layout.md`）。
