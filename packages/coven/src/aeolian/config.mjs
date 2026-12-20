import { RISKS } from '../risk.mjs';
import { ACCESSES, agentProblems } from './agents/index.mjs';
import { ROLE_FIELDS } from './implement.mjs';
// packages/coven/src/aeolian/config.mjs
// Coven 配置裡的 aeolian 段：標籤、輪詢間隔、代理和角色、各種上限。缺的欄位用預設值補上，形狀不對直接報錯。
// 角色只有兩個：worker（判斷、寫契約、實現、按意見改）和 reviewer（外部 PR 先只讀地看、評審、複核）。
// judge 可選：代理來要許可權、又不是硬規則能直接定的呼叫，交給它判斷（見 agents/judge.mjs）。
// 適配層的 aeolian 段（專案的提示片段、清洗、關閉護欄）也在這裡核對。

export const LABEL_KEYS = ['go', 'review', 'working', 'waiting', 'blocked', 'done'];
export const ROLES = ['worker', 'reviewer'];
const LEGACY_ROLES = ['intake', 'planner', 'generator', 'evaluator', 'screen'];

const DEFAULT_LABELS = {
    go: { name: 'aeolian: go', color: '0e8a16', description: '维护者请 Aeolian 处理这个 issue（只认维护者加的）' },
    review: { name: 'aeolian: review', color: '0e8a16', description: '维护者请 Aeolian 评审、修复并合并这个 PR（只认维护者加的）' },
    // 狀態標籤按 Coven 的樂譜術語起名（鍵仍是 working、waiting……，程式碼只認鍵）
    working: { name: 'aeolian: con moto', color: 'c2e0c6', description: 'Con moto（进行中）：Aeolian 正在处理' },
    waiting: { name: 'aeolian: fermata', color: 'fbca04', description: 'Fermata（延长记号）：Aeolian 停下来等维护者决定' },
    blocked: { name: 'aeolian: caesura', color: 'd93f0b', description: 'Caesura（中断）：Aeolian 出错停下，重试用完' },
    done: { name: 'aeolian: fine', color: 'ededed', description: 'Fine（曲终）：Aeolian 处理完了这一次触发' },
};

const DEFAULTS = {
    pollSeconds: 300,
    maxAttempts: 2,
    maxIntakeRounds: 3,
    answerCloseConfidence: 0.8,
    autoMergeMaxRisk: 'R2',
    implement: false,
    review: false,
    maxBuildRounds: 3,
    mergeMethod: 'merge',
    // 不算進 CI 的檢查（正則，不分大小寫），比如額度被封、總是失敗的第三方部署檢查
    ignoreChecks: [],
    // 必須出現併成功的檢查（正則），比如分支保護要求的那些；空表示已經出現的檢查全綠就算
    requiredChecks: [],
    // 專案自己的、會在型別檢查或驗收時自動執行的路徑（正則），加在 unsafePaths 後面
    extraUnsafePaths: [],
    // 外部 PR 改了這些路徑就不在本機跑（裝依賴、建置、跑測試時會自動執行的東西），正則
    unsafePaths: [
        '(^|/)package\\.json$', '(^|/)package-lock\\.json$', '(^|/)npm-shrinkwrap\\.json$', '(^|/)yarn\\.lock$', '(^|/)pnpm-lock\\.yaml$', '(^|/)\\.npmrc$', '(^|/)\\.yarnrc',
        '^\\.github/', '^\\.husky/', '(^|/)\\.gitattributes$', '(^|/)\\.gitmodules$',
        '(^|/)(vite|vitest|vue|tsup|rollup|webpack|esbuild|babel|postcss|tailwind|eslint|prettier|electron-builder|playwright)\\.config\\.[cm]?[jt]s$',
        '(^|/)tsconfig[^/]*\\.json$', '(^|/)\\.(babelrc|eslintrc)', '(^|/)vitest\\.setup', '(^|/)setupTests\\.', '\\.(node|dll|so|dylib|exe|wasm)$',
        // 提交進儲存庫的 node_modules 會蓋掉裝好的依賴（鎖檔案沒變時不重灌）；LFS 的配置決定檢出時去哪下載
        '(^|/)node_modules/', '(^|/)\\.lfsconfig$',
    ],
    readCommands: [],
    denyCommands: [],
    allowFetch: false,
    linkPrefixes: [],
    closeLabels: {},
    needsInfoLabels: [],
    workspace: '../coven-worktrees/aeolian',
};

/**
 * 補預設值、核對形狀。
 * @param {any} config 整份 Coven 配置
 * @returns {any} aeolian 段（補全後的）
 */
export function aeolianConfigOf(config) {
    const raw = config.aeolian;
    if (!raw || typeof raw !== 'object') throw new Error('Coven 配置里没有 aeolian 段：Aeolian 不知道用哪些代理和标签');
    const labels = Object.fromEntries(LABEL_KEYS.map(key => [key, { ...DEFAULT_LABELS[key], ...(typeof raw.labels?.[key] === 'string' ? { name: raw.labels[key] } : raw.labels?.[key] ?? {}) }]));
    const merged = { ...DEFAULTS, ...raw, labels };
    const problems = [...agentProblems(merged.agents)];
    if (!merged.agents || Object.keys(merged.agents).length === 0) problems.push('aeolian.agents 至少登记一个代理');
    // 舊的六個角色合成了兩個：配置還寫著舊名字的，指出來，不默默忽略
    const legacy = Object.keys(merged.roles ?? {}).filter(role => LEGACY_ROLES.includes(role));
    if (legacy.length > 0) problems.push(`aeolian.roles 里的 ${legacy.join('、')} 已经合并：只写 worker（判断、写契约、实现）和 reviewer（筛查、评审、复核）`);
    for (const role of Object.keys(merged.roles ?? {}).filter(role => !ROLES.includes(role) && !LEGACY_ROLES.includes(role))) problems.push(`aeolian.roles.${role} 不是认识的角色（${ROLES.join('、')}）`);
    // 評審（複核實現、評審 PR）開啟時 reviewer 也要配
    const requiredRoles = ['worker', ...(merged.implement || merged.review ? ['reviewer'] : [])];
    for (const role of requiredRoles) {
        const entry = merged.roles?.[role];
        if (!entry?.agent) problems.push(`aeolian.roles.${role}.agent 要写用哪个代理`);
        else if (!merged.agents?.[entry.agent]) problems.push(`aeolian.roles.${role}.agent 的 ${entry.agent} 没有登记在 aeolian.agents 里`);
    }
    for (const [role, entry] of Object.entries(merged.roles ?? {})) {
        if (entry?.access !== undefined && !ACCESSES.includes(entry.access)) problems.push(`aeolian.roles.${role}.access 只能是 ${ACCESSES.join('、')}`);
        if (entry?.readCommands !== undefined && (!Array.isArray(entry.readCommands) || entry.readCommands.some(pattern => typeof pattern !== 'string'))) problems.push(`aeolian.roles.${role}.readCommands 要是正则字符串的数组`);
    }
    if (merged.judge !== undefined && merged.judge !== null) {
        if (!merged.judge.agent) problems.push('aeolian.judge.agent 要写用哪个代理');
        else if (!merged.agents?.[merged.judge.agent]) problems.push(`aeolian.judge.agent 的 ${merged.judge.agent} 没有登记在 aeolian.agents 里`);
    }
    if (!RISKS.includes(merged.autoMergeMaxRisk)) problems.push(`aeolian.autoMergeMaxRisk 只能是 ${RISKS.join('、')}`);
    for (const key of ['pollSeconds', 'maxAttempts', 'maxIntakeRounds', 'maxBuildRounds']) {
        if (!Number.isInteger(merged[key]) || merged[key] < 1) problems.push(`aeolian.${key} 要是正整数`);
    }
    if (!(merged.answerCloseConfidence > 0 && merged.answerCloseConfidence <= 1)) problems.push('aeolian.answerCloseConfidence 要在 0 到 1 之间');
    if (!['merge', 'squash', 'rebase'].includes(merged.mergeMethod)) problems.push('aeolian.mergeMethod 只能是 merge、squash、rebase');
    for (const key of ['implement', 'review']) {
        if (typeof merged[key] !== 'boolean') problems.push(`aeolian.${key} 要是 true 或 false`);
    }
    for (const key of ['readCommands', 'denyCommands', 'ignoreChecks', 'requiredChecks', 'unsafePaths', 'extraUnsafePaths']) {
        if (!Array.isArray(merged[key])) {
            problems.push(`aeolian.${key} 要是正则字符串的数组`);
            continue;
        }
        for (const pattern of merged[key]) {
            try {
                new RegExp(pattern);
            } catch {
                problems.push(`aeolian.${key} 里的 ${pattern} 不是合法的正则`);
            }
        }
    }
    const names = LABEL_KEYS.map(key => labels[key].name);
    if (new Set(names).size !== names.length) problems.push('aeolian.labels 的标签名不能重复');
    if (problems.length > 0) throw new Error(`aeolian 配置不对：\n${problems.map(problem => `- ${problem}`).join('\n')}`);
    return merged;
}

/** 適配層的 aeolian 段：worker 的提示片段必須有；實現、評審開啟時 reviewer 的也要有。其餘可選。 */
export function aeolianAdapterOf(adapter, config) {
    const hooks = adapter.aeolian ?? {};
    const problems = [];
    const aeolian = config.aeolian ?? {};
    const roles = ['worker', ...(aeolian.implement || aeolian.review ? ['reviewer'] : [])];
    for (const role of roles) {
        if (typeof hooks.prompts?.[role] !== 'function') {
            problems.push(`aeolian.prompts.${role} 要是函数（返回 ${role} 提示里的项目片段）`);
            continue;
        }
        const fragment = hooks.prompts[role]({ config });
        const missing = ROLE_FIELDS[role].filter(field => typeof fragment?.[field] !== 'string');
        if (missing.length > 0) problems.push(`aeolian.prompts.${role} 返回的片段缺字段（要是字符串）：${missing.join('、')}`);
    }
    for (const hook of ['prepare', 'scrub', 'triageFacts', 'canClose']) {
        if (hooks[hook] !== undefined && typeof hooks[hook] !== 'function') problems.push(`aeolian.${hook} 要是函数`);
    }
    if (problems.length > 0) throw new Error(`适配层 ${adapter.id} 的 aeolian 段不合格：\n${problems.map(problem => `- ${problem}`).join('\n')}`);
    return {
        prompts: hooks.prompts,
        prepare: hooks.prepare ?? (text => String(text ?? '')),
        scrub: hooks.scrub ?? (text => String(text ?? '')),
        triageFacts: hooks.triageFacts ?? (() => null),
        canClose: hooks.canClose ?? (() => ({ allowed: true, blockedBy: [] })),
    };
}
