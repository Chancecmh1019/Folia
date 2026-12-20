# Dedicatus

Folia 的架構檢查和 lint。檢查發現的每個問題都帶一個程式碼，比如 `D102`。程式碼的名字和級別以 [`codes.mjs`](codes.mjs) 為準。

## 怎麼跑

| 命令 | 做什麼 |
| --- | --- |
| `npm run dedicatus` | 模組圖檢查（分層邊界、迴圈依賴、入口閉包）和登記表驅動的專案規則。本機有 `origin/main` 時會拿它當比較基點（見下面的“和目標分支比”），約 6 秒。加 `--no-base` 只看當前程式碼，一兩秒。不需要裝依賴 |
| `npm run lint:install` | 安裝 ESLint 的隔離環境（`dev/dedicatus/lint/`）。第一次使用、或者它的 lockfile 變了以後跑一次 |
| `npm run lint` | ESLint（帶型別資訊的檢查）。有比較基點時只檢查改過的檔案（2～3 GB 記憶體，二十秒以內）；`--no-base` 時全倉檢查，約 2 分鐘、7 GB 記憶體，記憶體小的機器會 OOM |
| `npm run dedicatus -- --all` | 上面兩樣一起跑 |
| `npm run dedicatus -- --prune` | 刪掉基線裡已經修好的條目；順帶把 D123 登記表（`platformNamePlaces.mjs`）裡偏高的行數降到現在的數 |
| `npm run lint:prune` | 刪掉 ESLint 抑制檔案裡已經修好的條目。預設只看這次改過的檔案（目標分支同 `lint:fix-style`），已經不存在的檔案的條目總會刪掉；改了全倉都受影響的規則配置後用 `-- --all` 全倉清一次（7 GB 記憶體） |
| `npm run dedicatus -- --migrate-renames` | 挪了文件（git 能認出的改名）以後，把基線和抑制檔案裡的舊路徑換成新路徑 |
| `npm run dedicatus -- --adopt-moved` | 拆了檔案以後，把新檔案裡搬過去的舊違規登記進基線和抑制檔案，並刪掉舊檔案裡記多的條目 |
| `npm run lint:fix -- <路徑>` | 自動修復。必須給路徑 |
| `npm run lint:fix-style` | 只修這次改過的檔案的排版（縮排、引號、換行），不改程式碼的意思。舊風格的檔案只修沒記舊賬的那幾條規則（和 CI 追究的一致），改了名的按舊路徑找舊賬。目標分支先找指向主儲存庫的遠端，`--base <ref>` 可換。開 PR 前跑一次。隔離環境沒裝時先裝 |

其他引數：`--json`、`--github`、`--base <ref>`、`--no-base`、`--show-known`、`--mode report|enforce`。

## 規則從哪來

- **分層邊界**（1xx、2xx）：規則在 [`rules.mjs`](rules.mjs)。程式碼地圖 `docs/CODEMAP.md` 也讀這份規則。
  - Folium 2.0 的音源模組（`sources/<id>/`）三條：D130 不 import 宿主（`src/`、`electron/`、`shared/`），D131 宿主只有
    `src/services/onlineMusic/web/*` 可以 import `sources/*/core`，D132 音源之間不互相 import。D130、D132 連 `import type` 也算
    （規則帶 `types: true`：它們管的是編譯邊界，`sources/` 只對著 `mods/folium.d.ts` 和 kit 編譯），其餘規則只看值匯入。
    D133：宿主的匿名歌詞保底包（`packages/lyric-fallback`，別名 `@folia/lyric-fallback`）只有 `src/services/lyricFallback/` 取用
    （包自己的文件和 `test/` 除外），連 `import type` 也算：什麼時候能問一個平臺、請求怎麼發出去都在那個目錄裡。
    D110（介面與狀態層不直連平臺）同時查 `src/services/onlineMusic/**` 的 Provider / Transport、平臺登記表 `providerRegistry.ts` 和 `sources/**`。
  - 連 `import type` 也算的還有：D105（wall 引擎）、D110、D113、D115、D201–D207（library 的分層）。這幾條說的是兩層互不認識，
    型別上認識了，改一邊同樣牽動另一邊。D101–D104 只看值匯入。
  - 一條邊只按第一條命中的規則報，點名檔案的規則（D113、D115）排在管一整片目錄的前面。
  - D113 兩條：`src/**` 不 import 舊的 `lrcParser` / `yrcParser` 包裝；歌詞多來源編排（`autoMatchBestLyric`、`lyricMatchSources`）不 import omni。
    D115：`src/services/onlineMusic/failure/**` 不 import 別的 service（`onlineMusic` 根上的共用文件除外）和 `sources/**`。
    包名匯入的 kit（`@folia/folium-source-kit`）經模組圖的別名進圖；`sources/` 裡對 npm 包的匯入不進圖，由建置指令碼按宣告管（`dev/sources/README.md`）。
- **目錄歸屬存疑**（D190）的例外：用相對路徑 `import.meta.glob` 收集同目錄檔案的登入檔挪不了目錄，登記在 [`rules.mjs`](rules.mjs) 的 `GLOB_PINNED_REGISTRIES`，指向它們的邊不報 D190（現在只有 `tuningRegistry.ts`）。單測核對登記的檔案還在用這種 glob。
- **迴圈依賴**（D301）：只看模組載入時就會執行的匯入。`import type`、只有動態 `import()` 的邊不算。
- **`@note` 註釋被改動**（D506）：拿 diff 和比較基點比。docs/repository-layout.md 規定，沒有明確指令時不能刪除、改寫或翻譯 `@note` 註釋。保護範圍是整條註釋，包括 `@note` 那一行和緊跟在後面的註釋續行。
  - 得到明確指令的改動登記在 [`noteApprovals.json`](noteApprovals.json)，和改動放在同一個 PR 里：在 `approvals` 里加一條 `{ "file": "<改動後的路徑>", "reason": "<改了什麼>", "approvedBy": "<誰給的指令，PR 或 issue 連結>" }`，那個檔案裡的 `@note` 改動就不報 D506。刪掉的檔案寫原路徑。
  - 只認這次 diff 新加的條目（和比較基點上的表比；改過任何欄位的舊條目也算新加的，審查時一樣要看），一條只放行它點名的一個檔案；沒點名的檔案照報。合進 main 以後條目成了基點上的舊條目，不再放行以後的改動，留在表裡當記錄，嫌長可以清掉。
  - 缺欄位的條目不放行，報在登記表上；當前的表讀不出 JSON 時也報在登記表上，一個檔案都不放行；基點上的表讀不出時分不出哪些是新加的，也一個都不放行。
  - 不用提交信息里的 trailer：CI 檢出的是 PR 的合併提交、只取兩層歷史，PR 自己的提交信息看不到，squash 合併時也會丟。
- **帳號憑據寫入點**（D604）：代表“誰登入著”的 `token`、`userid`、`cookie` 只能在 [`credentialWriters.mjs`](credentialWriters.mjs) 登記過的函數里寫，每個函式還限定能寫哪幾個鍵（`*` 只放行執行時才知道的鍵）。起因是 #1104：處理每個響應的函式都能改寫登入帳號。新加一處寫入要先登記，並說明它是只在確認的登入之後呼叫，還是自己擋掉了帳號項。
  - 檢查得到：`writeProviderSessionValue`（含改名匯入）、`localStorage.setItem(getProviderSessionKey(…))`，以及酷狗橋接層的會話物件（`sessionCookies`、`cookies`、`ensureCookies()` 和它們的別名，只在那個檔案裡認）的成員賦值、整個重新賦值和 `Object.assign`。
  - 檢查不到：其他平臺主程序裡的會話儲存庫（spotify、ytm、bodian、fnmusic、QQ 包內部）、經中間變數拼出來的儲存鍵、解構賦值、刪除和清空。按函式名放行，登記過的函數里註冊的回撥也算在它名下。
- **ESLint**（4xx）：配置在根目錄的 [`eslint.config.mjs`](../../eslint.config.mjs)，包括 `typescript-eslint` strictTypeChecked、react-hooks、風格規則，以及本地外掛 [`eslint/plugin.mjs`](eslint/plugin.mjs) 裡的專案約定規則。沒有專門程式碼的規則統一報 D490，並附上規則 id；`no-unnecessary-condition` 單獨報 D491（warning，只提醒：一半是防執行環境的寫法）。
  - 測試檔案（`test/**`、`*.test.*`、`*.spec.*`）不管型別感知的嚴格規則和非空斷言、`any`，只留抓漏寫 await 之類真 bug 的幾條（`no-floating-promises`、`no-misused-promises`、`await-thenable`、`no-array-delete`、`no-for-in-array`）。2026-11-08 拿 open PR 演習時，PR 里的 D490 九成在測試檔案。
  - 解構時去掉一個欄位（`const { a: _a, ...rest } = obj`）不算沒用的變數（`ignoreRestSiblings`）；`no-control-regex` 關掉（這裡的控制字元正則都是清洗用的）。
- **Coven 流程**（8xx）：不由 `npm run dedicatus` 報，而是由 Coven harness（[`packages/coven/`](../../packages/coven/README.md)，Folia 的適配層在 [`dev/coven/`](../coven/README.md)）報，程式碼表在 harness 自己那裡：開 PR 前的阻斷項（D801–D807）、任務停下等人（D810–D813）、認領協議（D830–D832）、賬本增長（D841）。
- **獨立包不依賴宿主儲存庫**（D308）：`packages/` 下的包（現在只有 Coven harness）只能 import 包內的檔案和 Node 內建模組，以後才能原樣拆成獨立儲存庫。由契約測試檢查。

### 專案規則和它們的登記表

這些規則來自 issue、PR、文件裡反覆出現、已經定下來的不變數。每條都是“某件事只能在登記過的地方做”或“某份清單隻加不改”，登記表就是要改的地方，改動寫明原因，審查時看得見。

| 程式碼 | 規則 | 登記表 / 檢查 |
| --- | --- | --- |
| D306 | 首屏閉包不靜態引入重型包（three、pixi.js、animejs…）；放行的輕子路徑登記在 `LIGHT_SUBPATHS`（現在只有 `opencc-js/t2cn`） | `checks/startupWeight.mjs`（模組圖，進基線） |
| D307 | 應用程式碼只在登記的接入點引用 `src/mods/**` | `modIntegrationPoints.mjs` |
| D310 | 當前歌曲只在 `currentSong.ts` 改：鍵的賦值、拿歌或 null 調 `setCurrentSong`、`usePlaybackStore.setState`；`askForSong` / `showSong` 分兩步只在登記的函數里 | `registeredSites.mjs` |
| D112 | AI 文本服務的路由、橋方法、服務地址、設定名只在門面 `src/services/aiText.ts` 寫；主程序轉交請求的兩個檔案不寫服務細節 | `restrictedApis.mjs` |
| D124 | 登入視窗和共用的登入檔案不點名平臺（id 和名字讀配置時從 `sources/*/mod.json` 取） | `restrictedApis.mjs`（`eslint/sourcePlatforms.mjs`） |
| D131 | 主程序不 `require()` `sources/` 里的文件（import 由 `rules.mjs` 管） | `restrictedApis.mjs` |
| D446、D447 | store 里不建 MotionValue；`textShadow` 關鍵幀陣列只在 `wordGlow.ts` | `restrictedApis.mjs` |
| D514 | 不經確認進桌布模式只在 `useDesktopSettingsStore` | `registeredSites.mjs` |
| D515 | 思索的選擇器登記表和介面上的屬性對得上 | 契約測試（`contracts/ponderSelectors.test.ts`） |
| D612 | 主程序不調 `app.setDesktopName` | `restrictedApis.mjs` |
| D614 | 讀寫模組目錄的檔案用 `rawFs.cjs`；`builtinSources.cjs` 用普通的 `fs` | `restrictedApis.mjs` |
| D113、D115 | 歌詞解析經 parserCore、歌詞多來源編排不碰 omni；失敗分類不依賴別的 service 和平台 | `rules.mjs`（模組圖，進基線） |
| D114 | 登記的入口（folium 的 `services.ts`、`api.ts`）執行時會載入到的檔案裡，沒有應用 store 和只在主視窗裝的宿主層 | `closures.mjs`（`checks/closures.mjs`，模組圖，進基線） |
| D123 | 平臺自己的目錄之外點名平臺的行數只減不增 | `platformNamePlaces.mjs`（`checks/platformNames.mjs`，讀工作區，不進基線） |
| D201、D208–D211 | 點名檔案的 import 規矩：core 不含 React 的三層不 import `react` / `framer-motion`；registry 只引用契約和純規則；帳戶宿主不 import 元件；網格的首頁和歌手檢視不直接調資料 service；可注入的 core service 不自己裝配 omni、store | `importPins.mjs`（`checks/importPins.mjs`，按說明符查，進基線） |
| D309 | 非預設 suite 的 `entry.ts` 只靜態 import react，元件和 stage 都是 `React.lazy`；預設 suite 的靜態匯入限於清單 | `suiteEntries.mjs`（`checks/suiteEntries.mjs`，進基線） |
| D313 | store 之間的依賴只限登記過、寫明原因的邊（設定 store 經各樣式的 tuning 檔案夠到的也算） | `storeEdges.mjs`（`checks/storeCoupling.mjs`，模組圖，進基線） |
| D448 | `src/` 裡交給 `t()` 的字面量鍵都在 zh-TW 裡（自己給了 `defaultValue` 的不查） | `checks/i18nKeys.mjs`（讀工作區，不進基線） |
| D311、D312 | 播放路徑每次等待之後、寫播放狀態之前先在條件裡問起播令牌；不用 playQueue 引用判斷佇列換沒換 | `playbackTokens.mjs`（`stale-after-await`、restricted-apis） |
| D120、D121、D442 | `whole: true`、“已下架”、除錯掛件只在登記的函數里給出 | `registeredSites.mjs` |
| D440、D441 | 高頻回撥裡不無條件寫狀態；effect 裡註冊的東西要 cleanup | `hot-callback-state`、`effect-cleanup` |
| D443、D444 | 介面文字儘量走 i18n（D443 是 warning，不阻斷；品牌名、產品名、單位在 `eslint.config.mjs` 的 allow 裡，網址和“主機:連接埠”不算）；錯誤原文不直接進介面 | `ui-literal-text`、`error-text-in-ui` |
| D445、D508、D606、D607、D608、D609 | 只在登記的地方：按詞分割器、localStorage、`(window as any).electron`、同步 IPC、系統加密判斷、外鏈 | `restrictedApis.mjs`（含 #594 的明文例外） |
| D507 | 所有持久化的鍵登記在案，不改名不刪 | `storageKeys.mjs`（主程序、平臺會話）和 `src/services/settingsTransfer/settingDestinations.ts`（渲染程序，同一行寫去向）（契約測試） |
| D509 | 每種歌曲資源快取都有分表和清理分類 | 契約測試 |
| D510 | 以主程序為準的桌面偏好只經它的 store 寫 | 契約測試 |
| D511 | 外觀類 store 的每個持久化鍵寫明去向：進配置碼的哪個欄位，或者不進和原因；配置碼編碼的欄位和匯入認的欄位一致 | `src/services/settingsTransfer/settingDestinations.ts`（契約測試） |
| D512 | 外觀短鍵只加不改 | `appearanceShortKeys.mjs`（契約測試） |
| D513 | Folium 穩定介面只加不改，新增要升 minor | `checks/foliumApi.mjs`（diff 檢查） |
| D604 | 帳號憑據只在登記的入口寫 | `credentialWriters.mjs` |
| D605、D606 | 每個 IPC 通道登記信任級別、第一方通道校驗來源；preload 和主程序的通道對得上 | `ipcChannels.mjs`（契約測試） |
| D605 | 帶 preload 的視窗建好後過 `isolateFirstPartyWindow`（開不出別的視窗、導航不到應用以外的頁面）；視窗不關 `contextIsolation`、不開 `nodeIntegration` | `preload-window-isolation`、`restrictedApis.mjs` |
| D610 | 重建主視窗帶上播放交接快照 | `windowRebuild.mjs` |
| D611 | 不讀別的應用的憑據 | `checks/foreignCredentials.mjs`（diff 檢查） |
| D122 | 新平臺在各處登記齊 | 契約測試 |

契約測試在 `test/unit/dedicatus/contracts/`，跑在 `npm run test:unit` 裡，所以它們一開始就是阻斷的（不受 report 模式影響）；都是按現狀寫的，現在全部通過。

已知查不到的：

- D114 的閉包從模組圖上走。`folium.omni` 那條“連動態 import() 也到不了 omni”不走 `import.meta.glob` 的邊（`globs: false`）：
  經 visualizer 的 registry 收集的樣式 entry 走下去，machi 用到時才載入的那一塊能走到 `omni.ts`。
- D123 數的是行、比的只是數，繞得過去的六種寫法列在 `checks/platformNames.mjs` 檔案頭。
- D309 的 stage 判斷按 `entry.ts` 的文本認兩種寫法（內聯的 `React.lazy`，或同文件裡一行宣告的 const），別的寫法會誤報。
- D313 只認檔案之間的 import：經引數、回撥傳進來的另一個 store 看不到。
- D448 只認第一個引數整個是帶點的單引號字面量的 `t('a.b')`；模板串、拼接、變數裡的鍵不查。

- ESLint 的登記類規則都不看註釋；D605 的視窗部分按變數的引用找 `isolateFirstPartyWindow(變數)`：同一個變數先後裝兩個視窗、只隔離了一個看不出，隔離呼叫在走不到的分支裡、`BrowserWindow` 換了名字（`const { BrowserWindow: Win } = …`）或經子類建視窗也看不出；`will-navigate` 只要求處理函數里對事件調了 `preventDefault()`，放行條件對不對不查；`contextIsolation` / `nodeIntegration` 經展開（`...prefs`）帶進來的、鍵名是算出來的不查；D310 不數登記的函數里 `askForSong` / `showSong` 各有幾處。
- 按函式名放行（D121、D442、D604）：登記一個函式，等於放行它裡面（含匿名回撥）的所有寫法。`useCallback` / `useMemo` 包著的函式按變數名算。
- D121 把交給查詢函式（`.includes`、`.has`、`isX(…)` 等）、比較、下標的 `'taken-down'` 當成讀；交給別的函式的當成給出。
- D311 按原始碼順序近似判斷，不是真正的控制流分析。令牌直接交給被等待的函式（令牌本身或 `() => !overtaken()` 這樣的判斷函式）、再用 `if (!結果) return;` 判它交回的結果，算那一次 await 之後的複核（`const track = await resolve(…, stillWanted); if (!track) return;`）；令牌存進別的變數再判斷（`const fresh = stillWanted(); if (!fresh) …`）不算複核；守衛寫反了（`if (stillWanted()) return;`）也算複核。引用了令牌的函式整個算令牌，不管它多大。
- D440 只認 useState 的 setter、從 `use*Store` 取出來的 `set*`、store 的 `setState` / `getState().set*`；經 props 傳進來的寫入函式認不出。前面任何 `if (…) return;` 都算守衛，判空的提前返回也算。
- D442 只認字面的 `import.meta.env.DEV`，存進變數或用 `MODE`、`PROD` 判斷的守衛認不出（會誤報）。
- D605 “收 webContents 的判斷函式”是測試裡寫死的名單；內聯箭頭寫的 isTrusted 不核對。守衛工廠的本地包裝（`const guarded = (…) => createSenderGuardedHandler(…)`）只認同一個檔案裡、直接交回工廠結果的。
- D507 主程序的鍵認 `store.get/set/delete/has` 和渲染程序的 `saveSettings(鍵, …)`；主程序裡經變數傳來的鍵名認不出。
- D441 只看 effect 自己的函式體（巢狀函數里的註冊看不到），也不核對返回的函式是不是真的釋放了。
- D444 不管經 `t('鍵', { error: … })` 插進翻譯文案的原文。
- D608 只管“系統加密可不可用”的判斷在哪裡做，不管“app ready 之前不解密”。
- D611 是按詞匹配的 diff 檢查，只看新增的行。
- 挪動判定逐行比對：挪的時候每隔一行就改一行、或者只挪了一行長程式碼，這幾行不算挪過來的，上面的舊違規會當成新寫的報，`--adopt-moved` 也轉不過去。
- `lint:fix-style` 靠 git 認改名：沒 `git add` 的 `mv`、或者改動大到 git 認不出是改名的，新檔案按全新的算，整個檔案會被重排（CI 那邊同樣認不出）。先 `git mv` 再改。

ESLint 裝在隔離環境裡，釘住 TypeScript 6.0。原因是 typescript-eslint 要用 TypeScript 的編譯器 API，而專案用的 TypeScript 7 沒有提供。等 typescript-eslint 正式支持 TypeScript 7.1，就撤掉這個隔離環境。

不要用 symlink 把 `dev/dedicatus/lint/node_modules` 指到別的工作樹共用：`npm run lint:install` 是 `npm ci --prefix`，會先清空這個目錄，被指向的那份也跟著沒了。

### 測試、形式化模型和規則文件（7xx）

這一組管的不是產品程式碼，而是“規矩本身放在哪、怎麼寫”。都只讀工作區，不進基線：登記表是例外的唯一入口。

| 程式碼 | 規則 | 登記表 |
| --- | --- | --- |
| D701 | `test/unit` 下讀檔案內容（`readFileSync`、`readFile`、`createReadStream`、`?raw`）的測試要登記讀的是什麼：`data`（清單、語言表、夾具、生成物）、`execute`（取出來執行）、`contract`（登記表和原始碼對得上）。讀原始碼文本斷言“程式碼是這樣寫的”不在其中：那樣的測試定住的是寫法，行為沒變也會紅，行為變了未必紅 | `testFileReads.mjs` |
| D702 | 登記的模組都有有界窮舉模型，模型用 `explore()` 跑真的模組；`test/formal/` 下的模型都登記了 | `formalModels.mjs` |
| D703 | `docs/repository-layout.md`、`CONTRIBUTING.md`、本文件和各 skill 裡反引號寫的儲存庫路徑、`npm run` 指令碼都存在 | `ruleDocs.mjs`（例外寫原因） |
| D704 | `docs/repository-layout.md` 的 skill 索引和 `skills/` 目錄一一對應；`SKILL.md` 的 `name` 等於目錄名、有 `description` | 無 |

一條架構規矩想寫成測試時，先看它屬於哪一種，按這個順序選：

1. “誰不許 import 誰”“某入口載入不到某類檔案”：模組圖規則（`rules.mjs`、`closures.mjs`、`importPins.mjs`）。
2. “某個 API / 寫法只許在登記的地方出現”：ESLint 規則（`restrictedApis.mjs`、`registeredSites.mjs`）。
3. “某張登記表和原始碼對得上”：`test/unit/dedicatus/contracts/` 下的契約測試，失敗資訊帶 D 碼。
4. “動作的先後順序會改變結果”（狀態機、排隊和排程、靠計數或令牌認“還是不是剛才那一次”的非同步程式碼）：`test/formal/` 下的模型。
5. 其餘的行為：普通單測，執行程式碼、斷言結果。

形式化模型是有界窮舉：`test/formal/explorer.ts` 從初始狀態出發，把模型給的動作按所有順序走到給定深度，每一步查不變式、相鄰兩步之間的性質和“放著不管最後會怎樣”；狀態相同的路徑只走一次。它跑的是真模組（計時器、幀、儲存用假的），不是另寫的一份規格，所以查出來的就是程式碼的問題。跑法是 `npm run test:formal`，也在 `npm run test:unit` 裡。模型要斷言 `exhausted`（深度內走完了），否則只是抽樣。

已知查不到的：D701 只認 `test/unit` 下直接寫出的 `readFileSync(` 這類呼叫，改了名再調（`const { readFileSync: read } = fs`）的認不出；按檔案登記，登記為 `data` 的測試裡再加一條讀原始碼的斷言看不出來，靠審查；D702 只核對模型檔案裡出現了模組路徑並呼叫了 `explore`，模型的不變式夠不夠靠審查對著 `invariants` 看；D703 只認反引號裡以儲存庫頂層目錄開頭的寫法，不查符號名。
## 舊賬只減不增

- 已有的分層違規和迴圈依賴記在 [`baseline.json`](baseline.json)。已有的 ESLint 違規記在根目錄的 `eslint-suppressions.json`，按“文件 × 規則”計數。
- 修好一條舊違規以後，要用 `--prune` 或 `lint:prune` 把它從記錄裡刪掉，否則報 D002。
- 不要往基線和抑制檔案里加條目。CI 會拿它們和目標分支比較，多出來的報 D001。下面兩種情況有專門的命令，不算增加：
  - **挪文件**（git 能認出的改名）：跑 `--migrate-renames`，記錄裡的路徑跟著換。
  - **拆文件**（把一部分程式碼搬進新檔案，或者挪檔案的同時改了很多）：跑 `--adopt-moved`。新檔案裡登記的條目要同時滿足兩個條件才算搬家：不超過落在挪過來的行上的違規數；同一條規則在別處減少了同樣多。新寫的程式碼照樣要乾淨。
- 風格類規則（D430–D432）在本來就是舊風格的檔案裡不追究，等以後整個檔案一起格式化。

## 和目標分支比

有比較基點時，只追究這次 PR 帶來的問題。CI 上的比較基點是 PR 的目標分支，本機預設是 `origin/main`。還沒 `git add` 的新文件（遵守 .gitignore，跳過二進位制和 2 MB 以上的）也算這次新寫的，整個檔案都查。

比較基點上還沒有 `baseline.json` 或 `eslint-suppressions.json` 時（多半是本機的 `origin/main` 太舊，先 `git fetch`），報一條 D004 warning，說明這次沒查 D001，不悄悄跳過。

- 模組圖檢查：目標分支上本來就有的違規和環，不算這次的。
- ESLint：只檢查這次改過的檔案（沒碰過的檔案本來就不報，全倉跑只是白佔記憶體；每個檔案的結果和全倉跑一樣），只報落在**新寫的行**上的問題。挪過來的行（連續至少 2 行和別處刪掉的行一樣；單獨一行配上的多半是巧合，不算）不算新寫，所以拆檔案時搬過去的舊違規不會被當成新問題。這次碰過的檔案裡多出來的其他問題，合成一條 notice，不阻斷；它們可能是目標分支上已有的，也可能是別處的改動引起的。
  - hook 依賴（D407）報在依賴陣列那一行，原因卻常在 hook 裡面（新用到的變數）：多出來的先算到“hook 裡有新寫的行”的那幾條上，點名了新寫的行上出現的變數的優先，最多算多出來的條數。
- 過期的基線和抑制條目（修好了但沒 prune）：只追究這次碰過的檔案。

目標分支上漏進去的問題，由目標分支自己的 CI 報出來。那次檢查在 push 時執行，沒有比較基點。

## 輸出

- 每個問題一行，只寫程式碼和位置。在 CI 上以註解的形式標在 PR 的 “Files changed” 里，job summary 最多列 30 行。**不發 PR 評論。**
- 給人看的輸出把專案規則排在最前面，通用規則其次，風格再次，合成的 notice（“另有 N 條不在新寫的行上”）最后。GitHub 注解和 job summary 還要合併：風格問題每個“文件 × 規則”合成一行，並提示 `npm run lint:fix-style`；同一檔案同一條通用 ESLint 規則超過 3 處的也合成一行。GitHub 每個步驟只顯示前 10 個註解，不合並的話一個縮排不對的新檔案就能把真正要看的問題全擠掉。本機的文字輸出只排序不合並（要看到每一處的行號）；`--json` 既不排序也不合並。
- `report` 模式下照常輸出，但不讓 CI 失敗。`enforce` 模式下，有新的 error 級問題就會失敗。預設模式寫在 `codes.mjs` 的 `DEFAULT_MODE`。
- 工具自己出錯（找不到比較基點、ESLint 沒裝或沒跑完，比如被 OOM 殺掉）報 D004，退出碼 2，不會顯示成“通過”。只有 GitHub Actions 上的 report 模式例外（退出碼 0、註解標紅）：模組圖檢查在必需的 “Run unit tests” 任務裡，工具自己的故障不擋 PR。
