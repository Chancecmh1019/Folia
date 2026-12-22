import fs from 'node:fs';
import path from 'node:path';
import { codeInfo } from './codes.mjs';
// dev/dedicatus/baseline.mjs
// 基線：已知的舊違規，以“程式碼:位置”為 key。檢查結果減去基線就是新違規；基線裡有、但已經不再違規的條目必須刪掉（D002）。
// 程式只刪不加（--prune）；往基線里加條目只能手改檔案，CI 拿它和目標分支的基線比，多出來的報 D001。
// ESLint 的抑制檔案（eslint-suppressions.json）是另一份基線，同樣只減不增，見 compareSuppressions。

export const BASELINE_FILE = 'dev/dedicatus/baseline.json';
export const ESLINT_SUPPRESSIONS_FILE = 'eslint-suppressions.json';

const NOTE = '已知的舊違規，只減不增：修好一條就跑 `npm run dedicatus -- --prune` 刪掉；不要手動往裡加（CI 會報 D001）。';

/**
 * 解析基線檔案的內容；格式不對拋錯（由呼叫方報 D004）。
 * @param {string} text
 * @returns {string[]}
 */
export function parseBaseline(text) {
    const data = JSON.parse(text);
    if (!data || !Array.isArray(data.entries) || data.entries.some(entry => typeof entry !== 'string')) {
        throw new Error(`${BASELINE_FILE} 格式不對：需要 { "entries": string[] }`);
    }
    return data.entries;
}

export function loadBaseline(root) {
    const file = path.join(root, BASELINE_FILE);
    if (!fs.existsSync(file)) return [];
    return parseBaseline(fs.readFileSync(file, 'utf8'));
}

export function serializeBaseline(entries) {
    const sorted = [...new Set(entries)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return `${JSON.stringify({ note: NOTE, entries: sorted }, null, 4)}\n`;
}

export function saveBaseline(root, entries) {
    fs.writeFileSync(path.join(root, BASELINE_FILE), serializeBaseline(entries));
}

/**
 * Dedicatus 的一條檢查結果。key 用來和基線對賬：邊是 `程式碼:from->to`，檔案是 `程式碼:檔案`。
 * @typedef {{ code: string, file: string, message: string, key: string, to?: string, line?: number, column?: number, rule?: string }} Finding
 */

/**
 * 檢查結果和基線對賬。
 * @param {Finding[]} findings
 * @param {string[]} entries
 * @returns {{ fresh: Finding[], known: Finding[], stale: string[], unknown: string[] }}
 *   fresh：基線裡沒有的（新違規）；known：基線裡有的；stale：基線裡有但已經不再違規的 key；unknown：基線裡程式碼不存在或已廢棄的 key。
 */
export function compareWithBaseline(findings, entries) {
    const baseline = new Set(entries);
    const present = new Set(findings.map(finding => finding.key));
    return {
        fresh: findings.filter(finding => !baseline.has(finding.key)),
        known: findings.filter(finding => baseline.has(finding.key)),
        stale: entries.filter(key => !present.has(key) && codeInfo(key.split(':')[0])),
        unknown: entries.filter(key => !codeInfo(key.split(':')[0])),
    };
}

/**
 * 按改名把基線 key 裡的路徑換成新路徑。key 是 `程式碼:路徑` 或 `程式碼:from->to`。
 * @param {string} key
 * @param {Map<string, string>} renameMap 舊路徑 → 新路徑
 */
export function renameKey(key, renameMap) {
    const colon = key.indexOf(':');
    if (colon < 0 || renameMap.size === 0) return key;
    const rest = key.slice(colon + 1).split('->').map(part => renameMap.get(part) ?? part).join('->');
    return `${key.slice(0, colon)}:${rest}`;
}

/** 挪了檔案以後的基線：只換路徑，不增不減。 */
export const migrateBaseline = (entries, renameMap) => entries.map(key => renameKey(key, renameMap));

/** 挪了檔案以後的 ESLint 抑制：條目跟著檔案走（新舊兩邊都有時計數相加）。 */
export function migrateSuppressions(suppressions, renameMap) {
    const out = {};
    for (const [file, rules] of Object.entries(suppressions ?? {})) {
        const target = renameMap.get(file) ?? file;
        out[target] ??= {};
        for (const [rule, entry] of Object.entries(rules ?? {})) {
            const count = Number(entry?.count ?? 0) + Number(out[target][rule]?.count ?? 0);
            out[target][rule] = { count };
        }
    }
    return Object.fromEntries(Object.keys(out).sort().map(file => [file, Object.fromEntries(Object.keys(out[file]).sort().map(rule => [rule, out[file][rule]]))]));
}

/**
 * 目標分支上沒有、現在多出來的基線條目（D001）。目標分支還沒有基線檔案時（第一次引入）不報。
 * 目標分支的條目先按這次的改名換成新路徑：挪檔案時把條目跟著挪過去不算增長。
 */
export function baselineGrowth(currentEntries, baseEntries, renameMap = new Map()) {
    if (baseEntries === null) return [];
    const before = new Set(migrateBaseline(baseEntries, renameMap));
    return currentEntries.filter(key => !before.has(key));
}

/**
 * ESLint 抑制檔案的增長（D001）：任何“檔案 × 規則”的計數比目標分支大（目標分支的條目先按改名換到新路徑）。
 * 抑制檔案的格式是 `{ "<檔案>": { "<規則>": { "count": n } } }`。目標分支還沒有這個檔案時不報。
 * @returns {{ file: string, rule: string, before: number, after: number }[]}
 */
export function suppressionGrowth(current, base, renameMap = new Map()) {
    if (base === null) return [];
    const migrated = migrateSuppressions(base, renameMap);
    const growth = [];
    for (const [file, rules] of Object.entries(current ?? {})) {
        for (const [rule, entry] of Object.entries(rules ?? {})) {
            const after = Number(entry?.count ?? 0);
            const before = Number(migrated[file]?.[rule]?.count ?? 0);
            if (after > before) growth.push({ file, rule, before, after });
        }
    }
    return growth.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.rule < b.rule ? -1 : 1));
}

/** 基線 key 落在哪個檔案上（`程式碼:from->to` 取 from）。 */
const keyFile = key => key.slice(key.indexOf(':') + 1).split('->')[0];

/**
 * 拆檔案時舊賬跟著程式碼搬家：新建檔案裡登記的基線條目，只要同一個程式碼在別處減少了同樣多，就不算增長。
 * @param {string[]} currentEntries
 * @param {string[] | null} baseEntries
 * @param {Map<string, string>} renameMap
 * @param {Set<string>} newFiles 這次新建的檔案
 * @returns {{ growth: string[], transferred: string[] }}
 */
export function baselineGrowthWithTransfers(currentEntries, baseEntries, renameMap, newFiles) {
    const growth = baselineGrowth(currentEntries, baseEntries, renameMap);
    if (baseEntries === null || growth.length === 0) return { growth, transferred: [] };
    const current = new Set(currentEntries);
    const removedByCode = new Map();
    for (const key of migrateBaseline(baseEntries, renameMap)) {
        if (current.has(key)) continue;
        const code = key.split(':')[0];
        removedByCode.set(code, (removedByCode.get(code) ?? 0) + 1);
    }
    const remaining = [];
    const transferred = [];
    for (const key of growth) {
        const code = key.split(':')[0];
        const budget = removedByCode.get(code) ?? 0;
        if (newFiles.has(keyFile(key)) && budget > 0) {
            removedByCode.set(code, budget - 1);
            transferred.push(key);
        } else {
            remaining.push(key);
        }
    }
    return { growth: remaining, transferred };
}

/**
 * ESLint 抑制的同一種搬家：新建檔案裡登記的計數，不超過“這個檔案裡落在挪過來的行上的該規則違規數”，
 * 並且同一條規則在別處減少的總數夠抵，就不算增長。
 * @param {object} current 當前的抑制檔案
 * @param {object | null} base 目標分支的抑制檔案
 * @param {Map<string, string>} renameMap
 * @param {Set<string>} newFiles 這次新建的檔案
 * @param {Map<string, number>} movedCounts `檔案\u0000規則` → 落在挪過來的行上的違規數
 * @returns {{ growth: { file: string, rule: string, before: number, after: number }[], transferred: { file: string, rule: string, count: number }[] }}
 */
export function suppressionGrowthWithTransfers(current, base, renameMap, newFiles, movedCounts) {
    const growth = suppressionGrowth(current, base, renameMap);
    if (base === null || growth.length === 0) return { growth, transferred: [] };
    const migrated = migrateSuppressions(base, renameMap);
    const decreaseByRule = new Map();
    for (const [file, rules] of Object.entries(migrated)) {
        for (const [rule, entry] of Object.entries(rules)) {
            const drop = Number(entry.count ?? 0) - Number(current?.[file]?.[rule]?.count ?? 0);
            if (drop > 0) decreaseByRule.set(rule, (decreaseByRule.get(rule) ?? 0) + drop);
        }
    }
    const remaining = [];
    const transferred = [];
    for (const entry of growth) {
        const extra = entry.after - entry.before;
        const movable = newFiles.has(entry.file) ? Math.min(extra, movedCounts.get(`${entry.file}\u0000${entry.rule}`) ?? 0, decreaseByRule.get(entry.rule) ?? 0) : 0;
        if (movable > 0) {
            decreaseByRule.set(entry.rule, (decreaseByRule.get(entry.rule) ?? 0) - movable);
            transferred.push({ file: entry.file, rule: entry.rule, count: movable });
        }
        if (extra > movable) remaining.push({ ...entry, before: entry.before + movable });
    }
    return { growth: remaining, transferred };
}
