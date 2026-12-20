---
name: glossary-alignment
description: Use when the user refers to repository-specific spoken terms - home view, grid, player panel, local library, online provider, Stage, OBS, visualizer mode, queue, current song, search state, library suite and bravais wall terms (seam, spine, focus card, see-through windows) - and you need to turn that term into a name you can look up. Maps Chinese/English spoken terms to symbol or module names, not paths.
---

# Glossary Alignment

把口頭術語換成**名字**，再用 rg 搜這個名字找到當前位置（同名太多、分不清定義時才用 ts-code-map 的 cli，見 `codebase-navigation`）。

這裡不寫路徑：檔案會改名、移動、拆目錄，符號名和模組名穩定得多。表裡的名字搜不到時，它已經過期：直接改掉這一行。

## App / 全域性狀態

| 口頭說法 | 名字 |
| --- | --- |
| 主入口 / 總裝配 | `App`，區域邊界看 `AppShell`、`Home`、`PlayerPanel`、`AppOverlays`、`AppDialogs` |
| 當前歌曲 / 播放佇列 | `usePlaybackStore` 的 `currentSong` / `playQueue`（`App` 從這裡讀） |
| 狀態提示 | `useStatusMessageStore`、`setStatusMessage` |
| home/player 切換 / 最後檢視 | `useAppNavigation` |
| 搜尋詞 / 搜尋結果 / 搜尋來源 tab / 首頁 tab | `useSearchNavigationStore` |
| 集合導航棧 / 當前集合 | `useCollectionNavigationStore` |
| 設定彈窗當前頁 | `useSettingsModalStore`（只管 UI 狀態，不存設定值） |
| 某一項具體設定的值 | 按領域找 `use*SettingsStore`：`useAudioSettingsStore`、`useLyricSettingsStore`、`useThemeSettingsStore`、`useTypographySettingsStore`、`useVisualizerSettingsStore`、`useDesktopSettingsStore`、`useInteractionSettingsStore` 等 |
| 主題快速編輯器 | `useThemeQuickEditorStore` |

## 首頁 / 庫

| 口頭說法 | 名字 |
| --- | --- |
| 首頁 / 網格首頁 / 3D 首頁 | `Home` → `buildHomeModel` / `useHomeModel` → `Grid3D` / `GridView` |
| 集合卡片 / 網格導航 / 六邊形 viewport | 網格 suite 的目錄 `suites/grid` |
| 首頁 collection adapter | `gridViewCollectionAdapters` |
| 本地庫首頁面 / 本地 3D 網格 | `LocalGrid3DView`、`localGrid3DModel` |
| Navidrome 首頁面 | `NavidromeGrid3DView`、`useNavidromeGridLibrary` |
| 本地庫掃描 / 索引 / 重掃 | `useLocalLibraryCatalog` → `localLibraryCatalogService`、`localMusicService`、`localLibraryIndex` |
| 本地資料夾 / 本地歌單 / 實體編輯 | `entityEditorModel`、`foliaPlaylistService`（本地歌單已並進 Folia 聚合歌單） |
| 線上 provider 帳號 / 登入 | `useOnlineProviderAccountStore`、`useOnlineProviderPlatform`；登入視窗 `LoginHost`（`App.tsx` 挂一次）、`openLoginWindow`（`loginWindowStore`）；帳戶 controller `useLibraryAccountController` |

## 資料庫 suite / bravais 牆

資料庫（Library）按 headless core 與 UI suite 分開：grid（預設、回退）、bravais（正式新 UI，「一面牆 + 一道縫」）、tui（開發驗證）。
bravais 的口頭說法大多來自它的設計稿（不在儲存庫裡，常用的說法已收進下表）。

| 口頭說法 | 名字 |
| --- | --- |
| 資料庫介面 / UI suite / 換 suite | `useLibrarySuiteStore`（存的是選擇）、`resolveActiveLibrarySuiteId` / `useActiveLibrarySuiteId`（生效的那套）、`chooseLibrarySuite` → `switchLibrarySuite`、設定組 `librarySuite`（在 `HomePage`）；「是不是 bravais」用 `useIsBravaisLibraryActive` |
| 初始選擇 / 回退 suite | `LIBRARY_SUITE_INITIAL_CHOICE`（開發階段 bravais）、`DEFAULT_LIBRARY_SUITE_ID`（grid） |
| 舞台 / stage / 常駐牆 | `BravaisStage`；宿主側 `LibrarySuiteStageSlot`、`resolveLibraryStage`、`LibrarySuiteStageProps` |
| 層 / 層描述 | `BravaisLayer`，由 surface 經 `useBravaisLayerRegistration` 推進 `bravaisStageStore` |
| 牆 / 磁貼 / 窗位以外的空畫框 | `BravaisWall`、`BravaisTile`（種類 `BravaisTileKind`：content / wall / window） |
| 共享 wall 引擎 / 牆面幾何 | `wall` 目錄：`wallSlots`、`rankSlots`、`finiteWall`、`seamPlan`、`flipPlan`、`startTile`、`blockReservedSlots`、`WallTitle` |
| 塊 / slot / rank（嚴格 rank） | `WallSlot`、`rankSlots`；12×8 塊的模板 `blockTemplates` |
| 有限牆 / 有限拼貼 / 退化（過濾中） | `planFiniteWall`、`planBravaisFinite`；層的 `mode: 'finite'` |
| 無限牆 / 無限拼貼 / 迴圈偏移 | `getInfiniteSlotItem`、`getStartWrapOffset`；層的 `mode: 'infinite'` |
| 翻牌 | `planFlip`、`diffDisplays`、`resolveTileTransition`；磁貼只轉內容層 |
| 起點磁貼 | `setBravaisPendingOrigin` / `takeBravaisPendingOrigin`、`recordPushOrigin`（`beforePush`）、`resolveStartSlotKey` |
| 聚焦卡 / 塊內讓位 | `useBravaisFocus`、`BravaisFocusCardBody`、`layoutFocusedBlock`（`blockReflows`）、`revealRect` |
| 縫 / 裂縫 | `BravaisSeam`、`useBravaisSeam`、`BravaisSeamContent`；開口目標 `resolveSeamTarget` |
| 資訊條 / 書脊 / 摺疊（縫的開口等級） | `BravaisSeamLevel` 的 `full` / `spine` / `hidden`，全局 store `useBravaisSeamStore`；外觀動作 `bravais-seam-full` / `-seam-spine` / `-seam-hide` |
| 首頁窄縫 / 縫裡的搜尋框 | `BravaisSeamHome`、`BravaisSeamSearch` |
| 縫只開在塊邊界 / 相機讓位 / 邊緣收起、就地重開 | `blockSeamPlan`、`getSeamGeometry`、`getSeamSplitOffsets`；外觀動作 `bravais-seam-here` |
| 播放條安全區 | `useBravaisPlayerSafeArea` |
| 面板（列表面板 / 目錄樹面板） | `BravaisListPanel`、`BravaisDirectoryPanel`（`useBravaisDirectoryPanel`、`BravaisHomeDirectory`）；面板 history `openBravaisPanel` / `bravaisPanelHistory`（記錄標記 `bravaisPanel`） |
| 批量模式 | 目錄樹面板開著時的首頁本地層；core 側 `useLibraryDirectorySelection` |
| 管理隱藏檢視 | `useLibraryDirectoryVisibility`（`browse` / `manage` / `manage-hidden-only`） |
| 表單態（改名、刪除確認、加入歌單） | `reduceBravaisForm`、`BravaisSeamFormView` |
| 縫裡的帳戶入口（點了開啟登入視窗） | `BravaisSeamAccountSwitcher`（`useBravaisHomeAccount`）；窗口本身 `LoginHost`，`openLoginWindow` |
| 移除的兩段翻牌 | `detectRemovedEntries`、`maskRemovedEntries` |
| 整牆出場 / 入場（換頁籤、從搜尋 / 播放頁進出） | `planWallWave`、`BravaisEntrance`；換層種類 `resolveShiftKind`（push / back / replace / enter / exit） |
| 降低動態效果（bravais） | `resolveBravaisReducedTransitions` |
| 面包屑 / 跳層 | `BravaisSeamCrumbs`、`buildBravaisCrumbs`、`useBravaisPopTo`；契約 `onPopTo`、`trail`（`projectNavigationTrail`）；導航層 `popCollectionTo` |
| 緊鄰往返摺疊（N1）/ 去環 | `resolveCollectionPush`（push / back / noop）、`popCollectionLayer`、`findLayerBaseIndex` |
| 佈局記憶 / 忘掉布局 | `readBravaisLayout` / `writeBravaisLayout`；manifest 的 `layout.forget` |
| 外觀動作 / suite-chrome | manifest 的 `chromeActions`、`useLibrarySuiteChromeRegistration`、`useBravaisChromeActions`；命令 `bravais-<id>` |
| 透光 / 透光檔位（實色 / 部分透明 / 全透明）/ 每塊窗數 | `useLibraryWallLookStore`、`LibraryWallLook`、`useBravaisWallLook`；外觀動作 `bravais-wall-look` |
| 疊頁邊 / 集合疊頁邊（集合磁貼右下錯開的頁邊） | `bravaisTileForm` 的 `stack`、`.bravais-tile-face.is-stack`、根節點 `has-stack-edges`；設定 `useLibraryWallLookStore.collectionStackEdges` |
| Bravais 分組 / Bravais 牆面設定 | `BravaisWallGroup`、錨點 `bravaisSettings`、命令 `settings-bravais` |
| 窗 | 保留位 `blockReservedSlots`、`resolveReservedPerBlock`；磁貼種類 `window` |
| 底板（按塊 SVG） | `BravaisBlockPlates`、`useBravaisBlockPlates`、`bravaisBlockPlate` |
| 遮擋播放頁 / 實色檔解除安裝 visualizer | `reportPlayerOcclusion`、`useLibraryPlayerOcclusionStore`、`shouldMountPlayerVisualizer` |
| 牆後的畫面（透出的 visualizer 畫不畫歌詞、模糊） | `reportPlayerBackdrop`、`selectLibraryPlayerBackdrop`、`playerVisualizerBackdrop` |
| 資訊條樣式 / 透明資訊條（縫的材質、預設） | `seamStyle`、`seamClear`、`libraryWallSeamStyle`、`bravaisSeamLooks.css` |
| 佇列牆 / Lattice | `Lattice`、`PosterWall`（獨立的 app 檢視，只和 bravais 共享 wall 引擎） |

## 面板 / 搜索 / 彈窗

| 口頭說法 | 名字 |
| --- | --- |
| 搜索工作台 / 搜尋結果頁 | `SearchWorkspace` |
| 右側播放器面板 / unified panel | 入口 `PlayerPanel` → `buildPlayerPanelModel`；舊實現仍在 `UnifiedPanel` |
| 封面 / 控制 / 佇列 tab 等 | `panelTab` 目錄下的 `*Tab` |
| overlay / dialog 總裝配 | `AppOverlays` + `buildAppOverlaysModel`、`AppDialogs` + `buildAppDialogsModel` |
| 設定彈窗 | `SettingsModal`；外觀匯入匯出在 `ConfigTransferRows`、`visualConfigTransfer` |
| 命令面板 | `commandRegistry`、`CommandPalette`、`useCommandPaletteContext` |
| 加入歌單 | `AddToPlaylistHost` |

## 播放 / 外部界面

| 口頭說法 | 名字 |
| --- | --- |
| 播放 transport / queue / audio bridge | `usePlaybackTransportController`、`usePlaybackQueueController`、`usePlaybackAudioBridge`、`usePlaybackVisualizerBridge` |
| 線上播放 / 播放源适配 / 預取 | `onlinePlayback`、`playbackAdapters`、`prefetchService` |
| Stage 模式 / 外部播放器控制 | `useStagePlaybackController`、`appStageHelpers`、`stagePlayerSnapshot` |
| Now Playing / PlayerCap | `useNowPlayingSource`、`usePlayerCapSource`、`nowPlayingProvider`、`playerCapProvider` |
| OBS 瀏覽器源 | `useObsBrowserSourcePublisher`、`obsBrowserSource` |
| 遠端控制 / 影片匯出 | `useElectronVideoExportController`、`electronVideoExport` |

## 線上音樂

| 口頭說法 | 名字 |
| --- | --- |
| 線上歌曲的一切（搜尋/歌詞/音訊/歌單/帳戶） | `omni` —— 這是公共邊界，普通呼叫只經過它 |
| 某個平臺的 provider | `kugouProvider`、`qqProvider`、`bodianProvider`、`ytmProvider`、`spotifyProvider` 等，都在各自的 `sources/<id>/`；請求在各自的 `*Transport`（例如 `sources/qq/core/qqTransport.ts`）—— 實現邊界，UI/hook/store 不應直連 |
| provider 註冊 / 帳號快取 | `providerRegistry`（執行時的登入檔；平臺是 `sources/<id>/` 下的音源模組，經 `folium.sources.register` 註冊進來，內建的在受信表 `builtinSources.cjs` 里）、`providerAccountCache`、`providerStorage` |
| 探索頁 | `ExploreSurface`、`useExploreFeedStore`；平臺那邊是 `*Explore`（`createNeteaseExplore` 等）和 `exploreReads` |
| Navidrome / Subsonic | `navidromeService` —— **不是** Omni provider |

## 歌詞 / Visualizer

| 口頭說法 | 名字 |
| --- | --- |
| 歌詞解析 / 原始格式 | `parserCore` 和 `src/workers` 下的 parser worker；visualizer 不負責解析 |
| 短句 / render end / fast reveal | `renderHints` |
| CJK 語義分組 / sticky 標點 | `cjkSemanticLayout` |
| 逐字 / grapheme timing | `graphemeTiming` |
| visualizer 統一入口 / 背景 | `VisualizerRenderer`、`VisualizerBackgroundRenderer` |
| visualizer shared props / tuning | `tuningRegistry`，以及 visualizer 目錄下的 `definition` |
| 某個模式 | 模式目錄下的 `entry.tsx`；內建模式的 id 清單是 `BUILTIN_VISUALIZER_MODES`（registry 啟動時和目錄核對），別信文件裡抄的列表 |
| 字型棧 / 顏色混合 | `fontStacks`、`colorMix` |

## 持久化 / 同步 / 部署

| 口頭說法 | 名字 |
| --- | --- |
| 同步 / R2 / 主題 registry | `syncCoordinator`、`syncClient`、`syncRepository`、`settingsSnapshot`、`themeSyncRegistry` |
| IndexedDB / 各類快取 | `appDatabase`、`binaryAssetStore`、`coverCache`、`themeCache` |
| Electron 主程序 / bridge | `electron/` 下的 `main.cjs`、`preload.cjs`、`stageApi.cjs`；各平臺的橋在它音源模組的 main 入口（`sources/<id>/main/`） |
| Sync Server | `sync-server/src/` 下的 `app.ts`（路由/協議）、`node.ts`、`cloudflare.ts`、`d1-emulator.ts`；Worker 包裝在 `worker/index.ts` |
| Docker Web stack | `deploy/docker/` |

## 名字對不上時的判斷順序

0. 說的是一個功能（某個平臺、登入、探索頁、某個歌詞樣式）→ 先找這個功能自己的目錄，新程式碼按功能放在一起。
1. 帶“頁面 / 檢視 / 彈窗 / tab” → 先看 `components/app/*`，再看具體展示元件。
2. 帶“狀態 / 導航 / 偏好 / 當前模式” → 先看 `hooks` 和 `stores`。
3. 帶“模型 / 裝配 / 派生” → 找相鄰的 `build*` / `create*`。
4. 帶“接口 / provider / 快取 / 播放流程” → 先看 `services`；線上歌曲一律先看 `omni`。
5. 帶“型別 / 列舉 / 共享結構” → 先看 `types`。
6. 以上都不中 → rg 全文搜這個詞（含中文說法，語言檔案和文件裡常有）。

## 容易搞錯的幾個

- 別把首頁邏輯都歸給 `Home`，`buildHomeModel`、collection adapters、導航 store 各有分工。
- 別把“右側面板”只理解成某個 tab，入口是 `PlayerPanel` + `buildPlayerPanelModel`。
- 別把 Navidrome 當成 Omni provider，也別讓普通線上呼叫繞開 `omni`。
- 別以為 `App.tsx` 里有 visualizer 模式的 switch，registry 從 `entry.tsx` 自動發現。
- 別把精確播放時間當 React state，連續值走 MotionValue / ref / canvas。
- 別找“統一的設定 store”，它已經按領域拆開了。
- 別把 bravais 的「面板」當成右側播放器面板：前者是縫展開成的列表 / 目錄樹（`BravaisListPanel` / `BravaisDirectoryPanel`），后者是 `PlayerPanel`。
- 別把 bravais 的「過濾」和「全域性搜尋」混為一談：過濾是命令面板內聯框（`useGridCommandFilter`，會話裡的過濾詞），全域性搜尋提交後去 `SearchWorkspace`，離開牆。
- 別在 `useLibrarySuiteStore` 的原始值上判斷「當前是哪套 suite」，它可能是本建置沒有的 id；用 `resolveActiveLibrarySuiteId`。
