---
name: file-modularization
description: Use when adding a feature or a file, moving or renaming files, or refactoring in this repository. Decides where new code goes (a feature's code kept together in one place of its own, flat until the folder is hard to scan), what must not be moved because a tool finds it by path, how a move is committed, and the size limits that keep entry files, page roots and App.tsx from growing.
---

# 一個功能的程式碼放在一起

先按功能分，再按程式碼種類（介面、狀態、資料讀取、純計算、型別）分。一個功能的檔案放進這個功能自己的一處；功能之外只留幾個接入點（註冊的一行、裝配的一兩行）。

檢查方法：刪掉那一處和那幾個接入點，功能就刪乾淨了，別處不留沒用的程式碼。

## 適用範圍

- 新加的程式碼，和正在統一、解耦的模組：帳號、平臺接入、登入、播放、歌詞顯示、歌詞動畫樣式、設定、彈窗、mod。在這個範圍裡，按本規則放是預設；不這樣放要在提交說明或檔案頭寫明原因。
- 沒人在動的舊程式碼留在原處。挪它要先寫計劃（挪哪些檔案、挪到哪、為什麼、哪些按路徑找它的地方要跟著改），等維護者同意再挪。
- `src/hooks`、`src/utils`、`src/services` 是兩個以上功能共用的東西的去處，不是新程式碼按種類分開放的理由。

## 怎麼放

- **先平鋪。** 一個目錄難以一眼看完（大約 15 個檔案以上）才加子目錄。不預先建空目錄。
- **程式碼跟著它服務的東西走。** 只服務一個變體（一個平臺、一種後端、一種裝置）的程式碼放在那個變體那裡。兩個功能都用到了，才挪到共用的地方。
- **服務層不能 import 介面層。** Dedicatus 按路徑檢查依賴方向（`dev/dedicatus/rules.mjs` 的 `BOUNDARY_RULES`，`npm run dedicatus`）：`src/services`、`src/stores`、`src/utils`、`src/types` 下的檔案不能在執行時 import `src/components` 下的檔案。所以一個功能的資料部分要給服務層用時，這個功能可以分兩處：資料一半在 `src/services/...`，界面一半在 `src/components/...`。在兩邊的檔案頭寫明這個選擇和原因。
- **型別。** 只屬於一個功能的型別放在功能目錄裡；多個功能共用的契約（例如線上平臺的 `src/types/onlineMusic.ts`）放 `src/types.ts` / `src/types/*`。
- **測試跟著功能走。** `vitest.config.ts` 收 `test/unit/**/*.test.ts`，放在 `test/unit/<功能>/` 下照樣會跑。

現有的例子：

- 一個平臺：音源模組 `sources/ytm/`（client、main 入口、語言表都在裡面）、測試 `test/unit/ytm/`（Spotify 同樣）。目錄名就是平臺的短 id：D123 按這個名字認平臺自己的檔案。
- 登入：介面和 hook 在 `src/components/login/`，不認識平臺的失敗分類和請求時限在 `src/services/onlineMusic/login/`（兩處，因為 transport 要用請求時限）。
- 探索頁：`src/components/app/home/explore/`，包括它自己的播放記錄和動效。
- 一個歌詞動畫樣式：`src/components/visualizer/<mode>/`（`entry.tsx`、`tuning.ts`、設定面板、渲染器）。

## 不能挪的

語言或工具按路徑找到的東西，留在被找到的地方。挪檔案之前先 rg 一遍這些：

- 測試的收集範圍：`vitest.config.ts` 的 `include`，`playwright.config.ts` 各 project 的 `testDir`。
- `import.meta.glob` 找的檔案：歌詞樣式 `src/components/visualizer/<mode>/entry.tsx` 和 `<mode>/tuning.ts`，背景 `backgrounds/<name>/entry.tsx`、`tuning.ts`、`settings.ts`，開發探針 `dev/probes/*.probe.tsx`，登入方式圖示 `src/assets/providers/*.svg`，ponder 的 `src/components/ponder/targets/**/*.target.ts` 和 `surfaces/**/*.surface.tsx`。
- Dedicatus 按路徑登記的檔案：`dev/dedicatus/` 下的登記表（例如 `platformNamePlaces.mjs`、`importPins.mjs`）和基線。登記表裡的路徑跟著手改；基線和 ESLint 抑制裡的舊路徑用 `npm run dedicatus -- --migrate-renames` 換。
- 程式碼地圖生成器 `dev/mcp/ts-code-map/codemap.mjs`：區域和依賴方向都按路徑判斷。

挪完以后 rg 一遍舊路徑（文件、配置、測試），一起改掉。

## 怎麼挪

- 挪已有的檔案，先有維護者同意過的計劃（見“適用範圍”）。
- 挪檔案是單獨一個提交，只挪不改內容。這樣 git 的歷史和合並能跟上挪動。
- 內容的修改放在後面的提交裡。

## 大小警戒值

這些是寫新程式碼時的警戒值，不用為了它們去重寫舊檔案：

- `src/index.tsx`、新頁面根元件、全域性 provider 裝配檔案：儘量不超過 180 行。
- 普通容器、頁面元件、複雜 hook：儘量不超過 220 行。
- 展示元件、工具、介面卡：儘量不超過 160 行。
- 單次需求若要向現有檔案追加超過 80 行，先判斷是否應新建模組。
- `src/App.tsx`、`SettingsModal.tsx`、`VisPlayground.tsx` 和各個 visualizer 的主檔案已經超過這些值：碰到相關區域時抽到相鄰的功能目錄，不再往裡加大段實現。

## 入口檔案只裝配

頁面根元件只保留傳參、組合和必要分支，實現放在相鄰檔案：

- `src/components/app/Home.tsx` -> `components/app/home/*`（`buildHomeModel.ts`、collection adapters）與 `src/library/`（集合宿主 `app/GridViewOverlayHost.tsx`、網格 suite `suites/grid/*` 里本地和 Navidrome 的網格檢視）。
- `src/components/app/PlayerPanel.tsx` -> `components/app/player-panel/*`。
- `src/components/app/overlays/AppOverlays.tsx` -> `components/app/overlays/*`。
- `src/components/app/dialogs/AppDialogs.tsx` -> `components/app/dialogs/*`。
- 播放恢復、線上回退、快取 -> `components/app/playback/*`。
- 搜尋工作臺和搜尋動作 -> `components/app/search/*`。
- 主程序：一個平臺的主程序程式碼是它音源模組的 main 入口（`sources/<id>/main/`，經 `api.*` 接線），不進 `electron/`；更新通道在 `electron/updateChannels.cjs`；不要把新的 Electron 邏輯都塞回 `electron/main.cjs`，那裡只留建立和接線。

## 拆分訊號

- 一個檔案同時新增介面、請求、副作用、狀態派生、事件處理和型別定義：拆分不足。
- JSX 跨越多個主要視覺區域：拆元件。
- 同類 state/effect 成組且與介面弱相關：拆 hook，放在功能自己的目錄裡。
- 只服務一個頁面的無生命週期組裝：拆成相鄰的 `build*.ts` / `create*.ts`。
- 包含請求、解析、適配、排序、快取或序列化：拆成功能目錄裡的單獨檔案；兩個功能都用到才放進共用的 `services` / `utils`。
- 需要獨立測試，或讓當前檔案多一種職責：不要留在原檔案。
- 拆出來的檔案只是轉發、沒有自己的職責：不算拆分，合回去。
