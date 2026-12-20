import { ACTIONS, isRelativePath } from './contract.mjs';
// packages/coven/src/adapter.mjs
// 適配層介面：harness 和具體專案之間唯一的接縫。專案的東西（工作從哪來、怎麼驗證、哪些驗收種類、角色提示裡的專案規則、
// 怎麼準備 worktree）都由適配層給；harness 負責認領、契約和關口、階段、開 PR 和合並、執行記錄和審計。
// 宿主儲存庫在配置裡寫 "adapter": "<模組路徑>"，模組預設匯出一個用 defineAdapter 包著的物件。欄位見下面的 typedef 和 README。

/**
 * 範圍裡的一個條目（由適配層的來源給出，harness 再補上 risk 和 reasons）。
 * @typedef {{ key: string, kind: string, action: string, paths: string[], code?: string, riskPaths?: string[], note?: string, [extra: string]: unknown }} CovenItem
 *
 * 一項確定性驗收跑完的結果。
 * @typedef {{ ok: boolean, summary: string, code?: string, data?: unknown }} CheckResult
 *
 * 跑一項確定性驗收時拿到的東西。
 * @typedef {{
 *   root: string, worktree: string, base: string, mergeBase: string, head: string,
 *   contract: any, criterion: any, changed: Array<{ status: string, path: string, oldPath?: string }>,
 *   run: (command: string, args: string[], env?: Record<string, string>) => { ok: boolean, status: number|null, seconds: number, output: string },
 *   readAt: (ref: string, file: string) => string|null,
 *   memo: <T>(key: string, compute: () => T) => T,
 * }} CheckContext
 *
 * @typedef {{
 *   id: string,
 *   sources: Record<string, { describe: string, options?: string[], list: (ctx: { root: string, options: Record<string, string[]> }) => CovenItem[],
 *     hints?: (ctx: { root: string }) => Record<string, Array<{ value: string, label?: string, count?: number }>> }>,
 *   itemKeyPattern?: RegExp,
 *   baseRisk: (item: CovenItem) => string,
 *   ledger?: { files: string[], growth: (ctx: { readBase: (file: string) => string|null, readHead: (file: string) => string|null, renameMap: Map<string, string>, newFiles: Set<string> }) => string[] },
 *   checks: Record<string, { deterministic: boolean, order?: number, runsApp?: boolean, manual?: boolean, validate?: (verify: any) => string|null, run?: (ctx: CheckContext) => CheckResult }>,
 *   requiredKinds?: Record<string, string[]>,
 *   worktree?: { flags?: string[], setup?: (ctx: { root: string, worktree: string, flags: Record<string, boolean> }) => void, inspect?: (worktree: string) => string[] },
 *   prompts: { planner: (ctx: any) => Record<string, string>, generator: (ctx: any) => Record<string, string>, evaluator: (ctx: any) => Record<string, string> },
 * }} CovenAdapter
 */

/**
 * 角色模板（roles/*.md）裡 {{project.*}} 要的欄位。example（planner 的輸出例子）和 runApp（怎麼真跑應用）可選。
 * 適配層載入時就用樁資料調一次 prompts 核對，不要等到執行中途 coven prompt 才報缺欄位。
 */
export const PROMPT_FIELDS = {
    planner: ['itemsIntro', 'reading', 'escalateWhen', 'scopeNote', 'criteria', 'extraRules'],
    generator: ['setup', 'steps', 'commitExample', 'forbidden', 'selfChecks'],
    evaluator: ['reviewChecks', 'severity'],
};

/** coven scope 自己用的選項，來源的選項不能和它們重名。 */
export const RESERVED_SCOPE_OPTIONS = ['name', 'from', 'show', 'help'];

/**
 * 寫適配層時包一層，編輯器能按介面補全；執行時原樣返回。
 * @param {CovenAdapter} adapter
 * @returns {CovenAdapter}
 */
export const defineAdapter = adapter => adapter;

const isFunction = value => typeof value === 'function';

/** 按驗收種類找檢查。只認適配層自己寫的鍵：`constructor`、`toString` 這類原型上的名字不算。 */
export const checkOf = (checks, kind) => (typeof kind === 'string' && Object.hasOwn(checks ?? {}, kind) ? checks[kind] : undefined);

function promptProblems(adapter, config) {
    const problems = [];
    const stubContract = { task: 'op1-no1', title: 'stub', items: ['stub'], risk: 'R2', action: 'refactor', goal: '', nonGoals: [], scope: { paths: [] }, criteria: [] };
    const stubState = { run: 'op1', scope: 'fugue', items: {}, tasks: {} };
    for (const [role, fields] of Object.entries(PROMPT_FIELDS)) {
        if (!isFunction(adapter.prompts?.[role])) {
            problems.push(`prompts.${role} 要是函数（返回拼进角色模板的项目片段）`);
            continue;
        }
        let fragment;
        try {
            fragment = adapter.prompts[role]({ state: stubState, scope: { items: [] }, config, contract: stubContract });
        } catch (error) {
            problems.push(`prompts.${role} 用桩数据调用时出错：${error?.message ?? error}`);
            continue;
        }
        const missing = fields.filter(field => typeof fragment?.[field] !== 'string');
        if (missing.length > 0) problems.push(`prompts.${role} 返回的片段缺字段（要是字符串）：${missing.join('、')}`);
    }
    return problems;
}

/**
 * 檢查適配層的形狀，補上可選欄位的預設值。不合格直接報錯，列出全部問題。
 * config 是宿主的配置：用樁資料調 prompts 核對欄位時傳給它，和真正呼叫時一樣。
 * @param {any} adapter
 * @param {{ config?: any }} [options]
 * @returns {CovenAdapter & { ledger: { files: string[], growth: Function }, requiredKinds: Record<string, string[]>, worktree: { flags: string[], setup?: Function, inspect?: Function } }}
 */
export function validateAdapter(adapter, { config = {} } = {}) {
    const problems = [];
    if (!adapter || typeof adapter !== 'object') throw new Error('适配层模块要默认导出一个对象（defineAdapter({...})）');
    if (typeof adapter.id !== 'string' || !adapter.id) problems.push('id 要是非空字符串');
    const sources = Object.entries(adapter.sources ?? {});
    if (sources.length === 0) problems.push('sources 至少要有一种来源');
    for (const [name, source] of sources) {
        if (!/^[a-z][a-z0-9-]*$/.test(name)) problems.push(`来源名 ${name} 要用小写字母、数字和连字符`);
        if (!isFunction(source?.list)) problems.push(`sources.${name}.list 要是函数`);
        if (source?.hints !== undefined && !isFunction(source.hints)) problems.push(`sources.${name}.hints 要是函数（给 Compass 列选项的候选值）`);
        if (typeof source?.describe !== 'string') problems.push(`sources.${name}.describe 要写一句说明`);
        for (const option of source?.options ?? []) {
            if (RESERVED_SCOPE_OPTIONS.includes(option)) problems.push(`sources.${name} 的选项 ${option} 和 coven scope 自己的选项重名`);
        }
    }
    if (adapter.itemKeyPattern !== undefined) {
        if (!(adapter.itemKeyPattern instanceof RegExp)) problems.push('itemKeyPattern 要是正则');
        // g、y 標誌會讓 exec 記住上次的位置，同一條正則反覆用時結果時對時錯
        else if (/[gy]/.test(adapter.itemKeyPattern.flags)) problems.push('itemKeyPattern 不能带 g 或 y 标志');
    }
    if (!isFunction(adapter.baseRisk)) problems.push('baseRisk 要是函数');
    if (adapter.ledger !== undefined) {
        if (!Array.isArray(adapter.ledger.files)) problems.push('ledger.files 要是数组');
        else for (const file of adapter.ledger.files) if (!isRelativePath(file) || file.endsWith('/')) problems.push(`ledger.files 里的 ${file} 要是仓库内的相对文件路径（不能是目录）`);
        if (!isFunction(adapter.ledger.growth)) problems.push('ledger.growth 要是函数');
    }
    const checks = Object.entries(adapter.checks ?? {});
    if (checks.length === 0) problems.push('checks 至少要有一种验收');
    for (const [kind, check] of checks) {
        if (typeof check?.deterministic !== 'boolean') problems.push(`checks.${kind}.deterministic 要写 true 或 false`);
        if (check?.deterministic && !isFunction(check.run)) problems.push(`checks.${kind} 是确定性的，要有 run`);
        if (check?.validate !== undefined && !isFunction(check.validate)) problems.push(`checks.${kind}.validate 要是函数`);
        if (check?.manual !== undefined && typeof check.manual !== 'boolean') problems.push(`checks.${kind}.manual 要写 true 或 false`);
        if (check?.manual && (check.deterministic || check.runsApp)) problems.push(`checks.${kind} 是维护者实测的（manual），不能同时是确定性的或要代理真跑应用的`);
    }
    for (const [action, kinds] of Object.entries(adapter.requiredKinds ?? {})) {
        if (!ACTIONS.includes(action)) problems.push(`requiredKinds 的 ${action} 不是认识的动作（${ACTIONS.join('、')}）`);
        if (!Array.isArray(kinds)) {
            problems.push(`requiredKinds.${action} 要是验收种类的数组`);
            continue;
        }
        for (const kind of kinds) if (!checkOf(adapter.checks, kind)) problems.push(`requiredKinds.${action} 里的 ${kind} 不在 checks 里`);
    }
    for (const hook of ['setup', 'inspect']) {
        if (adapter.worktree?.[hook] !== undefined && !isFunction(adapter.worktree[hook])) problems.push(`worktree.${hook} 要是函数`);
    }
    const flags = adapter.worktree?.flags ?? [];
    if (!Array.isArray(flags) || flags.some(flag => !/^[a-z][a-z0-9-]*$/.test(flag) || flag === 'worktree' || flag === 'help')) problems.push('worktree.flags 要是小写的选项名列表，不能用 worktree、help');
    problems.push(...promptProblems(adapter, config));
    if (problems.length > 0) throw new Error(`适配层 ${adapter.id ?? '?'} 不合格：\n${problems.map(problem => `- ${problem}`).join('\n')}`);
    return {
        ...adapter,
        ledger: adapter.ledger ?? { files: [], growth: () => [] },
        requiredKinds: adapter.requiredKinds ?? {},
        worktree: { ...adapter.worktree, flags },
    };
}

/** 維護者實測的驗收種類（manual）：代理做不到（要管理員許可權、真實賬號、別的系統、實體裝置……），Aeolian 開 PR 後交給維護者，不自動合併。 */
export const manualKinds = adapter => Object.keys(adapter.checks).filter(kind => checkOf(adapter.checks, kind)?.manual === true);

/** 確定性的驗收種類（verify 自己跑出結果的）。 */
export const deterministicKinds = adapter => Object.keys(adapter.checks).filter(kind => checkOf(adapter.checks, kind)?.deterministic);
