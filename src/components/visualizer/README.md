# Visualizer 程式碼地圖

Visualizer 是一個由共享 shell/runtime/registry 組合多個歌詞渲染模式的目錄。新增或修復模式時，先從統一入口定位，不要從 `App.tsx` 複製渲染分支。

## Runtime flow

```text
App / ThemePark / VisPlayground / OBS source
  -> VisualizerRenderer.tsx
       -> useDeferredValue(mode)（新樣式的程式碼到了才換，之前舊樣式留在螢幕上）
       -> registry.tsx（按 VisualizerMode 找到 <mode>/entry.tsx）
       -> backgrounds/registry.tsx（預設背景）
       -> applyVisualizerTuning()
       -> VisualizerBackdrop.tsx（背景、影片層、整體透明度；換樣式時留著不動）
            -> mode renderer
       -> VisualizerHarmonyOverlay
```

背景、影片層和整體透明度由 `VisualizerBackdrop.tsx` 在樣式外面畫一次，所有樣式共用，換樣式時不重來。樣式要的背景寫在 entry 的 `background` 欄位上（見下面“加一個歌詞動畫樣式”）。

共享外殼在 `VisualizerShell.tsx`：透明容器、字型棧/字重、返回按鈕和 player-panel hotspot。外殼在 `VisualizerBackdrop` 裡面時不畫背景、影片層和透明度；沒有 `VisualizerRenderer` 包著時（選擇器的小圖、mod 匯出頁、開發探針）才自己畫。底部/翻譯字幕通常由 `VisualizerSubtitleOverlay.tsx` 或模式自身按既有契約處理。共享契約在 `definition.ts`，不要在模式元件裡重新宣告一套歌詞 props。

兩組字幕字號（譯文 / 下一句預覽）只有一處來源：`subtitleFontSizes.ts` 的 `resolveSubtitleFontSizes(lyricsFontScale)`。模式間切換時它們不能跳字號，所以別在模式裡再抄一份 clamp。

執行時輔助在 `runtime.ts`：

- `useVisualizerRuntime`
- `getRecentCompletedLine`
- `getUpcomingLine` / `getUpcomingLines`
- `shouldPreheatLine`
- `prepareActiveAndUpcoming`

這些函式統一當前行、上一句、下一句和預熱視窗；不要在新模式中重新掃描 `lines`。

## Current mode registry

每個模式通過 `src/components/visualizer/<mode>/entry.tsx` 註冊，registry 使用 Vite `import.meta.glob('./*/entry.tsx', { eager: true })` 自動發現。

模式清單就是本目錄下帶 `entry.tsx` 的子目錄，這裡不抄一張表：顯示名、排序和 renderer 寫在各自的 `entry.tsx` 裡，有設定的模式旁邊還有 `tuning.ts`。各模式的輔助檔案見下面的 Mode-specific navigation。

內建模式的 id 清單是 `src/types/visualizerModes.ts` 的 `BUILTIN_VISUALIZER_MODES`（背景是同一文件的 `BUILTIN_VISUALIZER_BACKGROUND_MODES`）。store、同步、OBS 短碼只需要判斷一個字串是不是合法模式時用它，不 import registry；registry 啟動時核對它和目錄裡的 `entry.tsx` 一致，對不上就拋錯。`src/types.ts` 里的 `BuiltinVisualizerMode` 只列了五個名字，是舊的型別，不是清單。

`registry.tsx` 的預設模式是 `classic`。共享 props 和 tuning 表見 `definition.ts`、`tuningRegistry.ts`；一個模式的 `tuning.ts` 該寫什麼見 `tuningDefinition.ts`。加一個模式按下面的“加一個歌詞動畫樣式”做。

## 加一個歌詞動畫樣式

下面用 `foo` 代表新樣式的 id，`Foo` 代表它在文案鍵裡的寫法。這個樣式的檔案都放進 `foo/`：entry、tuning、型別和預設值、設定面板、渲染器、只給它用的 layout 和純函式（一個功能的程式碼放在一起，見 `skills/file-modularization/SKILL.md`）。`foo/` 之外只改下面列出的幾處。

### 必須做的

1. `foo/entry.tsx`：預設匯出 `defineVisualizer({...})`（`definition.ts`）。必填 `mode: 'foo'`、`order`（在選擇器裡的先後）、`labelKey: 'ui.visualizerFoo'`、`labelFallback`、`previewSeed`、`previewStartOffset`、`render`。renderer 用 `React.lazy` 包起來：registry 用 eager glob 讀所有 entry，靜態 import 會讓碰到 visualizer 設定的模組都拉進全部 renderer。可以照 `still/entry.tsx`（沒有設定）或 `lumiere/entry.tsx`（設定面板在自己目錄裡）寫。
2. 把 `'foo'` 加進 `src/types/visualizerModes.ts` 的 `BUILTIN_VISUALIZER_MODES`。漏了的話：啟動時 `registry.tsx` 拋錯；`src/stores/visualizerSettingsPersistence.ts` 把存着的 `foo` 讀回成 `classic`；OBS 連結裡寫的 `foo` 被忽略（`src/utils/obsWebAppearance.ts`）。
3. 切到這個樣式的命令和小圖示：寫在 `entry.tsx` 的 `command`（title、description、keywords）和 `glyph` 裡，命令清單按 registry 生成，命令 id 是 `visualizer-foo`。
4. 文案，`src/i18n/locales/` 下每個語言檔案都加：`ui.visualizerFoo`，和 `commandPalette.commands.visualizer-foo` 的 `title`、`description`。缺一份 `test/unit/command-palette/commandRegistryContract.test.ts` 就失敗；關鍵詞寫英文和中文，不要手寫拼音（同一個測試會攔）。這個測試的命令順序快照會多一條，確認只多了 `visualizer-foo` 后更新快照。
5. 效能測量：`dev/perf/scenarios.mjs` 的 `STYLES` 加一行 `[id, 顯示名, 怎麼畫]`，就有了測量場景 `style-foo` 和換歌的比對圖 `songchange-foo`（見 `dev/perf/README.md` 的 Adding a scenario）。

### 啟動慢時

要編很久的著色器之類：在 `entry.tsx` 寫 `prewarm`，儲存的樣式是它時主視窗一啟動就調（`prewarmVisualizers.ts`），趁首屏載入遮罩還在先準備。再寫 `prewarmWhenIdle: true`，不是儲存的樣式時也在首屏出來、頁面空閒後準備一次，第一次切過去就不用現等；這一項每次啟動都要花一點，只給第一次切換會明顯示卡的樣式。`prewarm` 不能長時間佔主執行緒，程式碼用動態 import 拉（entry 在啟動時全部載入），照 `nebbia/entry.tsx`。第一次掛上時的等待用 `styleTransition/firstFrame.ts` 的 `useFirstFrameDrawn()` 告訴換樣式的過渡。

### 背景和預設的不一樣時

樣式預設畫在使用者選的背景上，`entry.tsx` 什麼都不用寫。背景由 `VisualizerBackdrop` 畫，要改它寫在 entry 的 `background` 字段上（`definition.ts`）：

- 不要背景：`background: false`（照 `still/entry.tsx`）。
- 改背景的設定：寫一個函式，拿樣式的 props，返回要用的背景設定（照 `fume/backgroundConfig.ts`，浮名預設關掉幾何圖形）。

只在樣式自己的 `VisualizerShell` 上改（`renderBackground={false}`、傳別的 `background`）不夠：在 `VisualizerRenderer` 裡外殼不畫背景，這些只在外殼單獨用時（小圖、mod 匯出頁）起作用。兩處要一致時，像浮名那樣讓 entry 和渲染器用同一個函式。

### 起步慢的樣式

樣式第一次畫出來要很久時（編譯著色器、把整首歌排一遍），換到它的過渡會在半路卡住。這樣的樣式在畫好第一幀時說一聲：調 `styleTransition/firstFrame.ts` 的 `useFirstFrameDrawn()`，畫好第一幀（或者失敗、改畫別的）時調它返回的函式。換樣式會等這一聲再放過渡，最多等 `FIRST_FRAME_LIMIT_MS`。用 `pixi/pixiRuntimeHost.ts` 的樣式已經由它說了；照 `fume/VisualizerFume.tsx`（排好、畫完時）、`diorama/VisualizerDiorama.tsx`（three.js 第一次畫完時）寫。起步不慢的樣式什麼都不用寫，掛上就算畫好。

### 有設定的樣式

1. `foo/tuning.ts`：預設匯出 `defineVisualizerTuning({...})`（`tuningDefinition.ts`），寫 `mode`、`defaults`、store 裡的三個欄位名（`settingsKey`、`settingsSetterKey`、`settingsResetterKey`）和 `storage`（儲存鍵 `key`、`read`、`merge`，可選 `resetNotice`）。再用 `declare module '../tuningDefinition'` 把三個欄位的型別加進 `VisualizerTuningSettings`（照 `tilt/tuning.ts` 開頭那幾行）。儲存鍵釋出後不能改名。
2. tuning 的型別和預設值放在 `foo/` 里（例如 `foo/types.ts`）。現有樣式的寫在 `src/types.ts`（`TiltTuning`、`DEFAULT_TILT_TUNING`），那是按功能放之前的放法。
3. 渲染器拿 tuning：在 `entry.tsx` 里用 `tuning.ts` 預設匯出的 `read(props.visualizerTunings)` 取，這樣不用給 `definition.ts` 加 prop，`apply` 也不用寫。現有樣式用 `apply` 把 tuning 放到一個具名 prop 上，那要在 `VisualizerSharedProps` 里加字段。
4. 設定面板：`foo/FooSettingsPanel.tsx`，用設定視窗的共用控制元件（`src/components/modal/settings/kit`）畫，在 `entry.tsx` 的 `renderSettingsPanel` 挂上（照 `pendolo/PendoloSettingsPanel.tsx`、`lumiere/LumiereSettingsPanel.tsx`）。新樣式的面板不要再加進 `settingsPanels.tsx`。面板裡每組的標題鍵（`SettingsGroupDef` 的 `titleKey`，現有的放在 `options.` 下，例如 `options.tiltSettings`）和 `resetNotice` 的鍵（現有的叫 `notifications.<樣式>Reset`）每個語言檔案都要寫。
5. 播放面板的快捷引數（可選）：在 `entry.tsx` 的 `renderQuickControls` 掛上常調的幾項，它拿到的是已儲存的 tuning 和立刻保存的 `onTuningChange`。開關用 `src/components/shared/QuickControlChip.tsx` 的 `QuickControlToggle`（圖示），幾項裡輪換用 `QuickControlChip`（寫當前值），標籤沿用設定面板裡的鍵。面板把它們放在歌詞樣式那一行下面；沒有就不出這一行。
6. 測試裡釘住已存資料的兩處要跟著改：`test/unit/visualizer/storedSettingsPins.test.ts`（把新鍵加進它的 `CURRENT` 和 `DEFAULTS`，釘住讀寫結果；它的快照會多出新樣式的 tuning）和 `test/unit/stores/storeContract.test.ts`（儲存鍵快照會多一個鍵）。確認多出來的只有新樣式的東西后再更新快照。

### 不用改的

- 發現和掛載：`registry.tsx` 按 `foo/entry.tsx` 找到它，`tuningRegistry.ts` 按 `foo/tuning.ts` 找到 tuning。
- 背景、影片層和整體透明度：`VisualizerBackdrop.tsx` 畫，換樣式時留著；渲染器不用畫它們。
- 選擇器、命令面板的樣式命令、小圖示、預覽圖：都從 registry 讀。預覽圖由 `preview/LyricStylePicture.tsx` 用真的樣式現畫，不用準備圖片。
- 設定儲存庫：`useVisualizerSettingsStore` 和 `visualizerSettingsPersistence.ts` 按 `tuning.ts` 的宣告生成欄位和改、恢復預設兩個動作。歌詞樣式視窗的草稿、儲存和「預設」也是通用的（`window/useTuningDrafts.ts`）。
- 匯出、匯入、同步、OBS：tuning 隨 `visualizerTunings` 這一個欄位走，不要加新欄位（`test/unit/visualizer/tuningBundleTransport.test.ts` 按目錄找 `tuning.ts`，新樣式不用改它）。
- `test/unit/visualizer/builtinModeLists.test.ts`：做了第 2 步就會通過。

### 由 mod 提供樣式

不改內建程式碼、由 mod 加一個歌詞動畫樣式的做法，見 [`docs/folium/api.md`](../../../docs/folium/api.md) 和 [`docs/folium/contributing.md`](../../../docs/folium/contributing.md)。mod 的樣式 id 是 `mod:<mod id>:<樣式 id>`，不進 `BUILTIN_VISUALIZER_MODES`。mod 樣式要不要宿主畫背景寫在 `hostLayers.background`，`src/mods/folium/registries/visualizers.tsx` 按它填 entry 的 `background`。

## Background registry

背景 entry 位于 `backgrounds/<name>/entry.tsx`，由 `backgrounds/registry.tsx` 發現；背景清單就是 `backgrounds/` 下帶 `entry.tsx` 的子目錄，渲染層和設定卡在各自目錄裡。

共享背景 props 與預設值在 `backgrounds/definition.ts`；實際渲染在 `backgrounds/VisualizerBackgroundRenderer.tsx`，由 `VisualizerBackdrop.tsx` 的 `VisualizerBackdropLayers` 掛上（外殼單獨用時也是它）。新增背景不要在每個 visualizer 中內聯。

背景畫的東西跟著歌變時（封面、種子），在 entry 寫 `song`，返回它畫的那幾樣（照 `common/entry.tsx`、`monet/entry.tsx`）：這幾樣變了，換歌時背景整個換成新的一份，在放過渡的宿主裡用柔焦換，別處直接換。新的那一份要先讀東西（解碼封面、做圖）時，用 `styleTransition/firstFrame.ts` 的 `useFirstFrameDrawn()`，讀好時調它返回的函式（照 `common/FluidBackground.tsx`）；不調的掛上就算好了。主題顏色不寫進 `song`：調色時顏色一直在變，主題也常在換歌之後才到，寫進去每一步都會掛一份新的。換走的那一份留著它自己的封面、種子和主題顏色：混音時下一首的主題先到，也不會畫到上一首的背景上。再掛一份很貴的背景（隱現、空：每份都要重新編譯著色器）不寫 `song`，在原來那一份裡把顏色慢慢換過去：用 `backgrounds/useBlendedColors.ts`，時長是渲染 props 的 `blendMs`（放過渡的宿主裡是柔焦的長度，別處是 0，直接換）。

混音過渡裡畫交接的樣式（entry 寫 `followsSongHandoff`，現在只有莫奈）：過渡一開始，`VisualizerRenderer` 就把下一首的封面、種子和主題交給背景，背景照上面的換歌過渡換，只是這個過渡跟著交接進度走（`styleTransition/layerTransition.ts` 的 `alongProgress`；隱現、空的換色跟著渲染 props 的 `blendProgress`），長度就是過渡的長度。過渡結束時背景已經是下一首，不再換；中途取消時按平常換歌換回去。靜態模式和減少動效時沒有交接，過渡結束時才換歌。主題跟著畫面上的歌：混音一開始即時主題就換成下一首的，但樣式拿到的 `theme` 在整個過渡裡都是上一首的，取消回到上一首時也是（`useShownTheme.ts`）；下一首的主題放在 `songHandoff.theme` 里。

## Shared contracts and helpers

### `definition.ts`

`VisualizerSharedProps` 是模式共同輸入，包含 `MotionValue currentTime`、當前行/全部歌詞、主題與字幕主題、音訊分析值、背景/透明度、字幕顯示開關、播放狀態、seek/back/panel callbacks、資源和模式 tuning。完整欄位以程式碼為準；本 README 只保留定位信息。

有 `tuning.ts` 的模式各有自己的 tuning，並通過 `VisualizerRenderer` 的 `applyVisualizerTuning` 統一注入。`tuning.ts` 還寫明這份 tuning 存在哪個鍵、怎麼讀、怎麼合併改動（`storage`）：設定儲存庫（`useVisualizerSettingsStore`）按這份宣告生成欄位、改和恢復預設兩個動作，儲存庫和 `src/stores/visualizerSettingsPersistence.ts` 裡沒有哪個模式的專門程式碼。背景同理：`backgrounds/<mode>/tuning.ts`；不是一整個物件的設定寫在背景目錄的 `settings.ts` 裡（現在只有 `backgrounds/url/settings.ts`）。模式級設定面板由各自 `entry.tsx` 的 `renderSettingsPanel` 提供，歌詞樣式視窗給每個面板同一組 props（`tuning`、`onTuningChange`、`settings`、拖動開始和結束）；草稿、儲存和「預設」都在窗口裡按宣告通用處理（`window/useTuningDrafts.ts`）。

### 智慧動感模式（beat FX）

全域性一個三檔總設定，加每個「動感效果」自己的開關和強度（`SmartBeatSettings`，store 的 `smartBeat`：`mode` 和按效果 id 存的 `effects`），不屬於任何一個模式的 tuning。三檔是 `off` 關閉、`cached` 只用已分析（只讀存檔的拍點和鼓點，包括 automix 存的拍點，從不啟動推理；沒分析過的歌保持原畫面）、`on` 開啟（沒分析過的歌當場在 GPU 上分析）；判斷一律走 `smartBeatActive` / `smartBeatMayAnalyse`（`services/beatFx/beatEffects.ts`）。存檔、同步和匯出時另帶一個 `enabled`（只有 `on` 為 true），給沒有三檔的舊版本讀。總設定單獨在視覺化設定視窗的「全域性」頁（`SmartBeatSettingsCard.tsx`）；效果在「歌詞動畫」頁各模式自己的設定裡，樣式選項上面（`BeatEffectsGroup.tsx`），總設定關著時那裡的提示帶一顆直達「全域性」頁的按鈕：每個效果一行，四字名、說明、開關，開著時下面一條強度滑桿，0–2×，1× 是調好的樣子，在滑桿正中間，沒動過的效果按 1×。

效果登記在模式和背景的 entry 上（`beatEffects`，型別和 id 在 `services/beatFx/beatEffects.ts`）：每個效果有 id（`<模式>.<名字>`，存檔和匯出都用它）、名字和說明的 i18n key、讀哪路資料（`source`：`'beats'` 是 beat_this 的拍點，`'drums'` 是 htdemucs 分出的鼓點）。一個模式以後可以有好幾個效果，加一條就行，設定介面和模型排程自動跟上。現在的效果：商籟「推鏡裂光」（beats）、鏡臺「水鏡漣漪」（beats）、時計「模擬鼓面」（drums）、花火「隨拍開花」與「隨拍推鏡」（都是 beats）、凝彩「墨染奧行」（drums，同一個開關還帶上景深和運鏡，見 [`tempera/README.md`](tempera/README.md) 的「墨染奧行」）、町景「霓虹隨拍」（beats）、「鼓點漣漪」與「大屏閃拍」（drums）、隱喻「湮滅對撞」（beats，見 Metaphor 一節）。`retired: true` 的效果程式碼和登記都在，但不跑也不出現在設定裡：時計的「齒輪隨拍」和隱現背景的「潮汐脈動」（2026-10-17 使用者先擱置）。

`beatClockTargets.ts` 按屏上的模式和背景、哪些效果開著，算出要不要 beat_this（`visualizerWantsBeats`）、要不要 htdemucs（`visualizerWantsDrumHits`）：只有讀它的效果開著才跑那個模型。時計只開模擬鼓面時 beat_this 完全不跑，節拍時鐘只帶曲目 key 和聽到的時間（`useBeatFxTrack.ts`）。每幀的效果按自己的 id 問 `beatFxLive` 的 `getBeatEffectStrength`（不播時為 0）；讀 `beatImpact` / `downbeatImpact` 的拍點效果，強度已由時鐘乘好（輕拍、重拍都取屏上那個拍點效果的強度）。舊的全域性輕拍 / 重拍兩個強度在讀存檔和匯入時折成商籟、鏡臺效果的強度（兩者平均，預設 1 / 1 仍是 1）。不顯示背景的模式本來就寫著 `background: false`（Still）；只在某些 tuning 下才顯示背景的模式另寫 `showsBackground`（霧箋窗外選了共用背景才算），播放頁透明時哪個模式都不畫背景，背景的效果都不算（`backgroundOnScreen`）。模式自己的效果若只在某些 tuning 下畫得出來，另寫 `beatEffectOnScreen`（霧箋的舞潮踏拍只在窗外選了水族箱時算（播放頁透明時水珠裡折射的也是水族箱），疏雨輕車在畫水族箱又是凝露玻璃時不算）。

各自的讀法：從 `motionSignals` 的 `beatImpact` / `downbeatImpact`（時鐘已經乘好強度）讀包絡，要離散觸發的（鏡臺每拍一個漣漪）讀 `beatFxLive` 的 `getBeatFxFiredCounts`；一律先看 `isBeatFxReady()`（鼓點效果看自己的 `getBeatEffectStrength` 和 `getDrumHits`），沒就緒就走原來的畫面，所以關著時畫素不變。要提前排在拍上的（花火讓升空尾跡正好在小節第一拍到達開花）讀整張節拍表 `getBeatFxEvents()`，畫面仍只由時間決定，拖進度也對。一個畫面上有兩個讀拍點的效果時，時鐘的包絡乘的是排在前面那個的強度，另一個按 `getBeatFxIntensities()` 換算回自己的（花火的 `rescaleBeatEnvelope`）。商籟 `sonnet/sonnetBeatFx.ts`，鏡臺 `diorama/dioramaBeatRipples.ts`，花火 `hanabi/hanabiBeatFx.ts`，時計 `pendolo/pendoloBeatFx.ts`（不讀重音，只看節奏過濾，見 Pendolo 一節），隱現 `backgrounds/latent/LatentBackground.tsx`，町景 `machi/engine/beatFx.ts`（見 Machi 一節）。

每拍還帶「重音」（`services/analysis/beatAccents.ts`，和拍點在同一次 final0 分析裡從同一份梅爾頻譜算出）：強度 0–1、低 / 中 / 高三段的佔比、小節位置（從 beat_this 的重拍往後數），以及整首歌的動感係數（0.45–1，只降不升）。

- 時鐘讓每拍的峰值等於 `resolveBeatFxAccentGain`，即 (0.35 + 0.65 × 強度) × 動感係數，所以只讀包絡的畫面（隱現）不用改程式碼就有強弱。
- 要按拍區分的，用 `getBeatFxLastBeat` / `getBeatFxLastDownbeat` 取剛發射的那一拍：
  - 商籟：偏低頻的拍推近多一點，偏高頻的拍橫滾多一點，小節第 3 拍橫滾減半（`resolveSonnetBeatFxAccent`）；
  - 鏡臺：漣漪強度乘以 gain，偏低頻的普通拍用大尺度漣漪（`resolveDioramaBeatRipple`）。拍點漣漪本身比頻段起音的漣漪強得多（普通拍 1.6、重拍 2.2，起音約 0.3–1），整體呼吸每拍 +20%、重拍 +28%，比關著時誇張；正在唱的那個字隨拍跳起（拍點發射時正在唱的單元，落在字與字之間時取最近開始的那個），普通拍 1/4 行高、重拍 2/5 行高，隨包絡回落，換字也不打斷（`resolveDioramaLyricHop`；每個單元的三層平面在 `DioramaActiveUnitPlanes` 裡同一個 group 下）；只走拍點那條路，關著時不變。
- 複合拍子（6/8、9/8、12/8）里 Beat This! 數的是八分音符，比聽感密三倍，慢歌也可能被數成雙倍速，慢華爾茲按小節感受；重音裡 `pulse` 為 0 的拍（只按重音位置認定，見 `services/analysis/README.md`）在 `mergeBeatFxEvents` 裡就去掉了，所有畫面只按附點四分音符的脈衝觸發，小節位置也按留下的拍計。
- 沒有節奏的小節（打擊成分遠低於全曲平常水平，例如只有喇叭的前奏）裡，`resolveBeatFxAccentGain` 返回 0，所有畫面這一段都不出拍點特效（`rhythmic`，見 `services/analysis/README.md`）。
- 沒有重音資料時（舊存檔，或讀不到音訊），以上各項都恰好等於 1，畫面和加入重音之前一致。

### Lyrics pipeline

Visualizer 消費已解析的 `LyricData` / `Line` / `Word`，不負責解析 `.lrc`、`.vtt`、`.yrc` 或 `.qrc`。

- `src/utils/lyrics/parserCore.ts`：解析真源
- `src/utils/lyrics/renderHints.ts`：`getLineRenderHints`、`getLineRenderEndTime`、短句/快速 reveal
- `src/utils/lyrics/cjkSemanticLayout.ts`：CJK semantic grouping、sticky punctuation、display units
- `src/utils/lyrics/graphemeTiming.ts`：逐 grapheme timing
- `wordColoring.ts`：共享詞高亮範圍
- `src/utils/fontStacks.ts`：DOM、Canvas、pretext 和光柵化路徑統一字重/字型棧
- `src/utils/colorMix.ts`：主題色 alpha 與混合

`Line.fullText` 用于整句布局，`Line.words` 是 timing 真源；兩者不保證簡單拼接完全相等。重複詞、空格、CJK 和標點不要用字串搜尋重新猜時間範圍。

## Mode-specific navigation

### Still

`still/VisualizerStill.tsx`：靜止的低佔用模式，不掛載共享背景層（`still/entry.tsx` 的 `background: false`）。

### Classic

`classic/Visualizer.tsx`；逐詞發光和它的時序與 Partita 共用：`GlowWord.tsx`、`glowWordTiming.ts`、`glowWordVariants.ts`。

### Cadenza / Fume

兩者都屬於測量和佈局敏感模式：實現見 `cadenza/VisualizerCadenza.tsx`（RAF 渲染；測量與落點在 `cadenzaPreparedState.ts` / `cadenzaFragments.ts` / `cadenzaPlacements.ts`，時序包絡在 `cadenzaEnvelopes.ts`）與 `fume/VisualizerFume.tsx`。程式碼使用 `@chenglou/pretext` 做文字準備/測量；Fume 還維護 article-level layout 與 cache。先查 `src/utils/lyrics/renderHints.ts` 和 `fontStacks.ts`，再改布局。

### Partita

完整的資料流說明見 [`partita/README.md`](partita/README.md)。快速定位：

- `VisualizerPartita.tsx`：sequential layout、快取、預熱、chunk/word 渲染；分欄佈局與快取在 `partitaLayout.ts`，chunk 元件在 `PartitaChunk.tsx`，逐詞發光共用 `GlowWord.tsx`
- `src/utils/lyrics/cjkSemanticLayout.ts`：`buildPostLyricLayoutUnits`、`buildDisplayWordsFromLayoutUnits`
- `src/utils/lyrics/renderHints.ts`：行 transition / word reveal profile
- `PartitaChunk` / `PartitaWord`：行級與 display word 級動畫

不要修改 `Line.words`；layout unit 和 display word 只應是 renderer 派生資料。

### Cappella

`cappella/VisualizerCappella.tsx` 負責群唱頭像、聊天表情和歌詞呈現：訊息行與氣泡在 `CappellaMessageRow.tsx` / `CappellaBubbleParts.tsx`，訊息編排在 `cappellaMessages.ts`，逐字時序與測量在 `cappellaReveal.ts` / `cappellaBubbleMetrics.ts`。內建資源通過 `avatarImages.ts` / `emoImages.ts` 的 glob 載入；使用者資源分別由 `src/services/cappellaAvatarPack.ts` 與 `cappellaEmojiPack.ts` 存入 IndexedDB。資源目錄說明見 `cappella/avatar/README.md`、`cappella/emo/README.md`。

### Claddagh

`claddagh/VisualizerCladdagh.tsx` 使用 `buildLineGraphemeTimeline`、`pretext` 和有限 ring lines（環上一行是 `CladdaghRingLine.tsx`，時間線、佈局與發光在 `claddaghTimeline.ts` / `claddaghLayout.ts` / `claddaghGlow.ts`）；音訊響應/RAF 與 DOM 樣式更新必須有界並在 cleanup 中釋放。

### Monet

`monet/VisualizerMonet.tsx` 組合 `MonetLyricsRail`（歌詞欄外殼與滾動；行與掃字在 `MonetRailLine.tsx` / `MonetRailTokens.tsx`，布局在 `monetRailLayout.ts`）、`AudioOverlay`、浮動裝飾和背景 pipeline；影像資源還涉及 `src/services/monetBackgroundImage.ts`、`monetPortraitImage.ts`。混音過渡時：封面在過渡開始就換成下一首，淡入跟著交接進度（`MonetPortraitImage` 的 `progress`）；文字和歌詞在交接過半（聲音交叉點）時換，莫奈自己畫的顏色（文字、裝飾）同時換成下一首的主題，用原有的換歌入場動畫，之後歌詞欄讀下一首自己的時鐘和行（`monetSongHandoff.ts`）。

### Diorama

`diorama/VisualizerDiorama.tsx` 進入 React Three Fiber 場景；場景/粒子/相機/文字光柵化分別看 `DioramaScene.tsx`（結構推導 `dioramaSceneLayout.ts`、每幀寫入 `dioramaSceneFrame.ts`、鄰行柵格快取 `dioramaLineRasterCache.ts`、當前行單元平面 `DioramaActiveUnitPlanes.tsx`）、`dioramaParticle*.ts`、`cameraPath.ts`、`dioramaTextRaster.ts`。連續場景資料不要提升到 React state。

### Pendolo

`pendolo/VisualizerPendolo.tsx` 是 React 外殼；`PendoloClockworkCanvas.tsx` 負責時鐘機械 canvas（優先 WebGL2：`pendoloClockworkWebGL.ts` 繪製、`pendoloClockworkMeshes.ts` 快取齒輪幾何、`pendoloClockworkMotion.ts` 推進擺動；不支援時退回 `pendoloClockworkDraw2d.ts` 的 Canvas2D；`pendoloClockworkScene.ts` 放共用的幀輸入、配色與畫布包圍盒），`pendoloTextLayout.ts`、`pendoloTimeline.ts`、`pendoloGeometry.ts` 負責有界佈局與時間線，`PendoloSettingsPanel.tsx` 負責調參。

智慧動感模式下（`entry.tsx` 的 `beatEffects`：「模擬鼓面」讀鼓點；「齒輪隨拍」已擱置）：
- 用的拍子：beat_this 的拍點經「無節奏關」過濾（beat_this + HPSS，`rhythmic`），被關掉的拍什麼都不觸發。齒輪、火花、震屏不讀重音，每拍滿強度，只乘輕拍 / 重拍強度；衝擊波（連同光暈、刻度和錶盤點亮）和寶石閃光按重音強度（`resolveBeatFxAccentGain`，已含輕拍 / 重拍強度）。原來每拍掃一圈、點亮刻度的掃光已去掉。
- 機芯：大主齒輪和歌詞照舊只跟歌詞換行走，拍點不碰它們。主輪下方並排的傳動齒輪和秒齒輪對著轉：輕拍各走一齒，重拍各轉一整圈，用略欠阻尼的彈簧，到位時衝過頭不到一成再回彈（頓挫）。擺輪每拍換向。都在 `stepPendoloClockworkMotion` 的可選 `beat` 引數裡，不傳時與原來逐值一致（golden 單測鎖定）；傳動齒輪多轉的角度是 `transBeatAngle`，關著時為 0。
- 特效：狀態和觸發在 `pendoloBeatFx.ts`（純函式），每幀推進在 `usePendoloBeatFx.ts`，畫法在 `pendoloBeatFxDraw.ts`。
  - 衝擊波（輕拍、重拍都觸發，強度跟重音）：透明的透鏡，從軸心推到螢幕最遠角，越往外越快（外角處約是出軸心時的五倍），一次走完用一拍的 85%，但在 0.3–0.5 秒之間（慢歌不會跟著變慢，只有快歌會更快），趕在下一拍的波從軸心重新出發前就出了錶盤，推開（推出到軸心距離的 20% × 強度）、點亮並朝特效色染色經過的東西，不畫任何環或線。齒輪上是 mesh shader 的 `u_wave` 位移、提亮和染色（Canvas2D 用 14 層切片重畫），歌詞行在 `PendoloRotatingLine` 裡按到軸心的距離推開、提亮。擺輪上的主題圖示（五角星）是 DOM，用 `resolvePendoloPointWave` 按 shader 同樣的公式跟著擺輪移動。透鏡本身不影響背景；同時 `VisualizerPendolo` 裡有一層柔光暈（徑向漸變，只有前沿一條軟光帶，後面是空的、掃過的地方立刻乾淨，邊緣淡到 0，沒有線；疊加混合），跟著衝擊波從軸心長到螢幕最遠角，擴散途中保持亮度，快到終點才淡出（`resolvePendoloHaloOpacity`）。強弱按分貝換算重音增益（`resolvePendoloWavePunch`：弱拍下限 0.35 比最強拍低 30 dB，亮度按指數變化，人眼看亮度近似對數，平方時中強拍看起來差不多；輕拍 / 重拍強度另外相乘）：弱拍的光暈淡、強拍滿亮，都用同樣的時間走到螢幕外角；錶盤點亮的亮度也一樣，放在震屏之外、齒輪和歌詞之下。
    - 波峰經過刻度那圈錶盤（1.15 倍輪半徑）時 60 個刻度一起亮，經過最外圈錶盤（1.4 倍）時整圈亮起，都隨後淡出（`lightPendoloDials`，overlay 裡畫）。
  - 寶石閃光（各齒輪中心，輕拍、重拍都觸發，強弱和光暈一樣按重音增益的平方）：WebGL 是疊加混合的 overlay，Canvas2D 是 `lighter`。
  - 以下只在重拍上：咬合火花（同樣畫在 overlay 裡；火花和兩個齒輪轉整圈同時噴出，數量、速度、大小是最早一版的）、8px 震屏。
- 顏色：主題強調色提亮到發光（`resolvePendoloBeatFxColor`），偏灰的主題用金色。
- 鼓點（效果「模擬鼓面」，`pendolo.drumhead`）：裝了 `htdemucs_gpu` 時，時計在屏上就讀這首歌的鼓點（`services/analysis/drumHits.ts`，GPU 分離鼓軌，一首約十幾秒，存檔後不再跑；邊分邊給，開始後一秒左右就有）。讀到後不再用拍點：底鼓、軍鼓讓光暈在原地按分貝曲線亮起再快速回落，寶石和兩圈錶盤一起亮；底鼓讓整個表面鼓起，重的再震屏；軍鼓打在偏離中心的位置，重的讓表面朝那邊傾；鑔片點亮刻度和刻度所在的內圈（只亮刻度太不明顯，2026-10-17 加上內圈）。沒有衝擊波、沒有火花。讀到之前、`until` 之後還沒算到的地方、沒裝模型、沒有 WebGPU，或沒有鼓的歌，時計不出任何效果。強度滑桿乘在光暈、鼓起、傾斜、震屏和鑔片點亮上（傾斜、震屏的門檻仍按原始鼓點強度判斷），1× 與調好的樣子逐值一致。
- 上面按拍點的那套效果（衝擊波、光暈、火花、按拍震屏）已於 2026-10-17 廢棄：程式碼保留，由 `usePendoloBeatFx.ts` 的 `PENDOLO_BEAT_LIST_FX` 關掉，不再執行。
- 機芯隨拍（上面「機芯」一條，效果「齒輪隨拍」，`pendolo.gearBeats`）同日擱置：登記為 `retired`，`PendoloClockworkCanvas.tsx` 只在它的強度大於 0 時把拍點交給齒輪，所以齒輪照原來的樣子走，時計也不再為它跑 beat_this。
- 關閉或未就緒時，所有 MotionValue 為 0、shader 的 wave uniform 為 0、不畫 overlay，畫面與原來一致。

### Sonnet

`sonnet/VisualizerSonnet.tsx` 負責 React shell/subtitle，`createSonnetPixiRuntime.ts` 建立 Pixi runtime（只管生命週期、段落場景快取、換歌溶解和每幀排程；shot 逐幀姿態 `sonnetShotFrame.ts`、場景轉場選擇 `sonnetSceneFrame.ts`、畫框 `sonnetFrameOverlay.ts`、片尾模糊 `sonnetOutroBlur.ts`、主題圖示紋理 `sonnetIconTextures.ts`）；其余 `sonnet*` 文件按 scene builder、shot flow、glyph/typography、post-process、resource pool 分工。注意 Pixi runtime、紋理和 RAF 的銷燬。

### Tempera

完整說明見 [`tempera/README.md`](tempera/README.md)——編譯期分鏡、拼貼排版、逐字時序、網點圖形語彙、文字反色 filter、漸變調色、片尾卡、畫布圖片池都在那裡。快速定位：

- `tempera/VisualizerTempera.tsx`：React shell / subtitle；`createTemperaPixiRuntime.ts`：Pixi runtime（scene cache ±1、絕對時間驅動）
- `temperaProgram.ts` + `types.ts`：段落 / shot / slice 編譯，121 种 shot kind
- `temperaLayout.ts` + `temperaMotion.ts`：拼貼排版與逐字入場求解
- `temperaDifferenceFilter.ts`：文字對背景逐畫素反色，改動前務必先讀那份說明裡的約束
- Tempera 渲染層不消費音訊（`audioPower`/`audioBands` 只傳給共享背景層）；智慧動感模式的「墨染奧行」讀的是鼓點（`temperaInkFlash.ts`），景深與運鏡在 `temperaDepth.ts`。

### Lumiere

繪光：舞臺光式的歌詞 PV——體積光束、煙霧、線稿與浮塵組成的「圖形組」，歌詞按光束明暗點亮。快速定位：

- `lumiere/VisualizerLumiere.tsx`：React shell / subtitle；`createLumierePixiRuntime.ts`：Pixi runtime（WebGL only，建一次、換歌就地交接，scene cache ±1，一幀最多做一件貴的事）
- `lumiereProgram.ts` + `program.ts`：整首編譯（段落首尾相接鋪滿時間軸、鏡頭、光位、段落轉場）；純音樂編譯成只有間奏鏡頭的程式，不造 ♪ 虛擬行
- `scene.ts` / `lumiereUnit.ts`：一個段落一個場景，運鏡在場景內部；執行時只在外面的 holder 上套轉場幀（`lumiereSceneFrames.ts`：出場幀 + 邊界後的交叉漸變，熄燈的變暗由場景自己的 fadeOut 完成）
- `lumiereSeamless.ts`：軌跡過渡（tuning `seamlessTransitions`，預設開）把按段落編好的程式併成整首一個單元——鏡頭 / 光位不變，段落之間也走光位交接，運鏡按原段落往返推拉；它是編譯選項（`LUMIERE_COMPILE_KEYS`），切換時重新編譯、經同曲 swapSong 清場景快取，不重建 WebGL。歌詞視窗按需排版（只排當前行前後幾行，見 `text/windowLines.ts`），所以整首一個單元建場景約 45–50 ms，與按段落相近；`lumiereUnitLayout.ts` 放領頭光位 / 逐行排版 / 運鏡這幾個由鏡頭決定的純函式
- `lumiereRuntimeTuning.ts`：使用者 tuning → 場景 tuning、畫質檔（full / balanced / low 只降圖形組 filter 解析度、封頂煙霧倍頻，文字保持滿解析度）、哪些改動要防抖重建場景
- `lumiereAudio.ts`：`audioBands.bass` / `treble` / `audioPower` 歸一化到 0..1（主播放器 0..255、預覽 0..1）並做起音 / 釋放平滑；渲染層消費音訊
- `lumiereCreditsLayer.ts` + `credits.ts`：片尾卡在最后一句唱完前几秒才建；`overlay.ts`：取景器畫框
- `lumiereDarkField.ts`：暗場底（tuning `darkField`，淺色主題保底 0.94）是執行時鋪在所有場景與片尾卡之下的一整塊底，不隨段落轉場變化；光場著色器的 `uDark` 在 folia 裡恆為 0
- 歌詞字號由光位的文字區決定，通用字號設定隻影響底部字幕

### Nebbia

霧箋：下雨天公交車起霧的車窗上，手指一筆一筆寫歌詞，寫過的地方透出窗外的雨夜街景，過一會兒重新起霧。原型在 `feat/fog-write-prototype` 分支的 `dev/prototypes/fog-write/`（獨立 HTML，引數可調），這裡是接入版。快速定位：

- `nebbia/VisualizerNebbia.tsx`：React shell / subtitle；`createNebbiaRuntime.ts`：執行時（WebGL2，建一次，換歌、tuning、主題就地推進去；暫停時停迴圈、拖進度補一幀；靜態模式照常寫字，窗外勻速走，不顛簸、沒有小雨點）；`nebbiaSceneClock.ts`：窗外時鐘（float32 精度：走過 1000 秒後換歌時歸零，一首連放滿 3600 秒才硬迴繞）；`nebbiaFrameUniforms.ts`：主著色器每幀的 uniform
- `nebbiaGl.ts`（`nebbiaGlUtils.ts`：編譯連結、建紋理）+ `nebbiaShaders.ts` + `nebbiaSceneGlsl.ts`（`nebbiaSpotGlsl.ts`：聚光燈光柱）：霧的預渲染和主畫面兩個全屏著色器程式。窗外夜景（樓群、霓虹、路燈、倒影、車燈、雨）兩層模糊版本先由霧的預渲染程式在 1/4、1/8 分辨率的 RGBA16F 上各畫一次（`nebbiaFogGl.ts`；沒有 `EXT_color_buffer_float` 或那個 FBO 拼不完整時不編它，改編主畫面自己算霧的那一版），主畫面合成霧、擦痕、水珠折射；擦痕邊、起霧大塊和閃點的靜態噪聲改尺寸時算進一張紋理（`nebbiaNoiseTex.ts`，自己的小程序）；水珠是 raindrop-fx（MIT）的法線精靈，例項化畫進兩張水珠紋理。兩個程式各只有一個輸出：合成一個程式時 D3D11 上冷編要 6 秒多
- `nebbiaBuildingCache.ts`：窗外樓群的快取（遠近兩層 × 三檔模糊各一張橫向環形紋理，取樣單元 9–14），車往前開時每幀只用補畫程式補新露出來的幾列；開始、改尺寸、換配色、車速突變時整張重畫（一幀一檔），沒畫好的那檔和水珠透鏡照舊現算
- `nebbiaPrograms.ts`：六個程式（霧的預渲染、主畫面、水珠精靈、擦痕遮罩、樓群快取的補畫、靜態噪聲紋理）在後臺編（`KHR_parallel_shader_compile`，每幀問一次，編好前不畫）；`nebbiaShaderWarmup.ts`：按同樣的編法先編一遍（`entry.tsx` 的 `prewarm`；儲存的樣式是霧箋時啟動就編，否則首屏出來後空閒時編），GPU 程序的程式快取命中，掛上時不再等冷編
- `nebbiaChars.ts`：`Line` → 逐字 `{ ch, t, d }`（`buildLineGraphemeTimeline`），emoji 換成 lucide 圖示，詞分組走 `segmentLyricWords`（所以 `usesWordSegmentation`）；句尾隨手畫的圖示取主題 `lyricsIcons`
- `nebbiaBlocks.ts` + `nebbiaCompositions.ts` + `nebbiaLayout.ts`：照商籟的主詞 / 副主詞 / 虛詞和橫條、十字、豎柱、刊頭等構圖排整首，避開這句出現時還沒消失的句子；使用者字號是排版字號的倍數
- `nebbiaScene.ts`：每個字的位置、手寫變形、水珠，出現方式（快的句子慢慢顯現），讓位（後一句要寫到這句位置時這句提前起霧）；`nebbiaWipe.ts`：手指抹掉
- `nebbiaMask.ts` + `nebbiaInk.ts`：每幀在半解析度 2D 畫布上畫擦痕遮罩（按演唱時長一筆一筆寫）
- `nebbiaGlyphs.ts`：字形來源依次是 lucide 圖示、AnimCJK 筆順（`nebbiaStrokes.ts`）、主題字型的骨架追蹤（`nebbiaSkeleton.ts`）。筆順資料是 Arphic Public License（AnimCJK 的 graphics 文本檔案只給了 APL），不進儲存庫：建置時 `dev/nebbia/nebbiaStrokesPlugin.mjs` 從釘死 commit 的 AnimCJK 下載，生成產物根目錄的 `nebbia-strokes.json`，授權文本放 `licenses/nebbia-strokes/`；開發伺服器第一次請求時才生成，快取在 `node_modules/.cache/folia-nebbia-strokes/`。下載失敗（或設 `FOLIA_NEBBIA_STROKES=off`）時沒有這個檔案，中日文也走骨架，筆順是估的
- `nebbiaHits.ts`：雨點打窗，每 20 ms 一格、格內隨機只由歌和格號決定。智慧動感模式的「疏雨輕車」（`entry.tsx` 的 `beatEffects`，`source: 'stems'`，兩個分項各一條滑桿）開著、這首歌分析過時，雨點跟人聲：跟 HTDemucs 分出的人聲軌走（`services/analysis/vocalEnvelope.ts`，每幀按 `getBeatFxHeard().key` 取），小雨點按逐幀響度在 ±1.5 秒內的範圍歸一後的能量落，大雨點砸在起音上，和原型一樣；雨點強度乘小雨點密度和大雨點大小（大雨點按 1 倍排好，畫的時候才乘，拖滑桿不重排），拉到 0 不下雨。否則退回播放器的人聲頻段（`audioBands.vocal`，自適應歸一），大雨點在六成的詞開唱時砸
- `nebbiaDrizzleRide.ts`：疏雨輕車每幀讀的那份（開關、兩條強度、人聲軌包絡，推著鼓點顛簸）。`nebbiaDrumBumps.ts`：疏雨輕車的鼓點顛簸。這首歌有鼓點（`getDrumHits`，同一趟分離）時車只在底鼓上顛（力度 ≥ 0.35，至少隔 0.3 秒，幅度隨力度，乘這一項的強度和 tuning 的顛簸），不再隨機顛；拖進度只挪游標不補顛。沒鼓、沒分析完時照舊隨機顛
- 前面霧玻璃上的水和窗外分開選（tuning `glass`，著色器變體，換了重建執行時）：雨窗（`nebbiaDrops.ts` 的大大小小凝結水珠，雨點打窗、小雨點密度和大雨點大小兩條滑桿）或凝露（`nebbiaCondensation.ts`：照 raindrop-fx 的 droplets 一層很密的細小冷凝水珠、沒有大水珠，一顆顆慢慢凝出、掛一陣再縮沒、在別處再凝出；例項照舊畫進 `uField`，主着色器的 `NEBBIA_DEW` 變體把它們畫得比霧亮一點、帶高光，細水珠折射的窗外讀 `nebbiaFogGl.ts` 多預渲染的一層清晰的（1/4 分辨率，模糊 0.006 和現算的一樣；讀霧那層 0.03 的會糊成水垢），擦痕邊的水珠照舊現算；每顆固定一格例項，每 50 毫秒才更新正在凝出、縮沒的那些格，沒變時水珠紋理不重畫；多少、大小、高光三條滑桿）或融雪（`nebbiaSnow.ts`：窗外一直在下雪（`nebbiaSnowFall.ts`，遠、中兩層往下落，跟著車速往後斜、輕輕晃、慢慢轉；水族箱裡不下），貼上玻璃的雪從遠處飄過來：按透視從遠層那麼小、淡、糊變大變清楚，跟著窗外的雪往下落（車速越快越斜、越快；水族箱裡無風），快到時慢下來，輕輕貼上玻璃粘住；六成小團、四成枝晶（一半缺一兩個角），16 張階段貼圖交叉淡入淡出地化，化出的水從最厚的幾處滲成釘住的水珠（水量和雪花大小是對數關係，雪調大也不會滿屏大水），化完放開、照 raindrop-fx 的物理走（`nebbiaSnowWater.ts`：分珠、合併（密度按質量平均），沿邊蒸發（小水珠十來秒幹，雪一直下玻璃上的水也很快穩住），另加一道門檻，並得夠大的才滑，小的掛著不動，單顆水珠有大小上限，不會越滾越大），滑過的地方把霧擦薄一半；水珠停久了從中間往外凍，收成更小的冰珠，凍到一定程度貼著玻璃往下滑，身後留凍住的小冰點（冰芯排成雪花例項畫）；寫字留下的水珠同樣結冰，但凍在原地不滑，按留下的時長直接算、跟著字一起淡沒（`nebbiaInkIce.ts`）；雪花在主畫面之後用 WebGL 例項畫（`nebbiaSnowGl.ts`，全部階段貼圖拼成一張圖集），被身後的光照著：取霧的光暈層，暖燈下泛暖黃、藍處帶冷藍、暗處暗下去；逆光時像冰一樣被照透，按冰晶厚薄折射身後稍糊的窗外（`uFogBlur`），斜面帶一道亮邊，冰稜在斜面方向和身後光照的方向成固定角度的地方閃出色散的火彩（`nebbiaFireGlsl.ts`，光不動顏色就不變，窗外的燈移過去才沿冰稜掃過），靠近亮光的雪外面散一圈很淡、不大的柔光；水珠例項照舊畫進 `uField`、不建雨窗的凝結水珠；和歌詞的水聯動：寫字的筆尖、抹字的手指、從筆畫往下淌的水珠掃過時雪當幀化開，連同那裡的水珠一起被吸走（當作並進了歌詞的水，水量不另算），寫好、邊上還掛著水珠的筆畫吸走挨著的雪水；落在水上的雪（雪化的水珠、還掛著水珠的筆畫、往下淌的水珠、筆尖）一沾水 0.25 秒就化沒，水並進那裡的水，慢慢顯現的字不碰雪；街景窗外不下雨（雨的設定在融雪下不可選）；多少、大小、化得多快三條滑桿）。換窗外（設定面板、命令面板）不動玻璃；沒存過玻璃的舊 tuning 讀時按窗外搭配（`NEBBIA_GLASS_FOR`：街景配雨窗、水族箱配凝露）。疏雨輕車的雨只打在雨窗玻璃上，車只在不畫水族箱時顛。
- 窗外第二套場景水族箱「夢海流螢」（tuning `behind: 'aquarium'`，和街景一樣是著色器變體：`nebbiaShaders.ts` 的 `nebbiaSceneShaders(scene)` 按場景拼著色器，切換時重建執行時；水族箱不編樓群快取的補畫程式）。`nebbiaSceneCommonGlsl.ts`：兩套共用的噪聲、發光點和開關位；`nebbiaAquaGlsl.ts`：水（跟主題天色和強調色）、水面光束、沙底焦散、礁石水草和水草上一串串熒光粒子，窗外開關換個說法沿用（樓群 = 礁石水草，光斑 = 水草上的熒光粒子，車燈 = 大泡，馬路 = 沙底，雨 = 細泡）；`nebbiaJellyGlsl.ts`：水母（霧後面只畫傘蓋和拖尾光）；`nebbiaBubbleGlsl.ts`：溫泉似的細泡和偶爾的大泡。`nebbiaAquarium.ts`：窗外是水族箱時每幀調，推著水母（`nebbiaJellies.ts`：位置、大小、收縮、顏色）和跟拍的水草、大泡走，都寫進一份 uniform 交給著色器；設定裡水母數量、水母大小、氣泡多少三條滑桿只在水族箱時顯示，顛簸不顯示。智慧動感模式的「舞潮踏拍」（`source: 'beats'`，水母、水草、氣泡、聚光燈四個分項各一條滑桿）：每拍水母全部收一下（普通拍輕、小節第一拍重），水草左右交替推一下（`nebbiaWeedSway.ts`：欠阻尼彈簧，梢比根晚到），沙底冒出一排大泡（開著時不冒隨機大泡），聚光燈光斑放大一下；走過的拍由 `nebbiaBeatCursor.ts` 按聽到的時刻（扣掉輸出延遲）給，拖進度只挪游標不補拍。它只在窗外選了水族箱時才算，「疏雨輕車」反過來在選了水族箱時不算（播放頁透明時窗外透出後面，水珠裡折射的還是水族箱，車也不顛）（`entry.beatEffectOnScreen`，見上面 `beatClockTargets.ts`）：水族箱裡沒有雨打窗、車也不顛，不為它分離音軌
- `nebbiaSpot.ts`：兩盞聚光燈追正在寫的字（按書寫時刻 `wt`，慢慢顯現的按演唱時刻）（目標沿字連續移動 + 臨界阻尼彈簧 + 平滑時鐘，避免一抽一抽）
- `nebbiaPalette.ts`：主題 → 窗外配色（背景壓成夜色，強調色是聚光燈和霓虹）
- 歌詞字號由排版決定，通用字號設定作為倍數；不畫共用背景（`background: false`）

### Metaphor

隱喻：概念化的實驗動畫——墨的融球和流體凝成歌詞，半調網點加砂紙顆粒，靠多機位硬切、轉場、拉遠來動。畫面完全由播放時間決定（不積分），拖進度、暫停、匯出都對。使用者定的四條（2026-11-16）：不要假 3D 的鏡頭（機位永遠正對畫面，沒有偏轉、俯仰，所有東西在一個平面上）；鏡頭在一個鏡頭裡只極慢地蠕動，要走遠的不搖不滑，分幾檔卡在詞上跳切；融球不往下滴，像對撞實驗那樣撞開、沿螺旋軌跡甩出去；整體都慢。再後來（2026-11-17）：主題沒指定字重時用 300（纖細）；線稿按畫面的寬高比擺進空著的地方（把全景看得見的那塊切成大格，去掉碰到字的，剩下的挑一半左右——空的那片分得到圖，但不擺滿，保持不均衡）；裝飾要和字一樣毛、一樣歪——圖形著色器裡整個世界共用一張位移場（接頭不散開），線的邊是緩坡（顯影的噪點閾值切出毛邊），墨線兩邊帶一圈網點。只有標點的句子（「......」）不算歌詞，歸間奏。之後又定了一條：漢字等筆畫密的字太粗不好讀——它們用輕一檔的字重（最多 500）畫、周圍那團墨也淡一些（`metaphorGlyphs.ts`），各機位的留邊收緊讓字整體更大（`metaphorCamera.ts`）。快速定位：

- `metaphor/VisualizerMetaphor.tsx`：React shell / subtitle；`createMetaphorRuntime.ts`：執行時（three.js，建一次，換歌、主題、tuning、暫停就地推進去；暫停時停迴圈、拖進度補一幀）。一個 cue 一套東西（排版、字形圖集、幾何、融球規劃），提前一個備好，只留當前的和相鄰的。開發版有 `window.__metaphorDebug`（`renderAt(秒)` 停在某一刻、`program()`、`shotAt(秒)`）
- `metaphorProgram.ts`：分鏡表。整首編成首尾相接的 cue（一句歌詞或一段間奏），每個 cue 裡幾個硬切的鏡頭，切點吸到詞開唱上；八種機位（全景、特寫、跟字、微距、傾斜、留白遠景、拉遠、衝鏡）、三種轉場（硬切、漫墨、衝鏡；閃白使用者不要，已去掉）、反相都按歌的 seed 選。長的間奏（超過 36 秒）切成二十來秒一段、各是一個 cue，每段換一版線稿、版面和對撞；純音樂整首都是這樣的間奏段，曲名在第一段上。沒有盡頭的（純音樂、最後一句以後）切到 720 秒，再往後才是一個迴圈的 cue
- `metaphorLayout.ts`：一句歌詞按詞（`segmentLyricWords`，所以 `usesWordSegmentation`）切開，按構圖（方陣、階梯、主詞、豎排、散置、齊行——每行放大到一樣寬，海報的排法）擺到世界座標，字的時間來自 `buildLineGraphemeTimeline`
- `metaphorCamera.ts`：鏡頭在某一刻的機位（看向哪、多遠、滾轉）、轉場的量（漫墨）、一句出現和化開的進度。正在唱的詞跑出畫面時硬切：機位平移到把它擺進畫裡，偏移留到下一次出畫或分鏡自己跳檔（增量快取，結果與每幀從頭算一樣）；要挪的不到畫面短邊 6% 就不切；特寫、衝鏡切的時候連同後面裝得下的詞一起擺進來；大特寫只拍它對準的那個詞，之後換成特寫一個詞一個詞地跟。跟字換詞時直接跳；拉遠分三檔、卡在鏡頭裡詞開唱的時刻上跳（詞不夠就均分）；衝鏡隔 0.16 秒連跳三格
- `metaphorShapes.ts`：融球和裝飾（網點雲、大墨團和繞著它的小墨滴、壓在字上的強調色融球、圓環、細線），帶墨的大墨團擺在字的包圍盒外面，不壓字；對撞（兩顆墨球相向加速，撞上後一團墨、一圈衝擊環、沿螺旋線減速甩出去的碎片和身後的一串點，時刻由執行時挑：歌詞卡在詞開唱上，間奏隔幾秒一次）；剛唱到的字放出的一對粒子
- `metaphorFigures.ts`：線稿和版面（使用者要的題材：天體物理、晶體結構、分子、粒子物理實驗、費曼圖、量子場論、計算草稿）。十九種圖——行星軌道、星圖、晶格、晶胞、分子、探測器截面、費曼圖、路徑積分、演算草稿，加十張高能物理的草稿圖（電磁簇射、衰變鏈、氣泡室照片、不變質量譜、企鵝圖、箱圖、加速器環、希格斯勢、跑動耦合常數、切倫科夫光錐）——用細線 / 虛線、圓弧、波浪線、點（`metaphorShapes.ts` 的圖形，著色器裡按世界單位算線寬）和註記小字畫，一筆一筆隔 0.2 秒冒出來。一個 cue 挑幾張擺在字的包圍盒外面（間奏在舞臺裡排開），另有一張大的墊在字後面、只進半調（全景裡字佔滿畫面，看得見的主要是它）。版面（`planMetaphorBackdrop`）：字後面的網點層（色帶、方格紙、同心弧、點陣）和貼著字塊的規線、裁切標記、行號與時間碼。註記（公式、標籤）走字形圖集的另一種字型（襯線斜體，key 前加 `METAPHOR_NOTE_PREFIX`），在字形幾何裡排在歌詞後面，結束時間是 `NOTE_END`，著色器靠它認出來、只畫細的墨字。加新圖：寫一個 `draw*`（在半徑 1 的座標裡用 `Pen` 畫），登記進 `DRAW` 和 `METAPHOR_FIGURE_KINDS`
- `metaphorGlyphs.ts`：字形圖集。每個字在 2D 畫布上畫一格，兩個通道：緊的（切閾值就是字形）和寬的（大模糊，字周圍的一團，和融球挨近了會連起來）
- `metaphorShaders.ts`：兩遍。墨場——字形和圖形用加法混合畫進半浮點離屏圖（R 墨、G 網點濃淡、B 強調色的墨）；顯影——全屏一遍：流場推歪取樣位置（每秒 8 格地跳，流場本身走得很慢）、被噪點攪過的閾值、半調網點、砂紙顆粒（每秒 6 格）、反相、漫墨。平方立方都寫成相乘（負數的 `pow` 在 D3D 上是 NaN），雜湊用不帶 `sin` 的那種（便宜的在整畫素大座標上排出豎紋） 畫面四角的裁切標記也在顯影裡畫（釘在螢幕上，不跟鏡頭）。
- `metaphorPalette.ts`：主題 → 紙（背景色）、墨（主色）、強調色、網點（次色）。強調色和墨同色時（預設主題）換成一檔灰。「畫面反相」（tuning 的 `flip`，設定面板「墨」一組和播放頁快速操作裡各一個開關）把紙和墨對調，等於把對主題明暗的反應翻過來；「反相鏡頭」（`negative`，只在設定面板裡）是另一回事：只有一部分鏡頭對調。關鍵字著色（tuning 的 `keywordColors`，預設關）：主題的關鍵字（`wordColors`，匹配走共用的 `wordColoring.ts`）各用自己的顏色——墨場多一個輸出（`uTint`：顏色乘墨量、墨量），字形把關鍵字的顏色、強調色融球把主題強調色寫進去，顯影時相除得到每一處的顏色；和紙分不開的顏色往墨那邊拉（`resolveMetaphorKeywordColor`）。關掉後關鍵字和別的字一樣是墨色
- `metaphorBeatFx.ts`：智慧動感模式的「湮滅對撞」（`entry.tsx` 的 `beatEffects`，讀拍點）。對撞的時刻挪到拍上——0.9 秒內有小節第一拍就挪過去，否則 0.3 秒內最近的一拍，都夠不著不動；兩顆墨球提前出發，正好在拍上撞。平常的每一拍從時刻最近的對撞點放一圈小衝擊環，重的拍、小節第一拍更大，沒有節奏的小節不放；強度滑桿放大的是這些小環。只看節拍表和播放時間（`getBeatFxEvents()`），拖進度也對；迴圈的 cue 不挪。節拍表沒就緒、效果關著、靜態模式時畫面和原來逐畫素一樣
- 歌詞字號由鏡頭決定，不讀通用字號設定；不畫共用背景（`background: false`）

### Hanabi

花火：日式歌詞 PV——色塊字、煙花 MG，鏡頭之間整個世界持續上升。移植自 lumisynth 的 `src/packs/hanabi`（設計說明在 lumisynth 的 `docs/HANABI.md`）。快速定位：

- `hanabi/VisualizerHanabi.tsx`：React shell / subtitle；`createHanabiPixiRuntime.ts`：Pixi runtime（WebGL only，建一次、換歌就地交接，scene cache ±1，一幀最多做一件貴的事；空閒的幀裡 `scene.prepare` 提前 1.5 秒備好馬上要出場的鏡頭：畫字形圖集、建煙花池 / 裝飾件 / 拼貼，建場景時只排版不光柵化）
- 效能約定：每幀有顯隱、換混合模式或 Graphics 重畫的層各自是渲染組（`isRenderGroup`：煙花池、環境層、每行字的色塊層與字層、每個裝飾件），Pixi 只重排那一組的繪製指令；疊加的閃光單獨一個池畫在上面，精靈不來回換混合模式。畫質檔（tuning `renderQuality`，`hanabiTuning.ts`）：均衡 / 省電只降煙花輝光的解析度（少降對應的級數，輝光寬度不變），省電再少畫環境粒子；字與全屏輝光始終滿解析度
- `hanabiProgram.ts` + `program.ts`：整首編譯（段落首尾相接鋪滿時間軸；第一句晚於 3 秒時前面單獨一個間奏段；段後空隙 ≥ 3 秒時最後一句唱完 0.6 秒收住、剩下的給間奏鏡頭；長於 10 秒的間奏切成約 7 秒的幾段；純音樂只有間奏鏡頭）。分段規則與繪光共用 `../paragraphStructure.ts`
- `scene.ts` + `timeline.ts`：一個段落一個場景，世界上升與旋轉在場景內部（tuning `spin`：世界繞畫面中心貫穿整個單元一直在轉，鏡頭內約 11°/秒慢轉、鏡頭邊界跟著上升再甩過 34°–80°（`timeline.planSpin` 排角度）。`timeline.spin` 按角速度設計：上升窗口裡世界與上升一起按 `easeSwing` 甩過去（速度是 (1 − u²)⁴ 的圓頂鼓包，兩頭緩、中間快，`SWING_SHARPNESS` 調緩急），慢轉的速度用七次 smootherstep（`easeSeptic`）換過去，位置、角速度、角加速度都連續，慢轉與快轉之間不會一下頓住；上升與鏡頭內運鏡在窗口裡也用 `easeSwing` 過渡。每段從整首歌的方向起轉，邊界兩成換向、之後一半機率轉回，單元最後一個鏡頭一定轉回原方向，段落之間接上的總是同一個方向。每個鏡頭的 holder 繞「定格時的畫面中心」反向轉回自己的角度，鏡頭中點時構圖正好是原樣）；執行時只在外面套段落轉場幀（`hanabiSceneFrames.ts` + `hanabiTransitions.ts`：上升 ascend / 閃白 flash / 開花 bloom，出場幀 + 邊界後的交叉漸變，上升的舊畫面過了邊界按原速繼續滑走、轉走，三種都帶一點旋轉，乘 `spin`）
- `hanabiSky.ts`：夜空底，執行時鋪在所有場景之下（tuning `sky`）；`sky` ≥ 0.5 時配色換成深底的調色盤（`color.ts`）
- `hanabiCreditsLayer.ts` + `credits.ts`：片尾卡；`overlay.ts`：畫框裝飾
- `text/`（文字引擎：排版、色塊、逐字入場 / 強調 / 退場）與 `mg/`（煙花、升空尾跡、裝飾件、環境粒子）同 lumisynth；`catalog.ts` 是 50 個鏡頭預設
- `collage/`：folia 加的日系可愛 PV 拼貼（tuning `collage`，0 關掉）。`collagePlan.ts` 是純資料：每個鏡頭按族挑一種配方（scrapbook / strips / echo / window / stickerbomb / quiet，間奏 bridge，歌曲以前奏開頭時第一個間奏是 opening 標題卡），算出不帶字的裝飾帶（電影膠片、剪刀剪出的剪下線、蕾絲花邊）、關鍵詞重複空心字、白邊貼紙、膠帶、格子紙片、小視窗、編號標籤、開花時蹦出的主題圖示貼紙（主題 `lyricsIcons` 里的 lucide 圖示，沒有時用 Flower；外殼在建執行時與換歌 / 換主題前先載入，`collagePainters.ts` 經 `resolveLucideIconNode` 用 Path2D 畫成白邊貼紙）、跟著升空尾跡轉著上去的小圖示、間奏往上飄的貼紙氣球，都擺在字組外面或字後面；`collagePainters.ts` 用 Canvas 畫紋理、按 key 快取在場景單元裡；`collageViews.ts` 全用精靈 / 平鋪精靈，不用 Graphics 和遮罩；`unitCollage.ts` 是整段一份的網點底紋和左緣豎著的電影膠片，跟著世界上升走。片尾卡也掛一份（蕾絲花邊 + 膠片）。曲名、藝人烘焙進了開場標題卡，變了會防抖重建場景
- 配色加了糖果色角色 `kawaii`（`color.ts`），畫框與片尾卡用它；色塊上的深色字是深梅紫 `0x2b1f3d`，與拼貼件同色
- bloom 與繪光共用 `../pixi/bloomFilter.ts`
- `hanabiScreenBloom.ts`：全屏輝光。執行時在整個場景層（所有段落場景，不含夜空底與片尾卡）上掛一個共享 bloom（`pixi/bloomFilter.ts`，濾鏡區域固定為整個畫面、解析度 `inherit`），強度 = 整體輝光（tuning `bloom`，預設 0.8）+ 副歌輝光（tuning `chorusBloom`，預設 1.3）× 副歌權重；副歌時段由編譯時按歌詞行的 `isChorus` 並出來（`program.chorus`，相鄰副歌行合併，空隙 < 1.5 秒也合併），前後平滑亮起、收回；強度為 0 時摘掉 filter。兩項都是每幀現讀的欄位，拖滑塊不重建場景
- `hanabiBeatFx.ts`：智慧動感模式的兩個效果。「隨拍開花」按節拍表在夜空上半部每拍開一朵小煙花，小節第一拍提前升空、正好在拍上開大的，重音越強開得越大、沒有節奏的小節不開；執行時把節拍表交給在畫的場景，場景按拍的時刻把煙花放進那時所在的鏡頭（跟著上升、旋轉）。「隨拍推鏡」把拍的包絡套在整個場景層上（以畫面中心推近、左右輕擺）。靜態模式、僅顯示歌詞文字時都不放
- 歌詞字號由每個預設的文字區決定，通用字號設定隻影響底部字幕

### Tune

調諧：字元畫場景（星空飛行、山坡、小屋、雪地營火四個場景，按歌的種子挑一個，換歌時用掃描線溶解過去）裡走著一個畫素角色，歌詞是畫素字型拼成的橫幅，從右往左漂過畫面上方。快速定位：

- `tune/VisualizerTune.tsx`：React shell / subtitle；`runtime.ts`：Pixi runtime（WebGL only，建一次、換歌就地交接）。兩種幀率：場景和角色按 `SCENE_FPS`（30）重畫、整格移動，是字元終端的質感；歌詞橫幅是 sprite，每個顯示幀按小數格位置平移，跟隨全侷限幀。低幀率整格挪動的歌詞看著暈，所以只有歌詞走顯示幀率。
- `grid.ts`：一格一個 RGBA 畫素的字元網格（R 字元碼、G 亮度、B 強調色比例），`display.ts` 用一個全屏四邊形 + 等寬字元圖集把它畫出來；紙色和墨色取主題的背景色和主色，紙色亮時強調色壓暗。
- `scenes.ts` + `landscape.ts`：四個場景；`stage.ts`：角色在世界裡的站位指令碼、鏡頭跟隨、四幀步態（按走過的距離換幀，腳不打滑；角色和鏡頭都按整格走，免得角色隨鏡頭前滑後彈）。
- `actor.ts` + `portraits.ts`：48 × 48 的角色畫素畫（原版和七個擬人角色），每個場景幀畫一次再貼成 sprite；`decorations.ts`：擬人角色各自的場景裝飾（強調色）。設定面板（`TuneSettingsPanel.tsx`）的頭像也用 `paintActor` 畫，不起 Pixi。
- `mood.ts`：角色隨音樂和歌詞的姿勢（純函式狀態機，每個場景幀算一次）。在站著的停留點（listen、look）按拍點頭或踏步、高能段重拍跳、唱重複的句子（多半是副歌）揮手、間奏或安靜時坐下、一句開唱時抬眼、間奏後第一句指向歌詞；別的停留點只疊點頭和抬眼，走路遇到真的安靜會停步（最多 12 s）。拍子來自節拍效果「角色隨拍」（`tune.actorBeat`）開著時的 beat_this 節拍表，相位按節拍表的時鐘（聽到的時間）算；關著時按低音的起音估。姿勢至少保持 1.5 s、在拍上換，坐和站、起跳和落地之間夾一幀半蹲；平緩主題不跳不揮手，靜態模式不動。有形式化模型 `test/formal/tuneMood.model.test.ts`。
- `pet.ts` + `tricks.ts` + `props.ts` + `effects.ts`：音樂和歌詞之外的「桌寵」小動作。`pet.ts` 是排程（純資料、和角色無關）：閒著時按權重隨機挑一個（伸懶腰、打哈欠、晃腿、看書、喝東西、吹泡泡、悠悠球、紙飛機、追蝴蝶、擺弄場景物件……，`TRICKS` 里 weight 不為 0 的），每個有自己的長短和冷卻，最近三個不重複（只剩這三個能做時只避開上一個），兩個之間隔 4–10 s；唱到帶關鍵字的一句（雨、星、花、貓、雪、月、風、心、太陽、鳥、夢、夜、茶、書、舞、再見、光、海，依歌詞內容比對不同寫法，拉丁字母的按整詞）拿出對應的道具（漢字按 `except` 排開常用詞，短假名不收），全域性 25 s、同一個 90 s 冷卻，一句最多一次、取這一句裡第一個此刻做得了的、只等到這一句唱完。優先順序：音樂的動作（跳、揮手、指歌詞）> 關鍵字 > 閒置 > 點頭踏步；音樂的動作一來，正在做的在 0.3 s 的收尾裡放下。每個小動作要的身體（`need`：腳、手、只動頭）由停留點決定，飛行和喝茶、烤火這類只做頭部的；剩下的時間放不下就不挑。平緩主題只做標了 `calm` 的、慢一半，靜態模式什麼都不做。角色偏好是可選的 `PREFERENCES` 權重表，新角色不用寫。`tricks.ts` 把小動作疊成姿勢（通用骨架：手的十來種位置、眼睛、嘴、踢腳、轉身），進出都過一幀放下手 / 半蹲；`props.ts` 在角色圖上畫小道具（書、杯子、傘、貓、墨鏡、鳥……），位置取 `paintPose` 交回的身體錨點（頭頂、眼、嘴、手、地面），所以每個角色都對得上；`effects.ts` 把冒出來的東西（Z、音符、泡泡、紙飛機、蝴蝶、雨點、星星、風箏、心、螢火蟲，擺弄場景時唱機轉快、路燈閃、小屋亮燈冒煙）畫進字元網格。每個場景的站位腳本里有一兩個專給小動作的空停留點（listen、look）。DEV 下 `__tuneDebug.trick('umbrella')` 立刻做一個。有形式化模型 `test/formal/tunePet.model.test.ts`。
- `keywords.ts`：主題關鍵字（wordColors）在歌詞橫幅上著色，匹配規則同 `wordColoring.ts`；顏色和紙色對比度不夠時按 OKLCH 調亮度、色相不變。tuning 的 `keywordColors` 關掉就全是墨色。`shownScene.ts`：「自動」時正在畫哪個場景，給控制欄的「切換場景」用（播放頁的優先於樣式預覽的）。
- `lyrics.ts`：畫素字型（`fonts/` 里的 FPX 點陣圖，`pixelFont` 只解碼用到的字）→ 橫幅。寬過畫面的一句在空格或 CJK 字間折成幾條（`wrapLine`，不在收尾標點前折）；`planLyrics` 給每條排車道和出場時間（同一車道不追尾），能放下的一條開唱時整條在畫面裡，車道排得晚的開唱後 0.6 秒內平滑追進來；歌有和聲行時（共享的 `VisualizerHarmonyOverlay`）車道從和聲行下面開始。`layoutLyrics` 是純時間函式，拖進度也對；`clearLyrics` 在網格里清出橫幅底下的一條，`lyricLayer.ts` 畫橫幅 sprite。
- 字型：Fusion Pixel Font 10px（合併 Ark Pixel、Galmuri、BoutiqueBitmap9x9），SIL OFL 1.1，許可證全文在 `public/licenses/tune/`（隨產物發出），轉換說明在 `tune/fonts/README.md`。字型檔案是單獨的資源，切到調諧時才讀。

### Machi

町景（實驗）：three.js 程式化生成的街角微縮模型（約 12m×12m 底座，正交斜俯視），歌詞是場景裡的招牌、螢幕。底座與路面薄板共用 `engine/geometry/plinth.ts`。設定裡選場景（便利店街角、加油站停車場、城寨酒吧）、時間、天氣，三項都可以“自動”。不挂共享背景（`background: false`），天空自己畫。快速定位：

- `machi/VisualizerMachi.tsx`：React 外殼 / 字幕；執行時用 `pixi/pixiRuntimeHost.ts` 的 `useVisualizerPixiHost` 託管（與渲染器無關），建一次，換歌、換主題、換設定、暫停、靜態模式就地推給它；WebGL 上下文丟了換一個 epoch 重建
- `machi/tuning.ts` + `types.ts` + `machiTuning.ts` + `MachiSettingsPanel.tsx`：tuning（`machi_tuning`：場景 / 時間 / 天氣，都可以 `auto`，“自動”場景按 seed 選，`resolveMachiSceneId`；鏡頭 `camera`：預設視角或自定義視角，`views` 每個場景存一份相對它預設構圖的轉角、俯仰、縮放倍數、沿地面的平移（以前共用的一份 `view` 讀進來時分給每個場景）；運鏡 `motion` 與快慢 `motionSpeed`（倍數）；景深：光圈 `aperture`（f 值，f/1.4–f/16，面板按檔走，f/8 是原來的微縮感）、`dof` / `dofRange` / `tiltShift` 與對焦 `focus`（畫面中心 / 歌詞屏 / 手動加 `focusOffset`）；畫質 `quality`：解析度（螢幕畫素的幾成）、抗鋸齒（關 / FXAA / SMAA / 超取樣）、陰影、倒影、輝光與光條、自動降級開關，面板上的高 / 平衡 / 低是幾套細項（`MACHI_QUALITY_PRESETS`），不單獨存，由 `resolveMachiQualityPreset` 從細項推出來，對不上就是自定義；幀率上限是全域性設定，不在這裡），設定面板（場景用線稿小圖，不放即時預覽；自定義視角有五個滑塊與“回到預設構圖”，調的是正在畫的那個場景的一份，場景“自動”時多一排可以挑場景；正在畫哪個場景由 `shownScene.ts` 從執行時報上來，有幾個執行時時以後出現的那個為準）與快捷控制元件的四個輪換膠囊（場景、時間、天氣、視角）加運鏡開關和攝影機按鈕。鏡頭與景深那幾項的文案、讀數格式、光圈的檔放在 `cameraControls.ts`，設定面板和取景控制條共用。自定義視角下在播放頁拖動，停穩後經 `onVisualizerTuningChange` 存回 tuning 裡那個場景的一份（主視窗由 `useVisualizerRendererModel` 交給當前樣式的 store action，樣式視窗進草稿）。
- `machi/MachiCameraBar.tsx` + `cameraBar.ts`：播放頁上的取景控制條（像遊戲的拍照模式）。控制面板的攝影機按鈕（開啟時經 `onClosePanel` 收起面板，`VisualizerQuickControlsProps` 上的可選回撥）或命令 `visualizer-machi-camera-bar` 開啟；`cameraBar.ts` 記著開沒開。只在播放頁、不是預覽、宿主存得下改動時顯示（`VisualizerMachi`），離開播放頁或換了歌詞樣式就收起。畫面上疊取景框四角、三分線和畫面中心的準星；底部一條深色玻璃橫條分三頁：視角（預設 / 自定義，正在畫的場景的五個滑塊，一動就固定成自定義視角，場景由執行時的 `onSceneShown` 報上來）、對焦與光圈、運鏡，右端是這一頁的復位和收起，焦點在橫條裡時 Esc 收起。控制元件用設定視窗的 kit，配色固定成深色玻璃上的淺色字（`settingsTokens` 加改寫的 `--text-primary`）。開著時底部字幕讓開
- `machi/createMachiRuntime.ts`：引擎。WebGLRenderer、自己的 RAF 迴圈（暫停時只在鏡頭動、顏色插值、換牌動畫時出幀）、就地換場景（先淡到黑，在黑場裡拆舊場景、建新場景，重建那一下的卡頓藏在黑裡，再淡入；上下文和後處理留著；預覽與除錯鉤子直接換）、畫質（`engine/quality.ts` 的純函式把設定和自動降級的格數換算成 DPR、MSAA 取樣數、最後一道抗鋸齒、墨線取樣步長、陰影圖、倒影解析度、bloom / 光條、景深離焦層；改設定、自動降級都由 `applyQuality` 就地換，MSAA 變了才換一張場景目標，關陰影會重編一次著色器）、自動降級（只在設定裡開著時：平均幀時連著兩次檢查（各隔 2.5 秒）都超過重新整理間隔的 1.33 倍（按最近幀裡較快那一成推算重新整理間隔，不低於 90fps 的 11.1 毫秒（120Hz 及更高重新整理率的屏都是約 90fps 以下才降），不超過原來的 21 毫秒，`resolveMachiDegradeThreshold`；換屏或改了全域性幀率上限時重新推，剛降一格後平均幀時沒明顯變快、幀間隔又擠在一起就當是螢幕自己降了重新整理率，按這一段重新認並記成下限，`stepMachiDegrade`）就在使用者那套設定之下按 超取樣退成 SMAA → 幾何邊緣的 MSAA → 輝光 → 倒影 → 景深離焦層 → 分辨率 → 後期抗鋸齒 → 陰影 一格格壓，一輪壓完再來一輪，只降不升，改了畫質設定從頭開始；預覽不降。順序按實測開銷：WebGL 里 MSAA 解析單獨整屏讀一遍樣本，視網膜屏 4 倍時每幀 2–3 毫秒）、DEV 除錯鉤子 `window.__machiDebug`（`setView(方位角, 俯角, 縮放)`、`renderAt(歌曲秒, 氛圍秒)`、`nextCar(氛圍秒)`、`setTuning({ scene, timeOfDay, weather })`、`stats()`）
- `machi/engine/`：三個場景共用的部分
  - `palette.ts`：主題 → 調色盤（純函式）。夜的底子固定，主題色進品牌三色條、螢幕字、LED、霓虹、販賣機和商品，天空 / 暖光只偏一點色相；偏灰主題按 seed 選經典配色；背景亮的主題換白底螢幕。場景自己的顏色由場景的 `resolveArt` 給，放進 `art`。`materials.ts` 的 `MachiColorBlend` 換主題時插值過去；`MachiMaterials` 引擎一份、每個場景一份（場景拆掉時一起銷燬），自發光件的規格由場景 `defineGlows` 登記
  - `lyricScreen.ts`：逐字點亮當前行的 LED 屏（字的時間來自 `buildLineGraphemeTimeline`，關鍵詞按字元範圍著色；畫素格與子畫素條（格子太小時淡掉防摩爾紋）、點亮邊界對齊畫素格、慢重新整理帶、面板玻璃反光，換行時訊號切換——橫帶錯位、色散、雪花點；最亮的通道壓到 bloom 門檻附近，字不被暈開）。`ledStrip.ts`：LED 點陣跑馬燈。`signRaster.ts` + `boardLayout.ts`：字型、圖示（經 `../lucidePath2d.ts` 畫成 Path2D，與花火拼貼共用）、縮字折行、字面排版
  - `environment.ts`：時間與天氣（純函式）。設定 → 目標（白天程度：自動按本地時鐘，05:00–06:30 天亮、16:30–18:30 經黃昏入夜；天氣：自動按 seed 加權 雨 35% / 晴 30% / 霧 20% / 雪 15%），執行時按真即時間阻尼追過去（暫停時也走完），路面溼度和積雪比降水慢（雨停約 20 秒才幹，雪約 8 秒積起、12 秒化掉）；再推出日光強度、人造光、路燈、bloom / 光條、雲量、星星、霧氣。天空、天光、月光 / 太陽的顏色在調色盤的夜、黃昏（`*Dusk`）、白天（`*Day`）三套之間插值，陰天往灰里拉，結果經 `MachiColorBlend.setDerived` 蓋在同名鍵上
  - `snow.ts`：積雪注入卡通材質（朝上的面 × 噪聲，光照之前改底色），場景給的屋頂下面不積；地面同一段著色，積雪蓋住水窪
  - `sheen.ts`：高光注入卡通材質（每盞燈的光照裡多算一塊，不多畫東西）：光澤按顏色鍵分車漆 / 玻璃 / 金屬 / 路面 / 其餘，乾溼兩檔，下雨時整個場景變“滑”，屋頂下面不算溼；點光、聚光給硬邊亮斑加柔光，平行光只給柔光（正交鏡頭下平面對平行光處處同角，硬邊會整片一起亮）；必須在 `snow.ts` 之后注入
  - `director.ts`：牌面在行與曲名卡之間切、跑馬燈寫什麼、副歌權重、副歌開頭的閃電（只在雨天）、招牌閃爍日程、音訊包絡（純函式）
  - `clock.ts`：統一可暫停的氛圍時鐘（雨、漣漪、滴水、閃爍、車、旗、白氣）；歌詞、副歌與閃電讀歌曲時間
  - `lens.ts`：把光圈、強度、清晰範圍、移軸和此刻的縮放換成鏡頭 pass 要的對焦帶與離焦圓（`resolveMachiLens`）：光圈每大一檔清晰的那一層薄到 1/√2、離焦圓大到 √2 倍，從清晰到最虛的過渡只按光圈的平方根收窄（大光圈下是一路漸漸虛上去，不是離開一兩米就虛到頭）。
  - `camera.ts`：縮放 1 框住場景給的構圖點，預設構圖拉近到場景給的縮放，目標點上移保住畫面上沿的招牌，裁掉的是下沿離鏡頭最近的底座角；OrbitControls，方位角限預設視角 ±75°、俯角 20°–70°，右鍵 / 雙指沿地面平移（不出 ±5m）；預設視角下鬆手 8 秒緩回預設構圖，自定義視角是鏡頭的靜止位置，拖動停穩後報出新視角（`onCommit`），從預設切到自定義時剛拖過的視角直接固定下來；拖動會叫醒暫停時睡著的渲染迴圈；預覽裡不接拖拽（滑塊照樣生效）；運鏡（`resolveMachiDrift`，幾道週期互不成倍數的慢正弦：轉角 ±20°、俯仰 ±4°、縮放 ±8%、平移半米以內）疊在靜止位置上，按氛圍時間走、隨歌曲暫停，幅度用真即時間緩起緩停，一拖就歸零，回到靜止位置後再走起來，預覽裡也走；快慢按 `motionSpeed` 乘在運鏡自己的時鐘上，改快慢不跳
  - `skyLights.ts`（半球光 + 投影的平行光：夜裡月光、黃昏低低的橙色太陽從左前方照、白天高處的太陽；太陽轉過一點才重畫陰影圖）、`sky.ts`（豎向漸變天空）
  - `fx/`：`weather.ts`（雨絲、水花、滴水、雪花，各一個 draw call，沒有的天氣整組藏起來；屋頂、滴水點、受光點由場景給）、`ground.ts`（溼路面：水窪、漣漪、倒影取樣，乾的時候沒有水窪，也不畫倒影那一遍；溼的時候整片路面都映燈，倒影沿豎向拉成光帶、橫向只糊一點，水窪裡短一點清楚一點；燈底下有雨點閃光）、`reflection.ts`（映象正交鏡頭只畫倒影圖層到半解析度貼圖，帶 mipmap，路面按粗糙度取糊一點的那級）、`lightCones.ts`（場景給的光柱，一個 draw call）、`steam.ts`（白氣）、`post.ts` + `postPasses.ts` + `bloomPass.ts` + `lensPass.ts`（場景畫進單獨的 MSAA + 深度目標 → 氛圍 pass：墨線（深度的二階差分，取樣步長按螢幕畫素，超取樣時線寬不變）、貼地薄霧與霧裡的兩處燈、雲（雲量隨天氣）與閃電、霧天按深度的灰，畫進單獨一張 HDR 圖 → 柔和 bloom（`bloomPass.ts`：UnrealBloomPass 的提亮、五級模糊、合成，整條鏈從四分之一解析度起，模糊核減半，光暈在螢幕上一樣大；同分辨率的模糊成對取樣）→ 橫向鏡頭光條（兩者夜裡明顯、白天幾乎關掉；都只畫自己的低解析度貼圖，不整屏疊回去）→ 鏡頭 pass（`lensPass.ts`，取樣時現加 bloom 與光條，`postPasses.ts` 的 `GLOW_GLSL`）：按深度的散景景深（離焦圓的半徑按深度算，對焦面前為負、後為正，移軸按上下另算；降到一半解析度，離焦大時再一層層降，讓最大的圓在那一層不超過 8 畫素，按黃金角螺旋在圓盤裡取樣，後景只收不比中心清楚的樣、前景記下蓋住的比例，再按每個畫素自己的離焦與前景比例和清楚的原圖混合；在 HDR 上做，燈和霓虹虛成圓形亮斑；景深與移軸都為 0 時不做離焦層）、邊緣色差、暗角、顆粒、晴夜的星星（畫在景深之後），最後色調對映和 sRGB 編碼（原來的輸出 pass）→ FXAA 或 SMAA（在 8 位的 sRGB 上做，SMAA 的邊緣、權重圖也是 8 位；全解析度的讀寫只剩氛圍、鏡頭和抗鋸齒；墨線是後期描的，場景目標的 MSAA 管不到它））
  - `actors/`：`schedules.ts`（純函式：車按氛圍時間窗口出現、同時最多一輛，車速 6.5 m/s，車道由場景給）、`traffic.ts`（輕型車 / 計程車，前燈光斑，車燈進倒影；材質帶底座邊緣的裁切面，從底座邊上“開出來”）、`nobori.ts`（のぼり旗，擺在哪、寫什麼由場景給，頂點著色器裡隨風飄）
  - `beatFx.ts`：智慧動感模式的三個效果（純函式），執行時每幀算出 `MachiBeatFrame` 隨場景幀交給場景（`beat`），常態值（`createMachiBeatFrame` / `resetMachiBeatFrame`）就是關掉時的畫面。「霓虹隨拍」讀整張節拍表 `getBeatFxEvents()`（不讀時鐘的包絡，那一拍只亮 0.16 秒）：招牌霓虹分成三組（`neonGroups`，場景用 `machiNeonGroup` / `machiLightboxGroup` 按招牌取），按拍在表裡的序號輪到第幾組，那組約 0.4 秒慢慢亮起、1.5 秒暗下，別的組同時按與平均的差暗一點，此起彼伏、整條街的亮度不一跳一跳（城寨穩定的招牌佔了大半，按順序輪流分進三組，見 `kowloonSigns.ts` 的 `ATLAS_SLOTS`）；照到四周的霓虹光、霧裡的燈暈跟三組的平均（`neon`）。店裡的燈、亮窗只在小節第一拍慢慢漲落一點（`warm`）；偏中高頻的拍多亮霓虹、偏低頻的小節第一拍多亮暖色的燈；近白的燈箱（店招、價格立柱）只跟一小份，不然衝成白塊。「鼓點漣漪」讀聽到的這首歌的底鼓：最近幾下夠響、相隔夠遠的底鼓（最多四圈，相隔 × 四圈排滿壽命，鼓點再密也沒有哪圈半路被擠掉）交給 `fx/ground.ts`，從歌詞屏腳下（`focusPoint` 的 xz）在溼地面上盪開，彎倒影、亮一道環；地面干時改成光斑跟著跳一下（`thump`）。「大屏閃拍」讀軍鼓：每下夠響的軍鼓在 `lyricScreen.ts` 的一處（`swellAt`，按鼓點序號黃金分割步進，先後幾下左右錯開）約 0.25 秒慢慢亮起、1.15 秒暗下，最多四處，疊起來按 1 − e^−x 收住，軍鼓再密也只是柔和地起伏、不頻閃（亮著時放過一點 bloom 門檻）。哪幾下鼓點算數按規則從頭挑一次、按份快取（`pickedDrumHits`），與畫哪一幀無關，視窗滑動時不會有一下忽然冒出來或消失。拍點、鼓點都按聽到的時間取（分離到一半的歌只用 `until` 之前的），畫面只由時間決定；探針裡沒有分離，除錯鉤子 `setDrumHits` 給一份假的鼓點
  - `geometry/shapes.ts`：圓角盒、管線、命名 Group；`bakeStatic` 建完後按材質合批（保留頂點色），重複物用 InstancedMesh
- `machi/scenes/`：`types.ts` 是場景與引擎的約定（`MachiSceneDefinition` 的 `resolveArt` / `create`，`MachiScene` 每幀 `direct(frame)`，`focusPoint` 是歌詞屏的中心，景深對焦在歌詞上時用），`index.ts` 是場景表
  - `konbini/`：便利店街角。`layout.ts` 尺寸表、`base.ts` 底座與路、`store.ts` 店身與三面廣告屏、`interior.ts` 店內、`props.ts` 街邊道具與按歌變的 `SongProps`、`konbiniSigns.ts` + `konbiniSignPaint.ts` 招牌、`konbiniLights.ts` 店內光 / 路燈 / 地面光斑、`konbiniDoor.ts` 段落開頭開自動門（`../paragraphStructure.ts`）、`konbiniSeed.ts` 按 seed 變腳踏車、傘、風向、水窪、`konbiniScene.ts` 把它們裝起來。場景裡不放人物
  - `station/`：加油站停車場（預設鏡頭從正前偏右 25° 看，高的罩棚和貨車放後排，前排只有車和細高的立牌，擋不到貨車螢幕）。`layout.ts` 尺寸表、`structures.ts` 底座與路、罩棚（朝下的聚光——卡通漸變最暗一階不是 0，點光會從下面把罩棚頂“照亮”）、加油島、價格立柱、汽車旅館高立牌（箭頭一圈走馬燈泡）、場地燈、`vehicles.ts` 停著的車（轎車、計程車頂燈、輕卡）與アドトラック（貨廂側面是 `engine/lyricScreen.ts` 的螢幕，逐字點亮當前行）、`stationSigns.ts` + `stationSignPaint.ts` 招牌（計程車頂燈滾下一句與曲名、罩棚店招寫歌手、價格立柱的七段數碼管是播放進度 / 總時長 / 第幾句、旅館立牌寫曲名，副歌時 NO VACANCY）、`stationLights.ts`、`stationSeed.ts`（車位停什麼、車色、計程車配色、誰打雙閃）；車位按 seed 建，換了 seed 不同的歌整個場景重建（`rebuildsForSeed`）
  - `kowloon/`：城寨酒吧（香港九龍城寨，賽博朋克；預設鏡頭從前右 30° 看，高樓都在左邊與後排，前右只有矮的大排檔與電線杆，擋不到酒吧和大屏）。`layout.ts` 尺寸表（樓是一棟棟窄樓，進深與高低錯開；離鏡頭最遠的後左角投到畫面裡最高，所以那裡不比別處高）、`blocks.ts` 城寨樓（只在露在外面的樓面鋪窗，避開歌詞屏與招牌；鐵窗籠、冷氣機（下雨時滴水、牆上一道水漬）、晾衫竹、加建小間、樓板線上幾段霓虹燈帶；水管走在兩列窗之間，不壓歌詞屏與招牌，樓腳有鋪面、雜物、酒吧門面就只落到一樓樓板；伸出牆外的東西與水管各佔一塊地方，後放的讓開先放的（樓上冷氣機不插進樓下竹竿，樓角兩面的竹竿不交叉），晾的衫一件挨一件不疊（疊著的在同一平面上會閃）；亮窗、暗窗、晾的衫各一個 InstancedMesh；樓頂水箱、魚骨天線、鍋蓋、天台小屋）、`bar.ts` 酒吧（B1 一樓掏空：玻璃門面、吧檯下一道霓虹、高腳凳、背光酒架與瓶子、吊燈、隨音樂明暗的點唱機）、`street.ts` 巷子（溼地面、明渠、各家鋪面、伸出樓面的招牌箱與拉桿、樓頂廣告架、大排檔、電線杆與街燈、電線、販賣機、電單車、全息投影機）、`kowloonSigns.ts` + `kowloonSignPaint.ts` 招牌（樓面上的歌詞大屏是 `engine/lyricScreen.ts`，逐字點亮當前行；螢幕下沿的 `engine/ledStrip.ts` 跑馬燈滾譯文或曲名；門頭霓虹寫曲名、一塊豎燈箱寫歌手，其餘店招按 seed 挑店名與寫法，都畫進一張圖集，按穩定 / 兩組會壞的燈管分三種材質）、`hologram.ts` 巷子裡的全息投影（下一句：加色、掃描線、換字時橫帶錯位；著色器裡的平方都寫成相乘——負數的 `pow` 在 D3D 上是 NaN，會被 bloom 暈滿全屏）、`kowloonLights.ts`（店裡、螢幕前、招牌一角粉青兩盞、全息、檔口、街燈，夜裡一層霓虹色的底光）；換了 seed 不同的歌整個場景重建（`rebuildsForSeed`）
- 歌詞字號由場景裡的螢幕決定，通用字號設定隻影響底部字幕

## Host surfaces

不要只在主播放器裡驗證 visualizer。統一 renderer 當前被這些宿主複用：

- `src/App.tsx`
- `src/components/modal/theme-park/ThemeParkPreview.tsx`（主題樂園 `src/components/modal/ThemePark.tsx` 的預覽）
- `src/components/visualizer/window/VisPlayground.tsx`
- `src/components/obs/ObsBrowserSourceApp.tsx`
- `src/components/obs/ObsWebSourceApp.tsx`

這幾處不經過 `VisualizerRenderer`，直接用 registry 的 `render` 畫樣式本身，要畫背景時由樣式自己的外殼畫：

- 選擇器裡的小預覽圖（`preview/LyricStylePicture.tsx`）：不畫背景和字幕。
- `src/mods/export/modExportPage.tsx`（mod 匯出頁）：自己做 `applyVisualizerTuning`；匯出設定的 `backgroundMode` 是 `theme` 時畫預設背景，是 `none` 時背景透明。
- 開發探針 `dev/probes/*.probe.tsx`。

宿主可以提供不同的 `staticMode`、背景、面板和字幕 props，但模式契約仍來自 `definition.ts`。

換樣式的過渡（`styleTransition/`）只在用的人親手換樣式的宿主裡放：`App.tsx` 和 `VisPlayground.tsx` 給 `VisualizerRenderer` 傳 `animateStyleSwitch`，其餘宿主直接換。過渡動的是背景裡面的樣式那一層，影片層和模組舞臺圖層（都在 `VisualizerBackdrop.tsx`）不動；靜態模式和降低「介面微動效」時也直接換。過渡是柔焦（`styleTransition/softFocus.ts`）：舊樣式放大一點、虛化退下，新樣式從同樣的虛化裡落定。背景換了也放同一個過渡（`styleTransition/VisualizerBackgroundTransition.tsx`）：換背景種類、新樣式畫在另一種背景上（Still 不畫背景）、播放頁設成透明，都算換；同一種背景裡的設定不算，背景原地重畫。換歌也算，只要背景畫的東西跟著歌變（背景 entry 的 `song`，見上面的背景一節）：新歌的那一份馬上掛上但先不露面，退下的那一份照舊畫舊歌的封面和種子。換樣式和換背景在同一次渲染裡開始，一起換時是一個過渡。兩者共用 `styleTransition/layerTransition.ts`：同時最多掛兩個，退下的那個等不到動畫結束也會在稍後卸下。換樣式時新樣式馬上掛上但先不露面，舊樣式原樣留著，等新樣式畫好第一幀（`styleTransition/firstFrame.ts`，見上面的“起步慢的樣式”）再一起放過渡，最多等 `FIRST_FRAME_LIMIT_MS`；跟著這次換樣式一起換的背景也等著；背景自己也等新的那一份準備好（同樣用 `useFirstFrameDrawn`），最多等 `BACKGROUND_READY_LIMIT_MS`。等著和放過渡的時候，選擇器的小圖不開始做圖也不開始動（`preview/pictureTurns.ts` 的 `holdTurns`）。

## Runtime guardrails

- 連續播放時間優先使用 MotionValue、ref、CSS/Motion、canvas 或 Pixi draw loop；不要每幀寫 React state/store。
- React state 只儲存當前行、播放狀態、可見段落等離散變化；高頻 `requestAnimationFrame`、`useMotionValueEvent`、`ResizeObserver` 必須有相等保護和 cleanup。
- 布局 cache key 要包含歌詞內容、主題、最終字重、視窗尺寸和 mode tuning；字型測量和最終渲染必須使用同一 `resolveThemeFontWeight` 結果。
- 新模式應複用 `runtime.ts`、`registry.tsx`、`VisualizerShell.tsx`、共享 subtitle/harmony overlay 和 `entry.tsx` settings contract；接入步驟見上面的“加一個歌詞動畫樣式”。
- 新功能若讓單個模式檔案繼續明顯膨脹，載入 `file-modularization` skill，把 layout、canvas/Pixi、tuning 和純計算拆到同目錄檔案。

## Fast lookup

```powershell
rg -n "VisualizerRenderer|VisualizerSharedProps|VisualizerMode|import.meta.glob|applyVisualizerTuning" src/components/visualizer src/types.ts
rg -n "getLineRenderHints|getLineRenderEndTime|buildPostLyricLayoutUnits|buildLineGraphemeTimeline" src/components/visualizer src/utils/lyrics
rg -n "Pendolo|Sonnet|Tempera|Diorama|Pixi|Canvas|pretext" src/components/visualizer
```

先看命中的入口和相鄰 helper；只有需要修改具體模式時才繼續讀取該模式目錄。
