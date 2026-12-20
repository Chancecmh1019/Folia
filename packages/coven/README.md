# Coven

半自動的程式碼庫維護編排。維護者本機的 Claude Code session 當監控者，按 [`skill/SKILL.md`](skill/SKILL.md) 操作，呼叫這裡的確定性指令碼：

- 把一批待處理的條目（檢查器的基線、lint 抑制……）認領下來；
- 交給只讀的 planner 寫契約，維護者批准；
- 派 generator 在各自的 worktree 裡實現；
- 每一輪新開 evaluator 評審；
- 開只指向本次整合分支的 PR。

寫 GitHub 只走指令碼，關口由指令碼把著，LLM 繞不過去。

這個包不知道自己裝在哪個專案裡：專案的東西（工作從哪來、怎麼驗證、哪些路徑敏感、角色提示裡的專案規則、怎麼準備 worktree）全部由**適配層**給。包裡只能 import 自己的文件和 Node 內建模組，執行時零依賴，以後可以原樣拆成獨立儲存庫。Folia 的適配層在 `dev/coven/`。

## 接入一個專案

1. 寫一份配置（欄位見下），在宿主儲存庫根目錄的 `package.json` 裡指過去：`"coven": { "config": "<路徑>" }`。也可以在根目錄放一個 `coven.config.json`，或者設環境變數 `COVEN_CONFIG`。
2. 寫一個適配層模組，配置裡的 `adapter` 指向它（相對配置檔案）。模組預設匯出 `defineAdapter({...})`（`import { defineAdapter } from 'coven'`），介面見 [`src/adapter.mjs`](src/adapter.mjs) 和下面一節。
3. `.coven/` 加進宿主儲存庫的 `.gitignore`。
4. 命令行入口是 `coven <命令>`（`bin/coven.mjs`）。監控 session 在宿主儲存庫的檢出裡跑全部命令；工作 worktree 里只用得上 `coven setup`（其余命令要 `.coven/state.json`，只在監控 session 那裡有）。宿主儲存庫一般給每個命令配一個 npm script。
5. 監控 session 的操作手冊是 [`skill/SKILL.md`](skill/SKILL.md)。宿主儲存庫自己的 skill 用同一個名字（`coven-supervisor`），只寫專案的部分（命令怎麼叫、來源、準備 worktree、怎麼真跑應用），開頭指向這份手冊。

### 配置

| 字段 | 內容 |
| --- | --- |
| `adapter` | 適配層模組的路徑，相對配置檔案 |
| `repo` | `owner/name` |
| `baseBranch` | 整合分支從哪切，預設 `main` |
| `hd0Confirmed` | HD0（模型、預算、身份、簽名）定了沒有；為 false 時只能幹跑 |
| `trackingIssue` | 跟蹤 issue 的編號：不屬於某個 issue 或 PR 的條目，認領評論發在這裡 |
| `prLabels` | Coven 開的 PR 帶的標籤 |
| `leaseHours`、`timeZone`、`timeZoneLabel` | 認領的租約時長；評論裡顯示租約用的時區 |
| `concurrency`、`maxReviewRounds` | 同時幾個 generator；評審最多幾輪（到了報 D811） |
| `budget` | `perTaskTokens`、`perRunTokens`，到了報 D813；`null` 不設 |
| `git.signCommits` | generator 的提交籤不簽名 |
| `roles` | `planner`、`generator`、`evaluator` 各用什麼 `model` 和 `effort` |
| `risk` | 敏感路徑表：`r3`、`r4` 兩組，每條 `{ prefix 或 pattern, why }` |
| `aeolian` | Aeolian 的標籤、代理、角色和上限（見 Aeolian 一節） |

### 適配層介面

| 字段 | 內容 |
| --- | --- |
| `id` | 名字 |
| `sources` | 範圍的來源：`{ <名字>: { describe, options?, list({ root, options }), hints?({ root }) } }`。`list` 返回條目 `{ key, kind, paths, code?, riskPaths?, note? }`，`options` 是這個來源收的命令列選項。`hints` 可選，返回 `{ <選項>: [{ value, label?, count? }] }`，Compass 拿它給選項列候選值 |
| `itemKeyPattern` | 可選：維護者手寫的認領首行裡，條目 key 長什麼樣（不能帶 g、y 標誌）；不給就認反引號包著的第一個 token |
| `baseRisk(item)` | 條目本身的基礎風險級（R0–R4）；harness 再按 `risk` 表的路徑往上調 |
| `ledger` | 可選：“只減不增”的賬本，`{ files, growth({ readBase, readHead, renameMap, newFiles }) }`。`files` 是相對檔案路徑。賬本檔案任何任務都能改，但 `growth` 報出的增長一律攔下（D841）；刪掉賬本檔案也該報 |
| `checks` | 驗收種類：`{ <kind>: { deterministic, run?(ctx), validate?(verify), order?, runsApp? } }`。确定性的由 `coven verify` 跑；`runsApp` 的要 evaluator 真跑應用 |
| `requiredKinds` | 可選：某種動作必須有的驗收，例如 `{ refactor: ['baseline'] }`（D806） |
| `worktree` | 可選：`flags` 是 `coven setup` 收的開關；`setup({ root, worktree, flags })` 準備工作 worktree；`inspect(worktree)` 返回要寫進 verify 結果的提醒 |
| `prompts` | `planner()`、`generator({ contract })`、`evaluator({ contract })` 各返回一組專案片段（字串），填進 [`roles/`](roles/) 模板里的 `{{project.*}}`。planner 要 `itemsIntro`、`reading`、`escalateWhen`、`scopeNote`、`criteria`、`extraRules`，可選 `example`（輸出格式的例子）；generator 要 `setup`、`steps`（列表）、`commitExample`、`forbidden`、`selfChecks`；evaluator 要 `reviewChecks`、`severity`，可選 `runApp`（怎麼真跑應用）。載入適配層時就會用樁資料核對一遍 |

`test/fixtures/adapter.mjs` 是一個和任何專案都無關的最小適配層，測試用它把整條流程走一遍。

## 命令

每個命令都認 `--help`，列出它的子命令和選項。

| 命令 | 做什麼 |
| --- | --- |
| `coven scope` | 從適配層的來源生成範圍，逐條算風險級（HD1）。`--help` 還會列出來源和它們的選項 |
| `coven state` | 賬本 `.coven/state.json`：開始（取作品號、切整合分支）、階段流轉、升級的決定（HD4）、人類介入、用量、收尾、審計 |
| `coven claim` | `coven:` 認領評論：認領、續租、改狀態、釋放 |
| `coven prompt` | 把角色模板填成提示 |
| `coven contract` | 匯入 planner 的契約（給任務編號）、給人看、批准（HD2）、記錄評審結論 |
| `coven verify` | 在工作 worktree 裡跑關口和確定性驗收項 |
| `coven pr` | 開 PR、合併，只進整合分支 |
| `coven setup` | 按適配層準備一個工作 worktree |
| `coven compass` | Coven Compass：本機網頁，看執行和認領、劃範圍、看歷史（見下一節） |
| `coven aeolian` | Aeolian：常駐輪詢，處理維護者加了 `aeolian: go` 的 issue、`aeolian: review` 的 PR（見 Aeolian 一節） |

寫 GitHub 的命令（claim、pr，以及會改認領評論的 state）只在有 `.coven/state.json` 的檢出裡能跑，也就是監控 session 那里。

## Coven Compass

`coven compass [--port 4317] [--open]` 在監控 session 的檢出裡起一個本機網頁（只聽 `127.0.0.1`），給維護者看和劃範圍用：

| 頁 | 內容 |
| --- | --- |
| 執行 | 這次執行的任務、階段、輪數、用量、PR，升級和維護者的決定，人類介入的時間線；每幾秒自動重新整理 |
| 認領 | 借本機 `gh` 讀跟蹤 issue 上的認領評論，用和指令碼同一套判定（`resolveClaims`）列出每個條目歸誰、租約到幾點、有沒有衝突和過期；標出哪些是這個檢出的 |
| 劃範圍 | 選適配層的來源，按它的選項（`hints` 給候選值）列出候選，風險級和敏感原因由指令碼算；勾選後存成 `.coven/scopes/<名字>.json`：條目和 `coven scope` 生成的一樣，`source` 另外記下每組勾選用的來源和選項。讀過認領後，候選上會標出誰持有，並寫明是什麼時候讀的 |
| 歷史 | `.coven/runs/` 下的執行記錄和總結 |

- 它只會寫 `.coven/scopes/` 下的範圍檔案：不寫 GitHub，不改 `.coven/state.json`。存範圍時按同樣的來源和選項重新列一遍：頁面傳回來的條目物件不算數，有條目已經列不出來（比如剛被修掉），整份拒絕，重新列一次再存。正在跑的執行用的範圍不能覆蓋；已有的同名範圍要頁面確認才覆蓋；賬本讀不了時只能存新名字。
- 存好範圍不等於開始執行：把範圍名交給監控 session，它照常 `coven state init --scope <名字>` 並記 HD1。
- 防護：只認 Host 是 `127.0.0.1` 或 `localhost` 的請求（擋 DNS 重繫結），別的網站發來的請求（Origin 不對）一律拒絕；介面要帶頁面裡的一次性令牌；頁面帶嚴格的 CSP，來自 GitHub 和賬本的文字都按純文本放進頁面。
- 頁面是 `compass/` 下的三個靜態檔案，沒有建置步驟、沒有依賴。

## 關口

- **風險級**：由適配層的 `baseRisk` 和配置的 `risk` 路徑表確定性地算，planner 只能往上調（D807）。契約的 `scope.paths` 能改到哪一級的路徑，風險級就至少是那一級；verify 再按實際改到的路徑查一次。R4 只寫方案不實現。
- **HD2**：R2 及以上的契約要維護者批准才能開工；R0、R1 用 `approve --auto`。批准記的是契約指紋，批准後改了契約就不算批准；重新批准要維護者 `--reapprove --by`。
- **契約**：
  - 批准後只有驗收項的 `passes` 能變（D804）。
  - diff 不能出 `scope.paths`（D803）。
  - 賬本不許增長（D841）。
  - 有一項沒過就不能開 PR（D802）。
- **verify 的順序**：clean → D801/D804 → D803 → D807 → D841。前面幾道關口沒過，就不跑工作區裡的程式碼。
- **評審**：每輪新開 evaluator，最多 `maxReviewRounds` 輪，還不過就 blocked（D811）。結論繫結 verify 跑的那個提交和契約指紋：之後有新提交，就要重新評審。blocked 的任務要維護者 `--unblock-by` 才能回去干活。
- **升級（HD4）**：planner 不能自己定的條目進 `escalations`，匯入時編號 `e1`、`e2`……，之後不刪。維護者的決定用 `coven state hd HD4 --escalation <編號> --decision replan|release|hold` 記：`replan` 把條目的認領改回 claimed，下一份 planner 提示帶上上一輪的問題和這條決定；`release` 釋放認領；`hold` 先放著。條目分進任務、被釋放、被新的升級取代時，這條升級記下怎麼了結的，執行記錄裡全部保留。
- **預算**：按 token 算，到了就 blocked（D813）。用量用 `coven state cost` 一筆一筆記：屬於任務的記到任務上；不屬於任務的（planner、監控 session 自己）寫 `--role`，記到執行本身，算進整次預算；只拿得到估算值的加 `--approx`，總結裡標“約”。
- **開 PR 和合並**：先續租，再核對條目還歸自己（D830）。只合目標是整合分支、提交就是評審看過的那個的 PR。

## 代號

按古典樂譜編目（[`src/catalogue.mjs`](src/catalogue.mjs)）。顯示名給人讀，機器名進分支、檔名和 id。

| 概念 | 顯示名 | 機器名 |
| --- | --- | --- |
| 一次真跑 | 作品號 `Op. 3` | `op3`，集成分支 `coven/op3`，佔號標籤 `coven-op3` |
| 一次干跑 | `WoO 2` | `woo2`，集成分支 `coven/woo2`（只在本地） |
| 任務 | `Op. 3 No. 2 "lyric-match-sources"` | `op3-no2`，工作分支 `coven/op3-no2` |
| 範圍 | `Fugue "boundaries"` | `fugue-boundaries`，體裁見 `GENRES` |

- 號只增不回收。佔號標籤不要刪：別的檢出取號時，靠它知道這個號用過。
- 風險級在給人看的地方配速度術語：R0 Presto、R1 Allegro、R2 Andante、R3 Adagio、R4 Grave。
- PR 標題末尾會自動加上任務號，例如 `[Op. 3 No. 2]`。

宿主儲存庫要保護整合分支的話（要求測試通過、禁止強推），分支模式寫 `coven/op*`，同時排除任務分支 `coven/op*-no*`：任務分支評審後還要推新提交。

## 干跑

`coven state init` 不加 `--live`（或者配置的 `hd0Confirmed` 為 false），就是干跑：

- 編 WoO 號，整合分支只在本地。
- 認領評論只記在 `.coven/state.json` 的 `dryComments` 裡；有跟蹤 issue 時，照樣讀真實的評論。
- `coven pr` 不推送、不開 PR：正文寫到 `.coven/prs/`，標題記進賬本，給人看的地方寫“干跑 PR”。
- `coven pr --merge` 在本地把工作分支合進整合分支（`git merge-tree`，不切換任何檢出）。後面依賴前面任務的任務，從整合分支切出時能看到前面的提交。

## 認領協議

多位維護者各自跑監控 session 時，用 `coven:` 評論防撞車。一條認領從頭到尾只用同一條評論，狀態變了就編輯它：首行給人看，後面跟一個隱藏標記給指令碼讀。

- 只認維護者（OWNER、MEMBER、COLLABORATOR）發的；別人發的忽略（D831）。
- 租約內的有效認領裡，評論建立得最早的持有條目，晚到的讓出（D830）。按 `claimId` 區分，同一位維護者開兩個監控 session 也不會撞車。
- 租約過期、沒人續的可以接手（D832）。接手方在新認領裡點名接手了誰，被接手的那條之後再續租也不算數。自己的租約過期了、又沒人接手，原地續上。
- 續租時，一小時內續過（或改過狀態）的不再編輯評論：監控 session 每次被喚醒都續租，每次都編輯的話，評論的編輯歷史全是噪音。續租之後租約總還剩 `leaseHours` 減一小時以上。換狀態（working、blocked、done……）總會編輯，順帶續上租約。
- 維護者手動處理時也可以手寫一條 `coven: claimed @自己 · \`<條目 key>\``，監控 session 會尊重它。

## Aeolian（標籤驅動的 issue、PR 處理）

Aeolian 是常駐在維護者本機的輪詢程序：維護者給 issue 加 `aeolian: go`，它就拉下來判斷、回覆、按情況關掉，真問題轉去實現、開 PR、等 CI、合併；給 PR 加 `aeolian: review`，它就評審、按意見修、等 CI、合併。全程只有確定性的編排器寫 GitHub（用本機 `gh` 的帳號，也就是維護者本人）、提交和推送（本機的 git）；模型在工作區裡幹活、只返回 JSON。代理程序的環境裡，GitHub 令牌換成無效值，`gh` 指向空的配置目錄（鑰匙串裡的登入也用不上），git 的憑據助手被清空、不許走 ssh。

角色只有兩個：**worker** 判斷 issue、寫契約、實現，之後按意見接著改（[`roles/aeolian-worker.md`](roles/aeolian-worker.md)、[`roles/aeolian-worker-fix.md`](roles/aeolian-worker-fix.md)）；**reviewer** 先只讀地看外部 PR（screen）、評審 PR、複核 worker 的改動。複核每次新開一個會話，和實現的不是同一個上下文。

兩個角色預設是寫級別：能改工作區裡的檔案、跑命令，工作區每次開工前重置。能不能跑某條命令、能不能聯網、能不能碰工作區以外的路徑，不寫死：硬規則（受保護的路徑、`denyCommands`、切換許可權模式）先攔，工作區裡的讀寫直接放，剩下的交給判斷模型（見下面的“許可權”）。只有 reviewer 看外部 PR（screen）時固定只讀、全是固定規則：那時還沒確認 PR 的程式碼能在本機跑。真正的防線仍是維護者看過 issue 再加標籤，以及憑據不在代理的環境裡。要收緊某個角色，在 `aeolian.roles.<角色>.access` 寫 `read-only`。

```
coven aeolian run [--once] [--dry-run] [--item issue:<n>|pr:<n>] [--agent <代理>|<角色>=<代理>,...] [--poll <秒>]
coven aeolian status        # 本地記著的條目和階段
coven aeolian labels        # 在儲存庫裡建好 aeolian: 標籤（已有的不動）
```

### 標籤

| 標籤 | 誰加 | 意思 |
| --- | --- | --- |
| `aeolian: go` | 維護者 | 請 Aeolian 處理這個 issue。只認有寫許可權的人加的（時間線裡看是誰加的），別人加的報 D850、不處理 |
| `aeolian: review` | 維護者 | 請 Aeolian 評審、修復併合並這個 PR（`review` 開啟時）。同樣只認維護者加的 |
| `aeolian: con moto` / `fermata` / `caesura` / `fine` | Aeolian | 正在處理 / 停下等維護者 / 出錯停下 / 這一次觸發處理完了 |

狀態標籤和留言沿用 Coven 的樂譜術語：Con moto（進行中）、Fermata（延長記號，停下等維護者）、Caesura（中斷，出錯停下）、Fine（曲終，也用於合併通知）；給作者的回覆和評審意見叫 Recitativo（宣敘），開出 PR 叫 Exposition（呈示部），往別人的 PR 上推修復叫 Variations（變奏）。留言首行是術語加署名 *by Aeolian Composer*；能實現的結論按風險級配速度術語（如 Allegro（R1））。

撤掉觸發標籤就停（釋放認領）；代理正在幹活時撤掉的，結論作廢（用量照記），不回覆、不關閉、不推送。處理完（Fine）或停下（Fermata、Caesura）以後，維護者**重新加一次**觸發標籤就是新的一次觸發。

### 流程

1. 認領：用 `coven:` 認領評論（同一套協議，條目 key 是 `issue:<n>`），多位維護者各跑一個 Aeolian 也不會撞車。等作者補材料時認領會放掉；這時別的維護者的 Aeolian 看到這一次觸發裡已經有 Aeolian 的回覆，就不接手。本機的賬本沒了（換了檢出、清了 `.coven/`）也一樣：這一次觸發裡已經有自己的評論或狀態標籤的，不再處理，要重來就重新加一次觸發標籤。
2. intake：worker 一次做完判斷、契約和第一輪實現（[`roles/aeolian-worker.md`](roles/aeolian-worker.md)）。`implement` 開啟時它在 issue 的 worktree（`<workspace>/issue-<n>`，分支 `aeolian/issue-<n>`，從最新的 `baseBranch` 開，依賴裝好）裡幹活，判成 `actionable` 的接著寫契約、實現，編排器按它給的提交資訊提交；別的結論改過的檔案不採用。`implement` 關著時在一份乾淨的 `baseBranch` 檢出裡只判斷、寫契約。結論：
   - `answer`：使用者用法問題或已知問題，回覆；把握不低於 `answerCloseConfidence` 時關閉，否則回覆後停在 `waiting`。
   - `needs-info`：回覆要材料，加 `needsInfoLabels`，等作者。作者在這條回覆之後又說了話才再判一次（Aeolian、認領和機器人的評論不算），最多 `maxIntakeRounds` 輪。
   - `duplicate`：回覆指向原 issue（原 issue 必須在給它的候選裡）；把握不低於 `answerCloseConfidence` 時關閉，否則停在 `waiting`。
   - `actionable`：真問題。`implement` 開啟時直接去 verify（下面的“實現”），否則停在 `waiting`（D812），說明裡附上契約。
   - `escalate`：要維護者判斷，停在 `waiting`。
   - 正文裡有衝著代理的指令（提示注入）：停在 `blocked`（D805）。
3. 回覆：代理寫的回覆先經過清洗（專案的憑據清洗、去 HTML 和圖片、HTML 實體原樣顯示；連結只留 `linkPrefixes` 開頭的，指向 issue、PR 的還得是這次允許引用的編號；`@`、不相關的 `#編號`、別的儲存庫的 `owner/repo#編號` 和 `GH-編號` 去掉連結效果），再套上固定的抬頭（“**Recitativo** · *by Aeolian Composer*（維護者某某請求處理）”）、頁尾和隱藏標記。頁尾裡說“會先關閉”之前先問過關閉護欄。同一次觸發、同一輪的回覆只發一次：發之前先找評論裡有沒有自己的標記。
4. 關閉：先過適配層的 `canClose` 護欄（Folia 用 triage 的同一套），護欄不放行就停在 `waiting`（D852）。關閉時加 `closeLabels[<結論>]`。

### 實現（issue → PR）

1. 契約（worker 在 intake 裡寫）：目標、不做什麼、`scope.paths`、風險級、驗收項（適配層登記的檢查種類）、PR 標題。issue 正文和討論裡提到的別的 issue（最多 5 個）一併給 worker，由它核對是不是同一個問題：代理不做 GitHub 操作。驗收項只能寫代理在工作區裡做得到的；要管理員身份、真實帳號、別的系統、實體裝置的實測，寫成維護者實測的項（適配層 checks 里 `manual: true` 的種類，Folia 叫 `manual`，只有 Aeolian 的契約能用）。契約照 Coven 的規矩核對（沒有任務號和基線條目），風險級取模型寫的和路徑規則算出的下限裡高的。**R4 只出方案**：不提交 worker 的改動，契約貼在說明裡，停在 `waiting`（D853）。第一輪的改動按 worker 給的提交資訊提交（不簽名，除非 `git.signCommits`）。依賴用適配層的 `worktree.setup` 裝，鎖檔案沒變就不重灌。
2. verify：先跑 Coven 的確定性驗收（`coven verify` 的同一套：乾淨、範圍 D803、風險 D807、賬本 D841、適配層的檢查）；沒過就把失敗的檢查當問題交給下一輪，不調 reviewer。過了再由 reviewer 在新的會話裡複核（Coven 的 [`roles/evaluator.md`](roles/evaluator.md)，專案片段用 reviewer 的 `evaluateChecks`），提示里附上 worker 的說明和沒做完的項（當資料，只作線索）。維護者實測的項不判。reviewer 改過的檔案做完就丟掉，推送的只是被評審的那個提交。
3. build：沒過時 worker 接著上一輪的提交按問題改（[`roles/aeolian-worker-fix.md`](roles/aeolian-worker-fix.md)），再回到 verify。最多 `maxBuildRounds` 輪（第一輪算在內），用完停在 `waiting`（D811）。
4. publish：推到 `aeolian/issue-<n>`。賬本跨觸發記著這個分支上次推的提交，遠端是別的提交（維護者推過）就不覆蓋，停在 `blocked`（D855）。提交信息和 PR 標題只留一行，別的 issue 的編號和 `@` 去掉連結效果（合進預設分支時 `closes #12` 會關掉別的 issue）。推完等 GitHub 把 PR 的頭更新過來再往下走。開 PR（正文 `Closes #<n>` + 契約 + worker 的實現說明、沒做完和沒證實的 + 維護者實測的清單，加配置的 `prLabels`），issue 下留一條 Exposition。同一個分支已經有開著的 PR 就不重開。
5. ci：等 PR 頭上的檢查（`ignoreChecks` 里的不算，`requiredChecks` 裡的必須出現併成功；fork 的工作流等批准時提示一次）。紅了按失敗的檢查再來一輪（D856）；綠了，風險級（契約的和 PR 實際改到的路徑取高的）不超過 `autoMergeMaxRisk` 就合併（`mergeMethod`，帶上評審過的提交號，頭變了 GitHub 會拒絕），留一條 Fine；超過的停在 `waiting`（D854）等維護者合併。契約裡有維護者實測的項時也不自動合併，停在 `waiting`（D854）等維護者實測、合併。PR 的頭上有了別人的提交（維護者在接手）也停（D854）。維護者自己合了、關了 PR，這一條隨之結束。

R3 照做（開 PR 但預設不自動合併），R4 只出方案。幹跑走到推送前為止：停在 `blocked`（D854），不推送、不開 PR。

### PR 評審（`aeolian: review`）

1. screen：先判斷這個 PR 的程式碼能不能在本機跑（裝依賴、跑型別檢查和單測就是在執行它）。維護者自己的、分支也在維護者手裡的 PR 直接過（維護者從貢獻者的 fork 開的 PR 照樣要讀：貢獻者還能往上推）。先把 PR 的頭檢出到一個**從來不裝依賴**的目錄（`<workspace>/pr-<n>-screen`），按這個提交本身的改動判斷：改了 `unsafePaths` 或 `extraUnsafePaths`（`package.json`、鎖檔案、`.npmrc`、CI、git 鉤子、建置和測試的配置、二進位制，加上專案自己會在檢查時執行的指令碼）的不跑，停在 `waiting`（D820）；否則 reviewer 只讀地看一遍 diff（[`roles/aeolian-screen.md`](roles/aeolian-screen.md)）。這一步固定按只讀跑，不交給判斷模型；只讀命令表（全域性的或 `roles.reviewer.readCommands`）去掉會跑專案程式碼的（`npm`、`node`、`tsc`……）。有任何疑點、疑似注入都不跑（D820）。
2. review：reviewer 在裝好依賴的 PR 檢出（`<workspace>/pr-<n>`）裡評審（[`roles/aeolian-reviewer.md`](roles/aeolian-reviewer.md)），評審意見作為 Recitativo 貼到 PR 上。沒有 medium 及以上的問題就轉去等 CI、合併（同上面的第 5 步）；有就把問題拼成一份契約（範圍是整個儲存庫，驗收是型別檢查、架構檢查、reviewer 列的單測和一項“意見都改了”），走 build（worker）→ verify（reviewer 複核）。風險到了 R4 的只貼意見，不改別人的 PR（D853）。評審意見要等代理跑完、重新核對過觸發和 PR 的頭才發。PR 的分支推不上去（fork 沒允許維護者修改）就停在 `waiting`（D855），等作者按意見改。
3. publish：修復推回 PR 的分支（fork 的推到 fork，不強推），留一條 Variations，然后等 CI、合併。評審直接通過、但作者的 CI 沒過的，停在 `waiting`（D856）等作者。
4. 評審期間 PR 的頭被別人改了（作者又推了），回到 screen 從頭看（上一輪的評審意見作廢）：新提交也要先讀過才在本機跑，合併的永遠是這次評審過的頭。自己推的提交不算；GitHub 更新 PR 的頭有延遲，還看到推之前的頭時先等著。

### 出錯、預算、說明

出錯按 `maxAttempts` 重試，用完停在 `blocked`；超 `budget.perTaskTokens` 直接停在 `blocked`（D813）。用量和 CLI 一個口徑：快取讀取不算。停下時貼到 issue 上的說明（Fermata、Caesura）首行只寫程式碼和一句話、下面是模型給維護者的總結（或者方案、沒過的驗收項），出錯的原文（stderr）只在本機日誌裡；貼出去的文字都去掉本機路徑。進新階段後的同步（狀態標籤、認領、說明）失敗了，下一輪補做。

### 代理

`aeolian.agents` 登記能用的代理，`aeolian.roles.worker`、`aeolian.roles.reviewer` 各選一個；`--agent` 臨時換（`--agent codex-acp` 全換，`--agent reviewer=agy-cli` 只換一個角色）。換了代理時，模型和思考檔位用那個代理自己的 `model`、`effort`。角色還可以寫 `timeoutMinutes`（預設 30）、`access`（預設 `write`）和 `readCommands`（只讀時放行的命令，不寫用全域性的 `readCommands`）。舊配置裡的 `intake`、`planner`、`generator`、`evaluator`、`screen` 會報錯，提示改成這兩個。

| 字段 | 內容 |
| --- | --- |
| `protocol` | `acp`（Agent Client Protocol，stdio 上的 JSON-RPC）或 `cli`（一次性命令行，提示走 stdin） |
| `command`、`args`、`env` | 怎麼起；`args` 和 `env` 裡可以寫 `{{model}}`、`{{effort}}`、`{{cwd}}`，沒有值的佔位連同前一個 `--選項` 一起去掉 |
| `model`、`effort` | 這個代理的預設模型和思考檔位 |
| `accessArgs` | 按訪問級別（`read-only`、`write`）追加的引數 |
| `modes` | ACP：按訪問級別設的會話模式（`session/set_mode`） |
| `sessionMeta` | ACP：按訪問級別放進 `session/new` 的 `_meta`（例如 claude-agent-acp 的 `claudeCode.options.tools` 限定工具） |
| `parse` | CLI：輸出怎麼讀，`claude-json`、`codex-jsonl`、`json`、`text` |

ACP 代理的模型和思考檔位按 `configOptions`（`category` 為 `model`、`thought_level`，用 `session/set_config_option`）設，老版本代理退回 `models` / `session/set_model`。配置的名字按精確值、再按包含關係挑；代理沒有這個選項就用它的預設值，記一行日誌。

### 許可權

ACP 代理要許可權時，由編排器按訪問級別答覆（`src/aeolian/agents/policy.mjs`）。

寫級別：硬規則先定，攔受保護路徑、`denyCommands` 和切換許可權模式；工作區內的讀、查、改直接放。剩下的（聯網、碰工作區以外的路徑、跑命令、別的工具）配了 `aeolian.judge` 就交給**判斷模型**（`src/aeolian/agents/judge.mjs`）：一個不帶工具的便宜模型，拿到角色、階段、在處理哪個 issue、工作區和這次呼叫（當資料），回答放不放行和一句理由。為正常開發放行，例如建置、測試、從官方包源裝依賴、查公開文件、只讀地看本機環境。讀或外傳憑據、把資料發到別處、改工作區以外的檔案、推送和呼叫寫介面、裝系統級軟體、看不出意圖的，都拒絕。出錯、超時、回答不合格一律按拒絕算；同一角色、階段裡一樣的呼叫只問一次。沒配 `judge` 時退回固定規則：命令放，工作區以外的路徑和聯網（除非 `allowFetch`）拒。

claude-agent-acp 自帶 Claude Code 的 auto 模式（自己的分類器判斷許可權），寫級別的 `modes` 寫 `auto` 就由它判斷，不來問；設不了這個模式（本機設定停用了）時退回 `default`，照樣來問。沒有這種模式的代理（codex、agy）都來問，由上面的規則和判斷模型答覆。

配成 `read-only` 的角色（以及 screen）只放讀、查（路徑、Glob 的模式都不能出工作區），以及命中 `readCommands`、引數不出工作區（含 `C:x`、`env:`、`HKCU:` 這類 Windows 寫法）、不帶會執行程式或寫檔案的選項（`git grep -O`、`rg --pre`、`--output`、`--ext-diff`……，git 長選項的縮寫也算）的命令。代理的命令可能在 bash、PowerShell 或 cmd 裡跑，三者的引號和轉義規則不同，所以只讀命令只認三者都按字面理解的寫法：引號只認雙引號，引號外只許字母數字和少數標點，雙引號裡再多空格和 `|()` 這類；反斜槓、單引號、`$`、`%`、智慧引號一律拒絕；聯網（`fetch`）預設不放，`allowFetch` 開啟。

每次工具呼叫都在終端日誌裡記一行（命令、檔案路徑或搜尋模式；多行命令只留第一行，寫上一共幾行），代理自己放行、沒來要許可權的也記；來要許可權的再記一行裁決。

代理自己先放行了的不會來問。Claude Code 會按本機設定（allow 規則、預設許可權模式）自己放行，所以 claude-agent-acp 只讀時要用 `modes` 把會話模式固定成 `default`，用 `sessionMeta` 的 `claudeCode.options.settingSources: []` 不讀本機設定，只讀角色再用 `tools` 只開 Read、Grep、Glob、Bash。這樣配置後實測：讀工作區外的檔案、Glob 工作區外的模式、`cat` 工作區外的檔案都會來問，都被拒。有的代理（agy）工具一被拒就結束這一輪、什麼也不說：回覆裡沒有 JSON 時，在同一個會話裡追問，最多兩次。幾輪的用量相加（claude-agent-acp 報的是每輪的增量；別的代理如果報會話累計值，追問時會多算）。

`cli` 代理（`claude -p`、`codex exec`、`agy -p`）不走許可權回撥，編排器裁決不了，只能靠它們自己的開關（`--allowedTools`、`--sandbox read-only`、`--mode plan`）。其中 `codex exec --sandbox read-only` 是真的沙箱；`claude -p` 的 Read、Grep、Glob 不限路徑，還會讀本機設定。所以 `cli` 代理只當 ACP 不可用時的退路。

超時時連同子孫程序一起停掉（Windows 上 `npx`、`codex` 這類 `.cmd` 經 cmd.exe 起，真正幹活的是孫程序，用 `taskkill /T`）。排查代理行為時設 `AEOLIAN_ACP_TRACE=<文件>`，雙向的 ACP 原始報文都追加進去。

### 配置（`aeolian` 段）

| 字段 | 預設 | 內容 |
| --- | --- | --- |
| `labels` | 見上 | 各標籤的名字（字串）或 `{ name, color, description }` |
| `pollSeconds` | 300 | 輪詢間隔 |
| `workspace` | `../coven-worktrees/aeolian` | 代理讀程式碼的檢出放哪（相對宿主儲存庫根目錄） |
| `implement` | false | `actionable` 要不要轉去實現 |
| `review` | false | 處不處理 `aeolian: review` 的 PR |
| `maxBuildRounds` | 3 | 實現最多幾輪（reviewer 複核沒過、CI 沒過各算一輪） |
| `mergeMethod` | merge | 自動合併的方式（`merge`、`squash`、`rebase`） |
| `ignoreChecks` | 空 | 不算進 CI 的檢查名（正則，不分大小寫） |
| `requiredChecks` | 空 | 必須出現併成功的檢查名（正則），比如分支保護要求的；空時已經出現的檢查全綠就算 |
| `unsafePaths` | 見 `config.mjs` | 外部 PR 改了這些路徑就不在本機跑（正則） |
| `extraUnsafePaths` | 空 | 專案自己的、檢查時會執行的路徑，加在 `unsafePaths` 后面 |
| `maxAttempts`、`maxIntakeRounds` | 2、3 | 出錯重試幾次；needs-info 最多判幾輪 |
| `answerCloseConfidence` | 0.8 | `answer` 把握到多少才關閉 |
| `autoMergeMaxRisk` | R2 | PR 到哪個風險級以內自動合併 |
| `linkPrefixes`、`closeLabels`、`needsInfoLabels` | 空 | 回覆裡留哪些連結；關閉時按結論加的標籤；要材料時加的標籤 |
| `readCommands`、`denyCommands`、`allowFetch` | 空、空、false | 許可權策略（正則） |
| `agents`、`roles` | — | 見上。worker 總要配；`implement`、`review` 開啟時 reviewer 也要配 |
| `judge` | 無 | 判斷模型：`{ agent, model?, effort?, timeoutSeconds? }`（預設 90 秒），`agent` 是 `agents` 裡登記的名字，按只讀級別起、不給工具 |

### 適配層的 `aeolian` 段

| 字段 | 內容 |
| --- | --- |
| `prompts.worker({ config, issue?, contract? })` | 必須：worker 模板裡的專案片段（字串）。欄位見 `src/aeolian/implement.mjs` 的 `ROLE_FIELDS.worker`：判斷用的 `about`、`reading`、`knownIssues`、`replyStyle`，契約用的 `scopeNote`、`criteria`、`prTitle`、`extraRules`，實現用的 `steps`、`scopeException`、`selfChecks`、`commitExample`、`forbidden` |
| `prompts.reviewer({ config, pull?, contract? })` | `implement`、`review` 開啟時必須：`reading`、`reviewChecks`（評審 PR）、`evaluateChecks`（複核 worker 的改動）、`severity`、`screenNotes`（只讀地看外部 PR），可選 `runApp` |
| `prepare(text)` | 可選：issue 正文和評論交給模型前的整理（截斷、去日誌噪音） |
| `scrub(text)` | 可選：回覆發出前的憑據清洗 |
| `triageFacts(comments)` | 可選：專案已有的分診結論，一起交給 worker |
| `canClose({ issue, verdict, timeline, closesSoFar, requestedBy })` | 可選：關閉護欄，返回 `{ allowed, blockedBy }`（`blockedBy` 是原因列表）；不給就都放行 |

### 本地文件

`.coven/aeolian/` 下：`state.json`（條目和階段、契約、輪數、認領）、`log.jsonl`（每一步）、`daemon.lock`（同一個檢出只跑一個）。幹跑用 `state.dry.json`、`log.dry.jsonl`，GitHub 只讀不寫，要寫的內容記進日誌。

## 本地文件（`.coven/`，宿主儲存庫要 git 忽略）

| 路徑 | 內容 |
| --- | --- |
| `state.json` | 本次執行的賬本 |
| `scopes/<名字>.json` | 範圍 |
| `contracts/<任務>.json`、`<任務>.approved.json` | 契約，和 HD2 批准時的快照 |
| `verify/<任務>-<提交>.json`、`<任務>-latest.json` | 確定性檢查的結果 |
| `reviews/<任務>-r<輪>.md` | 評審記錄 |
| `prs/<任務>.md` | PR 正文 |
| `runs/` | 執行記錄和總結（任務、升級和維護者的決定、每次人類介入的內容、用量）；新開一次執行時，上一次的契約、評審等整批挪進 `runs/<執行>/` |

## 程式碼

8xx 的定義在 [`src/codes.mjs`](src/codes.mjs)：

- D801–D807：開 PR 前的阻斷項；
- D810–D813：任務停下等人；
- D820：外部程式碼未獲準執行；
- D830–D832：認領協議；
- D841：賬本增長；
- D850–D856：Aeolian（觸發標籤不是維護者加的、代理輸出不合格、關閉被護欄攔下、R4 只出方案、等維護者合併、PR 分支推不上去、CI 沒過）。

## 測試

`test/` 用 vitest（開發依賴），配合 `test/fixtures/adapter.mjs` 這個假適配層。在宿主儲存庫裡由它的 vitest 配置一起跑（Folia：`vitest.config.ts` 的 include 有 `packages/*/test/**/*.test.mjs`）。
