---
name: testing-strategy
description: Use when deciding whether a change needs a new test, which kind (unit test, formal model, Dedicatus rule, browser component test), how to validate a change, or whether a failing test was broken by your change.
---

# Testing Strategy

什麼樣的測試該寫、不該寫，規則在 `docs/repository-layout.md` 的“測試”和“形式化檢查”。這裡是怎麼選和怎麼跑。

## 寫哪一種

| 要保證的是 | 寫成 |
| --- | --- |
| 具體輸入得到具體輸出（分支規則、換算、存下來的資料） | Vitest 單測，`test/unit/<區域>/` |
| 修好的毛病復發時沒人會馬上看到 | 一個能抓住它的單測 |
| 動作先後不同結果不同（狀態機、排程、令牌、併發的非同步） | 形式化模型，`test/formal/`，登記在 `dev/dedicatus/formalModels.mjs` |
| “這裡不許引用那裡”“這種寫法只能在某處” | Dedicatus 規則，不是測試 |
| “每個 X 都登記在表裡” | 登記表加契約測試，`test/unit/dedicatus/contracts/` |
| 只在真瀏覽器裡出現的毛病（層疊與命中、Tailwind 類名語法、StrictMode 雙呼叫、props 晚到的中間態） | Playwright component test，`test/component/` |
| 靠看來判斷的（佈局、動效、時間感） | 不加測試，交給維護者看；截圖測試只在維護者要求時加 |

一個測試失敗，先當作是您的改動弄壞的。在您改動之前的那個提交上跑一次：那裡也失敗，才說明不是您弄的，在交接裡寫一句。

## 怎麼驗證

- 已經有熱載入的開發伺服器在跑（`vite`、`npm run dev`、`npm run dev:electron`）時，讀它的報錯和瀏覽器裡的意見回饋，不另跑 `npm run build`，也不再起第二個。
- 邏輯改動：`npm run test:unit -- <路徑>` 跑相關的檔案，不預設全量。
- 形式化模型：日常改動跑 `npm run test:formal:changed`，提交 PR 前或改了共用部分跑全量 `npm run test:formal`；CI 跑全量。
- 介面迴歸：`npm run test:ui`（整頁和元件兩種都跑）；基線在 `test/ui/*.spec.ts-snapshots/`，`test-results/` 是臨時產物不提交。
- Electron、打包、釋出流程：先讀 workflow、指令碼和日誌；只有問題只在打包階段出現或任務明確要求時才跑對應的建置。主程序和 IPC 的改動按 `run-desktop` 在真桌面版里看。
- 只改文件：核對提到的路徑和命令（`npm run dedicatus` 的 D703 會查規則文件）。
- 同步相關的測試 mock 本地儲存、IndexedDB 和遠端 client，不連真實的同步服務。

## 瀏覽器裡的開發捷徑

只在開發建置裡有（`src/dev/devLaunchFlags.ts`），可以一起用，如 `http://localhost:3000/?skipStartup&mockSong`：

- `?skipStartup`：不彈更新說明、介面選擇、思索引導；不寫 localStorage，去掉引數就恢復。
- `?mockSong`（或 `await window.__foliaDev.playMockSong()`）：一段合成音訊加逐字歌詞和封面，寫進 OPFS 後按本地資料夾匯入再播放，走真實的本地播放和歌詞鏈路，不需要網路和登入。瀏覽器攔自動播放時點一下播放鍵。
- `?mockLibrary`（或 `await window.__foliaDev.loadMockLibrary()`）：一套多歌手多專輯的短曲入隊，用來測佇列、打亂和隨機播放。

## Component test

用 `@playwright/test` 內建的 `mount` fixture，`dev-probe.html` 是它的 gallery 頁。

- 用例：`test/component/*.spec.ts`，從 `./fixtures` 取 `test` / `expect`；`const component = await mount('<探針 id>')` 返回 `#root` 的 Locator。參考 `test/component/trackTitleNavigator.spec.ts`。
- 探針：`dev/probes/*.probe.tsx`，預設匯出 `ProbeDefinition` 即自動註冊。探針頁開著 `React.StrictMode`，用真實的 vite 和 Tailwind，不載入首頁資料和背景。
- 命令：`npm run test:component`；人工除錯 `npm run dev:probe`，`?probe=<id>` 掛單個元件。
- 探針裡要復刻真實環境的非同步時序（例如切歌的 props 晚幾幀到），否則中間態的毛病復現不出來。
- `mount(id, props)` 的 props 要跨頁面序列化：`motionValue`、元件、回撥都過不去。複雜場景把 props 寫死在探針裡；元件要回調時，探針自己持有狀態、把結果記進一個隱藏表單，用例斷言那個值。
- 改 localStorage 走 `page.addInitScript`，並排在 `fixtures` 的種子指令碼之後：store 在模組 import 時就讀 localStorage，種子指令碼會先清空。`page.reload()` 不會重新掛載探針，要重掛就再 `mount()` 一次。
