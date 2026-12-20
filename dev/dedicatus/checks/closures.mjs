import fs from 'node:fs';
import path from 'node:path';
import { edgeKey } from '../../mcp/ts-code-map/graph/modules.mjs';
import { CLOSURE_RULES } from '../closures.mjs';
import { readSpecifiers } from './importPins.mjs';
import { readText } from './sourceText.mjs';
import { startupClosure } from './startupWeight.mjs';
// dev/dedicatus/checks/closures.mjs
// D114：登記的入口（dev/dedicatus/closures.mjs）在執行時會載入到的檔案裡，不出現登記的檔案和包。
// 閉包從模組圖上走：只走值匯入；`dynamic: false` 的不走動態 import()（和首屏閉包同一個走法）。
// 閉包悄悄變小的三種情形都要報，不然“不許出現”會一直通過：入口不在了、點名要有的檔案沒走到、
// 閉包裡有解析不到的儲存庫內說明符。

const RESOLVE_SUFFIXES = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];

/** 入口的執行時閉包。dynamic 為 true 時連動態 import() 的邊一起走；globs 為 false 時不走 import.meta.glob 收集來的邊。 */
export function runtimeClosure(graph, entry, dynamic, globs = true) {
    if (!dynamic && globs) return startupClosure(graph, [entry]);
    const seen = new Set([entry]);
    const queue = [entry];
    while (queue.length > 0) {
        const current = queue.pop();
        for (const target of graph.forward.get(current) ?? []) {
            const key = edgeKey(current, target);
            if (seen.has(target) || graph.typeOnly.has(key)) continue;
            if ((!dynamic && graph.dynamic.has(key)) || (!globs && graph.globEdges.has(key))) continue;
            seen.add(target);
            queue.push(target);
        }
    }
    return seen;
}

/** 儲存庫內的說明符（相對路徑或 @/）有沒有對應的檔案：先問模組圖的檔案清單，圖裡沒有的（.json、樣式、圖片）再看磁碟。 */
const resolves = (root, fileSet, file, specifier) => {
    const clean = specifier.replace(/\?.*$/, '');
    const base = clean.startsWith('@/')
        ? `src/${clean.slice(2)}`
        : path.posix.normalize(path.posix.join(path.posix.dirname(file), clean));
    const bases = [base, base.replace(/\.(js|mjs|cjs)$/, '')];
    if (bases.some(candidate => RESOLVE_SUFFIXES.some(suffix => fileSet.has(candidate + suffix)))) return true;
    return bases.some(candidate => RESOLVE_SUFFIXES.some((suffix) => {
        try {
            return fs.statSync(path.join(root, candidate + suffix)).isFile();
        } catch {
            return false;
        }
    }));
};

const matches = (pattern, file) => (typeof pattern === 'string' ? pattern === file : pattern.test(file));
const TABLE = 'dev/dedicatus/closures.mjs';

/**
 * @param {string} root 程式碼目錄
 * @param {object} graph 模組圖
 * @param {{ rules?: typeof CLOSURE_RULES, read?: (file: string) => string | null }} [options]
 */
export function checkClosures(root, graph, { rules = CLOSURE_RULES, read = file => readText(root, file) } = {}) {
    const findings = [];
    const reported = new Set();
    const push = (finding) => {
        if (reported.has(finding.key)) return;
        reported.add(finding.key);
        findings.push(finding);
    };
    const closures = new Map();
    const closureOf = (entry, dynamic, globs) => {
        const id = `${entry}\u0000${dynamic}\u0000${globs}`;
        if (!closures.has(id)) closures.set(id, [...runtimeClosure(graph, entry, dynamic, globs)].sort());
        return closures.get(id);
    };
    const scanned = new Map();
    /** 一個檔案在執行時的說明符：不含 import type；dynamic 為 false 時不含動態 import()。 */
    const runtimeSpecifiers = (file, dynamic) => {
        if (!scanned.has(file)) scanned.set(file, readSpecifiers(read, file) ?? []);
        return scanned.get(file).filter(entry => !entry.typeOnly && (dynamic || !entry.dynamic));
    };

    for (const rule of rules) {
        const mode = rule.dynamic ? '连动态 import() 一起走的闭包' : '随它一起加载的闭包';
        if (!graph.fileSet.has(rule.entry)) {
            push({ code: 'D114', file: TABLE, message: `登记的入口 ${rule.entry} 不在了：入口挪了就改登记`, key: `D114:${rule.entry}:missing` });
            continue;
        }
        const files = closureOf(rule.entry, rule.dynamic, rule.globs !== false);
        for (const file of files) {
            for (const { specifier } of runtimeSpecifiers(file, rule.dynamic)) {
                if (!(specifier.startsWith('.') || specifier.startsWith('@/')) || resolves(root, graph.fileSet, file, specifier)) continue;
                push({
                    code: 'D114',
                    file,
                    message: `${rule.entry} 的闭包里有解析不到的说明符 ${specifier}：闭包会悄悄变小，登记的规则就查不全了`,
                    key: `D114:${file}:unresolved:${specifier}`,
                });
            }
            if (rule.forbidden.some(pattern => matches(pattern, file))) {
                push({ code: 'D114', file: rule.entry, to: file, message: `${rule.why}（${mode}里出现了 ${file}）`, key: `D114:${rule.entry}->${file}:${rule.dynamic ? 'reachable' : 'loaded'}` });
            }
        }
        for (const file of rule.contains ?? []) {
            if (files.includes(file)) continue;
            push({ code: 'D114', file: TABLE, message: `${rule.entry} ${mode}里没有 ${file}：闭包变小了，这条规则查不到东西，改登记或者查查为什么走不到`, key: `D114:${rule.entry}:lost:${file}:${rule.dynamic ? 'reachable' : 'loaded'}` });
        }
        for (const { match, only } of rule.packages ?? []) {
            const importing = files.filter(file => runtimeSpecifiers(file, rule.dynamic).some(entry => match.test(entry.specifier)));
            for (const file of importing.filter(candidate => !only.includes(candidate))) {
                push({ code: 'D114', file: rule.entry, to: file, message: `${rule.why}（${mode}里的 ${file} import 了 ${match.source}，登记的只有 ${only.join('、')}）`, key: `D114:${rule.entry}->${file}:package:${match.source}` });
            }
            for (const file of only.filter(candidate => !importing.includes(candidate))) {
                push({ code: 'D114', file: TABLE, message: `登记的 ${file} 已经不 import ${match.source}（或者不在 ${rule.entry} 的闭包里了）：改登记`, key: `D114:${rule.entry}:stale-package:${file}:${match.source}` });
            }
        }
    }
    return findings;
}
