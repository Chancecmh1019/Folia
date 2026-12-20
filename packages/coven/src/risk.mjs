// packages/coven/src/risk.mjs
// 風險分級：由條目本身（適配層的 baseRisk）和涉及的路徑（配置裡的 risk 表）確定性地算，LLM 只能往上調（往下調報 D807）。
//   R0–R2 的基礎級別由適配層按條目定（Folia：只動空白和引號 R0、可自動修復的 lint R1、其餘 R2）；
//   R3 碰到配置 risk.r3 的敏感路徑；R4 碰到 risk.r4（專案規則、CI、檢查規則、依賴），只寫方案不實現。

export const RISKS = ['R0', 'R1', 'R2', 'R3', 'R4'];

export const riskRank = risk => RISKS.indexOf(risk);
export const maxRisk = (...risks) => risks.reduce((top, risk) => (riskRank(risk) > riskRank(top) ? risk : top), 'R0');

const matches = (rule, file) => (rule.prefix !== undefined ? file === rule.prefix || file.startsWith(rule.prefix) : new RegExp(rule.pattern).test(file));

/**
 * 一組路徑命中的敏感規則。
 * @param {string[]} paths
 * @param {{ r3: Array<{prefix?: string, pattern?: string, why: string}>, r4: Array<{prefix?: string, pattern?: string, why: string}> }} rules
 * @returns {{ risk: string | null, reasons: string[] }}
 */
export function sensitiveRiskOf(paths, rules) {
    for (const level of ['r4', 'r3']) {
        const reasons = [];
        for (const file of paths) {
            for (const rule of rules[level] ?? []) {
                if (matches(rule, file)) reasons.push(`${file}：${rule.why}`);
            }
        }
        if (reasons.length > 0) return { risk: level.toUpperCase(), reasons };
    }
    return { risk: null, reasons: [] };
}

/**
 * 契約 scope.paths 的風險下限：能改到哪裡，就至少是哪一級。目錄要看它下面已有的檔案，
 * 以及落在它下面的規則字首（scope 寫 `dev/`，`dev/coven/` 的規則也算）。
 * @param {string[]} paths
 * @param {object} rules
 * @param {(dir: string) => string[]} filesUnder
 */
export function scopeRiskOf(paths, rules, filesUnder = () => []) {
    const candidates = new Set();
    for (const entry of paths) {
        candidates.add(entry);
        if (!entry.endsWith('/')) continue;
        for (const file of filesUnder(entry)) candidates.add(file);
        for (const rule of [...(rules.r3 ?? []), ...(rules.r4 ?? [])]) {
            if (rule.prefix?.startsWith(entry)) candidates.add(rule.prefix);
        }
    }
    return sensitiveRiskOf([...candidates], rules);
}

/**
 * 條目的風險級：基礎級別（適配層按條目給的）和路徑命中的敏感級別取高的。
 * @param {string} base
 * @param {string[]} paths
 * @param {object} rules
 */
export function riskOf(base, paths, rules) {
    if (!RISKS.includes(base)) throw new Error(`适配层给的基础风险级 ${base} 不是 R0–R4`);
    const sensitive = sensitiveRiskOf(paths, rules);
    return { risk: sensitive.risk ? maxRisk(base, sensitive.risk) : base, reasons: sensitive.reasons };
}
