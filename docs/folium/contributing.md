# Folium 模組開發與貢獻指南

這份指南面向想為 Folia 寫模組的開發者：從零寫出第一個模組、在本地除錯，到把它釋出到 [模組市場](https://folium-compound.cielaniska.top) 並獲得官方認證。

四份文件分工如下：

| 文件 | 內容 |
| --- | --- |
| [第一個模組：從零到跑起來](quickstart.md) | 第一次寫先看這一頁：一條命令生成起點，一條命令檢查，在應用裡跑起來 |
| 本指南 | 怎麼做：開發環境、示例、編寫要點、釋出流程 |
| [Folium API 參考](api.md) | 查什麼：每個介面、成員和型別（由契約自動生成） |
| [Folium 規範](../../mods/README.md) | 規則是什麼：清單欄位、許可權、登入檔語義、事件、安全模型、版本策略 |

## 1. 開始之前

- **先確認介面邊界。** 穩定擴充套件介面目前只有 UI 相關部分、歌詞原文解析（`folium.lyrics.parse` 與 `getLyrics` 的返回形狀），以及播放控制補全（音量、靜音、迴圈模式、播放佇列）、首頁頁面（`homeTabs`）、播放失敗通知（`playback.failed`）與 main 入口的檔案目錄（`api.storage.paths`）；1.7 加了 main 入口向 client 推送消息（`api.rpc.send` / `folium.rpc.on`）、金鑰類設定欄位（`secret`）、登入狀態（`folium.account`）、可以放進系統級全域性快捷鍵的命令（`globalShortcut`）、整表替換播放佇列（`folium.playback.replaceQueue`，許可權 `playback.queue`），經 Omni 只讀線上音源的 `folium.omni`（搜索、按 id 解析、歌詞、專輯與歌手），以及音效（`folium.equalizer`：讀宿主的均衡器、切換使用者的音效、施加模組自己的曲線）；1.8 加了歌詞畫布渲染質量（`folium.visualizer`：讀寫「動畫與效能」裡 canvas / WebGL 歌詞樣式預設跟隨的全域性解析度與抗鋸齒）。其餘部分，尤其是 `omni.providers` 等 Omni provider 接口和平台后端直通 `platform.raw`，仍屬實驗介面，能力尚不能與應用內建 Omni provider 對等。完整的音源模組改用 Folium 2 的音源介面，見[寫一個音源模組](sources.md)；這套介面和其它穩定介面一樣只加不改。
- **原始音訊匯出模組不得上架。** 任何嘗試匯出 provider 的原始音訊流或解密之後的原始音訊檔案的模組，都有極高的平臺法律風險。無論採用何種實現方式，此類模組都不會上架官方模組市場。
- **模組是可信程式碼，不是沙箱。** `client` 入口執行在主介面的渲染程序裡，`main` 入口執行在主程序裡、擁有完整的 Node.js 許可權。`mod.json` 裡的許可權是功能開關，不是安全邊界。
- **只在桌面版可用。** 網頁版和 PWA 沒有模組系統。
- **社群模組受一個開關管。** 官方簽名的音源模組（內建音源和它們的官方覆蓋包）以外的模組——包括本頁教您寫的——都是社群模組，只在「設定 → 模組」裡的「社群模組」開著時能裝、能跑；關著時「從 zip 安裝」會拒絕它們，模組目錄裡已經有的也不載入，列表裡標「需要開啟社群模組」，手動開啟時會確認一次。全新安裝預設開著；升級上來的保持原來的狀態（升級前已經開啟模組系統的視為開，其餘是關）。開發版從儲存庫 `mods/` 載入的模組不受這個開關限制。
- **每個模組仍要單獨確認。** 社群模組預設停用，啟用時會彈出主程式的原生確認視窗。
- **確認繫結到檔案內容。** 模組目錄裡任何檔案變化都會讓確認失效，模組被自動停用，需要重新確認。唯一的例外是開發版裡儲存庫 `mods/` 目錄中的模組，見[除錯迴圈](#除錯迴圈)。
- **簽名只是標識。** 釋出到模組市場的模組帶有 Folium 簽名，安裝後顯示「官方認證」（先行測試渠道顯示「先行測試」），但啟用時同樣要確認，許可權也不會因此變少。

當前契約版本是 Folium 1.10（見[相容與版本](#相容與版本)）。

## 2. 準備開發環境

**用原始碼執行桌面版（推薦）**

```bash
npm install
npm run dev:electron
```

開發版會先掃描儲存庫根目錄的 `mods/`，再掃描使用者目錄下的 `mods/`，所以把模組放進儲存庫的 `mods/<您的模組>/` 就能直接載入。儲存庫裡的示範模組也在這裡，可以對照著看。

**用已安裝的桌面版**

確認「設定 → 模組」裡的「社群模組」開著，再把模組放進使用者模組目錄：開啟模組面板，點右上角的「開啟模組目錄」（Windows 上是 `%APPDATA%\Folia\mods`）。也可以把模組的 zip 包拖到模組面板上安裝。手動解壓 zip 時多出來的一層資料夾不影響載入，直接把解壓結果放進模組目錄即可。

**開啟模組面板**

開啟「設定 → 模組」後，在命令面板裡執行「模組」命令。面板列出所有發現的模組、它們的狀態、簽名標識、許可權、設定分割槽和命令，出錯時也會在這裡顯示。

### 除錯迴圈

**在開發版裡（`npm run dev:electron`），模組放在儲存庫的 `mods/` 目錄中：**

1. 第一次啟用時照常確認（確認視窗會註明「開發模式」）。
2. 修改模組檔案後，在模組面板裡點「過載」即可，不需要重新確認。

這是只給開發者原始碼目錄的豁免：載入器發現檔案變了，會把確認直接更新到新內容。面板裡這類模組會標註「開發目錄中的模組」。

**在安裝版裡，或模組放在使用者模組目錄時：**

1. 修改模組檔案。
2. 在模組面板裡點「過載」。內容指紋變了，載入器會撤銷之前的確認並把模組停用（面板提示「檔案在您上次確認之後發生了變化」）。
3. 點模組行上的電源按鈕重新啟用，並確認。

`client` 入口按內容指紋帶版本號匯入，所以過載後載入的一定是最新程式碼。修改已簽名的模組（比如儲存庫裡的示範模組）後，它會顯示「簽名不匹配」，這是預期的。除錯渲染端程式碼時可以直接開啟開發者工具；模組呼叫 `folium.log.error()` 或丟擲的錯誤會顯示在模組面板裡該模組的「介面程式碼出錯」下。

## 3. 第一個模組：一個歌詞動畫

想直接要一個能跑的起點，用 `npm run folium:new <資料夾名>` 生成，再用 `npm run folium:check <資料夾名>` 檢查（見[第一個模組：從零到跑起來](quickstart.md)）。下面是手寫的做法，看得到每一行是幹什麼的。

新建目錄 `mods/hello-lyrics/`，放三個檔案。

`mod.json`：

```json
{
  "folium": 1,
  "id": "hello-lyrics",
  "name": "您好歌詞",
  "version": "1.0.0",
  "author": "您的名字",
  "description": "居中顯示當前歌詞，跟隨主題與歌詞字號。",
  "client": "client.mjs",
  "preview": "preview.png"
}
```

`client.mjs`：

```js
// mods/hello-lyrics/client.mjs
// 一個最小的歌詞動畫：居中顯示當前行，跟隨主題、字型與使用者的歌詞字號。

export default function activate(folium) {
  folium.registries.visualizers.register({
    id: 'hello',
    label: { 'zh-TW': '您好歌詞', en: 'Hello lyrics' },
    mount: (container, ctx) => mountHello(folium, container, ctx),
  });
}

// 掛載一次；換行、暫停、換主題、改顯示設定都通過 ctx.onChange 得知，不需要重新掛載。
function mountHello(folium, container, ctx) {
  const box = document.createElement('div');
  box.style.cssText = 'position:absolute;inset:0;display:grid;place-items:center;padding:0 8%;text-align:center;line-height:1.3;';
  container.appendChild(box);

  const render = () => {
    const theme = ctx.getTheme();
    const index = ctx.staticMode ? ctx.staticLineIndex : ctx.getLineIndex();
    const line = index !== null && index >= 0 ? ctx.lines[index] : null;
    box.textContent = line ? line.fullText : '';
    box.style.color = theme.primaryColor;
    box.style.fontFamily = folium.theme.resolveFontStack(theme);
    box.style.fontWeight = String(folium.theme.resolveFontWeight(theme, 600));
    box.style.fontSize = `${48 * ctx.getDisplay().lyricsFontScale}px`;
  };

  render();
  ctx.onChange(render); // 掛載結束時宿主替您停掉
  return () => box.remove();
}
```

`preview.png`：一張 1280×720 的截圖，釋出到模組市場時必需，本地開發可以先隨便放一張。

然後：在模組面板點「過載」，啟用「您好歌詞」並確認，再到歌詞樣式設定的「歌詞動畫」裡選擇「您好歌詞」。

這個例子用到的介面：[FoliumVisualizerDef](api.md#foliumvisualizerdef)、[FoliumStageContext](api.md#foliumstagecontext)、[FoliumThemeHelpers](api.md#foliumthemehelpers)、[FoliumDisplay](api.md#foliumdisplay)。完整的示範見儲存庫裡的 `mods/sample-aurora-visualizer`（逐字掃光）和 `mods/visualizer52hz`（PixiJS、音訊分析、設定、思索教程）。

## 4. 能做什麼：速查

| 想做的事 | 用什麼 | 需要的許可權 | 參考 |
| --- | --- | --- | --- |
| 新的歌词动画模式 | `registries.visualizers` | — | [FoliumVisualizerDef](api.md#foliumvisualizerdef)，`sample-aurora-visualizer`、`visualizer52hz` |
| 新的背景类型 | `registries.backgrounds` | — | [FoliumBackgroundDef](api.md#foliumbackgrounddef) |
| 在播放页上叠加内容 | `registries.stageLayers` | `stageLayers` | [FoliumStageLayerDef](api.md#foliumstagelayerdef)，`sample-rickroll` |
| 给内置模式加调参项 | `registries.tunings` | — | [FoliumTuningDef](api.md#foliumtuningdef)，`k3panel` |
| 模组自己的设置 | `registries.settingsSections` | — | [FoliumSettingsSectionDef](api.md#foliumsettingssectiondef) |
| 命令（模组面板与命令面板） | `registries.commands` | — | [FoliumCommandDef](api.md#foliumcommanddef) |
| 系统级热键（Folia 在后台也能按，1.7） | 无参数的命令标 `globalShortcut: true`，用户在「设置 → 全局快捷键」里按下组合键（一般两个以上修饰键，规则由宿主管）；不要在 main 入口用 Electron 的 `globalShortcut`。原生 Wayland 下暂不提供 | — | [FoliumCommandDef](api.md#foliumcommanddef)，规范里的「系统级全局快捷键」，`dev/folium/sample-account-console` |
| 播放器面板里的标签页 | `registries.playerPanelTabs` | — | [FoliumPlayerPanelTabDef](api.md#foliumplayerpaneltabdef) |
| 首页导航里的完整页面 | `registries.homeTabs`，用 `folium.ui.openHomeTab` 打开 | — | [FoliumHomeTabDef](api.md#foliumhometabdef)，[首页页面](home-tabs.md)，`dev/folium/sample-home-tab` |
| 进度条旁的按钮、轨道上的标记 | `registries.progressButtons` / `progressLayers` | — | [FoliumProgressContext](api.md#foliumprogresscontext)，`sample-progress-bar` |
| 改宿主外观 | `registries.styles`（只针对公开 part） | — | [FoliumStyleDef](api.md#foliumstyledef)，规范里的「styles 与公开 part」 |
| 改写歌词、拦截播放 | `events.on('lyrics.transform' / 'playback.beforePlay')` | — | [FoliumHookEvents](api.md#foliumhookevents) |
| 读取或控制播放、点击歌词跳转 | `folium.playback` | 控制需 `playback.control` | [FoliumPlaybackService](api.md#foliumplaybackservice) |
| 音量、静音、循环模式，浏览并点播播放队列，整表替换播放队列（1.7） | `folium.playback.getVolume` / `setVolume` / `setMuted` / `getLoopMode` / `setLoopMode` / `getQueue` / `playQueueItem` / `replaceQueue`，变化看 `playback.volumeChanged` / `loopModeChanged` / `queueChanged` | 读取不需要；设置与点播需 `playback.control`；整表替换需 `playback.queue` | [FoliumPlaybackService](api.md#foliumplaybackservice)，[FoliumQueueSnapshot](api.md#foliumqueuesnapshot)，[FoliumQueueReplaceResult](api.md#foliumqueuereplaceresult)，`dev/folium/sample-playback-console` |
| 得知一首歌放不了 | `events.on('playback.failed')` | — | [FoliumNotificationEvents](api.md#foliumnotificationevents)，规范里的「事件」 |
| 访问网络（不受 CORS 限制） | `folium.net.fetch` | `net.fetch` | [FoliumNetService](api.md#foliumnetservice) |
| 嵌入外部网页 | `folium.ui.embed` | `net.embed` + `embedOrigins` | [FoliumUiService](api.md#foliumuiservice) |
| 保存数据 | 设置大小的数据（上限 1 MB）：`folium.storage`，与 main 入口的 `api.storage` 共用；文件：main 入口写进 `api.storage.paths.data`，可重建的放 `api.storage.paths.cache`。密钥不放这里，见下一行 | `filesystem.data` | [FoliumStorage](api.md#foliumstorage)，[FoliumModPaths](api.md#foliummodpaths)，`dev/folium/sample-playback-console` |
| 让用户填 API 密钥、令牌（1.7） | 设置分区里 `type: 'secret'` 的字段，值用 `folium.secrets` / `api.secrets` 读 | — | [FoliumSettingType](api.md#foliumsettingtype)，[FoliumSecretAccess](api.md#foliumsecretaccess)，`dev/folium/sample-account-console` |
| 让用户选择本地文件 | `folium.ui.pickFile` / `restoreFile` | — | [FoliumFileHandle](api.md#foliumfilehandle) |
| 使用宿主图标 | `folium.ui.icon` | — | [FoliumIconOptions](api.md#foliumiconoptions) |
| 需要 Node 的工作（文件、进程、ffmpeg） | `main` 入口 + `folium.rpc` | 视用到的 api 而定 | [main 入口](api.md#main-入口node)，`sample-transparent-mov-export` |
| main 入口主动通知 client（1.7） | main 入口 `api.rpc.send`，client `folium.rpc.on` | — | [FoliumMainRpc](api.md#foliummainrpc)，[FoliumRpc](api.md#foliumrpc)，`dev/folium/sample-account-console` |
| 知道谁登录了在线音源、换号时丢掉旧数据（1.7） | `folium.account.getState`，变化看 `account.changed` | — | [FoliumAccountService](api.md#foliumaccountservice)，[FoliumAccountState](api.md#foliumaccountstate)，`dev/folium/sample-account-console` |
| 读在线音源：搜歌、按存下的 `{ source, id }` 找回歌、歌词、专辑与歌手（1.7） | `folium.omni`；放和入队把拿到的歌交给 `folium.playback.playSong` / `enqueue` | 不需要（以用户在 Folia 登录的平台账号发请求，按模组限额）；放和入队需 `playback.control` | [FoliumOmniService](api.md#foliumomniservice)，[FoliumSongResolution](api.md#foliumsongresolution)，规范里的「folium.omni」，`dev/folium/sample-omni-console` |
| 读当前均衡器、切换用户的音效、施加自己的曲线（1.7） | `folium.equalizer`，变化看 `equalizer.changed` | 读不需要；写需 `equalizer.control` | [FoliumEqualizerService](api.md#foliumequalizerservice)，规范里的「folium.equalizer」，`dev/folium/sample-equalizer-console` |
| 读或改歌词画布的全局分辨率与抗锯齿（1.8） | `folium.visualizer.getRenderQuality` / `setRenderQuality`，变化看 `visualizer.renderQualityChanged` | 读不需要；写需 `visualizer.renderQuality` | [FoliumVisualizerService](api.md#foliumvisualizerservice)，规范里的「folium.visualizer」 |
| 替用户切换歌词动画模式、改内置模式的样式参数、开关智能动感效果（1.8） | `folium.visualizer.listModes` / `setMode` / `setTuning` / `setBeatEffects`，变化看 `visualizer.modeChanged`、`visualizer.tuningChanged`、`visualizer.beatEffectsChanged` 的 `origin` | 读不需要；写分别需 `visualizer.mode`、`visualizer.tuning`、`visualizer.beatEffects` | [FoliumVisualizerService](api.md#foliumvisualizerservice)，[FoliumVisualizerModeInfo](api.md#foliumvisualizermodeinfo)，规范里的「folium.visualizer」 |
| 替用户切换背景类型、改动画强度（1.9） | `folium.visualizer.listBackgrounds` / `setBackground` / `setAnimationIntensity`，变化看 `visualizer.backgroundChanged`、`visualizer.animationIntensityChanged` 的 `origin` | 读不需要；写分别需 `visualizer.background`、`visualizer.animationIntensity` | [FoliumVisualizerService](api.md#foliumvisualizerservice)，规范里的「背景类型与动画强度」 |
| 把鼠标按键或手势绑成「返回一层」（1.9） | `folium.ui.back()`，返回宿主有没有接 | — | [FoliumUiService](api.md#foliumuiservice)，规范里的「folium.ui.back」 |
| 读屏幕上的主题、按颜色做主题、把自己的主题盖在歌曲主题上（1.10） | `folium.theme.getCurrent` / `fromColors` / `apply` / `release`，变化看 `theme.overrideChanged` 的 `origin` | 读和 `fromColors` 不需要；`apply`、`release` 需 `theme.write` | [FoliumThemeHelpers](api.md#foliumthemehelpers)，规范里的「folium.theme」 |
| 替用户切换播放页场景（2.5） | `folium.visualizer.listScenes` / `getScene` / `setScene`，变化看 `visualizer.sceneChanged` 的 `origin` | 读不需要；写需 `visualizer.scene` | [FoliumVisualizerService](api.md#foliumvisualizerservice)，规范里的「场景（2.5）」 |
| 读已存下的拍点、鼓点、人声包络，以及实时频段与频谱（2.5） | `folium.analysis.getBeats` / `getDrums` / `getVocalEnvelope`、`folium.audio` | — | [FoliumAnalysisService](api.md#foliumanalysisservice)，规范里的「只读分析与实时音频（2.5）」 |
| 调用 Omni 还没有的平台专有接口（后备，1.7） | `experimental['platform.raw']`，清单选用 `platform.raw`；`folium.omni` 有的不要用它读 | `platform.<平台>.read`，改动账号的接口另要 `.write` | [FoliumPlatformService](api.md#foliumplatformservice)，规范里的「platform.raw」，`dev/folium/sample-account-console` |

## 5. 寫好一個模組

### 生命周期

- 所有介面類條目都是 `mount(container, ctx) => dispose`。只在宿主給的容器裡操作，不要查詢或修改容器以外的宿主 DOM。
- `dispose` 裡釋放您建立的一切：動畫幀、定時器、事件訂閱、WebGL 上下文。`activate` 也可以返回一個清理函式。用[現成的函式](#現成的函式)開的監聽和定時器不用自己釋放。
- 模組被停用、過載或解除安裝時，宿主會先呼叫您的清理函式，再撤下您註冊的所有條目和事件處理器。
- 啟動有時限：從宿主開始匯入您的 `client` 到 `activate` 返回（返回 promise 的話，到它給出結果），一共 5 秒。超過了不算出錯，算慢：宿主提示使用者一次「過了 5 秒還沒有啟動完」，然後去啟動下一個模組；您的啟動不會被取消，之後完成了，登記的條目照樣生效，您那一行寫著啟動用了多少秒並標「慢」。啟動時拋錯才算出錯，按時拋的和超時之後拋的都算；您的模組已經被停用或被新程式碼換掉之後，舊的那次啟動才拋的錯不記在您頭上。
- 應用開啟時，第一屏最多等所有模組 1.5 秒。到時間還沒啟動完的模組在第一屏出來之後繼續啟動；使用者存著的歌詞樣式或背景是您的，等您啟動完會自動換回來。**晚啟動的模組收不到第一首歌的 `lyrics.transform` 和 `playback.beforePlay`**（那首歌開始時您還沒在聽）。要趕上第一屏，就別在 `activate` 裡等網路或大檔案：先登記條目，資料到了再用。
- 匯出視窗不設 1.5 秒這一條，它等每個模組啟動完（各自最多 5 秒）；要匯出的歌詞樣式所屬的模組那時還在啟動，匯出就一直等到它啟動完（使用者可以取消匯出）；它啟動時出了錯、沒有這個模組、或者它啟動完了卻沒登記這個樣式，這次匯出會報錯停下，不會換成內建樣式去導。
- 您的程式碼拋錯時，宿主接住它、照常執行，並提示使用者一次是哪個模組的哪一種條目出了錯；每個出錯的地方在「設定 → 模組」裡這個模組那一行各記一行（次數、最近一次的時間和原因）。宿主不會因此停掉您的條目，所以 `mount` 拋錯之後容器是空的，每幀都拋錯的繪製會一直拋下去：自己接住能恢復的錯，接不住的讓它丟擲來。

### 現成的函式

`ctx` 上有幾個函式，它們替您反覆呼叫您給的函式，直到這次掛載結束；掛載結束時宿主替您停掉，不用自己寫取消的程式碼。除了 `onDispose`（它什麼都不返回），每個都返回一個「停止」函式，想提前停就呼叫它，呼叫兩次也沒關係。`mount` 拋錯（或它返回的 promise 失敗）的話，這次掛載當場結束：它在拋錯之前用這些函式開的監聽和定時器，宿主當場停掉，登記給 `onDispose` 的函式當場呼叫。

監聽屬於訂閱它的那一次掛載：同一個函式在兩處掛載裡各訂一次，每次變化就各呼叫一次。

**`ctx.onLyricTime(listener)`**：歌詞時鐘每次變化時呼叫，引數是秒（`ctx.lyricTime.get()` 讀到的那個數）。歌詞動畫和播放頁圖層的 `ctx` 有它。進度條的按鈕和圖層用 `ctx.onPlaybackTime(listener)`，引數是播放位置（`ctx.playbackTime`，`seek` 收的就是這個時間）。兩個鍾可以不同：使用者調了歌詞偏移時，歌詞時鐘和播放位置差這麼多。

```js
const mount = (container, ctx) => {
  ctx.onLyricTime((seconds) => { container.textContent = seconds.toFixed(1); });
};
```

**`ctx.onChange(listener)`**：`ctx` 的某個 getter 讀到的值變了就呼叫；每種 `ctx` 在 API 參考裡寫著哪些值會通知。

```js
const mount = (container, ctx) => {
  ctx.onChange(() => { container.style.color = ctx.getTheme().primaryColor; });
};
```

**`ctx.onFrame(listener)`**：應用每畫一幀呼叫一次，引數是應用的幀迴圈開始這一幀的時刻（毫秒，和 `performance.now()` 是同一個鍾；它比瀏覽器傳給 `requestAnimationFrame` 回撥的那個數晚一點，兩個數不要混著比）。所有模組共用應用自己的那一個幀迴圈。一幀裡每個監聽最多呼叫一次：在監聽裡停掉自己再訂一次，新訂的從下一幀開始。它跟著螢幕走，不跟著歌走；跟著歌走的內容用 `onLyricTime`。

```js
const mount = (container, ctx) => {
  ctx.onFrame((timestamp) => { draw(timestamp, ctx.lyricTime.get()); });
};
```

**`ctx.onResize(listener)`**：容器排好版時呼叫一次，之後大小每變一次呼叫一次，引數是 `{ width, height }`（CSS 像素）。

```js
const mount = (container, ctx) => {
  ctx.onResize(({ width, height }) => { resizeCanvas(width, height); });
};
```

**`ctx.every(ms, listener)`**：每隔 `ms` 毫秒呼叫一次。`ms` 最小是 16，最大是 2147483647（瀏覽器的定時器最長只能等這麼久），超出的按這兩個數算；每幀都要做的事用 `onFrame`。`folium.every(ms, listener)` 是模組級的同一個函式，到模組停掉為止。

```js
const mount = (container, ctx) => {
  ctx.every(5000, () => { refresh(container); });
};
```

**`ctx.onDispose(fn)`**：掛載結束時呼叫 `fn`，排在 `mount` 返回的清理函式之後，後登記的先呼叫。掛載已經結束才登記，就立刻呼叫。`folium.onDispose(fn)` 是模組級的，在模組停掉時呼叫。

```js
const mount = (container, ctx) => {
  const app = createApp(container);
  ctx.onDispose(() => app.destroy());
};
```

`mount` 也可以是非同步的：返回一個 promise，它最後給出清理函式。清理函式到的時候掛載已經結束，宿主立刻呼叫它。

```js
const mount = async (container, ctx) => {
  const app = await createApp(container);
  return () => app.destroy();
};
```

模組停掉之後（被停用、過載或解除安裝），它手裡那個 `folium` 物件的 `registries.*.register` 和 `events.on` 不再生效，開發者日誌裡會有一行帶模組名的警告。掛載結束之後再呼叫上面這些函式也一樣。

### 時間與效能

- 歌詞動畫只在歌詞、歌曲、`staticMode` 或靜態預覽行變化時重新掛載；換行不會。當前行從 `ctx.getLineIndex()` 讀，連續時間用 `ctx.onLyricTime` 或在自己的幀迴圈裡 `ctx.lyricTime.get()`。
- 暫停時時鐘不走，行號、主題、設定、顯示設定的變化靠 `ctx.onChange` 得知。
- `ctx.audio.getBands()` 每次返回同一個物件、原地重新整理，要保留讀數就複製一份。
- 各個 getter 在幀迴圈裡呼叫沒有問題；不要為了讀取它們觸發 React 或 DOM 布局。
- 使用者看得到您的開銷。「設定 → 模組」裡您那一行展開後寫著：啟動用了多少秒（啟動時出了錯就寫「啟動時出錯了」，不寫秒數）；執行時每秒約用多少毫秒（宿主反覆呼叫的那些函式，也就是經 `ctx`、`folium` 訂的監聽和[現成的函式](#現成的函式)的回撥，在它們執行的那些秒裡用掉的時間，除以這些秒的個數；宿主不知道一幀在哪裡結束，所以這個數不按幀算）；出錯幾次、在幾個地方；有 Node 入口的話，它在主程序裡一共用了多少毫秒、最長的一次多少毫秒。啟動滿 1.5 秒（或者過了 5 秒還沒啟動完）、執行時每秒滿 240 毫秒、主程序裡一次呼叫滿 100 毫秒，這一行會標「慢」。宿主不會因為慢關掉任何東西。您自己開的 `requestAnimationFrame` 和定時器不經過宿主，不在這些數里。

### 預覽、靜態與匯出

- `ctx.staticMode` 為真時只畫 `ctx.staticLineIndex` 這一幀，不要啟動動畫。`ctx.isPreview` 表示在設定裡的預覽中。
- `folium.env.context === 'export'` 時執行在透明影片匯出視窗：只屬於介面的登入檔照常可以呼叫但不生效，服務呼叫會拋 `*-unavailable-in-export-context`（`ui.icon` 除外）。同一份程式碼兩邊都能跑，只要不在匯出窗口裡呼叫服務。
- `ctx.getSurface().transparent` 為真時（OBS、透明匯出）不要畫不透明的底；`hostBackground` 為真時宿主在您下面畫背景，畫滿整屏的模組應該讓位。

### 歌詞與主題

歌詞行和主題與內建歌詞動畫收到的結構同名同義，內建模式的寫法可以直接照搬：

- `line.endTime` 是歌詞原始結束時間；這一行何時離開螢幕看 `line.renderHints.renderEndTime`，或用 `folium.lyrics.getLineRenderEndTime(line)`。
- 分詞用 `folium.lyrics.segmentWords(line)`，它會優先使用使用者儲存的分詞（`line.wordSegments`）。
- 關鍵詞配色用 `folium.lyrics.buildWordColorRanges(line.fullText, theme.wordColors)`。
- 字型用 `folium.theme.resolveFontStack(theme)`，字號乘上 `ctx.getDisplay().lyricsFontScale`。
- 和聲在 `line.backgroundVocals`，翻譯與羅馬音在 `translation` / `romanization` / `alternateTexts`。

### 設定

- 用 [FoliumSetting](api.md#foliumsetting) 宣告 `settings`，宿主負責渲染表單、校驗、持久化，並把值帶進視覺配置的匯入匯出和匯出視窗。
- 想要自己的面板外觀時用 `settingsPanel(container, panelCtx)`，但仍然必須宣告 `settings`：鍵、預設值和校驗由 schema 決定，面板通過 `panelCtx.settings`（`get`、`set`、`reset`、`onChange`）讀寫。
- 使用者要填的 API 金鑰、令牌用 `type: 'secret'` 的字段（Folium 1.7，只能放在設定分割槽裡），不要用 `text`，也不要用 `settingsPanel` 自繪再存進 `folium.storage`：`text` 的值隨視覺配置匯出、交給匯出視窗，設定頁也是明文；`folium.storage` 是明文文件。`secret` 的值由主程序加密保管，不在 `settings.get()` 里，client 用 `folium.secrets`、main 入口用 `api.secrets` 讀，宿主不記進日誌，您的程式碼也別記。每次啟動 Folia，main 入口都比 client 先啟動：client 登記分割槽之前，沒有值的 key 讀出來是 `null`，寫它會被拒絕為 `secret-undeclared:<key>`。規則見規範裡的「金鑰欄位」。

### 讀線上音源

- 用 `folium.omni`（Folium 1.7）：搜歌、按 id 找回歌、歌詞、專輯與歌手，拿到的歌直接交給 `folium.playback.playSong` / `enqueue`。它不需要許可權，但以使用者在 Folia 登入的平臺賬號發請求，啟用確認窗口裡不會提這一句：模組這樣訪問平臺時，在 `description` 裡寫清楚。
- 存歌存 `{ source, id }`，存專輯、歌手存 `{ source, kind, id }`，不存 `ref`：`ref` 只在這次執行裡有效，同一首歌兩次讀到的 `ref` 也可能不同，判斷是不是同一首歌比 `source` 和 `id`。下次啟動用 `resolveSongs` / `resolveCollection` 找回來；回 `unsupported` 的鍵留著，音源回來就又能查。
- 只讀要顯示的：宿主每替您問一次平臺，就算進這個模組每分鐘的額度（和 `platform.raw` 共用），超了直接拒絕。翻頁用 `nextCursor`，解析只解析馬上要顯示的那一段。
- 給每次呼叫傳 `signal`，換了搜尋詞、不再要那份回答時中止舊的（模組停掉時宿主替您中止）；`aborted` 只是丟掉回答，平臺那邊的請求可能還在跑。
- 失敗看 `code`，不認識的按 `network` 處理。規則見規範裡的「folium.omni」，完整的例子見 `dev/folium/sample-omni-console`。

### 系統級熱鍵

- 想讓使用者在 Folia 不在前臺時也能按鍵觸發模組的動作，就給一條沒有引數的命令標上 `globalShortcut: true`（Folium 1.7）。它會出現在桌面版「設定 → 快捷操作 → 全域性快捷鍵」的命令下拉框裡，鍵由使用者按下組合鍵選定（一般兩個以上修飾鍵），保留組合、重複組合和被別的程式佔用的提示都由宿主管。按下時 `run` 拿到空的 `values`，結果不顯示，需要意見回饋就用 `folium.ui.toast`。
- 不要在 main 入口 `require('electron')` 拿 `globalShortcut` 自己註冊，再用 `executeJavaScript` 把動作塞進視窗：那樣會繞開宿主的規則，在 Windows 上獨佔別的程式的組合鍵，也可能先佔走宿主自己的鍵，讓宿主註冊失敗。`globalShortcut.unregisterAll()` 會把宿主的鍵一起清掉。
- 媒體鍵（播放/暫停、上一首、下一首）由宿主經 Media Session 處理，不要搶。
- 原生 Wayland 下暫不提供：那裡的全域性快捷鍵由桌面環境的快捷鍵門戶接管，宿主交出去的是固定的播放命令整表。

### 第三方庫

`client` 只能用相對路徑 import 模組目錄裡的 `.mjs` / `.js` 文件，不能 import 裸模組名，也拿不到宿主打包的庫。要用第三方庫，把它的 ESM 建置放進模組目錄（例如 `vendor/pixi.min.mjs`）並附上許可證，見 `visualizer52hz`。

### 相容與版本

- 清单里写 `"folium": 1`。Folium 1.10 的宿主上，[API 参考](api.md)里的每个成员都在；`folium.host` 给显示和日志用。用到 1.7 新加的成员（`rpc.send` / `rpc.on`、`secret` 字段与 `secrets`、`account`、`omni`、`equalizer`、`playback.replaceQueue`）时先检查 `folium.host.folium.minor >= 7`（main 入口是 `api.host.folium.minor`；`replaceQueue` 再加上 `typeof folium.playback.replaceQueue === 'function'`）：旧宿主上没有它们（`folium.omni`、`folium.equalizer` 读出来是 `undefined`），`secret` 字段会被丢掉，分区丢完字段一个不剩时注册会抛错。`minor` 检查救不了新权限：声明了 `playback.queue` 或 `equalizer.control` 的清单在 Folium 1.6 的宿主上整份被拒（未知权限一律拒绝），模组根本装不上。要兼容 1.6，均衡器只能只读、不声明 `equalizer.control`（见规范里的「folium.equalizer」）；`replaceQueue` 离不开 `playback.queue`，用它的模组装不上 1.6（见规范里的 replaceQueue）。命令的 `globalShortcut` 不用检查：旧宿主只是不认它，命令照常出现在命令面板和模组面板里。用到 1.8 的 `folium.visualizer` 时先检查 `folium.host.folium.minor >= 8`（1.7 的宿主上它读出来是 `undefined`）；声明了 `visualizer.renderQuality`、`visualizer.mode`、`visualizer.tuning` 或 `visualizer.beatEffects` 的清单在 1.7 及更早的宿主上同样整份被拒，要兼容它们就只读、不声明这些权限。用到 1.9 新加的成员（`folium.ui.back`、`folium.visualizer` 的背景类型与动画强度）时先检查 `folium.host.folium.minor >= 9`；声明了 `visualizer.background` 或 `visualizer.animationIntensity` 的清单在 1.8 及更早的宿主上整份被拒，要兼容它们就只读。用到 1.10 新加的成员（`folium.theme` 的 `getCurrent`、`getOverride`、`fromColors`、`apply`、`release`）时先检查 `folium.host.folium.minor >= 10`；声明了 `theme.write` 的清单在 1.9 及更早的宿主上整份被拒。`playerPanelTabs` 的 `icon` 不用检查：旧宿主只是不认它，标签照常用拼图图标。
- 为 Folium 1.5 写的模组照旧能用，用到的旧名字在「设置 → 模组」里这个模组那一行各提醒一次，`npm run folium:check` 也会列出来。改成现在的写法见 API 参考的[仍可用的旧名字](api.md#仍可用的旧名字)，Folium 2 起旧名字不再有效。
- 实验接口（`omni.providers`、`omni.hooks`、`ponder.targets`、`player.layout`、`remote.actions`、`platform.raw`）需要在清单的 `experimental` 里选用，任何 minor 版本都可能变化。`platform.raw` 返回的是平台原始 JSON，跟着宿主钉住的后端库变，按字段防御着读。读歌曲详情、歌词、搜索、专辑与歌手先用稳定的 `folium.omni`（1.7），它给的是宿主的歌曲 DTO，可以直接交给 `playSong` / `enqueue`；`platform.raw` 只留给 `folium.omni` 没有的平台专有接口。
- 模组更新时提升 `mod.json` 的 `version`（`MAJOR.MINOR.PATCH`）。
- **`folia` 范围只写下界**，例如 `">=0.7.29"`（写你实际用到的最低版本）。不要写比 Folium 接口冻结承诺更紧的上界：`folium: 1` 的模组在 2.x 的宿主上照旧能跑，写了 `<0.8.0` 的模组到 0.8.0 就不会自动加载，用户只能在模组详情里手动「仍然尝试加载」。`npm run folium:check` 遇到这种上界会提示。
- 音源模组的 `lyrics@1.getArtistAliases`（歌手别名）是 Folium 2.2 加的，可选：2.1 及更早的宿主不问它，写了也照常加载，不用检查 `minor`（见 [sources.md](sources.md) 的「歌手别名」）。
- 播放页场景、只读分析和实时音频是 Folium 2.5 加的：2.4 及更早的宿主没有 `visualizer.scene` 权限、`folium.analysis` 与根上的 `folium.audio`；要兼容旧宿主先检查 `folium.host.folium.major > 2 || (folium.host.folium.major === 2 && folium.host.folium.minor >= 5)`，声明了 `visualizer.scene` 的清单在 2.4 及更早的宿主上整份被拒。
- 登录方式上的 `form` 和 `auth@1.submitLoginMethodForm`（某一种方式用表单登录）是 Folium 2.3 加的：2.2 及更早的宿主不读 `form`，会把这种方式当成普通方式开始，所以要在 `folium.host.folium.minor >= 3` 时才列出这种方式（见 [sources.md](sources.md) 的「用表单登录的一种方式」）。
- 当前歌曲 `FoliumSong` 上的 `coverUrl`（封面地址）是 Folium 2.4 加的：2.3 及更早的宿主给的歌曲没有这个字段，读到 `undefined` 时当作没有封面。
- **写上 `repository` 和 `bugs`**（Folium 2.1，只在 `"folium": 2` 的清单里认）：用户在「设置 → 模组」的模组详情里会直接看到「源码仓库」「反馈问题」，出了问题就去你的仓库反馈，而不是去 Folia 的仓库。两个都只收 https；没写 `bugs` 时，GitHub、GitLab、Codeberg 的仓库会推出它的 issues 页。`folium: 1` 的模组写不了这两个字段，模组市场按 id 用你登记的源码仓库兜底。

## 6. 釋出到模組市場

官方模組和通過審查的社群模組收錄在 [folium-compound](https://github.com/chthollyphile/folium-compound)，釋出在 [模組市場](https://folium-compound.cielaniska.top)。收錄的模組都帶有 Folium 簽名，分兩個釋出渠道：

- **正式釋出**：通過安全審查和功能審查，使用者安裝後顯示「官方認證」。
- **先行測試**：僅通過了安全審查，不保證功能實現的整潔，甚至功能可能完全無法工作，主要給社群開發者做創意實驗。用先行測試金鑰簽名，使用者安裝後顯示「先行測試」；模組市場把它們和其它模組列在一起，只加一個「先行測試」角標。Folia 0.7.20 起才認識先行測試金鑰，更早的版本會把先行測試模組顯示為「簽名不匹配」。

使用者在 Folia 的「設定 → 模組」裡就能瀏覽模組市場：按分類、關鍵詞和篩選詞（`@installed`、`@updates`、`@beta`、`@category:<id>` 等）查詢，一鍵安裝、更新、解除安裝。網站 [folium-compound.cielaniska.top](https://folium-compound.cielaniska.top) 是同一份目錄。

**音源模組和外部作品不收進儲存庫**：第三方音源模組（清單帶 `sources`，或選用了實驗介面 `omni.providers`）、系統外掛、外部程式、開發工具，請在 folium-compound 開 [「Awesome-Folia 登記」issue](https://github.com/chthollyphile/folium-compound/issues/new?template=awesome-entry.yml)，以外部儲存庫連結的形式登記在 Awesome-Folia。它們同樣出現在應用裡的模組市場，標「外部連結」，使用者點「前往儲存庫」到您的儲存庫下載和意見回饋。folium-compound 不取回、不審查、不簽名這些作品；對提交模組的 CI 來說，音源模組會被拒絕並指向這張表單。

提交時在 issue 表單裡選擇渠道；維護者可以把正式釋出的申請降為先行測試。先行測試的模組以後可以開「模組更新」issue 申請轉為正式釋出。

不需要 fork 任何儲存庫：您只需要把模組放在自己的公開原始碼儲存庫裡，再開一個 issue。

### 準備

- 公开的 https 仓库（GitHub、GitLab、Codeberg 等）。模组可以在仓库根目录，也可以在某个子目录。
- `mod.json` 通过 Folia 的清单校验，`id` 与收录时的目录名相同、没有被占用。
- **介绍图片**：`"preview"` 指向模组目录里的 PNG / JPG / WebP。推荐 1280×720（接近 16:9，至少 640×360），不超过 1 MB。它显示在模组市场的卡片顶部，最好是模组运行时的真实截图。
- 为要发布的版本打一个 tag。
- 以 `.` 开头的文件和目录（`.git`、`.github`、编辑器配置）和 `node_modules` 不会被收录，其余文件原样收录；不要包含 `folium.sig.json`；不能有符号链接；最多 300 个文件、24 MB。
- 包含第三方库时，把它们的许可证文件放在模组目录里。

### 提交

1. 在 folium-compound 開一個 [「模組提交」issue](https://github.com/chthollyphile/folium-compound/issues/new?template=mod-submission.yml)，填寫模組 id、原始碼儲存庫、版本（tag、分支或完整 commit）、模組目錄、**分類**、模組說明、逐條的許可權說明和許可證。分類決定它在市場裡列在哪一組（歌詞動畫、歌詞顯示、播放與佇列、介面與互動、背景與桌布、系統整合、資料與統計、AI、開發樣例、其他）；標籤（Node 入口、聯網、嵌入網頁、匯出等）由清單自動推出，不用填。
2. CI 會把版本解析成具體的 commit，只取回這一個提交，按收錄規則整理並檢查，然後在 issue 裡回覆：
   - 通過：「格式檢查通過，請等待維護者審查」，附原始碼連結、將要簽名的完整檔案清單和簽名摘要；
   - 未通過：列出問題。修改後打新 tag 並編輯 issue 裡的版本，會自動重新檢查。

### 審查與簽名

維護者審查的是那個 commit 的模組目錄，至少會確認：

- 通讀 `main` 與 `client` 的全部程式碼，以及它們能載入的所有檔案，包括 `vendor/` 裡的第三方庫；
- 宣告的許可權、`embedOrigins`、實驗介面與 issue 裡的說明、與實際用途相符，沒有多餘的許可權；
- `platform.<平台>.read` / `.write`（實驗介面 `platform.raw`）從嚴審：issue 裡要寫明調哪些介面、讀來做什麼，讀到的賬號資料和其它使用者資料一樣不上傳；Omni 已經提供的能力要改用 Omni。`write` 讓模組能以使用者的賬號點贊、增刪歌單裡的歌、關注，維護者會確認功能確實需要它，而且每次改動都由使用者在介面上明確觸發；
- 不上傳使用者資料，不下載並執行遠端程式碼；只寫 `api.storage.paths.data` 與 `api.storage.paths.cache`，寫別處要在 issue 的模組說明裡申報。
- 讀線上音源要用 `folium.omni`。用 `folium.internals.omni` 或 `platform.raw` 做 `folium.omni` 已經能做的事（搜尋、按 id 讀歌曲、歌詞、專輯與歌手）算功能問題：不影響先行測試，但攔正式釋出。
- 系統級熱鍵要用命令的 `globalShortcut` 字段。在 main 入口直接用 Electron 的 `globalShortcut` 註冊算功能問題：不影響先行測試，但攔正式釋出。呼叫 `globalShortcut.unregisterAll()` 會清掉宿主自己的全域性快捷鍵，算改動宿主狀態，必須在 issue 的模組說明裡申報。

審查通過後，維護者在 issue 裡評論 `/sign <commit>`。CI 會再次取回同一個 commit、重跑檢查，把檔案複製進 folium-compound，簽名，登記您為這個模組的維護者，然後釋出。幾分鐘後模組就會出現在模組市場，issue 自動關閉。

簽名繫結的是 commit，不是 tag：審查之後如果 tag 被移動或 issue 改成了別的版本，簽名命令會被拒絕，需要按新的提交重新審查。

### 更新

釋出新版本時：

1. 提升 `mod.json` 的 `version`，打新 tag。
2. 開一個 [「模組更新」issue](https://github.com/chthollyphile/folium-compound/issues/new?template=mod-update.yml)，填模組 id、新版本和更新說明。原始碼儲存庫和目錄沿用登記的那一個；只接受登記維護者提交的更新。
3. CI 檢查並附上與上一個簽名版本的對比連結，維護者審查差異後簽名，新版本替換舊版本。

需要更換原始碼儲存庫或目錄、增減維護者時，在 issue 裡說明，由維護者處理。

### 使用者看到的簽名狀態

| 狀態 | 含義 |
| --- | --- |
| 官方認證 | 正式釋出渠道的簽名有效，檔案自簽名後沒有改動 |
| 先行測試 | 先行測試渠道的簽名有效：僅通過了安全審查，不保證功能可用 |
| 未驗證 | 沒有簽名檔案：沒有經過 Folium 審查的第三方模組 |
| 簽名不匹配 | 有簽名但校驗失敗，最常見的原因是簽名後文件被改動過（包括使用者在本地修改了模組） |

沒有簽名的模組開啟「社群模組」後照樣可以安裝和使用，只是顯示「未驗證」。「社群模組」關著時只認「官方認證」的**音源模組**：官方認證的其它模組和先行測試模組也要先開啟它。簽名規則和金鑰管理見規範裡的「簽名與官方認證」。

## 7. 常見問題

**改了程式碼沒有生效？**
先在模組面板點「過載」並重新啟用。還不行的話，確認使用者模組目錄裡沒有同 id 的舊副本：同一個 id 只認最先掃描到的那一份（開發版的掃描順序是儲存庫 `mods/`、使用者目錄 `mods/`、安裝目錄 `resources/mods`）。

**為什麼改完程式碼要重新確認？**
啟用確認繫結到模組目錄的內容摘要，任何檔案變化都會讓它失效，這是為了防止別人替換已啟用模組的檔案。開發時把模組放進儲存庫 `mods/` 並用 `npm run dev:electron` 執行，就只需要第一次確認。

**模組出錯會影響應用嗎？**
不會。`activate`、每個事件處理器、每次掛載都在各自的錯誤邊界裡，出錯隻影響這個模組，錯誤顯示在模組面板裡。

**網頁版能用模組嗎？**
不能，模組系統只在桌面版裡可用。

**怎樣讓我的模組顯示「官方認證」？**
按[第 6 節](#6-釋出到模組市場)提交到 folium-compound，釋出渠道選「正式釋出」，通過安全審查和功能審查後由 CI 簽名。只通過安全審查的模組會收錄到先行測試，顯示「先行測試」。本地自己簽名不會被認可：只有 Folium 的金鑰簽出的簽名會被宿主信任。
