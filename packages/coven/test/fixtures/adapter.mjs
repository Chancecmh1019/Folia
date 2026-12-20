import { defineAdapter } from '../../src/adapter.mjs';
// packages/coven/test/fixtures/adapter.mjs
// harness 測試用的假適配層：和任何真實專案無關，證明 harness 不依賴 Folia。
// 條目來自一個 TODO 列表；賬本是一個 JSON 陣列，只減不增；驗收種類 typecheck、unit、baseline 是確定性的（結果由測試給），
// review、preview 交給 evaluator。

/** 風險路徑表（宿主儲存庫配置裡的 risk）。 */
export const riskRules = {
    r4: [
        { prefix: '.github/workflows/', why: 'CI' },
        { prefix: 'dev/coven/', why: '编排本身' },
    ],
    r3: [
        { prefix: 'src/utils/appearanceCodec.ts', why: '配置码的持久化格式' },
        { prefix: 'src/app/registry.ts', why: '启动顺序' },
    ],
};

export const LEDGER_FILE = 'ledger.json';

/** 測試改這裡決定確定性驗收項的結果。 */
export const outcomes = { typecheck: true, unit: true, baseline: true };

export const checks = {
    typecheck: { deterministic: true, run: () => ({ ok: outcomes.typecheck, summary: outcomes.typecheck ? '通过' : '失败' }) },
    unit: {
        deterministic: true,
        validate: verify => ([].concat(verify.target ?? []).length === 0 ? 'unit 要写 target（测试文件的相对路径）' : null),
        run: () => ({ ok: outcomes.unit, summary: outcomes.unit ? '通过' : '失败' }),
    },
    baseline: { deterministic: true, order: 10, run: () => ({ ok: outcomes.baseline, summary: outcomes.baseline ? '已消掉' : '没消掉', ...(outcomes.baseline ? {} : { code: 'D806' }) }) },
    review: { deterministic: false },
    preview: { deterministic: false, runsApp: true },
};

export const requiredKinds = { refactor: ['baseline'] };

const readList = text => (text === null ? [] : JSON.parse(text));

export default defineAdapter({
    id: 'fixture',
    sources: {
        todo: {
            describe: '假的待办列表',
            options: ['tags'],
            list: ({ options }) => [
                { key: 'todo:src/a.ts', kind: 'todo', code: 'T1', paths: ['src/a.ts'], tags: ['x'] },
                { key: 'todo:src/app/registry.ts', kind: 'todo', code: 'T2', paths: ['src/app/registry.ts'], tags: ['y'], note: '碰启动顺序' },
                { key: 'todo:style', kind: 'todo', code: 'S1', paths: ['src/b.ts'], riskPaths: ['src/b.ts', 'src/c.ts'], tags: ['x'] },
            ].filter(item => (options.tags ?? []).length === 0 || item.tags.some(tag => options.tags.includes(tag))),
            hints: () => ({ tags: [{ value: 'x', count: 2 }, { value: 'y', count: 1 }] }),
        },
    },
    itemKeyPattern: /todo:[^\s`·]+/,
    baseRisk: item => (item.code.startsWith('S') ? 'R0' : 'R2'),
    ledger: {
        files: [LEDGER_FILE],
        growth: ({ readBase, readHead }) => {
            const base = new Set(readList(readBase(LEDGER_FILE)));
            return readList(readHead(LEDGER_FILE)).filter(entry => !base.has(entry)).map(entry => `账本多了 ${entry}`);
        },
    },
    checks,
    requiredKinds,
    prompts: {
        planner: () => ({ itemsIntro: '假的待办', reading: '- README', escalateWhen: '   - 要挪按路径被找到的文件', scopeNote: '账本不用写。', criteria: '   - 一项 baseline', extraRules: '' }),
        generator: () => ({ setup: '先 coven setup。', steps: '- 改。', commitExample: 'fix(a): 改好', forbidden: '- 改 tools/。', selfChecks: 'unit' }),
        evaluator: () => ({ reviewChecks: '   - review：只看 diff。', severity: '项目的严重度标准' }),
    },
});
