# ts-code-map

把 TypeScript 的編譯器能力包成命令列和 MCP 工具：按語義找符號、引用、呼叫鏈和模組依賴，不用全庫 grep 和通讀大檔案。`docs/CODEMAP.md` 也由這裡的 `codemap.mjs` 生成（`npm run codemap`）。

什麼時候用它、什麼時候用 rg，見 `skills/codebase-navigation/SKILL.md`。

## 用法

不用裝新依賴：用的是儲存庫裡已有的 `typescript@7`，它的原生二進位制自帶 LSP 模式。

```bash
node dev/mcp/ts-code-map/cli.mjs list                # 全部工具和各自的引數
node dev/mcp/ts-code-map/cli.mjs <tool> '<JSON>'
node dev/mcp/ts-code-map/cli.mjs doctor              # 環境檢查：tsgo / git / rg 是否可用
node dev/mcp/ts-code-map/smoke.mjs                   # 跑全部工具，逐個報耗時和輸出體積
```

工具的清單和 schema 以 `tools/` 下的文件和 `server.mjs` 的 `TOOLS` 為準。作為 MCP server 掛載用 `server.mjs`。

- 工具行為異常時先跑 `doctor`，它會說是環境問題還是程式碼問題。
- 已經知道接下來要問哪幾個問題時，用一次 `batch` 問完：貴的是每次工具呼叫的往返，不是服務端的計算。

## 環境依賴

只有 tsgo 是硬依賴，其餘缺了會降級：

| 缺什麼 | 后果 |
| --- | --- |
| tsgo 二進位制 | 所有工具不可用，先 `npm install` |
| `git` | `change_context` 不可用；其餘工具改為掃檔案系統（會多收一些未跟蹤檔案） |
| `rg` | `search` 的全文兜底改用純 JS 掃描，慢一些 |

## 已知限制

- `references` 分三段報：語義引用（精確）、同名的其他宣告、僅文本命中（要人工確認）。物件展開（`...typography`）和區域性別名會切斷語義引用，所以功能面的完整性靠後兩段補；檔案列表不截斷，截斷只作用於每組的程式碼行。
- `references` 的 write / read 判定來自 LSP，准确；type 判定是行級正則，只認無歧義的標記（`<`、`extends`、`as` 等），寧可漏判成 read。引用檔案超過 25 個時，靠後的檔案不做 write 判定，歸入 read，輸出裡會提示。
- `impact` 和 `change_context` 給的是傳遞閉包的上界，會高估影響面，輸出裡標明 depth 和截斷情況。
- 模組圖只收 git 跟蹤的原始檔。`.css`、`.png`、`.json` 這類資源 import 不進圖。
- 讀 import 只切詞、不建語法樹：`/` 是除號還是正則按前一個詞猜（`)`、`]`、`}` 後面一律當除號）；JSX 文本按普通程式碼切詞，落單的引號隻影響到行尾，落單的反引號會一直吞到下一個反引號。
- 型別位置的 `import()` 靠前後的詞認：前一個詞是 `typeof`，或 `import('./x')` 后面接 `.名字` 而不是呼叫，就和 `import type` 一樣算僅型別；帶 options 的 `import('./x', {...}).T` 認不出，按動態 import 算。測試裡經 `vi.mock` / `vi.importActual` 的字串載入的模組不算 import。
- 執行時按字串拼出來的註冊關係還原不了（`import.meta.glob` 已展開）。
- `callees` 預設略過 `node_modules/` 和 `.d.ts` 裡的條目，略過的數量在輸出末尾說明。模組頂層的呼叫顯示成 `<模組頂層> 文件名`。
- 只覆蓋 TS/TSX/JS（`allowJs: true`，`electron/*.cjs` 也在內）。`.md`、`.json`、shader 字符串查不到，用 rg。

## 文件同步

工具訪問檔案前比對 mtime，變了就整篇重推給 tsgo，邊查邊改不會拿到過期結果。同時開啟的文件超過 40 個時按 LRU 關閉最舊的。

## 改這個工具時要知道的

LSP 一側：

1. **服務端會反過來請求客戶端。** `initialized` 之后 tsgo 會發 `workspace/configuration` 和 `client/registerCapability`，不應答它就一直等，之後所有請求掛起。見 `lsp/client.mjs` 的 `#dispatch`。
2. **`workspace/symbol` 在沒有任何 `didOpen` 之前恆返回 `[]`。** 必須先推一個種子檔案把 project 拉起來（用 `src/types.ts`，不用 `App.tsx`：後者把全量載入壓在第一次呼叫上）。
3. **`start()` 和 `ensureOpen()` 會自鎖。** `#boot` 推種子檔案時不能走 `ensureOpen`（它會 `await start()`，而當時正在 `start()` 裡），所以有一個不 await 的 `#syncDoc`。
4. **`documentSymbol` 把 import 說明符當成 Variable 符號返回。** `resolve.mjs` 的 `importLineSet` 負責濾掉，支援跨行 import。
5. **SymbolKind 對 TS 寫法很粗糙。** `const f = () => {}` 報成 var，類型別名報成 class；`format.mjs` 的 `refineKind` 讀宣告行來糾正。
6. **函式的 `children` 是解構出來的引數，不是成員。** 只有 class / interface / enum 這類容器才展開 children。
7. **tsgo 捕獲 SIGTERM，光 `child.kill()` 殺不掉它**，會留下孤兒程序。`dispose()` 先按協議發 `exit` 再 SIGKILL 兜底，每條退出路徑（SIGTERM / SIGINT / SIGHUP / stdin 關閉 / `process.exit`）都挂了 handler。驗證：跑完 `smoke.mjs` 后 `pgrep -f "lib/ts[c] --lsp"` 應為空。

模組圖一側（`graph/`）：

1. **`import type` 和值匯入分開。** 一對檔案之間全是 `import type`（或型別位置的 `import('./x').T`、`typeof import('./x')`）才算純型別邊；只要還有一條值匯入（含動態 `import()`、glob），就是執行時依賴。分層檢查依賴這個區分。
2. **`git diff` 一律加 `--no-prefix`。** 開了 `diff.mnemonicPrefix` 的儲存庫字首是 `w/` 而不是 `b/`，寫死剝 `b/` 會得到錯的路徑。
3. **import 按詞讀，不用逐行正則。** `graph/specifiers.mjs` 先切詞再讀語句：多行 import、只為副作用的 `import './x'` 都要進圖，註釋、字串、模板串裡的「import」不算。切詞是自己寫的，因為生成 CODEMAP 的 workflow 不裝依賴，生成器只能用 Node 內建模組。
