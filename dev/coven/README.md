# Coven 的 Folia 適配層

Coven 是“檢查器 + 編排 + 人類關鍵決策”的整套體系。編排部分（harness）在 [`packages/coven/`](../../packages/coven/README.md)，不依賴 Folia，以後可以拆成獨立儲存庫，那裡的 README 講認領協議、契約和關口、代號、幹跑。這個目錄是 Folia 接上它的地方：

| 文件 | 內容 |
| --- | --- |
| `config.json` | 執行配置：儲存庫、跟蹤 issue、維護者定的執行引數（模型、預算、併發、租約、簽名、PR 標籤）、敏感路徑表。根目錄 `package.json` 的 `"coven": { "config": … }` 指到這裡 |
| `adapter.mjs` | 適配層：範圍的來源、風險的基礎級別、賬本、驗收種類、角色提示裡的 Folia 部分 |
| `setupWorktree.mjs` | 工作 worktree 怎麼準備（`npm run coven:setup`） |
| `aeolianHooks.mjs` | Aeolian 的 Folia 部分：兩個角色（worker、reviewer）的提示片段、正文整理和憑據清洗、triage 的結論、關閉護欄 |

監控 session 怎麼操作，見 `skills/coven-supervisor/SKILL.md`（Folia 的部分），以及它指向的通用手冊 `packages/coven/skill/SKILL.md`。

## 來源：工作從 Dedicatus 來

- `baseline`：`dev/dedicatus/baseline.json` 的條目，一條一項。`--codes` 按字首篩（`D1` 是全部分層邊界）；程式碼已經廢棄或不存在的跳過。
- `lint`：`eslint-suppressions.json` 裡某條規則在某個目錄下的抑制，每個“規則 × 目錄”一項，key 是 `lint:<規則>@<目錄/>`。一個目錄幾十個檔案，逐個認領會刷屏。風險按其中每個檔案算。

在 Coven Compass 裡劃範圍時，兩個來源都給選項的候選值（`hints`）：`baseline` 列出基線裡有哪些程式碼、各幾條；`lint` 列出有抑制的規則和目錄（到第三層），按抑制數排。

風險的基礎級別：

- 只動空白和引號的風格規則（D430–D432）是 R0；
- 可自動修復的 `consistent-type-imports`（D405）是 R1；
- 其余是 R2。

harness 再按 `config.json` 的 `risk` 表往上調。

## 賬本：基線和抑制只減不增

`ledger.files` 是 `dev/dedicatus/baseline.json` 和 `eslint-suppressions.json`。任何任務都能改這兩個檔案（修好以後要 prune），但 `coven verify` 每次都查有沒有任何一條增長（D841），用的是 Dedicatus 自己的 `baselineGrowthWithTransfers` 和 `suppressionGrowth`。

- 挪檔案時，條目跟著改名走，不算增長；前提是跑過 `npm run dedicatus -- --migrate-renames`。
- 抑制這邊比 CI 嚴：CI 能把搬進新檔案的抑制按挪過來的行抵扣；D841 只比賬本檔案、不看搬了哪些行，拆檔案時帶走抑制的重構會被攔下，交給維護者。

## 驗收種類

| 種類 | 确定性 | 怎麼判 |
| --- | --- | --- |
| `typecheck` | 是 | `node_modules/typescript/bin/tsc --noEmit` |
| `unit` | 是 | `vitest run -c vitest.config.ts <target…>`；Node 25 自動加 `--no-experimental-webstorage` |
| `dedicatus` | 是 | `dev/dedicatus/cli.mjs --json --base <合併基點> --all`：模組圖檢查，加上改過的檔案的 ESLint（和 CI 的 lint job 一樣）；沒有新的 error 算過。不用寫 `target`，舊契約裡的 `graph`、`all` 跑的都是這一套 |
| `baseline` | 是 | 在 dedicatus 之後跑：條目從 HEAD 的基線裡消掉、Dedicatus 也查不出來；lint 條目的抑制降到 0。基線一條沒少報 D806 |
| `review` | 否 | evaluator 讀 diff |
| `component` | 否 | evaluator 跑 Playwright 元件測試 |
| `preview`、`desktop` | 否，要真跑應用 | 開發伺服器 + `?skipStartup&mockSong`，或者 `skills/run-desktop` |

重構任務必須有 `baseline`（`requiredKinds`）。

`dedicatus` 每次都跑 ESLint：ESLint 有按目錄生效的規則，挪檔案就可能換規則（例如元件裡直接讀寫 `localStorage` 是 D411，挪進 `src/stores/` 就成了 D508，舊路徑上的抑制帶不過去），只跑模組圖查不出來。

## 準備 worktree

`npm run coven:setup`：

1. 先 `npm ci --ignore-scripts`。
2. 如果失敗，而且失敗的是 `setupWorktree.mjs` 裡登記的“可能被擋的包”（現在只有 `kugoumusicapi`，它從 GitHub 下載 tarball，部分雲端環境返回 403），就在 worktree 旁邊的臨時目錄裡，用去掉這些包的 package.json 和 lock 再裝一次，然後把 `node_modules` 挪進 worktree。worktree 裡跟蹤的檔案一個都不動。
3. 再裝 ESLint 隔離環境（`npm run lint:install`）：verify 每次都跑 ESLint。

少裝了哪些包，由 `inspect` 告訴 `coven verify` 寫進結果，evaluator 據此不把相關的失敗算成這次改動的問題。generator 遇到裝不上的包不自己想辦法繞，都走這個指令碼。

## Aeolian：維護者加標籤，本機處理 issue 和 PR

`npm run aeolian -- run`（常駐）；`--once` 只跑一輪，`--dry-run` 不寫 GitHub（實現走到推送前為止），`--item issue:<n>`、`--item pr:<n>` 只處理一個。第一次用先 `npm run aeolian -- labels` 建標籤。流程和配置見 [`packages/coven/README.md`](../../packages/coven/README.md) 的 Aeolian 一節。

和 triage bot 的分工：

- triage（GitHub Actions + DeepSeek）照常給新 issue 分類、貼標籤、發首條回覆；Aeolian 只處理維護者加了 `aeolian: go` 的 issue，把 triage 的結論（隱藏標記 `folia-triage:v1`）一起交給 worker。
- 回覆的整理和清洗用 triage 的 `prepareBodyForLlm`、`scrubCredentials`。
- 關閉用 triage 的 `canClose` 護欄，原因是 `aeolian`：結論必須是 `answer` 或 `duplicate`，要有請求的維護者、已經回覆過；不受 triage 每次執行的關閉上限限制。關閉加 `bot: auto-closed`（重複的再加 `duplicate`）。
- 停下來的 issue（`aeolian: con moto`、`fermata`、`caesura`）不會被 triage 的 stale 流程關掉（`.github/triage/config.json` 的 `exemptLabels`）。
- 已知問題（`knownIssues`）由登入排障手冊 `login-playbook.json` 的原因和 triage 的 `outOfScope` 生成，改那兩處就行。

Folia 打開了實現和 PR 評審（`implement`、`review`）：

- `aeolian: go` 的 issue 判為真問題後，worker 在同一個會話裡寫契約、實現，Coven 的確定性驗收加 reviewer 在新會話裡複核，推到 `aeolian/issue-<n>`、開 PR（加 `bot: skip`，triage 不碰）。R0–R2 在 CI 全綠後自動合併（merge 提交）；R3 開 PR 但等維護者合併；R4 只把方案貼在 issue 上。
- `aeolian: review` 的 PR：外部貢獻者的 PR 先靜態讀（改了 `package.json`、鎖檔案、CI、建置配置的直接不在本機跑），判斷安全才裝依賴、評審；有問題就按意見修，推回 PR 的分支（作者沒允許維護者修改的，只貼意見）。
- CI 依 `requiredChecks` 驗證必要的檢查。fork 來的 PR 的工作流要維護者先在 GitHub 上批准，Aeolian 會等著並提示一次。
- 依賴用 `coven:setup` 同一套裝（`setupWorktree`），鎖檔案沒變不重灌。工作區在 `../coven-worktrees/aeolian/`：`main`（不實現時 worker 讀程式碼）、`issue-<n>`、`pr-<n>`。

代理預設是 `claude-acp`（`npx @agentclientprotocol/claude-agent-acp`，用本機 Claude Code 的登入），worker、reviewer 都用 opus；角色預設能改工作區、跑命令，許可權由 Claude Code 的 auto 模式判斷。換成 codex、agy 這類沒有 auto 模式的代理時，它們來要的許可權交給判斷模型 `claude-judge`（haiku，不給工具）。只讀時（reviewer 看外部 PR）限定只用 Read、Grep、Glob、Bash 四個工具。也登記了 `codex-acp`、`agy-acp` 和三個命令列版本，`--agent` 換。

## 命令

`npm run coven:<命令> -- <引數>`，對應 harness 的 `coven <命令>`：`scope`、`state`、`claim`、`prompt`、`contract`、`verify`、`pr`、`setup`、`compass`。

## 測試

- harness：`packages/coven/test/`（用一個假適配層，不碰 Folia）；
- 這個適配層：`test/unit/coven/foliaAdapter.test.ts`、`test/unit/coven/aeolianHooks.test.ts`；
- harness 只 import 自己的文件：`test/unit/dedicatus/contracts/packageIndependence.test.ts`（D308）。
