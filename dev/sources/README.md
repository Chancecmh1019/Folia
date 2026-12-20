# 音源模組的建置（`dev/sources/`）

把儲存庫裡的音源模組（`sources/<id>/`）建置成能載入的模組目錄（`dist-mods/<id>/`）。Folium 2.0 方案
`dev/folium/folium-2-plan.md` §6.2。音源模組本身怎麼寫見 `docs/folium/sources.md`，往儲存庫里加一家見
`src/services/onlineMusic/README.md` 的「接入一個新平臺」。

| 文件 | 做什麼 |
| --- | --- |
| `build.mjs` | 入口：選哪些音源、寫產物、指紋、watch、`foliaBundledSources` |
| `bundle.mjs` | rolldown 打包與依賴規則（每個 import 在這裡按宣告放行或報錯） |
| `dependencies.mjs` | 讀依賴宣告、找包、算 `deps` 歸檔的閉包與指紋、打歸檔 |
| `locales.mjs` | 定義四個支援的語系 |
| `manifestCheck.mjs` | `sources/*/` 的內建清單校驗（測試在 `test/unit/sources/builtinManifests.test.ts`） |
| `pack.mjs` | `npm run sources:pack`：把 `dist-mods/<id>/` 打成能「從 zip 安裝」的包，可簽名（見下面「打成 zip」） |
| `typecheck.mjs` | `npm run typecheck` 的后半段：kit、`sources/`、建置夾具各按自己的 tsconfig 編譯 |

## 用法

```bash
npm run sources:build
```

```bash
npm run sources:build -- --watch
```

```bash
npm run sources:build -- --extra test/fixtures/folium-sources/fixture-source
```

- 不帶引數：建置 `sources/` 下全部音源，產物目錄 `dist-mods/` 和這次的選擇一致（這次沒建置、卻是本指令碼產出過的模組目錄會被刪掉；
  只認帶 `build.json` 的目錄，別的不碰）。
- `--watch`：先全量建置，再盯著 `sources/`、`--extra` 的目錄和 `packages/folium-source-kit/src/`；改了哪個音源目錄裡的檔案只重建它，
  改了 kit 重建全部。建置出錯只打出來，接著盯。`npm run dev:electron` 同時以這個方式跑它。
- `--extra <目錄>`：另外建置一個不在 `sources/` 裡的音源目錄（可以寫多次），比如建置夾具。
- `--root <目錄>`、`--out <目錄>`：換掉 `sources/` 和 `dist-mods/`（測試用）。
- `--stamp <package.json>`：把這次帶的音源寫進那份 package.json 的 `foliaBundledSources`。打包不需要它：electron-builder 的上層配置
  `build/bundledSources.mjs` 經 `extraMetadata` 把同樣的列表寫進安裝包裡的 package.json，儲存庫裡的 package.json 不動。留給手工裝配
  的場合（例如直接拿 `dist-mods/` 拼一個包）。
- 環境變數 `FOLIA_BUNDLED_SOURCES`：沒設是 `sources/` 裡的全部；設成空是一個都不帶；否則是逗號隔開的目錄名（就是短音源 id），
  拼錯的報錯。`foliaBundledSources` 是這些目錄裡的模組在受信表（`electron/modSystem/builtinSources.cjs`）里那一行的短 id。

開發版的內建目錄就是 `dist-mods/`（`electron/modSystem/discovery.cjs` 的 `getBuiltinModsDirectory`：開發版是
`<appPath>/dist-mods`，打包版是 `resources/builtin-mods`）。`npm run build:electron*`、`dev:electron:dist*` 和釋出用的 workflow
都先跑一遍建置。

### 安裝包與網頁版帶哪些音源

`package.json` 的 `build.extends` 指向 `build/bundledSources.mjs`，electron-builder 先讀它，再合上 `package.json` 的 `build`。
它按 `FOLIA_BUNDLED_SOURCES`（`dev/sources/selection.mjs`，規則同上）決定：

- `extraResources`：只把帶的 `dist-mods/<id>` 放到 `resources/builtin-mods/<id>`；`dist-mods/` 和選擇對不上（多了或少了）時拒絕
  打包，所以 `sources:build` 要用同一個 `FOLIA_BUNDLED_SOURCES` 先跑；用 `--extra` 建置過夾具的，先不帶 `--extra` 重跑一次。
- `extraMetadata.foliaBundledSources`：寫進安裝包裡的 package.json，主程序據此認出「不帶」的音源，放開外部模組對它的接管（方案 §5.1）。
- `files` 的排除規則（`dev/sources/packaging.mjs`）：各音源宣告的上游庫連同只有它們用到的依賴都不進 app.asar（根 `dependencies`
  仍保留，`sources:build` 和 previous host / Cloudflare 的入口要用）；宿主自己 require 的包與帶上的音源的原生件留著；不帶的音源的原生件不進。
- Apple Music 的伴侶程式（win / mac 的 `extraResources`、`beforePack` 的編譯、`afterPack` 的核對）只在帶 Apple Music 時有。
- 受信表 `electron/modSystem/builtinSources.cjs` 的每一行都留著：外部模組接管一個不帶的音源時，它宣告的舊登入要拿那一行核對
  （`sourceOwnership.cjs` 的 `claimRefusal`）。這和方案 §6.2「受信錶帶哪幾行」的字面不同。標 `retired` 和標 `external` 的行
  任何安裝都不帶；區別在誰能接管：`retired` 行只讓官方簽名（`verified`）的副本拿走短 id 和舊資料，`external` 行（上游庫已清空
  歸檔、由第三方音源模組替代）和其他不帶的音源一樣，任何音源模組經使用者確認都能接管，籤不簽名都行，`external.awesome` 是替代品在
  Awesome-Folia 裡的條目 id。
- 方案 §11「安裝包裡搜不到任何平臺的程式碼和名字」現在做不到「名字」：不帶的音源的程式碼與上游庫都不進包，但宿主裡還留著它的
  id 與名字——受信表、登入檔順序 `BUILT_IN_SOURCE_ORDER`、`nativeFiles.cjs` 的原生件名、舊鍵遷移表、語言包的版本說明、渲染端的
  平台 id 字串。要做到得把這些也按選擇生成，待維護者定。
- 開發版用子集（`FOLIA_BUNDLED_SOURCES=… npm run dev:electron:dist*`）時儲存庫的 package.json 沒有 `foliaBundledSources`，主程序按
  受信表里既不是 `retired` 也不是 `external` 的都帶處理，沒建置的那幾家會被判成安裝損壞；要試子集，用 `--stamp` 寫一份臨時的 package.json 副本。

網頁版（`npm run build`）經虛擬模組 `virtual:folia-web-sources` 只 import 選中的 `src/services/onlineMusic/web/<id>.ts`，沒帶的那一家
連 core 都不進包。

## 打成 zip（`sources:pack`）

方案 §5.1 的合規預案：安裝包不帶某個內建音源時（`FOLIA_BUNDLED_SOURCES`），同一份宿主裝上外部的音源模組就能接著用。
`npm run sources:pack` 把建置好的 `dist-mods/<id>/` 打成這樣一個包，用模組面板的「從 zip 安裝」裝（要開著模組系統）。

```bash
npm run sources:pack
```

```bash
npm run sources:pack -- bodian
```

```bash
npm run sources:pack -- --all
```

- 不帶引數：列出 `dist-mods/` 里能打的（有 `mod.json` 和 `build.json` 的目錄）、大小、帶不帶 deps 歸檔和原生件。先跑 `sources:build`。
- `<id>`：目錄名（短音源 id，如 `appleMusic`）或模組 id（`apple-music`），可以寫幾個；`--all` 打全部。
- 產物：`dist-mod-packs/<模組 id>-<版本>.zip`，未簽名的是 `…-unsigned.zip`（git 忽略），如 `bodian-1.0.0-unsigned.zip`；
  帶上了原生件的按系統出，名字多一段系統（這個系統一個都沒帶時不加）：`spotify-1.0.0-win32-x64-unsigned.zip`。同一份建置打兩次未簽名的包，位元組相同。
- `--system <platform>-<arch>`：原生件按哪個系統帶（`win32-x64`、`darwin-arm64`、`linux-x64`、`linux-arm64`），預設本機。
  可以在一臺機器上給別的系統打包（librespot 的 npm 包裡四個系統的 `.node` 都有）。
- `--no-native`：不帶原生件（包名不帶系統段），接管後靠原生件的功能用不了。
- `--version <x.y.z>`：換掉包裡的版本號（覆蓋內建副本要比安裝包裡那份高；內建的清單都是 `1.0.0`）。
- `--folia <範圍>`：包裡寫的宿主範圍，預設 `>=<儲存庫 package.json 的版本>`（預釋出號去掉），`none` 是不寫。預設值只是佔位：
  比它舊的宿主本來就不收 Folium 2 模組，它不額外擋什麼；上限和真正的下限等維護者定。
- `--dist <目錄>`、`--out <目錄>`：換掉 `dist-mods/` 和 `dist-mod-packs/`。

**包裡是什麼**：一個 `<模組 id>/` 目錄，建置產物原樣（`client.mjs`、`index.cjs`、worker、`vendor.<指紋>.mjs`、`deps.<指紋>.asar`、
語言表、`README.md`），不帶 `build.json`（只給開發版的主程序盯著過載），加上這個系統的原生件（見下）。`mod.json` 比建置出的多兩樣：

- `sources[].claims`：受信表（`electron/modSystem/builtinSources.cjs`）裡這個模組那一行的短 id、舊 electron-store 鍵、會話分割槽、
  userData 目錄、媒體快取目錄下的舊快取目錄（`legacyCacheDirs`，現在只有 spotify），照抄（宿主核對 claims 不能超出那一行）。
  不在受信表裡的模組沒有 claims，裝上是第三方音源 `folium.<模組 id>.<名字>`。
- `folia`：上面的宿主範圍。

**原生件**：安裝包不帶某家音源時也不帶它的原生件，接管它的副本用包裡自己的那份。佈局（宿主按這個找，
`electron/modSystem/nativeFiles.cjs` 的 `MOD_NATIVE_ENTRIES`）：

```text
<模組 id>/native/<名字>/<platform>-<arch>/<入口>
```

| 名字 | 系統 | 入口（`api.native.path` 答的） | 一起帶的 | 大小（`.node` / 整包 zip） |
| --- | --- | --- | --- | --- |
| `librespot` | win32-x64、darwin-arm64、linux-x64、linux-arm64（glibc） | `dist/index.js`（包自己的載入器） | `package.json`、`dist/types.js`、`prebuilds/<系統>/librespot_addon.node` | 13.7 / 5.3 MB、11.8 / 5.0、18.3 / 6.6、12.6 / 5.3 |
| `apple-music-companion` | win32-x64 | `FoliaAppleMusicCompanion.exe` | `.exe.config`、兩個 WebView2 托管 DLL、`WebView2Loader.dll`（和安裝包裡同一組） | 0.9 / 0.3 MB |

- 只帶清單 `native` 與受信表那一行 `native` 都寫了的名字；接管副本也只能解析這些（`native-not-granted` 以外的名字）。
- librespot 從裝著的 `@lox-audioserver/node-librespot` 取；Apple Music 伴侶程式從 `build/apple-music-native/windows` 取，沒有時
  報錯並給出建置命令（`powershell -NoProfile -ExecutionPolicy Bypass -File sources/appleMusic/native/windows/buildCompanion.ps1`，要 .NET SDK）。
- **macOS 的伴侶程式不帶**：它是簽名的 `.app`，經 zip 解到使用者目錄後簽名和可執行位保不保得住沒驗證；`--system darwin-*` 打 appleMusic
  時會寫明不帶，接管後每個請求答 `runtime-unavailable`。Linux 沒有伴侶程式；darwin-x64 與 musl 的 Linux 沒有 librespot 現成建置。
- 可執行位：`zipInstall.cjs` 解包只寫檔案內容，不保留許可權位。現在帶的都用不到：Windows 不看可執行位，`.node` 是 `dlopen`
  讀進來的（Linux、macOS 只要可讀）。將來要帶 macOS / Linux 的可執行程式時得先補這一步。
- 內建副本、官方簽名的覆蓋副本仍用應用帶的那份；包裡的 `native/` 只給接管用。原生件和別的檔案一樣算進內容摘要與簽名摘要，
  換了就要重新確認。系統目錄 `native/<名字>/<系統>/` 裡有任何符號連結或 junction，宿主都不解析（`native-unsafe-path`）。
- 應用開著時從 zip 裝新版接管副本，新的 `.node` 要重啟應用才生效：同一路徑的原生模組已經載入程序，再 require 拿到的還是舊的
  （Windows 上舊目錄也刪不掉，留在 `mods/.staging` 裡，下次啟動清掉）。
- `claims.legacyCacheDirs` 是補項 C（`40e0a1641`）加的。那之前的宿主（包括那之前出的滾動版）校驗清單時遇到 `claims` 裡不認識的欄位
  會整包拒絕，裝不上 spotify 的包；要給它們打包時手動去掉這一項。之後的宿主改成忽略 `claims` 裡不認識的欄位（不認領任何東西），
  以後再加欄位，新包在這些宿主上也裝得上。

打之前按「從 zip 安裝」（`zipInstall.cjs`）和摘要（`modDigest.cjs`）的上限查：單個檔案 64 MB、合計 96 MB、2000 個檔案，
zip 本身 96 MB；`dist-mods/<id>/` 的文件和 `build.json` 記的對不上（手改過、沒建置完）時拒絕並列出多出與缺的檔案，重新建置再打；
重新建置刪不掉舊檔案時多半是開著的應用佔著，先關應用。簽名時 `folium.sig.json` 也算進 2000 個檔案。

**簽名**：給了私鑰就在包裡的目錄寫 `folium.sig.json`，格式和演算法就是宿主驗的那一套（`electron/modSystem/modSignature.cjs`：簽名摘要
v1、固定格式的簽名訊息、Ed25519），簽完先用宿主的驗簽在臨時目錄裡驗一遍。按宿主的驗籤實現寫，沒和 folium-compound 的
`tools/sign.mjs` 逐位元組對照過。

- 私鑰：`--key <文件>`，或環境變數 `FOLIUM_SIGNING_KEY`（私鑰文字）、`FOLIUM_SIGNING_KEY_FILE`（文件）；PEM（PKCS#8）或 JWK。
- keyId：`--key-id`、`FOLIUM_SIGNING_KEY_ID`，JWK 里有 `kid` 時也認。必須是受信公鑰表（`trustedKeys.cjs`）裡的一把、沒吊銷、
  和私鑰是一對，否則報錯（簽出來宿主只會標「簽名不匹配」）。
- 沒給私鑰：出未簽名的包，並打一行說明。未簽名的包只能在安裝包**不帶**這個音源時經確認接管；安裝包帶著時它不覆蓋內建副本
  （覆蓋要 `verified`、版本更高、`folia` 範圍滿足、確認過一次，方案 §5.1）。先行測試鑰匙籤的（`beta`）同樣只能接管。
- 儲存庫裡沒有私鑰。官方簽名由維護者在本機或 folium-compound 的 CI 裡給私鑰跑同一條命令。

**裝上之後能不能跑**（接管 = 安裝包不帶這個音源；覆蓋 = 安裝包帶著，官方簽名、版本更高的副本替代內建副本）：

| 音源 | 包裡帶的 | 接管時 | 覆蓋時 |
| --- | --- | --- | --- |
| bodian、fnmusic | 入口（上游庫打進 `index.cjs`） | 能跑；fnmusic 存下的 `folia-fnmusic://` 舊地址回 404（舊協議只交給內建副本） | 能跑 |
| ytm | 入口 + `vendor.<指紋>.mjs` | 能跑 | 能跑 |
| kugou、qq | 入口 + `deps.<指紋>.asar`（各十几 MB） | 能跑：歸檔隨包裝進 `userData/mods/<id>/`，入口照舊用 `createRequire` 從歸檔裡取上游庫 | 能跑 |
| spotify | 入口（`ws` 打進去）+ 本系統的 librespot | 能跑：librespot 用包裡那份，舊快取目錄 `spotify` 經 claims 認領；darwin-x64、musl 上沒有 librespot，整首播放不能用 | 能跑：拿應用帶的那份 |
| appleMusic | 入口 + Windows 上的伴侶程式 | Windows 能跑（伴侶程式用包裡那份）；macOS 包裡不帶伴侶程式，每個請求都答 `runtime-unavailable`；Linux 本來就沒有 | 能跑：拿應用帶的那份（只有 macOS、Windows） |

一個包從打出來到裝上的桌面實測做法（開發版）：

1. `FOLIA_BUNDLED_SOURCES=<除了它的那几家> npm run sources:build -- --stamp package.json`（先備份 `package.json`），讓開發版
   當成「不帶它」的安裝。
2. `npm run sources:pack -- <它>`（`dist-mods/` 裡已經沒有它時，先用全帶的建置打好包，再做第 1 步）。
3. 啟動應用（模組系統開著），「從 zip 安裝」裝 `dist-mod-packs/<它>-1.0.0-unsigned.zip`，啟用時確認視窗列出它要接管的短 id 和舊資料；確認後它以
   短 id 出現。
4. 還原 `package.json`，不帶變數重跑 `npm run sources:build`。外部副本在全帶的安裝裡不再載入（未簽名，不覆蓋），可以在模組面板刪掉。

測試：`test/unit/sources/packSources.test.ts`（打包、用宿主的 `installModFromZip` 裝進臨時目錄、claims 過受信表核對、接管與
不覆蓋、簽名後 `verified`、改一個位元組 `digest-mismatch`、上限與私鑰的報錯）。

## 一個音源目錄

```text
sources/<id>/
  mod.json        清單（folium 2、sources、client: "client.mjs"、main: "index.cjs"、locales、assets）
  package.json    依賴與它們的做法、worker 入口
  README.md       原 UPSTREAMS.md 裡這一家的內容；原樣帶進產物
  core/index.ts   createSource(env)（只有酷狗、QQ 有）
  client/index.ts activate(folium)            → client.mjs（ESM，一個檔案）
  main/index.ts   activate(api)               → index.cjs（CommonJS，只匯出 default）
  main/<x>.ts     package.json 的 folia.workers → <name>.cjs
  locales/        zh-TW、en、ja、ko 四份，分別維護
  assets/         原樣帶上
```

每個產物目錄最後寫 `build.json`（產物的指紋與檔案表）。開發版的主程序盯著它（`electron/modSystem/builtinBuildWatch.cjs`）：
指紋變了，模組的版本記號跟著變，差量過載只重啟這一個模組，client 的地址也換了，視窗重新載入它。

原始碼只能 import：自己目錄裡的檔案、`@folia/folium-source-kit`、`@folia/folium`（只有型別，寫成 `import type`）、
package.json 裡聲明瞭的包、main 與 worker 里的 Node 內建模組，和有 deps 歸檔的音源的 main 與 worker 里的 `@folia/source-deps`（見下）。`electron`、宿主（`src/`、`electron/`、`@/` 別名）、
沒宣告的包都是建置錯誤；client 裡還不能有 Node 內建模組和宿主注入的庫（react、react-dom、i18next、react-i18next、zustand）。

## 依賴怎麼宣告

```json
{
  "dependencies": { "<包>": "<釘死的版本>" },
  "folia": {
    "dependencies": { "<包>": "asar" },
    "workers": { "worker": "main/worker.ts" }
  }
}
```

版本照 `src/services/onlineMusic/UPSTREAMS.md` 的規矩釘死（建置核對裝著的版本，不一致就報錯，先 `npm install`）；
`file:<路徑>` 指本地目錄（建置夾具用）。包從音源目錄往上按 Node 的規矩找，也就是儲存庫根的 `node_modules`
（根 `dependencies` 留著這些包，Cloudflare、Docker 也在用）。

| 做法 | 什麼時候用 | 產物 |
| --- | --- | --- |
| `bundle`（不寫就是它） | 普通的包 | 打進用到它的入口（`index.cjs`、`<worker>.cjs` 或 `client.mjs`） |
| `asar` | 依賴真實檔案佈局的上游庫（改 `require.cache`、掃 `module/` 目錄、按包內路徑掛鉤子），只給 main 與 worker | 生產依賴閉包（`dependencies`、裝著的 `optionalDependencies` 與 `peerDependencies`）裝進 `deps.<指紋>.asar`；入口里是 `createRequire(join(__dirname, 'deps.<指紋>.asar', 'node_modules', '_'))('<包>')` |
| `vendor` | ESM-only 的包，只給 main 與 worker | 用到的這類包一起打成 `vendor.<指紋>.mjs`，入口 `require('./vendor.<指紋>.mjs')`（Node 的 require(esm)：vendor 裡不能有頂層 await；檔名帶指紋，因為 require(esm) 載入的模組在 Node 的 ESM 快取裡，清 `require.cache` 清不掉，原地覆蓋的檔案過載後還是舊的） |
| `native` | 原生件（`.node`、伴侶程式） | 不打包、不進歸檔；原始碼 import 它是建置錯誤，經 `api.native.load(name)` / `api.native.path(name)` 引用（清單 `native` 與受信表那一行的 `native`）；內建副本拿應用帶的，接管副本拿 `sources:pack` 放進包裡 `native/` 的（見「打成 zip」） |

上游要按包內路徑動手腳（換 `require.cache` 的某一項、先放替身再載入）時，字面寫的 import 拿不到
檔案在歸檔裡的路徑：main 與 worker 可以 `import { depsRequire } from '@folia/source-deps'`，它是綁在本模組歸檔上的
`createRequire`，`depsRequire.resolve('<包>/<文件>')` 是那個檔案在歸檔裡的路徑，`depsRequire('<包>/<文件>')` 按需載入。
client 裡、沒有 asar 依賴的音源裡 import 它是建置錯誤；型別在 `dev/sources/sourceDeps.d.ts`。

`buildSource` 交回的 `archive` 是 deps 歸檔的規模和這次的耗時（名字、位元組數、包數、檔案數、這次有沒有真打、算閉包與指紋的毫秒數、
打包的毫秒數），打了新歸檔時也打一行日誌。

`deps` 歸檔的檔名帶內容指紋：Electron 按路徑把 `.asar` 的檔案表快取到程序結束，原地換內容會讀到舊的表（方案 §13）。
歸檔裡有 `.node` 檔案時建置報錯（asar 里載入不了原生件，把那個包宣告成 `native`）。watch 時閉包的結構（每個包的位置、版本）
沒變就不重算指紋、不重打歸檔；內容變了但版本沒變（手改 `node_modules`）要重啟 watch 或者跑一次全量建置。

## 測試

- `test/unit/sources/buildSources.test.ts`：用建置夾具走每條路徑，跑起建置出的 main 入口（Node 裡把歸檔解成同名目錄；
  裝著 Electron 時用它的 Node 模式 `ELECTRON_RUN_AS_NODE=1` 直接讀 `.asar`），每種寫錯了會報的錯。
- `test/unit/mod-system/builtinBuildWatch.test.ts`：產物在主程序的載入器裡以 `builtin` 層級載入、rpc 走通；改 `build.json` 只過載那一個。
- 建置夾具：`test/fixtures/folium-sources/fixture-source/`（client、core、main、worker、語言表、四種依賴各一個本地包）。

## 真實上游庫的依賴歸檔樣例

方案 §10「剩餘階段的順序」第 2 步：`test/fixtures/folium-sources/deps-archive/` 下的酷狗、QQ 兩個樣例，各把上游庫
宣告成 `asar`，main 入口從歸檔載入它、照宿主現在的做法起後端、發一個不需要登入的請求。只是樣例：
不註冊音源。兩家的音源模組照這個做法把上游庫宣告成 `asar`（`sources/kugou/`、`sources/qq/`）；
樣例留著，給冒煙指令碼和 CI 用。

```bash
node test/manual/folium2DepsArchiveSmoke.mjs
```

指令碼建置這些樣例（`test/manual/folium2DepsArchiveSmoke.mjs` 的 `SAMPLE_IDS`），複製一份 Electron 擺出安裝版的佈局（冒煙的主程序在 `resources/app.asar`，樣例在
`resources/builtin-mods/`），啟動它，列印每家「載入 / 後端起來 / 請求」的結果和耗時，再把模組目錄的大小和覆蓋包的上限對一下。
請求失敗分成網路和別的原因；預設只有載入或後端失敗才算失敗，`--strict-request` 時非網路的請求失敗也算。CI 上由
`.github/workflows/folium2-deps-archive-smoke.yml` 在三個系統上跑。
