# Ponder 中文文案與元件 / 場景對照

> 這份文件大半是從程式碼生成的，供查對用，不要在這裡改文案：下一次生成會蓋掉。生成的部分：第 1 節的「中文文案」一欄、第 2 節的表、第 3 節的原表、第 6 節的表；命令是 `node dev/ponder/copy-doc.mjs`（在儲存庫根目錄執行；加 `--check` 只檢查、不寫）。要改文案，改 `src/i18n/locales/zh-TW.ts`（同步檢查 `en.ts`、`ja.ts`、`ko.ts`），再執行這條命令。手寫的部分：這段話、第 1 節的 key 和檔案兩欄、第 4、5 節。

## 1. 入口、設定與命令面板文案

| Key | 中文文案 | 對應元件 / 場景 |
| --- | --- | --- |
| `help.ponder` | 思索幫助頁 | src/components/modal/settings/pages/HelpPage.tsx |
| `help.ponderDescription` | 了解 Folia 的基本操作與執行邏輯 | src/components/modal/settings/pages/HelpPage.tsx |
| `options.ponderHints` | 思索教程提示 | src/components/modal/settings/pages/GeneralPage.tsx |
| `options.ponderHintsDesc` | 指標停在可教學的控制元件上時提示長按 G。 | src/components/modal/settings/pages/GeneralPage.tsx |
| `options.ponderHintsAlways` | 始終顯示 | src/components/modal/settings/pages/GeneralPage.tsx |
| `options.ponderHintsUnseen` | 僅未看過的區域 | src/components/modal/settings/pages/GeneralPage.tsx |
| `options.ponderHintsOff` | 關閉 | src/components/modal/settings/pages/GeneralPage.tsx |
| `options.ponderTouchButton` | 觸屏思索按鈕 | src/components/modal/settings/pages/GeneralPage.tsx |
| `options.ponderTouchButtonDesc` | 觸屏裝置右上角的燈泡。 | src/components/modal/settings/pages/GeneralPage.tsx |
| `commandPalette.commands.settings-ponder-hints.title` | 思索教程提示 | src/components/command-palette/commands/settingsCommands.ts |
| `commandPalette.commands.settings-ponder-hints.description` | 設定長按 G 的提示什麼時候出現 | src/components/command-palette/commands/settingsCommands.ts |
| `commandPalette.commands.ponder-hints-always.title` | 思索提示：始終顯示 | src/components/command-palette/commands/settingsCommands.ts |
| `commandPalette.commands.ponder-hints-always.description` | 所有可教學的控制元件都提示長按 G | src/components/command-palette/commands/settingsCommands.ts |
| `commandPalette.commands.ponder-hints-unseen.title` | 思索提示：僅未看過的區域 | src/components/command-palette/commands/settingsCommands.ts |
| `commandPalette.commands.ponder-hints-unseen.description` | 某個控制元件的教程看過之後就不再提示它 | src/components/command-palette/commands/settingsCommands.ts |
| `commandPalette.commands.ponder-hints-off.title` | 思索提示：關閉 | src/components/command-palette/commands/settingsCommands.ts |
| `commandPalette.commands.ponder-hints-off.description` | 不再顯示長按 G 的提示 | src/components/command-palette/commands/settingsCommands.ts |
| `commandPalette.commands.ponder-touch-button-toggle.title` | 觸屏思索按鈕 | src/components/command-palette/commands/settingsCommands.ts |
| `commandPalette.commands.ponder-touch-button-toggle.description` | 顯示或隱藏觸屏右上角那顆燈泡 | src/components/command-palette/commands/settingsCommands.ts |
| `commandPalette.commands.ponder-current-page.title` | 思索當前頁面 | src/components/command-palette/commands/settingsCommands.ts |
| `commandPalette.commands.ponder-current-page.description` | 開啟當前頁面的互動式介紹 | src/components/command-palette/commands/settingsCommands.ts |

## 2. 教程目標、對應元件和場景

一條教程是 targets/ 下的一個檔案：宣告標題、摘要、章節、字幕和錨點。手畫介面按 surfaceKind 由 surfaces/ 下的 *.surface.tsx 各自宣告，PonderSurfaceContents.tsx 把它們收齊。

| 目標 ID | 目標標題 key | 類別 | 目標定義檔案 | 懸停入口（hoverSelector） | 手畫介面檔案（surfaceKind） | 場景 ID |
| --- | --- | --- | --- | --- | --- | --- |
| `audio-equalizer` | `ponder.targets.audioEqualizer` | playback | `src/components/ponder/targets/panel/audioEqualizer.target.ts` | `[data-ponder="audio-equalizer"]` | src/components/ponder/surfaces/panel/audioEqualizer.surface.tsx（audio-equalizer） | `audio-equalizer-presets`<br>`audio-equalizer-silent-write`<br>`audio-equalizer-effects` |
| `bravais-seam` | `ponder.targets.bravaisSeam` | browsing | `src/components/ponder/targets/bravaisSeam.target.ts` | `[data-bravais-seam], [data-bravais-seam-tab]` | src/components/ponder/surfaces/library/bravais.surface.tsx（bravais-seam-strip、bravais-seam-home） | `bravais-seam-levels`<br>`bravais-seam-collection`<br>`bravais-seam-home-navigation`<br>`bravais-seam-home-dock`<br>`bravais-seam-filter`<br>`bravais-seam-tools` |
| `bravais-wall` | `ponder.targets.bravaisWall` | browsing | `src/components/ponder/targets/bravaisWall.target.ts` | 沒有懸停入口（頁面級，或只從全部教程進入） | src/components/ponder/surfaces/library/bravais.surface.tsx（bravais-wall） | `bravais-wall-structure`<br>`bravais-wall-pan`<br>`bravais-wall-tiles`<br>`bravais-wall-open`<br>`bravais-wall-focus`<br>`bravais-wall-look` |
| `command-palette` | `ponder.targets.commandPalette` | basics | `src/components/ponder/targets/command/commandPalette.target.ts` | `[data-testid="command-palette-panel"]` | src/components/ponder/surfaces/command/commandWindow.surface.tsx（palette） | `command-palette-search`<br>`command-palette-argument`<br>`command-palette-execute-mode` |
| `custom-shortcut-settings` | `ponder.targets.customShortcutSettings` | basics | `src/components/ponder/targets/settings/customShortcutSettings.target.ts` | `[data-settings-row="customShortcut"]` | src/components/ponder/surfaces/settings/commandSettings.surface.tsx（custom-shortcut-settings） | `custom-shortcut-key`<br>`custom-shortcut-command` |
| `folia-desktop` | `ponder.targets.foliaDesktop` | desktop | `src/components/ponder/targets/basics/foliaDesktop.target.ts` | 沒有懸停入口（頁面級，或只從全部教程進入） | src/components/ponder/surfaces/basics/desktopFeatures.surface.tsx（desktop-features） | `folia-desktop-wallpaper`<br>`folia-desktop-tray`<br>`folia-desktop-remote` |
| `folia-shortcuts` | `ponder.targets.foliaShortcuts` | basics | `src/components/ponder/targets/basics/foliaShortcuts.target.ts` | 沒有懸停入口（頁面級，或只從全部教程進入） | src/components/ponder/surfaces/command/commandWindow.surface.tsx（palette） | `help-page-shortcuts` |
| `folia-transport` | `ponder.targets.foliaTransport` | playback | `src/components/ponder/targets/basics/foliaTransport.target.ts` | 沒有懸停入口（頁面級，或只從全部教程進入） | src/components/ponder/surfaces/player/playerPage.surface.tsx（player-page） | `help-page-transport` |
| `grid-action-button` | `ponder.targets.gridActionButton` | browsing | `src/components/ponder/targets/library/gridActionButton.target.ts` | `[data-testid="grid-list-search-button"]` | src/components/ponder/surfaces/library/gridView.surface.tsx（grid-action-button） | `grid-action-button-list`<br>`grid-action-button-slide` |
| `grid-page` | `ponder.targets.gridPage` | browsing | `src/components/ponder/targets/library/gridPage.target.ts` | 沒有懸停入口（頁面級，或只從全部教程進入） | src/components/ponder/surfaces/library/gridPage.surface.tsx（grid-page） | `grid-page-structure`<br>`grid-page-tabs`<br>`grid-page-cards`<br>`grid-page-map`<br>`grid-page-search`<br>`grid-page-keyboard` |
| `grid-palette-hotkey` | `ponder.targets.gridPaletteHotkey` | browsing | `src/components/ponder/targets/settings/gridPaletteHotkey.target.ts` | `[data-settings-row="gridPaletteHotkey"]` | src/components/ponder/surfaces/settings/playbackSettings.surface.tsx（grid-hotkey-settings） | `grid-palette-hotkey-owner` |
| `grid-view-card-settings` | `ponder.targets.gridViewCardSettings` | appearance | `src/components/ponder/targets/settings/gridViewCardSettings.target.ts` | `[data-settings-anchor="gridViewCardSettings"]` | src/components/ponder/surfaces/settings/appearanceSettings.surface.tsx（grid-view-card-settings） | `grid-view-card-cover`<br>`grid-view-card-falloff` |
| `grid-view-edit-mode` | `ponder.targets.gridViewEditMode` | browsing | `src/components/ponder/targets/library/gridViewEditMode.target.ts` | `[data-ponder="grid-view-edit-mode"]` | src/components/ponder/surfaces/library/gridView.surface.tsx（grid-view-cards） | `grid-view-edit-mode-cards`<br>`grid-view-edit-mode-rename` |
| `grid-view-page` | `ponder.targets.gridViewPage` | browsing | `src/components/ponder/targets/library/gridViewPage.target.ts` | 沒有懸停入口（頁面級，或只從全部教程進入） | src/components/ponder/surfaces/library/gridViewPage.surface.tsx（grid-view-page） | `grid-view-page-structure`<br>`grid-view-page-navigation`<br>`grid-view-page-info`<br>`grid-view-page-filter`<br>`grid-view-page-activate` |
| `grid3d-card-style` | `ponder.targets.grid3dCardStyle` | appearance | `src/components/ponder/targets/settings/grid3dCardStyle.target.ts` | `[data-settings-row="grid3dCardStyle"]` | src/components/ponder/surfaces/settings/appearanceSettings.surface.tsx（grid3d-card-style） | `grid3d-card-style-options` |
| `help-page` | `ponder.targets.helpPage` | basics | `src/components/ponder/targets/basics/helpPage.target.ts` | 沒有懸停入口（頁面級，或只從全部教程進入） | src/components/ponder/surfaces/basics/onboarding.surface.tsx（ponder-onboarding）<br>src/components/ponder/surfaces/command/commandWindow.surface.tsx（palette、volume）<br>src/components/ponder/surfaces/command/queueCommand.surface.tsx（queue-command）<br>src/components/ponder/surfaces/library/gridViewPage.surface.tsx（grid-view-page） | `help-page-overview`<br>`help-page-command-palette`<br>`help-page-command-examples`<br>`help-page-docs` |
| `import-export-settings` | `ponder.targets.importExportSettings` | appearance | `src/components/ponder/targets/settings/importExportSettings.target.ts` | `[data-settings-anchor="importExportTitle"]` | src/components/ponder/surfaces/settings/importExport.surface.tsx（import-export-settings） | `import-export-scope`<br>`import-export-export`<br>`import-export-confirm` |
| `lattice-chrome` | `ponder.targets.latticeChrome` | playback | `src/components/ponder/targets/player/latticeChrome.target.ts` | `[data-ponder="lattice-chrome"]` | src/components/ponder/surfaces/player/latticeChrome.surface.tsx（lattice-chrome） | `lattice-chrome-layout`<br>`lattice-chrome-shared-slots`<br>`lattice-chrome-bottom-bar` |
| `lattice-page` | `ponder.targets.latticePage` | playback | `src/components/ponder/targets/player/latticePage.target.ts` | 沒有懸停入口（頁面級，或只從全部教程進入） | src/components/ponder/surfaces/player/latticePage.surface.tsx（lattice-page） | `lattice-page-structure`<br>`lattice-page-navigation`<br>`lattice-page-poster`<br>`lattice-page-tools`<br>`lattice-page-keyboard` |
| `lattice-style-settings` | `ponder.targets.latticeStyleSettings` | appearance | `src/components/ponder/targets/settings/latticeStyleSettings.target.ts` | `[data-settings-row="latticeSettings"]` | src/components/ponder/surfaces/settings/appearanceSettings.surface.tsx（lattice-style-settings） | `lattice-style-tint`<br>`lattice-style-custom-color` |
| `local-folder-actions` | `ponder.targets.localFolderActions` | browsing | `src/components/ponder/targets/library/localFolderActions.target.ts` | `[data-ponder="local-folder-actions"]` | src/components/ponder/surfaces/library/gridView.surface.tsx（local-folder-actions） | `local-folder-actions-list`<br>`local-folder-actions-maintenance`<br>`local-folder-actions-delete` |
| `local-grid-controls` | `ponder.targets.localGridControls` | browsing | `src/components/ponder/targets/library/localGridControls.target.ts` | `[data-ponder="local-grid-controls"]` | src/components/ponder/surfaces/library/localLibrary.surface.tsx（local-grid-controls） | `local-grid-controls-sources`<br>`local-grid-controls-maintenance` |
| `local-grid-map-directory-tree` | `ponder.targets.localGridMapDirectoryTree` | browsing | `src/components/ponder/targets/library/localGridMapDirectoryTree.target.ts` | `[data-ponder="local-grid-map-directory-tree"]` | src/components/ponder/surfaces/library/localLibrary.surface.tsx（local-grid-map） | `local-grid-map-directory-hierarchy`<br>`local-grid-map-directory-selection` |
| `local-grid-map-page` | `ponder.targets.localGridMapPage` | browsing | `src/components/ponder/targets/library/localGridMapPage.target.ts` | 沒有懸停入口（頁面級，或只從全部教程進入） | src/components/ponder/surfaces/library/localLibrary.surface.tsx（local-grid-map） | `local-grid-map-structure`<br>`local-grid-map-batch`<br>`local-grid-map-filter` |
| `local-library-watch` | `ponder.targets.localLibraryWatch` | browsing | `src/components/ponder/targets/settings/localLibraryWatch.target.ts` | `[data-settings-anchor="localLibraryWatch"]` | src/components/ponder/surfaces/settings/playbackSettings.surface.tsx（library-watch-settings） | `local-library-watch-roots` |
| `local-metadata-match` | `ponder.targets.localMetadataMatch` | browsing | `src/components/ponder/targets/library/localMetadataMatch.target.ts` | `[data-ponder="local-metadata-match"]` | src/components/ponder/surfaces/library/gridView.surface.tsx（grid-view-cards） | `local-metadata-match-reveal` |
| `local-track-sorting` | `ponder.targets.localTrackSorting` | browsing | `src/components/ponder/targets/library/localTrackSorting.target.ts` | `[data-ponder="local-track-sorting"]` | src/components/ponder/surfaces/library/gridView.surface.tsx（local-track-list） | `local-track-sorting-fields` |
| `lyric-export` | `ponder.targets.lyricExport` | playback | `src/components/ponder/targets/command/lyricExport.target.ts` | `[data-ponder="lyric-export-surface"], [data-ponder-lyric-export-settings-entry]` | src/components/ponder/surfaces/command/lyricExport.surface.tsx（lyric-export） | `lyric-export-scope`<br>`lyric-export-formats` |
| `lyric-match` | `ponder.targets.lyricMatch` | playback | `src/components/ponder/targets/panel/lyricMatch.target.ts` | `[data-ponder="lyric-match"]` | src/components/ponder/surfaces/panel/lyricMatch.surface.tsx（lyric-match） | `lyric-match-search`<br>`lyric-match-pick`<br>`lyric-match-local` |
| `lyric-style` | `ponder.targets.lyricStyle` | appearance | `src/components/ponder/targets/studio/lyricStyle.target.ts` | `[data-ponder="lyric-style"]` | src/components/ponder/surfaces/studio/lyricStyle.surface.tsx（lyric-style） | `lyric-style-per-style`<br>`lyric-style-monet`<br>`lyric-style-combine`<br>`lyric-style-subtitle` |
| `lyrics-animation-settings` | `ponder.targets.lyricsAnimationSettings` | appearance | `src/components/ponder/targets/settings/lyricsAnimationSettings.target.ts` | `[data-settings-anchor="lyricsRenderer"]` | src/components/ponder/surfaces/settings/settingsSections.surface.tsx（lyrics-animation-settings） | `lyrics-animation-entry` |
| `lyrics-settings` | `ponder.targets.lyricsSettings` | playback | `src/components/ponder/targets/settings/lyricsSettings.target.ts` | `[data-settings-anchor="lyrics"], [data-settings-anchor="lyricAdjust"]` | src/components/ponder/surfaces/settings/playbackSettings.surface.tsx（lyrics-source-settings） | `lyrics-settings-source`<br>`lyrics-settings-offset` |
| `online-collection-actions` | `ponder.targets.onlineCollectionActions` | browsing | `src/components/ponder/targets/library/onlineCollectionActions.target.ts` | `[data-ponder="online-collection-actions"]` | src/components/ponder/surfaces/library/localLibrary.surface.tsx（online-collection-actions） | `online-collection-actions-common`<br>`online-collection-actions-provider` |
| `panel-account-tab` | `ponder.targets.panelAccountTab` | playback | `src/components/ponder/targets/panel/panelAccountTab.target.ts` | `[data-ponder-panel-tab-button="account"]` | src/components/ponder/surfaces/panel/sidePanel.surface.tsx（side-panel） | `panel-account-tab` |
| `panel-controls-tab` | `ponder.targets.panelControlsTab` | playback | `src/components/ponder/targets/panel/panelControlsTab.target.ts` | `[data-ponder-panel-tab-button="controls"]` | src/components/ponder/surfaces/panel/sidePanel.surface.tsx（side-panel） | `panel-controls-tab`<br>`panel-controls-tab-mode-list` |
| `panel-cover-actions` | `ponder.targets.panelCoverActions` | playback | `src/components/ponder/targets/panel/panelCoverActions.target.ts` | `[data-ponder-panel-artwork]` | src/components/ponder/surfaces/panel/sidePanel.surface.tsx（side-panel） | `panel-cover-actions-reveal`<br>`panel-cover-actions-right` |
| `panel-cover-tab` | `ponder.targets.panelCoverTab` | playback | `src/components/ponder/targets/panel/panelCoverTab.target.ts` | `[data-ponder-panel-tab-button="cover"]` | src/components/ponder/surfaces/panel/sidePanel.surface.tsx（side-panel） | `panel-cover-tab` |
| `panel-queue-tab` | `ponder.targets.panelQueueTab` | playback | `src/components/ponder/targets/panel/panelQueueTab.target.ts` | `[data-ponder-panel-tab-button="queue"]` | src/components/ponder/surfaces/panel/sidePanel.surface.tsx（side-panel） | `panel-queue-tab`<br>`panel-queue-tab-radio` |
| `panel-slide` | `ponder.targets.panelSlide` | playback | `src/components/ponder/targets/panel/panelSlide.target.ts` | `[data-testid="panel-toggle"]` | src/components/ponder/surfaces/command/commandWindow.surface.tsx（palette） | `panel-slide-to-palette`<br>`panel-slide-edge-hotspot`<br>`panel-slide-keyboard` |
| `panel-source-tab` | `ponder.targets.panelSourceTab` | playback | `src/components/ponder/targets/panel/panelSourceTab.target.ts` | `[data-ponder-panel-tab-button="local"], [data-ponder-panel-tab-button="navi"], [data-ponder-panel-tab-button="onlineLyrics"], [data-ponder-panel-source-lyrics-file], [data-ponder="lyric-file-dialog"]` | src/components/ponder/surfaces/panel/sidePanel.surface.tsx（side-panel） | `panel-source-tab-where`<br>`panel-source-tab-contents`<br>`panel-source-tab-export` |
| `pinned-commands` | `ponder.targets.pinnedCommands` | basics | `src/components/ponder/targets/settings/pinnedCommands.target.ts` | `[data-settings-row="pinnedCommandSlots"]` | src/components/ponder/surfaces/settings/commandSettings.surface.tsx（pinned-commands-settings） | `pinned-commands-slots`<br>`pinned-commands-vs-recent` |
| `player-bar` | `ponder.targets.playerBar` | playback | `src/components/ponder/targets/player/playerBar.target.ts` | `[data-ponder="player-bar"]` | src/components/ponder/surfaces/player/playerBar.surface.tsx（player-bar）<br>src/components/ponder/surfaces/settings/controlBarSettings.surface.tsx（bottom-ui-settings、picker）<br>src/components/ponder/surfaces/command/commandWindow.surface.tsx（queue、volume） | `player-bar-basics`<br>`player-bar-height`<br>`player-bar-slots`<br>`player-bar-shuffle`<br>`player-bar-volume` |
| `player-page` | `ponder.targets.playerPage` | playback | `src/components/ponder/targets/player/playerPage.target.ts` | 沒有懸停入口（頁面級，或只從全部教程進入） | src/components/ponder/surfaces/player/playerPage.surface.tsx（player-page） | `player-page-layout`<br>`player-page-open-palette`<br>`player-page-run-commands`<br>`player-page-shuffle` |
| `ponder-basics` | `ponder.targets.ponderBasics` | basics | `src/components/ponder/targets/basics/ponderBasics.target.ts` | 沒有懸停入口（頁面級，或只從全部教程進入） | src/components/ponder/surfaces/basics/onboarding.surface.tsx（ponder-onboarding）<br>src/components/ponder/surfaces/settings/settingsPage.surface.tsx（settings-page） | `help-page-ponder`<br>`help-page-whole-page`<br>`help-page-hint-settings` |
| `queue-command-surface` | `ponder.targets.queueCommandSurface` | playback | `src/components/ponder/targets/command/queueCommandSurface.target.ts` | `[data-testid="command-palette-queue-view"]` | src/components/ponder/surfaces/command/queueCommand.surface.tsx（queue-command） | `queue-command-facets`<br>`queue-command-batch` |
| `queue-settings` | `ponder.targets.queueSettings` | playback | `src/components/ponder/targets/settings/queueSettings.target.ts` | `[data-settings-row="queueDefaultBehavior"]` | src/components/ponder/surfaces/settings/playbackSettings.surface.tsx（queue-settings） | `queue-settings-behavior` |
| `queue-shuffle` | `ponder.targets.queueShuffle` | playback | `src/components/ponder/targets/player/queueShuffle.target.ts` | 沒有懸停入口（頁面級，或只從全部教程進入） | src/components/ponder/surfaces/player/playerBar.surface.tsx（player-bar）<br>src/components/ponder/surfaces/command/commandWindow.surface.tsx（queue）<br>src/components/ponder/surfaces/player/playerPage.surface.tsx（player-page）<br>src/components/ponder/surfaces/panel/sidePanel.surface.tsx（side-panel）<br>src/components/ponder/surfaces/settings/commandSettings.surface.tsx（pinned-commands-settings） | `queue-shuffle-no-mode`<br>`queue-shuffle-command`<br>`queue-shuffle-slot`<br>`queue-shuffle-panel`<br>`queue-shuffle-pinned` |
| `replay-gain-settings` | `ponder.targets.replayGainSettings` | playback | `src/components/ponder/targets/settings/replayGainSettings.target.ts` | `[data-settings-row="replayGainSettings"]` | src/components/ponder/surfaces/settings/playbackSettings.surface.tsx（replay-gain-settings） | `replay-gain-modes`<br>`replay-gain-mirrored` |
| `settings-page` | `ponder.targets.settingsPage` | basics | `src/components/ponder/targets/settings/settingsPage.target.ts` | 沒有懸停入口（頁面級，或只從全部教程進入） | src/components/ponder/surfaces/settings/settingsPage.surface.tsx（settings-page）<br>src/components/ponder/surfaces/command/commandWindow.surface.tsx（palette） | `settings-page-overview`<br>`settings-page-direct-navigation` |
| `side-panel` | `ponder.targets.sidePanel` | playback | `src/components/ponder/targets/panel/sidePanel.target.ts` | `[data-testid="unified-panel-surface"]` | src/components/ponder/surfaces/panel/sidePanel.surface.tsx（side-panel） | `side-panel-structure`<br>`side-panel-tabs` |
| `sign-in` | `ponder.targets.signIn` | basics | `src/components/ponder/targets/basics/signIn.target.ts` | `[data-testid="online-provider-switcher"], [data-ponder="sign-in"]` | src/components/ponder/surfaces/basics/signIn.surface.tsx（sign-in） | `sign-in-entries`<br>`sign-in-window`<br>`sign-in-account` |
| `theme-park` | `ponder.targets.themePark` | appearance | `src/components/ponder/targets/studio/themePark.target.ts` | `[data-ponder="theme-park"]` | src/components/ponder/surfaces/studio/themePark.surface.tsx（theme-park） | `theme-park-target`<br>`theme-park-colors`<br>`theme-park-saving` |
| `theme-settings` | `ponder.targets.themeSettings` | appearance | `src/components/ponder/targets/settings/themeSettings.target.ts` | `[data-settings-anchor="themePresets"]` | src/components/ponder/surfaces/settings/settingsSections.surface.tsx（theme-settings） | `theme-settings-presets`<br>`theme-settings-source`<br>`theme-settings-auto` |
| `transition-settings` | `ponder.targets.transitionSettings` | appearance | `src/components/ponder/targets/settings/transitionSettings.target.ts` | `[data-settings-anchor="transitionSettings"]` | src/components/ponder/surfaces/settings/playbackSettings.surface.tsx（transition-settings） | `transition-settings-enable`<br>`transition-settings-fallback` |
| `vis-playground` | `ponder.targets.visPlayground` | appearance | `src/components/ponder/targets/studio/visPlayground.target.ts` | `[data-ponder="vis-playground"]` | src/components/ponder/surfaces/studio/visPlayground.surface.tsx（vis-playground） | `vis-playground-layout`<br>`vis-playground-hotspots`<br>`vis-playground-common`<br>`vis-playground-visuals`<br>`vis-playground-subtitle` |

## 3. Ponder 文案原表

下面是當前 zh-TW.ts 中 ponder 物件的完整內容。這裡的 key 與原始碼保持一致，目標 / 場景的具體對應關係見第 2 節；如果要批次改稿，直接在這段裡搜尋 key 最方便。

```ts
  "ponder": {
    "openPage": "思索當前頁面",
    "componentsOnPage": "本頁可單獨思索的元件",
    "navigation": {
      "title": "思索 · 全部教程",
      "all": "全部教程",
      "unseen": "未看過",
      "search": "搜索教程",
      "empty": "沒有匹配的教程",
      "seen": "已看過"
    },
    "summaries": {
      "bravais_seam": "牆中間那道縫：三檔開合、首頁的頁籤與工具格、過濾和搜尋的區別。",
      "queue_shuffle": "Folia 沒有隨機播放模式，而是打亂佇列；以及打亂佇列的四個入口。",
      "audio_equalizer": "十段均衡和效果鏈；拖動推子會改寫自定義槽。",
      "vis_playground": "預覽上的三塊隱藏點選區。",
      "lyric_style": "每種樣式的專屬設定、莫奈部件的隱藏、背景搭配和通用副字幕。",
      "theme_park": "配色編輯視窗，以及儲存條件。",
      "custom_shortcut_settings": "Alt + 字母，以及可選命令範圍。",
      "pinned_commands": "固定按鈕和最近使用列表不是一回事。",
      "replay_gain_settings": "和來源頁上那個三選一是同一個值。",
      "import_export_settings": "只匯出外觀，匯入前會確認。",
      "command_palette": "搜出來、帶引數、冒號進執行模式。",
      "folia_desktop": "桌布模式、系統托盤和遙控視窗。",
      "folia_shortcuts": "K、P、B、G 四個組合分別通往哪。",
      "folia_transport": "系統媒體鍵在後臺直接可用，應用裡還有 Space 和 {{mod}}+←/→。",
      "grid3d_card_style": "首頁海報牆用純圖片封面還是拍立得卡片。",
      "grid_action_button": "右下角按鈕：點選開列表，左滑做第二個動作。",
      "grid_page": "海報牆怎麼組織，怎麼移動、開啟和搜尋。",
      "grid_view_card_settings": "網格卡片的封面形狀，以及離中心越遠衰減多少。",
      "grid_view_edit_mode": "進去之後卡片會變，以及改名什麼時候才算數。",
      "grid_view_page": "集合頁的結構、拖動與鍵盤移動、篩選。",
      "help_page": "思索、命令面板、常用操作示例和官方文件。",
      "lattice_chrome": "展開的海報底下那條控制，中間兩顆和底欄共用。",
      "lattice_page": "把整條播放佇列鋪成一面海報牆。",
      "bravais_wall": "無限牆怎麼拖、翻牌換層、認出磁貼的種類、聚焦卡，以及透光與進 Lattice。",
      "lattice_style_settings": "暗角，以及層層解鎖的海報疊色。",
      "local_folder_actions": "重掃、整理歌曲資訊，以及那顆會刪東西的紅按鈕。",
      "local_grid_controls": "切換本地資料夾、專輯、藝術家與歌單，並匯入或刷新曲庫。",
      "online_collection_actions": "當前線上或伺服器集合可執行的操作。",
      "local_grid_map_page": "本地曲庫地圖、批次選擇，以及對所含曲目的操作。",
      "local_grid_map_directory_tree": "選擇整個目錄子樹、僅直屬曲目，並維護匯入根目錄。",
      "local_metadata_match": "三重條件才出現的那顆鉛筆。",
      "local_track_sorting": "只有本地資料夾能排序，選擇跨會話保留。",
      "lyrics_animation_settings": "設定裡換歌詞樣式的入口在哪，點開是什麼。",
      "panel_account_tab": "當前來源的登入、預設音質和同步。",
      "panel_controls_tab": "音量，迴圈、智慧過渡、音訊效果器三格，以及歌詞樣式和背景兩行。",
      "panel_cover_actions": "封面頁上喜歡、加入歌單、回到來處、首頁和設定這一行。",
      "panel_cover_tab": "當前這首歌的歌名、歌手、專輯，點一下能做什麼。",
      "panel_queue_tab": "佇列列表：行內動作、打亂、鋪成海報牆。",
      "queue_command_surface": "@ 收窄範圍，-- 對篩出來的那些整批下手。",
      "transition_settings": "淡化還是自動混音，以及為什麼選了可能沒生效。",
      "local_library_watch": "監視列表裡那個警告圖示意味著什麼。",
      "queue_settings": "「加入播放佇列」到底加到哪兒，全應用一起變。",
      "lyrics_settings": "自動擇優會蓋掉手動選的來源，兩個偏移量會相加。",
      "grid_palette_hotkey": "網格頁上按 S 是開啟命令視窗還是進篩選框。",
      "panel_slide": "那顆按鈕還能往左滑，開啟的是命令視窗。",
      "panel_source_tab": "跟著來源走的那一頁：歌詞來源、時間軸偏移、音訊增益。",
      "lyric_export": "把本機快取的歌詞批次導成 .fia 和增強型 LRC，打成一個 zip。",
      "player_bar": "整條膠囊上有什麼，以及右邊那兩個可換的位置。",
      "player_page": "播放頁上有什麼、各在哪，以及隨機播放怎麼做。",
      "ponder_basics": "懸停出提示、長按 G、整頁 Ctrl+G，以及怎麼把提示關掉。",
      "settings_page": "設定怎麼分組，以及從命令視窗直接跳過去。",
      "side_panel": "面板分幾段、怎麼換頁。",
      "theme_settings": "預設、自定義配色從哪來，以及配色什麼時候自己變。",
      "sign_in": "主頁的登入按鈕和右下角那一枚開的是同一個視窗。",
      "lyric_match": "給一首歌手動挑一份歌詞：換來源、搜尋、先看再儲存。"
    },
    "categories": {
      "basics": "上手",
      "playback": "播放與控制",
      "browsing": "瀏覽與曲庫",
      "appearance": "外觀與樣式",
      "desktop": "桌面端"
    },
    "noComponentsOnPage": "本頁暫時沒有單獨的元件教程。",
    "onboarding": {
      "title": "認識思索模式",
      "description": "按住 Ctrl + G，等進度走滿，開啟當前頁面介紹。",
      "touchDescription": "現在點下面的按鈕，開啟當前頁面的介紹。",
      "shortcut": "按住 Ctrl + G",
      "required": "完成一次頁面思索後才能繼續。"
    },
    "allChaptersDone": "全部章節都看完了。",
    "nextChapter": "下一章",
    "nextChapterAuto": "即將進入下一章",
    "title": "思索",
    "hintCapsulePage": "思索本頁",
    "hintCapsuleHold": "進入思索",
    "sceneCounter": "{{current}} / {{total}}",
    "playPause": "播放或暫停",
    "replay": "從頭重播",
    "seekKeyframe": "跳到第 {{index}} 個關鍵幀",
    "prevKeyframe": "上一關鍵幀",
    "nextKeyframe": "下一關鍵幀",
    "legend": {
      "keyframe": "關鍵幀",
      "chapter": "章節",
      "pause": "暫停",
      "exit": "退出"
    },
    "actions": {
      "openAudioEqualizer": "開啟音訊效果",
      "openCustomShortcut": "開啟自定義快捷鍵",
      "openPinnedCommands": "開啟快捷命令",
      "openReplayGain": "開啟 ReplayGain 模式",
      "openImportExport": "開啟備份與匯入",
      "openBottomUiSettings": "開啟控制欄設定",
      "openLyricsAnimation": "開啟歌詞動畫設定",
      "openLyricStyleSettings": "開啟歌詞樣式設定",
      "openBackgroundSettings": "開啟背景設定",
      "openSubtitleSettings": "開啟字幕設定",
      "openThemePresets": "開啟主題設定",
      "openSlotPicker": "去挑按鈕",
      "openDocs": "開啟文件",
      "openPonderHints": "去設定裡調",
      "openWallpaperMode": "開啟桌布模式設定",
      "openTraySettings": "開啟桌面視窗行為",
      "openTransitionSettings": "開啟過渡設定",
      "openLibraryWatch": "開啟資料夾監視",
      "openQueueSettings": "開啟播放行為設定",
      "openLyricsSettings": "開啟歌詞設定",
      "openGridPaletteHotkey": "去改這個開關",
      "openGridActionButton": "去改滑動目標",
      "openGrid3dCardStyle": "開啟歌單卡片樣式",
      "openGridViewCard": "開啟網格卡片設定",
      "openBravaisSettings": "開啟 Bravais 牆面設定",
      "openLatticeSettings": "開啟播放頁檢視設定"
    },
    "anchors": {
      "bravaisSeam": {
        "collectionPage": "集合頁",
        "strip": "完整資訊條",
        "crumbs": "返回與麵包屑",
        "title": "標題區域",
        "about": "說明",
        "actions": "播放與收藏",
        "list": "列表",
        "more": "⋯ 更多",
        "menuFold": "摺疊資訊條",
        "spine": "書脊",
        "spineTitle": "豎排標題",
        "edgeTab": "側邊標籤",
        "panel": "列表面板",
        "hoverRow": "懸停的一行",
        "linkedTile": "牆上同一首",
        "homePage": "首頁",
        "homeSeam": "首頁窄縫",
        "tabs": "一級頁籤",
        "tabLocal": "本地",
        "sections": "二級切換",
        "shortcuts": "直達入口",
        "account": "帳戶入口",
        "tools": "工具格",
        "searchTool": "搜尋線上平臺",
        "homeMore": "⋯",
        "menuPopup": "⋯ 選單",
        "stageRow": "舞台",
        "filter": "過濾輸入位",
        "wall": "牆",
        "searchSeam": "搜索",
        "searchBox": "搜索框",
        "toolsButton": "牆面工具",
        "toolsPanel": "工具面板",
        "toolsQuick": "一次性動作",
        "toolsVolume": "音量",
        "toolsAppearance": "牆面外觀"
      },
      "audioEqualizer": {
        "panel": "音訊效果器",
        "enable": "總開關",
        "presets": "內建預設",
        "customSlots": "自定義 1 / 自定義 2",
        "reset": "清空這個槽",
        "bands": "十段推子",
        "bandFader": "其中一根",
        "effects": "效果鏈",
        "noiseBadge": "會加噪"
      },
      "lyricStyle": {
        "panel": "歌詞樣式",
        "preview": "即時預覽",
        "settingsPanel": "設定欄",
        "tabs": "四頁",
        "rows": "當前樣式的設定",
        "rowTwo": "第二行",
        "rowFive": "第五行",
        "subtitle": "通用副字幕",
        "monetDescription": "歌曲描述",
        "monetHanger": "拖拽調整按鈕",
        "monetAudio": "音訊圖案",
        "backgroundPictures": "背景型別",
        "subtitleFont": "字幕字型"
      },
      "visPlayground": {
        "sectionReset": "預設",
        "rows": "這一頁的控制元件",
        "rowOne": "第一行",
        "rowTwo": "第二行",
        "rowThree": "第三行",
        "rowFour": "第四行",
        "rowFive": "第五行",
        "panel": "歌詞樣式",
        "header": "標題欄",
        "preview": "即時預覽",
        "hotspotBackground": "背景那一塊",
        "hotspotVisualizer": "歌詞動畫那一塊",
        "hotspotSubtitle": "字幕那一塊",
        "pause": "暫停預覽",
        "settingsPanel": "設定欄",
        "tabs": "四頁",
        "tabCommon": "通用",
        "shelf": "樣式",
        "backgroundPictures": "背景型別",
        "subtitleFont": "字幕字型"
      },
      "themePark": {
        "panel": "Theme Park",
        "header": "標題欄",
        "targetToggle": "在編輯哪一份",
        "reset": "重置",
        "save": "保存",
        "preview": "即時預覽",
        "editorPanel": "編輯欄",
        "tabs": "四頁",
        "tabDetails": "資訊那一頁",
        "modeToggle": "亮 / 暗",
        "colorRows": "四種顏色",
        "picker": "取色器",
        "hex": "HEX",
        "recommended": "推荐色"
      },
      "customShortcut": {
        "panel": "設定 · 自定義快捷鍵",
        "capAlt": "Alt（固定）",
        "capKey": "您按的那顆字母",
        "clear": "清除",
        "command": "要執行的命令",
        "commandList": "在哪兒都成立的命令",
        "rejection": "被退回的原因"
      },
      "pinnedCommands": {
        "panel": "設定 · 快捷命令",
        "slotFirst": "槽位 1",
        "slotSecond": "槽位 2",
        "slotThird": "槽位 3",
        "palette": "命令窗口",
        "paletteList": "會隨使用重排的列表",
        "pinnedRow": "固定的那三顆"
      },
      "replayGain": {
        "panel": "設定 · ReplayGain 模式",
        "modeOff": "關閉",
        "modeTrack": "按單曲",
        "modeAlbum": "按專輯",
        "panelTab": "控制面板 · 來源頁",
        "panelSummary": "這首歌的增益標籤",
        "panelModes": "同樣那三個模式"
      },
      "importExport": {
        "panel": "設定 · 備份與匯入",
        "copy": "這一組做什麼",
        "themeChips": "帶哪個主題",
        "textarea": "配置文本",
        "exportButtons": "複製出去",
        "importButton": "匯入",
        "dialog": "確認匯入",
        "dialogGroups": "按組列出的改動",
        "dialogDerived": "您沒挑、卻會被改掉的"
      },
      "pages": {
        "grid": "海報牆",
        "gridView": "集合網格",
        "player": "播放器",
        "lattice": "Lattice",
        "help": "幫助",
        "settings": "設定",
        "commandPalette": "命令面板"
      },
      "playerPage": {
        "lyrics": "歌詞與視覺化",
        "bar": "底部控制條",
        "toggle": "側邊手柄",
        "track": "隱藏的滑軌",
        "panel": "控制面板",
        "palette": "命令窗口"
      },
      "commandPalette": {
        "input": "輸入行",
        "results": "結果列表",
        "firstResult": "當前結果"
      },
      "latticeChrome": {
        "card": "展開的海報",
        "chrome": "播放控制條",
        "play": "播放 / 暫停",
        "prev": "上一首",
        "slotPrimary": "第一個槽位",
        "slotSecondary": "第二個槽位",
        "next": "下一首",
        "time": "時間",
        "openPlayer": "回到播放頁",
        "progress": "進度條",
        "bottomBar": "底部控制條"
      },
      "bravaisWall": {
        "page": "Bravais 牆",
        "wall": "磁貼牆",
        "seam": "資訊條",
        "seamTab": "另一個頁籤",
        "song": "歌曲",
        "collection": "集合",
        "artist": "歌手",
        "special": "特殊集合",
        "fm": "私人 FM",
        "origin": "被點的集合",
        "focusSong": "一首歌",
        "block": "它所在的那一塊",
        "focusCard": "聚焦卡",
        "focusPlay": "立即播放",
        "focusQueue": "加入佇列",
        "focusEnter": "進入播放檢視",
        "window": "窗",
        "tools": "牆面工具",
        "toolsPanel": "工具面板",
        "toolsLattice": "前往 Lattice",
        "toolsLook": "透光"
      },
      "transition": {
        "panel": "設定 · 過渡",
        "enable": "過渡總開關",
        "crossfade": "Folia Crossfade",
        "automix": "Folia Automix",
        "badge": "執行狀態",
        "detail": "當前模式的引數",
        "notice": "缺條件時的提示"
      },
      "libraryWatch": {
        "panel": "設定 · 本地資料夾監視",
        "enable": "自動掃描",
        "roots": "監視中的資料夾",
        "recheck": "重新檢查資料夾"
      },
      "queueSettings": {
        "panel": "設定 · 播放行為",
        "append": "追加到末尾",
        "next": "追加到下一首"
      },
      "lyricsSource": {
        "panel": "設定 · 歌詞",
        "autoBest": "自動使用最佳歌詞",
        "priorityLocal": "本地優先",
        "priorityOnline": "線上優先",
        "globalOffset": "全域性時間偏移"
      },
      "gridHotkey": {
        "panel": "設定 · 海報牆",
        "toggle": "海報牆上用 S 鍵開啟命令視窗"
      },
      "lyricExport": {
        "panel": "匯出歌詞快取",
        "card": "匯出選項",
        "scope": "匯出範圍",
        "formats": "匯出格式",
        "names": "文件命名",
        "run": "開始匯出"
      },
      "queueCommand": {
        "panel": "佇列視窗",
        "input": "輸入行",
        "suggestions": "歌手 / 專輯建議",
        "rows": "匹配到的歌曲",
        "preview": "批次操作預覽"
      },
      "desktop": {
        "page": "桌面",
        "mainWindow": "主窗口",
        "trayIcon": "托盤圖示",
        "trayMenu": "托盤選單",
        "remoteWindow": "遙控視窗"
      },
      "onboarding": {
        "page": "一頁介面",
        "component": "指標停著的那個元件",
        "capsule": "懸停提示",
        "touchBulb": "觸屏上的思索按鈕"
      },
      "gridActionButton": {
        "page": "集合頁",
        "button": "右下角那顆按鈕",
        "track": "隱藏的滑軌",
        "list": "曲目列表",
        "slideTarget": "本頁篩選"
      },
      "gridViewCards": {
        "page": "集合頁網格",
        "cards": "歌曲卡片",
        "card": "當前卡片",
        "title": "歌名",
        "pencil": "手動匹配",
        "actions": "播放與加入佇列",
        "remove": "移除"
      },
      "localFolderActions": {
        "panel": "來源專屬動作",
        "playAll": "全部播放",
        "reimport": "重新匯入",
        "organize": "整理歌曲信息",
        "remove": "從曲庫移除"
      },
      "localGridControls": {
        "panel": "本地曲庫控制區",
        "tabs": "本地集合型別",
        "folders": "資料夾",
        "playlists": "本地歌單",
        "imports": "匯入檔案",
        "refresh": "刷新曲庫",
        "playlistImport": "匯入歌單"
      },
      "onlineCollectionActions": {
        "panel": "線上集合操作",
        "playAll": "全部播放",
        "addQueue": "加入佇列",
        "addPlaylist": "加入歌單",
        "providerAction": "來源專屬操作",
        "destructiveAction": "刪除或移除"
      },
      "localGridMap": {
        "page": "本地集合地圖",
        "back": "返回 Grid3D",
        "title": "批次選擇面板開關",
        "cards": "本地集合",
        "panel": "批次選擇面板",
        "tree": "目錄樹",
        "row": "目錄及其子目錄",
        "checkbox": "選擇狀態",
        "expand": "展開目錄",
        "rootActions": "根目錄維護操作",
        "actions": "操作所選曲目"
      },
      "localTrackList": {
        "panel": "曲目列表",
        "direction": "升序 / 降序",
        "sortMenu": "排序方式",
        "menu": "排序選單"
      },
      "grid3dCardStyle": {
        "panel": "設定 · 歌單卡片樣式",
        "image": "純圖片封面",
        "card": "拍立得卡片"
      },
      "gridViewCard": {
        "panel": "設定 · 網格卡片",
        "fullBleed": "全畫幅封面",
        "square": "正方形卡片",
        "minScale": "卡片最小尺寸",
        "minOpacity": "卡片最小透明度",
        "reset": "恢復預設衰減"
      },
      "latticeStyle": {
        "panel": "設定 · 播放頁 · 檢視",
        "vignette": "邊緣暗角",
        "tint": "海報聚焦疊色",
        "customColor": "強制使用自定義顏色",
        "picker": "取色器",
        "intensity": "疊色強度"
      },
      "lyricsAnimation": {
        "panel": "設定 · 歌詞動畫",
        "entry": "歌詞動畫樣式",
      },
      "themeSettings": {
        "panel": "設定 · 主題",
        "themePark": "開啟 Theme Park",
        "presetDefault": "內建預設",
        "presetCustom": "自定義配色",
        "source": "主題生成來源",
        "followSystem": "明暗模式",
        "preferCustom": "優先使用自定義主題",
        "autoSwitch": "主題自動切換"
      },
      "sidePanel": {
        "queueShuffle": "打亂佇列",
        "modeRow": "歌詞樣式那一行",
        "modeName": "中間那顆按鈕",
        "modeList": "全部樣式",
        "modeListFooter": "更多設定",
        "fmMode": "電臺模式",
        "fmTransport": "上一首 / 播放 / 下一首",
        "panel": "控制面板",
        "cover": "當前封面",
        "tabs": "標籤頁",
        "body": "當前標籤頁內容",
        "sourceInfo": "來源資訊",
        "sourceGain": "音訊增益",
        "sourceLyrics": "歌詞",
        "sourceOffset": "時間軸偏移",
        "sourceLyricsFile": "匯入 / 匯出歌詞",
        "sourceFileDialog": "歌詞檔案視窗",
        "coverSettings": "開啟設定",
        "coverHome": "回到首頁",
        "coverPlaylist": "加入歌單",
        "credits": "歌名、歌手、專輯",
        "header": "這首歌",
        "coverActions": "這一行動作",
        "coverLike": "喜歡",
        "coverSource": "播放自",
        "fmDiscard": "丟棄",
        "fmLike": "喜歡"
      },
      "playerBar": {
        "play": "播放 / 暫停",
        "title": "曲目標題",
        "progress": "進度條",
        "primarySlot": "第一個槽位",
        "secondarySlot": "第二個槽位",
        "bar": "底部控制條",
        "slots": "兩個槽位",
        "bottomUiSettings": "設定 · 控制欄",
        "picker": "設定裡的選擇器",
        "queue": "播放佇列",
        "volumeSurface": "音量面板"
      },
      "panelSlide": {
        "toggle": "面板開關",
        "track": "隱藏的滑軌",
        "threshold": "觸發線",
        "palette": "命令面板"
      },
      "grid": {
        "help": "Folia 與幫助入口",
        "tabs": "內容來源頁籤",
        "search": "歌曲搜索",
        "map": "全部集合地圖",
        "sourceActions": "來源專屬操作",
        "shelf": "3D 海報軌道",
        "focusedCard": "當前海報",
        "focusedCopy": "當前集合資訊"
      },
      "lattice": {
        "back": "返回",
        "wall": "播放佇列海報牆",
        "poster": "佇列海報",
        "expanded": "展開的歌曲",
        "chrome": "播放控制",
        "tools": "Lattice 工具",
        "toolsPanel": "工具面板"
      },
      "gridView": {
        "back": "返回上一級",
        "title": "集合標題與資訊開關",
        "cards": "蜂窩歌曲網格",
        "card": "當前歌曲卡片",
        "info": "集合資訊與批次操作",
        "filter": "本頁篩選"
      },
      "signIn": {
        "page": "主頁",
        "homeButton": "登入",
        "pill": "切換線上音樂平臺",
        "window": "登入視窗",
        "platforms": "平台",
        "tile": "二維碼",
        "steps": "步驟",
        "account": "帳號",
        "actions": "切換與退出",
        "signedInRow": "已登入的平臺"
      },
      "lyricMatch": {
        "window": "匹配歌詞",
        "header": "正在匹配的歌",
        "sources": "歌詞來源",
        "search": "搜索",
        "results": "搜尋結果",
        "chosen": "選中的這一條",
        "lyrics": "歌詞預覽",
        "save": "保存",
        "switches": "封面、後設資料、歌詞",
        "noMatch": "不使用線上資料"
      }
    },
    "targets": {
      "bravaisSeam": "Bravais 資訊條",
      "queueShuffle": "隨機播放在哪",
      "audioEqualizer": "音訊效果器視窗",
      "visPlayground": "歌詞樣式視窗",
      "lyricStyle": "歌詞樣式",
      "themePark": "Theme Park",
      "customShortcutSettings": "自定義快捷鍵",
      "pinnedCommands": "快捷命令",
      "replayGainSettings": "音訊增益（ReplayGain）",
      "importExportSettings": "備份與匯入",
      "playerBar": "底部控制條",
      "panelSlide": "側邊面板開關",
      "gridPage": "海報牆頁面",
      "gridViewPage": "集合網格頁面",
      "playerPage": "播放器頁面",
      "commandPalette": "命令窗口",
      "latticeChrome": "展開海報的播放控制",
      "lyricsAnimationSettings": "歌詞動畫設定",
      "themeSettings": "主題與歌曲主題",
      "sidePanel": "右側控制面板",
      "gridActionButton": "海報牆操作按鈕",
      "gridViewEditMode": "集合頁編輯模式",
      "localFolderActions": "本地集合的操作",
      "localMetadataMatch": "手動匹配歌曲資訊",
      "localTrackSorting": "本地曲目排序",
      "localGridControls": "本地曲庫分類與匯入",
      "onlineCollectionActions": "線上集合操作",
      "localGridMapPage": "本地 GridMap",
      "localGridMapDirectoryTree": "GridMap 目錄樹",
      "grid3dCardStyle": "歌單卡片樣式",
      "gridViewCardSettings": "網格卡片設定",
      "latticeStyleSettings": "拼貼牆外觀",
      "panelCoverActions": "封面下面那一行按鈕",
      "panelCoverTab": "面板 · 封面頁",
      "panelSourceTab": "面板 · 來源頁",
      "lyricExport": "歌詞匯出",
      "panelControlsTab": "面板 · 控制頁",
      "panelQueueTab": "面板 · 播放列表頁",
      "panelAccountTab": "面板 · 帳戶頁",
      "latticePage": "Lattice 頁面",
      "bravaisWall": "Bravais 牆",
      "helpPage": "認識 Folia",
      "ponderBasics": "思索怎麼用",
      "foliaTransport": "播放控制與媒體鍵",
      "foliaShortcuts": "常用快捷鍵",
      "foliaDesktop": "桌面端獨有功能",
      "queueCommandSurface": "佇列視窗",
      "transitionSettings": "過渡與自動混音",
      "localLibraryWatch": "本地資料夾監視",
      "queueSettings": "加入佇列的預設行為",
      "lyricsSettings": "歌詞來源與偏移",
      "gridPaletteHotkey": "網格上的 S 鍵",
      "settingsPage": "設定頁面",
      "signIn": "登入線上音樂平臺",
      "lyricMatch": "匹配歌詞視窗"
    },
    "scenes": {
      "bravaisSeamLevels": "三檔：完整、書脊、摺疊",
      "bravaisSeamCollection": "集合與歌手頁的資訊條",
      "bravaisSeamHomeNavigation": "首頁：頁籤、二級切換與直達",
      "bravaisSeamHomeDock": "帳戶入口與工具格",
      "bravaisSeamFilter": "過濾當前頁，和搜尋不是一回事",
      "bravaisSeamTools": "右下角的牆面工具",
      "queueShuffleNoMode": "沒有隨機模式，只有打亂佇列",
      "queueShuffleCommand": "用命令打亂",
      "queueShuffleSlot": "放進控制條按鈕",
      "queueShufflePanel": "佇列面板上的按鈕",
      "queueShufflePinned": "固定在命令窗口底部",
      "visPlaygroundCommon": "四頁各管什麼，以及「通用」裡有什麼",
      "visPlaygroundVisuals": "樣式與背景",
      "visPlaygroundSubtitle": "字幕",
      "lyricStylePerStyle": "每種樣式有自己的設定",
      "lyricStyleMonet": "莫奈：隱藏右側部件",
      "lyricStyleCombine": "背景和歌詞樣式各選各的",
      "lyricStyleSubtitle": "通用底部副字幕",
      "sidePanelControlsModeList": "全部樣式藏在中間那顆按鈕後面",
      "sidePanelQueueRadio": "私人 FM 下這一格是電臺",
      "audioEqualizerPresets": "總開關、預設，和您自己的兩個槽",
      "audioEqualizerSilentWrite": "拖一下就覆寫一個槽",
      "audioEqualizerEffects": "底下那條效果鏈",
      "visPlaygroundLayout": "左邊是真的在跑的預覽",
      "visPlaygroundHotspots": "三塊您看不見的區域",
      "visPlaygroundSections": "右欄那四頁",
      "themeParkTarget": "您在編輯哪一份主題",
      "themeParkColors": "亮和暗是兩份配色",
      "themeParkSaving": "儲存為什麼按不動",
      "customShortcutKey": "Alt 是印死的，您挑的是字母",
      "customShortcutCommand": "這份列表為什麼更短",
      "pinnedCommandsSlots": "三個槽位",
      "pinnedCommandsVsRecent": "固定不等於「最近用過」",
      "replayGainModes": "三個模式",
      "replayGainMirrored": "同一個值，兩處入口",
      "importExportScope": "它到底帶走了什麼",
      "importExportExport": "匯出",
      "importExportConfirm": "匯入會先問過您",
      "gridPageOverview": "海報牆如何組織",
      "gridPageNavigation": "移動、開啟與搜尋",
      "gridPageStructure": "頁頭的每個入口",
      "gridPageTabs": "切換來源與專屬操作",
      "gridPageCards": "移動焦點並開啟集合",
      "gridPageMap": "用地圖總覽全部集合",
      "gridPageSearch": "搜尋歌曲而不是篩選海報",
      "gridPageKeyboard": "Grid3D 的全部頁面快捷鍵",
      "gridViewPageOverview": "進入一個集合以後",
      "gridViewPageActions": "操作歌曲卡片",
      "gridViewPageStructure": "集合頁的完整結構",
      "gridViewPageNavigation": "拖動與鍵盤移動",
      "gridViewPageInfo": "集合信息和批量操作",
      "gridViewPageFilter": "篩選當前集合",
      "gridViewPageActivate": "開啟或播放卡片",
      "playerPageLayout": "頁面上有什麼、各在哪",
      "playerPageOpenPalette": "叫出命令窗口",
      "playerPageRunCommands": "在命令窗口裡執行",
      "playerPageShuffle": "常見問題：怎麼隨機播放",
      "commandPaletteSearch": "搜出來，回車執行",
      "commandPaletteArgument": "給命令帶引數",
      "commandPaletteExecuteMode": "冒號進執行模式",
      "latticeChromeLayout": "這條控制條上有什麼",
      "latticeChromeSharedSlots": "中間兩個和底欄是同一份",
      "latticeChromeBottomBar": "卡片看不見時底欄頂上來",
      "sidePanelCoverTab": "封面頁",
      "sidePanelControlsTab": "控制頁",
      "sidePanelQueueTab": "播放列表頁",
      "sidePanelAccountTab": "帳戶頁",
      "lyricsAnimationEntry": "換歌詞動畫在哪兒換",
      "themeSettingsPresets": "預設與自定義",
      "themeSettingsSource": "配色從哪來",
      "themeSettingsAuto": "配色什麼時候自己變",
      "gridActionButtonList": "點一下開曲目列表",
      "gridActionButtonSlide": "往左滑是第二個動作",
      "gridViewEditModeCards": "進去之後卡片變成什麼樣",
      "gridViewEditModeRename": "改名什麼時候才算數",
      "localFolderActionsList": "這一列有什麼取決於您開啟的是什麼",
      "localFolderActionsMaintenance": "重掃與整理歌曲資訊",
      "localFolderActionsDelete": "紅色那顆會刪東西",
      "localMetadataMatchReveal": "三重條件才出現的一顆鉛筆",
      "localTrackSortingFields": "只有本地資料夾能排序",
      "localGridControlsSources": "資料夾、專輯、藝術家與本地歌單",
      "localGridControlsMaintenance": "匯入與重新整理本地曲庫",
      "onlineCollectionActionsCommon": "線上集合共用的操作",
      "onlineCollectionActionsProvider": "操作取決於當前來源",
      "localGridMapStructure": "本地集合地圖",
      "localGridMapBatch": "選擇集合並操作其中曲目",
      "localGridMapFilter": "篩選與返回",
      "localGridMapDirectoryHierarchy": "目錄層級",
      "localGridMapDirectorySelection": "選擇子樹或僅直屬曲目",
      "grid3dCardStyleOptions": "兩種卡片長什麼樣",
      "gridViewCardCover": "封面怎麼佔這張卡",
      "gridViewCardFalloff": "離中心越遠，衰減到多少",
      "latticeStyleTint": "暗角與海報疊色",
      "latticeStyleCustomColor": "換成一個固定顏色",
      "panelSourceTabWhere": "這一格什麼時候才在",
      "panelSourceTabContents": "歌詞、時間軸與增益",
      "panelSourceTabExport": "匯入與匯出歌詞檔案",
      "lyricExportScope": "匯出哪些、哪一份",
      "lyricExportFormats": "兩種格式與檔名",
      "panelCoverActionsReveal": "這首歌的三個動作",
      "panelCoverActionsRight": "右端：首頁和設定",
      "sidePanelStructure": "面板裡有什麼",
      "sidePanelTabs": "換標籤頁",
      "latticePageOverview": "Lattice 如何組織",
      "latticePageStructure": "佇列牆、返回與工具",
      "latticePageNavigation": "在無限牆上移動焦點",
      "latticePagePoster": "展開海報並控制播放",
      "latticePageTools": "定位、佇列與燈光",
      "latticePageKeyboard": "Lattice 的完整鍵盤操作",
      "bravaisWallStructure": "一面牆，一道縫",
      "bravaisWallPan": "拖動與滾輪",
      "bravaisWallTiles": "認出磁貼的種類",
      "bravaisWallOpen": "翻牌換層",
      "bravaisWallFocus": "聚焦卡",
      "bravaisWallLook": "透光與 Lattice",
      "helpPageOverview": "思索複雜操作和元件",
      "helpPageCommandPalette": "命令面板",
      "helpPageCommandExamples": "常用操作示例",
      "foliaDesktopWallpaper": "桌布模式",
      "foliaDesktopTray": "系統托盤",
      "foliaDesktopRemote": "遙控視窗",
      "transitionSettingsEnable": "總開關與兩種模式",
      "transitionSettingsFallback": "選了不等於在跑",
      "localLibraryWatchRoots": "監視列表與失效的那一行",
      "queueSettingsBehavior": "加到末尾還是加到下一首",
      "lyricsSettingsSource": "歌詞從哪來",
      "lyricsSettingsOffset": "兩個偏移量",
      "gridPaletteHotkeyOwner": "網格上的 S 歸誰",
      "queueCommandFacets": "@ 把範圍收窄",
      "queueCommandBatch": "-- 對篩出來的全部下手",
      "helpPagePonder": "您已經在思索裡了",
      "helpPageWholePage": "整頁的教程，以及觸屏怎麼辦",
      "helpPageTransport": "不用切回來也能控制播放",
      "helpPageShortcuts": "四個最常用的快捷鍵",
      "helpPageDocs": "官方文件",
      "helpPageHintSettings": "看夠了就把提示關掉",
      "settingsPageOverview": "設定按用途分組",
      "settingsPageDirectNavigation": "從命令直接跳轉",
      "playerBarBasics": "這條膠囊上有什麼",
      "playerBarHeight": "整條的高度可以改",
      "playerBarSlots": "右邊兩個位置可以換",
      "playerBarShuffle": "隨機只洗一次牌",
      "playerBarVolume": "音量在命令面板里",
      "panelSlideToPalette": "滑動開啟命令面板",
      "panelSlideEdgeHotspot": "從邊緣喚出手柄",
      "panelSlideKeyboard": "用鍵盤開啟",
      "signInEntries": "兩個入口",
      "signInWindow": "選平臺，再登入",
      "signInAccount": "登入之後",
      "lyricMatchSearch": "換來源，重新搜",
      "lyricMatchPick": "挑一條，先看歌詞",
      "lyricMatchLocal": "本地歌曲多出來的三個開關"
    },
    "captions": {
      "bravaisSeam": {
        "levelsIntro": "資訊條是牆中間裂開的那道縫，這一層的標題、說明和操作都在裡面。它有三檔：完整、書脊、摺疊。",
        "levelsSpine": "點標題區域（引號連同豎排大標題）收成窄窄的書脊，兩邊的牆跟著合攏；在書脊上點豎排標題，又展開回完整資訊條。",
        "levelsFold": "要整條讓開，點「⋯ 更多」的最後一項「摺疊資訊條」。書脊頂上那顆向中間合攏的圖示也是摺疊。",
        "levelsHidden": "摺疊之後牆合成一整面，側邊只留一枚豎排標籤，寫著這一層的標題。點它回到摺疊前那一檔。",
        "levelsGlobal": "檔位是全域性的：收起之後再進別的歌單，資訊條照樣收著。視窗窄於 900px 時預設是書脊；三檔在命令面板裡也各有一條命令。",
        "collectionCrumbs": "最上面是 ‹ 返回和麵包屑：書庫 › 歌手 › 專輯……點哪一項就退回哪一層，中間層多了會折成「…」。下面那道下劃線是當前頁過濾。",
        "collectionAbout": "大標題下面是這一層的說明：歌單簡介、專輯介紹。歌手頁這一塊是頭像、名字和簡介，排得像書勒口上的作者簡介。正文長了會截斷，點一下展開。",
        "collectionActions": "播放全部、加入佇列，行尾的星標是收藏（能收藏的集合才有）。歌手頁上這兩顆只管熱門歌曲。",
        "collectionList": "「列表」把資訊條加寬成歌曲列表，麵包屑多出一級「列表」。懸停一行，牆上同一首的磁貼跟著亮起；單擊轉到它，雙擊播放。返回先關列表。",
        "homeTabs": "首頁的資訊條是一道窄縫：最上面是「書庫」和摺疊，下面豎排著一級頁籤——歌單、電臺、專輯、本地、Navidrome。",
        "homeFlip": "換頁籤時整條資訊條翻一次，牆也整面換成那一頁的內容。鍵盤上 F6 / Shift + F6 輪換頁籤。",
        "homeSections": "本地和 Navidrome 多一列二級切換（資料夾、專輯、藝術家、歌單……）。只有選中的那項豎著寫出名字，其餘只留圖示，懸停看全名。切換隻換牆上的內容，不進新的一層。",
        "homeShortcuts": "下面那幾列豎排小字是直達入口：我喜歡的音樂、私人 FM、全部歌曲……點它和點牆上那張卡一樣，私人 FM 直接開播。地方不夠時，它們挪進「⋯」。",
        "dockAccount": "工具格正上方是帳戶入口：登入了是頭像和暱稱，沒登入時是「連線線上平臺」。點它開啟登入視窗，換平臺、登入、退出都在裡面。",
        "dockTools": "最底下四格：搜尋線上平臺、設定、佇列拼貼（進入 Lattice）和「⋯」。",
        "dockMenu": "其余的都在「⋯」裡：這一頁籤的項在前（過濾當前頁、目錄、管理隱藏、匯入……），分隔線之後是「回到播放頁」這類去處。",
        "dockStage": "開著舞臺模式時，工具格最上面多一整行「舞臺」，點它開啟舞臺播放器。",
        "filterType": "想在這面牆裡找東西，直接在牆上打字：資訊條裡冒出一道過濾輸入位，牆收成以資訊條為中心、只剩匹配項的一小片。",
        "filterKeys": "過濾不聯網，只收窄眼前這面牆。Esc 有詞先清空，再按一次結束輸入；↓ 或 Enter 把焦點交給牆上第一張。",
        "filterSearch": "放大鏡才是搜尋線上平臺（首頁上也可以按 /）：整條資訊條換成帶框的搜尋框，提交之後去搜索頁看結果。",
        "toolsQuick": "右下角那顆是牆面工具。頂上一排圖示是一次性動作：定位正在播放、打亂佇列、為當前歌曲生成主題、播放佇列、前往 Lattice、前往播放頁；指標停在圖示上能看到名字和快捷鍵。",
        "toolsVolume": "中間是音量，和播放條上的是同一份；點左邊的圖示靜音。",
        "toolsAppearance": "最下面是牆面外觀：透光在三檔之間輪換，還有海報疊色和開燈 / 關燈。向左滑這顆按鈕，直接開啟命令面板。"
      },
      "queueShuffle": {
        "noMode": "Folia 不提供傳統的隨機播放模式，迴圈按鈕也不會切到隨機。想隨機聽，就打亂當前佇列。",
        "once": "打亂是一次操作：當前佇列原地洗一次牌，之後按新順序播放。想換個順序，再打亂一次。",
        "command": "最快的是命令：命令視窗關著、焦點不在輸入框時按冒號進入執行模式，再按 r。也可以在命令窗口裡搜「打亂佇列」。",
        "slot": "常用的話，在設定 · 播放頁的「進度條右側按鈕」裡選「隨機佇列」，控制條上就多一顆打亂按鈕。",
        "panel": "右側控制面板的佇列頁，頂部最右那顆按鈕也會打亂佇列。",
        "pinSlot": "在設定 · 快捷操作的「快捷命令」裡，把「打亂佇列」放進任意一個槽位。",
        "pinRow": "它會一直顯示在命令視窗底部，開啟視窗點一下就行。"
      },
      "audioEqualizer": {
        "enable": "控制頁「音訊效果器」那一格開啟這個視窗。右上角這顆開關管整條處理鏈；關閉後設定保留，但不再生效。",
        "presets": "這一排前六個是內建預設。每一個同時帶著一條均衡曲線和一整套效果鏈，所以點一下是兩樣一起換。它們不可編輯。",
        "slots": "同一排裡緊跟著的兩顆是您自己的：自定義 1 和自定義 2，各存著一條曲線加一套鏈。",
        "bands": "「頻段增益」是十根豎推子，左端 31 Hz 到右端 16 kHz，每根 ±12 dB；一條曲線連著十個把手。",
        "silent": "內建預設不可編輯；拖動推子會切到一個自定義槽並寫入新值：正選著某個自定義槽就寫進它，否則寫進「自定義 1」。重要設定請先切到「自定義 2」。",
        "reset": "清空當前自定義槽，恢復平直曲線和中性效果。內建預設不能編輯，所以選中時按鈕是灰的。",
        "effects": "「效果鏈」在頻段之後處理，一共九項：低頻截止、高頻截止、飽和失真、位元降質、抖晃、黑膠噪聲、立體聲寬度、空間混響、動態壓縮。它們和推子寫進同一個自定義槽。",
        "noise": "名字旁邊帶「噪聲」徽章的兩項（位元降質、黑膠噪聲）自己會加入噪聲；徽章不代表它當前已經開啟。"
      },
      "lyricStyle": {
        "perStyleOwn": "每種歌詞樣式都有一組專屬設定，只對這個樣式生效。右邊這一頁就是當前樣式的那一組。",
        "perStyleSwitch": "換一種樣式，預覽和這一頁設定一起整頁換掉。不同樣式的設定互不相通；舊樣式調好的值會保留，換回去時還在。",
        "perStyleWhere": "在控制頁點歌詞樣式那一行中間，彈出的那一格圖底部的「更多設定」會直接開啟這一頁；也可以用下方按鈕。",
        "monetIntro": "莫奈樣式：左邊歌詞，右邊肖像。最常見的問題是右邊這幾樣東西怎麼關。它們都在莫奈自己的設定裡。",
        "monetDescription": "左下的文字是歌曲描述。關閉「顯示歌曲描述」即可隱藏。",
        "monetHanger": "肖像上方的圓鈕是拖拽調整按鈕，用來挪動肖像。位置調好後，在「拖拽調整按鈕」裡把它隱藏。",
        "monetAudio": "肖像下方是音訊圖案。在「音訊圖案」裡可以隱藏它，「頻譜樣式」可以在柱狀和線條之間切換。",
        "monetBare": "三項都關掉後，畫面只剩歌詞和肖像。這些開關只屬於莫奈，換到別的樣式時不會出現。",
        "combineTwo": "背景和歌詞樣式是兩個獨立的選擇。控制頁裡它們是上下兩行：「歌詞樣式」和「背景型別」，各切各的。",
        "combineBackground": "只換背景：歌詞樣式不動。背景自己的引數在歌詞樣式視窗的「背景」頁。",
        "combineStyle": "再只換歌詞樣式：剛選的背景留著。任意背景都能配任意歌詞樣式；只有「靜止」樣式不渲染背景。",
        "subtitleShared": "多數歌詞樣式在底部共用這一條副字幕。莫奈、時計和靜止把翻譯排進自己的版面，不用這一條。",
        "subtitleContent": "它的設定在歌詞樣式視窗的「字幕」頁，對所有使用它的樣式一起生效。第二行選擇顯示翻譯、羅馬音、羅馬音加翻譯兩行，或不顯示。",
        "subtitleBlur": "關閉「非翻譯歌詞新增模糊效果」，副字幕就不再模糊。",
        "subtitleFont": "關閉「字幕繼承歌詞字型」後，可以給字幕單獨設定字型和字重；「字幕縮放」單獨調整字號，隨時可用。"
      },
      "visPlayground": {
        "preview": "歌詞樣式視窗：左邊是即時預覽，右邊是設定欄。預覽用的是真實渲染器，改動馬上顯示。",
        "pause": "預覽右上角那顆按鈕把畫面停在當前這一幀，再點一下繼續。調那種只閃一下的效果時用得上，也讓預覽在您讀字的時候不再吃算力。",
        "invisible": "預覽上有三塊隱藏點選區，沒有邊框、底色或標籤。",
        "three": "指標掃過去它們才顯形：頂上一條是背景，中間一大塊是歌詞動畫，底下一條是字幕。",
        "jumps": "點其中一塊，右邊設定欄就跳到對應那一頁。這是這一屏裡最快的走法 —— 指著畫面上您想改的那部分，而不是去讀標籤的名字。",
        "four": "設定欄一共四頁：歌詞動畫、背景、通用、字幕。熱區指向的就是其中三頁，所以標籤和畫面是同一份清單的兩個入口。",
        "common": "只有一個例外：「通用」沒有自己的熱區，因為它不是畫面的一部分 —— 它裝的是作用於整屏的那些。那一頁只能從這排標籤進。",
        "fonts": "「通用」設定歌詞字型、字號和字重。字重預設自動，也可手動指定。",
        "previewText": "第一行挑的是預覽唱什麼。想看看這套字撐不撐得住長句、或者別的文字系統，換一段示例比等一首真歌放到那兒要快。",
        "sectionReset": "標籤那一行右端的「預設」只退當前這一頁。它不是整個視窗的復位 —— 您在別的頁上調過的東西不會被它帶走。",
        "animation": "歌詞樣式在預覽下面這一架圖裡選，點一張就換。樣式比一章能講完的多，值得您自己翻一遍，所以這裡不把清單念一遍。",
        "perMode": "「歌詞動畫」頁是當前樣式自己的引數；換樣式，這一頁也跟著換。",
        "background": "「背景」頁是同一套做法：先在這一格圖裡挑背景，再調這個背景。它和歌詞樣式是兩層，各挑各的，任意組合都成立。",
        "subtitleContent": "字幕第二行可選：翻譯、羅馬音、羅馬音在上翻譯在下的兩行，或不顯示。莫奈、時計和靜止選兩行時只顯示翻譯。",
        "subtitleLegibility": "下面三行管字幕看不看得清：「字幕透明度」「字幕背景」，以及「非翻譯歌詞新增模糊效果」。",
        "subtitleFont": "字幕預設跟隨歌詞字型。關閉後，字幕自己的字型和字重設定才會出現；「字幕縮放」一直都在。"
      },
      "themePark": {
        "which": "標題旁邊這一對切換當前編輯的主題：這首歌的 AI 主題，或您儲存的自定義主題。兩邊草稿互不影響，儲存只作用於當前選中的那一份。",
        "reset": "重置丟掉的是您這一次改的東西，把草稿退回剛開啟時的樣子。它不碰已經儲存下來的那一份。",
        "twoSides": "亮色和暗色分別儲存。切換這一項後，下面的顏色、取色器和 HEX 輸入框都會跟著切換。",
        "fourColors": "每面有背景、主文本、強調色和輔助色四種顏色。點一格，它就進到下方的取色器；取色器頂上那行字寫著這種顏色用在哪裡。",
        "recommended": "最底下「推薦色」那排圓色塊裡，有幾枚是從當前封面算出來的，其餘是這套主題自己的顏色。點一枚直接填進正在選中的那一種。",
        "blocked": "儲存有時是灰的，而您正看著的這一頁上沒有任何地方說明原因。原因是主題要有名字，而且亮暗兩面都要有，才存得下去。",
        "nameLivesHere": "主題名稱和描述在「資訊」頁；名稱沒填時，這個標籤旁邊有一個小圓點。儲存按鈕點不了，先去那裡填寫名稱。",
        "applies": "儲存自定義主題後，應用會立即切換到它。"
      },
      "customShortcut": {
        "alt": "左邊固定為 Alt，右邊錄入字母。只支援 Alt + 字母。",
        "capture": "點第二顆鍵帽開始錄入，下次按下的字母會繫結。修飾鍵忽略，按 Esc 取消。",
        "taken": "已被佔用的字母不能繫結，紅字會說明原因。S、Ctrl+K 和其他命令的快捷鍵都算佔用。",
        "clear": "錄上之後鍵帽旁邊會多一顆小小的 ✕，按它就把繫結清掉；在您重新錄一顆之前，這條快捷鍵什麼都不執行。",
        "filtered": "下拉框只列出可在所有頁面使用的命令；依賴特定頁面或面板的命令不會出現。",
        "goesQuiet": "快捷鍵執行時還會再次檢查條件。命令失效或按鍵被佔用時，它不會改做別的事，只會失效。"
      },
      "pinnedCommands": {
        "slots": "三個下拉槽按順序顯示在命令視窗下方，預設是上一首、下一首和佇列。",
        "unique": "同一命令只能放一個槽位；空槽保留空位，三個都空時整排隱藏。",
        "where": "這三個下拉配出來的東西長在這兒：命令視窗下面一排三顆固定按鈕，位置永遠不變。點一下就執行，不用打字也不用翻。",
        "recent": "上面的列表和固定按鈕是兩套機制。列表按最近使用情況重排，固定按鈕始終保持原位。",
        "empty": "所以兩者各管各的用處：列表應付您臨時要用的東西，那三顆應付您希望每次都在同一個位置的東西。"
      },
      "replayGain": {
        "off": "關閉後不使用檔案裡的 ReplayGain 標籤，每首歌按原始音量播放。",
        "trackAlbum": "按單曲會讓不同歌曲的響度更接近；按專輯會保留專輯內部的強弱變化。兩種模式都只改播放音量，不改檔案。",
        "sameValue": "控制面板來源頁的三個按鈕與這裡共用同一個 ReplayGain 設定，改一處會同步另一處。",
        "summary": "來源頁還會顯示這首歌自帶的單曲和專輯增益值；沒有標籤時寫著「未檢測到 ReplayGain」。"
      },
      "importExport": {
        "scope": "匯出外觀設定：主題、歌詞動畫、渲染引數、字幕、字型、背景和卡片。",
        "notBackup": "它只備份外觀：主題、歌詞動畫、渲染引數、字幕、字型、背景和卡片。歌單、曲庫、播放設定、快捷鍵和帳號不在裡面。",
        "themeChoice": "匯出前選擇是否帶主題：AI 主題、自定義主題，或不包含主題。只想分享視覺設定時選「不包含主題」。",
        "clipboard": "兩個按鈕都是複製：一個複製短碼，一個複製可讀 JSON。兩者都是完整配置。",
        "paste": "匯入走的是同一個框的反方向：把別人那串碼粘進來，右邊那顆匯入就亮了。",
        "plan": "匯入前會按組列出變更，並顯示修改前後的值。每一項都可以單獨取消。",
        "derived": "有些改動不會寫在配置裡，但會隨匯入發生：例如切到自定義主題、刪除已上傳字型。它們不能單獨取消，只能取消對應的主改動。"
      },
      "onboarding": {
        "overviewCtrlG": "第一步：在任何頁面按下 Ctrl + G，就能開啟這一頁的思索。",
        "overviewWholePage": "思索會一步一步講解當前頁面：上面有什麼，各在哪裡，可以怎麼操作。您現在看的就是一段思索。",
        "overviewHover": "第二步：有些按鈕和元件比較複雜。把指標停在上面，旁邊會出現思索提示。",
        "overviewHold": "第三步：看到提示后，按住 G 不放。進度走滿後，會開啟這個元件的思索；提前鬆手則取消。",
        "overviewSettings": "不需要這些提示時，可以在設定中關閉。點下方按鈕可直接開啟設定。",
        "overviewCommandPalette": "在任何界面，按 Ctrl + K 撥出命令面板。命令面板是應用的主要操作方式。使用命令面板可以在任何頁面進行常用功能調整。",
        "overviewExampleVolume": "例如在任何地方調節音量。",
        "overviewExampleQueue": "或者拉起佇列搜尋。",
        "overviewExampleFilter": "或者直接對當前歌單進行二次檢索，然後送入播放佇列。",
        "overviewDocs": "更多功能和說明，請檢視官方文件站點了解。",
        "here": "這是當前頁面的思索教程，不是影片。進度條可拖，方向鍵切換關鍵幀，Space 暫停，Esc 退出。",
        "hover": "懸停在按鈕或元件上會出現提示。按住 G，進度走滿後開啟對應教程。",
        "hold": "按住不放，進度走滿後開啟教程；提前鬆手會取消。",
        "wholePage": "不想找元件也行：在任意頁面上按住 Ctrl + G，開啟的是整頁的教程 —— 這一頁上有什麼、各在哪、能怎麼操作。",
        "touchBulb": "觸屏沒有懸停，所以用右上角燈泡開啟本頁教程。它出現幾秒後會收起，點右上角可再次喚出。滑鼠看不到它是正常的。",
        "mediaKeys": "Windows 用 SMTC，Linux 用 MPRIS；系統媒體鍵和媒體浮窗都可控制或顯示當前歌曲。",
        "inAppTransport": "Space 播放/暫停，{{mod}} + ←/→ 切歌；播放頁 ←/→ 快退或快進 5 秒。更多操作用命令窗口。",
        "shortcutK": "{{mod}} + K 開啟命令視窗，功能和設定都可直接搜尋。",
        "shortcutP": "{{mod}} + P 開啟播放佇列；輸入行可篩選，也支援 @artist: 等條件。",
        "shortcutB": "{{mod}} + B 開啟 Lattice；已在 Lattice 時返回。",
        "shortcutG": "Ctrl + G 就是剛才那一下：開啟當前頁面的思索教程。任何時候迷路了，先按它。",
        "hintSettings": "可在設定 · 通用關閉思索提示，或只提示未看過的區域。下方按鈕可直接開啟設定。",
        "docs": "這四章只是入門。命令、快捷鍵、線上來源、本地曲庫、視覺化和主題見文件站。"
      },
      "pages": {
        "grid": "這是瀏覽用的海報牆：搜尋和歌單導航在卡片上方，選中一張卡片就會進入它的歌曲列表。",
        "gridNavigation": "滾動、滑動或用方向鍵在卡片間移動，然後選中當前卡片進入其中。",
        "gridSearch": "網格處於當前頁面時直接輸入文字即可篩選本頁內容；按 Esc 關閉篩選。",
        "gridHelp": "左側齒輪開啟幫助頁；有新版本時，更新提示也會出現在這裡。Help 內仍可開啟版本更新說明和本頁 Ponder。",
        "gridTabs": "中間頁籤切換歌單、電臺、專輯、本地庫、Navidrome 與 Stage。Lattice 圖示只在已有播放佇列時出現。",
        "gridSearchBox": "右側是跨當前來源的歌曲搜尋。輸入後按 Enter 會進入搜尋工作臺；它不會篩選下方的集合海報。",
        "gridTabResult": "切換頁籤後，下方 3D 軌道會換成該來源的集合，並記住各來源最後聚焦的位置。",
        "gridSourceActions": "這一組只在當前來源需要時出現，例如本地庫的匯入、重新整理和播放列表匯入，或伺服器庫的重新載入。",
        "gridCardMove": "拖動、滾輪或左右方向鍵移動軌道。點非中央海報只會把它移到中央，不會立刻開啟。",
        "gridCardOpen": "再次點選中央海報，或按 Enter，才進入集合 GridView；底部文字始終描述當前中央海報。",
        "gridMap": "點頂部「全部」開啟 GridMap 查看所有集合；{{mod}} + F 或直接輸入可篩選集合。",
        "gridSearchResult": "提交右上角搜尋後會開啟獨立搜尋工作臺，結果按歌曲列出，可播放、開啟藝人/專輯或加入佇列。",
        "gridCardKeys": "← / → 切換中央海報，Enter 開啟當前集合；滾輪和水平拖動執行同樣的焦點移動。",
        "gridPageKeys": "Tab / Shift + Tab 切換頁籤；{{mod}} + K 命令；{{mod}} + B 進 Lattice（需有佇列）；Ctrl + G 本頁 Ponder。",
        "gridView": "集合網格展示剛才開啟的卡片所包含的歌曲、專輯或藝人。返回時會回到上一級，並保留原來的位置。",
        "gridViewActions": "選中卡片可以播放或繼續進入。頁面操作區還會按集合能力提供全部播放、加入佇列、編輯等動作。",
        "gridViewBack": "左上角返回按鈕退出當前集合，並清理這次進入使用的導航記錄。Esc 在沒有更內層狀態時也會返回。",
        "gridViewTitle": "中央標題顯示集合名稱和說明。有資訊面板的集合可點選標題，展開或收起左側詳情。",
        "gridViewCards": "歌曲以可拖動的蜂窩網格鋪開；這不是規則行列列表，卡片位置會圍繞當前焦點重新組織。",
        "gridViewPan": "在空白處拖動整片蜂窩網格；觸控式螢幕同樣可拖。卡片內的按鈕和藝人/專輯連結不會誤觸發平移。",
        "gridViewFocus": "方向鍵按空間方向尋找相鄰卡片並把它帶入焦點；當前焦點也會被記住，返回後不會跳回開頭。",
        "gridViewInfo": "點選標題開啟資訊面板：封面、建立者和說明在上方，全部播放、加入佇列以及編輯、重掃、匯出等來源專屬動作在下方。",
        "gridViewFilter": "{{mod}} + F 或直接輸入開啟篩選；--play 播放結果，--add 加入佇列；Esc 清空並關閉。",
        "gridViewActivate": "點卡片只會把它移到中央；播放用卡片上的播放鍵，旁邊是加入佇列。編輯模式下改為右上角的移除按鈕。",
        "gridViewKeys": "Enter 啟用當前卡片；Esc 依次關閉內層狀態、清除焦點，最後返回上一級。",
        "playerLayout": "播放頁全屏顯示歌詞和視覺化；入口只有底部控制條、右側手柄和展開後的面板。",
        "playerLyrics": "中間這塊是歌詞與視覺化。它不是控制元件：點它等於點背景，只切換控制條的顯隱，不會暫停。",
        "playerBarWhere": "控制條浮在螢幕底部正中，不貼邊。左端是播放/暫停，中間是歌名和進度條，右端兩個位置放什麼由您決定。",
        "playerToggleWhere": "側邊手柄貼在螢幕右緣，底邊和控制條對齊。它是一顆圓按鈕，按一下展開右側控制面板。",
        "playerPanelWhere": "面板從手柄上方展開，貼著右側。開啟時是這首歌的封面頁，最底下一排是封面、控制、播放列表、帳戶等標籤頁。",
        "playerPaletteSlide": "手柄背後還藏著一條向左的滑軌。按住手柄往左拖，越過判定線再鬆手，開啟的是命令視窗，不是面板。",
        "playerPaletteOpened": "命令視窗從螢幕上方落下，水平居中。Folia 把「找功能」這件事全部收在這裡。",
        "playerPaletteOtherWays": "{{mod}} + K 可隨時開啟命令視窗。播放頁焦點不在輸入框時，按 S 也可以；觸屏先點右緣喚出手柄。",
        "playerCommandFilter": "視窗開著就直接打字，它按名字、別名和關鍵詞一起篩。↑↓ 選，Enter 執行 —— 不必先想清楚這條命令歸在哪一類。",
        "playerCommandArgument": "需要引數的命令不會立刻跑。打完命令名按空格，它收成輸入行裡的一枚標籤，游標留在後面等您補引數，補完再 Enter。",
        "playerExecuteCloseFirst": "執行模式要在命令視窗關閉時進入。先按 Esc 關掉視窗：視窗開著時按冒號，只會把冒號打進輸入框。",
        "playerExecuteMode": "回到播放頁，焦點不在輸入框時按冒號，命令視窗會直接以執行模式開啟。進入後按 r/v/o/h 執行命令。",
        "playerShuffleNoSwitch": "Folia 沒有常駐的隨機播放開關；它是一次操作，按下後會打亂當前佇列。",
        "playerShuffleHow": "播放頁按冒號進入執行模式，再按 r 打亂佇列；再次執行可換順序。",
        "playerShuffleSlot": "如果您常用它，把「隨機佇列」放進控制條右邊那兩個位置之一，以後按一下就行。",
        "lattice": "Lattice 把整條播放佇列鋪成一面海報牆。您可以在牆上移動檢視佇列，並選中海報來操作那首歌。從探索頁開啟時，鋪開的是探索頁的專輯、歌單、歌手和歌曲。",
        "latticeWall": "Lattice 將佇列鋪成不規則海報牆，同一首歌可重複出現；當前歌曲顯示編號和狀態。",
        "latticeBack": "左上角返回；{{mod}} + B 關閉 Lattice。Esc 先收起展開內容或清除焦點，再按一次返回。",
        "latticePan": "在牆面拖動或滾輪平移相機，海報會隨視口動態出現；拖動結束後的慣性不會改變播放佇列順序。",
        "latticeFocusKeys": "方向鍵從視口中央選擇最近海報，再按空間方向移動焦點，並自動平移相機讓目標可見。",
        "latticePosterOpen": "點選或按 Enter 展開海報。當前歌曲展開後顯示同步歌詞；其他歌曲展開後顯示標題與播放入口，佇列本身不會被重排。",
        "latticeChrome": "展開海報顯示播放、額外槽位、時間、進度和返回 Player；觸屏點海報，鍵盤按 Space 顯示或隱藏控制條。",
        "latticeTools": "右下角工具和資料庫牆是同一套：頂上一排圖示是聚焦當前歌曲、打亂佇列、生成主題、播放佇列、回到主頁和前往播放頁，下面是音量、切歌時自動跟隨、燈光開關與快捷鍵說明；向左滑這個按鈕會開啟命令面板。",
        "latticeLights": "燈光關閉後海報退暗，只保留必要層次；這是顯示設定，不會暫停播放或修改佇列。",
        "latticePosterKeys": "收起時 Enter/Space 展開；展開後 Enter 播放/暫停，Space 顯示控制，Esc 收起。",
        "latticePageKeys": ": + C 當前歌曲；{{mod}} + P 佇列；{{mod}} + B 返回；{{mod}} + K 命令；方向鍵移動。",
        "help": "Folia 分開處理瀏覽、播放、命令和設定。Ctrl+G 說明當前頁面，有特殊操作的元件也有獨立教程。",
        "helpCommands": "{{mod}} + K 可以搜尋全部命令和設定。對於藏得較深的選項，直接搜名稱通常比記住它在哪一級更快。",
        "helpOperatingModel": "網格選歌，Player 或 Lattice 播放；底部控制條負責播放，幫助和設定覆蓋當前頁面。",
        "settings": "左側按介面、音樂、應用和高階分組列出類別；右側顯示當前類別裡的具體設定。",
        "settingsDirectNavigation": "不必逐層翻找：在命令面板搜尋設定名稱，Folia 會直接開啟對應分組並滾到準確位置。"
      },
      "playerBar": {
        "basicsAutoExpand": "暫停且不在首頁時，控制條會自動展開。恢復播放或回到首頁後，它會收起。",
        "basicsIntro": "播放控制只有這一條膠囊；上一首、下一首、隨機、迴圈和音量都不常駐。",
        "basicsPlay": "整條上唯一永遠在的按鈕是播放 / 暫停。寬屏時它在最左端；窄到一行放不下時，它落到第二行正中，兩個槽位分列兩側。",
        "basicsTitle": "懸停歌名，兩側會顯示上一首和下一首；點箭頭切歌。",
        "basicsProgress": "進度條就地拖動或點選跳轉。點膠囊其他任何地方不是暫停，而是進入播放頁；在 Lattice 上則是把視野拉回當前這首。",
        "basicsSlots": "剩下的功能都歸右邊這兩個位置。十個動作裡您挑兩個放上去，別的一律不在條上 —— 這就是這裡沒有一排固定按鈕的原因。",
        "basicsCollapsed": "移開指標，整條收回成一根進度條。您平時看到的是這個形態，需要控制時靠近它就會展開。",
        "heightIntro": "這條控制條離螢幕底邊有多遠是可以改的，各頁面的歌曲卡片和側邊面板會跟著一起動。",
        "heightSettings": "入口在設定 → 播放頁 → 控制欄。滑桿調整高度，「在播放頁拖動調整」允許直接拖動控制條；命令視窗也能開啟同一設定。",
        "heightDrag": "進了拖動調整之後，按住膠囊任意位置上下拖。鬆手即生效，而且會被記住。",
        "slotsIntro": "進度條右邊這兩個按鈕不是固定的，兩個位置各自獨立。",
        "slotsWhere": "在設定裡挑：迴圈、隨機、喜愛、佇列、音量、睡眠定時等十個動作裡任選，選完立刻生效。",
        "shuffleIntro": "這個隨機和別處的不一樣 —— 它不是一個開著就一直生效的模式。",
        "shuffleOnce": "按一下，Folia 把當前佇列原地洗一次牌，洗完這個順序就定下來了。想換個順序就再按一次。",
        "volumeIntro": "底部控制條上沒有常駐的音量滑塊。",
        "volumeOpens": "按這裡開啟的是命令面板裡的音量面板，不是就地彈一個小滑塊。"
      },
      "commandPalette": {
        "type": "命令是搜出來的，不是翻出來的。視窗一開就打字，它按名字、別名和關鍵詞一起篩；記不住全名，記得一半也找得到。",
        "run": "↑↓ 在結果裡移動，Enter 執行當前這條。最近用過的會排在前面，常用的那幾條越用越靠上。",
        "pill": "需要引數的命令：輸入命令名後按空格，命令會收成標籤，繼續輸入引數。",
        "flags": "帶標誌的命令在您輸入 -- 時會把自己的選項列出來。不必記有哪些標誌，輸入兩個減號就是在問它。",
        "executeEnter": "視窗關閉且焦點不在輸入框時，按冒號進入執行模式；視窗開啟時，冒號只輸入到查詢框。",
        "executeKeys": "進去之後一個鍵就是一條命令：r 打亂佇列、v 音量、o 設定、h 幫助。這些鍵互不構成字首，所以按完立即執行。"
      },
      "latticeChrome": {
        "intro": "在牆上展開一張海報，它底部會長出一條播放控制。這條只屬於展開的那張卡，收起來就沒有了。",
        "playAndSeek": "最左邊是播放 / 暫停：這張卡不是當前歌曲時，按它是從這首開始播。底下那條進度條可以直接拖動跳轉。",
        "openPlayer": "右端那個斜箭頭回到播放頁。海報上的其它位置是選中和展開，只有這裡會離開 Lattice。",
        "ends": "中間四個按鈕，兩端固定是上一首和下一首 —— 這兩個位置不可配置。",
        "sharedSlots": "中間那兩個不是另一套按鈕，就是底部控制條右邊那兩個槽位的同一份：同一個動作、同一個圖示、同一套可用性判斷。",
        "swap": "所以在設定裡把底欄的槽位換掉，這裡也跟著變 —— 不需要、也沒有第二個地方再配一遍。",
        "onlyWhenVisible": "這條控制條只在展開的海報上。海報沒展開，或者展開的那張被滾出了視口，它就不在螢幕上。",
        "barShows": "這時候底部控制條會自己頂上來：正在播的那首海報一離開視口，它就出現；滾回去看得見了，它又收起。播放控制不會真的消失。"
      },
      "bravaisWall": {
        "intro": "Bravais 把資料庫鋪成一面牆：歌單、專輯、歌手和歌曲都是牆上的磁貼。開啟、返回、過濾都不翻頁，只是給牆上的位置換內容。",
        "seam": "中間裂開的那道縫是資訊條，頁籤、標題、過濾和各種操作都在裡面，它另有一篇教程。",
        "entrance": "換首頁頁籤、換來源，或者從別處回到資料庫時，整面牆先抬起退場，再從左上角一波一波落回新內容。",
        "pan": "按住牆面拖動，鬆手後會順著速度再滑一段；橫著拖時，縫跟著牆一起走。首頁和普通開啟的集合是無限牆，內容不夠就迴圈鋪開，往哪邊都拖不到頭。",
        "wheel": "滑鼠滾輪也是平移：每一格平滑地滑過去，連著滾會疊成一段；按住 Shift 滾是橫向。觸控板不做平滑，直接跟手。",
        "finite": "在資訊條裡過濾時，牆會收成有限牆：結果不再迴圈重複，拖到盡頭就停住。清空過濾後，牆再翻回無限牆。",
        "song": "歌曲是滿版海報，左上角是它的序號。",
        "collection": "專輯、歌單和資料夾的右下角露出一疊錯開的頁邊，標籤寫成「種類 · 曲目數」，點開是一張曲目表。頁邊可以在設定裡關掉。",
        "artist": "歌手是雙色調人像，名字更大，沒有副標題。",
        "artistHover": "指標停上去，或者鍵盤焦點落到它上面時，人像會恢復原來的顏色。",
        "special": "我喜歡的音樂、私人 FM、全部歌曲這類特殊卡片，標籤換成強調色底，前面加一個小圖示。私人 FM 是電臺，點了直接開始播放，不會開啟新的一層。",
        "open": "點一張集合不會跳到新頁面：被點的那張原地變成新層的第 1 首（集合封面通常就是第一首的封面），其餘位置從它開始，一圈圈翻成新內容。",
        "openSeam": "縫不會合上，裡面的內容翻成這個集合的資訊條。",
        "back": "返回時（資訊條裡的 ‹、Esc 或瀏覽器後退），牆從縫開始往兩邊翻回上一層，鍵盤焦點落回當初點的那張。",
        "expand": "點一首歌不會馬上播放，它會在原地展開成一張大卡。讓位只發生在它所在的那一塊裡，塊外的磁貼一動不動。",
        "queue": "「加入佇列」把這首加進播放佇列，之後顯示「✓ 已在佇列」。",
        "play": "播放鍵才會開始播放。播放之後去哪裡，由設定裡的「播放後進入的檢視」決定：視覺化播放頁、Lattice，或者留在原處。",
        "current": "正在播放的那張卡上，播放鍵變成暫停 / 繼續，旁邊多出一個「進入」按鈕，去播放頁或 Lattice。",
        "keep": "從播放頁或 Lattice 回來，或者返回到這一層時，正在播放的那首會自己重新展開。按 Esc 或點空白牆面收起之後，就不再保持。",
        "keyboard": "用鍵盤也行：方向鍵移動焦點，Enter 展開，再按一次 Enter 播放，Shift + Enter 加入佇列，Esc 逐級收起。",
        "tools": "右下角是牆面工具：頂上一排是一次性的動作，中間是音量，下面是牆面外觀。",
        "windows": "「透光」在三檔之間輪換。部分透明時，每一塊裡固定有幾格是窗，透出下面的視覺化。內容不會被窗蓋住，只是跳過窗位往後排。",
        "clear": "全透明時，所有磁貼都是窗，只留下標題；展開的聚焦卡照常顯示封面。",
        "solid": "再點一次回到實色。實色和 Lattice 一致：牆完全蓋住播放頁，視覺化也不在後臺渲染。",
        "lattice": "頂上的「Lattice」（{{mod}} + B）把整面牆換成播放佇列：縫合上、窗關上，磁貼從起點向外翻成 Lattice 的海報。回來時反過來，正在播放的那首隨縫張開一起展開。"
      },
      "sidePanel": {
        "controlsSteppers": "這兩行選的是歌詞樣式和背景型別。兩端那對箭頭一次只換到相鄰的一個 —— 十來個樣式排著，這麼翻要翻很久。",
        "controlsModeList": "點中間那一塊，彈出一格圖，直接點想要的那一張。",
        "controlsModeListFooter": "這一格圖最底下那一條不是又一張圖 ——「更多設定」開啟的是這一行對應的完整設定，調參就在那兒。",
        "queueRadio": "私人 FM 播放時，這一頁會變成電臺面板，不再顯示佇列。",
        "queueRadioMode": "頂上那顆按鈕寫的是您現在在哪個電臺模式；點它開啟的是命令窗口裡的模式選擇器，和命令面板給的是同一個。",
        "queueRadioActions": "這一行兩端是丟棄和喜歡。丟棄後服務不會再播放這首，電臺會繼續下一首。",
        "cover": "面板開啟時是封面頁：這首歌的大封面，下面是歌名、歌手和專輯，再下面一行是它的幾個動作。",
        "tabs": "最底下一排是標籤頁：封面、控制、播放列表、帳戶；這首歌有來源資訊時，封面後面多一個來源頁，就是這裡的第二格。裝了帶頁面的模組，後面還會多出它的頁。",
        "body": "換到別的頁，頂上那首歌收成一行，點它回到封面頁；中間是這一頁的內容。內容有多高面板就有多高，標籤那一排一直在底邊。",
        "cycle": "不必去點那一排小格子。面板開著時按 Tab，就在標籤頁之間往後迴圈一格。",
        "cycleReverse": "Shift + Tab 往回一格。迴圈只在當前真的有的那幾頁之間走 —— 來源不同，頁數也不同。",
        "sourceTab": "本地、Navidrome 或線上來源的歌曲才有這一頁，標籤上寫的是本地、Navidrome 或歌詞；沒有來源資訊時只有四個標籤。",
        "sourceInfo": "最底下是這首歌的來歷：本地歌曲是檔名、大小和位元速率，Navidrome 是 Song ID；線上歌曲沒有這一塊。",
        "sourceGain": "音訊增益就是 ReplayGain，可選關閉、單曲或專輯。名字下面那行小字是這首歌自帶的單曲和專輯增益值；沒有標籤時寫著「未檢測到 ReplayGain」。",
        "sourceLyrics": "歌詞這一行右端是這首歌現有的幾種歌詞，點一段就換，正在用的那份從哪來寫在「歌詞」下面；只有一種時右端直接寫它從哪來，比如歌詞檔案、檔案內嵌或自動匹配。",
        "sourceOffset": "時間軸偏移按 250ms 調整，也可以直接輸入。它只對當前播放生效；設定裡的全域性偏移會與它相加。",
        "sourceLyricsFile": "「匯入 / 匯出歌詞」這顆把兩件事合在一個窗口裡，點開再選。它左邊的「匹配歌詞」開啟匹配歌詞的視窗。",
        "sourceExportFormats": "視窗上面是匯入，接受 lrc、vtt、ttml、qrc、yrc、krc、txt 和 Folia 匯出的 .fia；Navidrome 的歌曲不能匯入，窗口裡只有匯出。中間兩塊把這一首導成檔案：.fia 保留逐字時間軸、翻譯、背景和聲和您儲存的分詞，能原樣導回來；.lrc 是增強型 LRC，別的播放器也能讀，但這些 Folia 專有的資訊會丟掉。",
        "sourceExportBatch": "最底下一行是批次匯出：它會開啟命令面板裡的匯出頁，一次匯出本機快取的所有歌詞。設定 · 儲存與備份「快取詳情」裡「歌詞」那一行也有同一個入口。",
        "coverTab": "封面頁就是這首歌：大封面，下面是歌名、歌手和專輯，再下面一行動作。這一頁沒有別的內容。",
        "coverTabDetail": "點選歌手或專輯可進入對應集合。點選歌名複製歌曲資訊，按住 Ctrl 點選可開啟來源頁面。",
        "controlsTab": "控制頁最上面是音量一行，下面三格是迴圈、智慧過渡和音訊效果器：前兩格點一下就開關，第三格開啟一個視窗。",
        "controlsTabDetail": "再往下是歌詞樣式、背景型別兩行和「播放頁透明背景」開關，最下面兩行是主題：來源、當前主題、生成 AI 主題和明暗。音訊增益與歌詞偏移在來源頁。",
        "queueTab": "播放列表頁是當前播放佇列的完整列表，頂上一行寫著佇列裡有多少首。",
        "queueTabDetail": "點選歌曲即可播放；懸停後可移到下一首、移到隊尾或移除。頂部按鈕可開啟 Lattice 或打亂佇列。這裡不能拖動排序。",
        "accountTab": "帳戶頁管的是當前音樂來源那一側的事。",
        "accountTabDetail": "帳戶頁顯示登入狀態、預設音質和「同步資料」。沒登入時，這裡是一顆「去主頁登入」。"
      },
      "transition": {
        "enable": "這一組管的是兩首歌之間怎麼接上。最上面是總開關 —— 它和控制頁裡「智慧過渡」那一格是同一個值，兩處改的是同一件事。",
        "modes": "「過渡模式」有兩段：Folia Crossfade 淡化切換歌曲，Folia Automix 分析音訊後選擇接點。",
        "badge": "兩段左邊那一小塊字是執行狀態：「完全體」或「相容模式」表示自動混音正在執行；「已退回淡化」表示條件不足，系統改用淡化。",
        "notice": "自動混音需要歌曲快取；提示右端的「開啟歌曲快取」可以就地開啟它。"
      },
      "libraryWatch": {
        "enable": "開啟後，Folia 會監視已匯入的本地資料夾並自動增量掃描。",
        "roots": "開關底下才展開這張列表，一行一個被監視的根資料夾，下面那行小字是它的真實路徑。",
        "warning": "眼睛表示監視正常；黃色三角表示路徑或許可權有問題，資料夾已停止自動掃描。",
        "recheck": "看到三角就按右邊這顆「重新檢查資料夾」，它會重新掛一遍所有匯入過的資料夾。旁邊那行小字是上一次自動掃描的時間。"
      },
      "queueSettings": {
        "append": "這一行的兩段決定「加入播放佇列」到底加到哪兒。預設是追加到末尾，先聽完手上排著的。",
        "next": "選擇後，新歌曲會插到當前歌曲後面。這個設定會影響卡片、佇列行和命令窗口裡的所有加入佇列入口。"
      },
      "lyricsSource": {
        "autoBest": "「自動使用最佳歌詞」會從網易雲、AMLLDB、QQ 和酷狗匹配歌詞，並可能覆蓋來源頁的手動選擇。手動選擇沒有生效時，先檢查這裡。",
        "priority": "「本地歌曲歌詞優先順序」這一行的兩段決定本地和線上的歌詞誰優先。本地檔案自帶的歌詞和線上檢索到的同時存在時，按這裡說的來。",
        "globalOffset": "「全域性時間偏移」點進去是一整屏的標尺，調的是所有歌的歌詞整體提前或延後多少 —— 一般用來補音效卡或藍牙的固定延遲。",
        "offsetSum": "來源頁偏移只對當前歌曲有效，全域性偏移長期生效；兩者會相加。"
      },
      "gridHotkey": {
        "off": "在海報牆和集合頁，按字母直接篩選；預設按 S 也是篩選，不會開啟命令視窗。",
        "on": "開啟後，S 用於開啟命令視窗，其他字母仍用於篩選。"
      },
      "lyricExport": {
        "whatItIs": "這一頁把本機已有的歌詞打成一個 zip，不聯網下載新的歌詞。",
        "effective": "線上快取是播放過的線上歌曲，匯出的是播放時實際顯示的版本，您匯入或手動匹配的優先。本地曲庫只匯出線上匹配到的歌詞：檔案按音訊檔名命名，按原目錄結構放在 zip 的 local 資料夾裡，解壓到曲庫所在的上一級目錄，就會落在每首歌旁邊。純音樂和沒有歌詞的歌曲會跳過，並寫進 manifest.json。",
        "formats": ".fia 無損，可以直接導回 Folia；LRC 通用，但會丟掉背景和聲和分詞。兩種都勾上，zip 裡就是兩個資料夾。",
        "names": "線上歌詞快取本身不帶歌名。播放過的歌會順手記下歌名，這是第一來源；沒有的再從本機快取過的歌單和佇列裡找，最後才聯網問音樂平臺，查到的結果會記下來，下次不用再問。關掉聯網，查不到歌名的歌曲就以 ID 命名。",
        "running": "開始後這裡顯示進度，按鈕變成取消。關掉命令面板也等於取消：匯出不會在後臺繼續跑。"
      },
      "queueCommand": {
        "whatItIs": "{{mod}} + P 開啟佇列視窗。輸入即可篩選，↑↓選擇，Enter 播放。",
        "atSign": "輸入 @ 可篩選佇列中的歌手或專輯；後面會顯示各項包含的歌曲數。",
        "narrowed": "選中後會收成輸入行標籤，列表只顯示該項的歌曲。",
        "flags": "輸入 -- 可查看批量操作：--remove 移除，--next 移到下一首，--end 移到隊尾。",
        "scope": "它操作的是篩選出的全部歌曲，不是高亮行。預覽會顯示“將影響 N 首”。",
        "guards": "沒有搜尋詞或 @ 篩選時拒絕執行，避免清空佇列；正在播放的歌曲會排除。"
      },
      "desktop": {
        "windowNormal": "桌面版多出三項功能：視窗層級、系統托盤和遙控視窗。先從普通主視窗開始。",
        "wallpaper": "桌布模式會把視窗放到桌面底層，歌詞鋪在桌面上；鍵盤在此模式下不可用。",
        "wallpaperExit": "所以退出桌布模式不能靠點視窗。走托盤選單裡的「桌布模式」，或者在命令窗口裡搜同一條命令。",
        "trayIcon": "托盤圖示位於工作列角落。最小化到托盤後，主視窗不在工作列，但播放和媒體鍵仍正常。",
        "trayMenu": "托盤選單可在不開啟主視窗的情況下顯示/隱藏視窗、開啟遙控視窗、設定透明和置頂等。桌布模式下，托盤是退出入口。",
        "remote": "遙控視窗可從命令視窗或托盤開啟；主視窗最小化或進入桌布模式時仍可使用。",
        "remoteChrome": "遙控視窗有自己的置頂、透明、點選穿透、工作列圖示和自動隱藏設定，與主視窗互不影響。"
      },
      "gridActionButton": {
        "tap": "集合頁和海報牆右下角都有這顆按鈕。點一下，曲目列表從右邊切進來 —— 這是它的第一個動作。",
        "list": "列表裡一行一首，點哪首播哪首。本地資料夾的列表頂上還多兩顆排序控制元件。",
        "track": "它背後還藏著一條向左的滑軌，平時看不見 —— 和播放頁右緣那顆手柄是同一個手勢。按住按鈕往左拖。",
        "slideTarget": "鬆手後開啟本頁篩選，也可在設定 · 快捷操作中改為命令視窗。"
      },
      "gridViewEdit": {
        "normalCard": "常態下卡片底部有兩顆：左邊圓的是播放，右邊那顆是把這首加進佇列。點卡片本身不播放，只是把它移到中央。",
        "editCard": "編輯模式下按鈕移到右上角的紅叉，點選立即移除歌曲，不會彈確認框。",
        "rename": "本地和 Navidrome 歌單的改名會在退出編輯模式時提交；中途按 Esc 或關閉頁面會丟失改動。",
        "onlinePlaylist": "線上的自有歌單走的是另一條路：它是就地編輯，改一下算一下，沒有「退出時提交」這個步驟。同一顆按鈕，兩種來源兩種行為。"
      },
      "localFolderActions": {
        "conditional": "操作欄隨本地集合型別變化：資料夾可重掃和整理歌曲資訊，本地歌單可匯出，本地專輯或藝術家可編輯實體。",
        "playAll": "最上面兩顆任何集合都有：全部播放和加入佇列。頁面上開著篩選時，它們作用於篩出來的那些，按鈕文字會寫出條數。",
        "reimport": "重新匯入會增量掃描資料夾：新增、更新和移除分別處理，不會重建已有記錄。",
        "organize": "「整理歌曲資訊」開啟的是這個資料夾的批次改 tag 面板 —— 一次處理整個資料夾，不是一首一首改。",
        "remove": "最下面這顆紅的把這個資料夾從曲庫裡移除。它不刪磁碟上的檔案，但曲庫裡這些歌的記錄、以及它們在歌單裡的位置都會跟著沒。",
        "confirm": "刪除前會確認；根資料夾和子資料夾的影響範圍不同，確認框會說明。"
      },
      "localGridControls": {
        "sources": "這一排在本地曲庫內部切換資料夾、專輯、藝術家和本地歌單。它換的是 Grid3D 軌道里的集合型別，不是切換線上音樂來源。",
        "foldersAndPlaylists": "「資料夾」保留匯入時的目錄結構；「歌單」是 Folia 儲存在本地的歌單，和線上歌單、Navidrome 歌單彼此獨立。",
        "imports": "「匯入資料夾」從目錄加入音樂；「匯入歌單」讀取 M3U/M3U8，並用 Folia 能解析到的曲目建立本地歌單。",
        "refresh": "「重新整理」重新掃描已經匯入的根目錄，找出新增、變化和丟失的檔案；它不會再複製一份曲庫。"
      },
      "onlineCollectionActions": {
        "common": "線上與伺服器集合都提供「播放全部」和「加入播放佇列」。本頁有篩選時，兩顆按鈕只處理篩選結果，並在文字裡顯示條數。",
        "provider": "其餘按鈕由當前來源和集合型別決定：Navidrome 可能提供伺服器歌單操作，線上專輯或歌單可能提供收藏、取消收藏或推薦管理。本地檔案重掃和標籤整理不會出現在這裡。",
        "destructive": "只有當前來源支援修改且這個集合允許操作時，才會顯示刪除或移除。它修改的是遠端或伺服器集合，不會刪除本地音訊檔案。"
      },
      "localGridMap": {
        "page": "這是本地曲庫的 GridMap。它把當前分類裡的資料夾、專輯、藝術家或本地歌單鋪成一張蜂窩地圖，而不是隻看 Grid3D 的單條軌道。",
        "cards": "拖動或滾輪可在地圖上移動。點一張卡會回到 Grid3D 並聚焦它；啟用卡片則直接進入該集合。",
        "openPanel": "資料夾、專輯和藝術家地圖可點選中央標題開啟批次選擇：資料夾顯示目錄樹，專輯和藝術家顯示扁平列表；本地歌單地圖只提供瀏覽。",
        "batchActions": "面板會把選中的集合換算成曲目。可以播放、加入佇列、建立本地歌單；在資料夾地圖裡還可移除選中的曲庫記錄。",
        "filter": "{{mod}} + F 或直接輸入可篩選地圖。批次選擇與目錄樹會跟隨篩選後的卡片，所以操作只作用於當前可見的選擇。",
        "back": "返回會關閉 GridMap，回到進入前的本地 Grid3D 分類和焦點位置。"
      },
      "localGridMapDirectory": {
        "hierarchy": "這裡按匯入時的目錄重建層級。縮排代表巢狀；只有單個子目錄的長鏈會壓縮顯示，分叉點和直接包含歌曲的目錄仍會單獨列出。",
        "expand": "箭頭只展開或收起子目錄，不會改變選擇。標題欄裡的加寬按鈕能給較深的路徑更多橫向空間。",
        "selection": "有子目錄的資料夾會在三種狀態間迴圈：整個子樹、全部不選、只選這個目錄直屬的曲目。葉子目錄只有全選與不選。數量以當前篩選後的地圖為準。",
        "rootActions": "匯入根目錄還帶維護操作：重掃該根目錄、恢復被忽略的目錄，或從曲庫移除根目錄。移除曲庫記錄不會刪除磁碟上的音訊檔案。"
      },
      "localMetadata": {
        "conditions": "手動匹配只在當前卡片是本地歌曲、且指標停在歌名上時顯示。",
        "pencil": "滿足之後它浮在歌名右端，只有 65% 不透明度。點開是手動匹配面板，重新給這首歌挑一份正確的標題、歌手和專輯。"
      },
      "localTrackSorting": {
        "whereOnly": "排序控制元件只對本地資料夾顯示；其他來源的順序由來源決定。",
        "fields": "排序方式三選一：檔名、檔案修改時間、專輯內音軌號。選好之後存在本地，換一個資料夾進去還是這個排法。",
        "direction": "左邊那顆切升序和降序，和排序方式各自獨立。"
      },
      "gridStyle": {
        "grid3dImage": "「純圖片封面」讓整張卡就是一張封面，歌單名壓在封面底部的漸變裡。",
        "grid3dCard": "「拍立得卡片」是預設的樣子：封面縮到上半部，下面留一條邊寫名稱；封面不裁切，但每屏能放的卡片更少。",
        "fullBleed": "全畫幅封面讓集合頁封面鋪滿卡片，歌名和歌手顯示在漸變遮罩上。",
        "squareCard": "只有開啟全畫幅封面後才會顯示「正方形卡片」。開啟後卡片等寬等高，方形封面不會被裁切。",
        "minScale": "這條滑桿設定外圍卡片的最小縮放比例。調高更易辨認，調低縱深感更強。",
        "minOpacity": "同理，這條是「最多淡到多少」。兩條一起決定了這片網格看起來是平鋪的還是有縱深的。",
        "falloffReset": "調亂了按這顆恢復預設衰減。它只復位那兩條滑桿，封面形狀那兩個開關不受影響。",
        "latticeVignette": "「邊緣暗角」在佇列拼貼頁面四周壓一層淡淡的暗，把視線收到中間的海報上。它只是顯示效果，不影響佇列本身。",
        "latticeTint": "「海報聚焦疊色」會讓播放中、聚焦和懸停的海報更醒目。關閉後，疊色強度和自定義顏色那幾行也會隱藏。",
        "latticeIntensity": "開啟之後下面才有「疊色強度」。它是百分比：調到 0 等於沒疊色，調高普通海報越暗、正在播的那張越突出。",
        "latticeCustomColor": "預設的疊色是從當前主題算出來的漸變，會跟著換主題一起變。開啟「強制使用自定義顏色」就把它釘死成一個顏色，主題怎麼換都不動。",
        "latticePicker": "開了它，下面才出現取色器。拖動時海報牆即時跟著變，鬆手才真正存下來。"
      },
      "panelCoverActions": {
        "appear": "封面頁上，歌名下面這一行一直在：左邊是這首歌的幾個動作，右端是回到首頁和設定。換到別的頁，這一行收起來，只在頂上留一顆喜歡。",
        "settings": "齒輪開啟設定。按下去面板會先收起來，再把設定視窗鋪上來。",
        "home": "右端的房子回到首頁的海報牆，面板會先收起。播放不會中斷。",
        "addToPlaylist": "星形那顆把當前這首加進歌單。只有當前來源支援歌單時它才在；加不了的時候它是灰的，指標停上去會寫明原因。",

        "like": "心形是喜歡這首歌。當前來源做不了這件事時它是灰的，指標停上去會寫明原因。",
        "playingFrom": "佇列是從某張歌單或專輯開始播的，這裡就多一枚寫著它名字的按鈕：點一下回到那一頁，並找到這首歌。佇列換成別的歌之後它就不在了。"
      },
      "lyricsAnimation": {
        "where": "設定 · 外觀最上面這一行「歌詞動畫樣式」是換歌詞樣式的入口，右端寫著現在用的是哪一個。",
        "playground": "點開是歌詞樣式視窗。左邊那一大塊是即時預覽，放的就是播放頁真正會渲染出來的樣子；右邊那條窄欄才是設定。",
        "playgroundSections": "樣式在預覽下面那一架圖裡選。右欄分為歌詞動畫、背景、通用、字幕四頁，「歌詞動畫」頁是所選樣式的引數。",
      },
      "themeSettings": {
        "presetDefault": "「配色主題預設」左邊一段是內建的「墨染 / 素白」，跟著明暗模式在深色和淺色之間自動換。",
        "presetCustom": "右邊一段是自定義配色。還沒有自定義主題時它是灰的、按不動；有了之後選中它，播放頁、卡片和麵板都會換成這套顏色。",
        "source": "「主題生成來源」在下面「歌曲主題」那一組：AI 推斷或封面取色。沒有配置 API Key 時，這一行下面會多出一句提示和一顆去配置的按鈕。",
        "themePark": "「開啟 Theme Park」這一行開啟配色編輯視窗，左側是即時預覽。",
        "themeParkTabs": "右欄有配色、資訊、內容、AI 四頁。配色頁分別儲存亮暗兩套顏色；AI 頁複製提示詞，再把 AI 寫回的 JSON 匯入草稿。",
        "followSystem": "「明暗模式」有三段：淺色、深色、跟隨系統。選跟隨系統，應用按系統的設定自動切換明暗。",
        "preferCustom": "「優先使用自定義主題」開啟之後，主題自動切換會被關掉 —— 兩者是互斥的。這就是開了它以後換歌顏色不再變的原因。",
        "autoSwitch": "「主題自動切換」會在播放有快取主題的歌曲時應用它；開啟它下面縮排的那一行，沒有快取的歌曲也會自動生成主題。"
      },
      "panelSlide": {
        "grabbed": "按住這個按鈕不放，它背後的滑軌就亮起來了。",
        "intro": "這個按鈕底下藏著一條滑軌。按住它，滑軌就會顯出來。",
        "threshold": "往左拖。36 畫素就夠了 —— 到 44 畫素按鈕便不再跟手。",
        "outcome": "越過那條線鬆手，命令面板就打開了。",
        "hotspotIntro": "觸屏上沒有懸停這回事，所以螢幕邊緣本身就是入口。",
        "hotspotRevealed": "在右邊緣附近點一下，手柄會自己出來。",
        "keyboardIntro": "也可以完全不用指標。",
        "keyboardOutcome": "直接按 {{mod}} + K，開啟的是同一個視窗。"
      },
      "signIn": {
        "homeButton": "沒有人登入時，主頁中間有一顆「登入」按鈕。它開啟登入視窗，平臺在窗口裡選。",
        "pill": "右下角這一枚一直都在。點左邊的頭像或平臺記號，開啟同一個視窗，停在正在用的平臺上；右邊的箭頭返回播放器。",
        "platforms": "左邊一列是全部平臺。已經登入的那一行右端有頭像；灰著的行不能選，懸停會寫原因。",
        "code": "選中一個平臺，右邊就是它的登入方式。多數是一張二維碼，用那個平臺的手機應用掃；有的要先選方式，有的點一下按鈕去瀏覽器裡登入。",
        "steps": "右下角這一串小圖示是登入走到哪一步：二維碼、手機上確認、讀到帳號。",
        "account": "已經登入的平臺，這裡是它的帳號。「退出登入」只退這一個平臺。",
        "switch": "幾個平臺可以同時登入著。選中的不是正在用的那一個時，多出一顆切換按鈕，把它換成正在用的平臺；右下角那一枚跟著換。"
      },
      "lyricMatch": {
        "where": "面板來源頁的「匹配歌詞」開啟這個視窗。標題下面寫著正在給哪一首歌找歌詞。",
        "sources": "這一排是歌詞來源。點另一個，就在那個來源裡再找一遍。",
        "search": "視窗開啟時已經搜過一遍。結果不對，就改這裡的字再搜。",
        "results": "每一條是一首找到的歌：歌名、歌手和專輯。歌名旁邊的百分數是它和這首歌有多像。",
        "preview": "點一條，右邊換成它的封面和名字，下面是它的歌詞，跟著正在播放的位置走；角上標著這份歌詞帶不帶逐字、翻譯和羅馬音。",
        "save": "「儲存」把選中的這一條用到這首歌上；「取消」什麼都不改。",
        "switches": "給本地檔案匹配時，封面下面多三個開關：「封面」「後設資料」「歌詞」。亮著的那一項用選中的這一條，關掉的保持檔案自己的。",
        "noMatch": "左下角的「不使用線上資料」讓這首歌只用檔案自己的資訊。"
      }
    }
  }
```

## 4. 修改時的定位速查

- 改入口卡片標題和說明：第 1 節，settings/pages/HelpPage.tsx。
- 改教程目標和章節歸屬：第 2 節，再回到對應的 targets/<那一屏>/*.target.ts。
- 改通用提示、導航、章節控制和退出文案：第 3 節中的 navigation、onboarding、legend 及頂層 key；元件主要在 PonderNavigationPage.tsx、PonderHost.tsx、PonderChrome.tsx、PonderCaptionBlock.tsx、PonderNextChapterCue.tsx。
- 改教程長段說明：第 3 節中的 captions；實際渲染元件是 PonderCaptionBlock.tsx（畫面下方固定的那一塊）。
- 改合成介面上顯示的區域名：第 3 節中的 anchors；區域宣告在目標檔案。名字只在字幕講到那個區域時出現，畫在聚焦框的標籤上（PonderFocusFrame.tsx）。

## 5. 原始碼入口

- 語言檔案：src/i18n/locales/zh-TW.ts
- 目標註冊表：src/components/ponder/ponderRegistry.ts
- 教程目標定義：src/components/ponder/targets/<那一屏>/*.target.ts
- 教程掛載與互動：src/components/ponder/PonderHost.tsx、src/components/ponder/PonderStage.tsx
- 手畫介面：src/components/ponder/surfaces/<那一屏>/*.surface.tsx 各自宣告，尺寸在旁邊的 *.geometry.ts；src/components/ponder/PonderSurfaceContents.tsx 把它們收齊

## 6. 每條字幕對應的元件與場景

這張表把第 3 節中的字幕正文連回實際目標指令碼；指向區域是手畫介面裡的錨點，對應的區域標籤同時列出。

當前語言檔案裡有 152 個章節 key、382 個字幕 key；目標指令碼直接引用的是 146 個章節和 372 個字幕。第 3 節保留全部原文，下面的對映表只列腳本當前直接引用的文案。

| 目標 ID | 場景 ID | 場景標題 | 字幕 key | 中文文案 | 指向區域 | 區域 label key |
| --- | --- | --- | --- | --- | --- | --- |
| `audio-equalizer` | `audio-equalizer-presets` | 總開關、預設，和您自己的兩個槽 | `ponder.captions.audioEqualizer.enable` | 控制頁「音訊效果器」那一格開啟這個視窗。右上角這顆開關管整條處理鏈；關閉後設定保留，但不再生效。 | enable：總開關 | `ponder.anchors.audioEqualizer.enable` |
| `audio-equalizer` | `audio-equalizer-presets` | 總開關、預設，和您自己的兩個槽 | `ponder.captions.audioEqualizer.presets` | 這一排前六個是內建預設。每一個同時帶著一條均衡曲線和一整套效果鏈，所以點一下是兩樣一起換。它們不可編輯。 | presets：內建預設 | `ponder.anchors.audioEqualizer.presets` |
| `audio-equalizer` | `audio-equalizer-presets` | 總開關、預設，和您自己的兩個槽 | `ponder.captions.audioEqualizer.slots` | 同一排裡緊跟著的兩顆是您自己的：自定義 1 和自定義 2，各存著一條曲線加一套鏈。 | customSlots：自定義 1 / 自定義 2 | `ponder.anchors.audioEqualizer.customSlots` |
| `audio-equalizer` | `audio-equalizer-silent-write` | 拖一下就覆寫一個槽 | `ponder.captions.audioEqualizer.bands` | 「頻段增益」是十根豎推子，左端 31 Hz 到右端 16 kHz，每根 ±12 dB；一條曲線連著十個把手。 | bands：十段推子 | `ponder.anchors.audioEqualizer.bands` |
| `audio-equalizer` | `audio-equalizer-silent-write` | 拖一下就覆寫一個槽 | `ponder.captions.audioEqualizer.silent` | 內建預設不可編輯；拖動推子會切到一個自定義槽並寫入新值：正選著某個自定義槽就寫進它，否則寫進「自定義 1」。重要設定請先切到「自定義 2」。 | customSlots：自定義 1 / 自定義 2 | `ponder.anchors.audioEqualizer.customSlots` |
| `audio-equalizer` | `audio-equalizer-silent-write` | 拖一下就覆寫一個槽 | `ponder.captions.audioEqualizer.reset` | 清空當前自定義槽，恢復平直曲線和中性效果。內建預設不能編輯，所以選中時按鈕是灰的。 | reset：清空這個槽 | `ponder.anchors.audioEqualizer.reset` |
| `audio-equalizer` | `audio-equalizer-effects` | 底下那條效果鏈 | `ponder.captions.audioEqualizer.effects` | 「效果鏈」在頻段之後處理，一共九項：低頻截止、高頻截止、飽和失真、位元降質、抖晃、黑膠噪聲、立體聲寬度、空間混響、動態壓縮。它們和推子寫進同一個自定義槽。 | effects：效果鏈 | `ponder.anchors.audioEqualizer.effects` |
| `audio-equalizer` | `audio-equalizer-effects` | 底下那條效果鏈 | `ponder.captions.audioEqualizer.noise` | 名字旁邊帶「噪聲」徽章的兩項（位元降質、黑膠噪聲）自己會加入噪聲；徽章不代表它當前已經開啟。 | noiseBadge：會加噪 | `ponder.anchors.audioEqualizer.noiseBadge` |
| `bravais-seam` | `bravais-seam-levels` | 三檔：完整、書脊、摺疊 | `ponder.captions.bravaisSeam.levelsIntro` | 資訊條是牆中間裂開的那道縫，這一層的標題、說明和操作都在裡面。它有三檔：完整、書脊、摺疊。 | strip：完整資訊條 | `ponder.anchors.bravaisSeam.strip` |
| `bravais-seam` | `bravais-seam-levels` | 三檔：完整、書脊、摺疊 | `ponder.captions.bravaisSeam.levelsSpine` | 點標題區域（引號連同豎排大標題）收成窄窄的書脊，兩邊的牆跟著合攏；在書脊上點豎排標題，又展開回完整資訊條。 | spineTitle：豎排標題 | `ponder.anchors.bravaisSeam.spineTitle` |
| `bravais-seam` | `bravais-seam-levels` | 三檔：完整、書脊、摺疊 | `ponder.captions.bravaisSeam.levelsFold` | 要整條讓開，點「⋯ 更多」的最後一項「摺疊資訊條」。書脊頂上那顆向中間合攏的圖示也是摺疊。 | menuFold：摺疊資訊條 | `ponder.anchors.bravaisSeam.menuFold` |
| `bravais-seam` | `bravais-seam-levels` | 三檔：完整、書脊、摺疊 | `ponder.captions.bravaisSeam.levelsHidden` | 摺疊之後牆合成一整面，側邊只留一枚豎排標籤，寫著這一層的標題。點它回到摺疊前那一檔。 | edgeTab：側邊標籤 | `ponder.anchors.bravaisSeam.edgeTab` |
| `bravais-seam` | `bravais-seam-levels` | 三檔：完整、書脊、摺疊 | `ponder.captions.bravaisSeam.levelsGlobal` | 檔位是全域性的：收起之後再進別的歌單，資訊條照樣收著。視窗窄於 900px 時預設是書脊；三檔在命令面板裡也各有一條命令。 | — | — |
| `bravais-seam` | `bravais-seam-collection` | 集合與歌手頁的資訊條 | `ponder.captions.bravaisSeam.collectionCrumbs` | 最上面是 ‹ 返回和麵包屑：書庫 › 歌手 › 專輯……點哪一項就退回哪一層，中間層多了會折成「…」。下面那道下劃線是當前頁過濾。 | crumbs：返回與麵包屑 | `ponder.anchors.bravaisSeam.crumbs` |
| `bravais-seam` | `bravais-seam-collection` | 集合與歌手頁的資訊條 | `ponder.captions.bravaisSeam.collectionAbout` | 大標題下面是這一層的說明：歌單簡介、專輯介紹。歌手頁這一塊是頭像、名字和簡介，排得像書勒口上的作者簡介。正文長了會截斷，點一下展開。 | about：說明 | `ponder.anchors.bravaisSeam.about` |
| `bravais-seam` | `bravais-seam-collection` | 集合與歌手頁的資訊條 | `ponder.captions.bravaisSeam.collectionActions` | 播放全部、加入佇列，行尾的星標是收藏（能收藏的集合才有）。歌手頁上這兩顆只管熱門歌曲。 | actions：播放與收藏 | `ponder.anchors.bravaisSeam.actions` |
| `bravais-seam` | `bravais-seam-collection` | 集合與歌手頁的資訊條 | `ponder.captions.bravaisSeam.collectionList` | 「列表」把資訊條加寬成歌曲列表，麵包屑多出一級「列表」。懸停一行，牆上同一首的磁貼跟著亮起；單擊轉到它，雙擊播放。返回先關列表。 | linkedTile：牆上同一首 | `ponder.anchors.bravaisSeam.linkedTile` |
| `bravais-seam` | `bravais-seam-home-navigation` | 首頁：頁籤、二級切換與直達 | `ponder.captions.bravaisSeam.homeTabs` | 首頁的資訊條是一道窄縫：最上面是「書庫」和摺疊，下面豎排著一級頁籤——歌單、電臺、專輯、本地、Navidrome。 | tabs：一級頁籤 | `ponder.anchors.bravaisSeam.tabs` |
| `bravais-seam` | `bravais-seam-home-navigation` | 首頁：頁籤、二級切換與直達 | `ponder.captions.bravaisSeam.homeFlip` | 換頁籤時整條資訊條翻一次，牆也整面換成那一頁的內容。鍵盤上 F6 / Shift + F6 輪換頁籤。 | tabLocal：本地 | `ponder.anchors.bravaisSeam.tabLocal` |
| `bravais-seam` | `bravais-seam-home-navigation` | 首頁：頁籤、二級切換與直達 | `ponder.captions.bravaisSeam.homeSections` | 本地和 Navidrome 多一列二級切換（資料夾、專輯、藝術家、歌單……）。只有選中的那項豎著寫出名字，其餘只留圖示，懸停看全名。切換隻換牆上的內容，不進新的一層。 | sections：二級切換 | `ponder.anchors.bravaisSeam.sections` |
| `bravais-seam` | `bravais-seam-home-navigation` | 首頁：頁籤、二級切換與直達 | `ponder.captions.bravaisSeam.homeShortcuts` | 下面那幾列豎排小字是直達入口：我喜歡的音樂、私人 FM、全部歌曲……點它和點牆上那張卡一樣，私人 FM 直接開播。地方不夠時，它們挪進「⋯」。 | shortcuts：直達入口 | `ponder.anchors.bravaisSeam.shortcuts` |
| `bravais-seam` | `bravais-seam-home-dock` | 帳戶入口與工具格 | `ponder.captions.bravaisSeam.dockAccount` | 工具格正上方是帳戶入口：登入了是頭像和暱稱，沒登入時是「連線線上平臺」。點它開啟登入視窗，換平臺、登入、退出都在裡面。 | account：帳戶入口 | `ponder.anchors.bravaisSeam.account` |
| `bravais-seam` | `bravais-seam-home-dock` | 帳戶入口與工具格 | `ponder.captions.bravaisSeam.dockTools` | 最底下四格：搜尋線上平臺、設定、佇列拼貼（進入 Lattice）和「⋯」。 | tools：工具格 | `ponder.anchors.bravaisSeam.tools` |
| `bravais-seam` | `bravais-seam-home-dock` | 帳戶入口與工具格 | `ponder.captions.bravaisSeam.dockMenu` | 其余的都在「⋯」裡：這一頁籤的項在前（過濾當前頁、目錄、管理隱藏、匯入……），分隔線之後是「回到播放頁」這類去處。 | menuPopup：⋯ 選單 | `ponder.anchors.bravaisSeam.menuPopup` |
| `bravais-seam` | `bravais-seam-home-dock` | 帳戶入口與工具格 | `ponder.captions.bravaisSeam.dockStage` | 開著舞臺模式時，工具格最上面多一整行「舞臺」，點它開啟舞臺播放器。 | stageRow：舞台 | `ponder.anchors.bravaisSeam.stageRow` |
| `bravais-seam` | `bravais-seam-filter` | 過濾當前頁，和搜尋不是一回事 | `ponder.captions.bravaisSeam.filterType` | 想在這面牆裡找東西，直接在牆上打字：資訊條裡冒出一道過濾輸入位，牆收成以資訊條為中心、只剩匹配項的一小片。 | filter：過濾輸入位 | `ponder.anchors.bravaisSeam.filter` |
| `bravais-seam` | `bravais-seam-filter` | 過濾當前頁，和搜尋不是一回事 | `ponder.captions.bravaisSeam.filterKeys` | 過濾不聯網，只收窄眼前這面牆。Esc 有詞先清空，再按一次結束輸入；↓ 或 Enter 把焦點交給牆上第一張。 | filter：過濾輸入位 | `ponder.anchors.bravaisSeam.filter` |
| `bravais-seam` | `bravais-seam-filter` | 過濾當前頁，和搜尋不是一回事 | `ponder.captions.bravaisSeam.filterSearch` | 放大鏡才是搜尋線上平臺（首頁上也可以按 /）：整條資訊條換成帶框的搜尋框，提交之後去搜索頁看結果。 | searchBox：搜索框 | `ponder.anchors.bravaisSeam.searchBox` |
| `bravais-seam` | `bravais-seam-tools` | 右下角的牆面工具 | `ponder.captions.bravaisSeam.toolsQuick` | 右下角那顆是牆面工具。頂上一排圖示是一次性動作：定位正在播放、打亂佇列、為當前歌曲生成主題、播放佇列、前往 Lattice、前往播放頁；指標停在圖示上能看到名字和快捷鍵。 | toolsQuick：一次性動作 | `ponder.anchors.bravaisSeam.toolsQuick` |
| `bravais-seam` | `bravais-seam-tools` | 右下角的牆面工具 | `ponder.captions.bravaisSeam.toolsVolume` | 中間是音量，和播放條上的是同一份；點左邊的圖示靜音。 | toolsVolume：音量 | `ponder.anchors.bravaisSeam.toolsVolume` |
| `bravais-seam` | `bravais-seam-tools` | 右下角的牆面工具 | `ponder.captions.bravaisSeam.toolsAppearance` | 最下面是牆面外觀：透光在三檔之間輪換，還有海報疊色和開燈 / 關燈。向左滑這顆按鈕，直接開啟命令面板。 | toolsAppearance：牆面外觀 | `ponder.anchors.bravaisSeam.toolsAppearance` |
| `bravais-wall` | `bravais-wall-structure` | 一面牆，一道縫 | `ponder.captions.bravaisWall.intro` | Bravais 把資料庫鋪成一面牆：歌單、專輯、歌手和歌曲都是牆上的磁貼。開啟、返回、過濾都不翻頁，只是給牆上的位置換內容。 | wall：磁貼牆 | `ponder.anchors.bravaisWall.wall` |
| `bravais-wall` | `bravais-wall-structure` | 一面牆，一道縫 | `ponder.captions.bravaisWall.seam` | 中間裂開的那道縫是資訊條，頁籤、標題、過濾和各種操作都在裡面，它另有一篇教程。 | seam：資訊條 | `ponder.anchors.bravaisWall.seam` |
| `bravais-wall` | `bravais-wall-structure` | 一面牆，一道縫 | `ponder.captions.bravaisWall.entrance` | 換首頁頁籤、換來源，或者從別處回到資料庫時，整面牆先抬起退場，再從左上角一波一波落回新內容。 | wall：磁貼牆 | `ponder.anchors.bravaisWall.wall` |
| `bravais-wall` | `bravais-wall-pan` | 拖動與滾輪 | `ponder.captions.bravaisWall.pan` | 按住牆面拖動，鬆手後會順著速度再滑一段；橫著拖時，縫跟著牆一起走。首頁和普通開啟的集合是無限牆，內容不夠就迴圈鋪開，往哪邊都拖不到頭。 | wall：磁貼牆 | `ponder.anchors.bravaisWall.wall` |
| `bravais-wall` | `bravais-wall-pan` | 拖動與滾輪 | `ponder.captions.bravaisWall.wheel` | 滑鼠滾輪也是平移：每一格平滑地滑過去，連著滾會疊成一段；按住 Shift 滾是橫向。觸控板不做平滑，直接跟手。 | wall：磁貼牆 | `ponder.anchors.bravaisWall.wall` |
| `bravais-wall` | `bravais-wall-pan` | 拖動與滾輪 | `ponder.captions.bravaisWall.finite` | 在資訊條裡過濾時，牆會收成有限牆：結果不再迴圈重複，拖到盡頭就停住。清空過濾後，牆再翻回無限牆。 | pannedSeam：資訊條 | `ponder.anchors.bravaisWall.seam` |
| `bravais-wall` | `bravais-wall-tiles` | 認出磁貼的種類 | `ponder.captions.bravaisWall.song` | 歌曲是滿版海報，左上角是它的序號。 | song：歌曲 | `ponder.anchors.bravaisWall.song` |
| `bravais-wall` | `bravais-wall-tiles` | 認出磁貼的種類 | `ponder.captions.bravaisWall.collection` | 專輯、歌單和資料夾的右下角露出一疊錯開的頁邊，標籤寫成「種類 · 曲目數」，點開是一張曲目表。頁邊可以在設定裡關掉。 | collection：集合 | `ponder.anchors.bravaisWall.collection` |
| `bravais-wall` | `bravais-wall-tiles` | 認出磁貼的種類 | `ponder.captions.bravaisWall.artist` | 歌手是雙色調人像，名字更大，沒有副標題。 | artist：歌手 | `ponder.anchors.bravaisWall.artist` |
| `bravais-wall` | `bravais-wall-tiles` | 認出磁貼的種類 | `ponder.captions.bravaisWall.artistHover` | 指標停上去，或者鍵盤焦點落到它上面時，人像會恢復原來的顏色。 | artist：歌手 | `ponder.anchors.bravaisWall.artist` |
| `bravais-wall` | `bravais-wall-tiles` | 認出磁貼的種類 | `ponder.captions.bravaisWall.special` | 我喜歡的音樂、私人 FM、全部歌曲這類特殊卡片，標籤換成強調色底，前面加一個小圖示。私人 FM 是電臺，點了直接開始播放，不會開啟新的一層。 | special：特殊集合 | `ponder.anchors.bravaisWall.special` |
| `bravais-wall` | `bravais-wall-open` | 翻牌換層 | `ponder.captions.bravaisWall.open` | 點一張集合不會跳到新頁面：被點的那張原地變成新層的第 1 首（集合封面通常就是第一首的封面），其餘位置從它開始，一圈圈翻成新內容。 | origin：被點的集合 | `ponder.anchors.bravaisWall.origin` |
| `bravais-wall` | `bravais-wall-open` | 翻牌換層 | `ponder.captions.bravaisWall.openSeam` | 縫不會合上，裡面的內容翻成這個集合的資訊條。 | seam：資訊條 | `ponder.anchors.bravaisWall.seam` |
| `bravais-wall` | `bravais-wall-open` | 翻牌換層 | `ponder.captions.bravaisWall.back` | 返回時（資訊條裡的 ‹、Esc 或瀏覽器後退），牆從縫開始往兩邊翻回上一層，鍵盤焦點落回當初點的那張。 | origin：被點的集合 | `ponder.anchors.bravaisWall.origin` |
| `bravais-wall` | `bravais-wall-focus` | 聚焦卡 | `ponder.captions.bravaisWall.expand` | 點一首歌不會馬上播放，它會在原地展開成一張大卡。讓位只發生在它所在的那一塊裡，塊外的磁貼一動不動。 | focusCard：聚焦卡 | `ponder.anchors.bravaisWall.focusCard` |
| `bravais-wall` | `bravais-wall-focus` | 聚焦卡 | `ponder.captions.bravaisWall.queue` | 「加入佇列」把這首加進播放佇列，之後顯示「✓ 已在佇列」。 | focusQueue：加入佇列 | `ponder.anchors.bravaisWall.focusQueue` |
| `bravais-wall` | `bravais-wall-focus` | 聚焦卡 | `ponder.captions.bravaisWall.play` | 播放鍵才會開始播放。播放之後去哪裡，由設定裡的「播放後進入的檢視」決定：視覺化播放頁、Lattice，或者留在原處。 | focusPlay：立即播放 | `ponder.anchors.bravaisWall.focusPlay` |
| `bravais-wall` | `bravais-wall-focus` | 聚焦卡 | `ponder.captions.bravaisWall.current` | 正在播放的那張卡上，播放鍵變成暫停 / 繼續，旁邊多出一個「進入」按鈕，去播放頁或 Lattice。 | focusEnter：進入播放檢視 | `ponder.anchors.bravaisWall.focusEnter` |
| `bravais-wall` | `bravais-wall-focus` | 聚焦卡 | `ponder.captions.bravaisWall.keep` | 從播放頁或 Lattice 回來，或者返回到這一層時，正在播放的那首會自己重新展開。按 Esc 或點空白牆面收起之後，就不再保持。 | focusCard：聚焦卡 | `ponder.anchors.bravaisWall.focusCard` |
| `bravais-wall` | `bravais-wall-focus` | 聚焦卡 | `ponder.captions.bravaisWall.keyboard` | 用鍵盤也行：方向鍵移動焦點，Enter 展開，再按一次 Enter 播放，Shift + Enter 加入佇列，Esc 逐級收起。 | focusCard：聚焦卡 | `ponder.anchors.bravaisWall.focusCard` |
| `bravais-wall` | `bravais-wall-look` | 透光與 Lattice | `ponder.captions.bravaisWall.tools` | 右下角是牆面工具：頂上一排是一次性的動作，中間是音量，下面是牆面外觀。 | toolsPanel：工具面板 | `ponder.anchors.bravaisWall.toolsPanel` |
| `bravais-wall` | `bravais-wall-look` | 透光與 Lattice | `ponder.captions.bravaisWall.windows` | 「透光」在三檔之間輪換。部分透明時，每一塊裡固定有幾格是窗，透出下面的視覺化。內容不會被窗蓋住，只是跳過窗位往後排。 | window：窗 | `ponder.anchors.bravaisWall.window` |
| `bravais-wall` | `bravais-wall-look` | 透光與 Lattice | `ponder.captions.bravaisWall.clear` | 全透明時，所有磁貼都是窗，只留下標題；展開的聚焦卡照常顯示封面。 | wall：磁貼牆 | `ponder.anchors.bravaisWall.wall` |
| `bravais-wall` | `bravais-wall-look` | 透光與 Lattice | `ponder.captions.bravaisWall.solid` | 再點一次回到實色。實色和 Lattice 一致：牆完全蓋住播放頁，視覺化也不在後臺渲染。 | wall：磁貼牆 | `ponder.anchors.bravaisWall.wall` |
| `bravais-wall` | `bravais-wall-look` | 透光與 Lattice | `ponder.captions.bravaisWall.lattice` | 頂上的「Lattice」（{{mod}} + B）把整面牆換成播放佇列：縫合上、窗關上，磁貼從起點向外翻成 Lattice 的海報。回來時反過來，正在播放的那首隨縫張開一起展開。 | wall：磁貼牆 | `ponder.anchors.bravaisWall.wall` |
| `command-palette` | `command-palette-search` | 搜出來，回車執行 | `ponder.captions.commandPalette.type` | 命令是搜出來的，不是翻出來的。視窗一開就打字，它按名字、別名和關鍵詞一起篩；記不住全名，記得一半也找得到。 | input：輸入行 | `ponder.anchors.commandPalette.input` |
| `command-palette` | `command-palette-search` | 搜出來，回車執行 | `ponder.captions.commandPalette.run` | ↑↓ 在結果裡移動，Enter 執行當前這條。最近用過的會排在前面，常用的那幾條越用越靠上。 | firstResult：當前結果 | `ponder.anchors.commandPalette.firstResult` |
| `command-palette` | `command-palette-argument` | 給命令帶引數 | `ponder.captions.commandPalette.pill` | 需要引數的命令：輸入命令名後按空格，命令會收成標籤，繼續輸入引數。 | input：輸入行 | `ponder.anchors.commandPalette.input` |
| `command-palette` | `command-palette-argument` | 給命令帶引數 | `ponder.captions.commandPalette.flags` | 帶標誌的命令在您輸入 -- 時會把自己的選項列出來。不必記有哪些標誌，輸入兩個減號就是在問它。 | results：結果列表 | `ponder.anchors.commandPalette.results` |
| `command-palette` | `command-palette-execute-mode` | 冒號進執行模式 | `ponder.captions.commandPalette.executeEnter` | 視窗關閉且焦點不在輸入框時，按冒號進入執行模式；視窗開啟時，冒號只輸入到查詢框。 | input：輸入行 | `ponder.anchors.commandPalette.input` |
| `command-palette` | `command-palette-execute-mode` | 冒號進執行模式 | `ponder.captions.commandPalette.executeKeys` | 進去之後一個鍵就是一條命令：r 打亂佇列、v 音量、o 設定、h 幫助。這些鍵互不構成字首，所以按完立即執行。 | results：結果列表 | `ponder.anchors.commandPalette.results` |
| `custom-shortcut-settings` | `custom-shortcut-key` | Alt 是印死的，您挑的是字母 | `ponder.captions.customShortcut.alt` | 左邊固定為 Alt，右邊錄入字母。只支援 Alt + 字母。 | capAlt：Alt（固定） | `ponder.anchors.customShortcut.capAlt` |
| `custom-shortcut-settings` | `custom-shortcut-key` | Alt 是印死的，您挑的是字母 | `ponder.captions.customShortcut.capture` | 點第二顆鍵帽開始錄入，下次按下的字母會繫結。修飾鍵忽略，按 Esc 取消。 | capKey：您按的那顆字母 | `ponder.anchors.customShortcut.capKey` |
| `custom-shortcut-settings` | `custom-shortcut-key` | Alt 是印死的，您挑的是字母 | `ponder.captions.customShortcut.taken` | 已被佔用的字母不能繫結，紅字會說明原因。S、Ctrl+K 和其他命令的快捷鍵都算佔用。 | rejection：被退回的原因 | `ponder.anchors.customShortcut.rejection` |
| `custom-shortcut-settings` | `custom-shortcut-key` | Alt 是印死的，您挑的是字母 | `ponder.captions.customShortcut.clear` | 錄上之後鍵帽旁邊會多一顆小小的 ✕，按它就把繫結清掉；在您重新錄一顆之前，這條快捷鍵什麼都不執行。 | clear：清除 | `ponder.anchors.customShortcut.clear` |
| `custom-shortcut-settings` | `custom-shortcut-command` | 這份列表為什麼更短 | `ponder.captions.customShortcut.filtered` | 下拉框只列出可在所有頁面使用的命令；依賴特定頁面或面板的命令不會出現。 | commandList：在哪兒都成立的命令 | `ponder.anchors.customShortcut.commandList` |
| `custom-shortcut-settings` | `custom-shortcut-command` | 這份列表為什麼更短 | `ponder.captions.customShortcut.goesQuiet` | 快捷鍵執行時還會再次檢查條件。命令失效或按鍵被佔用時，它不會改做別的事，只會失效。 | commandList：在哪兒都成立的命令 | `ponder.anchors.customShortcut.commandList` |
| `folia-desktop` | `folia-desktop-wallpaper` | 桌布模式 | `ponder.captions.desktop.windowNormal` | 桌面版多出三項功能：視窗層級、系統托盤和遙控視窗。先從普通主視窗開始。 | mainWindow：主窗口 | `ponder.anchors.desktop.mainWindow` |
| `folia-desktop` | `folia-desktop-wallpaper` | 桌布模式 | `ponder.captions.desktop.wallpaper` | 桌布模式會把視窗放到桌面底層，歌詞鋪在桌面上；鍵盤在此模式下不可用。 | page：桌面 | `ponder.anchors.desktop.page` |
| `folia-desktop` | `folia-desktop-wallpaper` | 桌布模式 | `ponder.captions.desktop.wallpaperExit` | 所以退出桌布模式不能靠點視窗。走托盤選單裡的「桌布模式」，或者在命令窗口裡搜同一條命令。 | trayIcon：托盤圖示 | `ponder.anchors.desktop.trayIcon` |
| `folia-desktop` | `folia-desktop-tray` | 系統托盤 | `ponder.captions.desktop.trayIcon` | 托盤圖示位於工作列角落。最小化到托盤後，主視窗不在工作列，但播放和媒體鍵仍正常。 | trayIcon：托盤圖示 | `ponder.anchors.desktop.trayIcon` |
| `folia-desktop` | `folia-desktop-tray` | 系統托盤 | `ponder.captions.desktop.trayMenu` | 托盤選單可在不開啟主視窗的情況下顯示/隱藏視窗、開啟遙控視窗、設定透明和置頂等。桌布模式下，托盤是退出入口。 | trayMenu：托盤選單 | `ponder.anchors.desktop.trayMenu` |
| `folia-desktop` | `folia-desktop-remote` | 遙控視窗 | `ponder.captions.desktop.remote` | 遙控視窗可從命令視窗或托盤開啟；主視窗最小化或進入桌布模式時仍可使用。 | remoteWindow：遙控視窗 | `ponder.anchors.desktop.remoteWindow` |
| `folia-desktop` | `folia-desktop-remote` | 遙控視窗 | `ponder.captions.desktop.remoteChrome` | 遙控視窗有自己的置頂、透明、點選穿透、工作列圖示和自動隱藏設定，與主視窗互不影響。 | remoteWindow：遙控視窗 | `ponder.anchors.desktop.remoteWindow` |
| `folia-shortcuts` | `help-page-shortcuts` | 四個最常用的快捷鍵 | `ponder.captions.onboarding.shortcutK` | {{mod}} + K 開啟命令視窗，功能和設定都可直接搜尋。 | page：命令面板 | `ponder.anchors.pages.commandPalette` |
| `folia-shortcuts` | `help-page-shortcuts` | 四個最常用的快捷鍵 | `ponder.captions.onboarding.shortcutP` | {{mod}} + P 開啟播放佇列；輸入行可篩選，也支援 @artist: 等條件。 | page：命令面板 | `ponder.anchors.pages.commandPalette` |
| `folia-shortcuts` | `help-page-shortcuts` | 四個最常用的快捷鍵 | `ponder.captions.onboarding.shortcutB` | {{mod}} + B 開啟 Lattice；已在 Lattice 時返回。 | page：命令面板 | `ponder.anchors.pages.commandPalette` |
| `folia-shortcuts` | `help-page-shortcuts` | 四個最常用的快捷鍵 | `ponder.captions.onboarding.shortcutG` | Ctrl + G 就是剛才那一下：開啟當前頁面的思索教程。任何時候迷路了，先按它。 | page：命令面板 | `ponder.anchors.pages.commandPalette` |
| `folia-transport` | `help-page-transport` | 不用切回來也能控制播放 | `ponder.captions.onboarding.mediaKeys` | Windows 用 SMTC，Linux 用 MPRIS；系統媒體鍵和媒體浮窗都可控制或顯示當前歌曲。 | page：播放器 | `ponder.anchors.pages.player` |
| `folia-transport` | `help-page-transport` | 不用切回來也能控制播放 | `ponder.captions.onboarding.inAppTransport` | Space 播放/暫停，{{mod}} + ←/→ 切歌；播放頁 ←/→ 快退或快進 5 秒。更多操作用命令窗口。 | page：播放器 | `ponder.anchors.pages.player` |
| `grid-action-button` | `grid-action-button-list` | 點一下開曲目列表 | `ponder.captions.gridActionButton.tap` | 集合頁和海報牆右下角都有這顆按鈕。點一下，曲目列表從右邊切進來 —— 這是它的第一個動作。 | button：右下角那顆按鈕 | `ponder.anchors.gridActionButton.button` |
| `grid-action-button` | `grid-action-button-list` | 點一下開曲目列表 | `ponder.captions.gridActionButton.list` | 列表裡一行一首，點哪首播哪首。本地資料夾的列表頂上還多兩顆排序控制元件。 | listPanel：曲目列表 | `ponder.anchors.gridActionButton.list` |
| `grid-action-button` | `grid-action-button-slide` | 往左滑是第二個動作 | `ponder.captions.gridActionButton.track` | 它背後還藏著一條向左的滑軌，平時看不見 —— 和播放頁右緣那顆手柄是同一個手勢。按住按鈕往左拖。 | track：隱藏的滑軌 | `ponder.anchors.gridActionButton.track` |
| `grid-action-button` | `grid-action-button-slide` | 往左滑是第二個動作 | `ponder.captions.gridActionButton.slideTarget` | 鬆手後開啟本頁篩選，也可在設定 · 快捷操作中改為命令視窗。 | filterBar：本頁篩選 | `ponder.anchors.gridActionButton.slideTarget` |
| `grid-page` | `grid-page-structure` | 頁頭的每個入口 | `ponder.captions.pages.gridHelp` | 左側齒輪開啟幫助頁；有新版本時，更新提示也會出現在這裡。Help 內仍可開啟版本更新說明和本頁 Ponder。 | help：Folia 與幫助入口 | `ponder.anchors.grid.help` |
| `grid-page` | `grid-page-structure` | 頁頭的每個入口 | `ponder.captions.pages.gridTabs` | 中間頁籤切換歌單、電臺、專輯、本地庫、Navidrome 與 Stage。Lattice 圖示只在已有播放佇列時出現。 | tabs：內容來源頁籤 | `ponder.anchors.grid.tabs` |
| `grid-page` | `grid-page-structure` | 頁頭的每個入口 | `ponder.captions.pages.gridSearchBox` | 右側是跨當前來源的歌曲搜尋。輸入後按 Enter 會進入搜尋工作臺；它不會篩選下方的集合海報。 | search：歌曲搜索 | `ponder.anchors.grid.search` |
| `grid-page` | `grid-page-tabs` | 切換來源與專屬操作 | `ponder.captions.pages.gridTabResult` | 切換頁籤後，下方 3D 軌道會換成該來源的集合，並記住各來源最後聚焦的位置。 | tabs：內容來源頁籤 | `ponder.anchors.grid.tabs` |
| `grid-page` | `grid-page-tabs` | 切換來源與專屬操作 | `ponder.captions.pages.gridSourceActions` | 這一組只在當前來源需要時出現，例如本地庫的匯入、重新整理和播放列表匯入，或伺服器庫的重新載入。 | sourceActions：來源專屬操作 | `ponder.anchors.grid.sourceActions` |
| `grid-page` | `grid-page-cards` | 移動焦點並開啟集合 | `ponder.captions.pages.gridCardMove` | 拖動、滾輪或左右方向鍵移動軌道。點非中央海報只會把它移到中央，不會立刻開啟。 | shelf：3D 海報軌道 | `ponder.anchors.grid.shelf` |
| `grid-page` | `grid-page-cards` | 移動焦點並開啟集合 | `ponder.captions.pages.gridCardOpen` | 再次點選中央海報，或按 Enter，才進入集合 GridView；底部文字始終描述當前中央海報。 | focusedCard：當前海報 | `ponder.anchors.grid.focusedCard` |
| `grid-page` | `grid-page-map` | 用地圖總覽全部集合 | `ponder.captions.pages.gridMap` | 點頂部「全部」開啟 GridMap 查看所有集合；{{mod}} + F 或直接輸入可篩選集合。 | map：全部集合地圖 | `ponder.anchors.grid.map` |
| `grid-page` | `grid-page-search` | 搜尋歌曲而不是篩選海報 | `ponder.captions.pages.gridSearchResult` | 提交右上角搜尋後會開啟獨立搜尋工作臺，結果按歌曲列出，可播放、開啟藝人/專輯或加入佇列。 | search：歌曲搜索 | `ponder.anchors.grid.search` |
| `grid-page` | `grid-page-keyboard` | Grid3D 的全部頁面快捷鍵 | `ponder.captions.pages.gridCardKeys` | ← / → 切換中央海報，Enter 開啟當前集合；滾輪和水平拖動執行同樣的焦點移動。 | shelf：3D 海報軌道 | `ponder.anchors.grid.shelf` |
| `grid-page` | `grid-page-keyboard` | Grid3D 的全部頁面快捷鍵 | `ponder.captions.pages.gridPageKeys` | Tab / Shift + Tab 切換頁籤；{{mod}} + K 命令；{{mod}} + B 進 Lattice（需有佇列）；Ctrl + G 本頁 Ponder。 | page：海報牆 | `ponder.anchors.pages.grid` |
| `grid-palette-hotkey` | `grid-palette-hotkey-owner` | 網格上的 S 歸誰 | `ponder.captions.gridHotkey.off` | 在海報牆和集合頁，按字母直接篩選；預設按 S 也是篩選，不會開啟命令視窗。 | toggle：海報牆上用 S 鍵開啟命令視窗 | `ponder.anchors.gridHotkey.toggle` |
| `grid-palette-hotkey` | `grid-palette-hotkey-owner` | 網格上的 S 歸誰 | `ponder.captions.gridHotkey.on` | 開啟後，S 用於開啟命令視窗，其他字母仍用於篩選。 | toggle：海報牆上用 S 鍵開啟命令視窗 | `ponder.anchors.gridHotkey.toggle` |
| `grid-view-card-settings` | `grid-view-card-cover` | 封面怎麼佔這張卡 | `ponder.captions.gridStyle.fullBleed` | 全畫幅封面讓集合頁封面鋪滿卡片，歌名和歌手顯示在漸變遮罩上。 | fullBleed：全畫幅封面 | `ponder.anchors.gridViewCard.fullBleed` |
| `grid-view-card-settings` | `grid-view-card-cover` | 封面怎麼佔這張卡 | `ponder.captions.gridStyle.squareCard` | 只有開啟全畫幅封面後才會顯示「正方形卡片」。開啟後卡片等寬等高，方形封面不會被裁切。 | square：正方形卡片 | `ponder.anchors.gridViewCard.square` |
| `grid-view-card-settings` | `grid-view-card-falloff` | 離中心越遠，衰減到多少 | `ponder.captions.gridStyle.minScale` | 這條滑桿設定外圍卡片的最小縮放比例。調高更易辨認，調低縱深感更強。 | minScale：卡片最小尺寸 | `ponder.anchors.gridViewCard.minScale` |
| `grid-view-card-settings` | `grid-view-card-falloff` | 離中心越遠，衰減到多少 | `ponder.captions.gridStyle.minOpacity` | 同理，這條是「最多淡到多少」。兩條一起決定了這片網格看起來是平鋪的還是有縱深的。 | minOpacity：卡片最小透明度 | `ponder.anchors.gridViewCard.minOpacity` |
| `grid-view-card-settings` | `grid-view-card-falloff` | 離中心越遠，衰減到多少 | `ponder.captions.gridStyle.falloffReset` | 調亂了按這顆恢復預設衰減。它只復位那兩條滑桿，封面形狀那兩個開關不受影響。 | reset：恢復預設衰減 | `ponder.anchors.gridViewCard.reset` |
| `grid-view-edit-mode` | `grid-view-edit-mode-cards` | 進去之後卡片變成什麼樣 | `ponder.captions.gridViewEdit.normalCard` | 常態下卡片底部有兩顆：左邊圓的是播放，右邊那顆是把這首加進佇列。點卡片本身不播放，只是把它移到中央。 | actions：播放與加入佇列 | `ponder.anchors.gridViewCards.actions` |
| `grid-view-edit-mode` | `grid-view-edit-mode-cards` | 進去之後卡片變成什麼樣 | `ponder.captions.gridViewEdit.editCard` | 編輯模式下按鈕移到右上角的紅叉，點選立即移除歌曲，不會彈確認框。 | removeBadge：移除 | `ponder.anchors.gridViewCards.remove` |
| `grid-view-edit-mode` | `grid-view-edit-mode-rename` | 改名什麼時候才算數 | `ponder.captions.gridViewEdit.rename` | 本地和 Navidrome 歌單的改名會在退出編輯模式時提交；中途按 Esc 或關閉頁面會丟失改動。 | page：集合頁網格 | `ponder.anchors.gridViewCards.page` |
| `grid-view-edit-mode` | `grid-view-edit-mode-rename` | 改名什麼時候才算數 | `ponder.captions.gridViewEdit.onlinePlaylist` | 線上的自有歌單走的是另一條路：它是就地編輯，改一下算一下，沒有「退出時提交」這個步驟。同一顆按鈕，兩種來源兩種行為。 | cards：歌曲卡片 | `ponder.anchors.gridViewCards.cards` |
| `grid-view-page` | `grid-view-page-structure` | 集合頁的完整結構 | `ponder.captions.pages.gridViewBack` | 左上角返回按鈕退出當前集合，並清理這次進入使用的導航記錄。Esc 在沒有更內層狀態時也會返回。 | back：返回上一級 | `ponder.anchors.gridView.back` |
| `grid-view-page` | `grid-view-page-structure` | 集合頁的完整結構 | `ponder.captions.pages.gridViewTitle` | 中央標題顯示集合名稱和說明。有資訊面板的集合可點選標題，展開或收起左側詳情。 | title：集合標題與資訊開關 | `ponder.anchors.gridView.title` |
| `grid-view-page` | `grid-view-page-structure` | 集合頁的完整結構 | `ponder.captions.pages.gridViewCards` | 歌曲以可拖動的蜂窩網格鋪開；這不是規則行列列表，卡片位置會圍繞當前焦點重新組織。 | cards：蜂窩歌曲網格 | `ponder.anchors.gridView.cards` |
| `grid-view-page` | `grid-view-page-navigation` | 拖動與鍵盤移動 | `ponder.captions.pages.gridViewPan` | 在空白處拖動整片蜂窩網格；觸控式螢幕同樣可拖。卡片內的按鈕和藝人/專輯連結不會誤觸發平移。 | cards：蜂窩歌曲網格 | `ponder.anchors.gridView.cards` |
| `grid-view-page` | `grid-view-page-navigation` | 拖動與鍵盤移動 | `ponder.captions.pages.gridViewFocus` | 方向鍵按空間方向尋找相鄰卡片並把它帶入焦點；當前焦點也會被記住，返回後不會跳回開頭。 | card：當前歌曲卡片 | `ponder.anchors.gridView.card` |
| `grid-view-page` | `grid-view-page-info` | 集合信息和批量操作 | `ponder.captions.pages.gridViewInfo` | 點選標題開啟資訊面板：封面、建立者和說明在上方，全部播放、加入佇列以及編輯、重掃、匯出等來源專屬動作在下方。 | info：集合資訊與批次操作 | `ponder.anchors.gridView.info` |
| `grid-view-page` | `grid-view-page-filter` | 篩選當前集合 | `ponder.captions.pages.gridViewFilter` | {{mod}} + F 或直接輸入開啟篩選；--play 播放結果，--add 加入佇列；Esc 清空並關閉。 | filter：本頁篩選 | `ponder.anchors.gridView.filter` |
| `grid-view-page` | `grid-view-page-activate` | 開啟或播放卡片 | `ponder.captions.pages.gridViewActivate` | 點卡片只會把它移到中央；播放用卡片上的播放鍵，旁邊是加入佇列。編輯模式下改為右上角的移除按鈕。 | card：當前歌曲卡片 | `ponder.anchors.gridView.card` |
| `grid-view-page` | `grid-view-page-activate` | 開啟或播放卡片 | `ponder.captions.pages.gridViewKeys` | Enter 啟用當前卡片；Esc 依次關閉內層狀態、清除焦點，最後返回上一級。 | card：當前歌曲卡片 | `ponder.anchors.gridView.card` |
| `grid3d-card-style` | `grid3d-card-style-options` | 兩種卡片長什麼樣 | `ponder.captions.gridStyle.grid3dImage` | 「純圖片封面」讓整張卡就是一張封面，歌單名壓在封面底部的漸變裡。 | optionImage：純圖片封面 | `ponder.anchors.grid3dCardStyle.image` |
| `grid3d-card-style` | `grid3d-card-style-options` | 兩種卡片長什麼樣 | `ponder.captions.gridStyle.grid3dCard` | 「拍立得卡片」是預設的樣子：封面縮到上半部，下面留一條邊寫名稱；封面不裁切，但每屏能放的卡片更少。 | optionCard：拍立得卡片 | `ponder.anchors.grid3dCardStyle.card` |
| `help-page` | `help-page-overview` | 思索複雜操作和元件 | `ponder.captions.onboarding.overviewCtrlG` | 第一步：在任何頁面按下 Ctrl + G，就能開啟這一頁的思索。 | page：一頁介面 | `ponder.anchors.onboarding.page` |
| `help-page` | `help-page-overview` | 思索複雜操作和元件 | `ponder.captions.onboarding.overviewWholePage` | 思索會一步一步講解當前頁面：上面有什麼，各在哪裡，可以怎麼操作。您現在看的就是一段思索。 | page：一頁介面 | `ponder.anchors.onboarding.page` |
| `help-page` | `help-page-overview` | 思索複雜操作和元件 | `ponder.captions.onboarding.overviewHover` | 第二步：有些按鈕和元件比較複雜。把指標停在上面，旁邊會出現思索提示。 | capsule：懸停提示 | `ponder.anchors.onboarding.capsule` |
| `help-page` | `help-page-overview` | 思索複雜操作和元件 | `ponder.captions.onboarding.overviewHold` | 第三步：看到提示后，按住 G 不放。進度走滿後，會開啟這個元件的思索；提前鬆手則取消。 | page：一頁介面 | `ponder.anchors.onboarding.page` |
| `help-page` | `help-page-overview` | 思索複雜操作和元件 | `ponder.captions.onboarding.overviewSettings` | 不需要這些提示時，可以在設定中關閉。點下方按鈕可直接開啟設定。 | page：一頁介面 | `ponder.anchors.onboarding.page` |
| `help-page` | `help-page-command-palette` | 命令面板 | `ponder.captions.onboarding.overviewCommandPalette` | 在任何界面，按 Ctrl + K 撥出命令面板。命令面板是應用的主要操作方式。使用命令面板可以在任何頁面進行常用功能調整。 | input：輸入行 | `ponder.anchors.commandPalette.input` |
| `help-page` | `help-page-command-examples` | 常用操作示例 | `ponder.captions.onboarding.overviewExampleVolume` | 例如在任何地方調節音量。 | volume：音量面板 | `ponder.anchors.playerBar.volumeSurface` |
| `help-page` | `help-page-command-examples` | 常用操作示例 | `ponder.captions.onboarding.overviewExampleQueue` | 或者拉起佇列搜尋。 | queueSearch：佇列視窗 | `ponder.anchors.queueCommand.panel` |
| `help-page` | `help-page-command-examples` | 常用操作示例 | `ponder.captions.onboarding.overviewExampleFilter` | 或者直接對當前歌單進行二次檢索，然後送入播放佇列。 | playlistFilter：集合網格 | `ponder.anchors.pages.gridView` |
| `help-page` | `help-page-docs` | 官方文件 | `ponder.captions.onboarding.overviewDocs` | 更多功能和說明，請檢視官方文件站點了解。 | page：一頁介面 | `ponder.anchors.onboarding.page` |
| `import-export-settings` | `import-export-scope` | 它到底帶走了什麼 | `ponder.captions.importExport.scope` | 匯出外觀設定：主題、歌詞動畫、渲染引數、字幕、字型、背景和卡片。 | copy：這一組做什麼 | `ponder.anchors.importExport.copy` |
| `import-export-settings` | `import-export-scope` | 它到底帶走了什麼 | `ponder.captions.importExport.notBackup` | 它只備份外觀：主題、歌詞動畫、渲染引數、字幕、字型、背景和卡片。歌單、曲庫、播放設定、快捷鍵和帳號不在裡面。 | panel：設定 · 備份與匯入 | `ponder.anchors.importExport.panel` |
| `import-export-settings` | `import-export-export` | 匯出 | `ponder.captions.importExport.themeChoice` | 匯出前選擇是否帶主題：AI 主題、自定義主題，或不包含主題。只想分享視覺設定時選「不包含主題」。 | themeChips：帶哪個主題 | `ponder.anchors.importExport.themeChips` |
| `import-export-settings` | `import-export-export` | 匯出 | `ponder.captions.importExport.clipboard` | 兩個按鈕都是複製：一個複製短碼，一個複製可讀 JSON。兩者都是完整配置。 | exportButtons：複製出去 | `ponder.anchors.importExport.exportButtons` |
| `import-export-settings` | `import-export-export` | 匯出 | `ponder.captions.importExport.paste` | 匯入走的是同一個框的反方向：把別人那串碼粘進來，右邊那顆匯入就亮了。 | textarea：配置文本 | `ponder.anchors.importExport.textarea` |
| `import-export-settings` | `import-export-confirm` | 匯入會先問過您 | `ponder.captions.importExport.plan` | 匯入前會按組列出變更，並顯示修改前後的值。每一項都可以單獨取消。 | dialogGroups：按組列出的改動 | `ponder.anchors.importExport.dialogGroups` |
| `import-export-settings` | `import-export-confirm` | 匯入會先問過您 | `ponder.captions.importExport.derived` | 有些改動不會寫在配置裡，但會隨匯入發生：例如切到自定義主題、刪除已上傳字型。它們不能單獨取消，只能取消對應的主改動。 | dialogDerived：您沒挑、卻會被改掉的 | `ponder.anchors.importExport.dialogDerived` |
| `lattice-chrome` | `lattice-chrome-layout` | 這條控制條上有什麼 | `ponder.captions.latticeChrome.intro` | 在牆上展開一張海報，它底部會長出一條播放控制。這條只屬於展開的那張卡，收起來就沒有了。 | chrome：播放控制條 | `ponder.anchors.latticeChrome.chrome` |
| `lattice-chrome` | `lattice-chrome-layout` | 這條控制條上有什麼 | `ponder.captions.latticeChrome.playAndSeek` | 最左邊是播放 / 暫停：這張卡不是當前歌曲時，按它是從這首開始播。底下那條進度條可以直接拖動跳轉。 | play：播放 / 暫停 | `ponder.anchors.latticeChrome.play` |
| `lattice-chrome` | `lattice-chrome-layout` | 這條控制條上有什麼 | `ponder.captions.latticeChrome.openPlayer` | 右端那個斜箭頭回到播放頁。海報上的其它位置是選中和展開，只有這裡會離開 Lattice。 | openPlayer：回到播放頁 | `ponder.anchors.latticeChrome.openPlayer` |
| `lattice-chrome` | `lattice-chrome-shared-slots` | 中間兩個和底欄是同一份 | `ponder.captions.latticeChrome.ends` | 中間四個按鈕，兩端固定是上一首和下一首 —— 這兩個位置不可配置。 | prev：上一首 | `ponder.anchors.latticeChrome.prev` |
| `lattice-chrome` | `lattice-chrome-shared-slots` | 中間兩個和底欄是同一份 | `ponder.captions.latticeChrome.sharedSlots` | 中間那兩個不是另一套按鈕，就是底部控制條右邊那兩個槽位的同一份：同一個動作、同一個圖示、同一套可用性判斷。 | slotPrimary：第一個槽位 | `ponder.anchors.latticeChrome.slotPrimary` |
| `lattice-chrome` | `lattice-chrome-shared-slots` | 中間兩個和底欄是同一份 | `ponder.captions.latticeChrome.swap` | 所以在設定裡把底欄的槽位換掉，這裡也跟著變 —— 不需要、也沒有第二個地方再配一遍。 | slotPrimary：第一個槽位 | `ponder.anchors.latticeChrome.slotPrimary` |
| `lattice-chrome` | `lattice-chrome-bottom-bar` | 卡片看不見時底欄頂上來 | `ponder.captions.latticeChrome.onlyWhenVisible` | 這條控制條只在展開的海報上。海報沒展開，或者展開的那張被滾出了視口，它就不在螢幕上。 | chrome：播放控制條 | `ponder.anchors.latticeChrome.chrome` |
| `lattice-chrome` | `lattice-chrome-bottom-bar` | 卡片看不見時底欄頂上來 | `ponder.captions.latticeChrome.barShows` | 這時候底部控制條會自己頂上來：正在播的那首海報一離開視口，它就出現；滾回去看得見了，它又收起。播放控制不會真的消失。 | bottomBar：底部控制條 | `ponder.anchors.latticeChrome.bottomBar` |
| `lattice-page` | `lattice-page-structure` | 佇列牆、返回與工具 | `ponder.captions.pages.latticeWall` | Lattice 將佇列鋪成不規則海報牆，同一首歌可重複出現；當前歌曲顯示編號和狀態。 | wall：播放佇列海報牆 | `ponder.anchors.lattice.wall` |
| `lattice-page` | `lattice-page-structure` | 佇列牆、返回與工具 | `ponder.captions.pages.latticeBack` | 左上角返回；{{mod}} + B 關閉 Lattice。Esc 先收起展開內容或清除焦點，再按一次返回。 | back：返回 | `ponder.anchors.lattice.back` |
| `lattice-page` | `lattice-page-navigation` | 在無限牆上移動焦點 | `ponder.captions.pages.latticePan` | 在牆面拖動或滾輪平移相機，海報會隨視口動態出現；拖動結束後的慣性不會改變播放佇列順序。 | wall：播放佇列海報牆 | `ponder.anchors.lattice.wall` |
| `lattice-page` | `lattice-page-navigation` | 在無限牆上移動焦點 | `ponder.captions.pages.latticeFocusKeys` | 方向鍵從視口中央選擇最近海報，再按空間方向移動焦點，並自動平移相機讓目標可見。 | pannedPoster：佇列海報 | `ponder.anchors.lattice.poster` |
| `lattice-page` | `lattice-page-poster` | 展開海報並控制播放 | `ponder.captions.pages.latticePosterOpen` | 點選或按 Enter 展開海報。當前歌曲展開後顯示同步歌詞；其他歌曲展開後顯示標題與播放入口，佇列本身不會被重排。 | expanded：展開的歌曲 | `ponder.anchors.lattice.expanded` |
| `lattice-page` | `lattice-page-poster` | 展開海報並控制播放 | `ponder.captions.pages.latticeChrome` | 展開海報顯示播放、額外槽位、時間、進度和返回 Player；觸屏點海報，鍵盤按 Space 顯示或隱藏控制條。 | chrome：播放控制 | `ponder.anchors.lattice.chrome` |
| `lattice-page` | `lattice-page-tools` | 定位、佇列與燈光 | `ponder.captions.pages.latticeTools` | 右下角工具和資料庫牆是同一套：頂上一排圖示是聚焦當前歌曲、打亂佇列、生成主題、播放佇列、回到主頁和前往播放頁，下面是音量、切歌時自動跟隨、燈光開關與快捷鍵說明；向左滑這個按鈕會開啟命令面板。 | toolsPanel：工具面板 | `ponder.anchors.lattice.toolsPanel` |
| `lattice-page` | `lattice-page-tools` | 定位、佇列與燈光 | `ponder.captions.pages.latticeLights` | 燈光關閉後海報退暗，只保留必要層次；這是顯示設定，不會暫停播放或修改佇列。 | wall：播放佇列海報牆 | `ponder.anchors.lattice.wall` |
| `lattice-page` | `lattice-page-keyboard` | Lattice 的完整鍵盤操作 | `ponder.captions.pages.latticePosterKeys` | 收起時 Enter/Space 展開；展開後 Enter 播放/暫停，Space 顯示控制，Esc 收起。 | poster：佇列海報 | `ponder.anchors.lattice.poster` |
| `lattice-page` | `lattice-page-keyboard` | Lattice 的完整鍵盤操作 | `ponder.captions.pages.latticePageKeys` | : + C 當前歌曲；{{mod}} + P 佇列；{{mod}} + B 返回；{{mod}} + K 命令；方向鍵移動。 | page：Lattice | `ponder.anchors.pages.lattice` |
| `lattice-style-settings` | `lattice-style-tint` | 暗角與海報疊色 | `ponder.captions.gridStyle.latticeVignette` | 「邊緣暗角」在佇列拼貼頁面四周壓一層淡淡的暗，把視線收到中間的海報上。它只是顯示效果，不影響佇列本身。 | vignette：邊緣暗角 | `ponder.anchors.latticeStyle.vignette` |
| `lattice-style-settings` | `lattice-style-tint` | 暗角與海報疊色 | `ponder.captions.gridStyle.latticeTint` | 「海報聚焦疊色」會讓播放中、聚焦和懸停的海報更醒目。關閉後，疊色強度和自定義顏色那幾行也會隱藏。 | tint：海報聚焦疊色 | `ponder.anchors.latticeStyle.tint` |
| `lattice-style-settings` | `lattice-style-tint` | 暗角與海報疊色 | `ponder.captions.gridStyle.latticeIntensity` | 開啟之後下面才有「疊色強度」。它是百分比：調到 0 等於沒疊色，調高普通海報越暗、正在播的那張越突出。 | intensity：疊色強度 | `ponder.anchors.latticeStyle.intensity` |
| `lattice-style-settings` | `lattice-style-custom-color` | 換成一個固定顏色 | `ponder.captions.gridStyle.latticeCustomColor` | 預設的疊色是從當前主題算出來的漸變，會跟著換主題一起變。開啟「強制使用自定義顏色」就把它釘死成一個顏色，主題怎麼換都不動。 | customColor：強制使用自定義顏色 | `ponder.anchors.latticeStyle.customColor` |
| `lattice-style-settings` | `lattice-style-custom-color` | 換成一個固定顏色 | `ponder.captions.gridStyle.latticePicker` | 開了它，下面才出現取色器。拖動時海報牆即時跟著變，鬆手才真正存下來。 | picker：取色器 | `ponder.anchors.latticeStyle.picker` |
| `local-folder-actions` | `local-folder-actions-list` | 這一列有什麼取決於您開啟的是什麼 | `ponder.captions.localFolderActions.conditional` | 操作欄隨本地集合型別變化：資料夾可重掃和整理歌曲資訊，本地歌單可匯出，本地專輯或藝術家可編輯實體。 | panel：來源專屬動作 | `ponder.anchors.localFolderActions.panel` |
| `local-folder-actions` | `local-folder-actions-list` | 這一列有什麼取決於您開啟的是什麼 | `ponder.captions.localFolderActions.playAll` | 最上面兩顆任何集合都有：全部播放和加入佇列。頁面上開著篩選時，它們作用於篩出來的那些，按鈕文字會寫出條數。 | playAll：全部播放 | `ponder.anchors.localFolderActions.playAll` |
| `local-folder-actions` | `local-folder-actions-maintenance` | 重掃與整理歌曲資訊 | `ponder.captions.localFolderActions.reimport` | 重新匯入會增量掃描資料夾：新增、更新和移除分別處理，不會重建已有記錄。 | reimport：重新匯入 | `ponder.anchors.localFolderActions.reimport` |
| `local-folder-actions` | `local-folder-actions-maintenance` | 重掃與整理歌曲資訊 | `ponder.captions.localFolderActions.organize` | 「整理歌曲資訊」開啟的是這個資料夾的批次改 tag 面板 —— 一次處理整個資料夾，不是一首一首改。 | organize：整理歌曲信息 | `ponder.anchors.localFolderActions.organize` |
| `local-folder-actions` | `local-folder-actions-delete` | 紅色那顆會刪東西 | `ponder.captions.localFolderActions.remove` | 最下面這顆紅的把這個資料夾從曲庫裡移除。它不刪磁碟上的檔案，但曲庫裡這些歌的記錄、以及它們在歌單裡的位置都會跟著沒。 | remove：從曲庫移除 | `ponder.anchors.localFolderActions.remove` |
| `local-folder-actions` | `local-folder-actions-delete` | 紅色那顆會刪東西 | `ponder.captions.localFolderActions.confirm` | 刪除前會確認；根資料夾和子資料夾的影響範圍不同，確認框會說明。 | panel：來源專屬動作 | `ponder.anchors.localFolderActions.panel` |
| `local-grid-controls` | `local-grid-controls-sources` | 資料夾、專輯、藝術家與本地歌單 | `ponder.captions.localGridControls.sources` | 這一排在本地曲庫內部切換資料夾、專輯、藝術家和本地歌單。它換的是 Grid3D 軌道里的集合型別，不是切換線上音樂來源。 | tabs：本地集合型別 | `ponder.anchors.localGridControls.tabs` |
| `local-grid-controls` | `local-grid-controls-sources` | 資料夾、專輯、藝術家與本地歌單 | `ponder.captions.localGridControls.foldersAndPlaylists` | 「資料夾」保留匯入時的目錄結構；「歌單」是 Folia 儲存在本地的歌單，和線上歌單、Navidrome 歌單彼此獨立。 | playlists：本地歌單 | `ponder.anchors.localGridControls.playlists` |
| `local-grid-controls` | `local-grid-controls-maintenance` | 匯入與重新整理本地曲庫 | `ponder.captions.localGridControls.imports` | 「匯入資料夾」從目錄加入音樂；「匯入歌單」讀取 M3U/M3U8，並用 Folia 能解析到的曲目建立本地歌單。 | imports：匯入檔案 | `ponder.anchors.localGridControls.imports` |
| `local-grid-controls` | `local-grid-controls-maintenance` | 匯入與重新整理本地曲庫 | `ponder.captions.localGridControls.refresh` | 「重新整理」重新掃描已經匯入的根目錄，找出新增、變化和丟失的檔案；它不會再複製一份曲庫。 | refresh：刷新曲庫 | `ponder.anchors.localGridControls.refresh` |
| `local-grid-map-directory-tree` | `local-grid-map-directory-hierarchy` | 目錄層級 | `ponder.captions.localGridMapDirectory.hierarchy` | 這裡按匯入時的目錄重建層級。縮排代表巢狀；只有單個子目錄的長鏈會壓縮顯示，分叉點和直接包含歌曲的目錄仍會單獨列出。 | tree：目錄樹 | `ponder.anchors.localGridMap.tree` |
| `local-grid-map-directory-tree` | `local-grid-map-directory-hierarchy` | 目錄層級 | `ponder.captions.localGridMapDirectory.expand` | 箭頭只展開或收起子目錄，不會改變選擇。標題欄裡的加寬按鈕能給較深的路徑更多橫向空間。 | expand：展開目錄 | `ponder.anchors.localGridMap.expand` |
| `local-grid-map-directory-tree` | `local-grid-map-directory-selection` | 選擇子樹或僅直屬曲目 | `ponder.captions.localGridMapDirectory.selection` | 有子目錄的資料夾會在三種狀態間迴圈：整個子樹、全部不選、只選這個目錄直屬的曲目。葉子目錄只有全選與不選。數量以當前篩選後的地圖為準。 | checkbox：選擇狀態 | `ponder.anchors.localGridMap.checkbox` |
| `local-grid-map-directory-tree` | `local-grid-map-directory-selection` | 選擇子樹或僅直屬曲目 | `ponder.captions.localGridMapDirectory.rootActions` | 匯入根目錄還帶維護操作：重掃該根目錄、恢復被忽略的目錄，或從曲庫移除根目錄。移除曲庫記錄不會刪除磁碟上的音訊檔案。 | rootActions：根目錄維護操作 | `ponder.anchors.localGridMap.rootActions` |
| `local-grid-map-page` | `local-grid-map-structure` | 本地集合地圖 | `ponder.captions.localGridMap.page` | 這是本地曲庫的 GridMap。它把當前分類裡的資料夾、專輯、藝術家或本地歌單鋪成一張蜂窩地圖，而不是隻看 Grid3D 的單條軌道。 | cards：本地集合 | `ponder.anchors.localGridMap.cards` |
| `local-grid-map-page` | `local-grid-map-structure` | 本地集合地圖 | `ponder.captions.localGridMap.cards` | 拖動或滾輪可在地圖上移動。點一張卡會回到 Grid3D 並聚焦它；啟用卡片則直接進入該集合。 | cards：本地集合 | `ponder.anchors.localGridMap.cards` |
| `local-grid-map-page` | `local-grid-map-batch` | 選擇集合並操作其中曲目 | `ponder.captions.localGridMap.openPanel` | 資料夾、專輯和藝術家地圖可點選中央標題開啟批次選擇：資料夾顯示目錄樹，專輯和藝術家顯示扁平列表；本地歌單地圖只提供瀏覽。 | panel：批次選擇面板 | `ponder.anchors.localGridMap.panel` |
| `local-grid-map-page` | `local-grid-map-batch` | 選擇集合並操作其中曲目 | `ponder.captions.localGridMap.batchActions` | 面板會把選中的集合換算成曲目。可以播放、加入佇列、建立本地歌單；在資料夾地圖裡還可移除選中的曲庫記錄。 | actions：操作所選曲目 | `ponder.anchors.localGridMap.actions` |
| `local-grid-map-page` | `local-grid-map-filter` | 篩選與返回 | `ponder.captions.localGridMap.filter` | {{mod}} + F 或直接輸入可篩選地圖。批次選擇與目錄樹會跟隨篩選後的卡片，所以操作只作用於當前可見的選擇。 | cards：本地集合 | `ponder.anchors.localGridMap.cards` |
| `local-grid-map-page` | `local-grid-map-filter` | 篩選與返回 | `ponder.captions.localGridMap.back` | 返回會關閉 GridMap，回到進入前的本地 Grid3D 分類和焦點位置。 | back：返回 Grid3D | `ponder.anchors.localGridMap.back` |
| `local-library-watch` | `local-library-watch-roots` | 監視列表與失效的那一行 | `ponder.captions.libraryWatch.enable` | 開啟後，Folia 會監視已匯入的本地資料夾並自動增量掃描。 | enable：自動掃描 | `ponder.anchors.libraryWatch.enable` |
| `local-library-watch` | `local-library-watch-roots` | 監視列表與失效的那一行 | `ponder.captions.libraryWatch.roots` | 開關底下才展開這張列表，一行一個被監視的根資料夾，下面那行小字是它的真實路徑。 | roots：監視中的資料夾 | `ponder.anchors.libraryWatch.roots` |
| `local-library-watch` | `local-library-watch-roots` | 監視列表與失效的那一行 | `ponder.captions.libraryWatch.warning` | 眼睛表示監視正常；黃色三角表示路徑或許可權有問題，資料夾已停止自動掃描。 | roots：監視中的資料夾 | `ponder.anchors.libraryWatch.roots` |
| `local-library-watch` | `local-library-watch-roots` | 監視列表與失效的那一行 | `ponder.captions.libraryWatch.recheck` | 看到三角就按右邊這顆「重新檢查資料夾」，它會重新掛一遍所有匯入過的資料夾。旁邊那行小字是上一次自動掃描的時間。 | recheck：重新檢查資料夾 | `ponder.anchors.libraryWatch.recheck` |
| `local-metadata-match` | `local-metadata-match-reveal` | 三重條件才出現的一顆鉛筆 | `ponder.captions.localMetadata.conditions` | 手動匹配只在當前卡片是本地歌曲、且指標停在歌名上時顯示。 | card：當前卡片 | `ponder.anchors.gridViewCards.card` |
| `local-metadata-match` | `local-metadata-match-reveal` | 三重條件才出現的一顆鉛筆 | `ponder.captions.localMetadata.pencil` | 滿足之後它浮在歌名右端，只有 65% 不透明度。點開是手動匹配面板，重新給這首歌挑一份正確的標題、歌手和專輯。 | pencil：手動匹配 | `ponder.anchors.gridViewCards.pencil` |
| `local-track-sorting` | `local-track-sorting-fields` | 只有本地資料夾能排序 | `ponder.captions.localTrackSorting.whereOnly` | 排序控制元件只對本地資料夾顯示；其他來源的順序由來源決定。 | sortMenu：排序方式 | `ponder.anchors.localTrackList.sortMenu` |
| `local-track-sorting` | `local-track-sorting-fields` | 只有本地資料夾能排序 | `ponder.captions.localTrackSorting.fields` | 排序方式三選一：檔名、檔案修改時間、專輯內音軌號。選好之後存在本地，換一個資料夾進去還是這個排法。 | menu：排序選單 | `ponder.anchors.localTrackList.menu` |
| `local-track-sorting` | `local-track-sorting-fields` | 只有本地資料夾能排序 | `ponder.captions.localTrackSorting.direction` | 左邊那顆切升序和降序，和排序方式各自獨立。 | direction：升序 / 降序 | `ponder.anchors.localTrackList.direction` |
| `lyric-export` | `lyric-export-scope` | 匯出哪些、哪一份 | `ponder.captions.lyricExport.whatItIs` | 這一頁把本機已有的歌詞打成一個 zip，不聯網下載新的歌詞。 | card：匯出選項 | `ponder.anchors.lyricExport.card` |
| `lyric-export` | `lyric-export-scope` | 匯出哪些、哪一份 | `ponder.captions.lyricExport.effective` | 線上快取是播放過的線上歌曲，匯出的是播放時實際顯示的版本，您匯入或手動匹配的優先。本地曲庫只匯出線上匹配到的歌詞：檔案按音訊檔名命名，按原目錄結構放在 zip 的 local 資料夾裡，解壓到曲庫所在的上一級目錄，就會落在每首歌旁邊。純音樂和沒有歌詞的歌曲會跳過，並寫進 manifest.json。 | scope：匯出範圍 | `ponder.anchors.lyricExport.scope` |
| `lyric-export` | `lyric-export-formats` | 兩種格式與檔名 | `ponder.captions.lyricExport.formats` | .fia 無損，可以直接導回 Folia；LRC 通用，但會丟掉背景和聲和分詞。兩種都勾上，zip 裡就是兩個資料夾。 | formats：匯出格式 | `ponder.anchors.lyricExport.formats` |
| `lyric-export` | `lyric-export-formats` | 兩種格式與檔名 | `ponder.captions.lyricExport.names` | 線上歌詞快取本身不帶歌名。播放過的歌會順手記下歌名，這是第一來源；沒有的再從本機快取過的歌單和佇列裡找，最後才聯網問音樂平臺，查到的結果會記下來，下次不用再問。關掉聯網，查不到歌名的歌曲就以 ID 命名。 | names：文件命名 | `ponder.anchors.lyricExport.names` |
| `lyric-export` | `lyric-export-formats` | 兩種格式與檔名 | `ponder.captions.lyricExport.running` | 開始後這裡顯示進度，按鈕變成取消。關掉命令面板也等於取消：匯出不會在後臺繼續跑。 | run：開始匯出 | `ponder.anchors.lyricExport.run` |
| `lyric-match` | `lyric-match-search` | 換來源，重新搜 | `ponder.captions.lyricMatch.where` | 面板來源頁的「匹配歌詞」開啟這個視窗。標題下面寫著正在給哪一首歌找歌詞。 | header：正在匹配的歌 | `ponder.anchors.lyricMatch.header` |
| `lyric-match` | `lyric-match-search` | 換來源，重新搜 | `ponder.captions.lyricMatch.sources` | 這一排是歌詞來源。點另一個，就在那個來源裡再找一遍。 | sources：歌詞來源 | `ponder.anchors.lyricMatch.sources` |
| `lyric-match` | `lyric-match-search` | 換來源，重新搜 | `ponder.captions.lyricMatch.search` | 視窗開啟時已經搜過一遍。結果不對，就改這裡的字再搜。 | search：搜索 | `ponder.anchors.lyricMatch.search` |
| `lyric-match` | `lyric-match-pick` | 挑一條，先看歌詞 | `ponder.captions.lyricMatch.results` | 每一條是一首找到的歌：歌名、歌手和專輯。歌名旁邊的百分數是它和這首歌有多像。 | results：搜尋結果 | `ponder.anchors.lyricMatch.results` |
| `lyric-match` | `lyric-match-pick` | 挑一條，先看歌詞 | `ponder.captions.lyricMatch.preview` | 點一條，右邊換成它的封面和名字，下面是它的歌詞，跟著正在播放的位置走；角上標著這份歌詞帶不帶逐字、翻譯和羅馬音。 | lyrics：歌詞預覽 | `ponder.anchors.lyricMatch.lyrics` |
| `lyric-match` | `lyric-match-pick` | 挑一條，先看歌詞 | `ponder.captions.lyricMatch.save` | 「儲存」把選中的這一條用到這首歌上；「取消」什麼都不改。 | save：保存 | `ponder.anchors.lyricMatch.save` |
| `lyric-match` | `lyric-match-local` | 本地歌曲多出來的三個開關 | `ponder.captions.lyricMatch.switches` | 給本地檔案匹配時，封面下面多三個開關：「封面」「後設資料」「歌詞」。亮著的那一項用選中的這一條，關掉的保持檔案自己的。 | switches：封面、後設資料、歌詞 | `ponder.anchors.lyricMatch.switches` |
| `lyric-match` | `lyric-match-local` | 本地歌曲多出來的三個開關 | `ponder.captions.lyricMatch.noMatch` | 左下角的「不使用線上資料」讓這首歌只用檔案自己的資訊。 | noMatch：不使用線上資料 | `ponder.anchors.lyricMatch.noMatch` |
| `lyric-style` | `lyric-style-per-style` | 每種樣式有自己的設定 | `ponder.captions.lyricStyle.perStyleOwn` | 每種歌詞樣式都有一組專屬設定，只對這個樣式生效。右邊這一頁就是當前樣式的那一組。 | rows：當前樣式的設定 | `ponder.anchors.lyricStyle.rows` |
| `lyric-style` | `lyric-style-per-style` | 每種樣式有自己的設定 | `ponder.captions.lyricStyle.perStyleSwitch` | 換一種樣式，預覽和這一頁設定一起整頁換掉。不同樣式的設定互不相通；舊樣式調好的值會保留，換回去時還在。 | rows：當前樣式的設定 | `ponder.anchors.lyricStyle.rows` |
| `lyric-style` | `lyric-style-per-style` | 每種樣式有自己的設定 | `ponder.captions.lyricStyle.perStyleWhere` | 在控制頁點歌詞樣式那一行中間，彈出的那一格圖底部的「更多設定」會直接開啟這一頁；也可以用下方按鈕。 | tabs：四頁 | `ponder.anchors.lyricStyle.tabs` |
| `lyric-style` | `lyric-style-monet` | 莫奈：隱藏右側部件 | `ponder.captions.lyricStyle.monetIntro` | 莫奈樣式：左邊歌詞，右邊肖像。最常見的問題是右邊這幾樣東西怎麼關。它們都在莫奈自己的設定裡。 | preview：即時預覽 | `ponder.anchors.lyricStyle.preview` |
| `lyric-style` | `lyric-style-monet` | 莫奈：隱藏右側部件 | `ponder.captions.lyricStyle.monetDescription` | 左下的文字是歌曲描述。關閉「顯示歌曲描述」即可隱藏。 | monetDescription：歌曲描述 | `ponder.anchors.lyricStyle.monetDescription` |
| `lyric-style` | `lyric-style-monet` | 莫奈：隱藏右側部件 | `ponder.captions.lyricStyle.monetHanger` | 肖像上方的圓鈕是拖拽調整按鈕，用來挪動肖像。位置調好後，在「拖拽調整按鈕」裡把它隱藏。 | monetHanger：拖拽調整按鈕 | `ponder.anchors.lyricStyle.monetHanger` |
| `lyric-style` | `lyric-style-monet` | 莫奈：隱藏右側部件 | `ponder.captions.lyricStyle.monetAudio` | 肖像下方是音訊圖案。在「音訊圖案」裡可以隱藏它，「頻譜樣式」可以在柱狀和線條之間切換。 | monetAudio：音訊圖案 | `ponder.anchors.lyricStyle.monetAudio` |
| `lyric-style` | `lyric-style-monet` | 莫奈：隱藏右側部件 | `ponder.captions.lyricStyle.monetBare` | 三項都關掉後，畫面只剩歌詞和肖像。這些開關只屬於莫奈，換到別的樣式時不會出現。 | preview：即時預覽 | `ponder.anchors.lyricStyle.preview` |
| `lyric-style` | `lyric-style-combine` | 背景和歌詞樣式各選各的 | `ponder.captions.lyricStyle.combineTwo` | 背景和歌詞樣式是兩個獨立的選擇。控制頁裡它們是上下兩行：「歌詞樣式」和「背景型別」，各切各的。 | preview：即時預覽 | `ponder.anchors.lyricStyle.preview` |
| `lyric-style` | `lyric-style-combine` | 背景和歌詞樣式各選各的 | `ponder.captions.lyricStyle.combineBackground` | 只換背景：歌詞樣式不動。背景自己的引數在歌詞樣式視窗的「背景」頁。 | backgroundPictures：背景型別 | `ponder.anchors.lyricStyle.backgroundPictures` |
| `lyric-style` | `lyric-style-combine` | 背景和歌詞樣式各選各的 | `ponder.captions.lyricStyle.combineStyle` | 再只換歌詞樣式：剛選的背景留著。任意背景都能配任意歌詞樣式；只有「靜止」樣式不渲染背景。 | preview：即時預覽 | `ponder.anchors.lyricStyle.preview` |
| `lyric-style` | `lyric-style-subtitle` | 通用底部副字幕 | `ponder.captions.lyricStyle.subtitleShared` | 多數歌詞樣式在底部共用這一條副字幕。莫奈、時計和靜止把翻譯排進自己的版面，不用這一條。 | subtitle：通用副字幕 | `ponder.anchors.lyricStyle.subtitle` |
| `lyric-style` | `lyric-style-subtitle` | 通用底部副字幕 | `ponder.captions.lyricStyle.subtitleContent` | 它的設定在歌詞樣式視窗的「字幕」頁，對所有使用它的樣式一起生效。第二行選擇顯示翻譯、羅馬音、羅馬音加翻譯兩行，或不顯示。 | subtitleContent：第二行 | `ponder.anchors.lyricStyle.rowTwo` |
| `lyric-style` | `lyric-style-subtitle` | 通用底部副字幕 | `ponder.captions.lyricStyle.subtitleBlur` | 關閉「非翻譯歌詞新增模糊效果」，副字幕就不再模糊。 | subtitleBlur：第五行 | `ponder.anchors.lyricStyle.rowFive` |
| `lyric-style` | `lyric-style-subtitle` | 通用底部副字幕 | `ponder.captions.lyricStyle.subtitleFont` | 關閉「字幕繼承歌詞字型」後，可以給字幕單獨設定字型和字重；「字幕縮放」單獨調整字號，隨時可用。 | subtitleFollowsFont：字幕字型 | `ponder.anchors.lyricStyle.subtitleFont` |
| `lyrics-animation-settings` | `lyrics-animation-entry` | 換歌詞動畫在哪兒換 | `ponder.captions.lyricsAnimation.where` | 設定 · 外觀最上面這一行「歌詞動畫樣式」是換歌詞樣式的入口，右端寫著現在用的是哪一個。 | entry：歌詞動畫樣式 | `ponder.anchors.lyricsAnimation.entry` |
| `lyrics-animation-settings` | `lyrics-animation-entry` | 換歌詞動畫在哪兒換 | `ponder.captions.lyricsAnimation.playground` | 點開是歌詞樣式視窗。左邊那一大塊是即時預覽，放的就是播放頁真正會渲染出來的樣子；右邊那條窄欄才是設定。 | panel：設定 · 歌詞動畫 | `ponder.anchors.lyricsAnimation.panel` |
| `lyrics-animation-settings` | `lyrics-animation-entry` | 換歌詞動畫在哪兒換 | `ponder.captions.lyricsAnimation.playgroundSections` | 樣式在預覽下面那一架圖裡選。右欄分為歌詞動畫、背景、通用、字幕四頁，「歌詞動畫」頁是所選樣式的引數。 | panel：設定 · 歌詞動畫 | `ponder.anchors.lyricsAnimation.panel` |
| `lyrics-settings` | `lyrics-settings-source` | 歌詞從哪來 | `ponder.captions.lyricsSource.autoBest` | 「自動使用最佳歌詞」會從網易雲、AMLLDB、QQ 和酷狗匹配歌詞，並可能覆蓋來源頁的手動選擇。手動選擇沒有生效時，先檢查這裡。 | autoBest：自動使用最佳歌詞 | `ponder.anchors.lyricsSource.autoBest` |
| `lyrics-settings` | `lyrics-settings-source` | 歌詞從哪來 | `ponder.captions.lyricsSource.priority` | 「本地歌曲歌詞優先順序」這一行的兩段決定本地和線上的歌詞誰優先。本地檔案自帶的歌詞和線上檢索到的同時存在時，按這裡說的來。 | priorityLocal：本地優先 | `ponder.anchors.lyricsSource.priorityLocal` |
| `lyrics-settings` | `lyrics-settings-offset` | 兩個偏移量 | `ponder.captions.lyricsSource.globalOffset` | 「全域性時間偏移」點進去是一整屏的標尺，調的是所有歌的歌詞整體提前或延後多少 —— 一般用來補音效卡或藍牙的固定延遲。 | globalOffset：全域性時間偏移 | `ponder.anchors.lyricsSource.globalOffset` |
| `lyrics-settings` | `lyrics-settings-offset` | 兩個偏移量 | `ponder.captions.lyricsSource.offsetSum` | 來源頁偏移只對當前歌曲有效，全域性偏移長期生效；兩者會相加。 | globalOffset：全域性時間偏移 | `ponder.anchors.lyricsSource.globalOffset` |
| `online-collection-actions` | `online-collection-actions-common` | 線上集合共用的操作 | `ponder.captions.onlineCollectionActions.common` | 線上與伺服器集合都提供「播放全部」和「加入播放佇列」。本頁有篩選時，兩顆按鈕只處理篩選結果，並在文字裡顯示條數。 | playAll：全部播放 | `ponder.anchors.onlineCollectionActions.playAll` |
| `online-collection-actions` | `online-collection-actions-provider` | 操作取決於當前來源 | `ponder.captions.onlineCollectionActions.provider` | 其餘按鈕由當前來源和集合型別決定：Navidrome 可能提供伺服器歌單操作，線上專輯或歌單可能提供收藏、取消收藏或推薦管理。本地檔案重掃和標籤整理不會出現在這裡。 | providerAction：來源專屬操作 | `ponder.anchors.onlineCollectionActions.providerAction` |
| `online-collection-actions` | `online-collection-actions-provider` | 操作取決於當前來源 | `ponder.captions.onlineCollectionActions.destructive` | 只有當前來源支援修改且這個集合允許操作時，才會顯示刪除或移除。它修改的是遠端或伺服器集合，不會刪除本地音訊檔案。 | destructiveAction：刪除或移除 | `ponder.anchors.onlineCollectionActions.destructiveAction` |
| `panel-account-tab` | `panel-account-tab` | 帳戶頁 | `ponder.captions.sidePanel.accountTab` | 帳戶頁管的是當前音樂來源那一側的事。 | tabs：標籤頁 | `ponder.anchors.sidePanel.tabs` |
| `panel-account-tab` | `panel-account-tab` | 帳戶頁 | `ponder.captions.sidePanel.accountTabDetail` | 帳戶頁顯示登入狀態、預設音質和「同步資料」。沒登入時，這裡是一顆「去主頁登入」。 | body：當前標籤頁內容 | `ponder.anchors.sidePanel.body` |
| `panel-controls-tab` | `panel-controls-tab` | 控制頁 | `ponder.captions.sidePanel.controlsTab` | 控制頁最上面是音量一行，下面三格是迴圈、智慧過渡和音訊效果器：前兩格點一下就開關，第三格開啟一個視窗。 | tabs：標籤頁 | `ponder.anchors.sidePanel.tabs` |
| `panel-controls-tab` | `panel-controls-tab` | 控制頁 | `ponder.captions.sidePanel.controlsTabDetail` | 再往下是歌詞樣式、背景型別兩行和「播放頁透明背景」開關，最下面兩行是主題：來源、當前主題、生成 AI 主題和明暗。音訊增益與歌詞偏移在來源頁。 | body：當前標籤頁內容 | `ponder.anchors.sidePanel.body` |
| `panel-controls-tab` | `panel-controls-tab-mode-list` | 全部樣式藏在中間那顆按鈕後面 | `ponder.captions.sidePanel.controlsSteppers` | 這兩行選的是歌詞樣式和背景型別。兩端那對箭頭一次只換到相鄰的一個 —— 十來個樣式排著，這麼翻要翻很久。 | modeRow：歌詞樣式那一行 | `ponder.anchors.sidePanel.modeRow` |
| `panel-controls-tab` | `panel-controls-tab-mode-list` | 全部樣式藏在中間那顆按鈕後面 | `ponder.captions.sidePanel.controlsModeList` | 點中間那一塊，彈出一格圖，直接點想要的那一張。 | modeList：全部樣式 | `ponder.anchors.sidePanel.modeList` |
| `panel-controls-tab` | `panel-controls-tab-mode-list` | 全部樣式藏在中間那顆按鈕後面 | `ponder.captions.sidePanel.controlsModeListFooter` | 這一格圖最底下那一條不是又一張圖 ——「更多設定」開啟的是這一行對應的完整設定，調參就在那兒。 | modeListFooter：更多設定 | `ponder.anchors.sidePanel.modeListFooter` |
| `panel-cover-actions` | `panel-cover-actions-reveal` | 這首歌的三個動作 | `ponder.captions.panelCoverActions.appear` | 封面頁上，歌名下面這一行一直在：左邊是這首歌的幾個動作，右端是回到首頁和設定。換到別的頁，這一行收起來，只在頂上留一顆喜歡。 | coverActions：這一行動作 | `ponder.anchors.sidePanel.coverActions` |
| `panel-cover-actions` | `panel-cover-actions-reveal` | 這首歌的三個動作 | `ponder.captions.panelCoverActions.like` | 心形是喜歡這首歌。當前來源做不了這件事時它是灰的，指標停上去會寫明原因。 | coverLike：喜歡 | `ponder.anchors.sidePanel.coverLike` |
| `panel-cover-actions` | `panel-cover-actions-reveal` | 這首歌的三個動作 | `ponder.captions.panelCoverActions.addToPlaylist` | 星形那顆把當前這首加進歌單。只有當前來源支援歌單時它才在；加不了的時候它是灰的，指標停上去會寫明原因。 | coverPlaylist：加入歌單 | `ponder.anchors.sidePanel.coverPlaylist` |
| `panel-cover-actions` | `panel-cover-actions-reveal` | 這首歌的三個動作 | `ponder.captions.panelCoverActions.playingFrom` | 佇列是從某張歌單或專輯開始播的，這裡就多一枚寫著它名字的按鈕：點一下回到那一頁，並找到這首歌。佇列換成別的歌之後它就不在了。 | coverSource：播放自 | `ponder.anchors.sidePanel.coverSource` |
| `panel-cover-actions` | `panel-cover-actions-right` | 右端：首頁和設定 | `ponder.captions.panelCoverActions.home` | 右端的房子回到首頁的海報牆，面板會先收起。播放不會中斷。 | coverHome：回到首頁 | `ponder.anchors.sidePanel.coverHome` |
| `panel-cover-actions` | `panel-cover-actions-right` | 右端：首頁和設定 | `ponder.captions.panelCoverActions.settings` | 齒輪開啟設定。按下去面板會先收起來，再把設定視窗鋪上來。 | coverSettings：開啟設定 | `ponder.anchors.sidePanel.coverSettings` |
| `panel-cover-tab` | `panel-cover-tab` | 封面頁 | `ponder.captions.sidePanel.coverTab` | 封面頁就是這首歌：大封面，下面是歌名、歌手和專輯，再下面一行動作。這一頁沒有別的內容。 | tabs：標籤頁 | `ponder.anchors.sidePanel.tabs` |
| `panel-cover-tab` | `panel-cover-tab` | 封面頁 | `ponder.captions.sidePanel.coverTabDetail` | 點選歌手或專輯可進入對應集合。點選歌名複製歌曲資訊，按住 Ctrl 點選可開啟來源頁面。 | credits：歌名、歌手、專輯 | `ponder.anchors.sidePanel.credits` |
| `panel-queue-tab` | `panel-queue-tab` | 播放列表頁 | `ponder.captions.sidePanel.queueTab` | 播放列表頁是當前播放佇列的完整列表，頂上一行寫著佇列裡有多少首。 | tabs：標籤頁 | `ponder.anchors.sidePanel.tabs` |
| `panel-queue-tab` | `panel-queue-tab` | 播放列表頁 | `ponder.captions.sidePanel.queueTabDetail` | 點選歌曲即可播放；懸停後可移到下一首、移到隊尾或移除。頂部按鈕可開啟 Lattice 或打亂佇列。這裡不能拖動排序。 | body：當前標籤頁內容 | `ponder.anchors.sidePanel.body` |
| `panel-queue-tab` | `panel-queue-tab-radio` | 私人 FM 下這一格是電臺 | `ponder.captions.sidePanel.queueRadio` | 私人 FM 播放時，這一頁會變成電臺面板，不再顯示佇列。 | tabs：標籤頁 | `ponder.anchors.sidePanel.tabs` |
| `panel-queue-tab` | `panel-queue-tab-radio` | 私人 FM 下這一格是電臺 | `ponder.captions.sidePanel.queueRadioMode` | 頂上那顆按鈕寫的是您現在在哪個電臺模式；點它開啟的是命令窗口裡的模式選擇器，和命令面板給的是同一個。 | fmMode：電臺模式 | `ponder.anchors.sidePanel.fmMode` |
| `panel-queue-tab` | `panel-queue-tab-radio` | 私人 FM 下這一格是電臺 | `ponder.captions.sidePanel.queueRadioActions` | 這一行兩端是丟棄和喜歡。丟棄後服務不會再播放這首，電臺會繼續下一首。 | fmDiscard：丟棄 | `ponder.anchors.sidePanel.fmDiscard` |
| `panel-slide` | `panel-slide-to-palette` | 滑動開啟命令面板 | `ponder.captions.panelSlide.intro` | 這個按鈕底下藏著一條滑軌。按住它，滑軌就會顯出來。 | track：隱藏的滑軌 | `ponder.anchors.panelSlide.track` |
| `panel-slide` | `panel-slide-to-palette` | 滑動開啟命令面板 | `ponder.captions.panelSlide.grabbed` | 按住這個按鈕不放，它背後的滑軌就亮起來了。 | toggle：面板開關 | `ponder.anchors.panelSlide.toggle` |
| `panel-slide` | `panel-slide-to-palette` | 滑動開啟命令面板 | `ponder.captions.panelSlide.threshold` | 往左拖。36 畫素就夠了 —— 到 44 畫素按鈕便不再跟手。 | threshold | — |
| `panel-slide` | `panel-slide-to-palette` | 滑動開啟命令面板 | `ponder.captions.panelSlide.outcome` | 越過那條線鬆手，命令面板就打開了。 | palette：命令面板 | `ponder.anchors.panelSlide.palette` |
| `panel-slide` | `panel-slide-edge-hotspot` | 從邊緣喚出手柄 | `ponder.captions.panelSlide.hotspotIntro` | 觸屏上沒有懸停這回事，所以螢幕邊緣本身就是入口。 | toggle：面板開關 | `ponder.anchors.panelSlide.toggle` |
| `panel-slide` | `panel-slide-edge-hotspot` | 從邊緣喚出手柄 | `ponder.captions.panelSlide.hotspotRevealed` | 在右邊緣附近點一下，手柄會自己出來。 | track：隱藏的滑軌 | `ponder.anchors.panelSlide.track` |
| `panel-slide` | `panel-slide-keyboard` | 用鍵盤開啟 | `ponder.captions.panelSlide.keyboardIntro` | 也可以完全不用指標。 | — | — |
| `panel-slide` | `panel-slide-keyboard` | 用鍵盤開啟 | `ponder.captions.panelSlide.keyboardOutcome` | 直接按 {{mod}} + K，開啟的是同一個視窗。 | palette：命令面板 | `ponder.anchors.panelSlide.palette` |
| `panel-source-tab` | `panel-source-tab-where` | 這一格什麼時候才在 | `ponder.captions.sidePanel.sourceTab` | 本地、Navidrome 或線上來源的歌曲才有這一頁，標籤上寫的是本地、Navidrome 或歌詞；沒有來源資訊時只有四個標籤。 | tabs：標籤頁 | `ponder.anchors.sidePanel.tabs` |
| `panel-source-tab` | `panel-source-tab-where` | 這一格什麼時候才在 | `ponder.captions.sidePanel.sourceInfo` | 最底下是這首歌的來歷：本地歌曲是檔名、大小和位元速率，Navidrome 是 Song ID；線上歌曲沒有這一塊。 | sourceInfo：來源資訊 | `ponder.anchors.sidePanel.sourceInfo` |
| `panel-source-tab` | `panel-source-tab-contents` | 歌詞、時間軸與增益 | `ponder.captions.sidePanel.sourceLyrics` | 歌詞這一行右端是這首歌現有的幾種歌詞，點一段就換，正在用的那份從哪來寫在「歌詞」下面；只有一種時右端直接寫它從哪來，比如歌詞檔案、檔案內嵌或自動匹配。 | sourceLyrics：歌詞 | `ponder.anchors.sidePanel.sourceLyrics` |
| `panel-source-tab` | `panel-source-tab-contents` | 歌詞、時間軸與增益 | `ponder.captions.sidePanel.sourceOffset` | 時間軸偏移按 250ms 調整，也可以直接輸入。它只對當前播放生效；設定裡的全域性偏移會與它相加。 | sourceOffset：時間軸偏移 | `ponder.anchors.sidePanel.sourceOffset` |
| `panel-source-tab` | `panel-source-tab-contents` | 歌詞、時間軸與增益 | `ponder.captions.sidePanel.sourceGain` | 音訊增益就是 ReplayGain，可選關閉、單曲或專輯。名字下面那行小字是這首歌自帶的單曲和專輯增益值；沒有標籤時寫著「未檢測到 ReplayGain」。 | sourceGain：音訊增益 | `ponder.anchors.sidePanel.sourceGain` |
| `panel-source-tab` | `panel-source-tab-export` | 匯入與匯出歌詞檔案 | `ponder.captions.sidePanel.sourceLyricsFile` | 「匯入 / 匯出歌詞」這顆把兩件事合在一個窗口裡，點開再選。它左邊的「匹配歌詞」開啟匹配歌詞的視窗。 | sourceLyricsFile：匯入 / 匯出歌詞 | `ponder.anchors.sidePanel.sourceLyricsFile` |
| `panel-source-tab` | `panel-source-tab-export` | 匯入與匯出歌詞檔案 | `ponder.captions.sidePanel.sourceExportFormats` | 視窗上面是匯入，接受 lrc、vtt、ttml、qrc、yrc、krc、txt 和 Folia 匯出的 .fia；Navidrome 的歌曲不能匯入，窗口裡只有匯出。中間兩塊把這一首導成檔案：.fia 保留逐字時間軸、翻譯、背景和聲和您儲存的分詞，能原樣導回來；.lrc 是增強型 LRC，別的播放器也能讀，但這些 Folia 專有的資訊會丟掉。 | sourceFileDialog：歌詞檔案視窗 | `ponder.anchors.sidePanel.sourceFileDialog` |
| `panel-source-tab` | `panel-source-tab-export` | 匯入與匯出歌詞檔案 | `ponder.captions.sidePanel.sourceExportBatch` | 最底下一行是批次匯出：它會開啟命令面板裡的匯出頁，一次匯出本機快取的所有歌詞。設定 · 儲存與備份「快取詳情」裡「歌詞」那一行也有同一個入口。 | sourceFileDialog：歌詞檔案視窗 | `ponder.anchors.sidePanel.sourceFileDialog` |
| `pinned-commands` | `pinned-commands-slots` | 三個槽位 | `ponder.captions.pinnedCommands.slots` | 三個下拉槽按順序顯示在命令視窗下方，預設是上一首、下一首和佇列。 | slotSecond：槽位 2 | `ponder.anchors.pinnedCommands.slotSecond` |
| `pinned-commands` | `pinned-commands-slots` | 三個槽位 | `ponder.captions.pinnedCommands.unique` | 同一命令只能放一個槽位；空槽保留空位，三個都空時整排隱藏。 | slotThird：槽位 3 | `ponder.anchors.pinnedCommands.slotThird` |
| `pinned-commands` | `pinned-commands-vs-recent` | 固定不等於「最近用過」 | `ponder.captions.pinnedCommands.where` | 這三個下拉配出來的東西長在這兒：命令視窗下面一排三顆固定按鈕，位置永遠不變。點一下就執行，不用打字也不用翻。 | pinnedRow：固定的那三顆 | `ponder.anchors.pinnedCommands.pinnedRow` |
| `pinned-commands` | `pinned-commands-vs-recent` | 固定不等於「最近用過」 | `ponder.captions.pinnedCommands.recent` | 上面的列表和固定按鈕是兩套機制。列表按最近使用情況重排，固定按鈕始終保持原位。 | paletteList：會隨使用重排的列表 | `ponder.anchors.pinnedCommands.paletteList` |
| `pinned-commands` | `pinned-commands-vs-recent` | 固定不等於「最近用過」 | `ponder.captions.pinnedCommands.empty` | 所以兩者各管各的用處：列表應付您臨時要用的東西，那三顆應付您希望每次都在同一個位置的東西。 | pinnedRow：固定的那三顆 | `ponder.anchors.pinnedCommands.pinnedRow` |
| `player-bar` | `player-bar-basics` | 這條膠囊上有什麼 | `ponder.captions.playerBar.basicsIntro` | 播放控制只有這一條膠囊；上一首、下一首、隨機、迴圈和音量都不常駐。 | bar：底部控制條 | `ponder.anchors.playerBar.bar` |
| `player-bar` | `player-bar-basics` | 這條膠囊上有什麼 | `ponder.captions.playerBar.basicsPlay` | 整條上唯一永遠在的按鈕是播放 / 暫停。寬屏時它在最左端；窄到一行放不下時，它落到第二行正中，兩個槽位分列兩側。 | play：播放 / 暫停 | `ponder.anchors.playerBar.play` |
| `player-bar` | `player-bar-basics` | 這條膠囊上有什麼 | `ponder.captions.playerBar.basicsTitle` | 懸停歌名，兩側會顯示上一首和下一首；點箭頭切歌。 | title：曲目標題 | `ponder.anchors.playerBar.title` |
| `player-bar` | `player-bar-basics` | 這條膠囊上有什麼 | `ponder.captions.playerBar.basicsProgress` | 進度條就地拖動或點選跳轉。點膠囊其他任何地方不是暫停，而是進入播放頁；在 Lattice 上則是把視野拉回當前這首。 | progress：進度條 | `ponder.anchors.playerBar.progress` |
| `player-bar` | `player-bar-basics` | 這條膠囊上有什麼 | `ponder.captions.playerBar.basicsSlots` | 剩下的功能都歸右邊這兩個位置。十個動作裡您挑兩個放上去，別的一律不在條上 —— 這就是這裡沒有一排固定按鈕的原因。 | slots：兩個槽位 | `ponder.anchors.playerBar.slots` |
| `player-bar` | `player-bar-basics` | 這條膠囊上有什麼 | `ponder.captions.playerBar.basicsCollapsed` | 移開指標，整條收回成一根進度條。您平時看到的是這個形態，需要控制時靠近它就會展開。 | bar：底部控制條 | `ponder.anchors.playerBar.bar` |
| `player-bar` | `player-bar-basics` | 這條膠囊上有什麼 | `ponder.captions.playerBar.basicsAutoExpand` | 暫停且不在首頁時，控制條會自動展開。恢復播放或回到首頁後，它會收起。 | bar：底部控制條 | `ponder.anchors.playerBar.bar` |
| `player-bar` | `player-bar-height` | 整條的高度可以改 | `ponder.captions.playerBar.heightIntro` | 這條控制條離螢幕底邊有多遠是可以改的，各頁面的歌曲卡片和側邊面板會跟著一起動。 | bar：底部控制條 | `ponder.anchors.playerBar.bar` |
| `player-bar` | `player-bar-height` | 整條的高度可以改 | `ponder.captions.playerBar.heightSettings` | 入口在設定 → 播放頁 → 控制欄。滑桿調整高度，「在播放頁拖動調整」允許直接拖動控制條；命令視窗也能開啟同一設定。 | settings：設定 · 控制欄 | `ponder.anchors.playerBar.bottomUiSettings` |
| `player-bar` | `player-bar-height` | 整條的高度可以改 | `ponder.captions.playerBar.heightDrag` | 進了拖動調整之後，按住膠囊任意位置上下拖。鬆手即生效，而且會被記住。 | raised | — |
| `player-bar` | `player-bar-slots` | 右邊兩個位置可以換 | `ponder.captions.playerBar.slotsIntro` | 進度條右邊這兩個按鈕不是固定的，兩個位置各自獨立。 | slots：兩個槽位 | `ponder.anchors.playerBar.slots` |
| `player-bar` | `player-bar-slots` | 右邊兩個位置可以換 | `ponder.captions.playerBar.slotsWhere` | 在設定裡挑：迴圈、隨機、喜愛、佇列、音量、睡眠定時等十個動作裡任選，選完立刻生效。 | picker：設定裡的選擇器 | `ponder.anchors.playerBar.picker` |
| `player-bar` | `player-bar-shuffle` | 隨機只洗一次牌 | `ponder.captions.playerBar.shuffleIntro` | 這個隨機和別處的不一樣 —— 它不是一個開著就一直生效的模式。 | primarySlot：第一個槽位 | `ponder.anchors.playerBar.primarySlot` |
| `player-bar` | `player-bar-shuffle` | 隨機只洗一次牌 | `ponder.captions.playerBar.shuffleOnce` | 按一下，Folia 把當前佇列原地洗一次牌，洗完這個順序就定下來了。想換個順序就再按一次。 | queue：播放佇列 | `ponder.anchors.playerBar.queue` |
| `player-bar` | `player-bar-volume` | 音量在命令面板里 | `ponder.captions.playerBar.volumeIntro` | 底部控制條上沒有常駐的音量滑塊。 | primarySlot：第一個槽位 | `ponder.anchors.playerBar.primarySlot` |
| `player-bar` | `player-bar-volume` | 音量在命令面板里 | `ponder.captions.playerBar.volumeOpens` | 按這裡開啟的是命令面板裡的音量面板，不是就地彈一個小滑塊。 | volumeSurface：音量面板 | `ponder.anchors.playerBar.volumeSurface` |
| `player-page` | `player-page-layout` | 頁面上有什麼、各在哪 | `ponder.captions.pages.playerLayout` | 播放頁全屏顯示歌詞和視覺化；入口只有底部控制條、右側手柄和展開後的面板。 | page：播放器 | `ponder.anchors.pages.player` |
| `player-page` | `player-page-layout` | 頁面上有什麼、各在哪 | `ponder.captions.pages.playerLyrics` | 中間這塊是歌詞與視覺化。它不是控制元件：點它等於點背景，只切換控制條的顯隱，不會暫停。 | lyrics：歌詞與視覺化 | `ponder.anchors.playerPage.lyrics` |
| `player-page` | `player-page-layout` | 頁面上有什麼、各在哪 | `ponder.captions.pages.playerBarWhere` | 控制條浮在螢幕底部正中，不貼邊。左端是播放/暫停，中間是歌名和進度條，右端兩個位置放什麼由您決定。 | bar：底部控制條 | `ponder.anchors.playerPage.bar` |
| `player-page` | `player-page-layout` | 頁面上有什麼、各在哪 | `ponder.captions.pages.playerToggleWhere` | 側邊手柄貼在螢幕右緣，底邊和控制條對齊。它是一顆圓按鈕，按一下展開右側控制面板。 | toggle：側邊手柄 | `ponder.anchors.playerPage.toggle` |
| `player-page` | `player-page-layout` | 頁面上有什麼、各在哪 | `ponder.captions.pages.playerPanelWhere` | 面板從手柄上方展開，貼著右側。開啟時是這首歌的封面頁，最底下一排是封面、控制、播放列表、帳戶等標籤頁。 | panel：控制面板 | `ponder.anchors.playerPage.panel` |
| `player-page` | `player-page-open-palette` | 叫出命令窗口 | `ponder.captions.pages.playerPaletteSlide` | 手柄背後還藏著一條向左的滑軌。按住手柄往左拖，越過判定線再鬆手，開啟的是命令視窗，不是面板。 | track：隱藏的滑軌 | `ponder.anchors.playerPage.track` |
| `player-page` | `player-page-open-palette` | 叫出命令窗口 | `ponder.captions.pages.playerPaletteOpened` | 命令視窗從螢幕上方落下，水平居中。Folia 把「找功能」這件事全部收在這裡。 | palette：命令窗口 | `ponder.anchors.playerPage.palette` |
| `player-page` | `player-page-open-palette` | 叫出命令窗口 | `ponder.captions.pages.playerPaletteOtherWays` | {{mod}} + K 可隨時開啟命令視窗。播放頁焦點不在輸入框時，按 S 也可以；觸屏先點右緣喚出手柄。 | palette：命令窗口 | `ponder.anchors.playerPage.palette` |
| `player-page` | `player-page-run-commands` | 在命令窗口裡執行 | `ponder.captions.pages.playerCommandFilter` | 視窗開著就直接打字，它按名字、別名和關鍵詞一起篩。↑↓ 選，Enter 執行 —— 不必先想清楚這條命令歸在哪一類。 | palette：命令窗口 | `ponder.anchors.playerPage.palette` |
| `player-page` | `player-page-run-commands` | 在命令窗口裡執行 | `ponder.captions.pages.playerCommandArgument` | 需要引數的命令不會立刻跑。打完命令名按空格，它收成輸入行裡的一枚標籤，游標留在後面等您補引數，補完再 Enter。 | palette：命令窗口 | `ponder.anchors.playerPage.palette` |
| `player-page` | `player-page-run-commands` | 在命令窗口裡執行 | `ponder.captions.pages.playerExecuteCloseFirst` | 執行模式要在命令視窗關閉時進入。先按 Esc 關掉視窗：視窗開著時按冒號，只會把冒號打進輸入框。 | bar：底部控制條 | `ponder.anchors.playerPage.bar` |
| `player-page` | `player-page-run-commands` | 在命令窗口裡執行 | `ponder.captions.pages.playerExecuteMode` | 回到播放頁，焦點不在輸入框時按冒號，命令視窗會直接以執行模式開啟。進入後按 r/v/o/h 執行命令。 | palette：命令窗口 | `ponder.anchors.playerPage.palette` |
| `player-page` | `player-page-shuffle` | 常見問題：怎麼隨機播放 | `ponder.captions.pages.playerShuffleNoSwitch` | Folia 沒有常駐的隨機播放開關；它是一次操作，按下後會打亂當前佇列。 | bar：底部控制條 | `ponder.anchors.playerPage.bar` |
| `player-page` | `player-page-shuffle` | 常見問題：怎麼隨機播放 | `ponder.captions.pages.playerShuffleHow` | 播放頁按冒號進入執行模式，再按 r 打亂佇列；再次執行可換順序。 | palette：命令窗口 | `ponder.anchors.playerPage.palette` |
| `player-page` | `player-page-shuffle` | 常見問題：怎麼隨機播放 | `ponder.captions.pages.playerShuffleSlot` | 如果您常用它，把「隨機佇列」放進控制條右邊那兩個位置之一，以後按一下就行。 | bar：底部控制條 | `ponder.anchors.playerPage.bar` |
| `ponder-basics` | `help-page-ponder` | 您已經在思索裡了 | `ponder.captions.onboarding.here` | 這是當前頁面的思索教程，不是影片。進度條可拖，方向鍵切換關鍵幀，Space 暫停，Esc 退出。 | page：一頁介面 | `ponder.anchors.onboarding.page` |
| `ponder-basics` | `help-page-ponder` | 您已經在思索裡了 | `ponder.captions.onboarding.hover` | 懸停在按鈕或元件上會出現提示。按住 G，進度走滿後開啟對應教程。 | capsule：懸停提示 | `ponder.anchors.onboarding.capsule` |
| `ponder-basics` | `help-page-ponder` | 您已經在思索裡了 | `ponder.captions.onboarding.hold` | 按住不放，進度走滿後開啟教程；提前鬆手會取消。 | page：一頁介面 | `ponder.anchors.onboarding.page` |
| `ponder-basics` | `help-page-whole-page` | 整頁的教程，以及觸屏怎麼辦 | `ponder.captions.onboarding.wholePage` | 不想找元件也行：在任意頁面上按住 Ctrl + G，開啟的是整頁的教程 —— 這一頁上有什麼、各在哪、能怎麼操作。 | page：一頁介面 | `ponder.anchors.onboarding.page` |
| `ponder-basics` | `help-page-whole-page` | 整頁的教程，以及觸屏怎麼辦 | `ponder.captions.onboarding.touchBulb` | 觸屏沒有懸停，所以用右上角燈泡開啟本頁教程。它出現幾秒後會收起，點右上角可再次喚出。滑鼠看不到它是正常的。 | touchBulb：觸屏上的思索按鈕 | `ponder.anchors.onboarding.touchBulb` |
| `ponder-basics` | `help-page-hint-settings` | 看夠了就把提示關掉 | `ponder.captions.onboarding.hintSettings` | 可在設定 · 通用關閉思索提示，或只提示未看過的區域。下方按鈕可直接開啟設定。 | page：設定 | `ponder.anchors.pages.settings` |
| `queue-command-surface` | `queue-command-facets` | @ 把範圍收窄 | `ponder.captions.queueCommand.whatItIs` | {{mod}} + P 開啟佇列視窗。輸入即可篩選，↑↓選擇，Enter 播放。 | input：輸入行 | `ponder.anchors.queueCommand.input` |
| `queue-command-surface` | `queue-command-facets` | @ 把範圍收窄 | `ponder.captions.queueCommand.atSign` | 輸入 @ 可篩選佇列中的歌手或專輯；後面會顯示各項包含的歌曲數。 | suggestions：歌手 / 專輯建議 | `ponder.anchors.queueCommand.suggestions` |
| `queue-command-surface` | `queue-command-facets` | @ 把範圍收窄 | `ponder.captions.queueCommand.narrowed` | 選中後會收成輸入行標籤，列表只顯示該項的歌曲。 | input：輸入行 | `ponder.anchors.queueCommand.input` |
| `queue-command-surface` | `queue-command-batch` | -- 對篩出來的全部下手 | `ponder.captions.queueCommand.flags` | 輸入 -- 可查看批量操作：--remove 移除，--next 移到下一首，--end 移到隊尾。 | input：輸入行 | `ponder.anchors.queueCommand.input` |
| `queue-command-surface` | `queue-command-batch` | -- 對篩出來的全部下手 | `ponder.captions.queueCommand.scope` | 它操作的是篩選出的全部歌曲，不是高亮行。預覽會顯示“將影響 N 首”。 | preview：批次操作預覽 | `ponder.anchors.queueCommand.preview` |
| `queue-command-surface` | `queue-command-batch` | -- 對篩出來的全部下手 | `ponder.captions.queueCommand.guards` | 沒有搜尋詞或 @ 篩選時拒絕執行，避免清空佇列；正在播放的歌曲會排除。 | preview：批次操作預覽 | `ponder.anchors.queueCommand.preview` |
| `queue-settings` | `queue-settings-behavior` | 加到末尾還是加到下一首 | `ponder.captions.queueSettings.append` | 這一行的兩段決定「加入播放佇列」到底加到哪兒。預設是追加到末尾，先聽完手上排著的。 | append：追加到末尾 | `ponder.anchors.queueSettings.append` |
| `queue-settings` | `queue-settings-behavior` | 加到末尾還是加到下一首 | `ponder.captions.queueSettings.next` | 選擇後，新歌曲會插到當前歌曲後面。這個設定會影響卡片、佇列行和命令窗口裡的所有加入佇列入口。 | next：追加到下一首 | `ponder.anchors.queueSettings.next` |
| `queue-shuffle` | `queue-shuffle-no-mode` | 沒有隨機模式，只有打亂佇列 | `ponder.captions.queueShuffle.noMode` | Folia 不提供傳統的隨機播放模式，迴圈按鈕也不會切到隨機。想隨機聽，就打亂當前佇列。 | primarySlot：第一個槽位 | `ponder.anchors.playerBar.primarySlot` |
| `queue-shuffle` | `queue-shuffle-no-mode` | 沒有隨機模式，只有打亂佇列 | `ponder.captions.queueShuffle.once` | 打亂是一次操作：當前佇列原地洗一次牌，之後按新順序播放。想換個順序，再打亂一次。 | queue：播放佇列 | `ponder.anchors.playerBar.queue` |
| `queue-shuffle` | `queue-shuffle-command` | 用命令打亂 | `ponder.captions.queueShuffle.command` | 最快的是命令：命令視窗關著、焦點不在輸入框時按冒號進入執行模式，再按 r。也可以在命令窗口裡搜「打亂佇列」。 | palette：命令窗口 | `ponder.anchors.playerPage.palette` |
| `queue-shuffle` | `queue-shuffle-slot` | 放進控制條按鈕 | `ponder.captions.queueShuffle.slot` | 常用的話，在設定 · 播放頁的「進度條右側按鈕」裡選「隨機佇列」，控制條上就多一顆打亂按鈕。 | primarySlot：第一個槽位 | `ponder.anchors.playerBar.primarySlot` |
| `queue-shuffle` | `queue-shuffle-panel` | 佇列面板上的按鈕 | `ponder.captions.queueShuffle.panel` | 右側控制面板的佇列頁，頂部最右那顆按鈕也會打亂佇列。 | queueShuffle：打亂佇列 | `ponder.anchors.sidePanel.queueShuffle` |
| `queue-shuffle` | `queue-shuffle-pinned` | 固定在命令窗口底部 | `ponder.captions.queueShuffle.pinSlot` | 在設定 · 快捷操作的「快捷命令」裡，把「打亂佇列」放進任意一個槽位。 | slotThird：槽位 3 | `ponder.anchors.pinnedCommands.slotThird` |
| `queue-shuffle` | `queue-shuffle-pinned` | 固定在命令窗口底部 | `ponder.captions.queueShuffle.pinRow` | 它會一直顯示在命令視窗底部，開啟視窗點一下就行。 | pinnedRow：固定的那三顆 | `ponder.anchors.pinnedCommands.pinnedRow` |
| `replay-gain-settings` | `replay-gain-modes` | 三個模式 | `ponder.captions.replayGain.off` | 關閉後不使用檔案裡的 ReplayGain 標籤，每首歌按原始音量播放。 | modeOff：關閉 | `ponder.anchors.replayGain.modeOff` |
| `replay-gain-settings` | `replay-gain-modes` | 三個模式 | `ponder.captions.replayGain.trackAlbum` | 按單曲會讓不同歌曲的響度更接近；按專輯會保留專輯內部的強弱變化。兩種模式都只改播放音量，不改檔案。 | modeAlbum：按專輯 | `ponder.anchors.replayGain.modeAlbum` |
| `replay-gain-settings` | `replay-gain-mirrored` | 同一個值，兩處入口 | `ponder.captions.replayGain.sameValue` | 控制面板來源頁的三個按鈕與這裡共用同一個 ReplayGain 設定，改一處會同步另一處。 | panelModes：同樣那三個模式 | `ponder.anchors.replayGain.panelModes` |
| `replay-gain-settings` | `replay-gain-mirrored` | 同一個值，兩處入口 | `ponder.captions.replayGain.summary` | 來源頁還會顯示這首歌自帶的單曲和專輯增益值；沒有標籤時寫著「未檢測到 ReplayGain」。 | panelSummary：這首歌的增益標籤 | `ponder.anchors.replayGain.panelSummary` |
| `settings-page` | `settings-page-overview` | 設定按用途分組 | `ponder.captions.pages.settings` | 左側按介面、音樂、應用和高階分組列出類別；右側顯示當前類別裡的具體設定。 | page：設定 | `ponder.anchors.pages.settings` |
| `settings-page` | `settings-page-direct-navigation` | 從命令直接跳轉 | `ponder.captions.pages.settingsDirectNavigation` | 不必逐層翻找：在命令面板搜尋設定名稱，Folia 會直接開啟對應分組並滾到準確位置。 | palette：命令面板 | `ponder.anchors.pages.commandPalette` |
| `side-panel` | `side-panel-structure` | 面板裡有什麼 | `ponder.captions.sidePanel.cover` | 面板開啟時是封面頁：這首歌的大封面，下面是歌名、歌手和專輯，再下面一行是它的幾個動作。 | cover：當前封面 | `ponder.anchors.sidePanel.cover` |
| `side-panel` | `side-panel-structure` | 面板裡有什麼 | `ponder.captions.sidePanel.tabs` | 最底下一排是標籤頁：封面、控制、播放列表、帳戶；這首歌有來源資訊時，封面後面多一個來源頁，就是這裡的第二格。裝了帶頁面的模組，後面還會多出它的頁。 | tabs：標籤頁 | `ponder.anchors.sidePanel.tabs` |
| `side-panel` | `side-panel-structure` | 面板裡有什麼 | `ponder.captions.sidePanel.body` | 換到別的頁，頂上那首歌收成一行，點它回到封面頁；中間是這一頁的內容。內容有多高面板就有多高，標籤那一排一直在底邊。 | body：當前標籤頁內容 | `ponder.anchors.sidePanel.body` |
| `side-panel` | `side-panel-tabs` | 換標籤頁 | `ponder.captions.sidePanel.cycle` | 不必去點那一排小格子。面板開著時按 Tab，就在標籤頁之間往後迴圈一格。 | tabs：標籤頁 | `ponder.anchors.sidePanel.tabs` |
| `side-panel` | `side-panel-tabs` | 換標籤頁 | `ponder.captions.sidePanel.cycleReverse` | Shift + Tab 往回一格。迴圈只在當前真的有的那幾頁之間走 —— 來源不同，頁數也不同。 | tabs：標籤頁 | `ponder.anchors.sidePanel.tabs` |
| `sign-in` | `sign-in-entries` | 兩個入口 | `ponder.captions.signIn.homeButton` | 沒有人登入時，主頁中間有一顆「登入」按鈕。它開啟登入視窗，平臺在窗口裡選。 | homeButton：登入 | `ponder.anchors.signIn.homeButton` |
| `sign-in` | `sign-in-entries` | 兩個入口 | `ponder.captions.signIn.pill` | 右下角這一枚一直都在。點左邊的頭像或平臺記號，開啟同一個視窗，停在正在用的平臺上；右邊的箭頭返回播放器。 | pill：切換線上音樂平臺 | `ponder.anchors.signIn.pill` |
| `sign-in` | `sign-in-window` | 選平臺，再登入 | `ponder.captions.signIn.platforms` | 左邊一列是全部平臺。已經登入的那一行右端有頭像；灰著的行不能選，懸停會寫原因。 | platforms：平台 | `ponder.anchors.signIn.platforms` |
| `sign-in` | `sign-in-window` | 選平臺，再登入 | `ponder.captions.signIn.code` | 選中一個平臺，右邊就是它的登入方式。多數是一張二維碼，用那個平臺的手機應用掃；有的要先選方式，有的點一下按鈕去瀏覽器裡登入。 | tile：二維碼 | `ponder.anchors.signIn.tile` |
| `sign-in` | `sign-in-window` | 選平臺，再登入 | `ponder.captions.signIn.steps` | 右下角這一串小圖示是登入走到哪一步：二維碼、手機上確認、讀到帳號。 | steps：步驟 | `ponder.anchors.signIn.steps` |
| `sign-in` | `sign-in-account` | 登入之後 | `ponder.captions.signIn.account` | 已經登入的平臺，這裡是它的帳號。「退出登入」只退這一個平臺。 | account：帳號 | `ponder.anchors.signIn.account` |
| `sign-in` | `sign-in-account` | 登入之後 | `ponder.captions.signIn.switch` | 幾個平臺可以同時登入著。選中的不是正在用的那一個時，多出一顆切換按鈕，把它換成正在用的平臺；右下角那一枚跟著換。 | actions：切換與退出 | `ponder.anchors.signIn.actions` |
| `theme-park` | `theme-park-target` | 您在編輯哪一份主題 | `ponder.captions.themePark.which` | 標題旁邊這一對切換當前編輯的主題：這首歌的 AI 主題，或您儲存的自定義主題。兩邊草稿互不影響，儲存只作用於當前選中的那一份。 | targetToggle：在編輯哪一份 | `ponder.anchors.themePark.targetToggle` |
| `theme-park` | `theme-park-target` | 您在編輯哪一份主題 | `ponder.captions.themePark.reset` | 重置丟掉的是您這一次改的東西，把草稿退回剛開啟時的樣子。它不碰已經儲存下來的那一份。 | reset：重置 | `ponder.anchors.themePark.reset` |
| `theme-park` | `theme-park-colors` | 亮和暗是兩份配色 | `ponder.captions.themePark.twoSides` | 亮色和暗色分別儲存。切換這一項後，下面的顏色、取色器和 HEX 輸入框都會跟著切換。 | modeToggle：亮 / 暗 | `ponder.anchors.themePark.modeToggle` |
| `theme-park` | `theme-park-colors` | 亮和暗是兩份配色 | `ponder.captions.themePark.fourColors` | 每面有背景、主文本、強調色和輔助色四種顏色。點一格，它就進到下方的取色器；取色器頂上那行字寫著這種顏色用在哪裡。 | colorWells：四種顏色 | `ponder.anchors.themePark.colorRows` |
| `theme-park` | `theme-park-colors` | 亮和暗是兩份配色 | `ponder.captions.themePark.recommended` | 最底下「推薦色」那排圓色塊裡，有幾枚是從當前封面算出來的，其餘是這套主題自己的顏色。點一枚直接填進正在選中的那一種。 | recommended：推荐色 | `ponder.anchors.themePark.recommended` |
| `theme-park` | `theme-park-saving` | 儲存為什麼按不動 | `ponder.captions.themePark.blocked` | 儲存有時是灰的，而您正看著的這一頁上沒有任何地方說明原因。原因是主題要有名字，而且亮暗兩面都要有，才存得下去。 | save：保存 | `ponder.anchors.themePark.save` |
| `theme-park` | `theme-park-saving` | 儲存為什麼按不動 | `ponder.captions.themePark.nameLivesHere` | 主題名稱和描述在「資訊」頁；名稱沒填時，這個標籤旁邊有一個小圓點。儲存按鈕點不了，先去那裡填寫名稱。 | tabDetails：資訊那一頁 | `ponder.anchors.themePark.tabDetails` |
| `theme-park` | `theme-park-saving` | 儲存為什麼按不動 | `ponder.captions.themePark.applies` | 儲存自定義主題後，應用會立即切換到它。 | save：保存 | `ponder.anchors.themePark.save` |
| `theme-settings` | `theme-settings-presets` | 預設與自定義 | `ponder.captions.themeSettings.presetDefault` | 「配色主題預設」左邊一段是內建的「墨染 / 素白」，跟著明暗模式在深色和淺色之間自動換。 | presetDefault：內建預設 | `ponder.anchors.themeSettings.presetDefault` |
| `theme-settings` | `theme-settings-presets` | 預設與自定義 | `ponder.captions.themeSettings.presetCustom` | 右邊一段是自定義配色。還沒有自定義主題時它是灰的、按不動；有了之後選中它，播放頁、卡片和麵板都會換成這套顏色。 | presetCustom：自定義配色 | `ponder.anchors.themeSettings.presetCustom` |
| `theme-settings` | `theme-settings-source` | 配色從哪來 | `ponder.captions.themeSettings.source` | 「主題生成來源」在下面「歌曲主題」那一組：AI 推斷或封面取色。沒有配置 API Key 時，這一行下面會多出一句提示和一顆去配置的按鈕。 | source：主題生成來源 | `ponder.anchors.themeSettings.source` |
| `theme-settings` | `theme-settings-source` | 配色從哪來 | `ponder.captions.themeSettings.themePark` | 「開啟 Theme Park」這一行開啟配色編輯視窗，左側是即時預覽。 | panel：設定 · 主題 | `ponder.anchors.themeSettings.panel` |
| `theme-settings` | `theme-settings-source` | 配色從哪來 | `ponder.captions.themeSettings.themeParkTabs` | 右欄有配色、資訊、內容、AI 四頁。配色頁分別儲存亮暗兩套顏色；AI 頁複製提示詞，再把 AI 寫回的 JSON 匯入草稿。 | panel：設定 · 主題 | `ponder.anchors.themeSettings.panel` |
| `theme-settings` | `theme-settings-auto` | 配色什麼時候自己變 | `ponder.captions.themeSettings.followSystem` | 「明暗模式」有三段：淺色、深色、跟隨系統。選跟隨系統，應用按系統的設定自動切換明暗。 | brightness：明暗模式 | `ponder.anchors.themeSettings.followSystem` |
| `theme-settings` | `theme-settings-auto` | 配色什麼時候自己變 | `ponder.captions.themeSettings.autoSwitch` | 「主題自動切換」會在播放有快取主題的歌曲時應用它；開啟它下面縮排的那一行，沒有快取的歌曲也會自動生成主題。 | autoSwitch：主題自動切換 | `ponder.anchors.themeSettings.autoSwitch` |
| `theme-settings` | `theme-settings-auto` | 配色什麼時候自己變 | `ponder.captions.themeSettings.preferCustom` | 「優先使用自定義主題」開啟之後，主題自動切換會被關掉 —— 兩者是互斥的。這就是開了它以後換歌顏色不再變的原因。 | preferCustom：優先使用自定義主題 | `ponder.anchors.themeSettings.preferCustom` |
| `transition-settings` | `transition-settings-enable` | 總開關與兩種模式 | `ponder.captions.transition.enable` | 這一組管的是兩首歌之間怎麼接上。最上面是總開關 —— 它和控制頁裡「智慧過渡」那一格是同一個值，兩處改的是同一件事。 | enable：過渡總開關 | `ponder.anchors.transition.enable` |
| `transition-settings` | `transition-settings-enable` | 總開關與兩種模式 | `ponder.captions.transition.modes` | 「過渡模式」有兩段：Folia Crossfade 淡化切換歌曲，Folia Automix 分析音訊後選擇接點。 | automix：Folia Automix | `ponder.anchors.transition.automix` |
| `transition-settings` | `transition-settings-fallback` | 選了不等於在跑 | `ponder.captions.transition.badge` | 兩段左邊那一小塊字是執行狀態：「完全體」或「相容模式」表示自動混音正在執行；「已退回淡化」表示條件不足，系統改用淡化。 | badge：執行狀態 | `ponder.anchors.transition.badge` |
| `transition-settings` | `transition-settings-fallback` | 選了不等於在跑 | `ponder.captions.transition.notice` | 自動混音需要歌曲快取；提示右端的「開啟歌曲快取」可以就地開啟它。 | notice：缺條件時的提示 | `ponder.anchors.transition.notice` |
| `vis-playground` | `vis-playground-layout` | 左邊是真的在跑的預覽 | `ponder.captions.visPlayground.preview` | 歌詞樣式視窗：左邊是即時預覽，右邊是設定欄。預覽用的是真實渲染器，改動馬上顯示。 | preview：即時預覽 | `ponder.anchors.visPlayground.preview` |
| `vis-playground` | `vis-playground-layout` | 左邊是真的在跑的預覽 | `ponder.captions.visPlayground.pause` | 預覽右上角那顆按鈕把畫面停在當前這一幀，再點一下繼續。調那種只閃一下的效果時用得上，也讓預覽在您讀字的時候不再吃算力。 | pause：暫停預覽 | `ponder.anchors.visPlayground.pause` |
| `vis-playground` | `vis-playground-hotspots` | 三塊您看不見的區域 | `ponder.captions.visPlayground.invisible` | 預覽上有三塊隱藏點選區，沒有邊框、底色或標籤。 | preview：即時預覽 | `ponder.anchors.visPlayground.preview` |
| `vis-playground` | `vis-playground-hotspots` | 三塊您看不見的區域 | `ponder.captions.visPlayground.three` | 指標掃過去它們才顯形：頂上一條是背景，中間一大塊是歌詞動畫，底下一條是字幕。 | hotspotVisualizer：歌詞動畫那一塊 | `ponder.anchors.visPlayground.hotspotVisualizer` |
| `vis-playground` | `vis-playground-hotspots` | 三塊您看不見的區域 | `ponder.captions.visPlayground.jumps` | 點其中一塊，右邊設定欄就跳到對應那一頁。這是這一屏裡最快的走法 —— 指著畫面上您想改的那部分，而不是去讀標籤的名字。 | tabs：四頁 | `ponder.anchors.visPlayground.tabs` |
| `vis-playground` | `vis-playground-common` | 四頁各管什麼，以及「通用」裡有什麼 | `ponder.captions.visPlayground.four` | 設定欄一共四頁：歌詞動畫、背景、通用、字幕。熱區指向的就是其中三頁，所以標籤和畫面是同一份清單的兩個入口。 | tabs：四頁 | `ponder.anchors.visPlayground.tabs` |
| `vis-playground` | `vis-playground-common` | 四頁各管什麼，以及「通用」裡有什麼 | `ponder.captions.visPlayground.common` | 只有一個例外：「通用」沒有自己的熱區，因為它不是畫面的一部分 —— 它裝的是作用於整屏的那些。那一頁只能從這排標籤進。 | tabCommon：通用 | `ponder.anchors.visPlayground.tabCommon` |
| `vis-playground` | `vis-playground-common` | 四頁各管什麼，以及「通用」裡有什麼 | `ponder.captions.visPlayground.fonts` | 「通用」設定歌詞字型、字號和字重。字重預設自動，也可手動指定。 | rowTwo：第二行 | `ponder.anchors.visPlayground.rowTwo` |
| `vis-playground` | `vis-playground-common` | 四頁各管什麼，以及「通用」裡有什麼 | `ponder.captions.visPlayground.previewText` | 第一行挑的是預覽唱什麼。想看看這套字撐不撐得住長句、或者別的文字系統，換一段示例比等一首真歌放到那兒要快。 | rowOne：第一行 | `ponder.anchors.visPlayground.rowOne` |
| `vis-playground` | `vis-playground-common` | 四頁各管什麼，以及「通用」裡有什麼 | `ponder.captions.visPlayground.sectionReset` | 標籤那一行右端的「預設」只退當前這一頁。它不是整個視窗的復位 —— 您在別的頁上調過的東西不會被它帶走。 | sectionReset：預設 | `ponder.anchors.visPlayground.sectionReset` |
| `vis-playground` | `vis-playground-visuals` | 樣式與背景 | `ponder.captions.visPlayground.animation` | 歌詞樣式在預覽下面這一架圖裡選，點一張就換。樣式比一章能講完的多，值得您自己翻一遍，所以這裡不把清單念一遍。 | shelf：樣式 | `ponder.anchors.visPlayground.shelf` |
| `vis-playground` | `vis-playground-visuals` | 樣式與背景 | `ponder.captions.visPlayground.perMode` | 「歌詞動畫」頁是當前樣式自己的引數；換樣式，這一頁也跟著換。 | rows：這一頁的控制元件 | `ponder.anchors.visPlayground.rows` |
| `vis-playground` | `vis-playground-visuals` | 樣式與背景 | `ponder.captions.visPlayground.background` | 「背景」頁是同一套做法：先在這一格圖裡挑背景，再調這個背景。它和歌詞樣式是兩層，各挑各的，任意組合都成立。 | backgroundPictures：背景型別 | `ponder.anchors.visPlayground.backgroundPictures` |
| `vis-playground` | `vis-playground-subtitle` | 字幕 | `ponder.captions.visPlayground.subtitleContent` | 字幕第二行可選：翻譯、羅馬音、羅馬音在上翻譯在下的兩行，或不顯示。莫奈、時計和靜止選兩行時只顯示翻譯。 | rowTwo：第二行 | `ponder.anchors.visPlayground.rowTwo` |
| `vis-playground` | `vis-playground-subtitle` | 字幕 | `ponder.captions.visPlayground.subtitleLegibility` | 下面三行管字幕看不看得清：「字幕透明度」「字幕背景」，以及「非翻譯歌詞新增模糊效果」。 | rowFour：第四行 | `ponder.anchors.visPlayground.rowFour` |
| `vis-playground` | `vis-playground-subtitle` | 字幕 | `ponder.captions.visPlayground.subtitleFont` | 字幕預設跟隨歌詞字型。關閉後，字幕自己的字型和字重設定才會出現；「字幕縮放」一直都在。 | subtitleFollowsFont：字幕字型 | `ponder.anchors.visPlayground.subtitleFont` |
