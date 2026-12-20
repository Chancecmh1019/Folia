# 場景引擎：怎麼加一個場景

場景是播放頁變成的一個地方（影廳、天台……），和今天的「歌詞樣式 + 背景」並列：播放頁要麼放歌詞樣式和背景，要麼放一個場景。場景可以借使用者的歌詞樣式和背景，放到自己的表面上（影廳的熒幕）。畫法隨意：3D、2D、別的引擎都行，宿主只給一個盒子。

設計和決定：`claude-notes/scene-engine-design.md`（底稿）、`claude-notes/scene-engine-decision.md`（兩者不一致時以它為準）。

## 文件

```text
src/components/scenes/
  definition.ts      契約：SceneManifest、SceneDefinition、SceneContext、SceneRuntime、錨點、聲音介面、checkSceneManifest
  registry.ts        名單：import.meta.glob('./*/entry.ts') 發現內建場景；registerScene / unregisterScene 給模組和資料包；useChosenScene
  engine/            宿主
    SceneHost.tsx      App 裡掛播放頁畫面的地方；沒選場景時就是原來的 VisualizerRenderer
    sceneSignals.ts    VisualizerSharedProps → 場景訊號；兩幀之間的變化 → 事件；滑鼠
    lyricPhase.ts      歌詞階段（前奏、唱著、句間、間奏、尾奏、純音樂）
    scenePlacement.ts  借來的歌詞樣式、背景放哪；顯示時場景接不接使用者選的那一個
    surfaceQuad.ts     盒子貼到四個角上的 CSS matrix3d
    queueEnd.ts        「歌單放完」，最後一首放到結尾時由 usePlaybackQueueController 的 stopAtQueueEnd 發出
    sceneEvents.ts     場景的監聽和訂閱：拋錯就退回，停下時一起放掉
    sceneSound.ts      聲音接上來的地方：播放頁上的房間聲（src/services/sceneSound/），其餘是空實現
    sceneTheme.ts      歌曲那對亮/暗主題（App 從 useThemeController 傳進來）配上歌詞字型；借到表面上的歌詞樣式用哪個主題
  kit/               可選工具箱（用 three.js 的場景才用）
    threeStage.ts      透明畫布、尺寸、解析度倍數、project / projectQuad
    camera.ts          viewpointRig、pathRig、phaseDirector、chooseDirectorShot
  settings/
    useSceneSettingsStore.ts  選了哪個場景、每個場景的畫質 / 視點 / 設定值（鍵 scene_id、scene_options）；不進外觀配置碼（OBS 不掛場景）
    useSoundTracingStore.ts   聲線追蹤開關和耳機/音箱，所有場景共用（鍵 scene_room_sound、scene_room_output，沿用舊名）
    SceneRow.tsx              播放面板外觀區的「場景」一行，「場景設定」小浮層是 SceneSettingsPanel.tsx
    SceneWindow.tsx           設定「外觀」頁「場景」一行開啟的視窗，照歌詞樣式工作臺：場景卡、「場景設定」「聲線追蹤」兩個標籤
    SoundTracingGroup.tsx     場景視窗「聲線追蹤」標籤裡的一組
    SeatMap.tsx               座點陣圖
src/types/sceneIds.ts  內建場景 id 清單和 id 規矩
src/services/sceneSound/  房間聲：acousticsTypes.ts（和聲學程序的約定）、acousticMaterials.ts（聲學材質表）、
                          roomIr.ts（響度補償、快取鍵）、roomStage.ts（播放鏈裡的兩路卷積）、sceneSound.ts（ctx.sound）
```

接入點（刪掉 `scenes/` 和這幾處，功能就刪乾淨了）：`src/App.tsx` 挂 `SceneHost`；`src/components/panelTab/controls/AppearanceSection.tsx` 的場景一行和過濾；設定 `AppearancePage.tsx` 的「場景」一行，`SettingsModal.tsx` 裡開啟 `SceneWindow` 的幾行（子檢視 `scene`）；`src/components/command-palette/commands/sceneCommands.ts` 和 `index.ts` 里的一行；`usePlaybackQueueController.ts` 的 `announceQueueEnd()`；`src/services/sceneSound/` 和 `usePlaybackAudioBridge.ts` 里的 `registerRoomSlot` 一行；`src/i18n/locales/` 下每個語言檔案的 `ui.scene*`、`ui.soundTracing*` 和 `commandPalette.commands.scene-*`。

## 約定（定了就不改）

- 清單是純資料，能原樣寫成 JSON；內建場景 `entry.ts` 裡的清單和資料包的 `scene.json` 是同一個形狀，用同一個 `checkSceneManifest` 檢查。
- 座標單位米，Y 朝上，右手座標，和 glTF 一致。
- 聽者和攝像機分開：`ctx.sound` 不讀攝像機，聽者是視點錨點或顯式位置。
- 術語：固定的觀看位置叫**視點**（`viewpoint`），可以自由走動的範圍叫**活動區**（`roamArea`，還沒做）。影廳介面上視點顯示為「座位」；影廳裡真實的椅子模型仍叫 seat。
- id：內建 `cinema`（小寫開頭，字母數字）；模組 `mod:<模組>:<id>`；資料包 `pkg:<id>`。`engine`、`kit`、`packages`、`settings`、`editor` 不能當內建 id（它們是本目錄的子目錄）。
- 錨點命名（資料場景在 Blender 裡給空物體起名）：`surface.*`、`viewpoint.*`、`speaker.L/R/C`、`emitter.*`、`path.*`、`slot.*`，`lyricPlace` 寫在清單或程式碼裡。
- 版本：`format` 是包格式（現在 1），`engine` 是要求的介面範圍（`'^1.0'`），`version` 是場景自己的。1.x 之內介面只增不改。

## 寫程式碼加一個內建場景

下面用 `rooftop` 代表新場景的 id。

1. `rooftop/entry.ts`：預設匯出 `defineScene({ manifest, load })`。`load` 用動態 `import()` 拿執行體，第一次顯示時才載入：

   ```ts
   // src/components/scenes/rooftop/entry.ts
   import { defineScene } from '../definition';

   export default defineScene({
       manifest: {
           format: 1, engine: '^1.0', id: 'rooftop', version: '1.0.0',
           name: { 'zh-TW': '天台', en: 'Rooftop' },
           lyrics: { style: 'overlay' },
           background: { host: 'none' },
           quality: { default: 'medium', presets: { low: { dpr: 1 }, medium: { dpr: 1 }, high: { dpr: 1.5 } } },
       },
       load: () => import('./rooftopRuntime').then(module => module.createRooftopRuntime),
   });
   ```

2. 把 `'rooftop'` 加進 `src/types/sceneIds.ts` 的 `BUILTIN_SCENE_IDS`。漏了或多了，名單初始化時就拋錯。
3. `rooftop/rooftopRuntime.ts`：`(ctx) => ({ frame, resize?, dispose })`。
   - 畫布放進 `ctx.container`，或用 `kit/threeStage.ts` 的 `createThreeStage(ctx)`。畫布要透明，才能在熒幕處露出下面的背景。
   - 釋出錨點：`ctx.anchors.add({ kind: 'viewpoint', ... })` 等。
   - 有表面的場景每幀調 `ctx.surfaces.place('screen', stage.projectQuad(corners))`；看不到時傳 `null`。第三個引數 `{ opacity }` 讓貼上去的東西變暗或消失（影廳：放映機遮光板關上時）。
   - 有視點錨點（清單寫 `viewpoints: 'anchors'`）時，宿主在「場景設定」裡自動給座點陣圖；使用者選的視點從 `ctx.viewpoints.chosen()` 讀，工具箱的 `viewpointRig` 已經在讀。
   - 第一幀畫好調 `ctx.ready()`。宿主在這之前顯示使用者原來的歌詞樣式，最多等 4 秒。
   - 事件用 `ctx.on('songChange' | 'blendStart' | 'lineChange' | 'phaseChange' | 'play' | 'pause' | 'seek' | 'queueEnd', fn)`。事件只報變化，第一幀沒有事件：開始時直接讀 `ctx.song.current()`、`ctx.lyrics.phase()` 這些。
   - 每幀的 `dt` 是秒，暫停時為 0。不要每幀寫 React state。
   - 顏色：`ctx.song.current().theme` 是歌曲的一對主題 `{ light, dark }`，app 切亮暗模式時不變。場景按自己的畫面挑一個（影廳暗，用 `dark`）；app 現在的模式在 `ctx.display.isDaylight()`，場景的燈光不該跟它走。
4. 設定和畫質只寫在清單裡（`settings` 用 Folium 的設定表格式，`quality` 三檔），值從 `ctx.settings.get()`、`ctx.quality.get(key)` 讀；使用者改了就在 `onChange` 裡就地用新值，場景不過載。
5. 文案：`src/i18n/locales/` 下每個語言檔案的 `commandPalette.commands` 加 `scene-rooftop` 的 `title`、`description`（切換命令按名單自動生成，缺了 `commandRegistryContract.test.ts` 會失敗），再更新那個測試的命令順序快照（確認只多了 `scene-rooftop`）。場景的名字寫在清單的 `name` 裡，不進語言檔案。
6. 只有場景裡有使用者看不見的邏輯才寫單元測試，放 `test/unit/scenes/`。

不用改的：發現、選擇器、命令、出錯時的退路、借來的歌詞樣式和背景怎麼貼，都由名單和宿主處理。

## 借使用者的歌詞樣式和背景

清單的 `lyrics.style` / `background.host` 說能不能借、放哪：

| 寫法 | 意思 |
|---|---|
| `'none'` | 不能借；場景裡不顯示，選擇器照常 |
| `'overlay'`（歌詞） | 整窗疊在場景上面，背景透明 |
| `'behind'`（背景） | 整窗放在場景下面，場景天空要透明 |
| `{ surface: 'screen' }` | 貼到這個表面上；表面要寫在 `surfaces` 里 |

- 場景不自己畫歌詞、不帶自己的背景：歌詞樣式和背景各是一套，永遠是使用者選的那個，場景只說放在哪。
  只適合某個場景的樣式或背景，照樣登記在歌詞樣式表、背景表裡。
- `exclude: ['still', ...]`：貼上去不合適的樣式或背景 id。場景、歌詞樣式、背景三個選擇互不影響：選擇器永遠列出全部（含隨機），選了場景也不改不藏；使用者選的（或隨機抽到的）不合適時，宿主在場景裡顯示第一個合適的，存著的值不改。
- 表面的 `tone`（`'dark'` 或 `'light'`）：場景在這個表面上的畫面是暗還是亮。表面只貼歌詞時，借來的歌詞樣式拿歌曲主題裡對應的那一個（和對應的 `isDaylight`），文字配得上場景的畫面，不跟 app 的亮暗模式；貼著使用者的背景時，就是使用者的播放頁原樣。沒寫 `tone` 時和播放頁一樣。影廳的熒幕是 `'dark'`。
- 表面盒子裡是一個沒改過的 `VisualizerRenderer`，盒子寬等於場景盒子寬，高按表面的 `aspect` 算，再用 CSS 3D 變形貼到四個角上。有背景的表面放在場景畫布下面（場景在那裡留透明的洞，前排人頭能擋住它），只有歌詞的放在上面。
- 已知代價：只要背景、不要歌詞的表面也掛一整個歌詞樣式（`showText` 關掉）；借來的內容不受場景燈光影響（影廳在熒幕上另疊一層投影的光：四角暗、閃爍、顆粒、白天被廳燈沖淡）。
- 轉頭：按住拖動（`ctx.input.look()`，宿主統一做），左右不限，上下到正上、正下為止；不拖、只點時點選照常落到歌詞上，拖過之後那一下點選被吞掉。場景自己的畫布不接指標。

## 出錯時

載入拋錯、執行中 `frame` 或事件處理拋錯：宿主記一行 `[SceneHost] scene failed`，回到使用者原來的歌詞樣式。盒子裡任何畫布丟了 WebGL：重新載入一次場景，再丟就回去。

## 開發

- `npm run dev:probe` 開啟 `dev-probe.html?probe=sceneHost`：一個 2D 場景（按住拖動熒幕跟著動，借來的歌詞樣式貼在上面，畫布上寫著歌詞階段和收到的事件）、一個載入就拋錯的場景、「Lose WebGL」按鈕；「Cinema」是影廳，右上是座點陣圖。
- 命令面板的「Reload the scene」（`scene-reload`，只在開發版出現）：改了場景檔案後重新載入，不用重啟 app。

## 還沒做的

- 聲音：房間聲只有音樂（場景清單 `sound.music: 'speakers'`，`speaker.L/R` 錨點，`ctx.sound.setAcoustics` 交房間）；`play()` 小音效、會動的幾何（`moveObject`）、跟著鏡頭走的聽者還沒做；場景聲音開著時「空間」混響還沒由場景接管；`ctx.music.character()` 現在全是 0。
- 模組的 `registries.scenes` 和資料包載入器（第三期）。
- 影廳：「兩臺放映機」現在只是交接開始時換片（只換光的顏色），光束只有一道；照進廳裡的光按封面的顏色估，不是熒幕上真正的畫面。
- 預覽窗、OBS 不掛場景（`ctx.host.kind` 現在總是 `'player'`）。
