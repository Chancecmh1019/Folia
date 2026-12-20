import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { BLOCKED_CODE } from './codes.mjs';
import { TITLE, isTaskId, nextTaskNumber, taskIdOf, taskLabel, tempoLabel } from './catalogue.mjs';
import { covenPath, loadState, nowIso, parseArgs, readJson, requireCurrentFormat, saveState, trackedFilesUnder, writeJson, writeText } from './common.mjs';
import { escalatedItems, recordEscalations, waitingItems } from './escalations.mjs';
import { RISKS, maxRisk, riskRank, scopeRiskOf } from './risk.mjs';
// packages/coven/src/contract.mjs
// 契約：每個任務一份，列出目標、不做什麼、能動的路徑和驗收項。HD2 批准的那一版存成 .approved.json，
// 之後只允許翻驗收項的 passes（D804），diff 不能出 scope.paths（D803），有一項沒過就不能開 PR（D802）。用法見 usage（coven contract --help）。
//
// 驗收種類（verify.kind）由適配層的 checks 定：確定性的由 coven verify 跑出結果，其餘由 evaluator 判斷。
// 適配層賬本里的檔案（ledger.files，Folia 是基線和抑制檔案）任何任務都可以改，但只許變小（verify 的 D841）。

export const usage = () => [
    'coven contract import <planner 输出的 JSON>        按 order 给任务编号（op<n>-no<k>），写入契约，登记任务和升级',
    'coven contract show <任务>                         给维护者看（HD2）',
    'coven contract approve <任务> --by <账号>           HD2 批准；R0/R1 用 --auto；批准过的只有维护者要求时加 --reapprove',
    'coven contract verdict <任务> <evaluator 输出的 JSON>  按评审结论翻 passes，写评审记录',
].join('\n');

export const ACTIONS = ['refactor', 'issue-to-pr', 'fix'];

const SAFE_PATH = /^[\w@.\-/]+$/;

/** 儲存庫內的相對路徑：不能是絕對路徑、不能有 ..，只用常見字元（這些路徑會進命令列引數）。 */
export const isRelativePath = value => typeof value === 'string' && value.length > 0 && SAFE_PATH.test(value) && !value.startsWith('/') && !value.split('/').includes('..');

/**
 * 契約格式檢查。返回問題列表，空陣列表示合格。
 * 風險級（D807）不能低於：條目在範圍裡算出的級別，以及 scope.paths 能改到的路徑的級別（給了 riskRules 時算）。
 * 否則一個 R1 契約把 scope 寫成 `.github/workflows/` 就能用 --auto 跳過 HD2。
 * 驗收種類和它們各自的格式要求（validate）來自適配層的 checks；requiredKinds 是某種動作必須有的驗收（Folia：重構要有 baseline，D806）。
 * @param {any} contract
 * standalone：Aeolian 的契約（一個 issue 一份）沒有 Op. n No. k 的任務號和基線條目，不查 task、items。
 * @param {{ checks: Record<string, any>, requiredKinds?: Record<string, string[]>, itemRisks?: Record<string, string>, riskRules?: any, filesUnder?: (dir: string) => string[], standalone?: boolean }} options
 */
export function validateContract(contract, { checks, requiredKinds = {}, itemRisks = {}, riskRules = null, filesUnder = () => [], standalone = false }) {
    const problems = [];
    const add = (message, code = null) => problems.push({ code, message });
    if (!contract || typeof contract !== 'object') return [{ code: null, message: '契约不是对象' }];
    if (!standalone && !isTaskId(contract.task)) add('task 要是 op<n>-no<k> 这样的编号（由 coven contract import 分配）');
    if (!TITLE.test(contract.title ?? '')) add('title 要用小写字母、数字和连字符，最长 48 个字符');
    if (!standalone && (!Array.isArray(contract.items) || contract.items.length === 0 || contract.items.some(item => typeof item !== 'string'))) add('items 要是非空的字符串数组（基线 key）');
    if (!RISKS.includes(contract.risk)) add(`risk 只能是 ${RISKS.join('、')}`);
    if (!ACTIONS.includes(contract.action)) add(`action 只能是 ${ACTIONS.join('、')}`);
    if (typeof contract.goal !== 'string' || !contract.goal.trim()) add('goal 不能为空');
    if (!Array.isArray(contract.nonGoals) || contract.nonGoals.some(entry => typeof entry !== 'string')) add('nonGoals 要是字符串数组');
    const paths = contract.scope?.paths;
    if (!Array.isArray(paths) || paths.length === 0) add('scope.paths 不能为空');
    else for (const entry of paths) if (!isRelativePath(entry)) add(`scope.paths 里的 ${JSON.stringify(entry)} 不是仓库内的相对路径`);
    const criteria = contract.criteria;
    if (!Array.isArray(criteria) || criteria.length === 0) add('criteria 不能为空');
    else {
        const ids = new Set();
        for (const criterion of criteria) {
            const label = criterion?.id ?? '?';
            if (!/^c\d+$/.test(criterion?.id ?? '')) add(`验收项 id 要是 c1、c2……（${label}）`);
            else if (ids.has(criterion.id)) add(`验收项 id 重复：${criterion.id}`);
            ids.add(criterion?.id);
            if (typeof criterion?.description !== 'string' || !criterion.description.trim()) add(`${label} 缺 description`);
            if (typeof criterion?.passes !== 'boolean') add(`${label} 缺 passes`);
            const kind = criterion?.verify?.kind;
            const check = typeof kind === 'string' && Object.hasOwn(checks, kind) ? checks[kind] : undefined;
            if (!check) add(`${label} 的 verify.kind 不认识：${kind}（可用：${Object.keys(checks).join('、')}）`);
            // 維護者實測（manual）只在 Aeolian 開出的 PR 上有：Coven 的任務合進整合分支前沒有維護者實測這一步
            else if (check.manual && !standalone) add(`${label} 的 ${kind} 是维护者实测的验收，只有 Aeolian 的契约能用`);
            else {
                const problem = check.validate?.(criterion.verify);
                if (problem) add(`${label}：${problem}`);
            }
        }
        for (const kind of (typeof contract.action === 'string' && Object.hasOwn(requiredKinds, contract.action) ? requiredKinds[contract.action] : [])) {
            if (!criteria.some(criterion => criterion?.verify?.kind === kind)) {
                add(`${contract.action} 任务要有一项 ${kind} 验收${contract.action === 'refactor' ? '（条目要真的消掉，D806）' : ''}`, contract.action === 'refactor' ? 'D806' : null);
            }
        }
    }
    const computed = (contract.items ?? []).map(item => itemRisks[item]).filter(Boolean);
    const scopeRisk = riskRules && Array.isArray(paths) ? scopeRiskOf(paths.filter(isRelativePath), riskRules, filesUnder) : { risk: null, reasons: [] };
    if (scopeRisk.risk) computed.push(scopeRisk.risk);
    if (computed.length > 0 && RISKS.includes(contract.risk)) {
        const floor = maxRisk(...computed);
        if (riskRank(contract.risk) < riskRank(floor)) {
            const why = scopeRisk.risk === floor ? `；scope 能改到 ${scopeRisk.reasons.slice(0, 3).join('，')}` : '';
            add(`风险级 ${contract.risk} 低于确定性规则算出的 ${floor}（只能往上调${why}）`, 'D807');
        }
    }
    return problems;
}

/** 去掉 passes 以後的規範化 JSON 的雜湊：批准之後只有 passes 能變。 */
export function contractFingerprint(contract) {
    const stripped = { ...contract, criteria: (contract.criteria ?? []).map(({ passes: _passes, ...rest }) => rest) };
    return crypto.createHash('sha256').update(stableJson(stripped)).digest('hex');
}

function stableJson(value) {
    if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
    if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
    return JSON.stringify(value);
}

/** 和批准的版本比：除了 passes 以外的任何變化都報 D804，列出變的是哪一塊。 */
export function compareWithApproved(approved, current) {
    if (contractFingerprint(approved) === contractFingerprint(current)) return [];
    const changed = [];
    for (const field of ['task', 'title', 'items', 'risk', 'action', 'goal', 'nonGoals', 'scope']) {
        if (stableJson(approved[field]) !== stableJson(current[field])) changed.push(field);
    }
    const before = new Map((approved.criteria ?? []).map(criterion => [criterion.id, criterion]));
    const after = new Map((current.criteria ?? []).map(criterion => [criterion.id, criterion]));
    for (const [id, criterion] of before) {
        if (!after.has(id)) changed.push(`删掉了 ${id}`);
        else {
            const { passes: _a, ...restBefore } = criterion;
            const { passes: _b, ...restAfter } = after.get(id);
            if (stableJson(restBefore) !== stableJson(restAfter)) changed.push(`改写了 ${id}`);
        }
    }
    for (const id of after.keys()) if (!before.has(id)) changed.push(`加了 ${id}`);
    return [{ code: 'D804', message: `契约在批准后被改了：${changed.join('、') || '内容'}（只允许翻 passes）` }];
}

/** 路徑在不在範圍裡：範圍項以 / 結尾的按目錄字首，否則按整個檔名。賬本檔案（alwaysInScope）總在範圍裡。 */
export const inScope = (file, scopePaths, alwaysInScope = []) => [...scopePaths, ...alwaysInScope].some(entry => (entry.endsWith('/') ? file.startsWith(entry) : file === entry));

/**
 * diff 有沒有出範圍（D803）。改名的新舊兩個路徑都要在範圍裡。
 * @param {Array<{ path: string, oldPath?: string }>} changed
 * @param {string[]} scopePaths
 * @param {string[]} [alwaysInScope] 適配層賬本里的檔案
 */
export function checkScope(changed, scopePaths, alwaysInScope = []) {
    const outside = [];
    for (const entry of changed) {
        for (const file of [entry.oldPath, entry.path].filter(Boolean)) {
            if (!inScope(file, scopePaths, alwaysInScope) && !outside.includes(file)) outside.push(file);
        }
    }
    return outside.map(file => ({ code: 'D803', message: `改了契约范围以外的文件：${file}` }));
}

/** 契約裡還沒過的驗收項（D802）。 */
export const failingCriteria = contract => (contract.criteria ?? []).filter(criterion => !criterion.passes).map(criterion => criterion.id);

/**
 * 按 evaluator 的結論翻 passes。確定性的驗收項（適配層 checks 裡 deterministic 的）以 verify 的結果為準：evaluator 判過、verify 沒過的按沒過算。
 * @returns {{ contract: object, overridden: string[], missing: string[] }}
 */
export function applyVerdict(contract, verdict, verifyResult, checks) {
    const overridden = [];
    const missing = [];
    const verified = verifyResult?.criteria ?? {};
    const criteria = contract.criteria.map(criterion => {
        const judged = verdict.criteria?.[criterion.id];
        if (!judged || typeof judged.passes !== 'boolean') {
            missing.push(criterion.id);
            return { ...criterion, passes: false };
        }
        let passes = judged.passes;
        const kind = criterion.verify?.kind;
        const deterministic = typeof kind === 'string' && Object.hasOwn(checks, kind) && checks[kind].deterministic;
        if (deterministic && passes && verified[criterion.id] !== true) {
            passes = false;
            overridden.push(criterion.id);
        }
        return { ...criterion, passes };
    });
    return { contract: { ...contract, criteria }, overridden, missing };
}

/** evaluator 的結論能不能放行：判了 pass、驗收項全過、沒有中等及以上的問題。 */
export function verdictPasses(contract, verdict) {
    const seriousIssues = (verdict.issues ?? []).filter(issue => ['critical', 'high', 'medium'].includes(issue.severity));
    return verdict.verdict === 'pass' && failingCriteria(contract).length === 0 && seriousIssues.length === 0;
}

export function renderContract(contract) {
    const lines = [
        `### ${taskLabel(contract.task, contract.title)} · ${tempoLabel(contract.risk)} · ${contract.action}`,
        '',
        `**目标**：${contract.goal}`,
        '',
        `**不做**：${contract.nonGoals.length > 0 ? contract.nonGoals.join('；') : '无'}`,
        '',
        `**能动的路径**：${contract.scope.paths.map(entry => `\`${entry}\``).join('、')}`,
        '',
        `**条目**：${contract.items.map(item => `\`${item}\``).join('、')}`,
        '',
        '| 项 | 内容 | 验证 | 通过 |',
        '| --- | --- | --- | --- |',
        ...contract.criteria.map(criterion => `| ${criterion.id} | ${cell(criterion.description)} | ${cell(verifyLabel(criterion.verify))} | ${criterion.passes ? '✅' : '⬜'} |`),
    ];
    return lines.join('\n');
}

const cell = text => String(text).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

/** 驗收項的驗證方式：種類、target，以及適配層自己加的其他欄位（表格裡要看得到全部，提示裡不再另貼一份 JSON）。 */
function verifyLabel({ kind, target, ...rest }) {
    const extra = Object.keys(rest).length > 0 ? ` ${JSON.stringify(rest)}` : '';
    return `${kind}${target ? ` \`${[].concat(target).join(' ')}\`` : ''}${extra}`;
}

export function renderReview(task, round, verdict) {
    const issues = verdict.issues ?? [];
    return [
        `# ${taskLabel(task)} 第 ${round} 轮评审：${verdict.verdict}`,
        '',
        verdict.summary ?? '',
        '',
        '## 验收项',
        ...Object.entries(verdict.criteria ?? {}).map(([id, judged]) => `- ${id} ${judged.passes ? '✅' : '❌'} ${judged.evidence ?? ''}`),
        '',
        '## 问题',
        ...(issues.length === 0 ? ['无'] : issues.map(issue => `- [${issue.severity}] ${issue.file ?? ''}${issue.line ? `:${issue.line}` : ''} ${issue.problem}${issue.fix ? `（建议：${issue.fix}）` : ''}`)),
        ...(verdict.escalation ? ['', '## 升级', `${verdict.escalation.code}：${verdict.escalation.question}`, ...(verdict.escalation.options ?? []).map(option => `- ${option}`)] : []),
        '',
    ].join('\n');
}

// ---- 匯入、批准、評審結論（純函式，命令列在下面） ----

export const contractFile = (root, task) => covenPath(root, 'contracts', `${task}.json`);
export const approvedFile = (root, task) => covenPath(root, 'contracts', `${task}.approved.json`);

/** 當前契約是不是就是批准的那一版（指紋一致）。只看批准檔案在不在不夠：批准後改了契約要重新批准。 */
export function isApprovedCurrent(root, task, contract) {
    const file = approvedFile(root, task);
    return fs.existsSync(file) && readJson(file).fingerprint === contractFingerprint(contract);
}

/**
 * 給 planner 的輸出編號：planner 只寫 title，任務編號由這裡按 order（沒寫的按出現順序）接著這次執行已有的號往下分，
 * order 裡的標題也換成編號。planner 自己寫了 task、標題重複或和已登記的任務撞了、order 裡有不認識的標題，都報錯。
 * @param {any} state
 * @param {any} plan
 * @returns {{ plan: any, errors: string[] }}
 */
export function numberPlan(state, plan) {
    const errors = [];
    const tasks = plan.tasks ?? [];
    const existingTitles = new Set(Object.values(state.tasks).map(task => task.title).filter(Boolean));
    const titles = new Set();
    for (const contract of tasks) {
        const label = contract.title ?? '?';
        if (contract.task !== undefined) errors.push(`${label}：task 由脚本编号，planner 只写 title`);
        if (!TITLE.test(contract.title ?? '')) errors.push(`${label}：title 要用小写字母、数字和连字符，最长 48 个字符`);
        else if (titles.has(contract.title)) errors.push(`${label}：同一份输出里标题重复`);
        else if (existingTitles.has(contract.title)) errors.push(`${label}：这次运行已经有同名的任务`);
        titles.add(contract.title);
    }
    const order = plan.order ?? [];
    for (const title of order) if (!titles.has(title)) errors.push(`order 里的 ${title} 不是这份输出里的任务标题`);
    if (errors.length > 0) return { plan, errors };
    const sequence = [...order.filter((title, index) => order.indexOf(title) === index), ...tasks.map(contract => contract.title).filter(title => !order.includes(title))];
    const ids = new Map();
    let next = nextTaskNumber(state.run, Object.keys(state.tasks));
    for (const title of sequence) ids.set(title, taskIdOf(state.run, next++));
    return {
        plan: {
            ...plan,
            tasks: tasks.map(contract => ({ task: ids.get(contract.title), ...contract })),
            ...(plan.order ? { order: sequence.filter(title => order.includes(title)).map(title => ids.get(title)) } : {}),
        },
        errors: [],
    };
}

/**
 * 檢查（編過號的）planner 輸出能不能匯入。已經登記過的任務一律拒絕：重新匯入會把輪數和花費清零，D811、D813 就形同虛設。
 * 條目要是這個監控 session 認領著（claimed，或者升級時標成了 blocked）、還沒分進任務的。
 * @returns {{ errors: string[], uncovered: string[], fromBlocked: string[] }}
 */
export function planImportProblems(state, scope, plan, validateOptions = {}) {
    const itemRisks = Object.fromEntries(scope.items.map(item => [item.key, item.risk]));
    const available = new Set(Object.keys(state.items).filter(key => ['claimed', 'blocked'].includes(state.items[key].claim?.state) && !state.items[key].task));
    const errors = [];
    const covered = new Set();
    const fromBlocked = [];
    const ids = new Set();
    for (const contract of plan.tasks ?? []) {
        if (ids.has(contract.task)) errors.push(`${contract.task}：同一份输出里任务名重复`);
        ids.add(contract.task);
        if (state.tasks[contract.task]) errors.push(`${contract.task}：任务已经登记过，不能重新导入（要改契约就由维护者改了再批准）`);
        for (const problem of validateContract(contract, { itemRisks, ...validateOptions })) errors.push(`${contract.task}：${problem.code ? `${problem.code} ` : ''}${problem.message}`);
        for (const item of contract.items ?? []) {
            if (!available.has(item)) errors.push(`${contract.task}：条目 ${item} 不是这个监控 session 认领着、还没分配的`);
            else if (state.items[item].claim.state === 'blocked') fromBlocked.push(item);
            if (covered.has(item)) errors.push(`${contract.task}：条目 ${item} 分进了两个任务`);
            covered.add(item);
        }
    }
    // 還在等維護者決定（或者決定先放著）的升級條目不能直接分進任務：那樣升級會被記成“分進了任務”，HD4 就被繞過去了
    const waiting = waitingItems(state);
    for (const contract of plan.tasks ?? []) {
        for (const item of contract.items ?? []) {
            if (waiting.has(item)) errors.push(`${contract.task}：条目 ${item} 在升级 ${waiting.get(item)} 里等维护者决定（coven state hd HD4 --escalation ${waiting.get(item)} --decision replan …）`);
        }
    }
    const escalated = escalatedItems(state);
    for (const escalation of plan.escalations ?? []) {
        if (!BLOCKED_CODE.test(escalation.code ?? '')) errors.push(`升级项的 code 要是 D8xx（收到 ${escalation.code}）`);
        if (!Array.isArray(escalation.items) || escalation.items.length === 0) errors.push('升级项要写 items（升级的是哪些条目）');
        for (const item of escalation.items ?? []) {
            if (covered.has(item)) errors.push(`条目 ${item} 既分进了任务、又列在升级里（或者升级里重复）`);
            else if (!available.has(item) && !escalated.has(item)) errors.push(`升级的条目 ${item} 不是这个监控 session 认领着的`);
            covered.add(item);
        }
    }
    // 維護者決定重新規劃的條目 planner 也要分配，漏了要提示；還在等決定的不算漏
    const uncovered = [...available].filter(item => !covered.has(item) && state.items[item].claim.state === 'claimed' && !waiting.has(item));
    return { errors, uncovered, fromBlocked };
}

/**
 * 把檢查過的 planner 輸出登記進狀態檔案（契約檔案由呼叫方寫）。升級不刪：條目分進任務的記下由哪個任務了結（escalations.mjs）。
 * @returns {{ escalations: string[] }} 新登記的升級編號
 */
export function applyPlanImport(state, plan, now = nowIso()) {
    for (const contract of plan.tasks ?? []) {
        state.tasks[contract.task] = { items: contract.items, title: contract.title, risk: contract.risk, phase: 'planning', rounds: 0, tokens: 0, history: [{ at: now, phase: 'planning' }] };
        for (const item of contract.items) state.items[item].task = contract.task;
        if (!state.order.includes(contract.task)) state.order.push(contract.task);
    }
    const escalations = recordEscalations(state, plan.escalations ?? [], now);
    if (plan.order) state.order = [...plan.order.filter(id => state.tasks[id]), ...state.order.filter(id => !plan.order.includes(id))];
    return { escalations };
}

/**
 * 批准（HD2）前的檢查。已經批准過的，只有維護者明確要求重新批准（--reapprove --by）才行，而且不能 --auto。
 * @returns {string[]}
 */
export function approvalProblems({ contract, taskId, task, validateOptions = {}, alreadyApproved, auto, by, reapprove }) {
    const problems = validateContract(contract, validateOptions).map(problem => `${problem.code ? `${problem.code} ` : ''}${problem.message}`);
    if (!task) problems.push('状态文件里没有这个任务');
    // 批准前改契約時不能改任務名、不能換條目：條目歸屬、認領核對都按狀態檔案裡登記的條目算
    if (contract.task !== taskId) problems.push(`契约里的 task 是 ${contract.task}，不是 ${taskId}`);
    if (task && JSON.stringify([...contract.items].sort()) !== JSON.stringify([...task.items].sort())) problems.push('契约的条目和导入时登记的不一致：换条目要让 planner 重新出一个任务');
    if (contract.risk === 'R4') problems.push('R4 只写方案草稿，不进实现');
    if (auto && riskRank(contract.risk) > riskRank('R1')) problems.push(`${contract.risk} 要维护者批准（HD2），只有 R0/R1 能 --auto`);
    if (!auto && !by) problems.push('写明是谁批准的：--by <账号>（R0/R1 用 --auto）');
    if (alreadyApproved && !reapprove) problems.push('已经批准过：契约批准后不能再改。维护者明确要求改的，用 --reapprove --by <账号>');
    if (reapprove && auto) problems.push('重新批准要维护者本人：--reapprove 不能配 --auto');
    if (task && !alreadyApproved && !['planning', 'spec-review', 'blocked'].includes(task.phase)) problems.push(`任务在 ${task.phase} 阶段，没有批准过的契约却已经往下走了`);
    return problems;
}

/**
 * 評審結論能不能記：任務在評審階段，結論寫的任務和輪數對得上，verify 的結果是這個任務的。
 * @returns {string[]}
 */
export function verdictProblems({ taskId, task, verdict, verify }) {
    const problems = [];
    if (!task) return [`状态文件里没有任务 ${taskId}`];
    if (task.phase !== 'evaluating') problems.push(`任务在 ${task.phase} 阶段，先 coven state phase ${taskId} evaluating`);
    if (verdict.task !== taskId) problems.push(`评审结论写的任务是 ${verdict.task}，不是 ${taskId}`);
    if (verdict.round !== task.rounds) problems.push(`评审结论写的是第 ${verdict.round} 轮，现在是第 ${task.rounds} 轮`);
    if (!['pass', 'fail', 'escalate'].includes(verdict.verdict)) problems.push(`verdict 只能是 pass、fail、escalate，收到 ${verdict.verdict}`);
    if (!verify) problems.push('还没跑 coven verify');
    else if (verify.task !== taskId) problems.push(`verify 的结果是任务 ${verify.task} 的`);
    // evaluator 審的是進 evaluating 時 verify 跑的那個提交；之後 verify 又在新提交上跑過，這份結論就不算數
    if (verdict.head !== task.reviewHead) problems.push(`评审结论写的提交是 ${String(verdict.head).slice(0, 7)}，这一轮要审的是 ${String(task.reviewHead).slice(0, 7)}`);
    if (verify && verify.head !== task.reviewHead) problems.push(`verify 后来又在 ${verify.head.slice(0, 7)} 上跑过：这一轮的结论作废，回 building 重新来`);
    return problems;
}

// ---- 命令行 ----

/** 契約檢查要用的東西：範圍裡的條目風險、配置的風險表、儲存庫裡的檔案、適配層的驗收種類。 */
export function validateOptionsFor(host, state) {
    const scope = readJson(covenPath(host.root, 'scopes', `${state.scope}.json`));
    return {
        scope,
        options: {
            checks: host.adapter.checks,
            requiredKinds: host.adapter.requiredKinds,
            itemRisks: Object.fromEntries(scope.items.map(item => [item.key, item.risk])),
            riskRules: host.config.risk,
            filesUnder: dir => trackedFilesUnder(host.root, dir),
        },
    };
}

export async function run(host, argv) {
    const { root, adapter } = host;
    const { positional, options } = parseArgs(argv, ['auto', 'reapprove'], ['by']);
    const [command, task, file] = positional;
    const state = requireCurrentFormat(loadState(root));
    if (command === 'import') {
        if (!task) throw new Error('要给 planner 输出的 JSON 文件');
        const numbered = numberPlan(state, readJson(path.resolve(task)));
        if (numbered.errors.length > 0) throw new Error(`planner 的输出不合格，什么都没导入：\n${numbered.errors.join('\n')}`);
        const plan = numbered.plan;
        const { scope, options: validateOptions } = validateOptionsFor(host, state);
        const { errors, uncovered, fromBlocked } = planImportProblems(state, scope, plan, validateOptions);
        if (errors.length > 0) throw new Error(`planner 的输出不合格，什么都没导入：\n${errors.join('\n')}`);
        for (const contract of plan.tasks ?? []) writeJson(contractFile(root, contract.task), contract);
        const { escalations } = applyPlanImport(state, plan);
        saveState(root, state);
        console.log(`登记了 ${(plan.tasks ?? []).length} 个任务，${escalations.length} 条新的升级。`);
        for (const contract of plan.tasks ?? []) console.log(`  ${contract.task}  ${taskLabel(contract.task, contract.title)}`);
        for (const id of escalations) {
            const entry = state.escalations.find(candidate => candidate.id === id);
            console.log(`  升级 ${id}（${entry.code}）：${entry.items.join('、')}${entry.question ? ` —— ${entry.question}` : ''}`);
        }
        if (escalations.length > 0) console.log(`升级的条目先 coven claim set --items <条目,…> --state blocked --code <代码>，再把问题交给维护者；维护者的决定用 coven state hd HD4 --escalation <编号> 记。`);
        if (fromBlocked.length > 0) console.log(`这些条目原来标成 blocked，开工前先 coven claim set --items ${fromBlocked.join(',')} --state claimed`);
        if (uncovered.length > 0) console.log(`这些认领着的条目 planner 没有分配：${uncovered.join('，')}`);
        return;
    }
    if (!task) throw new Error('要指定任务');
    const contract = readJson(contractFile(root, task));
    if (command === 'show') {
        console.log(renderContract(contract));
        return;
    }
    if (command === 'approve') {
        const alreadyApproved = fs.existsSync(approvedFile(root, task));
        const problems = approvalProblems({
            contract, taskId: task, task: state.tasks[task], validateOptions: validateOptionsFor(host, state).options,
            alreadyApproved, auto: Boolean(options.auto), by: options.by, reapprove: Boolean(options.reapprove),
        });
        if (problems.length > 0) throw new Error(`不能批准 ${task}：\n${problems.map(problem => `- ${problem}`).join('\n')}`);
        const by = options.auto ? 'auto（R0/R1 跳过 HD2）' : options.by;
        writeJson(approvedFile(root, task), { approvedAt: nowIso(), by, fingerprint: contractFingerprint(contract), contract });
        // 批准前維護者可能改了標題：賬本跟著批准的這一版，show 和執行總結才不會出現兩個名字
        state.tasks[task].title = contract.title;
        if (!options.auto) state.interventions.push({ at: nowIso(), kind: 'HD2', note: `${alreadyApproved ? '重新批准' : '批准'} ${task}` });
        saveState(root, state);
        console.log(`已${alreadyApproved ? '重新' : ''}批准 ${task}（${by}）。`);
        return;
    }
    if (command === 'verdict') {
        if (!file) throw new Error('要给 evaluator 输出的 JSON 文件');
        const record = state.tasks[task];
        const verdict = readJson(path.resolve(file));
        const latest = covenPath(root, 'verify', `${task}-latest.json`);
        const verify = fs.existsSync(latest) ? readJson(latest) : null;
        const problems = verdictProblems({ taskId: task, task: record, verdict, verify });
        if (problems.length > 0) throw new Error(`不能记这份评审结论：\n${problems.map(problem => `- ${problem}`).join('\n')}`);
        const { contract: next, overridden, missing } = applyVerdict(contract, verdict, verify, adapter.checks);
        writeJson(contractFile(root, task), next);
        const round = record.rounds;
        writeText(covenPath(root, 'reviews', `${task}-r${round}.md`), renderReview(task, round, verdict));
        // 結論繫結到 verify 跑的那個提交和這一版契約：之後分支又有新提交、或者契約變了，都要重新評審
        record.lastVerdict = {
            round, verdict: verdict.verdict, passes: verdictPasses(next, verdict), escalation: verdict.escalation ?? null,
            head: record.reviewHead, fingerprint: contractFingerprint(next),
        };
        saveState(root, state);
        if (overridden.length > 0) console.log(`这些确定性验收项 verify 没过，按没过算：${overridden.join('、')}`);
        if (missing.length > 0) console.log(`evaluator 没判这些验收项，按没过算：${missing.join('、')}`);
        console.log(record.lastVerdict.passes ? `第 ${round} 轮通过（提交 ${verify.head.slice(0, 7)}），可以 coven pr --task ${task} …` : `第 ${round} 轮没过：问题清单在 .coven/reviews/${task}-r${round}.md`);
        return;
    }
    throw new Error(`用法：\n${usage()}`);
}
