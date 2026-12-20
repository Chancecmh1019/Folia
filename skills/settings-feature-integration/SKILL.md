---
name: settings-feature-integration
description: Use when adding, changing, refactoring, or reviewing user-facing settings in this repository, especially visual settings, appearance settings, visualizer tuning, background/theme/typography controls, playback/integration/storage/desktop/lab settings, or any setting that should be importable/exportable or invokable from the command palette.
---

# Settings Feature Integration

新增或調整設定時，除了 UI 還要接上匯入匯出、命令面板和設定頁的統一入口。

## First Decision

先把設定分成兩類：

- 視覺相關設定：影響主題、歌詞動畫、背景、透明度、字型、字號、visualizer 模式、visualizer tuning、封面/Monet 背景、預覽表現。
- 功能性設定：影響播放行為、搜尋/導航、整合、儲存、桌面端、實驗功能、面板行為，或本質上是一個可執行動作。

如果一個設定同時有視覺和功能屬性，同時執行兩類接入規則。

## Visual Settings Must Join Import / Export

視覺相關設定（例如主題、字重 `fontWeight`、歌詞動畫、背景、透明度、字號、visualizer tuning）必須接入視覺配置匯入匯出（儲存與備份頁的“備份與匯入”）：

接入點分在兩個檔案，別隻看其中一個：

- UI：`src/components/modal/settings/pages/storage/ConfigTransferRows.tsx`；裝配在同目錄的 `visualConfigTransfer.ts`
  - 匯出入口：`buildCurrentConfig`
  - 匯入應用：`planConfigImport`、`applyImportedConfig`
- 編解碼實現：`src/utils/appearanceCodec.ts`
  - 短碼壓縮：`compressConfig`
  - 短碼解壓：`decompressConfig`
  - JSON 白名單：`validKeys`（在 `decompressConfig` 內部）

subview 只是呼叫方；新增欄位要同時改這兩處，光改 subview 不會進短碼。

例外：歌詞動畫樣式自己的 tuning 不加欄位，也不加短碼。樣式目錄裡有 `tuning.ts`，它的 tuning 就隨 `visualizerTunings` 這一個欄位（短碼 `vt`）匯出、匯入、同步、進 OBS，讀取方都優先用它。配置裡各樣式單獨的 `<mode>Tuning` 字段（如 `classicTuning`）和它們的短碼只為舊版本和舊檔案保留；新樣式不要照著加，`services/sync/*`、`services/obs/visualSettingsConfig.ts`、`utils/appearanceCodec.ts`、`utils/appearanceImportPlan.ts`、`pages/storage/visualConfigTransfer.ts`、`ImportConfirmDialog.tsx` 都不用動。`test/unit/visualizer/tuningBundleTransport.test.ts` 釘住這一點。背景的 tuning 還沒有這樣的欄位，仍然逐個接入。

新增 visualizer tuning（例如 `claddaghTuning`、`monetTuning`、`dioramaTuning`、`pendoloTuning`、`sonnetTuning` 等）或全局字重 `fontWeight` 時通常還要同步（加一整個歌詞動畫樣式的完整清單見 `src/components/visualizer/README.md` 的“加一個歌詞動畫樣式”）：

- 型別和預設值：全域性設定寫在 `src/types.ts`。新歌詞樣式的 tuning 型別和預設值放在樣式自己的目錄裡，和 `tuning.ts` 在一起；現有樣式的寫在 `src/types.ts`（`TiltTuning`、`DEFAULT_TILT_TUNING`），那是按功能放之前的放法
- 對應領域的 `src/stores/use*SettingsStore.ts`（字重/字型在 `useTypographySettingsStore`）：讀取、持久化、setter、resetter；清空自定義字型棧時同步清空字重。歌詞樣式和背景的 tuning 例外：`useVisualizerSettingsStore` 和 `visualizerSettingsPersistence.ts` 不加任何一行，儲存庫欄位和改、恢復預設兩個動作由 `tuning.ts` 的宣告生成
- `src/utils/fontStacks.ts`：通過 `resolveThemeFontWeight(theme, modeFallback)` 在渲染與測量中統一解析
- `src/components/visualizer/<mode>/tuning.ts`：用 `defineVisualizerTuning`（`tuningDefinition.ts`）寫明 `mode`、`defaults`、store 裡的三個欄位名（`settingsKey`、`settingsSetterKey`、`settingsResetterKey`）和 `storage`（儲存鍵 `key`、把存著的值讀成合法設定的 `read`、把一次改動合到現有設定上的 `merge`），並用 `declare module` 把三個欄位的型別加進 `VisualizerTuningSettings`。儲存鍵一旦釋出就不能改名；`test/unit/stores/storeContract.test.ts` 的鍵快照和 `test/unit/visualizer/storedSettingsPins.test.ts` 釘住已有的鍵和讀寫結果。背景寫在 `backgrounds/<mode>/tuning.ts`，用 `defineBackgroundTuning`
- `src/components/visualizer/definition.ts`：不用動。設定面板拿到的是每個樣式都一樣的一組 props（`VisualizerSettingsPanelProps`：`tuning`、`onTuningChange`、`settings`、拖動開始和結束）；面板另外要的資源自己從對應儲存庫取。渲染器要的 tuning 也不用加名字：在 `entry.tsx` 里用自己 `tuning.ts` 的 `read(props.visualizerTunings)` 取，`tuningRegistry.ts` 的型別表也不用加
- `src/components/visualizer/<mode>/entry.tsx`：通過 registry 掛載 renderer 和設定面板（「預設」由歌詞樣式視窗按 `tuning.ts` 的宣告處理，不用寫 reset）
- `src/components/visualizer/window/VisPlayground.tsx` 和 `VisPlaygroundSettingsPanel.tsx`：歌詞樣式和背景的 tuning 不用動（草稿和儲存是通用的，見 `window/useTuningDrafts.ts`）；視窗自己的設定（字號、字幕等）才在這裡透傳和編輯
- `src/i18n/locales/` 下每個語言檔案：補設定文案

不要只把視覺設定寫進 localStorage 或 store；如果使用者會把它理解成“外觀配置的一部分”，它就必須能隨 shortcode / JSON 一起匯入匯出。

已知例外（使用者明確決定，不要按上面的規則補進匯入匯出）：

- bravais 資料庫牆的「透光」偏好（`src/stores/useLibraryWallLookStore.ts` 的 `look` 與 `windowsPerBlock`，設定在「主頁與歌單」頁「Bravais 牆面」一組，`pages/BravaisWallGroup.tsx`）。它影響視覺，但使用者決定不進外觀配置的短碼 / JSON，store 頭部的 `@note` 寫明瞭這一點。它照常接命令面板（`library-wall-look-picker` / `library-wall-windows-picker`）與 bravais 的外觀動作。同一 store 的集合疊頁邊開關 `collectionStackEdges`、資訊條的材質 `seamClear` / `seamStyle` 與牆後畫面的 `backdropLyrics` / `backdropBlur` **不在**這個例外裡，照規則進了匯入匯出（`libraryWallStackEdges` / `libraryWallSeamClear` / `libraryWallSeamStyle` / `libraryWallBackdropLyrics` / `libraryWallBackdropBlur`）。
- 資料庫介面（UI suite）的選擇（`useLibrarySuiteStore`）是介面偏好，不是視覺調參，同樣不進匯入匯出。
- 配置碼也用於 web 版 OBS 連結，所以只加 OBS 頁面看得到的設定。OBS 頁面看不到的外觀設定（例如 Lattice 佇列牆、播放頁控制元件與標題欄、滑鼠指標、透明背景與系統材質、明暗模式、首頁動態背景、場景）不進匯入匯出；看得到的渲染設定裡，幀率上限和輝光模糊量化也是使用者定的不進。每個鍵的去向和原因登記在 `src/services/settingsTransfer/settingDestinations.ts`（D507、D511），以那張表為準；這些設定照常接命令面板。

新增類似的例外時，必須是使用者明確的決定，在登記表裡寫明原因，並在 store 頭部用 `@note` 寫明，防止後來者按規則補回去。

## Functional Settings Must Join Command Palette

功能性設定（如 Electron 更新通道 `updateChannel`選擇、桌面端 Acrylic 背景確認防護、實驗室設定）或可執行動作必須評估並註冊到 command palette：

- 文件：按命令的 `group` 落到 `src/components/command-palette/commands/<group>Commands.ts`（`search` / `playback` / `settings` / `navigation` / `panel` / `visualizer` / `grid`）；自帶介面或語法的單條命令有自己的檔案（如 `queueCommand.ts`、`volumeCommand.ts`）。不要再往 `commandRegistry.ts` 里加命令，它只負責拼接和過濾。
- 構造入口：一律經 `src/components/command-palette/commandFactories.ts` 的 `defineCommand`；「調一個 context 方法后返回 true」用 `createToggleCommand`，其餘優先複用 `createSettingsCommand`、`createPanelCommand`、`createHomeTabCommand`、`createVisualizerCommand`。切換到某個歌詞動畫樣式或背景的那條命令不寫在 `visualizerCommands.ts` 裡：寫在該模式 `entry.tsx` 的 `command`（title、description、keywords）裡，命令清單按 registry 的順序生成；小圖示同理，寫在 `entry.tsx` 的 `glyph` 里。
- 上下文：`CommandPaletteContext` 按 group 分成 `shared` / `search` / `playback` / `navigation` / `panel` / `settings` / `visualizer` 七個名稱空間，命令歸哪個 group 就先在同名名稱空間裡找依賴。需要新能力時同時改 `src/components/command-palette/types.ts` 和 `src/hooks/useCommandPaletteContext.ts`。
- 平臺可見性：只在部分平臺可用的功能寫 `platform: ['electron' | 'win' | 'mac' | 'linux' | 'web']`，不要在過濾函數里加 id 判斷。狀態可見性用 `isAvailable`，兩者職責分開。
- 面板內介面：需要在命令面板裡直接出控制元件（滑塊、圖示網格等）時寫 `surface`，元件用 `load: () => import(...)` 惰性載入，不要在 `CommandPalette.tsx` 里加 `activeCommand.id` 分支。參考 `surfaces/volumeSurface.ts` 與 `surfaces/pickerSurface.ts`。
- 複雜語法：需要 `--flag` / `@facet:value` 時宣告 `syntax`，解析複用 `src/components/command-palette/syntax/`，不要另寫正則。
- 執行模式：明確判斷要不要給 `executeShortcut`。危險、不可撤銷、要花錢或需要確認的操作不給；給了就必須與現有快捷鍵保持 prefix-free，衝突會在建置時拋錯。
- 命令文案：`src/i18n/locales/` 下每個語言檔案都加 `commandPalette.commands.<id>`，缺任何一份都會讓 `test/unit/command-palette/commandRegistryContract.test.ts` 失敗。
- 關鍵詞：寫英文和中文。不要手寫拼音：拼音在建置時從中文生成，手寫的會讓上面的契約測試失敗；英文關鍵詞也不要照抄某種語言的標題。契約測試還檢查每條命令都能只用拉丁字母搜到。資料庫 suite 的外觀動作（manifest 的 `chromeActions`）只能宣告在 `suites/<id>/entry.ts` 或同目錄的 `chromeActions.ts`，拼音外掛只掃這兩種檔案。
- 落地列表：命令是否出現在面板剛開啟時的首屏，由 `commands/index.ts` 的 `DEFAULT_LANDING_COMMAND_IDS` 顯式決定，不取決於它在數組裡的位置。

當前同步服務已經有兩類命令入口：`settings-r2-sync` 開啟儲存設定中的同步服務區域，`sync-now` 觸發 AI 主題同步；新增同步動作時優先複用 `src/services/sync/syncCoordinator.ts`，不要在命令裡直接發請求。

新增設定子檢視時，至少新增一個能開啟該子檢視的 settings command；新增開關或動作時，新增能直接執行的命令，除非該操作危險、不可撤銷或需要複雜確認（例如開啟桌面端 Acrylic 效果需彈窗確認防護）。

例外：開發者設定子檢視（`navigation/settingsNavModel.ts` 的 `developer` 分類）刻意不提供命令入口，因此也不在 `SettingsSubviewId` 裡。它面向的是排查問題時的手動操作，不屬於日常功能性設定；`openSettings(tab, 'developer')` 不可用是預期行為，不要按上面這條補命令。

`isAvailable` 必須與設定 UI 用同一個判斷，不要在命令裡重新推導一遍能力檢測：兩邊判斷不一樣時，命令能把開關存成面板不允許出現的狀態（例如面板按 `transitionCapabilities().stems` 置灰，命令卻只按平臺過濾）。需要新的能力判斷時，經 `useCommandPaletteContext` 透出；結果會隨執行時變化（例如模型下載完成）的，用函式而不是快照值。

## Settings UI Placement

設定視窗（`SettingsModal.tsx`）左邊是分類列表，一個分類一頁：分類在 `src/components/modal/settings/navigation/settingsNavModel.ts`，頁檔案在 `src/components/modal/settings/pages/`。優先放進現有分類，有哪些分類讀那兩處；下面只寫不容易從名字看出來的歸屬：

- 每一頁都是用共用控制元件（`src/components/modal/settings/kit`）畫的。新設定在頁檔案裡宣告成一個選項，用 kit 的 `Row` 加控制元件畫出來；頁只從 `../kit` 引入。
- 資料庫介面（suite）的選擇和只在 bravais 生效時才有意義的設定在「主頁與歌單」頁（`HomePage.tsx`）：后者是「Bravais 牆面」一組 `pages/BravaisWallGroup.tsx`，組 id（錨點）`bravaisSettings`，帶 `available`，只在 bravais 生效時畫出、被搜到。
- 效能取捨和渲染問題的繞行開關放「動畫與效能」頁（`GraphicsPage.tsx`）。
- 更新通道在「通用」頁；聽歌打卡在「連線與整合」頁；備份與匯入在「儲存與備份」頁；本地歌的設定（線上補全開關、本地歌詞優先順序、資料夾監視、`.foliaignore` 規則）在「本地曲庫」頁（各組的行在 `pages/storage/`、`pages/integration/`、`pages/localLibrary/`）。
- 模組頁（`ModsPage.tsx`）的檢視和命令面板的 `mods` surface 共用 `src/mods/market/` 裡的元件，改樣式只改那一處。
- 一組設定的 id 寫在頁檔案宣告的那個組（`SettingsGroupDef`）上。命令和連結要落到的 id 登記在 `src/utils/settingsAnchorModel.ts`，它說這個 id 在哪個分類的頁上；一個 id 只在一頁上宣告。只有桌面端畫的組或行標 `electronOnly`，只在部分機器上畫的帶 `available`（見 `kit/options.ts`），設定搜尋據此不列出。
- visualizer 專屬引數：優先放在模式相鄰設定面板，再由 registry 的 `renderSettingsPanel` 挂回

不要把新設定繼續堆回 `SettingsModal.tsx` 的大 JSX 分支；如果需要新區域，先按 `file-modularization` 拆成相鄰子檢視。

## 還要核對的

- store、儲存鍵、預設值、resetter、匯入恢復是否一致？
- 同步相關設定是否同時接入 `src/services/sync/settingsSnapshot.ts`、`pages/integration/SyncServerRows.tsx` 和對應的命令？
