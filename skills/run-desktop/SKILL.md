---
name: run-desktop
description: Use when asked to run, start, launch, drive, or screenshot the Folia Electron desktop app, or to verify a change in the real desktop build (main process, preload IPC, desktop-only settings) instead of only the web preview or unit tests.
---

# Run Desktop

Folia 桌面版是 Electron 應用，開發模式下主視窗載入 Vite（`http://localhost:3000`）。
agent 通過 `skills/run-desktop/driver.mjs` 驅動它：`serve` 在后台拉起 Vite（已有就複用）、
用隔離的 profile 啟動 Electron，然后在 `127.0.0.1:9230` 收命令；之後每條命令都是
`node skills/run-desktop/driver.mjs <command>`，一次一條，返回結果後退出。不需要 tmux，Windows 可用。

下文路徑都相對儲存庫根目錄。只在 Windows 11 上驗證過；Linux 無頭環境沒跑過。

## 前置

裝依賴：

```bash
npm ci --ignore-scripts
```

`--ignore-scripts` 跳過了 Electron 的 postinstall，`node_modules/electron/dist` 是空的；
`electron@43` 會在第一次 `require('electron')` 時自己下載二進位制，所以裝完後第一次 `serve`
會先列印 `Downloading Electron binary...`，多等一會兒。想提前下好可以單獨跑：

```bash
node node_modules/electron/install.js
```

建置內建音源模組：

```bash
npm run sources:build
```

驅動不建置音源。開發版的內建音源從 `dist-mods/` 載入（見 `dev/sources/README.md`），`dist-mods/` 是建置產物、不進 git：
第一次跑、或者 `sources/`、`packages/folium-source-kit/` 有改動之後不先跑這一步，QQ 等內建音源載入不出來或者跑的是舊程式碼。

## 執行（agent 路徑）

後臺啟動驅動（Bash 用 `run_in_background`），等輸出出現 `driver ready on 127.0.0.1:9230`，
本機實測約 15 秒（剛裝完依賴時 Vite 預建置和 Electron 下載會更久）：

```bash
node skills/run-desktop/driver.mjs serve
```

可選引數：`--lang en`（介面切英文，按文字點選更穩定）、`--keep-profile`（沿用上次的 profile，
預設每次清空）。

然後逐條發命令：

```bash
node skills/run-desktop/driver.mjs status
```

```bash
node skills/run-desktop/driver.mjs ss 01-home
```

```bash
node skills/run-desktop/driver.mjs palette desktop
```

```bash
node skills/run-desktop/driver.mjs click-text 其他兼容接口
```

```bash
node skills/run-desktop/driver.mjs fill 'input[type=password]' sk-driver-demo
```

```bash
node skills/run-desktop/driver.mjs eval "window.electron.getSettings().then(s => s.AI_API_KEYS_CONFIGURED)"
```

```bash
node skills/run-desktop/driver.mjs quit
```

截圖落在 `test-results/run-desktop/shots/<name>.png`，**截完要開啟看**。
主程序輸出同時寫進 `test-results/run-desktop/main.log`，Vite 日志在 `test-results/run-desktop/vite.log`（僅當驅動自己起了 Vite）。

| 命令 | 作用 |
|---|---|
| `status` | profile 路徑、當前頁面、所有視窗 |
| `ss [name]` | 截當前頁面 |
| `eval <js>` | 在頁面裡求值（Promise 會 await）；`window.electron.*` 就是 preload 暴露的 IPC |
| `main-eval <js>` | 在主程序求值，作用域裡有 `electron`（如 `electron.app.getPath('userData')`） |
| `click <selector>` / `click-text <text>` | Playwright 點選；`click-text` 先按按鈕可訪問名精確匹配，再按文字 |
| `fill <selector> <value>` | 填輸入框 |
| `hover <selector>` | 把指標移到元素上（懸停才出現的按鈕先懸停再點） |
| `upload <selector> <file>` | 給 `<input type=file>` 選一個檔案（隱藏的也行），頁面讀到的是真實檔案 |
| `drag <from> <to>` | 按住第一個選擇器的中心，分步挪到第二個的中心再鬆開（指標拖動的排序） |
| `type <text>` / `press <key>` | 鍵盤；`press` 用 Playwright 鍵名：`ControlOrMeta+k`（macOS 上是 Cmd，應用在 mac 只認 Cmd）、`Escape`、`Enter` |
| `text [selector]` | 讀 innerText，預設 body |
| `wait <selector> [ms]` | 等元素可見，預設 10 秒 |
| `palette <query>` | Ctrl+K（macOS 上 Cmd+K）→ 輸入 → 回車，執行命令面板第一條結果（開啟設定頁最快：`palette desktop`） |
| `windows` / `page <index>` | 列窗口 / 切換後續命令作用的視窗 |
| `logs [n]` / `console [n]` | 主程序輸出 / 渲染層 console 的最后 n 行 |
| `reload` | 過載當前頁面 |
| `quit` | 關 Electron；只關驅動自己起的 Vite，複用的不動 |

## 執行（人工路徑）

`npm run dev:electron` 會同時起 Vite 和一個真實視窗，用的是本機真實 profile；agent 不要用它。

## 測試

單測、型別檢查、UI 截圖測試怎麼選，看 `skills/testing-strategy/SKILL.md`。

## Gotchas

- **真實 profile 裡有帳號和 AI 金鑰。** 驅動用 `--user-data-dir=test-results/run-desktop/userdata`
  啟動，並在第一條命令前核對 `app.getPath('userData')`，不一致直接退出。不要繞過這個檢查去驅動真實 profile。
- **全新 profile 有兩道首啟門檻**：思索模式引導、「資料庫用哪種介面？」選擇彈窗。後者會蓋在設定面板上。
  驅動啟動時寫入 `folia_last_seen_ponder_onboarding_version` 和 `library_suite_prompt_seen`
  （與 `test/component/fixtures.ts` 相同）后 reload；直接 `eval` 改這些鍵要再 `reload` 才生效。
- **全新 profile 要在開箱引導裡勾上要測的音源。** 在答完「您用哪些平臺聽歌？」之前不執行任何音源模組（Folium 2.0 方案 §5.3：沒勾的不能先聯網）：
  這時 `window.electron.mods.getSourceStates()` 里音源行都是 `loaded: false`，登入檔裡沒有這些平臺。要測線上音源，先在
  引導裡勾上要用的幾家（或一個不勾走完：網易雲、QQ 只用於匹配，其餘停用），再到「設定 → 音源」開。跳過引導的
  `?skipStartup` 不會替您回答這一頁；這時在「設定 → 音源」切任意一家就算答過，其餘沒切過的按啟用執行。
- **要一首能放的歌**：`eval "window.__foliaDev.playMockSong().then(s => s.filePath)"`，匯入並播放開發用的 mock 歌
  （合成音訊 + 逐字歌詞 + 封面，不用網路和登入）。細節見 `testing-strategy` 的“開發伺服器已經在跑”。
- **主視窗地址預設是 `http://localhost:3000`**（`electron/main.cjs` 的 `loadAppEntry`），驅動會複用已經在 3000 上的 Vite。
  3000 上跑著的是別的工作樹的 dev 版時，那不是您的程式碼：給 `serve` 設環境變數 `FOLIA_DEV_SERVER_PORT=<連接埠>`（驅動自己的
  命令連接埠用 `FOLIA_DRIVER_PORT` 換，之後每條命令也帶上它），驅動在那個埠起自己的 Vite（`--strictPort`，被佔著就啟動失敗）
  並讓 Electron 連它。
- **開發模式會多開一個 DevTools 窗口**，`app.windows()` 第一個往往是 `devtools://`。
  驅動按 URL 選 localhost 那個；`windows` 裡帶 `*` 的是當前目標。
- **`main-eval` 拿不到 `electron/main.cjs` 裡的模組級變數**（`store`、`aiCredentials` 等）。
  讀寫設定走渲染層：`eval "window.electron.getSettings()"` / `window.electron.saveSettings(key, value)`。
- **介面語言預設跟系統**（本機是中文），`click-text` 依賴文案。要穩定的英文標籤用 `serve --lang en`；
  英文介面裡仍有個別描述是中文，屬於現有文案缺口，不是驅動問題。
- **全新 profile 沒有 AI 金鑰**，啟動後會彈「主題生成已切換為封面取色」提示；線上音樂 provider 未登入，
  `console` 里有 KuGou 502 之類的告警。這些是預期噪音。
- **`test-results/` 會被 Playwright 測試清空**，profile 和截圖都是臨時的，`--keep-profile` 只是盡力而為。

## Troubleshooting

- **`port 9230 is busy`**：已有驅動在跑（同一時間只能跑一個，第二個會在清空 profile 之前就退出），先發 `quit`。
- **`driver is not running on 127.0.0.1:9230`**（退出碼 2）：`serve` 沒起來或已退出，看後臺任務輸出。
- **vitest 報 `Cannot find package 'vitest'`**：`node_modules` 是空的，先 `npm ci --ignore-scripts`。
