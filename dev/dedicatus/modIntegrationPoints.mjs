// dev/dedicatus/modIntegrationPoints.mjs
// D307 的登記表：`src/mods/` 之外、在執行時引用 `src/mods/**` 的檔案。每個都是 src/mods/README.md“接入點”一節寫明瞭
// 用途的地方；模組相關的邏輯不散進普通程式碼路徑，沒裝模組的使用者不受影響，刪模組系統時要改的就是這些。
// 新加一個接入點：先寫進 README 的接入點表，再登記在這裡。只有 `import type` 的引用不算。
// 初始名單是 2026-11-08 的現狀（25 個檔案）。標著“README 沒寫”的 5 個是現狀裡已經接著、README 接入點表還沒寫的，待補進 README。

export const MOD_INTEGRATION_POINTS = [
    'src/App.tsx',
    'src/bootstrap.tsx',
    'src/components/ProgressBar.tsx',
    'src/components/UnifiedPanel.tsx',
    'src/components/app/Home.tsx', // README 沒寫（待補）
    'src/components/app/home/FoliumHomePage.tsx',
    'src/components/app/home/foliumHomePageDismissal.ts', // README 沒寫（待補）
    'src/components/app/home/useFoliumHomeNavigation.ts',
    'src/components/app/playback/bridges/useElectronPlaybackBridge.ts',
    'src/components/command-palette/commands/modsCommands.ts',
    'src/components/command-palette/commands/playbackCommands.ts',
    'src/components/command-palette/globalShortcuts/useGlobalShortcuts.ts',
    'src/components/command-palette/sourceSwitchCommandsInstaller.ts',
    'src/components/external-sources/ExternalSourcesPrompt.tsx',
    'src/components/external-sources/externalSourceInstall.ts',
    'src/components/external-sources/externalSourcesNotice.ts',
    'src/components/external-sources/useRecommendedModName.ts',
    'src/components/modal/playback-entry-view/sourcesOnboarding.ts',
    'src/components/modal/SettingsModal.tsx',
    'src/components/modal/settings/pages/GlobalShortcutsGroup.tsx',
    'src/components/modal/settings/pages/ModsPage.tsx',
    'src/components/modal/settings/pages/sources/useSourcesSettings.ts',
    'src/components/modal/settings/pages/storage/visualConfigTransfer.ts',
    'src/components/qishui-retired/QishuiRetiredPrompt.tsx',
    'src/components/qishui-retired/qishuiRetiredNotice.ts',
    'src/components/remote/RemoteActionButtons.tsx', // README 沒寫（待補）
    'src/components/scenes/settings/SceneRow.tsx',
    'src/components/scenes/settings/SceneSettingsPanel.tsx',
    'src/components/scenes/settings/SceneWindow.tsx',
    'src/components/visualizer/VisualizerBackdrop.tsx',
    'src/components/visualizer/VisualizerShell.tsx',
    'src/components/visualizer/preview/LyricStylePicture.tsx',
    'src/components/visualizer/sonnet/VisualizerSonnet.tsx',
    'src/components/visualizer/window/VisPlayground.tsx',
    'src/components/visualizer/window/VisPlaygroundSettingsPanel.tsx',
    'src/dev/mockSong.ts', // README 沒寫（待補）
    'src/dev/mockLibrary.ts', // README 沒寫（待補）：與 mockSong 同一種開發用接入（播放服務 + 歌曲 DTO）
    'src/hooks/useRemoteControlActions.ts', // README 沒寫（待補）
    'src/services/lyricFallback/toProviderResult.ts',
    'src/services/onlineMusic/web/foliumWebSource.ts',
    'src/services/remoteControlActions.ts',
    'src/services/settingsTransfer/settingsBundle.ts',
];
