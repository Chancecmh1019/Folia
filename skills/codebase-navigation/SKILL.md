---
name: codebase-navigation
description: Use when you need to locate code in this repository - unfamiliar areas, a feature described without a file path, checking who uses something, or a name you found looks old. Gives the three-layer order (generated code map, then rg, then the ts-code-map cli as fallback), says when rg is not enough, and lists the boundaries a change must respect once located.
---

# Codebase Navigation

**先讀 `docs/CODEMAP.md`，再用 rg，最后才用 cli。**

這份 skill 不維護路徑表。`docs/CODEMAP.md` 由 `npm run codemap` 從編譯器和模組圖生成，main 上由 workflow 自動重生成；PR 不校驗它，不用手動同步。

## 三層，按成本從低到高

**1. 結構性問題讀 `docs/CODEMAP.md`。** 有哪些區域、入口在哪、哪些是樞紐模組、某個 registry 當前有哪些成員、哪裡違反分層邊界。

**2. 符號級問題預設用 rg。** 它還覆蓋 `.md`、`.json`、CSS、shader 這些 LSP 看不到的地方。

**3. rg 拿不準時才升級到 cli。**

```
node dev/mcp/ts-code-map/cli.mjs <tool> '<JSON>'
node dev/mcp/ts-code-map/cli.mjs list      # 全部工具和用法
node dev/mcp/ts-code-map/cli.mjs doctor    # 環境自檢
```

同一套能力也能作為 MCP server 掛載（`dev/mcp/ts-code-map/server.mjs`），預設不載入：工具 schema 會常駐每個會話的上下文。

## 什麼時候該從 rg 升級到 cli

| 情況 | 用 | 原因 |
| --- | --- | --- |
| 同名符號太多，分不清哪個是定義 | `references` | rg 區分不了宣告、引用、字串和註釋；cli 會列出候選宣告讓您用 `file`/`line` 限定 |
| 要確認「所有用到的地方都改到了」 | `references` | rg 證明不了完備性；cli 給出語義引用、同名宣告、僅文本命中三段，可信度分開標註 |
| 這個引用是讀還是寫 | `references` | rg 分不出 |
| 誰呼叫了這個函式，往上追幾層 | `callers` / `callees` | rg 做不到呼叫鏈 |
| 改這裡會波及多大範圍 | `impact` | 需要模組依賴圖 |
| 想知道大檔案裡有什麼，又不想讀全文 | `file_outline` | 只輸出提綱 |
| 要簽名、型別、JSDoc | `inspect_symbol` | rg 只能看到文本 |

同一個概念常在多處各自宣告（例如 `lyricsFontScale` 在 store、OBS 配置型別、編解碼、每個 visualizer 模式裡各有一份）。這時 `references` 的第一個結果是按分層角色猜的，不一定是您要的：看它列出的候選宣告。

## Boundaries

定位之後，改動要落在正確的地方。依賴方向由 Dedicatus 按路徑檢查（`dev/dedicatus/rules.mjs` 的 `BOUNDARY_RULES`，現有違規列在 `docs/CODEMAP.md` 的“分層邊界違規”）；下面只寫檢查之外要判斷的事。

- 新程式碼按功能放，舊程式碼留在它所在的地方：見 `skills/file-modularization/SKILL.md`。
- `utils` 是葉子層，不能讀 store。要讀即時狀態才能得出結果的「收集器」放 `services`（例如 `src/services/obs/` 里的 OBS 匯出），純編解碼留在 `utils`。
- 普通線上歌曲呼叫走 `omni`（D110）；見 `skills/online-song-omni-routing/SKILL.md`。
- Visualizer 消費已解析的 `LyricData` / `Line` / `Word`；格式解析留在 `src/utils/lyrics` 和 workers 里（D113）。
- Visualizer 模式和背景由 registry 從各自目錄的 `entry.tsx` 自動發現，不在 `App.tsx` 里加 switch。entry 里的 renderer 必須包成 `React.lazy`：registry 用 eager glob 發現 entry，靜態 import renderer 會把全部樣式的 renderer 和 three.js 帶進任何碰 visualizer 設定的模組。
- 只是校驗「某字串是不是合法模式」時用 `src/types/visualizerModes.ts` 的 `isBuiltinVisualizerMode` / `isBuiltinVisualizerBackgroundMode`，不 import registry；要認 mod 投稿的模式時才用 registry 的 `hasVisualizerMode`。
- 資料庫（`src/library/`）分 headless core、UI suite、宿主 `app/` 和 `registry.ts`，層由檔名字尾決定，判斷在 `dev/mcp/ts-code-map/libraryLayers.mjs` 一處，import 規則是 D201–D211，suite 入口的 lazy 是 D309。接口、各 suite 的分工和加一套 suite 的步驟見 `docs/library-suites.md`。檢查查不出的幾條：
  - suite 不讀帳戶 store（資料來自帳戶 controller），不直連 Omni 的掃碼和登出；登入一律調 `openLoginWindow`。
  - 設定 UI 不能 import suite，所以 suite 專屬的偏好放 app 層 store（例如 `useLibraryWallLookStore`），由 suite 讀它。
  - bravais 是 **stage 畫、surface 投影**：新的牆面行為放 stage 一側，新的資料投影放 surface 一側；stage 不直接調 controller。
  - 開發驗證用的 tui suite 只在 `import.meta.env.DEV` 且 `VITE_LIBRARY_TUI=true` 時啟用（測試配置自動開啟）。
- `src/components/wall/` 是與內容無關的牆面引擎，Lattice 與 bravais 共用。它不依賴 `src/components/app/**` 與 `src/library/**`（`dev/dedicatus/importPins.mjs`）；要動應用的動作經 `wallToolsHost` 上下文由 App 注入。新幾何寫成不 import React 的純函式放這裡；bravais 專屬的透光、底板和 Lattice 的佇列模型、鍵盤焦點不放這裡。CSS 類名與變數是 `.lattice-*` / `--lattice-*`，bravais 的 DOM 也用它們，測試選擇器依賴這些名字，不要改名。
- `App.tsx` 已經很大：新行為放進相鄰的 `components/app/*`、hooks、stores、services，見 `skills/file-modularization/SKILL.md`。

## 這些名字已經不是當前入口

需求或舊文件裡出現下面的名字時，換成右邊的再搜：

- `LocalMusicView`、`local/LocalPlaylistView`、舊的 `components/Home.tsx` → 本地庫和 Navidrome 的首頁面是 `LocalGrid3DView`、`NavidromeGrid3DView`，首頁入口在 `components/app/home/*`。
- `components/app/views/*`、`SearchResultsOverlay` → `SearchWorkspace`（`components/app/search/`）。
- `src/services/onlineMusic/<平台>/`、`electron/<平台>/` → 各平臺的音源模組 `sources/<id>/`（`core/`、`client/`、`main/`）。舊目錄可能還以未追蹤的空目錄留在工作樹裡。
- `useSettingsUiStore` → 不是改名：設定彈窗的 UI 狀態在 `useSettingsModalStore`，設定值按領域拆在各個 `use*SettingsStore`。
- `buildCommandPaletteContext` → `useCommandPaletteContext`。
- `components/app/lattice/` 下的 `layout`、`blockTemplates`、`blockReflows`、`wallNavigation`、`useWallCameraPan`、`useWallPointerPan`、`LatticeTitle`、`useLatticePosterArtwork` → `src/components/wall/`（後兩個現在叫 `WallTitle`、`useWallPosterArtwork`）。`useWallKeyboardFocus` 名字帶 Wall，但和佇列模型耦合，仍在 Lattice 目錄。
- bravais 透光的「紗層」「遮罩」（`bravaisPlateMask`、`useBravaisPlate`、`useBravaisLivePlate`）→ 按塊的內聯 SVG 底板 `BravaisBlockPlates`、`useBravaisBlockPlates`、`bravaisBlockPlate`。

發現文件裡有死路徑，直接改掉。

## 並行 worktree

同一個儲存庫常有幾個並行的 worktree（`folia-*` 兄弟目錄，各自一個分支）。

- 定位只看當前 worktree：rg、CODEMAP 和 cli 都按當前工作目錄算。
- 分支里的 `docs/CODEMAP.md` 可能落後於程式碼。結構性問題拿不準時本地跑 `npm run codemap` 看一眼；這時 `npm run codemap:check` 報不一致是預期的，只核對違規清單有沒有新增。
- 新 worktree 用 `npm ci --ignore-scripts` 裝自己的 `node_modules`，不要 junction 或連結主檢出的 `node_modules`。
- Playwright 固定用 4173 埠並複用已有伺服器，兩個 worktree 同時跑要換埠。

## Validation

改程式碼前先讀 `skills/testing-strategy/SKILL.md` 選最小驗證方式。純文件改動時，用 rg 把提到的路徑和符號核一遍。
