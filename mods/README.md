# Folium 1：Folia 模組平臺

> **Folium 2 起模組系統預設開啟，社群模組預設關閉。** 「設定 → 模組 → 模組系統」關著時命令面板沒有「模組」命令，
> 載入器也不掃描模組目錄：**不載入模組目錄裡的任何模組程式碼**——不是隱藏 UI，而是已啟用的模組也會被停用（執行它的
> 清理函式），相關 IPC 一律拒絕。總開關下面的「社群模組」關著時，只有官方簽名的音源模組能安裝、能載入；這裡的
> 示範模組和其它模組要先開啟它（開發版從儲存庫 `mods/` 載入時不受它限制）。開關都不替代單個模組的啟用確認。

Folium 是 Folia 的模組平臺，形狀參照 Minecraft Forge：模組通過**登入檔**往宿主里加東西，
通過**事件匯流排**介入宿主行為，通過**服務**呼叫宿主能力。

本文件就是 Folium 1 的規範。「穩定」的部分在 folium 1.x 內只增不改（見[版本與演進](#版本與演進)）；
標了「實驗」的部分需要在清單裡顯式選用，任何 minor 都可能變。

> **模組開發與上架注意事項**
>
> - 穩定擴充套件介面目前只有 UI 相關部分、歌詞原文解析（`folium.lyrics.parse` 與 `getLyrics` 的返回形狀），以及播放控制補全（音量、靜音、迴圈模式、播放佇列）、首頁頁面（`homeTabs`）、播放失敗通知（`playback.failed`）與 main 入口的檔案目錄（`api.storage.paths`）；1.7 加了 main 入口向本模組 client 推送消息（`api.rpc.send` / `folium.rpc.on`）、金鑰類設定欄位（`secret` 與 `folium.secrets` / `api.secrets`）、登入狀態（`folium.account` 與 `account.changed`）、可以放進系統級全域性快捷鍵的命令（`globalShortcut`）、整表替換播放佇列（`folium.playback.replaceQueue`，許可權 `playback.queue`），經 Omni 只讀線上音源的 `folium.omni`（搜索、按 id 解析、歌詞、專輯與歌手），以及宿主均衡器（`folium.equalizer` 與 `equalizer.changed`：讀宿主的均衡器、切換使用者的音效、施加模組自己的曲線；讀不需要許可權，寫需 `equalizer.control`）；1.8 加了歌詞顯示設定 `folium.visualizer`：歌詞畫布渲染質量（`visualizer.renderQualityChanged`：讀寫「效能與動效」裡 canvas / WebGL 歌詞樣式預設跟隨的全域性解析度與抗鋸齒），以及歌詞動畫模式、內建模式的樣式引數和智慧動感效果（`visualizer.modeChanged`、`visualizer.tuningChanged`、`visualizer.beatEffectsChanged`）；讀都不需要許可權，寫分別需 `visualizer.renderQuality`、`visualizer.mode`、`visualizer.tuning`、`visualizer.beatEffects`。其他部分，尤其是 `omni.providers` 等 Omni provider 接口和平台后端直通 `platform.raw`，仍屬實驗介面，尚不具備應用內建 Omni provider 的對等能力。完整的音源模組改用 Folium 2 的音源接口（`"folium": 2` 的清單 `sources`、`folium.sources` 與 main 入口給音源的 `api`），見[寫一個音源模組](../docs/folium/sources.md)；這套介面和其它穩定介面一樣只加不改。
> - 任何嘗試匯出 provider 的原始音訊流或解密之後的原始音訊檔案的模組，都有極高的平臺法律風險。無論採用何種實現方式，此類模組都不會上架官方模組市場。

公開型別全部在 [`src/mods/folium/contract.ts`](../src/mods/folium/contract.ts)，這是契約的唯一來源；
[`folium.d.ts`](folium.d.ts) 是從它生成的一份給編輯器用的型別檔案。第一次寫模組，先照
[第一個模組：從零到跑起來](../docs/folium/quickstart.md)走一遍（一條命令生成起點，一條命令檢查）。
儲存庫裡的樣例模組都是按本規範寫的，可以直接照抄：

| 樣例 | 演示 |
| --- | --- |
| `sample-aurora-visualizer` | 歌詞動畫模式（visualizers），純 client |
| `visualizer52hz` | 「52Hz」PixiJS 歌詞動畫：逐字點亮，按節拍沿字形輪廓發出年輪，純音樂時從隨機髓心生長；visualizers + settings + `ctx.audio` + 思索教程（`ponder.targets`，通用骨架 + 雙語字幕）+ 模組自帶第三方庫 |
| `k3panel` | 給內建模式「商籟」調參（tunings），純 client |
| `sample-transparent-mov-export` | client 註冊命令，經 rpc 交給 main 調匯出服務 |
| `sample-progress-bar` | 改造進度條：按鈕、樣式、外部動態資料圖層、設定分割槽、net.fetch、storage |
| `more-progress-buttons` | 進度條兩側加「打亂佇列」「音量」「喜愛」按鈕，可分別關閉；用 `--folium-player-bar-extra` 把膠囊加寬補回軌道長度 |
| `sample-rickroll` | 在播放頁嵌入外部網頁（stageLayers + ui.embed + embedOrigins） |
| `sample-beta-hello` | 先行測試渠道的最小示例：啟用後在控制台列印 hello world，用先行測試金鑰簽名 |

`dev/folium/` 下還有幾個示範模組：下表是 1.5、1.7 和 Folium 2 的，實驗介面 `player.layout`、`remote.actions` 的示例見各自的小節。
它們**沒有簽名**，開發版也**不會自動掃描**這個目錄，需要手動安裝：
把模組目錄打成 zip 拖到模組面板，或複製到使用者模組目錄（見[從 UI 安裝與管理](#從-ui-安裝與管理)），裝好後顯示為「未驗證」。

| 樣例 | 演示 |
| --- | --- |
| `dev/folium/sample-home-tab` | 首頁頁面（homeTabs + `ui.openHomeTab`）：雙欄頁面、輸入不觸發宿主快捷鍵、掛載與清理、登出入口後回到原生首頁，純 client、不需要許可權 |
| `dev/folium/sample-playback-console` | 首頁頁面裡的播放控制台：音量、靜音與迴圈模式可調，`getQueue` 分頁列出佇列並用 `playQueueItem` 點播，訂閱 `volumeChanged` / `loopModeChanged` / `queueChanged` / `failed`；main 入口把失敗記錄追加到 `api.storage.paths.data` 下的日志，在 `paths.cache` 放一個可重建的快取；1.7：`replaceQueue` 把佇列倒過來 |
| `dev/folium/sample-account-console` | Folium 1.7：設定區塊裡的 `secret` 字段（client 與 main 入口各讀一次，只顯示「已設定 / 未設定」）；main 入口定時和在 `rpc.handle` 里用 `api.rpc.send` 推消息，client 用 `folium.rpc.on` 收；`folium.account.getState()` 與 `account.changed`；實驗介面 `platform.raw` 讀 `user_record`（聽歌排行），清單選用 `platform.raw`、宣告 `platform.netease.read`；可以綁到系統級全域性快捷鍵的命令（`globalShortcut`） |
| `dev/folium/sample-omni-console` | Folium 1.7：`folium.omni` 列出音源與 `supports`、搜歌並用 `nextCursor` 翻頁、`describeSong` 與歌詞前幾行、專輯第一頁曲目（`getAlbum` → `getTracks`）、把存進 `folium.storage` 的 `{ source, id }` 在重啟後用 `resolveSongs` 解析回來；`playback.control` 只用於加入佇列，`filesystem.data` 只用於存鍵 |
| `dev/folium/sample-equalizer-console` | Folium 1.7：設定分割槽裡用 `folium.equalizer.getState()` 與 `equalizer.changed` 顯示此刻聽到的均衡器和最近一次變化的來源；`setMode` 切到內建音效、`applyCurve` 施加本模組的曲線、`releaseCurve` 撤下；「按歌自動施加」在換歌時施加曲線，來源是使用者、命令面板或別的模組時停下（給使用者讓步），被拒 `panel-open` 時等 `writable` 變回 true 的那次 `equalizer.changed` 再補寫；只有寫需要 `equalizer.control`，純 client |
| `dev/folium/sample-source-full` | Folium 2：音源類模組，一個實現每個標準能力族的契約測試音源、一個外部播放器音源和一個自定義能力；不宣告 `net.fetch`、`filesystem.data`，見[寫一個音源模組](../docs/folium/sources.md) |
| `dev/folium/sample-video-source` | Folium 2：`playback.surface@1`，三段測試影片在播放頁上由模組自己的 `<video>` 放，一首歌走宿主音訊（`routeOf`、`itemKinds`） |

## 安全宣告（重要）

模組是**可信程式碼，不是沙箱**：`main` 入口執行在主程序，擁有完整 Node.js 許可權；`client` 入口執行在
主介面所在的渲染程序，能讀寫介面裡的一切。`mod.json` 的 `permissions` 是功能開關約定（未宣告的 API
呼叫 fail closed），**不構成安全邊界**。

- **三道開關**：「設定 → 模組」裡的「模組系統」總開關決定載入器是否工作；「社群模組」決定官方簽名的音源模組以外的模組能不能裝、能不能載入（主程序判斷，開啟時確認一次）；之後單個模組仍預設停用，需逐個確認啟用。
- **啟用需二次確認**：主程序原生確認視窗列出模組 id、安裝位置、宣告的許可權、介面程式碼入口、選用的實驗介面、
  可嵌入的外部網頁、需要的 Folia 版本與內容指紋，預設按鈕為「取消」。視窗刻意不在渲染
  程序繪製——那裡的彈窗可被模組程式碼偽造或自動點選。
- **信任繫結到內容**：確認結果與模組目錄的內容摘要（sha256）一併儲存。任何檔案變化都會使摘要失配，
  載入器隨即**撤銷授權並保持停用**，需要重新確認。唯一的例外是**未打包的開發版**裡、位於儲存庫 `mods/`
  目錄的模組：首次啟用仍需確認，之後檔案變化會把授權更新到新內容，方便開發除錯。安裝版不掃描儲存庫目錄，
  使用者模組目錄（`userData/mods`）與 `resources/mods` 永遠沒有這項豁免。
- **官方簽名只是標識**：帶有效官方簽名的模組在確認視窗和模組面板裡標為「官方認證」，但照樣要二次確認，
  啟用後也照樣擁有完整許可權。簽名證明的是「Folium 審查過這些位元組、之後沒被改動」，不是沙箱。見[簽名與官方認證](#簽名與官方認證)。
- 僅安裝並啟用可信來源的模組；啟用前請審閱它的 `main` 與 `client` 程式碼。

## 簽名與官方認證

官方模組和通過審查的第三方模組釋出在 folium-compound 儲存庫，每個模組目錄裡帶一個 `folium.sig.json`：
用 Folium 簽名私鑰（Ed25519）對模組內容做的簽名。宿主用內建的公鑰校驗，結果有四種：

| 狀態 | 含義 | 界面 |
| --- | --- | --- |
| 官方認證（verified） | 簽名有效，簽名後文件沒有改動 | 面板裡模組名旁的綠色盾牌；確認視窗寫明簽名金鑰 |
| 先行測試（beta） | 簽名有效，但簽名金鑰屬於先行測試渠道（`channel: 'beta'`）：只通過了安全審查，不保證功能可用 | 面板裡的紫色燒瓶；確認視窗換成先行測試的風險提示，不顯示「官方認證」 |
| 未驗證（unsigned） | 沒有簽名檔案，即未經 Folium 審查的第三方模組 | 展開後註明「未驗證」；確認視窗保留完整風險提示 |
| 簽名不匹配（invalid） | 有簽名檔案但校驗失敗，附原因 | 黃色盾牌；按未驗證處理，仍可啟用，但會明確警告 |

簽名不匹配的原因：`digest-mismatch`（簽名後文件被改動，最常見，包括您在本地改了官方模組）、`mod-mismatch`
（簽名對應的 id 或版本與 `mod.json` 不符）、`unknown-key` / `revoked-key`（金鑰不受信任或已吊銷）、
`revoked-mod`（該版本已被官方撤回）、`bad-signature`、`malformed`、`unverifiable`。

**先行測試**：folium-compound 把社群模組分為正式釋出和先行測試兩個渠道。先行測試模組用單獨的金鑰
（`folium-beta-2026-1`）簽名，定位是「僅通過了安全審查，不保證功能實現的整潔，甚至功能可能完全無法工作」，
主要供社群開發者做創意實驗。渠道由簽名金鑰決定，寫在 `trustedKeys.cjs` 裡；不認識這把金鑰的舊版宿主（Folia 0.7.20 之前）會把
先行測試模組顯示為簽名不匹配（`unknown-key`）。宿主不認識的渠道值同樣按 `unknown-key` 處理，不會退回官方認證。

**簽名覆蓋什麼**（簽名摘要 v1，與用於繫結啟用確認的內容摘要是兩套演算法）：

- 模組目錄下的所有普通檔案，**除了**根目錄的 `folium.sig.json` 和任意位置的 `.DS_Store`、`Thumbs.db`、
  `desktop.ini`（檔案管理器會自動生成它們，不應讓瀏覽一次目錄就破壞簽名）。
- 每個檔案一行 `<文件的 sha256> <相對路徑>\n`，路徑用 `/` 分隔並做 NFC 規範化，按碼元順序排序
  （和 `sha256sum` 的輸出格式相同，可以手工復現）；整份清單再做一次 sha256。
- 目錄裡有符號連結或特殊檔案時無法簽名，也無法校驗。
- 被簽名的訊息是固定格式的幾行文本：`folium-signature/1`、`modId=`、`modVersion=`、`digest=`、`keyId=`、
  `signedAt=`。所以改 `mod.json` 裡的版本號也會使簽名失效，升級版本必須重新簽名。

演算法實現在 `electron/modSystem/modSignature.cjs`，folium-compound 的簽名工具裡有一份相同的實現；
兩邊的單測釘住同一組測試向量，任何一邊改了演算法都會有一邊測試失敗。

**金鑰**：受信任的公鑰與撤回的模組列表在 `electron/modSystem/trustedKeys.cjs`，隨宿主版本釋出，沒有聯網
查詢；新增、吊銷金鑰或撤回模組都要發新版才生效。輪換金鑰時先發布帶新公鑰的宿主，再用新金鑰簽名，最後才把
舊金鑰標為 `revoked`（用已吊銷金鑰做的簽名會顯示為簽名不匹配）。私鑰洩露時立即吊銷。

本儲存庫 `mods/` 裡的示範模組都已用官方金鑰簽名（`sample-beta-hello` 用先行測試金鑰簽名，演示「先行測試」狀態），
`sampleMods.test.ts` 會校驗它們；改動任何示範模組後都要用 folium-compound 的 `tools/sign.mjs` 重新簽名，否則測試失敗，開發時面板裡也會顯示「簽名不匹配」。

**第三方模組作者**不需要做任何事：不帶簽名的模組照常可以安裝和啟用，只是顯示為「未驗證」。想獲得官方認證，
就把模組提交到 folium-compound，審查通過後由維護者簽名。

## 目錄結構

```
mods/
  your-mod-id/            # 目錄名任意，模組身份以 mod.json 的 id 為準
    mod.json              # 必填：清單
    index.cjs             # 可選：main 入口（Node）
    client.mjs            # 可選：client 入口（渲染端 ESM），可以 import 同目錄下的其它 .mjs/.js
```

`mod.json` 也可以放在模組目錄下唯一的子資料夾裡（`mods/your-mod-1.0.0/your-mod-id/mod.json`），規則與 zip 安裝相同。
手動解壓下載的 zip 常會多出這一層，不需要再挪出來。

client 只能用相對路徑 import 模組目錄裡的 `.mjs/.js`，**不能 import 裸模組名**（`'pixi.js'`），也拿不到宿主
打包進去的庫。要用第三方庫就把它的 ESM 建置放進模組目錄（例如 `vendor/pixi.min.mjs`，附上許可證），
再相對 import，見 `visualizer52hz`。

掃描順序見 `electron/modSystem/discovery.cjs` 的 `getModsDirectories`：開發版先掃儲存庫 `mods/`，
再是 `userData/mods`、`resources/mods`；**同 id 只認先掃到的那一份**。改了檔案卻沒生效時，先確認
`userData/mods` 下沒有同 id 的舊副本。

## 清單（mod.json）

清單隻放後設資料，內容一律在程式碼裡註冊。

```json
{
  "folium": 1,
  "id": "your-mod-id",
  "name": "顯示名稱",
  "version": "1.0.0",
  "author": "可選",
  "description": "可選",
  "main": "index.cjs",
  "client": "client.mjs",
  "preview": "preview.jpg",
  "depends": ["base-mod", "other@^1.2.0"],
  "permissions": ["net.fetch"],
  "embedOrigins": ["https://www.youtube-nocookie.com"],
  "experimental": ["omni.providers"],
  "folia": ">=0.7.0 <0.8.0"
}
```

| 字段 | 說明 |
| --- | --- |
| `folium` | 必須是 `1` |
| `id` | `^[a-z0-9][a-z0-9-]*$`，全局唯一 |
| `version` | `MAJOR.MINOR.PATCH` |
| `main` / `client` | 都可選，至少一個。`main` 是模組目錄下的單個 `.cjs/.js` 文件；`client` 是目錄內的 `.mjs/.js` 相對路徑。純渲染端模組不寫 `main`，Node 裡就不執行它的任何程式碼 |
| `preview` | 可選。模組目錄裡的一張介紹圖片（`.png` / `.jpg` / `.webp`），模組市場在卡片頂部以 16:9 展示；宿主只校驗路徑與副檔名。提交到 folium-compound 的模組必須提供，推薦 1280×720、不超過 1 MB |
| `depends` | 模組 id 或 `id@^1.2.3`（僅支援 `^` 與 `*`）。缺失、版本不符、成環或依賴未啟用時，只有該依賴子圖不載入 |
| `permissions` | 見下表。未知許可權直接拒絕 |
| `embedOrigins` | `folium.ui.embed` 可以載入的 https origin（形如 `https://host[:port]`），需要 `net.embed` |
| `experimental` | 選用的實驗介面：`omni.providers`、`omni.hooks`、`ponder.targets`、`player.layout`、`remote.actions`、`platform.raw`（1.7） |
| `folia` | 可選。宿主版本範圍（空格分隔的比較式，支援 `>= > <= < = ^` 與 `*`）；宿主版本不在範圍內時載入器拒絕載入（`host-version-mismatch`） |
| `repository` | 可選，Folium 2.1，只限 `folium: 2`。原始碼儲存庫的 https 連結。「設定 → 模組」的詳情裡顯示，使用者由此找到作者 |
| `bugs` | 可選，Folium 2.1，只限 `folium: 2`。意見回饋問題的 https 連結（例如儲存庫的 issues 頁）。沒寫時面板用 `repository` 推出 `/issues`，再沒有就用模組市場登記的來源儲存庫 |

| 許可權 | 解鎖 |
| --- | --- |
| `filesystem.data` | `api.storage.*`（main）與 `folium.storage.*`（client），兩邊共用一個資料檔案；main 入口還有檔案目錄 `api.storage.paths`（`data` / `cache`） |
| `playback.read` | `api.runtime.getPlaybackSnapshot()`（main） |
| `render.export` | `api.render.exportVideo()`（main） |
| `playback.control` | `folium.playback` 的播放、暂停、跳转、切歌、入队、打乱队列、喜爱；1.5 起还有设置音量、静音、循环模式与点播队列里的歌 |
| `playback.queue` | 1.7：`folium.playback.replaceQueue`（整表替换播放队列，并结束私人 FM）。不需要同时声明 `playback.control` |
| `equalizer.control` | 1.7：`folium.equalizer` 的 `setMode`、`applyCurve`、`releaseCurve`（改写用户的音效设置） |
| `visualizer.renderQuality` | 1.8：`folium.visualizer.setRenderQuality`（改写「性能与动效」里歌词画布的全局分辨率与抗锯齿） |
| `visualizer.mode` | 1.8：`folium.visualizer.setMode`（切换歌词动画模式，和用户在播放页切换一样） |
| `visualizer.tuning` | 1.8：`folium.visualizer.setTuning`（改写内置歌词模式的样式参数，画质设置除外） |
| `visualizer.beatEffects` | 1.8：`folium.visualizer.setBeatEffects`（开关智能动感效果、调强度；智能动感模式本身不能改） |
| `visualizer.background` | 1.9：`folium.visualizer.setBackground`（切换背景类型，和用户在背景选择器里切换一样） |
| `visualizer.animationIntensity` | 1.9：`folium.visualizer.setAnimationIntensity`（改动画强度，和用户在播放页面板里改一样） |
| `visualizer.scene` | 2.5：`folium.visualizer.setScene`（切换播放页场景，或传 `null` 关掉场景；场景自己的画质、设置和座位图不动） |
| `theme.write` | 1.10：`folium.theme.apply`、`folium.theme.release`（把模组自己的主题盖在歌曲主题上，或撤下它） |
| `net.fetch` | `folium.net.fetch()`（经主进程代发，不受 CORS 限制） |
| `net.embed` | `folium.ui.embed()`，还需要 `embedOrigins` |
| `stageLayers` | `registries.stageLayers`（往播放页上画东西） |
| `platform.<平台>.read` | 1.7，实验：`experimental['platform.raw'].request` 以用户在 Folia 登录的账号调用这个平台的只读接口。目前只有 `platform.netease.read` |
| `platform.<平台>.write` | 1.7，实验：再加上会改动账号内容的接口（点赞、歌单、关注……）。目前只有 `platform.netease.write` |

两个 `platform.*` 权限都要在 `experimental` 里选用 `platform.raw`，声明 `write` 也必须同时声明 `read`，否则清单校验不通过、模组不加载。
启用确认窗口和模组面板的展开行会用一句话写明模组能以用户的账号读取（或改动）哪些平台的数据，见 [platform.raw](#platformraw实验17)。
启用确认窗口和模组面板的展开行也会为 `playback.queue` 写一句说明：模组可以一次换掉整个播放队列并结束私人 FM，替换后宿主会提示是哪个模组换的，在队列再被改动之前可以撤销。
密钥字段（`secret`）、`rpc.send` / `rpc.on`、`folium.account` 和 `folium.omni` 不需要权限。`folium.omni` 以你在 Folia 登录的平台账号向平台发请求，
启用确认窗口里不会为它多写一句，见 [folium.omni](#foliumomni17)。`folium.equalizer` 的读和 `equalizer.changed` 也不需要权限；
写需要 `equalizer.control`，启用确认窗口和模组面板会为它写一句「会改写你的音效设置」，见 [folium.equalizer](#foliumequalizer17)。
`folium.visualizer` 的读和 `visualizer.*` 事件同样不需要权限；`setRenderQuality` 需要 `visualizer.renderQuality`，`setMode`、`setTuning`、`setBeatEffects` 分别需要 `visualizer.mode`、`visualizer.tuning`、`visualizer.beatEffects`，启用确认窗口和模组面板会为每个写一句说明，见 [folium.visualizer](#foliumvisualizer18)。
1.9 的 `setBackground`、`setAnimationIntensity` 分别需要 `visualizer.background`、`visualizer.animationIntensity`，同样各有一句说明，见[背景类型与动画强度](#背景类型与动画强度19)。
1.10 的 `folium.theme.apply`、`release` 需要 `theme.write`，启用确认窗口和模组面板会为它写一句「会把模组自己的主题盖在歌曲主题上」；`getCurrent`、`getOverride`、`fromColors` 和 `theme.overrideChanged` 不需要权限，见 [folium.theme](#foliumtheme110)。
2.5 的 `setScene` 需要 `visualizer.scene`，同样有一句说明；`folium.analysis` 和 `folium.audio` 只读，不需要权限。

每個許可權解鎖的成員以 API 參考的[許可權一覽](../docs/folium/api.md#許可權一覽)為準，`npm run folium:check` 用同一張表查模組。
`platform.*` 例外：`folium:check` 只按程式碼裡 `request('<平台>', …)` 寫出的平臺 id 查 `platform.<平台>.read`，平台 id 是變數時只提示一句，`.write` 查不到（要看調的介面）。
為 Folium 1.5 寫的清單裡的舊許可權名和不認識的欄位，在 1.x 裡只提醒、不拒絕，見[仍可用的舊名字](../docs/folium/api.md#仍可用的舊名字)。

## client 入口

```js
// client.mjs
export default function activate(folium) {
  folium.registries.visualizers.register({ id: 'my-mode', label: { 'zh-TW': '我的模式', en: 'My mode' }, mount });
  folium.events.on('playback.songChanged', (event) => { /* … */ });
  return () => { /* 可選：清理自己開的定時器等 */ };
}
```

- 啟用並確認後，宿主從 `folia-mod://<id>/<client>?v=<指紋>` 匯入它；指紋變了就是新模組，改完程式碼過載即生效。
- **自動回收**：模組被停用、過載或解除安裝時，宿主先調它返回的 disposer，再撤下它註冊的所有條目與事件處理器。
- **啟動時限**：匯入 `client` 加上 `activate`（返回 promise 的話，到它給出結果）一共 5 秒。超過了不算出錯，算慢：宿主提示使用者一次
  「過了 5 秒還沒有啟動完」，接著啟動下一個模組；這次啟動不會被取消，之後完成了，登記的條目照樣生效，模組那一行寫著啟動用了多少秒並標「慢」。
  啟動時拋錯（不管是按時還是超時之後）才算出錯；模組已經被停用或被新程式碼換掉之後，舊的那次啟動才拋的錯不記在模組頭上。
- **第一屏**：應用開啟時第一屏最多等所有模組 1.5 秒，沒啟動完的在第一屏出來之後繼續啟動；存著的歌詞樣式或背景等它啟動完自動換回來。
  晚啟動的模組收不到第一首歌的 `lyrics.transform` 和 `playback.beforePlay`。匯出視窗不設這 1.5 秒，等每個模組啟動完（各自最多 5 秒）；
  要匯出的歌詞樣式所屬的模組那時還在啟動，匯出就一直等到它啟動完（可以取消匯出）；它啟動時出了錯、或者沒有這個模組，匯出報錯停下。
- **錯誤隔離**：activate、每個事件處理器、每次 mount、經 `ctx` 和 `folium` 訂的每個監聽都在各自的錯誤邊界裡；出錯隻影響這個模組，
  錯誤列在模組面板裡該模組的「介面程式碼出錯」下：每個出錯的地方一行，寫著出錯幾次、最近一次的時間和原因。
- **出錯提示**：模組的程式碼拋錯（mount、繪製、監聽、清理函式、activate）時，宿主提示使用者一次，寫明是哪個模組的哪一種條目；
  每次執行每個模組最多提示一次，使用者可以對這個模組選不再提示（這一個選擇同時管它出錯和啟動慢兩種提示）。宿主不會因為出錯停用、替換或取消選中任何東西。
  命令失敗、音源方法失敗、鉤子超時或失敗、模組自己調 `log.error` 是平常的結果：只記到那一行，不提示。
- **執行環境**：`folium.env.context` 是 `'main'`（主窗口）或 `'export'`（透明影片匯出視窗）。匯出窗口裡
  只屬於介面的登入檔（[登入檔一覽](../docs/folium/api.md#登入檔一覽)裡「匯出窗口裡」一列寫著不生效的那些）
  是空實現——照常呼叫、不生效，所以同一份程式碼兩邊都能跑；服務（playback / ui / net / storage / secrets / account / omni / equalizer / rpc）
  在匯出窗口裡呼叫會拋 `*-unavailable-in-export-context`（返回 promise 的方法以這個錯誤拒絕）。例外：`ui.icon` 兩邊都能用；
  `rpc.on` 和 `secrets.subscribe` 照常收下監聽、返回取消函式，但匯出窗口裡從不呼叫它們。
- `folium.host`：`{ folium: { major, minor }, folia: '<宿主版本>' }`，給顯示和日誌用。

### folium 物件一覽

| 成員 | 說明 |
| --- | --- |
| `modId` / `host` / `env` / `log` | 基本信息与日志（`log.error` 会记到模组面板） |
| `registries.*` | 见[注册表](#注册表) |
| `events.on(type, handler, { priority })` | 见[事件](#事件)，返回取消函数 |
| `playback` / `ui` / `net` | 见[服务](#服务) |
| `storage.get/set/has/delete/keys` | 异步；需 `filesystem.data`；单模组数据上限 1 MB。更大的内容由 main 入口写成文件，放进 `api.storage.paths.data` |
| `secrets.get/has/set/subscribe` | 1.7。本模组 `secret` 设置字段的值，和 main 入口的 `api.secrets` 是同一份；不需要权限。见[密钥字段](#密钥字段secret17) |
| `rpc.call(name, ...args)` | 调用本模组 main 侧 `api.rpc.handle(name, fn)` 注册的函数；参数与返回值需可 JSON 序列化 |
| `rpc.on(name, listener)` | 1.7。收本模组 main 入口 `api.rpc.send(name, payload)` 发来的消息，返回取消函数。见 [main 入口向 client 推送消息](#main-入口向-client-推送消息17) |
| `account.getState(providerId?)` | 1.7。在线音源的登录状态，不需要权限。见 [folium.account](#foliumaccount17) |
| `omni.*` | 1.7。经 Omni 只读在线音源：搜索、按 `{ source, id }` 解析、歌词、专辑与歌手；不需要权限，以你在 Folia 登录的平台账号发请求。见 [folium.omni](#foliumomni17) |
| `equalizer.*` | 1.7。宿主的图形均衡器：`getState()` 读当前听到的均衡器（不需要权限）；`setMode` 切到宿主已有的音效、`applyCurve` 施加本模组的曲线、`releaseCurve` 撤下它（需 `equalizer.control`）。见 [folium.equalizer](#foliumequalizer17) |
| `visualizer.*` | 1.8。歌词画布的全局渲染质量：`getRenderQuality()` 读（不需要权限），`setRenderQuality(patch)` 改（需 `visualizer.renderQuality`）；歌词动画模式 `listModes()` / `getMode()` / `setMode(id)`（需 `visualizer.mode`）、内置模式的样式参数 `getTuning(mode)` / `setTuning(mode, patch)`（需 `visualizer.tuning`）、智能动感效果 `getBeatEffects()` / `setBeatEffects(patch)`（需 `visualizer.beatEffects`）；1.9 加了背景类型 `listBackgrounds()` / `getBackground()` / `setBackground(id)`（需 `visualizer.background`）与动画强度 `getAnimationIntensity()` / `setAnimationIntensity(value)`（需 `visualizer.animationIntensity`）；2.5 加了场景 `listScenes()` / `getScene()` / `setScene(id)`（需 `visualizer.scene`）。见 [folium.visualizer](#foliumvisualizer18) |
| `analysis.*` | 2.5。只读的已存分析：`getBeats(song?)`、`getDrums(song?)`、`getVocalEnvelope(song?)`，都是异步的，只读缓存、不会触发生成，没有分析时回 `null`；不需要权限。见 [只读分析与实时音频](#只读分析与实时音频25) |
| `audio` | 2.5。`folium.audio` 是任意模组都能读的实时分析器：`getPower()`、`getBands()`、`getSpectrum()`，和挂载上下文里的 `ctx.audio` 一样；不需要权限。见 [只读分析与实时音频](#只读分析与实时音频25) |
| `every(ms, fn)` / `onDispose(fn)` | 定时调用、登记清理函数；模组停掉时宿主替它停掉定时、调用清理函数。见[现成的函数](../docs/folium/contributing.md#现成的函数) |
| `theme.*`（1.10） | 1.10。屏幕上的主题：`getCurrent()` 读、`getOverride()` 读是谁的主题（不需要权限），`fromColors(colors)` 按颜色做一套主题，`apply(theme)` 把本模组的主题盖在歌曲主题上、`release()` 撤下（需 `theme.write`）。见 [folium.theme](#foliumtheme110) |
| `lyrics` / `theme` | 内置模式共用的函数，见[歌词与主题](#歌词与主题)；导出窗口里也能用。`lyrics.parse` 把歌词原文交给宿主解析；`lyrics.getLines()`、`lyrics.refresh()` 读正在显示的歌词（导出窗口里不能用） |
| `experimental[name]` | 选用了才能访问，否则抛 `experimental-not-declared:<name>` |

## 登入檔

所有登入檔同一種用法：`register(def)` 返回 `{ id, unregister() }`。`def.id` 是 `^[a-z0-9][a-z0-9-]*$`，
宿主加上名稱空間成為 `<modid>:<id>`（類似 Forge 的 ResourceLocation）；同一模組內重複 id 被拒絕。

穩定的登入檔有哪些，各自的用途、條目定義、需要的許可權、在匯出窗口裡生不生效，都列在 API 參考的
[登入檔一覽](../docs/folium/api.md#登入檔一覽)裡：那張表是從宿主的程式碼生成的，這裡不再抄一份。下面各小節寫每一種的規則。

實驗性的兩個不在那張表裡：

| 登入檔 | 用途 | 穩定性 |
| --- | --- | --- |
| `experimental['omni.providers']` | 線上音樂源 | 實驗 |
| `experimental['ponder.targets']` | 思索（應用內教程）目標 | 實驗 |
| `FoliumStageContext.getLayout()` | 播放頁只讀佈局快照（需選用 `player.layout`） | 實驗 |
| `experimental['remote.actions']` | 在獨立遙控視窗末尾追加宿主繪製的按鈕 | 實驗 |

### 宿主托管容器

介面類條目都是 `mount(container, ctx) => dispose?`：宿主建立容器（面板、首頁頁面、圖層、按鈕放在 **ShadowRoot**
裡，樣式互不洩漏），通過繼承的 CSS 變數傳主題色：`--folium-bg`、`--folium-primary`、`--folium-secondary`、
`--folium-accent`、`--folium-font`；移除容器時呼叫 dispose。**模組不查詢、不修改容器以外的宿主 DOM**，
也不需要輪詢——生命周期全部由宿主管。

`mount` 可以是非同步的（返回一個給出 dispose 的 promise）。每种 `ctx` 都有 `onChange`、`onFrame`、`onResize`、
`every`、`onDispose`；歌詞動畫和舞臺圖層的 `ctx` 還有 `onLyricTime`，進度條按鈕和圖層的有 `onPlaybackTime`。
用它們開的監聽和定時器在掛載結束時由宿主停掉。每個函式的說明和例子見[現成的函式](../docs/folium/contributing.md#現成的函式)。

容器外層帶三個屬性，供思索的 `hoverSelector` 和 `dom` 錨點定位某一個條目：
`data-folium-owner`（模組 id）、`data-folium-kind`（這是哪一種條目的容器，如 `visualizer`、`panel-tab`；每種登入檔的取值見
[登入檔一覽](../docs/folium/api.md#登入檔一覽)的最后一列）、`data-folium-entry`（帶名稱空間的條目 id，如 `visualizer52hz:rings`）。ShadowRoot 里面的元素
選擇器夠不到，只能指到這個外層容器。

### 設定 schema（FoliumSetting）

設定分割槽、visualizer / background 設定、tunings 的 `settings` 和命令的 `params` 共用一種欄位宣告：

```js
{ key: 'size', type: 'number', label: { 'zh-TW': '大小', en: 'Size' }, min: 0, max: 10, step: 0.5,
  defaultValue: 4, description: { en: 'tooltip' }, group: { en: 'Layout' } }
```

- `type`：`number`（滑塊）/ `text` / `boolean` / `select`（需 `options: [{ value, label }]`）/ `color`（應用自己的取色器，值是小寫的 `#rrggbb`）/
  `secret`（1.7，金鑰，只能用在設定分割槽裡，見[金鑰欄位](#金鑰欄位secret17)）。
- `group` 相同的欄位放在同一個小標題下。沒寫 `step` 的數值：上下界都是整數按 1，否則按 0.01。
- schema 是值的唯一來源：讀到的值**已合併預設值**，寫入時按 schema 校驗（未知鍵丟棄、數值夾到範圍內、
  select 必須是宣告過的選項）；非法欄位宣告（重複 key、未知型別、型別不對的預設值……）會被丟棄，「設定 → 模組」裡這個模組那一行寫明是哪個、為什麼。
- 值持久化在宿主，並隨「視覺配置」匯入匯出一起走，也會帶進匯出視窗。`secret` 欄位的值除外：它不在這些值裡。

### visualizers

```js
folium.registries.visualizers.register({
  id: 'aurora-text',
  label: { 'zh-TW': '虹光', en: 'Aurora' },
  order: 420,
  mount(container, ctx) { /* … */ return () => { /* dispose */ }; },
  settings: [/* FoliumSetting[]，可選 */],
  settingsPanel(container, panelCtx) { /* 可選：自繪設定面板，值仍按 settings 存 */ },
  hostLayers: { background: true, subtitles: true },   // 缺省都是 true
});
```

模式 id 是 `mod:<modid>:<id>`。`mount` 拿到的 `FoliumStageContext`：

| 成員 | 說明 |
| --- | --- |
| `lines` / `song` / `staticMode` / `staticLineIndex` | 本次掛載內不變的快照；`lines` 的結構見[歌詞與主題](#歌詞與主題) |
| `seed` | 內建模式用的幾何種子（當前歌曲 id，沒有時是按模式的回退值），預覽、播放、匯出一致；拿它做種子，隨機結果與內建模式同步變化 |
| `isPreview` | 是否在設定預覽裡渲染 |
| `lyricTime.get()` / `onLyricTime(cb)` | 歌詞時鐘（秒）：歌詞行的時間按它算。它可以和播放位置不同（使用者調了歌詞偏移、舞臺源）；預覽裡是預覽自己的時鐘 |
| `getDuration()` | 歌曲長度（秒），還不知道時是 0，知道了 `onChange` 會通知 |
| `getLineIndex()` / `isPaused()` / `getTheme()` / `getSettings()` / `getSurface()` | 隨時讀取，每幀讀也沒問題 |
| `getSubtitleTheme()` / `getCoverUrl()` / `getDisplay()` | 字幕主題（沒有單獨的字幕主題時等於 `getTheme()`）、封面地址、顯示設定。`getDisplay()` 的欄位與內建模式收到的同名 prop 一致：`showText`、`lyricsFontScale`、`subtitleFontScale`、`subtitleOverlayOpacity`、`subtitleOverlayBackground`、`subtitleUpcomingLyricsBlur`、`showHarmonySubtitle`、`harmonySubtitleBackground`、`showSubtitleTranslation`、`hideTranslationSubtitle`、`subtitleContentMode`、`isPlayerChromeHidden`、`isPanelOpen`、`visualizerOpacity`；值不變時返回同一個物件 |
| `getLayout()`（實驗） | 選用了 `player.layout` 時讀取播放頁佈局與安全邊距；未選用、預覽、OBS 或匯出中返回 `null`，見 [player.layout](#playerlayout實驗只讀) |
| `onChange(cb)` | 行號、暫停、主題、字幕主題、封面、顯示設定、模組設定、表面、時長任一變化時回撥；選用了 `player.layout` 時也通知佈局變化（暫停時時鐘不走，靠它得知變化） |
| `audio` | 音訊分析：`getPower()`、`getBands()`（`bass` / `lowMid` / `mid` / `vocal` / `treble`）都是 0..1；`getSpectrum()` 是原始 FFT 幅值（0–255）或 `null`。每幀都在變且不通知，在自己的幀迴圈裡讀；`getBands()` 每次返回同一個物件、原地重新整理，要保留讀數就複製。預覽裡是宿主生成的模擬訊號，靜音或沒有分析器時讀到 0 |

- **只在歌詞資料、歌曲、`staticMode` 或靜態預覽行變化時重掛載**；換行不會重掛載，行號從 `getLineIndex()` 讀。
- `hostLayers.background`：宿主在您下面畫使用者選的背景；`getSurface().hostBackground` 為真時，畫滿整屏且不透明
  的模組應自己讓位。`hostLayers.subtitles`：宿主在上面畫底部字幕（翻譯 / 下一句），走使用者的字幕設定。
- `settingsPanel` 必須配合 `settings`：它只替換「畫法」，鍵、預設值和校驗仍由 schema 決定，面板通過
  `panelCtx.settings`（`get / set / reset / onChange`）讀寫。
- 使用者的全域性歌詞字號是 `getDisplay().lyricsFontScale`，內建模式都乘上它；模組關掉 `hostLayers.subtitles`
  自己畫字幕時，字幕相關設定也從 `getDisplay()` 讀。
- 舞臺圖層（stageLayers）拿到同一種上下文：顯示設定讀自播放頁正在用的設定，`seed` 是當前歌曲 id；
  `getSubtitleTheme()` 等于 `getTheme()`，`hideTranslationSubtitle` 恆為 `false`。

### 歌詞與主題

模組拿到的歌詞行和主題與內建 visualizer 收到的 `Line` / `Theme` **同名同義**，內建模式的寫法可以直接照搬。
它們仍是宿主投影出的凍結副本，不是宿主物件本身。

`FoliumLine`：

| 字段 | 說明 |
| --- | --- |
| `fullText` / `startTime` / `endTime` | 整行文字與歌詞本身的起止時間。**`endTime` 是歌詞原始結束時間**，這一行何時離開螢幕看 `renderHints.renderEndTime`（或 `folium.lyrics.getLineRenderEndTime(line)`） |
| `words` | `{ text, startTime, endTime, syllables? }[]`；`syllables` 是音節（`{ text, startTime, endTime, endsWithSpace?, ruby?, obscene?, emptyBeat? }`，`ruby` 是注音） |
| `renderHints` | 總是存在：`{ rawDuration, timingClass, renderEndTime, lineTransitionMode, wordRevealMode }`，內建模式用它決定短句、極短句的入場、逐字揭示與離場節奏 |
| `translation` / `romanization` / `alternateTexts` | 翻譯、羅馬音；`alternateTexts` 是帶語言與角色的多份替代文本 |
| `id` / `agentId` / `songPart` / `blockIndex` | 行 id、演唱者、段落名（如 `Chorus`）、段落序號 |
| `isChorus` / `chorusEffect` | 副歌標記與副歌效果（`bars` / `circles` / `beams`） |
| `backgroundVocals` | 和聲，結構同一行（`text`、時間、`words`、`agentId`、翻譯……） |
| `wordSegments` | 使用者儲存的分詞，`join('')` 等于 `fullText`；分詞用 `folium.lyrics.segmentWords(line)`，它和內建模式一樣優先用這份 |

沒有的可選欄位直接不出現。使用者儲存分詞後歌詞會換成新陣列，visualizer 隨之重掛載，和內建模式重新排版的時機一致。

`FoliumTheme`：`name`、`backgroundColor`、`primaryColor`、`accentColor`、`secondaryColor`、`fontStyle`（`sans` / `serif` / `mono`）、
`fontFamily?`（使用者選的字型名，**不是**可直接用的 CSS 值）、`fontFamilyStack?`、`fontWeight?`、`animationIntensity`
（`calm` / `normal` / `chaotic`）、`wordColors?`（關鍵詞配色 `{ word, color }[]`）、`lyricsIcons?`、`provider?`、`description?`，
再加上 Folium 唯一的附加字段 `isDaylight`（內建模式把它作為單獨的 prop 收到）。

`folium.lyrics` / `folium.theme` 就是內建模式呼叫的那幾個宿主函式：

| 函式 | 說明 |
| --- | --- |
| `lyrics.getLineRenderEndTime(line)` | 行離開螢幕的時間 |
| `lyrics.segmentWords(line)` | `{ segment, index, isWordLike }[]`：有效的使用者分詞優先，否則 `Intl.Segmenter` |
| `lyrics.getUpcomingLine(lines, index, time)` / `getUpcomingLines(lines, index, count = 2)` | 下一句 / 后几句 |
| `lyrics.getRecentCompletedLine(lines, index, time)` | 沒有當前行時（`index` 為 -1）最近唱完的一句，字幕在間隙裡繼續顯示它 |
| `lyrics.buildWordColorRanges(fullText, wordColors)` | 關鍵詞配色區間 `{ startOffset, endOffset, color, priority }[]`（UTF-16 偏移，互不重疊） |
| `lyrics.resolveWordColor(wordText, wordColors, fallback, { cjkMatchMode })` | 單個詞的關鍵詞顏色 |
| `lyrics.parse(track)` | 非同步。按本地歌詞檔案的流程解析[歌詞原文](#歌詞原文)，得到 `{ lines, isWordByWord }` |
| `theme.resolveFontStack(theme)` / `resolveTranslationFontStack(theme)` | 歌詞 / 翻譯字幕的 CSS `font-family` 值 |
| `theme.resolveFontWeight(theme, fallback)` | 規範化後的字重 |

`folium.lyrics` 另有兩個讀正在顯示的歌詞的成員，匯出窗口裡呼叫會拋 `lyrics-unavailable-in-export-context`：
`getLines()` 返回螢幕上現在的行（沒有時是空陣列），比 `lyrics.loaded` 晚啟動的模組先讀一次，再跟著 `lyrics.loaded` 走；
`refresh()` 用這首歌沒改寫過的歌詞重跑一遍 `lyrics.transform` 並顯示結果，不發 `lyrics.loaded`。

#### 歌詞原文

`lyrics.parse(track)` 和 `omni.providers` 的 `getLyrics` 都收 `FoliumLyricsTrack`：`{ format, text, translationText?, romanizationText? }`，
宿主按本地歌詞檔案的流程解析，解析器在 worker 裡執行。

- `format` 取 `lrc`、`enhanced-lrc`、`yrc`、`qrc`、`krc`、`ttml`、`vtt`、`awlrc`。
  - 宿主不嗅探格式：帶 `<mm:ss.xx>` 逐字標記的 LRC 要寫成 `enhanced-lrc`，寫成 `lrc` 會把標記當成歌詞文字。
  - 和本地檔案一樣有兩個例外：Folia 匯出的 `.fia` 文件和帶 `[awlrc:…]` 容器的 LRC，總是按內容讀取。
- **只接受上面列出的格式。** 平台私有的 JSON、SRT、ASS 或自定義的逐字格式，宿主一律不認，
  音源模組必須先自己整理成其中一種再交出來：
  - 有逐字時間時，優先轉成 TTML，它能表達逐字、翻譯、羅馬音、背景人聲和對唱；結構簡單的也可以用 YRC 或 `enhanced-lrc`。
  - 只有逐行時間時，轉成 LRC。
  - 時間軸需要偏移時（例如影片源和母帶不同步），在轉換時一併改好。宿主不提供偏移。
- **`format` 必須和內容一致，宿主不檢查。** 標錯格式或寫壞的文本有兩種結果：
  - 解析不出任何一行：逐字軌退回 `main`，`main` 也不行就當作沒有歌詞。
  - 解析出錯亂的行，宿主照樣顯示。
  - 開發時用 `folium.lyrics.parse` 檢查轉換結果，它和 `getLyrics` 走同一條解析流程。
- QRC、KRC 只收**解密后的明文**，宿主不負責解密。
- `translationText` / `romanizationText` 的對齊規則：
  - 和本地 `.t.lrc` 一樣，按開始時間與正文對齊；`vtt` 軌道用 VTT cue。
  - TTML 忽略這兩項：翻譯、羅馬音、背景人聲、對唱和 `songPart` 都從 TTML 內聯讀取。
- 每段文本最多 1,048,576 個字元。以下軌道無效：格式不在列表裡、`text` 為空、文本超長。
  - `parse` 遇到無效軌道時拋 `TypeError('invalid-lyrics-track: …')`。
  - `getLyrics` 遇到無效軌道時忽略它，並在控制台警告。
- `parse` 的返回值：
  - `lines` 是凍結的 `FoliumLine[]`，不套使用者的歌詞顯示過濾。
  - `isWordByWord` 表示時間來自真實的逐字標記，而不是宿主按行估算的。

`mount` 定義在模組頂層時拿不到 `folium`，在註冊時包一層：`mount: (container, ctx) => mountMine(folium, container, ctx)`，
見 `sample-aurora-visualizer`。

### tunings

內建模式在 registry 裡宣告 `foliumTunables`（鍵 → `{ min, max, identity }`），這些鍵名就是公開 API。
目前只有「商籟」（`sonnet`）聲明瞭 11 個倍率鍵（`cameraScale`、`motionScale`、`breathScale`、`parallaxScale`、
`mgSwimScale`、`driftScale`、`caScale`、`ghostScale`、`transitionMotionScale`、`transitionBlurScale`、
`transitionGlitchScale`，範圍 0~3，恆等值 1）。

```js
folium.registries.tunings.register({ id: 'deep', target: 'sonnet', label: {…}, settings: [{ key: 'cameraScale', type: 'number', min: 0, max: 3 }] });
```

只接受目標宣告過的數值鍵，範圍取兩者交集；**同一目標的同一個鍵只歸一個模組**，後註冊的衝突項被丟棄並報告。
卡片出現在目標模式的設定卡片下面，值持久化並進入匯出。

### backgrounds

`mount(container, ctx: FoliumBackgroundContext)`，沒有歌詞和時鐘：`staticMode`、`isPaused()`、`getTheme()`、
`getSettings()`、`getCoverUrl()`、`audio`（同上），`onChange()` 在暫停、主題、設定、封面變化時回撥。可帶 `settings` / `settingsPanel`。
透明表面（OBS、透明匯出）下宿主不渲染背景。

### stageLayers（需 `stageLayers`）

```js
folium.registries.stageLayers.register({ id: 'video', slot: 'player.stage.back', interactive: false, mount });
```

| slot | 位置 |
| --- | --- |
| `player.stage.back` | 背景之上、歌詞之下 |
| `player.stage.front` | 歌詞之上、播放器控制元件之下 |
| `app.overlay` | 整個應用最上層 |

只在真實播放頁渲染（預覽、OBS、匯出窗口裡沒有）。預設**不攔截指標**：要點選的元素自己設 `pointer-events: auto`；
`interactive: true` 則整層接管指標。ctx 同 visualizer 的 `FoliumStageContext`。

### settingsSections

```js
const section = folium.registries.settingsSections.register({ id: 'prefs', label: {…}, description: {…}, settings: [...] });
section.settings.get();           // 當前值（已合併預設值）
section.settings.onChange(fn);    // 值變化時回撥
```

顯示在模組面板裡：展開該模組即可看到，位於它的命令卡片上方。匯出窗口裡同樣可用（只讀值）。

#### 金鑰欄位（secret，1.7）

使用者要填自己的 API 金鑰、令牌這類東西時，用 `type: 'secret'`，不要用 `text`，也不要用 `settingsPanel` 自繪再存進 `folium.storage`：
`text` 的值和其它設定值存在同一張表裡，隨視覺配置匯出、交給匯出視窗，設定頁也是明文顯示。

```js
const section = folium.registries.settingsSections.register({
  id: 'service', label: { 'zh-TW': '服務', en: 'Service' },
  settings: [
    { key: 'apiKey', type: 'secret', label: { 'zh-TW': 'API 金鑰', en: 'API key' }, placeholder: 'sk-…' },
    { key: 'model', type: 'text', label: { en: 'Model' }, defaultValue: 'default' },
  ],
});
section.settings.get();                    // { model: 'default' }：沒有 apiKey
const key = await folium.secrets.get('apiKey');   // 字串，沒填時是 null
folium.secrets.subscribe((changedKey) => { /* 只給 key，不給值 */ });
```

- **只能用在設定分割槽裡。** visualizer / background 的設定、tunings、命令引數裡的 `secret` 欄位按未知型別丟棄，「設定 → 模組」裡這個模組那一行寫明原因。
- **表單**：密碼輸入框，儲存後不再顯示值，只顯示「已設定 / 未設定」和「清除」；宿主從不把存著的值取回窗口裡畫。
  「恢復預設」不動金鑰，分割槽裡只有 `secret` 欄位（又沒有 `settingsPanel`）時不顯示這個按鈕。`secret` 字段的 `defaultValue` 被忽略。
- **值不是分割槽設定值的一部分**：`settings.get()` 裡沒有它，`settings.set` 忽略它，它不進視覺配置的匯入匯出、匯出視窗和日誌。
  匯入的視覺配置裡帶了同名欄位時直接忽略。欄位原來是 `text`、改成 `secret` 之後，表裡存著的舊值被刪掉，不會搬進金鑰儲存：它可能已經隨配置匯出過，讓使用者重新填一次。
- **讀寫**：client 用 `folium.secrets`，main 入口用 `api.secrets`，兩邊和設定表單是同一份，只能讀寫本模組自己的，不需要許可權。
  - `get(key)` 給值或 `null`（沒填，或系統的憑據儲存暫時解不開）；`has(key)` 只說有沒有；`set(key, value)` 存，`null` 或空串清除；
    值必須是字串，最長 8 KB（UTF-8），超了拒絕為 `secret-too-large:8192`。
  - `subscribe(listener)` 在任何一方（設定表單、client、main 入口）存或清除之後呼叫，引數只有 key；模組停掉時宿主替您取消。
  - key 必須是本模組某個設定分割槽裡宣告為 `secret` 的，否則拒絕為 `secret-undeclared:<key>`。宿主是在 client 登記分割槽時才知道這些 key 的，
    而每次啟動 Folia，main 入口都比 client 先啟動：client 登記之前，存著值的 key 照常讀寫，沒有值的 key `get` 給 `null`、`has` 給 `false`，
    `set` 它拒絕為 `secret-undeclared:<key>`（等 client 登記之後再寫）。同一次執行裡過載模組不受影響，宿主還記得這些 key。
  - 匯出窗口裡 `get` / `has` / `set` 拒絕為 `secrets-unavailable-in-export-context`，`subscribe` 從不呼叫。
- **存在哪**：主程序用系統的憑據儲存加密（Windows 的 DPAPI、macOS 的鑰匙串、Linux 的 libsecret 或 kwallet），只有密文寫進
  `<userData>/mods-data/<id>/secrets.json`（在 `api.storage.paths.data` 之外，算進模組面板的「資料」佔用）。
  系統沒有可用的憑據儲存（Linux 退回 `basic_text`）時只放記憶體，本次執行有效，表單會提示重啟後要重新填；這時不會明文寫盤。
- **兼容**：Folium 1.6 的宿主不認識 `secret`，會丟掉這個欄位；分割槽丟完欄位一個不剩時 `register` 拋錯。宣告之前先檢查 `folium.host.folium.minor >= 7`。

### commands

```js
folium.registries.commands.register({ id: 'toggle', label: {…}, description: {…}, keywords: ['…'], params: [...], run: async ({ values }) => result });
```

出現在模組面板（帶參數列單）與命令面板：無引數的命令直接執行；有引數的開啟表單。`run` 在渲染端執行，
需要 Node 的工作請經 `folium.rpc` 交給 main。返回值會作為結果摘要顯示（字串、`{ outputPath }` 或 `{ message }`）。

#### 系統級全域性快捷鍵（globalShortcut，1.7）

```js
folium.registries.commands.register({
  id: 'ping', label: { en: 'Ping main entry', 'zh-TW': '讓 main 入口回一聲' },
  globalShortcut: true,
  run: async () => { const reply = await folium.rpc.call('ping'); folium.ui.toast(String(reply)); },
});
```

標了 `globalShortcut: true` 的命令會出現在桌面版「設定 → 快捷操作 → 全域性快捷鍵」每個槽位的命令下拉框裡，排在宿主的播放命令後面，
名字前面帶模組名。鍵由使用者自己按出來：修飾鍵（Ctrl、Alt、Shift、Win/Command）自選，再加一個字母、數字、功能鍵、
空格、方向鍵，或者退格、刪除這類單鍵，共 5 個槽位；只有一個修飾鍵、只按 Shift、會打出字元或選中文字的組合、Win/Command 少於三個修飾鍵的組合和系統自己留著的組合（Alt+F4、Ctrl+Alt+F1 等）當場拒絕，重複組合、被別的程式佔用的組合都按宿主的規則在設定裡顯示。
模組看不到也選不了鍵，所以不需要許可權，也不在確認窗口裡申報：使用者綁鍵這一步就是同意。

- 只對沒有 `params` 的命令有效（按一下鍵填不了表單）；帶引數的命令宿主忽略這個標記，在控制台提醒一次。
- 按下時執行 `run`，`values` 是空物件；結果不顯示，需要意見回饋時自己用 `folium.ui.toast`。`run` 拋錯或 reject 記進模組面板裡這個模組的故障記錄，不彈窗。
- Folia 在後臺時也會觸發，所以只放不看視窗也說得通的動作。
- 模組停用、解除安裝或還在啟動時，繫結保留但鍵不註冊，設定行顯示「模組未啟用」；命令重新登記後自動恢復，不用重綁。
  模組執行著卻不再提供這條命令（改了 id、去掉標記、加了引數）時，設定行顯示「模組現在沒有提供這條命令」。
- 原生 Wayland 下暫不提供：那裡由桌面環境的快捷鍵門戶（portal）接管，宿主交過去的是固定的播放命令整表，設定頁不列模組命令。
- 不要在 main 入口 `require('electron').globalShortcut` 自己註冊熱鍵：會繞開上面這些規則，在 Windows 上獨佔別的程式的組合鍵，
  還可能先佔走宿主自己的鍵；`globalShortcut.unregisterAll()` 會把宿主的鍵一起清掉。媒體鍵歸宿主的 Media Session，不要搶。

### playerPanelTabs

`mount(container, ctx: FoliumPanelContext)`；標題取 `label`。`folium.ui.openPlayerPanel('<id>')`
可以直接開啟它。模組停用時若正開著它，面板回到封面頁。

1.9 起可以用 `icon` 給標籤指定圖示，寫 lucide 圖示名，和 `folium.ui.icon` 用的是同一套名字（例如 `'message-circle'`）。
面板窄到放不下文字時，沒選中的標籤只顯示圖示，幾個模組的標籤靠它區分。不寫 `icon`、或者寫了宿主這版 lucide 裡沒有的名字，
標籤用拼圖圖示，不報錯；舊宿主忽略這個欄位。

```js
folium.registries.playerPanelTabs.register({
  id: 'comments',
  label: { 'zh-TW': '評論', en: 'Comments' },
  icon: 'message-circle',
  order: 120,
  mount(container, ctx) { /* … */ },
});
```

### homeTabs

```js
folium.registries.homeTabs.register({
  id: 'console',
  label: { 'zh-TW': '播放控制台', en: 'Playback console' },
  order: 300,
  mount(container, ctx) { /* … */ return () => { /* 離開頁面時清理 */ }; },
});
folium.ui.openHomeTab('console');
```

- 入口接在 Grid 與 Bravais 首頁導航的原生頁籤後面，原生頁籤的順序不變；模組頁面之間按 `order`（缺省 500）排，同值按 id。
  TUI 首頁沒有入口，但 `openHomeTab` 開啟的頁面同樣會蓋在它上面。
- 選中後宿主蓋上一整頁：頂部是宿主的頁頭（返回按鈕、原生頁籤和模組頁籤），下面是模組的容器，在 ShadowRoot 里、大小确定。
  頁頭讓出自繪標題欄的 32px 拖拽區，整塊可點。原生首頁保持掛載但不可互動，返回後頁籤和狀態都還在。
  頁面開著時主動開啟集合（搜尋結果、播放頁面板裡點專輯或歌手等）會先關閉頁面。
- `ctx` 與 playerPanelTabs 相同（[`FoliumPanelContext`](../docs/folium/api.md#foliumpanelcontext)）；換介面語言時以新的 `ctx.locale` 重新掛載。
- 離開頁面時呼叫 mount 返回的清理函式。首頁整個藏起（切到播放頁）時頁面也解除安裝，回到首頁時它仍開著，重新掛載。
  登出顯示中的入口、停用模組，都會立刻回到原生首頁。
- `openHomeTab(id)` 先切到首頁再開啟頁面，只接受本模組已註冊的本地 id，否則拋 `home-tab-not-registered:<id>`。
  匯出窗口裡註冊是空操作，`openHomeTab` 拋 `ui-unavailable-in-export-context`。
- 頁面開著時，頁面裡的按鍵不會觸發宿主的全域性快捷鍵（直接輸入搜尋、切頁籤等），只有 Ctrl+K（macOS 為 Cmd+K）放行給命令面板；
  Bravais 下的 F6 / Shift+F6 由宿主接著切換首頁頁籤。開啟頁面時不搶設定、命令面板等視窗的焦點。
  鍵盤焦點的細節（Tab 繞回、F6、焦點歸還）見 [首頁頁面](../docs/folium/home-tabs.md)。

### progressButtons 與 progressLayers

兩者共用 `FoliumProgressContext`：`playbackTime`（播放時鐘，`seek` 收的就是這個時間）和 `onPlaybackTime(cb)`、`getDuration()`、
`timeToRatio(t)`、`seek(t)`、`getColors()`（宿主進度條的顏色）、`onChange()`（時長或顏色變化）。三處進度條（懸浮控制元件兩處、Lattice）
都渲染同一個宿主元件，所以擴充套件會同時出現在三處。

- `progressButtons`：`slot` 為 `progress.leading` 或 `progress.trailing`，容器按內容大小排布。
  `hideWhenCollapsed: true` 讓按鈕不出現在收起狀態的懸浮膠囊裡，只在展開的膠囊和 Lattice 顯示；
  收起的膠囊很窄，按鈕多了會把進度條擠短。
- `progressLayers`：容器鋪滿軌道且**不攔截指標**，拖動進度照常可用；標記等需要點選的元素自己設 `pointer-events: auto`。
- 兩者容器裡的點選由宿主攔在容器內，不會冒泡到外層（懸浮控制元件的膠囊點選會跳到播放頁），模組不需要自己 `stopPropagation()`。

### styles 與公開 part

```js
folium.registries.styles.register({ id: 'look', css: '[data-folium-part="progress.fill"] { background: linear-gradient(90deg, #8b5cf6, #22c55e); }' });
```

CSS 放進 `@layer folium-mods`（在 Tailwind 各層之後宣告），不用 `!important` 就能覆蓋宿主樣式；模組撤下時樣式同時撤下。
**穩定的目標只有公開 part**；宿主元素上的其它 class 與結構都不是 API。

| part | 元素 |
| --- | --- |
| `progress.root` | 整條進度條（顏色變數 `--folium-progress-fill / -track / -text` 定義在這裡） |
| `progress.track` | 軌道 |
| `progress.fill` | 已播放部分 |
| `progress.thumb` | 滑塊（預設 `opacity: 0`，樣式裡設為可見即出現） |
| `progress.time` / `progress.duration` | 當前時間 / 總時長 |

**公開變數**：`--folium-player-bar-extra`（長度，預設 `0px`）把懸浮膠囊加寬這麼多，展開和收起兩種狀態都生效，
超出視口時截止。用來補回在進度條兩側加按鈕後被壓短的軌道：
`folium.registries.styles.register({ id: 'wider', css: ':root { --folium-player-bar-extra: 56px; }' })`。
這個變數只有一個值，幾個模組同時設定時後註冊的生效。

窗口窄于 960 px 時膠囊進緊湊檔（`<html data-bottom-layout="compact">`）：最寬 520 px 再加這個變數，兩側至少留 12 px；
收起時左半邊是歌曲的封面和歌名，進度條是歌名下的細條（不顯示時間，`hideWhenCollapsed` 的按鈕照樣不出），
歌曲卡片設成限時或不顯示時換回帶時間的那條；展開後是完整的進度行。面板按鈕掛在膠囊右端，`player.layout` 里
它們仍是各自的障礙物。

## 事件

`folium.events.on(type, handler, { priority })`，優先順序 `highest / high / normal / low / lowest`，同級按註冊順序。
每個處理器單獨隔離錯誤；同步處理器超過 16ms 會記警告。

**通知**（只讀、凍結、事後發出）：

| 事件 | 載荷 |
| --- | --- |
| `playback.songChanged` | `{ song }` |
| `playback.stateChanged` | `{ state: 'playing' \| 'paused' \| 'stopped' }` |
| `playback.seeked` | `{ position }` |
| `lyrics.loaded` | `{ song, lines }` |
| `app.viewChanged` | `{ view }` |
| `visualizer.modeChanged` | `{ mode, origin }`，每次切換髮一次；`origin` 是 1.8 加的，說是誰換的（`user` / `mod`）。見 [folium.visualizer](#foliumvisualizer18) |
| `theme.changed` | `{ theme }` |
| `theme.overrideChanged` | 1.10。`{ override, origin }`：屏幕上是谁的主题变了，或 `apply` 能不能改它变了；`origin` 说是谁（`user` / `mod` / `host`），同一任务合成一次。见 [folium.theme](#foliumtheme110) |
| `playback.likeChanged` | `{ liked }`，`getState().liked` 变了（喜爱、取消喜爱，或换到喜爱状态不同的歌） |
| `playback.volumeChanged` | `{ volume, muted }`，音量或静音开关变了，不论是谁改的；`volume` 在 0–1 |
| `playback.loopModeChanged` | `{ mode }`：`'off'`、`'all'`（列表循环）或 `'one'`（单曲循环） |
| `playback.queueChanged` | `{ length, currentIndex, version, byThisMod }`，队列变了或显示中的歌在队列里换了位置；只是轮廓，歌曲用 `playback.getQueue()` 读。同一个任务里的多次变化合成一次，不按载荷去重（打乱后长度和位置可能都没变）。1.7 起多出 `version`（队列版本，和 `getQueue()` 的一样）与 `byThisMod`（只在本模组 `replaceQueue` 排出的那一个事件里为 `true`，见 [replaceQueue](#服务)）；automix 过渡结束时也发一次 |
| `playback.failed` | `{ song, reason, phase, willAutoSkip }`，一首歌放不了，见下 |
| `account.changed` | 1.7。`FoliumAccountState`（`{ providerId, status, user, accountKey }`），某个在线音源有人登录、退出或换了号，见 [folium.account](#foliumaccount17) |
| `equalizer.changed` | 1.7。`{ state, origin }`：均衡器变了（开关、模式、增益、`hostPlaysAudio`、`writable`），`origin` 说是谁改的（`user` / `command` / `mod` / `host`），同一任务合成一次。见 [folium.equalizer](#foliumequalizer17) |
| `visualizer.renderQualityChanged` | 1.8。`{ quality, origin }`：歌词画布的全局分辨率或抗锯齿变了，`origin` 说是谁改的（`user` / `mod`），同一任务合成一次。见 [folium.visualizer](#foliumvisualizer18) |
| `visualizer.tuningChanged` | 1.8。`{ mode, tuning, origin }`：某个内置模式对模组开放的样式参数变了，同一任务每个模式合成一次。见 [folium.visualizer](#foliumvisualizer18) |
| `visualizer.beatEffectsChanged` | 1.8。`{ state, origin }`：智能动感效果或智能动感模式开关变了，同一任务合成一次。见 [folium.visualizer](#foliumvisualizer18) |
| `visualizer.backgroundChanged` | 1.9。`{ background, origin }`：背景类型变了，同一任务合成一次。见[背景类型与动画强度](#背景类型与动画强度19) |
| `visualizer.animationIntensityChanged` | 1.9。`{ intensity, origin }`：动画强度变了。见[背景类型与动画强度](#背景类型与动画强度19) |
| `visualizer.sceneChanged` | 2.5。`{ scene, origin }`：播放页场景变了（`null` 是普通播放页），同一任务合成一次。见[场景](#场景25) |

**`playback.failed`**只在使用者看得見「這首歌放不了」時報一次：

- 宿主自己的自動重試（網路錯誤、超時之後的幾次重試）都失敗了才報，中間幾次不報。恢復上次播放時有備用源靜默接管的，不報。
  點歌或恢復還在載入時使用者又點了別的歌的，前一首的失敗不提示也不報。
- `song` 是放不了的那首（`play` 時是點的那首，其餘是當前歌曲），不知道是哪首時為 `null`。
- `phase` 說的是在哪一步失敗：
  - `play`：點歌時宿主拿不到能播放的音源（需要登入或會員、已下架、取不到播放地址、本地檔案找不到等）。
  - `restore`：啟動時恢復上次的播放，同樣是拿不到音源。
  - `mid-playback`：播放器在媒體本身上出錯（載入不下來、解不了碼或中途斷流）。媒體出錯一律算這一類，所以剛點的或剛恢復的歌
    還沒出聲就出錯，報的也是 `mid-playback`，不是 `play`。
- `reason` 是粗分的五類，宿主自己的原因碼不是 API：
  - `auth`：需要登入，或登入已過期。
  - `restricted`：需要會員、需要購買、當前帳號沒有播放許可權、只能試聽，或所在地區不能播放。
  - `taken-down`：歌曲已下架。
  - `network`：網路錯誤、超時、服務暫時不可用或請求太頻繁。
  - `unknown`：其它原因，或這條失敗路徑沒有原因碼（本地檔案、Navidrome、播放器本身的媒體錯誤）。
- `willAutoSkip` 只代表事件發出那一刻宿主的打算：宿主正在倒計時跳過這首（按它的策略，或使用者打開了「無法播放時自動跳過」），
  這時模組不要自己調 `next()`。使用者可能在倒計時裡點「取消」，所以它為真也不保證真的跳了：取消後宿主按這個原因原本的方式處理
  （例如停播並給出「重試 / 跳過」），不會再報第二次。`restore` 階段總是 `false`。
- 只在主視窗發出，匯出視窗不發。

**鉤子**（同一個事件物件依次經過每個處理器，處理器可以改它）：

| 鉤子 | 說明 |
| --- | --- |
| `lyrics.transform`（同步） | 新歌詞進入播放頁之前。給 `event.lines` 賦新陣列即可改寫；**原樣保留的行物件**保留宿主的全部資料，新建或修改的行按 `FoliumLine` 的欄位逐個校驗後重建：`renderHints` 一律由宿主按新時間重算，不採用處理器給的值；和 `fullText` 拼不回去的 `wordSegments` 被丟棄。輸入總是未改寫的歌詞，不會疊加到自己的輸出上：宿主重建已顯示的歌詞（例如分詞更新）時從未改寫的版本重新跑一遍，處理器不需要冪等 |
| `playback.beforePlay`（非同步） | 任何歌曲開始播放之前。`event.cancel()` 取消；`event.replaceWith(song)` 換歌（song 必須帶宿主給的 `ref`）。單個處理器超過 1.5s 被跳過。automix 過渡自動切到的下一首不經過它：過渡按固定時間表提前數秒啟動下一首，不能等處理器 |
| `omni.lyricsResolved` / `omni.audioSourceResolved`（非同步，**實驗**，需 `omni.hooks`） | Omni 拿到線上歌曲的歌詞 / 音訊地址之後，可改寫行或給 `event.url` 賦新地址 |

## 服務

**`folium.playback`**：`getState()` 返回 `{ song, state, position, duration, liked, canLike }`；`play / pause / toggle / seek / seekToLyricTime / next / previous`、
`playSong(song)`、`enqueue(song)`、`shuffleQueue()`、`toggleLike()` 需要 `playback.control`。歌曲 DTO 帶不透明的 `ref`，宿主靠它找回真正的歌曲。

- `enqueue(song)` 和宿主自己的「加入佇列」一樣，按使用者的「加入佇列方式」設定加（下一首或最後）：已經在佇列裡的歌挪過去、不加第二遍，
  正在放的歌和平臺標了不可用的歌不加，提示由宿主給出。`ref` 不認識時返回 `false`，其余返回 `true`（佇列沒變也是）。
- `shuffleQueue()` 打亂播放佇列，當前歌曲留在最前；私人 FM、佇列只有一首、外部 Stage 播放時不動，返回 `false`。
- `toggleLike()` 喜愛或取消喜愛正在顯示的歌，和宿主的喜愛按鈕相同，結果提示也由宿主給出；`canLike` 為 `false` 時
  （沒有歌、來源不支援、Stage 播放、播放控制被停用）不動，返回 `false`。`liked` 的變化見 `playback.likeChanged` 事件。

- `seek(seconds)` 跳到**播放時間**；`seekToLyricTime(seconds)` 跳到**歌詞時間**，也就是內建模式點選歌詞行的行為：
  傳 `line.startTime` 即可，宿主負責換算歌詞偏移、處理只有歌詞的舞臺源，播放控制被停用時忽略。歌詞有偏移時
  `seek(line.startTime)` 會跳偏，所以點歌詞跳轉一律用 `seekToLyricTime`。visualizer 容器本身接收指標事件，
  在自己的元素上監聽點選即可；在預覽裡（`ctx.isPreview`）不要觸發跳轉。

1.5 補全了音量、迴圈模式和播放佇列。讀取不需要許可權（和 `getState` 一樣只要求在主視窗），寫入需要 `playback.control`；1.7 的 `replaceQueue` 需要 `playback.queue`：

- `getVolume()` 返回 `{ volume, muted }`，`volume` 在 0–1，靜音開關獨立於音量。`setVolume(volume)` 夾到 0–1，和宿主的音量滑塊一樣，
  不動靜音開關；每次呼叫都會儲存，所以只設最終值，不要拿它做漸變。`setMuted(muted)` 是設值而不是切換，兩邊同時操作不會互相抵消。
  引數不是有限數 / 布林值時拋錯。
- `getLoopMode()` / `setLoopMode(mode)`：`'off' | 'all' | 'one'`。設成新值時宿主像點自己的迴圈按鈕一樣彈提示；設成當前值什麼都不做；
  未知值拋錯。外部 Stage 播放時也能設，迴圈模式是持久的偏好。
- `getQueue({ offset, limit })` 返回佇列的一頁 `{ items, length, currentIndex, kind, version }`：
  - `items` 是 `{ song, index }[]`，`index` 是在整個佇列裡的位置，`version` 一變就過期（見 `playback.queueChanged`）。
  - `length` 是整個佇列的長度；`currentIndex` 是顯示中的歌在佇列裡第一次出現的位置，不在佇列裡時為 -1。
  - `kind`：`queue`；`fm`（私人 FM，佇列是當前這一批）；`stage`（外部 Stage 播放，佇列與正在播放的內容無關）。
  - `limit` 缺省 500，也最多 500，最少 1；不傳 `offset` 時這一頁以顯示中的歌為中心（不在佇列裡時從頭取），傳了就夾到 `[0, length]`。
    給了卻不是有限數的 `offset` / `limit` 拋錯，小數向下取整。
  - 歌曲的 `ref` 和其它歌曲 DTO 共用一個 5,000 條的池，最久沒被交出去的先失效：剛讀到的這一頁裡每個 `ref` 都有效。
    所以只讀要顯示的那幾頁，不要一次讀完整個佇列。
  - 1.7：`version` 是佇列的版本。字串相同，就是同樣的歌、同樣的順序、同樣的 `kind`；只是顯示中的歌換了位置時不變。它不透明、只在本次
    會話有效：交給 `replaceQueue`，不要存起來。真要讀完一個長佇列，就在 `version` 不變的前提下翻頁；某一頁的 `version` 變了，說明佇列變了，從頭再讀。
- `playQueueItem(index, expectedRef?)` 播放佇列裡的第 `index` 項，播放和跳轉與在宿主佇列面板裡點它相同；沒播成時，失敗提示裡的
  “重試”和“跳過”按按下那一刻的佇列走。私人 FM 下宿主面板不列佇列，用它點播不退出 FM。
  給了 `expectedRef` 時，那個位置已經不是這首歌（兩次呼叫之間佇列變了）就不動、返回 `false`；比較的是同一首歌，宿主開播時把佇列項
  換成等值副本，之前拿到的 `ref` 照樣認得。越界、外部 Stage 播放、`ref` 已失效時也返回 `false`。`index` 不是整數、沒有 `playback.control`
  時返回的 Promise 被拒絕。

**`replaceQueue(songs, { expectedVersion })`**（1.7，需要 `playback.queue`，不需要 `playback.control`）一次換掉整個播放佇列，給一起聽、
跨裝置恢復這類要讓本機佇列「等於一份給定列表」的模組用：

- **條件提交**：`expectedVersion` 必填，是您最後讀到的 `getQueue()` 那一頁或 `playback.queueChanged` 事件里的 `version`。佇列已經不是那個版本就
  什麼都不動，答 `stale-version`。想盲寫也得先讀一次 `getQueue().version`，預設的路徑是安全的。
- **全有或全無**：校驗和寫入在宿主的同一個同步塊裡，要麼整個換掉，要麼一點不變，中間不會插進別的寫入。返回的 Promise 目前立即兌現。
- **不切歌**：正在放的歌接着放，播放 / 暫停不變。它不在新佇列裡時 `currentIndex` 是 -1，下一首（包括播完自動下一首）從新佇列第一首開始，
  和使用者在面板裡刪掉正在放的那首一樣；這時從這首到第一首是普通切歌，沒有 automix 過渡，也沒有預取。這首歌之後被重試（失敗提示裡的「重試」）
  或被宿主過載（本地歌換了歌詞）時，宿主可能把它放回隊首，這會以 `byThisMod: false` 的 `queueChanged` 到達。
- **原樣放進去**：順序照給的；同一首給兩次就是兩次（宿主按第一次出現的位置找當前歌）；平臺標了不可用的歌也留著，輪到它時宿主照常處理；
  不受使用者「加入佇列方式」影響。
- **結束私人 FM**：和「播放一個列表」一樣，替換後 `kind` 是 `queue`。不在 FM 裡、和現在的佇列同歌同序時什麼都不做，答 `replaced` 和原來的版本。
  空陣列清空佇列。
- **上限 5,000 首**，等于 ref 池的大小（見 `getQueue`）：每個 `ref` 都得還認得，所以替換之前現取。`getQueue` 一頁最多 500，讀完 5,000 首的佇列
  要在同一個 `version` 下翻 10 頁，而佇列、別的模組和 `folium.omni` 都在用這個池，`ref` 會被擠掉；映象當前歌附近的一個視窗，比映象一整張很長的
  佇列穩。
- **拒絕靠返回值**：`{ status: 'refused', reason, version, index, retryAfterMs }`，`version` 是此刻的版本，`index` 只有歌曲那兩種原因有，
  `retryAfterMs` 只有 `rate-limited` 有，其餘為 `null`。按下表從上到下檢查，第一條成立的就是原因；歌曲從 `songs[0]` 往后查，第一首不行的
  那首說了算（下標優先：`songs[0]` 是 Stage 的歌、`songs[3]` 的 `ref` 過期，答 `not-queueable`、`index: 0`）。以后的 minor 可能新增原因，
  不認識的按 `transition` 處理。

| 原因 | 什麼時候 | 模組該怎麼辦 |
| --- | --- | --- |
| `stage` | 外部 Stage 播放占着播放器 | 等一個 `queueChanged`，`getQueue().kind` 不再是 `stage` 時再試 |
| `transition` | automix 過渡中（幾秒，很少超過半分鐘） | 等 `queueChanged` 再試：過渡結束時宿主一定發一個；過渡中途也可能來一個（下一首落進佇列），那時再試可能又答 `transition`，接着等 |
| `stale-version` | 佇列已經不是 `expectedVersion` 那一個（使用者、宿主或別的模組改了它） | 重讀、重新決定；不要拿新版本直接盲寫 |
| `stale-ref` | `songs[index]` 的 `ref` 已經認不出 | 重新取那首歌的 DTO |
| `not-queueable` | `songs[index]` 不能進播放佇列（外部 Stage 的歌） | 去掉它 |
| `rate-limited` | 本模組上一次替換不到 1 秒 | `retryAfterMs` 之后用最新的列表再提交 |

- **呼叫寫錯才拒絕 Promise**：`songs` 不是陣列或超過 5,000 首、某一項不是宿主給的歌曲 DTO（沒有 `ref`，或者是 `folium.omni` 的專輯 / 歌手 DTO、
  自己拼的物件）、沒給 `expectedVersion` 字串，都拒絕 `TypeError('invalid-arguments: …')`，不帶 `code`；傳錯了種類重讀也修不好，所以不算 `stale-ref`。
  沒宣告 `playback.queue` 拒絕 `permission-denied:playback.queue`（聲明瞭 `playback.control` 也一樣），匯出窗口裡拒絕
  `playback-unavailable-in-export-context`。
- **提示與撤銷**：替換後宿主的提示條寫明是哪個模組換的，帶「撤銷」按鈕；提示條一次只有一條、會被別的提示頂掉，所以命令面板裡另有「撤銷模組替換的
  佇列」。在佇列再被改動之前都能撤銷；同一個模組連續替換，撤銷回到它第一次替換之前使用者的佇列，私人 FM 也一起還回去（顯示的歌還是當時那首的話）。
  撤銷以 `byThisMod: false` 的 `queueChanged` 到達。替換和宿主自己的編輯一樣，存進上次播放的記錄。
- **防回聲**：`queueChanged` 的 `byThisMod` 只在本模組這次 `replaceQueue` 排出的那一個事件裡為 `true`，而且要您在替換的那一刻就在聽；別的模組、
  使用者的改動（包括撤銷）、只是顯示的歌換了位置，都是 `false`。同步模組靠它不把自己的替換當成使用者的改動再廣播出去。
- **能力探測與 1.6**：`folium.host.folium.minor >= 7 && typeof folium.playback.replaceQueue === 'function'`。1.6 的宿主沒有這個方法，而且聲明瞭
  `playback.queue` 的清單在 1.6 上整份被拒、模組根本不載入：要相容 1.6 的模組不能宣告它。main 入口沒有 `replaceQueue`，用 `api.rpc.send` 讓
  client 去調，再 `folium.rpc.call` 把結果交回（結果是純資料）。

一個同步模組的骨架（讀 → 計算 → 提交 → 按原因重試），`resolve`、`broadcast` 和收到別的裝置佇列的 `onRemoteQueue` 是模組自己的。
`version` 在做決定的那一刻讀（收到遠端佇列時、或者重試時的那個 `queueChanged`），**在 `await resolve` 之前**：之後誰改了佇列，
提交都答 `stale-version`，不會被悄悄蓋掉。先 `await` 再讀版本，讀到的永遠是此刻的版本，條件提交就成了盲寫。

```js
let waiting = null;
// `version`：決定這次替換時讀到的佇列版本，重試同一個決定時沿用它
const sync = async (wanted, version) => {
  const songs = await resolve(wanted);            // 例如 folium.omni.resolveSongs，換成宿主的歌曲 DTO（要等網路）
  const result = await folium.playback.replaceQueue(songs, { expectedVersion: version });
  if (result.status === 'replaced') return;
  if (result.reason === 'rate-limited') setTimeout(() => sync(wanted, version), result.retryAfterMs);
  else if (result.reason === 'stale-ref') void sync(wanted, version);  // 重新取歌，還是同一個決定
  else if (result.reason === 'not-queueable') { /* songs[result.index] 放不進佇列：去掉它再提交 */ }
  else if (result.reason === 'stale-version') { /* 決定之後有人改了佇列（也可能在 resolve 期間）：重新決定要不要覆蓋它 */ }
  else waiting = wanted;                           // stage、transition 和以后的新原因：等 queueChanged，每次被拒都接着等
};
onRemoteQueue((wanted) => sync(wanted, folium.playback.getQueue({ limit: 1 }).version));
folium.events.on('playback.queueChanged', (event) => {
  if (event.byThisMod) return;                     // 自己的替換，不再廣播
  if (waiting) {
    if (folium.playback.getQueue({ limit: 1 }).kind === 'stage') return;  // 還是 Stage 的佇列：接著等
    const wanted = waiting;
    waiting = null;
    void sync(wanted, event.version);              // 在這個事件上重新決定
    return;
  }
  broadcast(event.version);                        // 把本機的改動告訴別的裝置
});
```

**`folium.ui`**：

| 方法 | 說明 |
| --- | --- |
| `toast(message, { type, durationMs })` | 提示條 |
| `openPlayerPanel(tabId?)` | 開啟播放器面板，可指定本模組註冊的標籤 |
| `openHomeTab(tabId)` | 切到首頁並開啟本模組註冊的首頁頁面；沒註冊的 id 拋 `home-tab-not-registered:<id>`。見 [homeTabs](#hometabs) |
| `navigate('home' \| 'player')` | 頁面導航 |
| `openVolume()` | 開啟宿主的音量面板（命令面板裡的音量命令） |
| `back()` | 1.9。返回一層，和按一下 Esc 相同；宿主接了返回 `true`，沒有可返回的介面返回 `false`。見 [folium.ui.back](#foliumuiback19) |
| `pickFile({ accept: 'video' \| 'audio' \| 'image' \| 'any', persist })` | 原生選擇框；返回 `{ url, name, size }` 或 `null`。`url` 是本次會話有效的 `folia-mod://_files/...`，支持 Range，可直接做 `<video>` 的 src。`persist: true` 時宿主記住這次選擇，返回值多一個不透明的 `grantId` |
| `restoreFile(grantId)` | 把之前 `persist` 選中的檔案換成本次會話的新控制程式碼（含同一個 `grantId`）；授權不屬於本模組或檔案已不存在時返回 `null`，後者的授權隨即作廢。模組始終拿不到檔案路徑 |
| `releaseFile(grantId)` | 放棄授權；已經發出的 URL 本次會話內仍然有效 |
| `embed(container, url, { title, allow })` | 在容器裡建一個沙箱 iframe；origin 必須在 `embedOrigins` 里，需 `net.embed`。返回移除函式 |
| `icon(name, { size, strokeWidth, color })` | 宿主的 lucide 圖示，名字與 lucide.dev 一致（如 `play`、`skip-forward`）；非同步，得到一個新建的 `<svg>` 元素，歸模組所有，未知名字得到 `null`。預設 24px、描邊 2、顏色 `currentColor`（跟隨周圍文字）。匯出窗口裡也能用。宿主只承諾圖示名，圖形隨宿主的 lucide 版本更新 |

> 持久授權按模組 id 儲存（每個模組最多 32 條，超出時丟棄最舊的），要跨重啟使用就把 `grantId` 存進 `folium.storage`（需 `filesystem.data`）。

> 打包版從 `file://` 載入頁面，部分站點（例如 YouTube）會因為缺少 Referer 拒絕播放（YouTube 報錯 153），
> 頁面本身能載入。補 Referer 是後續改進。

**`folium.net.fetch(url, { method, headers, body, timeoutMs })`**：需 `net.fetch`；在主程序發出，只允許 http(s)，
超時預設 15s（最長 60s），響應體上限 5 MB；返回 `{ ok, status, statusText, headers, text(), json() }`。

### folium.account（1.7）

線上音源的登入狀態，不需要許可權。`getState(providerId?)` 返回凍結的 `FoliumAccountState`：

| 字段 | 說明 |
| --- | --- |
| `providerId` | 音源，即 Omni provider id（和 `FoliumSong.source` 同一套名字） |
| `status` | `signed-in`：有帳號登入；`signed-out`：沒人登入，或這個音源本來就沒有帳號（模組自己的音源）；`unknown`：宿主還不知道，比如啟動時還在問平臺，或者問不到 |
| `user` | `{ nickname, avatarUrl? }`，只有宿主自己也顯示的暱稱和頭像；沒登入時是 `null` |
| `accountKey` | 登入帳號的不透明鍵，沒登入時是 `null`。同一個帳號在這臺安裝上總是同一個鍵，重啟也不變；換一個帳號就是另一個鍵 |

- 不傳 `providerId` 讀宿主當前選中的音源；宿主不認識的 id 返回 `null`。狀態和宿主介面上顯示的一致：介面顯示著使用者的就是 `signed-in`。
- 不含使用者 id、cookie、token 和會員等級。`accountKey` 推不回使用者 id，用它給自己存的資料分帳號，換號後丟掉舊鍵下的資料。
- `account.changed` 事件的載荷就是新的狀態：登入、退出、換號時每個音源發一次，同一個任務裡的多次變化合成一次；只改暱稱或頭像不發，
  同一個任務裡退出又登回原帳號也不發。狀態從 `unknown` 定下來時也發（通常是啟動後不久宿主問完了平臺），這時可能還是原來那個帳號，
  丟資料前先比較 `accountKey`。宿主換了選中的音源不發這個事件（每個音源各自的狀態沒變），要跟著選中的音源走就在用的時候讀 `getState()`。
- 只在主視窗可用：匯出窗口裡 `getState` 拋 `account-unavailable-in-export-context`，`account.changed` 不發。Folium 1.6 的宿主沒有 `folium.account`，先檢查 `folium.host.folium.minor >= 7`。

### folium.omni（1.7）

經宿主的 Omni 只讀線上音源的公開資料：搜歌、按存下的 id 找回歌、讀歌詞、從一首歌走到它的專輯和歌手。拿到的歌帶宿主的 `ref`，
原樣交給 `folium.playback.playSong` / `enqueue`（這兩個要 `playback.control`）就能放、能入隊。`folium.omni` 本身不需要許可權，只在主視窗可用。

```js
export default function activate(folium) {
  // 1.6 的宿主沒有 folium.omni；匯出窗口裡它的每個方法都報錯。
  if (folium.host.folium.minor < 7 || folium.env.context !== 'main') return;
  const { omni } = folium;

  async function firstHit(query, signal) {
    const page = await omni.searchSongs(query, { limit: 20, signal });    // 當前選中的音源
    const song = page.items[0];
    if (!song) return null;
    const details = omni.describeSong(song);                              // 同步，不問平臺
    const lyrics = await omni.getLyrics(song, { signal });                // lines 和 lyrics.parse 的一樣
    const next = page.nextCursor && await omni.searchSongs(query, { cursor: page.nextCursor, signal });
    return { key: { source: song.source, id: song.id }, details, lyrics, next };   // 存 key，不存 ref
  }

  async function playSaved(key) {                                         // 下次啟動時
    const [resolution] = await omni.resolveSongs([key]);
    if (resolution.status === 'found') await folium.playback.playSong(resolution.song);
  }
}
```

| 方法 | 做什麼 | 問不問平臺 |
| --- | --- | --- |
| `listProviders()` | 本機的線上音源：id、名字、來自宿主還是模組、是不是當前選中的、配好了沒有、支援哪些方法（`supports`） | 同步，不問 |
| `searchSongs(query, { providerId, cursor, limit, signal })` | 在指定的音源、或宿主當前選中的音源搜歌，一頁一頁讀 | 每頁最多一次 |
| `resolveSongs(keys, { signal })` | 把存下的 `{ source, id }` 找回成宿主的歌，一次 1–50 個 | 按音源分組：能一次查多首的音源一批一次（網易雲一批 50 個，QQ 音樂一批 25 個），不能的每個鍵一次；可能用宿主最近讀到的回答，不問 |
| `describeSong(song)` | 時長、封面、可用性、平臺上的網頁地址 | 同步，不問 |
| `getLyrics(song, { signal })` | 平臺給的歌詞，宿主解析好的行 | 一次 |
| `getAlbum(song, { signal })` / `getArtists(song, { signal })` | 這首歌的專輯 / 歌手 | 最多一次（歌上帶著的不問） |
| `resolveCollection({ source, kind, id }, { signal })` | 按存下的鍵取專輯或歌手，帶平臺給的詳情 | 一次 |
| `getTracks(collection, { cursor, limit, signal })` | 專輯的曲目、歌手的歌，一頁一頁讀 | 每頁最多一次 |
| `getArtistAlbums(artist, { cursor, limit, signal })` | 歌手的專輯，一頁一頁讀 | 每頁最多一次 |

**命名**：說「歌或集合來自哪裡」的欄位叫 `source`（`FoliumSong.source`、`FoliumSongKey.source`、`FoliumCollection.source`、`FoliumCollectionKey.source`），
說「音源本身」的叫 `providerId`（`listProviders()` 每項的 `providerId`、`searchSongs` 的 `options.providerId`，和 `FoliumAccountState.providerId` 一樣）。
兩者是同一套 Omni provider id，值可以直接互用。音源資訊的型別叫 `FoliumOmniProviderInfo`；實驗接口裡模組自己定義音源用的 `FoliumOmniProviderDef` 是另一回事。

**以登入的帳號發請求**：請求以使用者在 Folia 登入這個平臺的帳號發出，帶著登入會話，和使用者自己在介面上搜歌、開啟專輯一樣。讀到的是公開的目錄資料，
但平臺的風控記在使用者的帳號上，請求太密還可能影響使用者自己播放。所以宿主給每個模組限了次數（見[額度與時限](#額度與時限)），又給每個
Folia 自帶的音源限了所有模組合計的次數：幾個模組同時大批解析，也不會把對一個平臺的請求翻成幾倍。`folium.omni` 不需要許可權，啟用確認視窗和
模組面板裡不會為它多寫一句，所以模組會這樣訪問平臺時，在模組說明（`description`）裡寫清楚。

#### 音源：listProviders

同步、不問平臺，按宿主的順序列出本機的線上音源，每項凍結：

| 字段 | 說明 |
| --- | --- |
| `providerId` | Omni provider id |
| `displayName` / `shortName` | 音源切換器上的全名 / 搜尋浮層來源按鈕上的短名 |
| `origin` | `host`：Folia 自帶；`mod`：模組用 `omni.providers` 註冊的，那個模組停用時就不在列表裡 |
| `selected` | 是不是宿主現在選中的音源（`searchSongs` 不傳 `providerId` 時搜它） |
| `configured` | 這個宿主裡沒配好時為 `false`；`true` 不保證請求一定成功 |
| `supports` | `{ search, resolve, lyrics, albums, artists }`：各方法能不能用在它上面，為 `false` 的那個方法以 `unsupported` 拒絕（不發請求） |

- 不含帳號、使用者和歌單：登入狀態讀 [folium.account](#foliumaccount17)。本地文件、Navidrome、外部 Stage 不是線上音源，不在列表裡。
- 以后的 minor 可能給 `supports` 加標誌，讀不到的按 `false` 處理。
- 音源只在模組註冊、登出自己的音源時增減，沒有變化事件：用的時候再讀一次。宿主換了選中的音源也不發事件，`selected` 同樣隨用隨讀。

#### 搜尋與翻頁

**`searchSongs(query, options)`**：

- `query` 去掉首尾空白后 1–200 個字元，否則以 `TypeError` 拒絕。
- `options.providerId` 指定音源；不傳就搜宿主現在選中的音源（沒有選中的線上音源時回 `unsupported`）。沒有這個音源，或者它的 `supports.search`
  為 `false` 時回 `unsupported`，不回空頁。
- 不傳 `providerId` 搜的，翻頁途中宿主換了選中的音源，下一頁回 `account-changed`：這一串結果屬於原來那個音源。要一直搜同一個音源就傳 `providerId`。
- 不傳 `cursor` 讀第一頁。`limit` 缺省 30、最多 50，小數向下取整，小於 1 按 1；給了卻不是有限數時以 `TypeError` 拒絕。

`searchSongs`、`getTracks`、`getArtistAlbums` 都回一頁 `{ items, nextCursor, total }`（凍結）：

- 把 `nextCursor` 原樣作為 `options.cursor` 傳回去讀下一頁；`null` 表示平臺說沒有了。游標是不透明的字串，只在這次執行裡有效。宿主只留最近用過的一批
  （所有模組共用），太久沒用的會失效，再用就回 `stale-ref`：這時不帶游標，從第一頁重來。
- 翻頁時其餘引數照第一頁傳：同一個 `query` 和 `providerId`，同一個專輯或歌手。專輯和歌手按 `source` + `kind` + `id` 認，不認是哪個 DTO：
  `ref` 失效後用鍵重新取到的、或者別處又讀到的同一張專輯，都能接著用這個游標。拿一個列表的游標去翻另一個列表，以
  `TypeError`（`invalid-arguments: cursor is for another list`）拒絕。
- **頁長在第一頁定下**：帶 `cursor` 時 `limit` 被忽略，後面每頁都按第一頁的頁長。`items` 不會多於這個數，但可能更少；平臺說還有、這一頁卻回了
  0 項時，照樣給一個空頁和下一個游標，宿主不替您接著追。
- 各平臺分頁的方式不一樣（例如網易雲的專輯曲目不管要多少都一次回整張，酷狗的專輯把頁長夾到 30，有的平臺按頁碼翻），所以模組拿不到 offset，也不要自己算。
  平臺一次多給的，宿主先留著，下一頁從裡面切，不再問平臺，也不計次數。
- `total` 是平臺說的整個列表的長度，沒說時是 `null`。

#### 按鍵找回歌：resolveSongs

**`resolveSongs(keys, options)`** 把存下來的 `{ source, id }`（就是歌曲 DTO 的 `source` 和 `id`）找回成宿主的歌：

- 一次 1–50 個鍵，每個鍵的 `source`、`id` 都是非空字串，否則以 `TypeError` 拒絕。按鍵的順序給回同樣多個結果；重複的鍵只問一次。
- 一個鍵查不到不會讓整個呼叫失敗：呼叫只在引數不對、匯出視窗和 `aborted` 時拒絕。每個鍵一種結果：

  | `status` | 意思 | 怎麼辦 |
  | --- | --- | --- |
  | `found` | `song` 是宿主的歌，帶新的 `ref`，可以交給 `playSong` / `enqueue` | |
  | `not-found` | 平臺回答了：沒有這首歌。平臺拒絕了請求、或者宿主還不能按這個 id 查，都不是它，是 `failed` | 告訴使用者；刪不刪由您定 |
  | `unsupported` | 這臺宿主現在查不了：沒有這個音源（它的模組沒啟用、別的 Folia 版本才有的音源）、不是線上音源（`local`、`navidrome`、`stage`），或者這個音源不能按 id 查歌（`supports.resolve` 為 `false`） | **鍵留著**：音源回來之後（模組重新啟用、換到裝了它的宿主）就又能查 |
  | `failed` | 沒拿到回答，`code` 說為什麼（見[錯誤碼](#omni-的錯誤碼)，永遠不是 `unsupported`） | 以後再試可能就好了 |

  以后的 minor 可能加新的 `status`，不認識的按 `failed` 處理。
- 宿主事先就知道查不了的鍵（沒有這個音源、不是線上音源、`supports.resolve` 為 `false`）直接回 `unsupported`，不發請求；平臺被問到之後說查不了的，
  同樣是 `unsupported`。能一次查多首的音源一批算一次（QQ 音樂 50 個鍵是兩批）；不能一次查多首的音源逐個鍵問，每個鍵算一次（見[額度與時限](#額度與時限)）：只解析馬上要顯示的那一段，
  不要一次把收藏全解析。中途超了額度，這個音源剩下的鍵回 `failed`（`code` 為 `rate-limited`），已經拿到的照常給。
- 宿主可能直接用最近讀到的回答（所有模組共用，「沒有這首」也記下），這時不問平臺、不計次數。某個音源換了登入的帳號，宿主就丟掉那個音源的這些回答。
- 解析只讀後設資料：不播放，不取音訊地址，不觸發 `omni.audioSourceResolved`。解析出來的歌和搜尋結果一樣帶著平臺的不可用標記，播放時宿主照常處理。
- **哪些歌解析不回來**：鍵只有 `source + id`，平臺掛在歌上的附加資料帶不過去。
  - 只在另一臺裝置上有的：本地檔案、Navidrome，或者這裡沒裝的模組音源（`unsupported`）。
  - 雲盤上傳：網易雲盤裡和曲庫匹配上的歌，id 就是曲庫的 id，解析回來是公開的那一版；沒匹配上的上傳 id 不在曲庫裡，回 `not-found`。
  - 酷狗的歌 id 是音訊的 hash：同一段音訊收在幾張專輯裡時（平臺靠 albumAudioId 區分），解析回來的是平臺按 hash 給的那一條，專輯可能不是存鍵時那張。
  - QQ 音樂：歌的 `id` 是數字 songid，平臺的播放鍵是 songmid（模組看不到）；宿主兩種都能解析，解析回來的 `id` 仍是數字 songid。

#### 歌曲詳情與歌詞

**`describeSong(song)`** 同步、不問平臺，只讀宿主手裡這首歌的資料，回凍結的 `{ durationMs, coverUrl, availability, pageUrl }`：

- 不是線上歌曲，或者它的 `ref` 已經失效時給 `null`；沒有 `ref` 的 DTO 拋 `TypeError`。
- `durationMs` 是毫秒，平臺沒給時長時為 `null`（有些平臺和模組音源在搜尋結果裡填 0，宿主當作不知道，不當成 0 秒）。`coverUrl` 是封面，
  `pageUrl` 是這首歌在平臺上的公開網頁，沒有時都是 `null`。
- `availability`：
  - `playable`：平臺沒標什麼。不保證放得了，例如網易雲需要會員的歌也算 `playable`；
  - `taken-down`：平台下架了；
  - `restricted`：平臺標了限制（會員、地區），放不放得了要放的時候才知道；
  - `unknown`：平臺沒說。

  它是平臺對當前登入的帳號說的，換個帳號可能不同。以後的 minor 可能加新值，不認識的按 `unknown` 處理。

**`getLyrics(song, options)`** 讀一首線上歌曲的歌詞：平臺給的原樣，宿主解析、標好副歌之後，任何模組改寫之前的那一份。

- 回凍結的 `{ lines, isWordByWord, isPureMusic }`：`lines`、`isWordByWord` 和 `folium.lyrics.parse` 給的一樣（`FoliumLine[]`）；`isPureMusic`
  是平臺標了純音樂。平臺沒有這首的歌詞時 `lines` 是空陣列。
- **不跑 `omni.lyricsResolved` 鉤子**：模組在自己的鉤子裡再讀歌詞就會調到自己，無限遞迴，還會把自己的請求位置永遠佔滿。所以讀到的不受任何模組影響；
  要使用者螢幕上那一份（含模組的改寫），用 `folium.lyrics.getLines()`。
- 副歌只在行的 `isChorus` 上（平臺標的，或者宿主按重複的行認出來的），沒有單獨的副歌區間。
- 不是線上歌曲，或者它的音源沒有歌詞（`supports.lyrics` 為 `false`）時回 `unsupported`。

#### 專輯與歌手

`FoliumCollection` 是一張專輯或一位歌手（凍結）：`kind`（`album` / `artist`）、`source`、`id`、`name`、`artist`（專輯的歌手用 ` / ` 連起來；歌手本身、
或者不知道時是 `''`）、`coverUrl`、`description`、`trackCount`（專輯）、`albumCount`（歌手）、`publishedAt`（專輯的發行時間，毫秒時間戳）、`ref`。
後面這幾個數和地址不知道時是 `null`。

- 自己存資料用 `source` + `kind` + `id`，`resolveCollection({ source, kind, id })` 能找回來。`ref` 只在這次執行裡有效（專輯和歌手另有一個池），
  失效后用到它的方法回 `stale-ref`，用鍵再取一次。
- `getAlbum(song)` / `getArtists(song)`：從一首線上歌曲走到它的專輯 / 歌手。給的是摘要：名字（專輯還有封面）取自歌曲，`trackCount`、`description` 等是 `null`，
  要詳情就拿它的鍵去 `resolveCollection`。沒有專輯時 `getAlbum` 給 `null`；`getArtists` 只給平臺能開啟的歌手，沒有時是空陣列。
  不是線上歌曲，或者音源的 `supports.albums` / `supports.artists` 為 `false` 時回 `unsupported`，不發請求。
- `resolveCollection(key)`：平臺沒有這張專輯或這位歌手時給 `null`（平臺回了一個沒有名字的空殼也算沒有）。有的平臺對不認識的 id 直接報錯，
  這時回 `unavailable` 或 `network`。平臺拒絕了這次請求（風控、本地服務連不上平臺、要登入）時同樣以錯誤碼拒絕，不給 `null`：`null` 才是「沒有」。
- `getTracks(collection)`：專輯的曲目，或歌手的歌（多數平臺按熱度排）。`limit` 缺省 50、最多 100，分頁同上。
- `getArtistAlbums(artist)`：歌手的專輯，分頁同 `getTracks`，只收歌手。
- 這兩個方法收到種類不對的 DTO（把專輯交給 `getArtistAlbums`，或者把歌曲交給它們）以 `TypeError` 拒絕；集合所在的音源不在了（它的模組停用了）時回 `unsupported`。
- 以后的 minor 可能加新的 `kind`，不認識的當作讀不了。

#### 額度與時限

宿主每替您問一次平臺，就算一次，記在這個模組的額度上：

- 和 `platform.raw` 共用一份額度，按模組 id 計、整個頁面只有一份：過載或停用後再啟用模組，不會重置這一分鐘的計數。
- 目前每分鐘 120 次：被接受時就算（排隊中的也算），超了立即以 `rate-limited` 拒絕，不排到下一分鐘。
- 同時最多 8 個：再多的按先來後到排隊，前面的回來了再發。
- 宿主還給每個 Folia 自帶的音源限了所有模組合計的次數和同時在途的個數：超了次數同樣回 `rate-limited`，超了個數排隊。宿主自己的請求不算在裡面。
- 模組提供的音源（`origin` 為 `mod`）的請求只算每分鐘的次數，不佔同時的位置，也不算進合計：模組 A 的音源在自己的 `search` 裡再調 `folium.omni` 時，
  外層佔著位置，內層也不會永遠等下去；每分鐘的上限兜住了無限遞迴。
- 不算次數的：`listProviders`、`describeSong`，翻頁時從宿主留著的項裡切出來的頁，以及 `resolveSongs` 用宿主最近讀到的回答時。
- 一次請求從發起算（排隊的時間也算）過了一段時間（目前 30 秒）還沒有回答，呼叫以 `network` 拒絕。
- `aborted`（您的 `signal` 中止了，或模組停了）只是丟掉回答：平臺那邊的請求可能還在跑，跑完之前照樣佔著位置。所以「發 8 個、全中止、馬上再發」，
  第 9 個要等前面的真正結束才發出；一個請求發出後一直不結束時，宿主過一陣（目前 2 分鐘）強制讓出它的位置。
- 開發者日誌裡每次失敗有一行 `[Folium:<模組 id>] omni.<方法> <音源 id>: <code>`，帶平臺原本的錯誤；超額拒絕也各有一行。

#### ref 與鍵

- 歌曲 DTO 的 `ref` 和佇列、事件裡的共用一個 5,000 條的池（見 `playback.getQueue`），最久沒被交出去的先失效：剛拿到的這一頁裡每個 `ref` 都有效。
  所以只讀要顯示的那幾頁。
- **`ref` 不是身份**：同一首歌從佇列裡讀到一次、從 `resolveSongs` 又讀到一次，`ref` 可能不同。判斷是不是同一首歌比 `source` 和 `id`，不比 `ref`。
- 要存下來的，歌存 `{ source, id }`，專輯和歌手存 `{ source, kind, id }`，下次啟動用 `resolveSongs` / `resolveCollection` 找回來。
- `ref` 失效後再用，非同步方法回 `stale-ref`，`describeSong` 給 `null`：重新搜，或者用鍵再解析一次。

#### omni 的錯誤碼

非同步方法以帶 `code` 的 Error 拒絕（`message` 就是 code）；`resolveSongs` 裡單個鍵的失敗放在那個結果的 `code` 上：

| code | 什麼時候 |
| --- | --- |
| `unsupported` | 音源不回答這個（`supports` 裡對應的標誌為 `false`），沒有這個音源，或者不是線上歌曲 |
| `unavailable` | 音源現在接不了請求：沒配好、它的服務沒在執行，或者它拒絕了 |
| `region-restricted` | 音源不回答這個地區的請求 |
| `not-signed-in` / `session-expired` | 平臺要登入：沒人登入 / 登入已過期 |
| `vip-required` | 只有會員能看 |
| `rate-limited` | 超了額度（見上），或者平臺自己說太頻繁 |
| `network` | 沒按時回答，或者平臺沒說原因的失敗（模組音源拋的錯也算這一類） |
| `account-changed` | 請求途中宿主換了選中的音源，或者這個音源換了登入的帳號，回答已丟棄 |
| `stale-ref` | DTO 的 `ref`，或者 `cursor`，已經失效：重新讀一次 |
| `aborted` | 呼叫的 `signal` 中止了，或者模組停了 |

以后的 minor 可能加新的 code，不認識的按 `network` 處理。另外兩種拒絕不帶 `code`：引數不對時是 `TypeError`，message 以 `invalid-arguments:`
開頭（沒有 `ref` 的歌曲 DTO、把歌曲交給要專輯的方法也算）；匯出窗口裡的見[下面](#匯出視窗main-入口與舊宿主)。

#### 不開放的，與已知做不到的

`folium.omni` 只讀公開的目錄資料。下面這些不開放：

- **音訊地址與音質**：地址帶簽名、繫結帳號的權益，配上 `net.fetch` 就能下載外傳；取地址本身還有副作用（寫宿主的響度快取、跑別的模組的
  `omni.audioSourceResolved`）。要放就交給 `playback.playSong(song)`，地址由宿主在播放時取，放不了照常發 `playback.failed`。
- **帳號自己的資料**：我的歌單、收藏、喜愛、雲盤列表、每日推薦、聽歌記錄。這些是使用者畫像，1.7 不開放，以後要開會單獨加許可權。正在放的歌喜愛了沒有，讀
  `playback.getState().liked`。
- **歌單**：宿主分不出一個歌單是公開的還是私密的，讀取又帶著使用者的會話，按 id 開放歌單就等於開放了私密歌單。`FoliumCollection.kind` 以后可能多出 `playlist`。
- **寫操作**：喜愛、收藏、往歌單里加刪歌、上報聽歌。
- **登入、私人 FM、首頁推薦與探索頁**：會改登入狀態，或者會消費、重置宿主介面正在用的推薦狀態。
- 平臺專有、上面都沒有的能力，後備是實驗介面 [platform.raw](#platformraw實驗17)。

已知做不到的：

- **整表替換播放佇列**不在 `folium.omni` 里：用 1.7 的 `folium.playback.replaceQueue`（許可權 `playback.queue`，見[服務](#服務)）。不要拿 `enqueue`
  一首首重建佇列，那會走樣：它按使用者的「加入佇列方式」加，設為「下一首」時一首首加進去，順序整個反過來；已經在佇列裡的歌被挪過去、不加第二遍；
  正在放的歌和平臺標了不可用的歌不加；每加一首宿主都彈一次自己的提示；而且從不刪歌。

#### 匯出視窗、main 入口與舊宿主

- 匯出窗口裡 `folium.omni` 在，但同步方法（`listProviders`、`describeSong`）拋、非同步方法拒絕 `Error('omni-unavailable-in-export-context')`，不帶 `code`。
- main 入口沒有 `omni`。要資料就讓 client 去讀：main 入口用 `api.rpc.send` 通知 client（或者由 client 自己發起），client 調 `folium.omni`，再用
  `folium.rpc.call` 把結果交給 main 入口。DTO 都是能 JSON 序列化的純資料；`ref` 到了 main 入口只是一個字串，交回 client 照樣能用（只要它還沒失效）。
- Folium 1.6 的宿主沒有 `folium.omni`（讀它得到 `undefined`，不會拋錯）：先檢查 `folium.host.folium.minor >= 7`。

完整的例子見 `dev/folium/sample-omni-console`。

### folium.equalizer（1.7）

宿主的圖形均衡器（音訊效果器裡的十段頻段）。讀不需要許可權，寫（`setMode`、`applyCurve`、`releaseCurve`）需要 `equalizer.control`，只在主窗口可用。
模組拿到的是均衡器的**設定**，不是音訊節點：寫入落在使用者自己在面板裡操作落到的同一處，面板和聲音都跟著變，重啟後還在。

```js
export default function activate(folium) {
  // 1.6 的宿主沒有 folium.equalizer；匯出窗口裡它的每個方法都拋錯。
  if (folium.host.folium.minor < 7 || folium.env.context !== 'main') return;
  const { equalizer } = folium;
  let following = true;   // 按歌自動施加；使用者一改就停

  folium.events.on('equalizer.changed', ({ origin }) => {
    // host（進出 Stage、開關面板、曲線暫停與恢復）不是誰改了音效，自己的寫入也不算。
    if (origin.kind === 'host' || (origin.kind === 'mod' && origin.modId === folium.modId)) return;
    following = false;   // 使用者、宿主命令或別的模組改了：讓步，等使用者在本模組的設定裡重新開啟
  });

  folium.events.on('playback.songChanged', () => {
    if (!following) return;
    const result = equalizer.applyCurve([4, 3, 1, 0, -1, -1, 0, 1, 3, 4]);
    if (!result.ok) folium.log.info('not now:', result.reason);   // panel-open、rate-limited……
  });
}
```

**快照**：`getState()` 同步返回凍結的 `FoliumEqualizerState`，報的是**此刻聽到的**均衡器：

| 字段 | 說明 |
| --- | --- |
| `enabled` | 音訊效果器的總開關。關著時增益保留但聽不到，效果鏈也一起關著。開關是使用者的，任何 `folium.equalizer` 寫入都不會開啟它 |
| `mode` | 現在放的是什麼：`{ kind: 'preset', id }`（內建音效 `flat`、`lofi`、`radio`、`hall`、`vocal`、`bass`）、`{ kind: 'custom', id }`（使用者的 `custom1` / `custom2`）、`{ kind: 'mod', modId }`（某個模組施加的曲線）。以後的 minor 可能多出別的 `kind`：不認識的當成使用者選的，別去動它 |
| `gains` | 每段的增益（dB），按 `bands` 的順序，在 `minGain`–`maxGain` 之間。`enabled` 為 `false` 時照樣給，只是聽不到 |
| `bands` | 每段的 `{ frequency, shape }`，從低到高。1.7 是 10 段（31 Hz 到 16 kHz）；首段 `lowshelf`、末段 `highshelf`、其余 `peaking`，不認識的 `shape` 當成 `peaking`。每次讀都是同一個凍結陣列 |
| `minGain` / `maxGain` | 一段增益的範圍，1.7 是 -12 / 12 dB |
| `hostPlaysAudio` | 聲音是否經過宿主自己的音訊（均衡器就在那裡）。外部 Stage 播放時（別的播放器的正在播放、只有歌詞沒有音訊的 Stage 源），以及平臺用自己的播放器發聲時（Apple Music 的頁面、Spotify 的 Soloist 程式）為 `false`，均衡器沒有東西可作用；設定等宿主自己放歌時照樣生效 |
| `writable` | 音訊效果器開著時為 `false`：這時會改變東西的寫入被拒 `panel-open`，視窗關上時發一次 `equalizer.changed`。許可權和限頻不算在裡面 |

不交出來的：使用者不在播放的那個自定義欄位的內容（使用者資料；正在播放的那個，它的曲線就是 `gains`）；效果鏈的 9 項引數（預設的效果鏈只能隨 `setMode` 整體切換）；
Q 值（實現細節，可能調整）；任何音訊節點、`AudioContext`（宿主每次設定一變就整體重寫節點，直接改節點必然被刷回；頻譜讀數是另一項能力 `ctx.audio`）；
曲線所屬模組此刻是不是在跑（啟動失敗、過載中都難以如實回答，快照只報聽到的聲音）。

**兩層寫入**，都返回 `{ ok: true, state }`（`state` 是寫入之後的均衡器）或 `{ ok: false, reason }`：

- `setMode({ kind: 'preset' | 'custom', id })`：切到宿主已有的一個音效，和命令面板的音效命令一樣，曲線和效果鏈一起換，在位的模組曲線（不論是誰的）隨之結束。
  **不寫任何自定義欄位，不動總開關**。這一點和命令面板不同：命令面板是使用者親手選的，會開啟總開關；模組按歌切換時開啟總開關，會在使用者關掉處理之後把預設的整套效果鏈（噪聲、位元降質……）帶出來。
  宿主沒有的音效（較新的 minor 加的 id，或不認識的 `kind`）回 `unknown-mode`，不拋錯，為較新宿主寫的模組在舊宿主上能降級；`kind: 'mod'` 和形狀不對的引數拋 `TypeError`。
- `applyCurve(gains)`：施加本模組自己的曲線，模式變成 `{ kind: 'mod', modId }`。1 到 `bands.length` 個有限數，從最低一段起；少給的段讀 0，每個值夾到 `minGain`–`maxGain` 並取整到 0.1 dB，
  `state.gains` 就是規範化之後的結果。空陣列、超過段數、`NaN`、字串拋 `TypeError`。效果鏈和總開關保持使用者原來的。
  曲線是獨立於使用者音效的一層：使用者的預設、自定義欄位一個位元組都不改，撤下就精確地回到施加前的音效。曲線一直在，重啟、模組過載都在，直到使用者或別的模組改了音效。
- `releaseCurve()`：撤下本模組的曲線、回到使用者自己的音效。在位的是本模組的曲線時返回 `true`；不是本模組的或者沒有曲線時返回 `false`，什麼都不變。不看面板開沒開，也不計入限頻。

**使用者優先，模組讓步**：使用者在音訊效果器裡的任何選擇（點一個音效、把模組曲線存進自己的欄位、換回自己的音效）都結束模組曲線；
命令面板的音效命令和「音效：換回我的音效」也是。跟著 `equalizer.changed` 走：`origin` 是 `user`、`command` 或別的模組時（`origin.kind === 'mod'` 且 `origin.modId` 不是您的 `folium.modId`），
就停止自動施加，直到使用者在您的模組裡重新開啟；在那之後再把曲線放回去，就是在覆蓋使用者的選擇。`host` 不算使用者的改動：進出 Stage、開關音訊效果器、曲線暫停與恢復都報 `host`。
不認識的 `origin.kind` 按 `user` 處理。模組接手了聲音（這一次的寫之前，音效是使用者、命令、宿主或別的模組定的）時，宿主彈一條提示寫明是哪個模組；同一個模組接著寫只提示第一次，`releaseCurve` 不提示。

**事件 `equalizer.changed`**：`{ state, origin }`，快照裡任何一項變了就發（開關、模式、增益、`hostPlaysAudio`、`writable`）。`origin` 是 `{ kind, modId }`，`kind` 為 `user`（音訊效果器）、
`command`（宿主命令）、`mod`（某個模組經 `folium.equalizer`，`modId` 是它的 id）或 `host`（宿主自己，沒人在改音效），只有 `mod` 帶 `modId`，其餘為 `null`。
同一個任務裡的多次變化合成一次，`origin` 取其中最後一個不是 `host` 的，全是 `host` 才報 `host`：使用者改了音效、緊接著換歌，報的是 `user`。只換了歌（聲音還是經過宿主）不發；
改了又改回去不發；開始監聽之前的變化不補發。匯出視窗不發。

**面板開著時**：使用者正看著音訊效果器，會改變東西的 `setMode` / `applyCurve` 被拒 `panel-open`，免得打亂使用者手裡的調整。等 `state.writable` 變回 `true` 的那次 `equalizer.changed` 再補寫，不必輪詢。
`releaseCurve` 例外，照常生效。

**「沒有變化」**：寫入算出的使用者設定（開關、模式、增益、效果鏈、兩個自定義欄位）與現在的完全相同，**並且**在位的曲線前後相同（同為沒有，或同一個模組、增益逐段相等），就是沒有變化。
這樣的寫入回 `{ ok: true, state }`，不存檔、不計數、不發事件、不提示，**面板開著、冷卻期內也照收**，所以按歌重複寫同一個結果是安全的。注意：使用者的舊設定裡中性效果鏈的「Lo-Fi」，
`setMode` 同一個 id 會換上它完整的效果鏈，這是一次變化。

**檢查順序**（前面的成立就不再看后面的）：

1. 沒宣告 `equalizer.control`：三個寫方法都拋 `permission-denied:equalizer.control`。
2. 匯出視窗：每個方法（包括 `getState`）都拋 `equalizer-unavailable-in-export-context`，不帶 `code`。
3. 引數形狀不對：`setMode` / `applyCurve` 拋 `TypeError`，message 以 `invalid-arguments:` 開頭。
4. 這個模組已經停下（舊的 `folium` 物件）：`setMode` / `applyCurve` 回 `stopped`，`releaseCurve` 回 `false`。
5. 宿主沒有這個音效：`setMode` 回 `unknown-mode`（面板開著也先報它，宿主本身沒有這個音效和使用者在不在面板前無關）。
6. 沒有變化：回 `{ ok: true, state }`。
7. 音訊效果器開著：回 `panel-open`。
8. 限頻：回 `rate-limited`。

以后的 minor 可能加新的拒絕原因：不認識的按 `rate-limited` 處理，過一會兒再試，不要在迴圈裡重試。

**限頻**：目前每個模組離上一次被計數的寫入不到 1 秒就拒，一分鐘（滑動的 60 秒）里最多 20 次；按模組 id 計，過載模組不清零。只有真正改變了東西的寫入才計數，被拒的、沒有變化的都不算。
每次改變東西的寫入都會存檔：寫您定下來的結果，不要拿它逐幀做動畫。數值以後可能調整。

**automix 過渡**：智慧過渡裡能聽到兩首歌疊在一起的那幾秒，宿主把模組的變化推遲到過渡結束才放進聲音裡（`getState()` 立刻就報新的設定），增益是滑過去的，不是跳過去的。
推遲是因為效果鏈（飽和、位元降質）是瞬間切換的，均衡器又接在兩首歌的混音點之後，過渡中途換會同時改變兩首歌的音色。使用者、命令面板、宿主的變化照舊立即生效。

**外部 Stage**：`hostPlaysAudio` 為 `false` 時照常寫入、照常存檔，只是這時聽不到；宿主自己放歌時就生效。總開關關著時也一樣：寫入照常，`state.enabled === false` 告訴您聽不到。

**曲線所屬的模組被停用或解除安裝**：曲線的記錄保留；停用或解除安裝期間播的是使用者自己的音效，`getState()` 報的、面板顯示的也都是使用者自己的模式和增益；模組重新啟用後曲線自動回來，不需要模組再施加一次。
看的是模組面板裡的啟用狀態，不是 client 此刻有沒有在跑：過載（沒改檔案，或者改的是開發版裡儲存庫 `mods/` 下的模組）、`activate` 拋錯、應用開啟時沒趕上第一屏，都不改變聲音，也不發事件。暫停和恢復各發一次 `host` 來源的 `equalizer.changed`。
裝在使用者模組目錄裡的模組改了檔案再過載，授權隨即撤銷、模組保持停用直到重新確認（見[安全宣告](#安全宣告重要)的「信任繫結到內容」）：確認之前它的曲線和停用時一樣暫停，確認之後回來。
暫停期間使用者（或別的模組）改了音效，記錄就清掉了，模組重新啟用後不再恢復：使用者已經做了新的選擇。

**音訊效果器裡**：模組曲線生效時，面板上方寫明這條曲線來自哪個模組（用施加時的模組名，解除安裝之後也能顯示），沒有哪個預設亮著，頻段和效果區只讀：
要在這條曲線上調整，先把它存進一個自定義欄位，免得一拖推子就把模組曲線寫進使用者自己的欄位。按鈕有「換回我的音效」和「存進自定義 1」「存進自定義 2」（替換那個欄位原有的內容，切到它，總開關不動）。
總開關在模組曲線下照常能撥，曲線保留。曲線暫停時面板寫明它暫未生效，給一個「丟棄這條曲線」，這時頻段和效果就是使用者自己的，照常可編輯（在這裡改音效也會丟棄那條暫停的曲線）。
命令面板的「音效：換回我的音效」在兩種狀態下都能撤下或丟棄它。

**許可權與舊宿主**：啟用確認視窗和模組面板會為 `equalizer.control` 寫一句「會改寫您的音效設定」。聲明瞭 `equalizer.control` 的清單在 Folium 1.6 的宿主上**整份被拒**（未知許可權一律拒絕）；
要兼容 1.6 的模組只能只讀：不宣告許可權，用 `folium.host.folium.minor >= 7` 判斷有沒有 `folium.equalizer`（1.6 上讀它得到 `undefined`，不會拋錯）。

**匯出視窗與 main 入口**：匯出窗口裡 `folium.equalizer` 在，但每個方法都拋 `equalizer-unavailable-in-export-context`（寫方法先查許可權）。main 入口沒有 `equalizer`：
要改就用 `api.rpc.send` 通知本模組的 client，由 client 調 `folium.equalizer`。

完整的例子見 `dev/folium/sample-equalizer-console`。

### folium.visualizer（1.8）

歌詞顯示裡模組可以共享的宿主設定：**歌詞畫布的全域性渲染質量**（下面先講），以及**歌詞動畫模式、內建模式的樣式引數與智慧動感效果**（見[後面一節](#歌詞動畫模式樣式引數與智慧動感效果)）。
全域性渲染質量即「設定 → 效能與動效」裡的「歌詞畫布解析度」和「歌詞畫布抗鋸齒」。
用 canvas / WebGL 畫的歌詞樣式（町景、花火、繪光、霧箋等）預設跟隨它；使用者也能在某個樣式自己的設定裡單獨指定，這些覆蓋不經過 API，模組讀不到也改不了。
讀不需要許可權，`setRenderQuality` 需要 `visualizer.renderQuality`，只在主窗口可用。

```js
export default function activate(folium) {
  // 1.7 及更早的宿主沒有 folium.visualizer；匯出窗口裡它的每個方法都拋錯。
  if (folium.host.folium.minor < 8 || folium.env.context !== 'main') return;
  const { visualizer } = folium;
  const usersScale = visualizer.getRenderQuality().scale;   // 播放時回到使用者自己的擋位
  let following = true;

  folium.events.on('visualizer.renderQualityChanged', ({ origin }) => {
    if (origin.kind === 'mod' && origin.modId === folium.modId) return;
    following = false;   // 使用者（或別的模組）改了：讓步
  });

  folium.events.on('playback.stateChanged', ({ state }) => {
    if (!following) return;
    // 暫停時降到 0.5× 省電，播放時回到使用者的擋位；同一個值重複寫是安全的。
    const result = visualizer.setRenderQuality({ scale: state === 'playing' ? usersScale : 0.5 });
    if (!result.ok) folium.log.info('not now:', result.reason);   // rate-limited……
  });
}
```

**快照**：`getRenderQuality()` 同步返回凍結的 `{ scale, antialias }`，值不變時每次讀都是同一個物件。

| 字段 | 說明 |
| --- | --- |
| `scale` | 解析度倍數：`0.5`、`0.75`、`1`、`1.5`、`2`，相對每個樣式自己預設的畫素密度（多數是螢幕的，最高按 2 算）。低于 1 畫得少、更省也更糊；高於 1 是超取樣，邊緣更細，也更吃顯示卡 |
| `antialias` | `auto`（各樣式自己的預設）、`on`、`off` |

以后的 minor 可能加新的值：不認識的 `scale` 按最接近的認識的值理解，不認識的 `antialias` 按 `auto`。

**寫入**：`setRenderQuality(patch)` 只改 `patch` 裡給了的欄位，等同使用者在「效能與動效」裡改：設定頁和所有跟隨全域性的樣式一起變（樣式可能為此重建渲染器），重啟後還在。
返回 `{ ok: true, quality }`（寫入之後的擋位）或 `{ ok: false, reason }`。`scale` / `antialias` 不在上表里、`patch` 不是物件時拋 `TypeError`（message 以 `invalid-arguments:` 開頭）；
別的鍵忽略，`{}` 就是沒有變化。

**使用者優先**：擋位是使用者的。跟著 `visualizer.renderQualityChanged` 走，`origin` 是使用者或別的模組時就停下，不要再把自己的擋位寫回去。

**事件 `visualizer.renderQualityChanged`**：`{ quality, origin }`，全域性擋位變了就發，不論是誰改的。`origin` 是 `{ kind, modId }`：`user`（使用者在設定裡改的，或者宿主替使用者改的）
或 `mod`（某個模組經 `setRenderQuality`，`modId` 是它的 id），不認識的 `kind` 按 `user` 處理。同一個任務裡的多次變化合成一次，`origin` 取最後一個；改了又改回去不發；
只改了某個樣式自己的覆蓋不發；開始監聽之前的變化不補發。匯出視窗不發。

**檢查順序**（前面的成立就不再看后面的）：

1. 沒宣告 `visualizer.renderQuality`：`setRenderQuality` 拋 `permission-denied:visualizer.renderQuality`。
2. 匯出視窗：每個方法（包括 `getRenderQuality`）都拋 `visualizer-unavailable-in-export-context`。
3. 引數不對：拋 `TypeError`。
4. 這個模組已經停下（舊的 `folium` 物件）：回 `stopped`。
5. 沒有變化（寫入後的擋位和現在的相同）：回 `{ ok: true, quality }`，不存檔、不計數、不發事件，冷卻期內也照收。
6. 限頻：回 `rate-limited`。

以后的 minor 可能加新的拒絕原因：不認識的按 `rate-limited` 處理，過一會兒再試，不要在迴圈裡重試。

**限頻**：和 `folium.equalizer` 一樣，目前每個模組離上一次被計數的寫入不到 1 秒就拒，一分鐘（滑動的 60 秒）里最多 20 次；按模組 id 計，過載模組不清零。
每次改變擋位的寫入都會存檔，還可能讓樣式重建渲染器：寫您定下來的擋位，不要拿它做動畫。數值以後可能調整。

**許可權與舊宿主**：啟用確認視窗和模組面板會為 `visualizer.renderQuality` 寫一句「會改寫歌詞畫布的渲染質量」。聲明瞭它的清單在 Folium 1.7 及更早的宿主上**整份被拒**（未知許可權一律拒絕）；
要相容舊宿主的模組只能只讀：不宣告許可權，用 `folium.host.folium.minor >= 8` 判斷有沒有 `folium.visualizer`（舊宿主上讀它得到 `undefined`）。

**匯出視窗與 main 入口**：匯出窗口裡 `folium.visualizer` 在，但每個方法都拋 `visualizer-unavailable-in-export-context`（寫方法先查許可權）：模組的 visualizer 也在匯出窗口裡畫，用之前先看 `folium.env.context`。
main 入口沒有 `visualizer`：要改就用 `api.rpc.send` 通知本模組的 client。

#### 歌詞動畫模式、樣式引數與智慧動感效果

1.8 也讓模組替使用者切換**歌詞動畫模式**、改寫**內建模式的樣式引數**、開關各模式的**智慧動感效果**，三者各要一個許可權：`visualizer.mode`、`visualizer.tuning`、`visualizer.beatEffects`。
讀都不需要許可權。和 `setRenderQuality` 一樣，寫入等同使用者自己在播放頁或樣式設定裡改：介面跟著變，重啟後還在。

```js
export default function activate(folium) {
  if (folium.host.folium.minor < 8 || folium.env.context !== 'main') return;
  const { visualizer } = folium;
  let userTookOver = false;

  // 使用者（或別的模組）動過就讓路：看 origin，不用再靠「自己剛寫過就忽略一會兒事件」。
  folium.events.on('visualizer.modeChanged', ({ origin }) => {
    if (origin.kind === 'mod' && origin.modId === folium.modId) return;
    userTookOver = true;
  });

  folium.events.on('playback.songChanged', () => {
    if (userTookOver) return;
    const modes = visualizer.listModes();                      // 每項帶 tuning（可寫的鍵）和 beatEffects
    if (!modes.some((mode) => mode.id === 'machi')) return;
    visualizer.setMode('machi');
    const tuning = visualizer.setTuning('machi', { weather: 'rain', motion: true });
    if (tuning.ok && tuning.ignored.length) folium.log.warn('not settable:', tuning.ignored);
    visualizer.setBeatEffects({ 'machi.neonPulse': { on: true, strength: 1.4 } });
  });
}
```

**模式**：`listModes()` 按模式選擇器的順序列出現有的模式（內建的和模組提供的），凍結的 `{ id, label, kind, tuning, beatEffects }`：
`label` 是使用者當前語言的名字，`kind` 是 `builtin` 或 `mod`，`tuning` 是這個模式可寫的樣式引數（見下），`beatEffects` 是它的智慧動感效果 `{ id, mode, label, source, parts }`，
`source` 是 `beats`（按節拍）、`drums`（按鼓點）或 `stems`（鼓點加人聲），`parts` 是有自己強度滑塊的分項（多數為空）。模組提供的模式隨模組來去，`tuning` 和 `beatEffects` 總是空的。
`getMode()` 讀當前模式。`setMode(id)` 切過去，和使用者在播放頁切換一樣，但不彈「已切換」的提示；**和播放頁一樣，「每首歌隨機歌詞動畫」也會隨之關掉**。
`id` 不是現有的模式時拋 `TypeError`；切到當前模式算沒有變化，除非「每首歌隨機歌詞動畫」開著，那時它照樣把隨機關掉。隨機開著時，每換一首歌宿主自己先抽一個模式，`visualizer.modeChanged` 把這次抽選報成 `user`：要在切歌時導演的模組，第一次 `setMode` 之前不要把這次變化當成使用者接手。返回 `{ ok: true, mode }` 或 `{ ok: false, reason }`。

**樣式引數**：每個內建模式自己宣告哪些鍵可以給模組寫，和它設定面板裡的控制元件一致，`listModes()` 里的 `tuning` 逐鍵描述：

| `type` | 字段 | 寫入時 |
| --- | --- | --- |
| `number` | `min`、`max`、`step`（多數為 `null`）、`defaultValue` | 超出範圍的鉗到邊上；有 `step` 的落到離 `min` 整數步的最近一格（數量一類） |
| `boolean` | `defaultValue` | 只收 `true` / `false` |
| `choice` | `options`、`defaultValue` | 只收 `options` 里的值 |

畫面開銷一類的設定（解析度與抗鋸齒覆蓋、紋理解析度、畫質檔、町景的畫質）是使用者的，不在裡面；需要上傳圖片才有意義的選項（例如自定義頭像）也不在裡面。
沒有自己選項的模式（例如「靜」）和模組的模式 `tuning` 為空。以後的 minor 可能加新的 `type`：不認識的鍵不要寫。

`getTuning(mode)` 返回凍結的 `{ 鍵: 值 }`，只含可寫的鍵，值不變時每次讀都是同一個物件。`setTuning(mode, patch)` 只改 `patch` 裡給了的鍵，模式不在螢幕上也照樣寫。
返回 `{ ok: true, tuning, ignored }`：`tuning` 是寫入之後實際存下的值（鉗過、落過格，或者像設定面板那樣連帶改了相關的鍵：雲階的一個錯落值越過另一端時，另一端跟著移到同一個值），`ignored` 是這個模式不讓模組寫的鍵。
值的型別不對、數字不是有限數、選項不在列表裡、`patch` 不是物件時拋 `TypeError`，整個 `patch` 都不寫；`mode` 不是現有的模式也拋 `TypeError`。
`getTuning` 讀出的值可能不在 `options` 裡（留給使用者的選項，例如群唱的自定義頭像 `custom`）：和當前一樣的值總是照收，所以先讀後原樣寫回不會出錯。

**智慧動感效果**：`getBeatEffects()` 返回凍結的 `{ smartBeat, effects }`。`smartBeat` 是使用者的智慧動感模式開關（`off` 關閉 / `cached` 只用已分析 / `on` 開啟），只讀：
它決定新歌能不能在 GPU 上分析，模組不能改，效果也只在它不是 `off` 時播放。但在 `on` 下，分析什麼由螢幕上的模式打開了哪些效果決定：按節拍的效果跑節拍模型，`drums` / `stems` 的效果要分離鼓聲。模組開啟這類效果，就會讓每首沒分析過的歌在 GPU 上做相應的分析，只打開畫面真正要用的效果。`effects` 是每個內建模式的每個效果 `{ id, mode, on, strength, parts }`，強度 0–2，1 是原本的樣子。
`setBeatEffects(patch)` 一次改一個或多個效果：`patch` 以效果 id 為鍵，值是 `{ on?, strength?, parts? }`，沒給的欄位不變。返回 `{ ok: true, state, ignored }`；
沒有哪個模式提供的 id、效果沒有的分項（記成 `<id>:<分項>`）進 `ignored`；`on` 不是布林、強度不是有限數、`patch` 不是物件時拋 `TypeError`，整個 `patch` 都不寫。

**事件**：

- `visualizer.modeChanged`：`{ mode, origin }`，每次切換都發一次（不合並）。1.7 及更早的宿主沒有 `origin`。
- `visualizer.tuningChanged`：`{ mode, tuning, origin }`，某個內建模式的可寫鍵變了；同一任務裡每個模式合成一次，`origin` 取最後一個；只改了不對模組開放的鍵（比如紋理解析度）不發。
- `visualizer.beatEffectsChanged`：`{ state, origin }`，效果設定或智慧動感模式開關變了；同一任務合成一次。

`origin` 和 `visualizer.renderQualityChanged` 的一樣：`user`（使用者在設定、播放頁、命令面板裡改的，或宿主替使用者改的，例如「每首歌隨機歌詞動畫」、匯入或同步的配置）或 `mod`（`modId` 是那個模組）。
改了又改回去不發；開始監聽之前的變化不補發；匯出視窗不發。

**檢查順序與限頻**：和 `setRenderQuality` 相同：沒宣告對應許可權拋 `permission-denied:<許可權>`，匯出視窗拋 `visualizer-unavailable-in-export-context`，引數不對拋 `TypeError`，
模組已停下回 `stopped`，沒有變化回 `ok: true`（不存檔、不計數、不發事件），然後才是限頻 `rate-limited`。**四種寫入各有各的額度**（渲染質量、模式、樣式引數、智慧動感效果），
目前每種每個模組每秒 1 次、每分鐘 20 次：換一次模式再寫一次引數不會互相佔用。改多個效果用一次 `setBeatEffects` 一起改。

**許可權與舊宿主**：啟用確認視窗和模組面板會為三個新許可權各寫一句說明（`visualizer.beatEffects` 那句也說明了「開啟」下開啟效果會讓 GPU 分析新歌）。聲明瞭它們的清單在 Folium 1.7 及更早的宿主上**整份被拒**；
要相容舊宿主就只讀、不宣告這些許可權，用 `folium.host.folium.minor >= 8` 判斷。

#### 背景型別與動畫強度（1.9）

1.9 把另外兩項面向所有歌詞模式的設定也放進 `folium.visualizer`：**背景型別**和**動畫強度**。讀不需要許可權，寫各要一個：`visualizer.background`、`visualizer.animationIntensity`。
寫入等同使用者自己在播放頁面板或背景選擇器裡改：介面跟著變，重啟後還在。

```js
export default function activate(folium) {
  if (folium.host.folium.minor < 9 || folium.env.context !== 'main') return;
  const { visualizer } = folium;
  let userTookOver = false;

  folium.events.on('visualizer.backgroundChanged', ({ origin }) => {
    if (origin.kind === 'mod' && origin.modId === folium.modId) return;
    userTookOver = true;
  });

  folium.events.on('playback.songChanged', ({ song }) => {
    if (userTookOver || !song) return;
    const calm = /piano|ambient/i.test(song.title);
    if (visualizer.listBackgrounds().some((background) => background.id === 'latent')) visualizer.setBackground('latent');
    visualizer.setAnimationIntensity(calm ? 'calm' : 'normal');
  });
}
```

**背景型別**：`listBackgrounds()` 按背景選擇器的順序列出現有的背景型別（內建的和模組提供的），凍結的 `{ id, label, kind }`；模組提供的 id 是 `mod:<模組 id>:<id>`，隨模組來去。
`getBackground()` 讀使用者選中的背景型別。`setBackground(id)` 切過去，和使用者在背景選擇器裡切換一樣；`id` 不是現有的背景型別時拋 `TypeError`。
它只換型別：每種背景自己的素材和選項（例如自定義圖片、網址背景的列表）仍是使用者設的，使用者沒設定過的型別會顯示它的空狀態。
模組提供的背景在模組停掉之後可能還留在選中狀態（宿主這時畫預設背景），所以 `getBackground()` 讀到的 id 那段時間可能不在 `listBackgrounds()` 里。返回 `{ ok: true, background }` 或 `{ ok: false, reason }`。

**動畫強度**：`getAnimationIntensity()` 返回 `'calm'`、`'normal'` 或 `'chaotic'`，就是播放頁面板裡的動畫強度；`setAnimationIntensity(value)` 改它，不是這三個值時拋 `TypeError`。
返回 `{ ok: true, intensity }` 或 `{ ok: false, reason }`。以后的 minor 可能加新的檔位：不認識的當作 `normal`。
應用還在啟動、主題還沒上屏時寫它會拋 `visualizer-unavailable-in-main-context`（和那時調 `folium.ui` 一樣）：在事件或使用者操作裡寫，不要在 `activate` 裡直接寫。

**事件**：`visualizer.backgroundChanged`（`{ background, origin }`，同一任務合成一次，改了又改回去不發）和 `visualizer.animationIntensityChanged`（`{ intensity, origin }`）。
`origin` 和別的 `visualizer.*` 事件一樣，說是使用者還是哪個模組改的。動畫強度也在主題裡（`theme.animationIntensity`），所以它變的時候 `theme.changed` 也會發。

**檢查順序與限頻**和上面幾種寫入相同，這兩種寫入各有各的額度。聲明瞭這兩個許可權的清單在 Folium 1.8 及更早的宿主上**整份被拒**；要相容舊宿主就只讀、不宣告許可權，用 `folium.host.folium.minor >= 9` 判斷。

### 场景（2.5）

`folium.visualizer` 多了播放页面板「场景」一行的读写：`listScenes()` 按场景选择器的顺序列出现有的场景，每项是冻结的 `{ id, label, available }`（`available` 为 true 表示现在能选）；普通播放页不单独列，用 `null` 表示。`getScene()` 同步读当前场景 id，普通播放页为 `null`；`setScene(id)` 和用户在「场景」行里点一格一样，传 `null` 回到普通播放页，返回 `{ ok: true, scene }` 或 `{ ok: false, reason }`。

- `setScene` 需要新权限 `visualizer.scene`。读和 `visualizer.sceneChanged` 不需要权限。
- `id` 不是现有场景时抛 `TypeError`；检查顺序、限频和别的 `visualizer.*` 写入一样（`stopped` / `rate-limited`，没有变化不算）。
- 只切「选了哪个场景」：场景自己的画质、设置和座位图保持用户设的，不经过 API。
- `visualizer.sceneChanged` 带 `{ scene, origin }`，同一任务合成一次，改了又改回去不发；`origin` 和 `visualizer.modeChanged` 的一样。
- 声明了 `visualizer.scene` 的清单在 Folium 2.4 及更早的宿主上整份被拒；要兼容它们就只读，或用 `folium.host.folium.minor >= 5` 判断（Folium 2.5 起）。

### 只读分析与实时音频（2.5）

`folium.analysis` 只读宿主已经存下的歌曲分析，不需要权限，方法都是异步的，传给 `song` 的要是宿主给的歌曲 DTO（带 `ref`；不传就读正在显示的歌曲）：

- `getBeats(song?)`：冻结的 `{ key, times, strengths, kinds, downbeats, accents? }`。`times` 是拍点秒数，`strengths` 是 0..1 的力度（没量过重音时全是 1），`kinds` 是 0（拍）或 1（小节第一拍）；`accents` 有力度、低/中/高频占比、`rhythmic` / `pulse` 和 `trackScale`。
- `getDrums(song?)`：冻结的 `{ key, times, strengths, kinds }`，`kinds` 是 0 底鼓、1 军鼓、2 镲；分析过但没有鼓的歌是空数组。
- `getVocalEnvelope(song?)`：冻结的 `{ key, fps: 10, levels }`，`levels` 是整首歌每秒 10 帧、0..1 的人声响度曲线。

没有存下的分析时回 `null`，**不会启动任何分析或分轨**；`key` 是宿主缓存用的分析键，不透明，可能随播放表示（转码等）变化。
`folium.audio` 是任意模组都能读的实时分析器（不用注册视觉器或背景）：`getPower()`、`getBands()`、`getSpectrum()`，和挂载上下文的 `ctx.audio` 同样读数，值每帧变但不发通知；没有分析器时 `getSpectrum()` 是 `null`，暂停时 bands 带宿主分析器的 idle breath（和 `ctx.audio` 一样）。不需要权限。

### folium.theme（1.10）

`folium.theme` 原來只有內建模式共用的三個字型函式；1.10 加了螢幕上的主題：讀它、按顏色做一套主題、把模組自己的主題蓋在歌曲主題上。
讀和 `fromColors` 不需要許可權；`apply`、`release` 需要 `theme.write`。

模組的主題是蓋在歌曲主題上的一層，不是使用者的主題：

- 不存成使用者的自定義主題，不寫進這首歌的主題快取，也不同步；只在這次執行裡有效，模組啟動時要再蓋一次。
- 換歌時它還在：宿主按歌恢復或自動生成的主題都在它下面。
- 使用者優先：使用者自己選主題（播放頁面板裡點主題來源、應用預設或自定義主題、儲存或編輯主題、手動生成主題），模組的主題就撤下；
  使用者開啟「優先使用自定義主題」時不顯示任何模組的主題，這時 `apply` 被拒 `custom-preferred`。
- 模組被停用或刪除時它也撤下。宿主會提示是哪個模組蓋上了主題，播放頁面板的主題來源下面會多一行，使用者隨時可以撤下。

```js
// 跟著桌布換主題：拿到桌布的主色後交給宿主做成主題，再蓋上去；使用者自己選了主題就停下。
export default function activate(folium) {
  if (folium.host.folium.minor < 10 || folium.env.context !== 'main') return;
  let userTookOver = false;

  folium.events.on('theme.overrideChanged', ({ origin }) => {
    if (origin.kind === 'mod' && origin.modId === folium.modId) return;
    if (origin.kind !== 'host') userTookOver = true;
  });

  const followWallpaper = (colors) => {   // colors: ['#3a5f7d', '#d9c8a0', ...]，最顯眼的在前
    if (userTookOver) return;
    const result = folium.theme.apply(folium.theme.fromColors(colors));
    if (!result.ok) folium.log.info(`theme not applied: ${result.reason}`);
  };
  // ……桌布換了就呼叫 followWallpaper(主色)
}
```

| 成員 | 說明 |
| --- | --- |
| `getCurrent()` | 螢幕上現在的主題（當前日夜模式那一面），和 `theme.changed` 給的一樣。沒有掛載的程式碼用它；掛載裡從 `ctx` 讀 |
| `getOverride()` | `{ modId, writable }`：蓋在上面的是哪個模組的主題（沒有是 `null`）；`writable` 為 `false` 表示使用者正優先使用自定義主題 |
| `fromColors(colors)` | 1–8 個十六進位制顏色（`#rgb` / `#rrggbb`，最顯眼的在前），按宿主「封面取色」的做法做出 `{ light, dark }` 兩面主題：色相貼近給的顏色，文字推到夠用的對比度。名字和描述從宿主的詞表裡隨機挑。純函式，匯出窗口裡也能用 |
| `apply(theme)` | 把 `{ light, dark }` 蓋在歌曲主題上，淺色模式用 `light`，深色模式用 `dark`。返回 `{ ok: true, override }` 或 `{ ok: false, reason }` |
| `release()` | 撤下本模組的主題，歌曲主題重新顯示。本模組的主題在上面時返回 `true`，否則 `false`、什麼也不變 |

**`apply` 的引數**：每一面都可以只寫一部分欄位，沒寫的用宿主的預設值：`name`（預設是模組名）、`backgroundColor`、`primaryColor`、`accentColor`、
`secondaryColor`、`wordColors`（`{ word, color }[]`）、`lyricsIcons`（最多 12 個）、`description`。顏色只收十六進位制，別的寫法拋 `TypeError`（`invalid-arguments: …`）。
動畫強度和字型不從這裡取，仍是使用者的；`fromColors` 和 `getCurrent` 的結果可以原樣傳進來。

**檢查順序與限頻**：先查許可權（沒有拋 `permission-denied:theme.write`）和引數；然後依次是 `stopped`（模組已停）、不改變任何東西的寫入（同一個模組蓋同一套主題：
接受、不計數，也不會被下面兩條拒）、`custom-preferred`、`rate-limited`（每個模組每秒一次、每分鐘 20 次）。蓋您定下來的主題，不要一幀幀地漸變。

**事件**：`theme.overrideChanged`（`{ override, origin }`）在蓋上主題的模組變了（蓋上、撤下、換成別的模組）或 `writable` 變了時發，同一任務合成一次；
同一個模組換一套主題只發 `theme.changed`。`origin` 是 `user` 時使用者自己選了主題，是別的模組時被它換掉了：都應停下，不要馬上再蓋回去。
`host` 是宿主自己（模組被停用或刪除、「優先使用自定義主題」開關變了）。

`getCurrent`、`getOverride`、`apply`、`release` 只在主視窗有，匯出窗口裡拋 `theme-unavailable-in-export-context`。聲明瞭 `theme.write` 的清單在 Folium 1.9 及更早的宿主上**整份被拒**；
要相容舊宿主就不宣告它，用 `folium.host.folium.minor >= 10` 判斷。

### folium.ui.back（1.9）

`folium.ui.back()` 請宿主返回一層，給把滑鼠按鍵或手勢綁成「返回」的模組用。它和使用者按一下 Esc 是同一條路：最上面能返回的介面接這一下。

- 開著對話方塊、命令面板或設定視窗：關掉最上面的那個。開著的視窗總是算接了，不關的也一樣：正忙、暫時不能關的對話方塊，
  或者本來就不響應 Esc 的視窗，它留著，下面的頁面也不動。
- 頁面自己開著的東西（聚焦的卡片、列表面板、過濾詞）：先收起它。
- 再往下是頁面本身：播放頁先收起面板，再回到來的地方；歌曲牆回到來的地方；集合頁回到上一層；搜尋頁和模組的首頁頁面關掉。

宿主接了返回 `true`，沒有可返回的介面（首頁、什麼都沒開）返回 `false`。一次呼叫只退一層，不要在迴圈裡呼叫，也不要在 Esc 的按鍵監聽裡呼叫（Esc 宿主自己會應答，再調一次就退了兩層）。
和 Esc 不同的一處：它不退出全屏。匯出窗口裡拋 `ui-unavailable-in-export-context`。

在按下的那一刻（`pointerdown`，捕獲階段）呼叫，不要等到 `contextmenu`：宿主裡不少彈出層是「在外面按下就關」，等到 `contextmenu` 時它已經關了，`back()` 會再退一層。

```js
// 右鍵返回：按下時退一層；宿主接了就攔下隨後的右鍵選單，Shift + 右鍵保留原來的選單。
if (folium.host.folium.minor >= 9) {
  let taken = false;
  window.addEventListener('pointerdown', (event) => {
    if (event.button !== 2) return;
    taken = !event.shiftKey && folium.ui.back();
  }, true);
  window.addEventListener('contextmenu', (event) => {
    if (taken) event.preventDefault();
    taken = false;
  }, true);
}
```

## main 入口（Node）

```js
// index.cjs
module.exports = function activate(api) {
  api.rpc.handle('export', async (values) => api.render.exportVideo({ codec: 'vp9', width: 1920, height: 1080, fps: 30, background: 'transparent' }));
  api.onDispose(() => { /* 釋放定時器、子程序… */ });
};
```

| API | 說明 | 穩定性 |
| --- | --- | --- |
| `api.manifest` / `api.host` / `api.log.*` | 凍結的清單、宿主版本、日誌 | 穩定 |
| `api.onDispose(fn)` | 禁用 / 過載 / 退出時執行，後登記的先執行；activate 直接 return 一個函式也算登記 | 穩定 |
| `api.rpc.handle(name, fn)` | 供 client 的 `folium.rpc.call` 呼叫 | 穩定 |
| `api.rpc.send(name, payload)` | 1.7。推一條訊息給本模組在主窗口裡的 client（`folium.rpc.on`），見[下面](#main-入口向-client-推送消息17) | 穩定 |
| `api.storage.get/set/has/delete/keys` | 非同步，需 `filesystem.data`，與 client 的 `folium.storage` 共用資料，上限 1 MB | 穩定 |
| `api.secrets.get/has/set/subscribe` | 1.7。本模組 `secret` 設定欄位的值，與 client 的 `folium.secrets` 是同一份，不需要許可權；每次啟動時 client 登記分割槽之前，沒有值的 key 讀出來是 `null`、不能寫，見[金鑰欄位](#金鑰欄位secret17) | 穩定 |
| `api.paths` | 可以寫檔案的使用者目錄：`documents`、`downloads`、`music`、`videos`；模組自己的檔案放 `api.storage.paths` | 穩定 |
| `api.storage.paths.data` / `.cache` | 模組自己寫檔案的目錄，見下 | 穩定 |
| `api.runtime.getPlaybackSnapshot()` | 需 `playback.read`；返回 `FoliumPlaybackSnapshot` DTO，`position` 在播放中按推送時間外推；還帶音量 `volume`（0–1）、`muted` 與迴圈模式 `loopMode` | 穩定 |
| `api.render.exportVideo(spec)` | 需 `render.export`；spec 只有輸出引數 `{ codec: 'vp9' \| 'prores', width, height, fps, startSec, endSec, background: 'transparent' \| 'theme' }`，模式、調參、歌詞、主題與 Folium 設定值由宿主按當前狀態取 | 穩定 |

匯出上限（3840×2160、60fps、15 分鐘、全域性互斥）與 ffmpeg 查詢順序屬於宿主行為，不屬於契約，可能調整。

### main 入口向 client 推送消息（1.7）

`rpc.call` / `handle` 是 client 問、main 入口答；反方向用 `api.rpc.send`：本模組的 main 入口只能發給本模組的 client，不需要許可權。

```js
// index.cjs
module.exports = function activate(api) {
  const timer = setInterval(() => api.rpc.send('tick', { at: Date.now() }), 15_000);
  api.onDispose(() => clearInterval(timer));
  api.rpc.handle('state', () => ({ ready: true }));
};

// client.mjs
export default function activate(folium) {
  folium.rpc.on('tick', (payload) => { /* payload 是 main 入口發的那份 JSON */ });
  folium.rpc.call('state').then((state) => { /* 先監聽，再取一次當前狀態 */ });
}
```

- **不排隊、不重放。** 只發給主窗口裡正在執行的 client；client 還沒啟用、視窗重建中、沒有主視窗時發的訊息直接丟掉，不報錯。
  需要狀態的一方在 client 激活后先 `rpc.on`，再用 `rpc.call` 主動取一次。匯出視窗永遠收不到。
- **`name`** 和 `handle` 同一條規則：`/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/`。**`payload`** 必須能 JSON 序列化，序列化后最多 64 KB（UTF-8）；
  不傳時 client 收到 `null`。名字不合規則、payload 不能序列化（函式、`BigInt`、迴圈引用）時 `send` 在呼叫處同步拋錯，
  超過上限拋 `rpc-payload-too-large:65536`；這些檢查不管有沒有視窗在收都會做。
- **`folium.rpc.on(name, listener)`** 返回取消函式。同一個名字可以有幾個監聽，每個拿到各自解析的一份 payload，互相改不到；
  一個監聽拋錯記到模組那一行，不影響其它監聽。只收本模組自己 main 入口發的訊息。`name` 不合規則或 `listener` 不是函式時拋錯。
  模組停掉（停用、過載、client 解除安裝）時宿主替您取消；匯出窗口裡照常收下監聽、從不呼叫。
- 不放進 `folium.events`：那是宿主發出的、有型別的通知，模組自己的訊息名混進去會和以後宿主新增的事件撞名。
- Folium 1.6 的宿主沒有 `send` 和 `on`，先檢查 `api.host.folium.minor >= 7` / `folium.host.folium.minor >= 7`。

### 檔案目錄 api.storage.paths

`api.storage` 適合設定大小的狀態（上限 1 MB）；更大的內容、日誌、下載的檔案由 main 入口自己寫成檔案，放在宿主給的兩個目錄裡：

| 路徑 | 位置 | 用途 |
| --- | --- | --- |
| `api.storage.paths.data` | `<userData>/mods-data/<id>/files` | 要保留的檔案。與 `api.storage` 的資料檔案同在 `mods-data/<id>` 下，但不包含它 |
| `api.storage.paths.cache` | `<userData>/mods-cache/<id>` | 可以重建的檔案。使用者隨時可以在模組面板裡清空它，模組執行時也一樣，所以要預期檔案會消失；宿主不限大小，上限自己控制 |

- 兩個都是 getter，每次讀取都先檢查 `filesystem.data`，沒有就**同步**拋 `permission-denied:filesystem.data`；然後在目錄不存在時建立它，
  返回絕對路徑。所以每次用的時候讀一次，不要在 activate 里存下字符串就一直用。
- 目錄建不出來時 getter 拋檔案系統的錯誤（如 `EEXIST`、`ENOENT`）：比如 `mods-cache/<id>` 的位置上是一個檔案，或是目標已經不在的
  連結 / junction。模組面板會把這樣的快取目錄標成已損壞，「清空快取」刪掉這個條目後，下次讀取就能重新建出目錄。
- 兩個 getter 不可列舉：`JSON.stringify(api)`、`{ ...api.storage.paths }` 之類遍歷屬性的寫法讀不到它們，也就不會拋錯或建目錄。
- 模組面板的「清空快取」刪除 `cache` 目錄裡的全部內容（包括子目錄），保留目錄本身；模組自己在裡面建的子目錄，用之前要自己再建一次。
- `paths` 物件本身總是在（有沒有許可權都在），可以用 `'paths' in api.storage` 判斷宿主有沒有它。
- 路徑只用通過校驗的清單 `id` 拼出來。client 拿不到路徑：它沒有檔案系統。
- 模組面板顯示的「資料」統計整個 `mods-data/<id>`（含 `api.storage` 的資料檔案），「快取」統計 `mods-cache/<id>`，見[從 UI 安裝與管理](#從-ui-安裝與管理)。

```js
// index.cjs（需要 storage）
const fs = require('fs');
const path = require('path');

module.exports = function activate(api) {
  api.rpc.handle('appendLog', async (line) => {
    await fs.promises.appendFile(path.join(api.storage.paths.data, 'events.log'), `${line}\n`);
  });
};
```

完整的例子（追加日誌、帶上限的快取、快取被清空後從日誌重建）見 `dev/folium/sample-playback-console/index.cjs`。

### 依賴 ffmpeg（匯出類模組）

- 查詢順序：`FOLIA_FFMPEG_PATH` 環境變數 → 應用目錄下 `ffmpeg-8.1.2/ffmpeg(.exe)` → 打包資源目錄下 `ffmpeg/ffmpeg(.exe)` → 系統 PATH。
- 需要**完整** ffmpeg（`rawvideo` demuxer、`prores_ks` 或 `libvpx-vp9`、MOV/WebM 封裝）。應用自帶的 `ffmpeg-audio/`
  只含 FLAC/WAV 音訊轉碼，不能用於匯出。
- 輸出目錄：`影片/Folia Exports`。透明通道：Windows 完整支持；Linux/macOS 下可能不含 Alpha，返回值裡會有警告。

## 實驗介面

選用方式：清單 `"experimental": ["omni.providers"]`，然后 `folium.experimental['omni.providers']`。

**`omni.providers`**：註冊一個線上音樂源，宿主把它適配成內建 provider 的形狀（搜尋、播放、歌詞）。
provider id 為 `folium.<modid>.<id>`；歌曲的 `mediaId` 就是模組自己的歌曲 id，模組停用後佇列裡的歌只是暫時不能播放。

```js
folium.experimental['omni.providers'].register({
  id: 'radio', displayName: 'My Radio',
  search: async (query, { limit, offset }) => ({ items: [{ id, title, artists: [...] }], hasMore: false }),
  getAudioUrl: async (song, quality) => ({ url }),
  getLyrics: async (song) => ({
    main: { format: 'lrc', text: lrc, translationText: tlrc },
    wordByWord: { format: 'ttml', text: ttml },
  }),
});
```

`getLyrics` 返回的 `FoliumLyricsResult` 是穩定形狀，`omni.providers` 本身仍是實驗介面：

- 兩條軌道都是[歌詞原文](#歌詞原文)。
  - 有 `wordByWord` 時顯示它；它解析失敗或解析不出任何一行時，退回 `main`。
  - `wordByWord` 沒帶翻譯、羅馬音時，沿用 `main` 的。
- `isPureMusic: true` 時顯示純音樂檢視，忽略兩條軌道。
- `chorusRanges: [{ startTime, endTime }]` 是歌詞時間（秒），落在區間裡的行顯示副歌效果，最多 64 段。
  - 沒給時，宿主按重複的行自動識別。
  - TTML 的 `songPart` 標記優先於這兩者。

註冊的音源在介面上可以選為當前音源：

- 它出現在首頁右下角的音源切換器裡，標著「無需登入」，點一下就切過去。和切換內建音源一樣，不清空正在播放的歌和佇列：佇列裡各首按自己的音源播放。
  - 切換器、搜尋浮層的來源按鈕顯示 `shortName`，沒有時顯示 `displayName`；頭像是它的首字母。
- 切過去之後，首頁搜尋框和搜尋浮層都搜這個音源。
- 首頁的歌單、專輯、電臺三個標籤停用，顯示「將在 Folium v2 支援」的佔位和一個「搜尋歌曲」按鈕。曲庫能力留給 Folium v2 完整的 provider 接口。
- 模組被停用、載入失敗或在網頁版執行時，已選中的它會回到網易雲，並且記住這個結果；重新啟用模組後要再切一次。
  這一點和[缺失條目](#缺失條目)裡的歌詞動畫、背景不同，那些選擇會保留。

**`omni.hooks`**：`folium.experimental['omni.hooks'].on('lyricsResolved' | 'audioSourceResolved', handler)`，
或者直接 `folium.events.on('omni.…')`（未選用時拋錯）。

**`ponder.targets`**：往思索（應用內教程）登入檔加目標，定義直接沿用宿主的 `PonderTargetDefinition`
（`src/types/ponder.ts`），id 帶 `<modid>:` 字首。目標是純資料：場景、骨架框（`anchors`）和時間線（`steps`：
字幕、游標、按鍵、拖動、高亮、顯隱），畫面、播放控制、導航頁和懸停提示都由宿主渲染，不需要任何外部庫。
完整樣例見 `visualizer52hz/ponder.mjs`。只在主視窗可用（匯出窗口裡訪問會拋錯），註冊前先判斷
`folium.env.context === 'main'`。

- **文字字段**（目標的 `titleKey` / `summaryKey`、場景的 `titleKey`、`action.labelKey`、骨架框的 `labelKey`、
  字幕的 `textKey`）不填翻譯 key，直接寫文字，或者按語言寫 `{ 'zh-TW': '…', en: '…' }`，跟隨介面語言切換，
  缺的語言按其它模組標籤的規則回退。文字裡的 `{{mod}}` 會換成當前平臺的修飾鍵（Ctrl / ⌘）。
- **懸停提示**：`hoverSelector` 用上面的容器屬性，例如 `[data-folium-entry="mymod:notes"]`。
- **面板骨架**：`role: 'surface'` 的框不寫 `surfaceKind` 時畫成只有外框的 `plain`。也可以借用宿主的
  界面骨架（`player-page`、`side-panel`、`settings-page`……），但它們畫的是宿主介面，不是您的。

**限制**：模組畫不出自己介面的骨架。`surfaceKind` 只有宿主預置的那些；模組的面板、按鈕在 ShadowRoot 里，
`dom` 錨點量不到裡面的元素，只能量外層容器，或者用 `synthetic` / `relative` / `derived` 手寫位置。

**建議**：別追求把介面畫得像。用通用骨架勾出結構——一個 `surface` 面板、幾個 `control` 按鈕、幾條 `rail`
滑軌——再讓字幕把意思講清楚：每一步只講一件事，用 `pointTo` 把字幕連到它講的那個框，用 `highlight` 和
`reveal` 標出「現在看這裡」。這正是宿主思索的做法：骨架負責「在哪」，文字負責「是什麼、為什麼」。

### player.layout（實驗，只讀）

清單宣告 `"experimental": ["player.layout"]` 後，通過已有 `mount(container, ctx)` 的
`ctx.getLayout(): FoliumPlayerLayout | null` 讀取快照，佈局變化併入已有 `ctx.onChange(listener)` 通知。
此成員仍是 **EXPERIMENTAL (`player.layout`)**；
沒有單獨的 `folium.experimental['player.layout']` 服務。型別定義在 `src/mods/folium/contract.ts` 的 Experimental 段。

- `bounds` 是播放頁範圍，`insets: { top, right, bottom, left }` 是相對該範圍四條邊的安全預留畫素。
  模組先應用 `insets`，再依据 `obstacles` 逐個做矩形相交判斷；區域性面板不會把所在整列都變成禁區。
  當前僅自定義標題欄提供頂部 56px 預留（按播放頁高度裁剪），其他方向為 0；區域性控制元件由障礙物矩形表達。
- `obstacles` 每項只有粗粒度 `role`、`kind: 'control' | 'reveal-area'`、`rect`，不暴露內部元件 id。
  `role` 可為 `navigation`、`window`、`playback`、`now-playing`、`panel`、`notification` 或其他字符串。
  障礙物**不保證完整，數量、順序和 role 都不承諾相容**；同一 role 的多個矩形不能合併為一個大框。
- `FoliumLayoutRect` 是 `{ left, top, width, height }`：座標為**視口 CSS 像素**，原點在視口左上角，
  與 `getBoundingClientRect()` 一致。`bounds` 和所有障礙物使用同一座標系，障礙物已裁剪到 `bounds` 內。
  快照深凍結，數值未變時引用不變。
- 清單未選用、非播放頁、舞臺已解除安裝、設定預覽、OBS 或匯出場景返回 `null`。
  無佈局訂閱或首次測量尚未完成時也返回 `null`；訂閱啟動測量後會通知新快照。
  靜態歌詞播放頁仍有原生控制元件，因此仍提供佈局。
- 只有選用了 `player.layout` 的模組通過 `ctx.onChange` 訂閱時才測量；單獨呼叫 `getLayout()` 不啟動測量。
  動畫、滾動、resize 共用 80ms 合併測量，不逐幀更新 React；`ctx.onChange` 還會通知其他上下文變化，
  可以比較快照引用來跳過無關更新。停用模組自動移除訂閱；最後一個佈局訂閱取消或離開播放頁後停止監聽/測量。

返回按鈕保留完整 **120×120** 的滑鼠喚出區域，而不只是按鈕點選區域。滑鼠在 `app.overlay` 的模組內容
上移動不會穿透並喚出背後的返回按鈕，模組應避開這塊區域。標題欄預留為**整條寬、56px 高**，
僅在自定義視窗標題欄啟用時出現；使用原生視窗邊框或瀏覽器時不預留這一條。

此介面不能修改原生控制元件、重排、隱藏或替換原生條目，也不提供原生 DOM。
模組自己的完整元件仍掛在已有 `stageLayers` 的 `app.overlay` 槽位（需 `stageLayers`）；
樣式與互動由模組負責，通過現有 ShadowRoot 隔離，不增加另一套浮層渲染介面。

```js
export default function activate(folium) {
  if (folium.env.context !== 'main') return;
  folium.registries.stageLayers.register({
    id: 'conversation', slot: 'app.overlay',
    mount(container, ctx) {
      // Mount your component and position only your own nodes from ctx.getLayout().
      const render = () => positionOwnOverlay(container, ctx.getLayout());
      const off = ctx.onChange(render);
      render();
      return off;
    },
  });
}
```

`dev/folium/player-layout-demo` 提供無帳號、無網路、可停用恢復的完整示例。

### remote.actions：獨立遙控視窗追加按鈕

清單宣告 `"experimental": ["remote.actions"]`，在主窗口的 `client` 預設入口註冊。
這是 **EXPERIMENTAL (`remote.actions`)**。
遙控視窗只接收可序列化的按鈕定義，由宿主繪製；模組程式碼及 `run()` 始終在主視窗執行。

```js
export default function activate(folium) {
  let count = 0;
  const handle = folium.experimental['remote.actions'].register({
    id: 'room-actions', order: 10,
    actions(context) {
      return [{
        id: 'like', label: { 'zh-TW': '房間點贊', en: 'Like in room' },
        icon: 'thumbs-up', count, disabled: !context.song,
        run() { count += 1; handle.invalidate(); },
      }];
    },
  });
  return () => handle.unregister();
}
```

- `actions(context)` 同步返回追加按鈕。上下文只有當前顯示的 `song: FoliumSong | null` 和
  `state: 'playing' | 'paused' | 'stopped'`。回撥應只計算定義，副作用放進按鈕的 `run()`。
- 註冊項有區域性 `id` 和可選 `order`；按鈕也有區域性 `id`，宿主為其加上模組及註冊項字首。
  `label` 是真正的多語言 `FoliumLabel`，由遙控視窗按自己的語言解析；`icon` 是 Lucide 圖示名。
  可選呈現欄位為 `disabled`、`pressed`、非負有限數 `count`、`tone: 'normal' | 'alert'`。
- `scope` 預設為 `track`：按鈕對應的顯示曲目已變化或當前沒有曲目時，舊點選不會執行。
  `session` 允許跨歌執行，適合停止試聽等會話動作。兩者都檢查註冊仍有效及最新 `disabled`。
- 狀態變化後呼叫當前註冊 handle 的 `invalidate()`，重新計算定義並重新整理已開啟的遙控視窗。
  它只重新整理模組按鈕，不改變原生命令，也沒有全域性 `ui.refreshRemoteControls()`。
  解除安裝後的舊 handle 不會影響同 id 的新註冊；停用模組會自動清理註冊及舊點選資格。
- 模組按鈕票據在相同註冊週期和按鈕 id 下穩定，計數、按下態等展示更新不會使第二次連續點選丟失。
  原生播放、切歌、進度條及其他按鈕仍直接傳送原有命令，不經過模組動作票據。
- 宿主在遙控視窗「更多」裡多出的「模組」頁繪製這些按鈕，原生按鍵的位置不變；空間不足時內部滾動；沒有模組加按鈕時這一頁不出現。
  顏色、尺寸、圖示和焦點樣式由宿主統一，計數在懸停或鍵盤聚焦時顯示為圓角標記。
  每模組的最終按鈕配額尚未凍結，宿主可限制過大的動作列表，模組應只提供少量必要動作。
- 只在獨立 Electron 遙控窗口裡顯示，主窗口裡沒有。
  不提供自由元件、輸入框或原生按鈕的替換、重排、隱藏、停用介面，也不授予額外播放許可權。

公開型別見 `src/mods/folium/contract.ts` 的 Experimental 段。
離線示例：`dev/folium/sample-remote-actions`，可檢查連續點選、鍵盤操作、狀態重新整理和停用恢復。

### platform.raw（實驗，1.7）

**後備方案。** 以使用者在 Folia 登入的帳號呼叫平臺後端自己的介面，只用於 Omni 還沒有提供的平臺專有能力（例如聽歌記錄）。
Omni 已經有的能力（搜尋、歌詞、歌單、喜愛……）用 Omni；其中有型別化介面的（搜尋、按 id 讀歌曲、歌詞、專輯與歌手）用穩定的
[folium.omni](#foliumomni17)，不要用 `platform.raw` 讀。

清單選用 `"experimental": ["platform.raw"]`，再宣告 `platform.<平台>.read`；要調改動帳號內容的介面還要 `platform.<平台>.write`（見[許可權表](#清單modjson)）。
平台 id 就是 Omni provider id；音源聲明瞭 `raw@1` 的平臺才能直通（見 [`docs/folium/sources.md`](../docs/folium/sources.md)），儲存庫裡隨包的音源目前都沒有宣告。下面的例子用 `netease`，它由外部音源模組接管。

```js
const platform = folium.experimental['platform.raw'];
platform.describe('netease');   // { supported: true, backend: { name, version } }：宿主釘住的後端庫
const { body, accountKey } = await platform.request('netease', 'user_record', { type: 1 }, { signal });
```

- **為什麼不是裸轉發**：後端帶著使用者的會話，任意轉發等於把 cookie 交出去，模組就能刪歌單、改資料。所以請求仍然經過 Omni，
  由平台的 provider 補上會話後發出，模組碰不到憑據。
- **`describe(providerId)`** 不需要許可權，說這個平臺能不能直通，以及後端庫的名字和版本（取自包本身，隨宿主更新）。
- **`endpoint`** 是釘住的後端庫自己的介面名（如 `user_record`、`listen_data_total`）。
  哪些能調由平臺自己的分類表決定（音源 `raw@1` 的接口表）：
  - 讀介面要 `read`：聽歌記錄與聽歌足跡、使用者資料與關注、歌曲、歌單、專輯、歌手、排行榜、搜尋、推薦等；
  - 寫介面另要 `write`：點贊、歌單增刪歌和改名、收藏、關注、聽歌上報、簽到等；
  - 永遠拒絕：登入、註冊、驗證碼、會話重新整理、帳號與繫結、裝置、改資料，以及能把任意請求轉發出去或解密流量的模組；
  - 表外的模組一律拒絕。這三種拒絕都是 `endpoint-denied`。需要表裡沒有的模組，提 issue。
- **`params`** 是純物件，值是 JSON 值，引數名以字母開頭、只含字母數字和 `_`，序列化後不超過 16 KB。後端當作請求選項讀的欄位
  （`cookie`、`proxy`、`realIP`、`domain`、`headers`、`timeout` 等）只能由宿主設。後端會原樣拼進上游請求路徑的引數
  （網易雲如 `album` / `artist_album` / `comment_music` 的 `id`、`user_detail` 的 `uid`、`summary_annual` 的 `year`）只收非負整數
  或純數字字串，免得 `../` 之類的值把帶著會話的請求引到表外的介面。不合這些規則的以 `TypeError`（message 以 `invalid-params:` 開頭）拒絕。
  指明「當前使用者」的引數（如 `user_record` 的 `uid`）不傳時宿主填上當前帳號的 id，所以模組永遠不需要知道使用者 id。
- **返回** `{ body, accountKey }`。`body` 是平台原始 JSON，cookie、token、密碼等憑據欄位在任意深度都已剝掉；它跟著釘住的後端庫變，
  不承諾穩定，按欄位防禦著讀。平臺用別的碼拒絕（登入失效和限流之外）不算失敗，原樣在 `body` 里。`accountKey` 與
  `folium.account.getState(providerId).accountKey` 一致，用它丟掉換號前的資料。
- **失敗**時以 Error 拒絕，`code`（也是 message）是下面之一：

  | code | 什麼時候 |
  | --- | --- |
  | `permission-denied:<許可權>` | 缺 `platform.<平台>.read`，或寫介面缺 `.write` |
  | `endpoint-denied` | 分類表不開放這個介面 |
  | `unsupported` | 這個平臺在這個宿主裡不能直通 |
  | `not-signed-in` / `session-expired` | 介面要登入而沒人登入 / 登入已過期 |
  | `vip-required` | 平臺說只有會員能看 |
  | `rate-limited` | 太頻繁：這個模組一分鐘內的請求超過 120 次（和 `folium.omni` 合計），或平臺自己說太頻繁 |
  | `network` | 連不上平臺或沒有按時回答 |
  | `account-changed` | 請求途中退出、換號或換了平臺，回答已丟棄 |
  | `aborted` | `options.signal` 中止（底層請求隨之中止），或模組已經停掉（停掉時還在途中和排隊中的請求由宿主中止） |
- 每個模組同時最多 8 個請求在途，再多的按先來後到排隊，等前面的回來再發，不會失敗；排隊中的請求同樣算進每分鐘的 120 次，
  也能用 `signal` 中止。這兩項額度按模組 id 計、在整個頁面裡只有一份：過載或停用後再啟用模組，不會重置這一分鐘的計數。
  這份額度和 `folium.omni` 共用（見[額度與時限](#額度與時限)）；`platform.raw` 不算進按音源的所有模組合計，宿主也不另加回答時限（由平臺的請求自己的時限管）。
- 呼叫的介面 Omni 已經有對應能力時，開發者日誌裡提示改用 Omni（每個介面第一次呼叫時一條）；`folium.omni` 有對應方法的直接點出它
  （例如 `song_detail` 提示 `folium.omni.resolveSongs`），沒有的寫明「還沒有型別化介面」。宿主的日誌只記平臺、介面名和結論，不記引數。
- 只在主視窗可用，匯出窗口裡訪問會拋錯。啟用確認視窗和模組面板的展開行用一句話寫明模組能以使用者的帳號讀取（或改動）哪個平臺的資料。

完整示例：`dev/folium/sample-account-console` 用 `user_record` 讀聽歌排行，排行記在 `accountKey` 下，換號時丟掉。

## internals（自由度出口）

`folium.internals` 直接給出宿主內部物件：`React`、`ReactDOMClient`、各 zustand store（`stores.playback` 等）、
`omni` 本體、原始 visualizer 登入檔。**沒有任何相容承諾**，任何一個 Folia 版本都可能改。

前提是清單寫了 `folia` 版本範圍（就像 Forge 模組要釘死 MC 版本），否則訪問即拋
`internals-require-folia-range`；確認視窗與模組面板都會標出「使用內部介面」。只在主視窗可用。

如果一個 internals 用法在多個模組裡反覆出現，說明它該變成穩定的登入檔、事件或服務——請提 issue。

拿 `internals.omni` 讀線上音源（搜尋、按 id 讀歌曲、歌詞、專輯與歌手）的，1.7 起改用穩定的 [folium.omni](#foliumomni17)：它有額度、不交出音訊地址，
在 Folium 1.x 里只增不改。`internals.omni` 照舊在，Folium 2 和整個 `internals` 一起去掉。

## 缺失條目

使用者選中了某個模組的歌詞動畫或背景後，那個模組被停用或解除安裝時：**已儲存的選擇不會被改寫**，介面先顯示預設項，
並提示「來自未執行的模組 X」；模組重新啟用後自動恢復。佇列裡來自模組 provider 的歌同理，只是暫時不能播放。
應用開啟時沒趕上第一屏的模組也是這樣：第一屏先顯示預設項，它啟動完就換回來。
模組施加的均衡器曲線同理：模組停用或解除安裝期間播您自己的音效，曲線保留，音訊效果器裡標出它來自哪個模組，重新啟用後自動恢復；
模組過載（沒改檔案，或開發目錄裡改了檔案）、應用開啟時沒趕上第一屏都不影響聲音；使用者模組目錄裡的模組改了檔案要重新確認，確認之前它的曲線和停用時一樣暫停
（見 [folium.equalizer](#foliumequalizer17)）。

## 版本與演進

- 清单里的 `folium: 1` 是 major；宿主通过 `folium.host.folium.minor` / `api.host.folium.minor` 暴露 minor。`folium: 1` 的模组读到 Folium 1.10，契约里的每个成员 1.10 的宿主上都有；
  用到 1.7 新加的成员时先检查 `minor >= 7`，用到 1.8 新加的成员时先检查 `minor >= 8`，用到 1.9 新加的成员时先检查 `minor >= 9`，用到 1.10 新加的成员时先检查 `minor >= 10`，旧宿主上没有它们。
- 1.x 内只做新增：可选的清单字段、新注册表、新事件、新服务方法、新权限、新设置字段类型、新公开 part。
- DTO（`contract.ts`）字段只增不减；宿主内部类型不出现在任何稳定契约里。
- 删除或改变语义必须升 major；之前至少有一个 minor 在日志里标记废弃。
- 实验接口可以在任何 minor 变动；稳定下来后原名字保留，`experimental` 里的选用变成空操作。
- Folium 2 要去掉的名字在 1.x 里照旧能用：为 Folium 1.5 写的模组不用改，用到一个旧名字，「设置 → 模组」里这个模组那一行提醒一次。
  旧名字和现在的写法见 API 参考的[仍可用的旧名字](../docs/folium/api.md#仍可用的旧名字)，`npm run folium:check` 也会列出来。
- 模组停掉之后，它原来那个 `folium` 对象的 `register` 和 `events.on` 不再生效；挂载结束之后经 `ctx` 订的监听同样不再生效。
- 监听属于订阅它的那一次挂载：同一个函数在两处挂载里各订一次，每次变化各调用一次。

**Folium 2.2 的變化**（只加不改，為 2.1 寫的模組不用改）：

- 音源模組的 `lyrics@1` 加一個可選成員 `getArtistAliases(songs)`：按歌手 id 答這些歌的歌手在音源資料裡登記的別名（原文名、外文名），
  宿主跨源配歌詞、配資訊時，用它讓寫法不同的同一位歌手對上。別名只取歌手自己的資料，不讀歌的簡介、歌詞、專輯名。
  不寫它的音源宿主不問；2.1 及更早的宿主不認它，寫了也照常載入。見 [sources.md](../docs/folium/sources.md) 的「歌手別名」。

**Folium 2.1 的變化**（只加不改，為 2.0 寫的模組不用改）：

- 清單加兩個可選欄位 `repository`、`bugs`（https 連結，只限 `folium: 2`），「設定 → 模組」的詳情與出錯提示旁的「向作者意見回饋」用它們，讓使用者把模組的問題帶給作者，而不是 Folia 主儲存庫。
  `folium: 1` 的模組凍結在 1.10，不能寫這兩個欄位；面板改用模組市場登記的來源儲存庫。

**Folium 2.5 的变化**（都是新增，为 2.4 写的模组不用改）：

- 播放页场景：`folium.visualizer` 的 `listScenes` / `getScene` / `setScene`（读不需要权限，写需新权限 `visualizer.scene`），通知事件 `visualizer.sceneChanged`。只切场景，场景自己的画质、设置和座位图不动。稳定。见[场景](#场景25)。
- 只读分析：`folium.analysis` 的 `getBeats` / `getDrums` / `getVocalEnvelope`，只读缓存、不启动分析，没有时回 `null`；不需要权限。见[只读分析与实时音频](#只读分析与实时音频25)。
- 实时音频：根上的 `folium.audio`（`getPower` / `getBands` / `getSpectrum`），任意模组可读，不需要权限。见[只读分析与实时音频](#只读分析与实时音频25)。
- `folium.playback.getState()` 多了当前歌曲的 `coverUrl`（和 `song.coverUrl` 一样；`song.coverUrl` 及 `getQueue()` 每一行歌曲里的封面从 Folium 2.4 起就有）。

**Folium 1.10 的变化**（都是新增，为 1.9 写的模组不用改）：

- 螢幕上的主題：`folium.theme` 加 `getCurrent`、`getOverride`、`fromColors`、`apply`、`release`，通知事件 `theme.overrideChanged`；新許可權 `theme.write`（`apply`、`release` 需要，別的不需要）。
  模組的主題是蓋在歌曲主題上的一層，不寫使用者的主題、歌曲主題快取和同步，使用者一選主題就撤下。穩定。見 [folium.theme](#foliumtheme110)。

**Folium 1.9 的變化**（都是新增，為 1.8 寫的模組不用改）：

- 返回一層：`folium.ui.back()`，和按一下 Esc 相同，返回宿主有沒有接。穩定，不需要許可權。見 [folium.ui.back](#foliumuiback19)。
- 播放器面板標籤的圖示：`playerPanelTabs` 的定義加可選的 `icon`（lucide 圖示名）。穩定，舊宿主忽略它。見 [playerPanelTabs](#playerpaneltabs)。
- 背景型別與動畫強度：`folium.visualizer` 的 `listBackgrounds`、`getBackground` / `setBackground`、`getAnimationIntensity` / `setAnimationIntensity`，
  通知事件 `visualizer.backgroundChanged`、`visualizer.animationIntensityChanged`；新許可權 `visualizer.background`、`visualizer.animationIntensity`（寫需要，讀不需要）。
  穩定。見[背景型別與動畫強度](#背景型別與動畫強度19)。

**Folium 1.8 的變化**（都是新增，為 1.7 寫的模組不用改）：

- 歌詞畫布的全域性渲染質量：`folium.visualizer`（`getRenderQuality`、`setRenderQuality`）與通知事件 `visualizer.renderQualityChanged`；新許可權 `visualizer.renderQuality`（寫需要，讀不需要）。
  只管「效能與動效」裡的全域性擋位，各樣式自己的覆蓋不經過 API。穩定。見 [folium.visualizer](#foliumvisualizer18)。
- 歌詞動畫模式、內建模式的樣式引數與智慧動感效果：`folium.visualizer` 的 `listModes`、`getMode` / `setMode`、`getTuning` / `setTuning`、`getBeatEffects` / `setBeatEffects`，
  通知事件 `visualizer.tuningChanged`、`visualizer.beatEffectsChanged`，`visualizer.modeChanged` 多了 `origin`；新許可權 `visualizer.mode`、`visualizer.tuning`、`visualizer.beatEffects`（寫需要，讀不需要）。
  智慧動感模式開關本身和畫面開銷一類的設定仍只歸使用者。穩定。見 [folium.visualizer](#歌詞動畫模式樣式引數與智慧動感效果)。

**Folium 1.7 的變化**（都是新增，為 1.6 寫的模組不用改）：

- main 入口向本模組 client 推送消息：`api.rpc.send(name, payload)` 與 `folium.rpc.on(name, listener)`。穩定，不需要許可權。見 [main 入口向 client 推送消息](#main-入口向-client-推送消息17)。
- 金鑰類設定欄位：`FoliumSettingType` 加 `secret`（只用於設定分割槽），值由主程序加密保管，經 `folium.secrets` / `api.secrets` 讀寫，
  不進設定值、視覺配置匯入匯出和匯出視窗。穩定，不需要許可權。見[金鑰欄位](#金鑰欄位secret17)。
- 登入狀態：`folium.account.getState(providerId?)` 與通知事件 `account.changed`，只給狀態、暱稱、頭像和不透明的 `accountKey`。穩定，不需要許可權。見 [folium.account](#foliumaccount17)。
- 實驗介面 `platform.raw`：經 Omni 以使用者的帳號呼叫平臺後端的原始介面，新許可權 `platform.netease.read` / `platform.netease.write`。
  清單校驗多兩條：宣告 `platform.*` 許可權必須同時選用 `platform.raw`，宣告 `write` 必須同時宣告 `read`。見 [platform.raw](#platformraw實驗17)。
- 命令可以放進系統級全域性快捷鍵：`FoliumCommandDef.globalShortcut`，只對沒有引數的命令有效，鍵由使用者在設定裡按下組合鍵選定（一般兩個以上修飾鍵，規則由宿主管），原生 Wayland 下暫不提供。
  穩定，不需要許可權。見[系統級全域性快捷鍵](#系統級全域性快捷鍵globalshortcut17)。
- 經 Omni 只讀線上音源：`folium.omni`（`listProviders`、`searchSongs`、`resolveSongs`、`describeSong`、`getLyrics`、`getAlbum`、`getArtists`、
  `resolveCollection`、`getTracks`、`getArtistAlbums`），以使用者在 Folia 登入的平臺帳號發請求，按模組限額。穩定，不需要許可權。見 [folium.omni](#foliumomni17)。
  隨之：歌曲 `ref` 的池從 2,000 條擴到 5,000 條；`platform.raw` 的額度和 `folium.omni` 共用，改為按模組 id 計，過載模組不再重置這一分鐘的計數。
- 整表替換播放佇列：`folium.playback.replaceQueue(songs, { expectedVersion })`，按佇列版本條件提交，全有或全無，結束私人 FM。穩定，新許可權
  `playback.queue`。隨之：`FoliumQueueSnapshot.version`；`playback.queueChanged` 多出 `version` 與 `byThisMod`，automix 過渡結束時也發一次；
  替換後宿主提示是哪個模組換的，並可以撤銷。見[服務](#服務)。
- 宿主的圖形均衡器：`folium.equalizer`（`getState`、`setMode`、`applyCurve`、`releaseCurve`）與通知事件 `equalizer.changed`；新許可權 `equalizer.control`（寫需要，讀不需要）。
  模組的曲線是獨立於使用者音效的一層，不寫使用者的自定義欄位，不開啟總開關。穩定。見 [folium.equalizer](#foliumequalizer17)。
- 示範模組：`dev/folium/sample-account-console` 演示推送訊息、金鑰欄位、登入狀態、`platform.raw` 和全域性快捷鍵；`dev/folium/sample-omni-console` 演示 `folium.omni`；
  `dev/folium/sample-playback-console` 演示 `replaceQueue`（把佇列倒過來）；`dev/folium/sample-equalizer-console` 演示 `folium.equalizer`。

## 從 UI 安裝與管理

「設定 → 模組」（和命令面板裡的「模組」）是一個仿 VS Code 擴充套件檢視的介面：左邊是已安裝的模組和模組市場合在一起的列表，右邊是選中模組的詳情；窄時只有一欄，點開一項進詳情、帶返回。程式碼在 `src/mods/market/`，主程序一側在 `electron/modSystem/market.cjs`。

- **列表**：沒有搜尋詞時分段列出「有更新」「版本宣告過期」「已安裝」、按分類分組的市場模組、「Awesome-Folia · 外部作品」，每段可以摺疊。搜尋框支援篩選詞 `@installed` `@updates` `@enabled` `@disabled` `@builtin` `@source` `@beta` `@awesome` `@expired` `@category:<id>`，其餘的詞都要命中（名稱、id、作者、描述、分類、標籤）。
- **從市場安裝與更新**：主程序按目錄裡的地址下載（只接受市場站點 `/downloads/` 下的地址，大小上限同下面的 zip），校驗 SHA-256，再交給同一個 zip 安裝器，並多查三項：包裡的模組 id、簽名渠道（正式釋出要「官方認證」，先行測試要「先行測試」）、簽名摘要都必須和目錄登記的一致，不一致就不換入（`market-id-mismatch`、`market-signature:*`、`market-digest-mismatch`）。信任錨定在應用內建的公鑰上，目錄只是一張清單。裝好後照常彈原生確認窗；原來啟用著的模組更新後同樣要再確認。「全部更新」逐個進行。
- **檢查更新**：啟動約一分鐘後讀一次目錄，之後最多每 6 小時一次（「⋯」選單裡的「自動檢查模組更新」可以關）；命令面板有「開啟模組市場」「檢查模組更新」。目錄在 `userData/mod-market/` 快取 10 分鐘，帶 ETag；離線時用上次的目錄並註明。
- **解除安裝**：只處理使用者模組目錄裡的模組（`user` 與 `override` 層）。原生確認後先停用、解除安裝執行時，再把資料夾移進回收站（`shell.trashItem`，不直接刪除），清掉啟用與放行記錄；資料目錄保留。卸掉內建音源的覆蓋副本後回落到內建副本。
- **意見回饋問題**：詳情頁頭、「⋯」選單和錯誤提示旁都有「意見回饋問題」。地址依次取清單的 `bugs`、由 `repository` 推出的 issues 頁、市場目錄登記的儲存庫；內建模組指向 Folia 的 issues，官方模組指向 folium-compound 的 issues。
- **版本宣告過期**：`folia` 範圍只是上界不滿足（`<`、`<=`、`^` 的主版本、低於當前的精確版本）、下界都滿足時，模組停在 `host-range-expired`，不報 `host-version-mismatch`。點「仍然嘗試載入」（或該段的「全部嘗試載入」）彈原生確認，寫明宣告的範圍、當前版本和意見回饋地址；確認後按內容摘要記一條放行，照常載入，並標「強制載入」。模組檔案變了，放行隨之失效。可以在「⋯」裡撤銷。下界不滿足（`too-old`）或範圍寫錯的不給放行。啟用一個只是範圍過期的模組時，這條說明並進啟用確認窗，一次確認就夠。
- **開啟模組目錄**：「⋯」選單裡的按鈕，開啟使用者模組目錄 `userData/mods`（打包版為 `%APPDATA%\Folia\mods`）。
- **拖放 zip 安裝**：把 `.zip` 拖到模組檢視上；`mod.json` 可以在根目錄或唯一頂層資料夾裡。
  - 安全校驗：拒絕路徑穿越與絕對路徑；壓縮包 ≤ 96 MB，解壓後 ≤ 96 MB，單檔案 ≤ 64 MB（Folium 2.0 方案 §6.2：音源模組的依賴歸檔是一個大檔案），條目 ≤ 2000。
  - **原子安裝**：先解壓到 `userData/mods/.staging/` 校驗（清單、宣告的 `main` / `client` 檔案必須存在），通過後才換入；
    失敗則回滾，舊版本原樣保留。
  - 同 id 覆蓋即升級；內容指紋改變後模組保持停用，直到重新確認。
- **佔用與清空快取**：聲明瞭 `filesystem.data` 的模組，詳情的「執行狀態」頁籤裡會顯示「資料 X」「快取 Y」兩行和「清空快取」按鈕。
  - 只在開啟這個頁籤時統計，停用的模組也能查、能清。統計只算普通檔案，不跟隨符號連結或 junction。
  - 「資料」是整個 `mods-data/<id>`（含 `api.storage` 的資料檔案和 1.7 起的金鑰檔案 `secrets.json`），「快取」是 `mods-cache/<id>`。
  - 「清空快取」刪除快取目錄裡的所有內容，保留目錄本身，然後重新統計，並在面板上方的提示條裡報告釋放了多少。快取為 0 或目錄不存在時按鈕不可用。
    快取目錄的位置上是一個檔案或目標已經不在的連結時（這時模組讀 `paths.cache` 會一直拋錯），面板顯示快取目錄已損壞，按鈕可用，
    清空會刪掉這個條目本身（不跟隨連結），模組下次讀取時重新建出目錄。指向現存目錄的連結照常可用，只是不統計。
    執行中的模組佔著某些檔案刪不掉時，其餘照刪，並提示「快取未能全部清空」（`cache-clear-partial`），停用模組後再試。
  - 這兩項操作走 `window.electron.mods` 上的面板 IPC（`getModStorageUsage` / `clearModCache`，通道 `folia-mods:storage-usage`、
    `folia-mods:clear-cache`），和 `folium.storage` 用的儲存 IPC 一樣，以渲染程序傳來的模組 id 為準：同一個渲染程序裡的模組程式碼
    理論上也能呼叫它們，去查或清別的模組的快取。
    這與[安全宣告](#安全宣告重要)裡的邊界一致：client 能讀寫介面裡的一切，許可權不是安全邊界。

## 穩定性約束

- 單模組載入失敗不影響宿主與其他模組；依賴圖損壞只波及相關子圖。
- **開銷看得見**：模組面板裡每個執行中的模組展開後寫著啟動用了多久、執行時每秒約用多少毫秒、出錯幾次在幾個地方，
  以及 Node 入口在主程序裡用掉的時間；慢的標「慢」（啟動滿 1.5 秒或過了 5 秒還沒啟動完、執行時每秒滿 240 毫秒、主程序裡一次呼叫滿 100 毫秒）。
  這些數是宿主呼叫模組時順手記的，面板關著的時候不讀也不畫。宿主不會因為慢關掉任何東西。
- **安全啟動**：應用開啟、有模組要啟動時，主程序在使用者資料目錄寫一個啟動記號（`mod-start-note.json`）；
  每個模組的介面程式碼都啟動完（或過了 5 秒時限）、第一屏也掛載完之後撤掉。下次開啟時記號還在，說明上次沒有啟動完：
  宿主在執行任何模組程式碼之前問一次「這次要不要不帶模組啟動」（一個模組都沒啟用時不問，直接撤掉記號）；回答之前，誰來要求載入都不執行模組。
  選「不帶」只管這一次執行，不改任何設定，這期間模組面板裡啟用著的模組顯示為「這次沒有啟動」。
  啟動還沒完就正常退出（使用者退出、系統關機、更新重啟）也撤掉記號，只有被殺掉、當機、卡住才留著：啟動期間頁面每秒告訴主程序一次「我在響應」，
  退出時最近 3 秒聽到過就撤，頁面已經不出聲（可能卡在某個模組上）就留著。記號刪不掉時另寫一個檔案把它作廢，不會每次啟動都問。
- **視窗沒有反應**：有模組在執行時視窗卡住，宿主彈一個系統對話方塊，可以繼續等，也可以不帶模組重新開啟視窗（同樣只管這一次執行）。
  卡在啟動階段又選了「不帶模組重新開啟」的，啟動記號留著，下次開啟會問。
- 每次載入週期先停用當前模組再重新啟用，不會疊加多代定時器與監聽器。
- 匯出會話全域性互斥（`export-already-running`）；取消 / 失敗時清理 ffmpeg 程序、離屏視窗與半成品檔案。
