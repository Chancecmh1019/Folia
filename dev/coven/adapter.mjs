import fs from 'node:fs';
import path from 'node:path';
import { defineAdapter, isRelativePath } from '../../packages/coven/src/index.mjs';
import { baselineGrowthWithTransfers, loadBaseline, parseBaseline, suppressionGrowth } from '../dedicatus/baseline.mjs';
import { ESLINT_RULE_CODES, codeInfo } from '../dedicatus/codes.mjs';
import { aeolianHooks } from './aeolianHooks.mjs';
import { missingPackageNotes, setupWorktree } from './setupWorktree.mjs';
// dev/coven/adapter.mjs
// Coven 的 Folia 適配層（harness 在 packages/coven/，介面見那裡的 README 和 src/adapter.mjs）。
// 工作從 Dedicatus 來：基線條目（邊界、環……）和 ESLint 抑制；驗證用 tsc、vitest、Dedicatus；
// 賬本是基線和抑制檔案，只減不增；角色提示裡的專案規則指向 docs/repository-layout.md 和 skills/。

const BASELINE_FILE = 'dev/dedicatus/baseline.json';
const SUPPRESSIONS_FILE = 'eslint-suppressions.json';
/** 只動空白和引號的風格規則（R0），可自動修復的 lint（R1）。其餘 R2。 */
const STYLE_CODES = new Set(['D430', 'D431', 'D432']);
const AUTOFIX_CODES = new Set(['D405']);

// ---- 條目 ----

/** 基線 key 裡涉及的路徑：`D102:a->b` 是 a、b，`D301:a` 是 a。 */
export function pathsOfKey(key) {
    const colon = key.indexOf(':');
    return key.slice(colon + 1).split('->');
}

/** 抑制條目的 key：`lint:<規則>@<路徑字首>`。 */
export const lintKey = (rule, prefix) => `lint:${rule}@${prefix}`;

/**
 * 基線條目變成範圍條目。codes 按字首匹配（D1 匹配 D101–D190）；已廢棄、不存在的程式碼跳過。
 * @param {string[]} entries
 * @param {{ codes?: string[] }} options
 */
export function baselineItems(entries, { codes = [] } = {}) {
    return entries
        .filter(key => {
            const code = key.split(':')[0];
            return codeInfo(code) && (codes.length === 0 || codes.some(prefix => code.startsWith(prefix)));
        })
        .map(key => ({ key, kind: 'baseline', code: key.split(':')[0], action: 'refactor', paths: pathsOfKey(key) }));
}

/**
 * eslint-suppressions.json 裡的抑制變成範圍條目，每個“規則 × 路徑字首”一項（一個目錄幾十個檔案，逐個認領會刷屏）。
 * 風險按其中每個檔案算（riskPaths）。同時給了 `src/` 和 `src/demo/` 這樣套在一起的字首時，只按外面那個出條目：
 * 兩個條目會蓋住同樣的檔案，分進兩個任務就會改同一批檔案。
 * @param {Record<string, Record<string, { count: number }>>} suppressions
 * @param {{ rules: string[], prefixes: string[] }} options
 */
export function lintItems(suppressions, { rules, prefixes }) {
    const items = [];
    const outer = [...new Set(prefixes)].filter((prefix, _index, all) => !all.some(other => other !== prefix && prefix.startsWith(other)));
    for (const rule of rules) {
        for (const prefix of outer) {
            const files = Object.keys(suppressions).filter(file => file.startsWith(prefix) && suppressions[file][rule]).sort();
            if (files.length === 0) continue;
            const count = files.reduce((sum, file) => sum + suppressions[file][rule].count, 0);
            items.push({
                key: lintKey(rule, prefix), kind: 'lint', code: ESLINT_RULE_CODES[rule] ?? 'D490', rule, action: 'refactor',
                paths: [prefix], riskPaths: files, files, count, note: `${files.length} 個檔案，${count} 處`,
            });
        }
    }
    return items;
}

// ---- Compass 裡來源選項的候選值 ----

/** 基線裡有哪些程式碼，各幾條（Compass 的 --codes 選項）。 */
export function baselineHints(entries) {
    const counts = new Map();
    for (const key of entries) {
        const code = key.split(':')[0];
        if (codeInfo(code)) counts.set(code, (counts.get(code) ?? 0) + 1);
    }
    return { codes: [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([code, count]) => ({ value: code, label: codeInfo(code).name, count })) };
}

/** 抑制檔案裡有哪些規則、哪些目錄（到第三層）有抑制，各多少處（Compass 的 --rules、--paths 選項）。 */
export function lintHints(suppressions, { maxPaths = 80 } = {}) {
    const rules = new Map();
    const dirs = new Map();
    for (const [file, byRule] of Object.entries(suppressions)) {
        const total = Object.values(byRule).reduce((sum, entry) => sum + (entry.count ?? 0), 0);
        for (const [rule, entry] of Object.entries(byRule)) rules.set(rule, (rules.get(rule) ?? 0) + (entry.count ?? 0));
        const parts = file.split('/').slice(0, -1);
        for (let depth = 1; depth <= Math.min(3, parts.length); depth++) {
            const dir = `${parts.slice(0, depth).join('/')}/`;
            dirs.set(dir, (dirs.get(dir) ?? 0) + total);
        }
    }
    return {
        rules: [...rules].sort((a, b) => b[1] - a[1]).map(([rule, count]) => ({ value: rule, label: ESLINT_RULE_CODES[rule] ?? 'D490', count })),
        // 計數是這個目錄下所有規則的抑制合計（不隨選的規則變）
        paths: [...dirs].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, maxPaths).map(([dir, count]) => ({ value: dir, label: '各規則合計', count })),
    };
}

/** 條目本身的基礎風險級。 */
export function baseRisk(item) {
    if (STYLE_CODES.has(item.code)) return 'R0';
    if (AUTOFIX_CODES.has(item.code)) return 'R1';
    return 'R2';
}

// ---- 賬本：基線和抑制只減不增 ----

const parseJsonOr = (text, fallback) => (text === null ? fallback : JSON.parse(text));

const readSuppressions = root => JSON.parse(fs.readFileSync(path.join(root, SUPPRESSIONS_FILE), 'utf8'));

/**
 * 基線和抑制有沒有增長（harness 的 D841）：不看契約寫沒寫 dedicatus 項，每次都查。
 * 修掉兩條、順手登記一條新違規，或者把抑制從一個檔案挪到另一個檔案，總數照樣變小，只比總數是擋不住的。
 * 挪檔案時條目跟著改名走不算增長；拆檔案時搬進新檔案的基線條目按 Dedicatus 的規則抵扣。
 * 抑制這邊比 CI 嚴：CI 能把搬進新檔案的抑制按挪過來的行抵扣；這個關口只比賬本檔案、不看搬了哪些行，拆檔案帶走抑制的重構會被攔下，交給維護者。
 * @param {{ baseEntries: string[], headEntries: string[], baseSuppressions: object, headSuppressions: object, renameMap: Map<string, string>, newFiles: Set<string> }} input
 * @returns {string[]}
 */
export function growthProblems({ baseEntries, headEntries, baseSuppressions, headSuppressions, renameMap, newFiles }) {
    const { growth } = baselineGrowthWithTransfers(headEntries, baseEntries, renameMap, newFiles);
    return [
        ...growth.map(key => `基線多了 ${key}`),
        ...suppressionGrowth(headSuppressions, baseSuppressions, renameMap).map(entry => `${entry.file} 的 ${entry.rule} 抑制 ${entry.before} → ${entry.after}`),
    ];
}

const suppressionTotal = suppressions => Object.values(suppressions).reduce((sum, rules) => sum + Object.values(rules).reduce((inner, entry) => inner + (entry.count ?? 0), 0), 0);

/**
 * 重構有沒有讓基線變小（D806），以及契約裡的條目是不是真的消掉了。
 * 基線條目：HEAD 的基線裡沒有它，Dedicatus 也查不出它（防止只刪基線不修程式碼，D190 這種 warning 級的尤其要看）。
 * lint 條目（`lint:<規則>@<字首>`）：字首下這條規則的抑制計數要降到 0。
 * @param {{ items: string[], baseEntries: string[], headEntries: string[], baseSuppressions: object, headSuppressions: object, findingKeys: Set<string> }} input
 * @returns {{ ok: boolean, shrank: boolean, items: Record<string, { ok: boolean, detail: string }> }}
 */
export function baselineShrink({ items, baseEntries, headEntries, baseSuppressions, headSuppressions, findingKeys }) {
    const head = new Set(headEntries);
    const result = {};
    for (const item of items) {
        const lint = /^lint:(.+)@(.+)$/.exec(item);
        if (lint) {
            const [, rule, prefix] = lint;
            const count = suppressions => Object.entries(suppressions).filter(([file]) => file.startsWith(prefix)).reduce((sum, [, rules]) => sum + (rules[rule]?.count ?? 0), 0);
            const before = count(baseSuppressions);
            const after = count(headSuppressions);
            result[item] = { ok: after === 0 && before > 0, detail: `${rule} 在 ${prefix} 下的抑制 ${before} → ${after}` };
            continue;
        }
        const stillListed = head.has(item);
        const stillFound = findingKeys.has(item);
        result[item] = {
            ok: !stillListed && !stillFound,
            detail: stillFound ? 'Dedicatus 還能查出這條（只刪了基線，沒修程式碼？）' : stillListed ? '還在基線裡（修好了的話跑 npm run dedicatus -- --prune）' : '已消掉',
        };
    }
    const baseCount = baseEntries.length + suppressionTotal(baseSuppressions);
    const headCount = headEntries.length + suppressionTotal(headSuppressions);
    const shrank = headCount < baseCount;
    return { ok: shrank && Object.values(result).every(entry => entry.ok), shrank, items: result };
}

const ledgersAt = (read, ref) => ({
    entries: parseBaseline(read(ref, BASELINE_FILE) ?? '{"entries":[]}'),
    suppressions: parseJsonOr(read(ref, SUPPRESSIONS_FILE), {}),
});

// ---- 確定性驗收項 ----

const tail = (text, lines = 40) => text.split('\n').slice(-lines).join('\n');

/** Node 25 的 jsdom 沒有 localStorage，本機跑單測要加這個引數。 */
function vitestEnv() {
    const major = Number(process.versions.node.split('.')[0]);
    const current = process.env.NODE_OPTIONS ?? '';
    return major >= 25 && !current.includes('--no-experimental-webstorage') ? { NODE_OPTIONS: `${current} --no-experimental-webstorage`.trim() } : {};
}

/**
 * 模組圖檢查加上改過的檔案的 ESLint（有基點時 Dedicatus 只 lint 改過的檔案，和 CI 的 lint job 查的一樣）。
 * 不能只跑模組圖：ESLint 有按路徑生效的規則，挪檔案會換規則。Op. 1 裡 exploreFeedMemory 從 src/components/ 挪進 src/stores/，
 * 直接用 localStorage 從 D411（有抑制）變成 D508（沒有抑制），只跑模組圖的 verify 照樣全綠，要到 CI 才暴露。
 */
function runDedicatus(ctx) {
    const args = ['dev/dedicatus/cli.mjs', '--json', '--base', ctx.mergeBase, '--all'];
    if (!fs.existsSync(path.join(ctx.worktree, 'dev/dedicatus/lint/node_modules'))) {
        // 在這次改動之前切出的整合分支上，worktree 裡的 coven:setup 還是舊版（要 --lint 才裝），所以直接給 lint:install
        return { ok: false, summary: 'worktree 裡沒裝 ESLint 隔離環境：在那里跑 npm run lint:install', findings: null };
    }
    const run = ctx.run(process.execPath, args);
    let parsed;
    try {
        parsed = JSON.parse(run.output.slice(run.output.indexOf('{')));
    } catch {
        return { ok: false, summary: `Dedicatus 沒有輸出 JSON（退出碼 ${run.status}）：${tail(run.output, 10)}`, findings: null };
    }
    const errors = parsed.fresh.filter(finding => finding.level === 'error');
    return {
        ok: errors.length === 0,
        summary: errors.length === 0 ? `沒有新的 error（warning ${parsed.fresh.length} 條）` : `${errors.length} 條新的 error：${errors.slice(0, 10).map(finding => `${finding.code} ${finding.file}${finding.line ? `:${finding.line}` : ''}`).join('；')}`,
        findings: parsed,
    };
}

/** Dedicatus 一次 verify 只跑一遍，dedicatus 和 baseline 兩項共用結果。 */
const dedicatusFor = ctx => ctx.memo('dedicatus', () => runDedicatus(ctx));

const checks = {
    typecheck: {
        deterministic: true,
        run(ctx) {
            const run = ctx.run(process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit']);
            return { ok: run.ok, summary: run.ok ? `通過（${run.seconds} 秒）` : `失敗：${tail(run.output, 20)}` };
        },
    },
    unit: {
        deterministic: true,
        validate(verify) {
            const targets = [].concat(verify.target ?? []);
            return targets.length === 0 || targets.some(target => !isRelativePath(target)) ? 'unit 要寫 target（測試檔案的相對路徑）' : null;
        },
        run(ctx) {
            const run = ctx.run(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '-c', 'vitest.config.ts', ...[].concat(ctx.criterion.verify.target)], vitestEnv());
            return { ok: run.ok, summary: run.ok ? `通過（${run.seconds} 秒）` : `失敗：${tail(run.output, 30)}` };
        },
    },
    dedicatus: {
        deterministic: true,
        // 不用寫 target：模組圖和改過的檔案的 ESLint 總是一起跑。舊契約裡的 graph、all 照樣認，跑的都是這一套
        validate: verify => (verify.target !== undefined && !['graph', 'all'].includes(verify.target) ? 'dedicatus 不用寫 target（模組圖和 ESLint 總是一起跑）' : null),
        run(ctx) {
            const result = dedicatusFor(ctx);
            return { ok: result.ok, summary: result.summary };
        },
    },
    baseline: {
        deterministic: true,
        // 用 Dedicatus 的結果判斷條目是不是真的消掉了，放在 dedicatus 之後
        order: 10,
        run(ctx) {
            const result = dedicatusFor(ctx);
            const findingKeys = new Set([...(result.findings?.fresh ?? []), ...(result.findings?.known ?? [])].map(finding => finding.key));
            const base = ledgersAt(ctx.readAt, ctx.mergeBase);
            const head = ledgersAt(ctx.readAt, 'HEAD');
            const shrink = baselineShrink({
                items: ctx.contract.items, baseEntries: base.entries, headEntries: head.entries,
                baseSuppressions: base.suppressions, headSuppressions: head.suppressions, findingKeys,
            });
            const details = Object.entries(shrink.items).map(([item, entry]) => `${entry.ok ? '✓' : '✗'} ${item}：${entry.detail}`);
            return {
                ok: shrink.ok && result.findings !== null,
                summary: `${shrink.shrank ? '基線變小了' : 'D806 基線沒有變小'}；${details.join('；')}`,
                ...(shrink.shrank ? {} : { code: 'D806' }),
            };
        },
    },
    review: { deterministic: false },
    component: { deterministic: false },
    preview: { deterministic: false, runsApp: true },
    desktop: { deterministic: false, runsApp: true },
    manual: { deterministic: false, manual: true },
};

// ---- 角色提示里的 Folia 部分 ----

const PLANNER_EXAMPLE = `{
  "tasks": [
    {
      "title": "lyric-match-sources",
      "items": ["D102:src/utils/lyrics/lyricMatchSources.ts->src/stores/useOnlineProviderAccountStore.ts"],
      "risk": "R2",
      "action": "refactor",
      "goal": "做什麼、為什麼（不寫實現細節）",
      "nonGoals": ["不做的事"],
      "scope": { "paths": ["src/utils/lyrics/", "test/unit/lyrics/"] },
      "criteria": [
        { "id": "c1", "description": "條目從基線消掉，Dedicatus 查不出來", "verify": { "kind": "baseline" }, "passes": false },
        { "id": "c2", "description": "模組圖和改過的檔案的 ESLint 都沒有新的 error", "verify": { "kind": "dedicatus" }, "passes": false },
        { "id": "c3", "description": "型別檢查通過", "verify": { "kind": "typecheck" }, "passes": false },
        { "id": "c4", "description": "相關單測通過", "verify": { "kind": "unit", "target": ["test/unit/lyrics/lyricMatchSources.test.ts"] }, "passes": false },
        { "id": "c5", "description": "只是搬移和改引用，沒有行為變化", "verify": { "kind": "review" }, "passes": false }
      ]
    }
  ],
  "order": ["lyric-match-sources"],
  "escalations": [
    { "items": ["D190:…"], "code": "D812", "question": "要維護者決定的問題", "options": ["選項一", "選項二"], "lean": "您傾向哪個、為什麼" }
  ]
}`;

const prompts = {
    planner: () => ({
        itemsIntro: 'Dedicatus 基線的 key，或者 `lint:<規則>@<路徑字首>` 形式的 ESLint 抑制',
        reading: [
            '- `docs/repository-layout.md`：目錄、模組邊界。',
            '- `skills/file-modularization/SKILL.md`：哪些文件不能挪、怎麼挪。',
            '- `skills/development-workflow/SKILL.md`：嚴重度標準、什麼算簡單修復。',
            '- `dev/dedicatus/README.md`、`dev/dedicatus/rules.mjs`：每個程式碼的含義和規則。',
            '- `docs/CODEMAP.md`：模組圖。',
            '',
            '對每一條，用 rg 查引用方，也查目標檔案是不是被**按路徑**找到的（`import.meta.glob`、測試的收集範圍、檢查指令碼掃的目錄）。',
            '要挪的文件，再查它在新位置要守哪些 ESLint 規則：有的規則按目錄生效，`dev/dedicatus/eslint/` 和 `eslint-suppressions.json` 裡看得到它現在被抑制了什麼。',
        ].join('\n'),
        escalateWhen: '   - 修它要挪一個按路徑被找到的檔案（`import.meta.glob` 等）。這類檔案不能挪，見 `file-modularization`。',
        scopeNote: '基線和抑制檔案不用寫：它們總是允許改，但只許變小。',
        criteria: [
            '   - 重構必須有一項 `{"kind":"baseline"}`：條目從基線消掉，Dedicatus 也查不出來。',
            '   - 一項 `{"kind":"dedicatus"}`：模組圖和改過的檔案的 ESLint 都沒有新的 error（和 CI 查的一樣）。',
            '   - 一項 `{"kind":"typecheck"}`。',
            '   - 相關單測 `{"kind":"unit","target":["test/unit/…"]}`，只寫確實存在的測試檔案。',
            '   - 一項 `{"kind":"review"}`：evaluator 讀 diff，確認只是搬移和改引用，沒有行為變化。',
            '   - R3 再加一項 `{"kind":"preview"}` 或 `{"kind":"desktop"}`，寫清楚真跑應用時要看的場景。',
        ].join('\n'),
        extraRules: [
            '要挪檔案的任務，在 `goal` 裡寫明“挪檔案單獨一個提交，只挪不改”。',
            '',
            '挪出或挪進某個目錄時，按路徑生效的 ESLint 規則會變，舊路徑上的抑制帶不過去。例如元件裡直接讀寫 `localStorage` 報 D411，挪進 `src/stores/` 以後報 D508。這類條目在 `goal` 裡寫清在新位置怎麼滿足規則；要放寬規則或者有幾種做法要選的，升級。',
        ].join('\n'),
        example: PLANNER_EXAMPLE,
    }),
    generator: () => ({
        setup: '先 cd 進您的 worktree 根目錄，跑 `npm run coven:setup`（裝依賴和 ESLint 隔離環境），不要連結主檢出的 `node_modules`。有包裝不上時不要自己想辦法繞：`coven:setup` 已經按約定處理（比如雲端裝不上 KuGouMusicApi 時跳過它），verify 會記下來。',
        steps: [
            '- 按 `skills/development-workflow` 的第 1–3 步做：讀相關程式碼 → 改 → 自檢。只改 `scope.paths` 里的文件（基線和抑制檔案除外）。',
            '- 挪文件：單獨一個提交，只挪不改。`git mv` 之後改引用路徑的另起一個提交，做法見 `skills/file-modularization`。挪完跑 `npm run dedicatus -- --migrate-renames`。',
            '- 修好一條違規後，跑 `npm run dedicatus -- --prune`（基線）或 `npm run lint:prune`（抑制）刪掉對應的條目。',
            '- 自檢：`npm run typecheck`、契約裡列的單測、`npm run dedicatus -- --all`（模組圖加改過的檔案的 ESLint，verify 和 CI 都查這個）。',
            '- 提交資訊寫中文：型別和範圍照 Conventional Commits，描述用中文。',
        ].join('\n'),
        commitExample: 'refactor(lyrics): 把歌詞來源的登入判斷交給呼叫方',
        forbidden: [
            '- 改 `dev/coven/`、`packages/coven/`、`dev/dedicatus/` 的規則、`docs/repository-layout.md`、`skills/`。',
            '- 碰 `.dev-credentials/`。',
            '- 加 `eslint-disable`。',
        ].join('\n'),
        selfChecks: 'typecheck、單測、`dedicatus -- --all`',
    }),
    evaluator: () => ({
        reviewChecks: '   - review：diff 是不是只有搬移和改引用、沒有行為變化；挪文件的提交是不是只挪不改；有沒有出 `scope.paths`；有沒有新加的 `eslint-disable`、基線條目或抑制條目。',
        severity: ' `skills/development-workflow` 的嚴重度標準',
        runApp: '必須真跑應用：瀏覽器預覽（開發伺服器 + `?skipStartup&mockSong`）或 skills/run-desktop，寫清做了什麼、看到了什麼；沒跑成就判不過。verify 結果裡寫了“沒裝某個包”的，涉及那個包的部分不算這次改動的問題。',
    }),
};

export default defineAdapter({
    id: 'folia',
    sources: {
        baseline: {
            describe: 'Dedicatus 基線（dev/dedicatus/baseline.json）裡的條目：邊界違規、迴圈依賴……',
            options: ['codes'],
            list: ({ root, options }) => baselineItems(loadBaseline(root), { codes: options.codes ?? [] }),
            hints: ({ root }) => baselineHints(loadBaseline(root)),
        },
        lint: {
            describe: 'eslint-suppressions.json 裡某條規則在某個目錄下的抑制，每個“規則 × 目錄”一項',
            options: ['rules', 'paths'],
            list({ root, options }) {
                const rules = options.rules ?? [];
                const prefixes = options.paths ?? [];
                if (rules.length === 0 || prefixes.length === 0) throw new Error('lint 來源要配 --rules 和 --paths');
                return lintItems(readSuppressions(root), { rules, prefixes });
            },
            hints: ({ root }) => lintHints(readSuppressions(root)),
        },
    },
    itemKeyPattern: /(?:D\d{3}|lint):[^\s`·]+/,
    baseRisk,
    ledger: {
        files: [BASELINE_FILE, SUPPRESSIONS_FILE],
        growth({ readBase, readHead, renameMap, newFiles }) {
            const deleted = [BASELINE_FILE, SUPPRESSIONS_FILE].filter(file => readBase(file) !== null && readHead(file) === null);
            if (deleted.length > 0) return deleted.map(file => `刪掉了 ${file}（賬本只能變小，不能刪）`);
            return growthProblems({
                baseEntries: parseBaseline(readBase(BASELINE_FILE) ?? '{"entries":[]}'),
                headEntries: parseBaseline(readHead(BASELINE_FILE) ?? '{"entries":[]}'),
                baseSuppressions: parseJsonOr(readBase(SUPPRESSIONS_FILE), {}),
                headSuppressions: parseJsonOr(readHead(SUPPRESSIONS_FILE), {}),
                renameMap, newFiles,
            });
        },
    },
    checks,
    requiredKinds: { refactor: ['baseline'] },
    worktree: {
        // verify 每次都跑 ESLint，隔離環境總要裝
        setup: ({ worktree }) => setupWorktree(worktree, { lint: true }),
        inspect: worktree => missingPackageNotes(worktree),
    },
    prompts,
    aeolian: aeolianHooks,
});
