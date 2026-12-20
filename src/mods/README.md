# src/mods

Folium 模組系統在窗口裡的一半。主程序那一半在 `electron/modSystem/`。這份檔案講 Folium 2 下模組系統由哪些部分組成、各類模組怎麼裝怎麼跑，
以及它和應用相連的接入點；寫模組的人看 `mods/README.md`（Folium 1 的完整參考）、`docs/folium/`（`api.md` 是生成的介面一覽，
`sources.md` 是音源模組的開發指南）。現行方案是 `dev/folium/folium-2-plan.md`，和這裡對不上時以方案和程式碼為準。

## 目錄

- `folium/`：契約與適配層。`contract.ts`（client 入口）、`mainContract.ts`（main 入口）只有型別，由 `npm run folium:types` 生成
  `mods/folium.d.ts`、`npm run folium:api` 生成 `docs/folium/api.md`；`folium/sources/` 是音源接口（`folium.sources`）的契約與校驗；
  `folium/registries/` 把模組登記的東西接到應用上；`folium/deprecated/` 是讓為 Folium 1.5 寫的模組照舊能用的舊名字相容層（主程序那一半是
  `electron/modSystem/deprecated.cjs`）。
- `runtime/`：載入和守著模組的執行時：client 的載入順序（`clientLoader.ts`）、第一屏等多久（`mainWindowStart.ts`）、計時與出錯隔離
  （`guard.ts`）、音源的開關與清除資料（`sourceSwitches.ts`），以及只在主視窗裝的宿主層（`hostEvents.ts`、`hostAccount.ts`、`omni/`、
  `queue/`、`equalizer/`、`visualizer/` 等，是對應 `folium.*` 成員的來源）。
- `manager/`：「設定 → 模組」頁與命令面板裡的模組面板（總開關、模組列表、從 zip 安裝、簽名標籤、呼叫統計、佔用）。
- `params/`：模組設定的值；`export/`：影片匯出視窗的頁面；`ipc.ts`：窗口裡唯一讀 `window.electron.mods` 這座橋的地方；
  `types.ts`：橋上的型別；`useModsStore.ts`：模組列表的 store。

## 兩個版本、兩類模組

- **`folium: 1`**：為 Folium 1.x 寫的模組照舊載入。介面凍結在 1.10（程式碼裡是 `foliumShared.json` 的 `foliumOneVersion`），
  之後只修錯不加成員；1.5 的舊名字和 `folium.internals` 照舊能用、照舊標廢棄，`deprecated/` 里「Folium 2 刪除」的那份清單
  改期到以后的 major（方案 §9）。
- **`folium: 2`**：清單多了 `sources`、`locales`、`assets`、`secrets`、`contexts`、`native`（方案 §5.1）。聲明瞭 `sources` 的是
  **音源類模組**：它在 client 里 `folium.sources.register`，main 入口拿到音源專用的 `api`（`api.net`、`api.media`、`api.cache`、
  `api.legacy` 等，方案 §5.5）。音源類模組按類別豁免網路與儲存的許可權和限額、自成一組先於普通模組啟動、只有自己變了才過載（方案 §5.2）。
  `mods/folium.d.ts` 的 Sources、Source main API 兩節和清單的音源欄位和別的穩定介面一樣只加不改（D513）。
- 普通模組（不宣告 `sources` 的，不論 1 還是 2）的許可權、限額、簽名標籤、啟用確認和 Folium 1 一樣。

## 模組從哪裡來（層級）

`types.ts` 的 `ModTier`：

| 層級 | 在哪 | 怎麼對待 |
| --- | --- | --- |
| `builtin` | 安裝包的 `resources/builtin-mods/`（開發時是 `npm run sources:build` 出的 `dist-mods/`），內建音源都是，原始碼在 `sources/<id>/` | 不受總開關影響，不彈啟用確認，不算內容摘要也不驗籤（來源由安裝包保證），預設啟用（清單寫了 `offByDefault` 的預設停用）；可以在「設定 → 音源」單個停用或只用於匹配 |
| `override` | 使用者模組目錄裡同 id 的副本 | 官方簽名校驗通過、版本更高、使用者確認過一次，才替代內建副本；否則繼續跑內建的，「設定 → 音源」寫明原因 |
| `user` | `userData/mods`（「從 zip 安裝」裝到這裡） | 第三方模組：要總開關開著、使用者確認過啟用，內容變了要重新確認。安裝包沒帶某家內建音源時，聲明瞭 `sources[].claims` 的音源模組經確認可以接管那個短 id 和舊資料（方案 §5.1 合規預案）；接管副本的 `api.native` 用它自己目錄裡 `native/<名字>/<系統>/` 的原生件，不用應用帶的 |
| `repo` | 原始碼目錄的 `mods/`（只在開發版） | 示範模組；確認之後改檔案不撤銷確認 |
| `resources` | 安裝包的 `resources/mods/` | 隨應用發的普通模組 |

短音源 id（`netease`、`qq`……）只能由受信表 `electron/modSystem/builtinSources.cjs` 那一行認領的模組用：內建副本、驗籤通過的覆蓋副本、
經確認的接管。第三方音源用 `folium.<模組 id>.<音源 id>`。簽名在覆蓋之外只貼標籤（官方認證、先行測試、無簽名、不匹配），
不決定能不能跑。

## 怎麼安裝

- **模組系統預設開啟。** 沒存過這個設定的 profile（全新安裝、從沒碰過開關的老使用者）讀到的是開；明確關過的保持關。總開關只管
  第三方模組；內建音源不受它影響。
- **預設只能裝官方簽名的音源模組。** 「設定 → 模組」的「從 zip 安裝」和「設定 → 音源」的「從 zip 安裝音源模組」（登入視窗的「安裝音源模組」跳到後者；
  `npm run sources:pack -- <id>` 打出的 zip 就是這樣裝的包）在「社群模組」開關關著時只收官方簽名校驗通過的音源模組，別的包拒絕並說明去哪裡開啟開關；模組目錄裡已經有的
  非官方模組不載入，在列表裡標明「需要開啟社群模組」（只攔安裝不攔載入的話，往目錄裡放個資料夾就繞過去了）。判斷「官方簽名」只用現有的
  簽名校驗與受信公鑰表（`electron/modSystem/communityMods.cjs`：驗簽結果是官方認證、清單是音源模組），主程序是唯一依據。
  開發版原始碼目錄的 `mods/`（`repo` 層）不受這個開關限制。
- **「社群模組」開關**放在模組設定頁總開關下面，命令面板裡也有一條；手動開啟時確認一次（社群模組是第三方程式碼、能做什麼），之後和
  Folium 1 的模組系統一樣：任何 zip 都能裝，啟用時照舊逐個確認。每個 profile 第一次啟動時寫下一個明確的值（`migrateCommunityModsSetting`）：
  全新安裝是開（開箱引導裡勾的第三方音源模組不必先確認這個開關），升級前總開關明確開著的 profile 是開（裝過的模組照常跑），其餘升級上來的是關；
  之後只按使用者自己的選擇改。
  開關改了之後主程序告訴每個跑著應用的視窗（主視窗和遙控視窗，`folia-mods:community-changed`），它們各自顯示的開關不用等重啟。
- 安裝包的限制（`electron/modSystem/zipInstall.cjs`）：拒絕路徑穿越與絕對路徑；壓縮包與解壓後各不超過 96 MB，單檔案不超過 64 MB，
  條目不超過 2000。裝完差量過載，只重啟變了的模組。
- 網頁版沒有模組執行時，沒有安裝入口；內建音源裡能在網頁用的由 `src/services/onlineMusic/web/` 直接註冊（方案 §8）。

## 音源單獨開關與資料

每個音源（內建的也一樣）在「設定 → 音源」（`src/components/modal/settings/pages/SourcesPage.tsx`）有三種狀態：啟用、只用於匹配
（只有聲明瞭匿名的跨來源歌詞或後設資料匹配的音源有）、停用，切換不用重啟，狀態存在主程序的 `mod-system` store（方案 §5.3）。全新 profile 的
開箱引導問一次用哪些平臺，答完之前不執行任何音源模組。每行另有：

- **清除資料**：登出並刪掉它的會話（受信表或 `claims` 認領的舊 store 鍵、分割槽、userData 目錄）、`secrets`、頁面儲存、模組資料與快取目錄，
  主程序彈窗列出要刪什麼，確認後執行（`describeSourceData`、`clearSourceData`）。
- **占用**：按清除資料的同一批東西算，分資料和快取（`getSourceStorageUsage`，目錄在主程序非同步走，頁面先出來、佔用後到；拿不到時不顯示）。
- 清單聲明瞭 `selfSignedUserServers` 的音源（飛牛）在這一行寫明它會接受使用者自己填的伺服器的自簽證書；第三方與覆蓋副本在啟用確認裡列出。

## 接入點

應用和 `src/mods` 只在下面這些地方相連，各自寫了用的是什麼、為什麼。加一個接入點時先寫進來，再把檔案登記到 `dev/dedicatus/modIntegrationPoints.mjs`（D307 按那張表檢查，檔案清單以它為準）；去掉模組系統時，要改的就是這些地方。

`src/mods/folium/` 反過來引用應用自己的模組（例如把模組的歌詞動畫放進 `@/components/visualizer/registry`，把模組的命令放進命令面板），那是適配層的本分，不列在這裡。`runtime/` 裡只在主視窗裝的宿主層也一樣：`hostEvents.ts` 讀播放、檢視等 store 發通知，`hostAccount.ts` 經 omni 讀帳號 store，是 `folium.account` 與 `account.changed` 的來源（Folium 1.7）；`runtime/omni/` 經 omni 讀線上音源，是 `folium.omni` 的來源（Folium 1.7）；`runtime/queue/` 讀寫播放 store，是 `folium.playback.replaceQueue`、佇列版本與撤銷的來源（Folium 1.7）；`runtime/equalizer/` 讀寫音訊設定 store，是 `folium.equalizer` 與 `equalizer.changed` 的來源，並按模組列表的啟用狀態暫停/恢復模組曲線（Folium 1.7），它讀的模組列表（`runtime/clientLoader.ts` 的 `getFoliumModList` / `onFoliumModListChanged`）在模組系統內部，也不算接入點；`runtime/visualizer/` 讀寫歌詞動畫設定 store，是 `folium.visualizer` 與 `visualizer.*` 事件（`modeChanged`、`renderQualityChanged`、`tuningChanged`、`beatEffectsChanged`）的來源（Folium 1.8）；它讀各樣式 tuning.ts 宣告的 `modKeys` 和各模式 entry 的 `beatEffects`。這裡也不放一個把各個登入檔一起匯出的總入口檔案：每個登入檔模組一載入就建好自己的登入檔，總入口會讓每個引用它的地方都帶上全部登入檔，還可能把它們挪進更早載入的程式碼塊。

### 有意留的接入點

| 在哪 | 用的是什麼 | 為什麼 |
| --- | --- | --- |
| `src/App.tsx` | `useFoliumHostBridge`（`runtime/hostBridge.ts`） | 一直把應用正在顯示的歌、歌詞、主題推給主程序；main 入口的 `api.runtime.getPlaybackSnapshot()` 和影片匯出讀它 |
| `src/App.tsx` | `useFoliumHostActions`（`runtime/hostActions.ts`） | 把應用自己的播放、點贊、提示等動作交給 `folium.playback` 和 `folium.ui` |
| `src/App.tsx` | `FoliumStageLayerSlot`（`folium/registries/stageLayers.tsx`），`app.overlay` | 蓋在整個應用上面的模組圖層 |
| `src/bootstrap.tsx` | `startFoliumForMainWindow`、`noteFoliumFirstScreenMounted`（`runtime/mainWindowStart.ts`） | 主視窗在第一屏之前啟動模組的 client，最多等一段固定的時間：使用者存下的模組歌詞動畫或背景，要等模組登記了才畫得出來 |
| `src/components/modal/settings/pages/ModsPage.tsx` | `useModMarketStore` 的 `updateCount`（`market/`） | 設定裡的模組頁：模組系統與社群模組兩個開關，和開啟模組視窗的一行（帶可更新數） |
| `src/components/modal/SettingsModal.tsx` | 用到時才載入 `market/ModsWindow.tsx` | 模組視窗：設定視窗的工作視窗之一，已安裝與模組市場合一的檢視（仿 VS Code 擴充套件檢視），Esc 與返回關掉它。去掉模組系統時連同 `modsWindow` 子檢視一起刪 |
| `src/components/modal/settings/pages/sources/useSourcesSettings.ts`（`SourcesPage.tsx` 的狀態） | `getSourceStates`、`subscribeSourceStates`、`getSourceStorageUsage`、`assignSourceClaim`、`confirmModOverride`（`ipc.ts`），`switchSourceState`、`clearSourceData`（`runtime/sourceSwitches.ts`），`useModsStore` | 設定裡的「音源」頁（Folium 2.0 方案 §5.3）：每個音源的啟用 / 只用于匹配 / 停用、音源模組的清除資料與佔用，以及載入器留下的接管與覆蓋提示（§5.1）。音源狀態由主程序的模組系統保管，宿主自己註冊的平臺也在這張表裡，所以去掉模組系統時這一頁連同它的導航項一起刪 |
| `src/components/command-palette/sourceSwitchCommandsInstaller.ts`（命令面板裡逐個音源的啟用 / 只用于匹配 / 停用） | `getSourceStates`、`subscribeSourceStates`（`ipc.ts`），`switchSourceState`（`runtime/sourceSwitches.ts`），`useModsStore` | 「設定 → 音源」的開關同時進命令面板（Folium 2.0 方案 §5.3）：按主程序的音源狀態給每個音源生成它此刻能切到的狀態的命令（`source-enable-<id>`、`source-matching-<id>`、`source-disable-<id>`），切換走和設定頁同一條路。網頁版沒有音源狀態，就沒有這些命令；去掉模組系統時連同 `bootstrap.tsx` 裡裝它的那一行一起刪 |
| `src/components/modal/playback-entry-view/sourcesOnboarding.ts`（首啟引導「您用哪些平臺聽歌」那一頁的狀態） | `getSourceStates`、`invokeAnswerSourcesOnboarding`（`ipc.ts`），`stopPlaybackOfSources`（`runtime/sourceSwitches.ts`） | 全新安裝的開箱引導問一次用哪些音源（Folium 2.0 方案 §5.3）：欠不欠這一頁由主程序的模組系統記著（全新 profile 記成 pending），關掉引導時把勾選一次交回主程序寫成三種狀態。網頁版沒有主程序，永遠不欠；去掉模組系統時這一頁連同 `promptPages` 里的 `sources` 一起刪 |
| `src/components/command-palette/globalShortcuts/useGlobalShortcuts.ts`、`src/components/modal/settings/pages/GlobalShortcutsGroup.tsx` | `useFoliumGlobalShortcutCommandIds`、`getFoliumGlobalShortcutCommandIds`、`useFoliumGlobalShortcutCommands`（`folium/registries/globalShortcutCommands.ts`） | 系統級全域性快捷鍵裡模組提供的命令（Folium 1.7 `globalShortcut`）：註冊鍵的 hook 只註冊此刻登記著的模組命令，設定頁把它們列在播放命令後面，並說明綁著的模組命令為什麼現在不起作用。按下時走命令面板裡同一條命令（`commandPaletteSync.ts` 放進去的），所以執行不另接；去掉模組系統時這兩處回到只有宿主播放命令 |
| `src/components/ProgressBar.tsx` | `FoliumProgressButtons`、`FoliumProgressLayers`、`useFoliumProgressContext`（`folium/registries/progress.tsx`） | 進度條兩邊的模組按鈕和疊在軌道上的模組圖層 |
| `src/components/UnifiedPanel.tsx` | `useFoliumPanelTabs`、`FoliumPanelTabBody`、`FOLIUM_PANEL_TAB_PREFIX`（`folium/registries/playerPanelTabs.tsx`） | 播放器面板裡模組的標籤頁 |
| `src/components/visualizer/VisualizerBackdrop.tsx`、`VisualizerShell.tsx` | `FoliumStageLayerSlot`，`player.stage.back` 和 `player.stage.front` | 播放頁歌詞動畫後面和前面的模組圖層；預覽裡沒有。在 `VisualizerRenderer` 里由 backdrop 畫，換歌詞樣式時不重新掛載；shell 只在單獨使用時畫 |
| `src/components/app/home/FoliumHomePage.tsx`、`useFoliumHomeNavigation.ts` | `homeTabsRegistry` 與它的選擇（`folium/registries/homeTabs.ts`）、`useFoliumPanelContext`（`folium/registries/useFoliumPanelContext.ts`） | 首頁導航末尾模組的整頁（`folium.registries.homeTabs`） |
| `src/components/visualizer/VisualizerShell.tsx` 等播放頁控制元件 | `usePlayerOverlayReservation`（`src/hooks/usePlayerOverlayLayout.ts`），讀的是 `src/services/playerOverlayLayout.ts` | 實驗介面 `player.layout`：舞台上下文的 `getLayout()`，由 `folium/registries/stageRegistry.ts` 按模組的選用發給它的掛載 |
| `src/components/app/playback/bridges/useElectronPlaybackBridge.ts`、`src/services/remoteControlActions.ts`、`src/components/remote/RemoteSheet.tsx` | `folium/registries/remoteActions.ts` | 實驗介面 `remote.actions`：模組加在遙控視窗「更多」裡「模組」頁的按鈕，點下去在主視窗執行 |
| `src/vite-env.d.ts` | `src/mods/types.ts` 裡的型別 | `window.electron.mods` 這座橋的型別 |
| `src/services/wholeQueueWrites.ts` | `noteWholeQueueWrite` / `wholeQueueWritesSoFar`：不引用 `src/mods`；`runtime/queue/` 的替換與撤銷往裡計數，佇列控制器、庫控制器與幾處恢復讀它。`reportYieldedQueue` / `setYieldedQueueListener`：會話恢復與視窗交接為整表寫入讓路時報告沒寫進去的那份佇列，`runtime/queue/queueReplaceUndo.ts` 聽它 | 整表寫入（Folium 1.7 `replaceQueue` 和它的撤銷）之後，等待中的播放、失敗後的延後動作、FM 補歌、舞臺編輯、會話恢復與視窗交接不把它蓋回去；讓路的恢復報告的佇列是使用者原本的佇列，撤銷替換時放回它，而不是替換那一刻 store 裡的（啟動時是空的）。去掉模組系統時可以留著：沒有寫入者時計數不變、報告沒人聽，宿主行為不變 |
| `src/stores/usePlaybackStore.ts` | `replacePlayQueue` | 替換與撤銷一次寫佇列和私人 FM，訂閱者只看到一次變化（Folium 1.7 `replaceQueue`） |
| `src/components/command-palette/commands/modsCommands.ts` | `useModMarketStore`（`market/useModMarketStore.ts`，按需載入） | 命令面板裡的「模組」「開啟模組市場」「檢查模組更新」：都開啟模組視窗，最後一條帶上 `@updates` 並強制重讀目錄。去掉模組系統時刪這兩條命令 |
| `src/components/qishui-retired/qishuiRetiredNotice.ts`、`src/components/qishui-retired/QishuiRetiredPrompt.tsx` | `useModMarketStore`（`market/useModMarketStore.ts`）、`useModsStore`、`switchModOn`（`market/modSwitch.ts`），都按需載入；彈窗靜態引用 `translateModError`（`manager/modErrors.ts`） | 內建汽水音源移除後的一次性說明（2026-12）：「保留舊版汽水」從模組市場裝官方簽名的存檔版 `qishui` 再開啟它（和模組視窗裝完即開同一條路），裝不上時用模組的錯誤文案說原因；另兩個按鈕開啟模組視窗，搜尋框裡分別帶上 `smtc-bridge` 和 `@awesome`，和命令面板的「開啟模組市場」走同一條路。去掉模組系統時這三個按鈕一起刪 |
| `src/components/external-sources/externalSourceInstall.ts`、`externalSourcesNotice.ts`、`ExternalSourcesPrompt.tsx`、`useRecommendedModName.ts` | `useModMarketStore`（`market/useModMarketStore.ts`）、`useModsStore`、`switchModOn`（`market/modSwitch.ts`）、`clearSourceData`（`runtime/sourceSwitches.ts`），都按需載入；`getSourceStates`、`listMods`、`assignSourceClaim`（`ipc.ts`）；安裝失敗的說法靜態引用 `translateModError`（`manager/modErrors.ts`） | Folia 不再自帶、由第三方模組接上的音源（受信表的 external 行，`externalSources`）：用過它、又沒有模組持有它的機器在啟動時提示一次，三條路——「移除」走「清除資料」（主程序列出要刪的並確認），「下載推薦模組」在社群模組關著時先經原生確認開啟它，再從模組市場裝 Awesome-Folia 的 Release，然後開啟它（確認裡寫明接管），和模組視窗裝完即開同一條路，「去模組市場找更多」開啟模組視窗的音源類；推薦模組的名字讀模組市場目錄。開箱引導裡勾選的和「設定 → 音源」裡沒人持有的那一行也走同一個安裝。去掉模組系統時這個目錄、開箱引導裡的 external 行和音源頁的那一行一起刪 |
| `src/components/command-palette/commands/playbackCommands.ts` | `useFoliumQueueUndoStore`、`undoFoliumQueueReplace`（`runtime/queue/queueReplaceUndo.ts`） | 命令面板裡的「撤銷模組替換的佇列」：提示條會被別的提示頂掉，這裡是持久的入口。去掉模組系統時刪這條命令 |
| `src/services/hostExtensionHooks.ts` | 不引用 `src/mods`；`runtime/hostEvents.ts` 和 `folium/experimental.ts` 往裡裝鉤子 | 應用在歌詞進來、一首歌開始放的地方調它；沒裝鉤子時原樣通過，應用不需要知道有模組。`folium.omni` 的讀取繞過鉤子（見下一行的 `extensionHooks`） |
| `src/services/onlineMusic/omni.ts` 的 `getRawRequestInfo`、`describeRawEndpoint`、`requestProviderRaw`，它剝憑據用的 `rawResponse.ts`；`src/types/onlineMusic.ts` 的 `OnlineRawRequestProvider`；平台的 `raw`（音源宣告的 `raw@1`；儲存庫裡隨包的音源都沒有宣告） | 不引用 `src/mods`；`folium/platformRaw.ts` 調 omni 的這三個方法 | 實驗介面 `platform.raw`（Folium 1.7）：以登入的帳號調平臺後端原始介面的後備通道，只有它用。會話由平臺的 provider 補上，哪些介面能調由平臺自己的分類表定；去掉模組系統時這幾處一起刪 |
| `src/services/onlineMusic/omni.ts` 的 `getLyrics` 的 `extensionHooks` 選項，`searchSongs` / `searchProviderSongs` 的 `session`（`src/types/onlineMusic.ts` 的 `ProviderSearchContext`） | 不引用 `src/mods`；`runtime/omni/hostOmni.ts` 讀歌詞時傳 `extensionHooks: false`，搜尋時傳 `folium:<模組 id>` | 只給 `folium.omni`（Folium 1.7）用：模組讀到平臺原樣的歌詞，不跑模組的 `omni.lyricsResolved` 鉤子（模組在自己的鉤子裡再讀會調到自己）；模組的搜尋翻頁另存一份，不重置也不擠掉介面的搜尋。去掉模組系統時這兩個引數可以留著不用 |
| `src/services/lyricFallback/toProviderResult.ts`（宿主的匿名歌詞保底） | `resolveFoliumSourceLyricsResult`（`folium/lyricsSource.ts`），`toHostSong`、`toSourceSong`（`folium/registries/sourceDtos.ts`） | 保底包（`packages/lyric-fallback`）交出的歌和歌詞是音源歌曲與歌詞 DTO 的形狀，經和音源模組同一套轉換變成宿主的歌和歌詞結果：同一首歌經模組還是經保底取到，宿主存的 id 一樣，歌詞也按同樣的格式解析、找副歌。這幾個轉換不用模組執行時，去掉模組系統時挪到宿主自己的地方 |
| `src/services/onlineMusic/web/foliumWebSource.ts`（`web/<id>.ts` 都經它） | `registerFoliumSource`、`createFoliumPageStore`（`folium/registries/sources.ts`），`foliumModTextNamespace`（`folium/registries/sourceText.ts`），`createFoliumI18n`、`createFoliumSourceError`（`folium/sources/`），`FOLIUM_LYRICS_HELPERS`（`folium/sharedHelpers.ts`），`markFoliumSourceMod`（`runtime/guard.ts`） | 網頁版沒有模組執行時（Folium 2.0 方案 §8）：搬進 `sources/<id>/` 的平台由 `web/<id>.ts` 用它的 core 的 `createSource` 建出，經這裡交給和桌面版音源模組同一個適配層註冊，模組的文字也從這裡裝進 i18n。去掉模組系統時，網頁版的這幾家要換回宿主自己的 provider |
| `electron/main.cjs` | `createModSystem`（`electron/modSystem/modSystem.cjs`）、`MOD_PROTOCOL_PRIVILEGED_SCHEME` | 主程序那一半：開關、啟動、IPC、`folia-mod://` 協議、退出時收拾 |
| `electron/preload.cjs` | `mods` 那一組方法 | 視窗到主程序的橋；窗口裡只有 `src/mods/ipc.ts` 讀它 |
| `mod-export.html`、`vite.config.ts` 的 `modExport` | `export/modExportPage.tsx` | 影片匯出視窗的頁面 |

### 內建功能用到的地方

這些是應用自己的功能要讀模組登記或留下的東西，不是給模組留的位置。

| 在哪 | 用的是什麼 | 為什麼 |
| --- | --- | --- |
| `src/components/visualizer/sonnet/VisualizerSonnet.tsx` | `useFoliumTunings('sonnet')`（`folium/registries/tunings.tsx`） | 商籟用模組給它的調參（`folium.registries.tunings`） |
| `src/components/visualizer/preview/LyricStylePicture.tsx` | `useFoliumTunings`、`useFoliumVisualizerSettings`（`folium/registries/visualizers.tsx`） | 歌詞樣式的預覽圖按模組的調參和設定來畫，和播放頁一樣 |
| `src/components/visualizer/window/VisPlayground.tsx` | `visualizersRegistry`、`useFoliumRegistryEntries`（`runtime/registry.ts`） | 歌詞動畫視窗列出模組的歌詞動畫 |
| `src/components/visualizer/window/VisPlaygroundSettingsPanel.tsx` | `FoliumTuningCards`、`tuningsRegistry`、`backgroundsRegistry`、`useFoliumRegistryEntries`、`useMissingFoliumSelections`（`runtime/missingEntries.ts`） | 歌詞動畫視窗的設定面板：模組的調參卡片、模組的背景，以及存著、但模組還沒登記的選擇 |
| `src/components/modal/settings/pages/storage/visualConfigTransfer.ts` | `snapshotFoliumParams`、`importFoliumParams`（`params/paramStore.ts`） | 視覺配置的匯入匯出帶上模組設定的值 |
| `src/components/scenes/settings/SceneRow.tsx`、`SceneSettingsPanel.tsx`、`SceneWindow.tsx` | `FoliumParamFields`（`params/FoliumParamFields.tsx`）、`resolveFoliumLabel`、`mergeFoliumParamValues`（`params/params.ts`） | 場景清單的 `settings` 用 Folium 的設定表格式，場景設定借模組設定的表單來畫、讀值和取多語言名字。去掉模組系統時這三處要換成自己的表單 |
| `src/stores/useAudioSettingsStore.ts` 的 `audioEqualizerModCurve`、`audioEqualizerModCurveSuspended`、`audioEqualizerChangeOrigin` 與相關動作，面板的 `src/components/panelTab/equalizer/ModCurveNotice.tsx`，命令 `playback-sound-mod-curve-release` | 都不引用 `src/mods`，只讀 store | 只給 `folium.equalizer`（Folium 1.7）用：模組施加的均衡器曲線是使用者音效之上獨立的一層，面板寫明來源並能換回或存進自定義欄位。去掉模組系統時曲線永遠是 null，提示與命令永遠不出現，可以留著，也可以連同這三個欄位和 `handleApplyAudioSoundPreset` 的 `keepEnabled` 一起刪掉 |
| `src/services/settingsTransfer/settingsBundle.ts` | `listMods`、`isModsBridgeAvailable`（`ipc.ts`） | 整份設定的匯出把已裝的模組列進檔案，只是清單：對方看到這份配置原本裝了哪些模組，裝不裝由他自己決定；Web 版沒有模組系統，這一段不寫 |
