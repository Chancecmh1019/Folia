// dev/formal/selectChangedModels.mjs
// `npm run test:formal:changed` 的選擇邏輯（純函式，單測見 test/unit/formal/selectChangedModels.test.ts）：
// 給定改動的檔案、模型檔案、登記表（dev/dedicatus/formalModels.mjs）和模組圖，挑出要跑的形式模型並寫明為什麼。
// 模組圖看不到的依賴（vi.mock 掉的模組、createRequire 載入的 .cjs）靠登記表的 `module` 欄位補；共用部分改了就全跑。

/** 這些檔案改了就全跑：vitest 配置和 setupFiles、依賴版本。test/formal/ 下不是模型的檔案（explorer.ts 等）另算。 */
export const FULL_RUN_FILES = [
    'vitest.config.ts',
    'package.json',
    'package-lock.json',
    'test/unit/jsdomLocalStorage.ts',
    'test/unit/helpers/builtinSources.ts',
];

/**
 * 從一個模型沿值匯入往下走（`import type` 執行時不存在，不算），記下每個檔案是從哪個檔案引進來的。
 * @param {string} model
 * @param {Map<string, Set<string>>} forward 檔案 -> 它匯入的檔案
 * @param {(from: string, to: string) => boolean} isTypeOnly
 * @returns {Map<string, string | null>} 走到的檔案 -> 引進它的檔案（模型自己是 null）
 */
function reachableFrom(model, forward, isTypeOnly) {
    const parent = new Map([[model, null]]);
    const queue = [model];
    while (queue.length > 0) {
        const file = queue.shift();
        for (const next of forward.get(file) ?? []) {
            if (parent.has(next) || isTypeOnly(file, next)) continue;
            parent.set(next, file);
            queue.push(next);
        }
    }
    return parent;
}

/** 從模型到某個檔案的匯入鏈，`a → b → c`。 */
function chainTo(file, parent) {
    const chain = [];
    for (let at = file; at !== null; at = parent.get(at)) chain.unshift(at);
    return chain.join(' → ');
}

/**
 * @param {{
 *   changed: string[],
 *   models: string[],
 *   registry: { module: string, model: string }[],
 *   forward: Map<string, Set<string>>,
 *   isTypeOnly?: (from: string, to: string) => boolean,
 *   modelDir?: string,
 *   modelSuffix?: string,
 * }} input 路徑都是儲存庫根下的相對路徑、用 `/` 分隔
 * @returns {{ all: string | null, selected: { model: string, reasons: string[] }[] }}
 *   `all` 不為 null 時要全跑，值是原因；否則 `selected` 是要跑的模型（按 models 的順序），可能為空。
 */
export function selectChangedModels({
    changed,
    models,
    registry,
    forward,
    isTypeOnly = () => false,
    modelDir = 'test/formal/',
    modelSuffix = '.model.test.ts',
}) {
    const changedSet = new Set(changed);
    for (const file of changed) {
        if (FULL_RUN_FILES.includes(file)) return { all: `${file} 改了`, selected: [] };
        if (file.startsWith(modelDir) && !file.endsWith(modelSuffix)) {
            return { all: `${file} 是 ${modelDir} 下的共用文件`, selected: [] };
        }
    }

    const selected = [];
    for (const model of models) {
        const reasons = [];
        if (changedSet.has(model)) reasons.push('模型本身改了');
        for (const entry of registry) {
            if (entry.model === model && changedSet.has(entry.module)) reasons.push(`登记的模块 ${entry.module} 改了`);
        }
        const parent = reachableFrom(model, forward, isTypeOnly);
        for (const file of changed) {
            if (file === model || !parent.has(file)) continue;
            if (registry.some(entry => entry.model === model && entry.module === file)) continue;
            reasons.push(`导入了改动的文件：${chainTo(file, parent)}`);
        }
        if (reasons.length > 0) selected.push({ model, reasons });
    }
    return { all: null, selected };
}
