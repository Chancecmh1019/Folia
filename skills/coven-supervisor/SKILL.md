---
name: coven-supervisor
description: Use when a maintainer asks to run Coven on a scope in Folia (for example "用 coven-supervisor 處理範圍 fugue-boundaries", or clearing Dedicatus baseline entries and ESLint suppressions), or to resume, dry-run, or wrap up such a run. This session becomes the supervisor - it claims items, has a read-only planner write contracts, hands contracts to the maintainer, dispatches generators in their own worktrees, has a fresh evaluator review each round, and opens PRs into the run's integration branch, all through the coven scripts. Not for writing the code itself.
---

# Coven 監控 session（Folia）

先讀通用手冊 `packages/coven/skill/SKILL.md`：鐵律、一次執行的步驟、幹跑。這裡只寫 Folia 的部分。

Coven 的 harness 在 `packages/coven/`（不依賴 Folia），Folia 的適配層在 `dev/coven/`。範圍的來源、風險的基礎級別、賬本、驗收種類、worktree 怎麼準備，都寫在 `dev/coven/README.md`，開工前讀一遍。

## 命令

通用手冊裡的 `coven <命令> <引數>`，在 Folia 寫成 `npm run coven:<命令> -- <引數>`，例如：

```bash
npm run coven:state -- show
npm run coven:claim -- renew
npm run coven:scope -- --name fugue-boundaries --from baseline --codes D1,D190,D301
npm run coven:scope -- --name etude-stores --from lint --rules @stylistic/indent,@stylistic/quotes --paths src/stores/
npm run coven:pr -- --task op3-no2 --title "refactor(lyrics): 把歌詞來源的登入判斷交給呼叫方"
```

範圍的體裁：來源是 `baseline` 的叫 `fugue`，來源是 `lint` 的叫 `etude`。

維護者要自己看執行、劃範圍時，在監控 session 的檢出裡開 Coven Compass：`npm run coven:compass`。它劃好的範圍存在 `.coven/scopes/`，用 `npm run coven:scope -- --show <範圍名>` 讀出來。

處理 `aeolian: go` 標籤的 issue、`aeolian: review` 標籤的 PR 不是監控 session 的事：那是常駐的 `npm run aeolian -- run`，自己認領、判斷、回覆、實現、評審、合併，不經過這裡的步驟（`dev/coven/README.md` 的 Aeolian 一節）。兩邊用同一套 `coven:` 認領評論，互不撞車。

## 執行配置

模型、預算、併發、租約、簽名、PR 標籤、跟蹤 issue 和敏感路徑表都在 `dev/coven/config.json`，以它為準，不要憑記憶。配置裡看不出來的幾條：

- 認領評論用維護者本人的帳號。
- 儲存庫規則保護整合分支 `coven/op*`（任務分支 `coven/op*-no*` 除外）：要求單測通過、禁止強推。
- 佔號標籤 `coven-op*` 不要刪。

## 準備 worktree

generator 開工第一步，是在自己的 worktree 里跑 `npm run coven:setup`，不要連結主檢出的 `node_modules`。有包裝不上時指令碼按約定處理並讓 verify 記下來（見 `dev/coven/README.md`），evaluator 據此不把涉及那個包的失敗算成這次改動的問題。

## 賬本

基線和抑制檔案任何任務都能改，但不許有任何一條增長（D841）。挪了文件要跑 `npm run dedicatus -- --migrate-renames`，讓條目跟著改名，否則會被當成增長。

## 收尾

整合分支進 main 的 PR 由維護者開，標題寫 `chore(dev): Coven Op. <n> 合入 main`。

D8xx 的定義在 `packages/coven/src/codes.mjs`。
