import fs from 'node:fs';
import path from 'node:path';
import { edgeKey } from '../../mcp/ts-code-map/graph/modules.mjs';
import { scanModuleSpecifiers } from '../../mcp/ts-code-map/graph/specifiers.mjs';
// dev/dedicatus/checks/startupWeight.mjs
// D306：從應用入口出發、只走靜態值匯入能到的檔案（首屏要載入的閉包）裡，不出現登記的重型包。
// 歌詞樣式、背景、非預設 suite 的渲染元件要 React.lazy（codebase-navigation、docs/library-suites.md；#304：animejs 被靜態匯入、
// 落進啟動包）。entry.tsx 靜態引入了渲染器，也會經 registry 的 eager glob 把重型包帶進這個閉包，所以一併擋住。

/** 首屏入口：index.tsx 立刻用 import('./bootstrap') 拉起應用，所以 bootstrap 的靜態閉包就是首屏。 */
export const STARTUP_ENTRIES = ['src/index.tsx', 'src/bootstrap.tsx'];
/** 不該進首屏閉包的包（字首匹配，`@react-three/` 認整個作用域）。 */
export const HEAVY_PACKAGES = ['three', '@react-three/', 'pixi.js', 'animejs', 'opencc-js', 'postprocessing'];
/**
 * 重型包裡放行的輕子路徑（整串相等才放行）。opencc-js/t2cn 只帶繁→簡詞典（約 110 KB，整包約 1.2 MB），
 * 歌詞匹配打分是同步的、要在首屏可用（2026-11-17 維護者在 Coven Op. 2 的升級 e3 裡定下）。
 */
export const LIGHT_SUBPATHS = ['opencc-js/t2cn'];

export const isHeavy = specifier => !LIGHT_SUBPATHS.includes(specifier)
    && HEAVY_PACKAGES.some(name => (name.endsWith('/') ? specifier.startsWith(name) : specifier === name || specifier.startsWith(`${name}/`)));

/** 入口的靜態值匯入閉包（不走 import type，不走只有動態 import() 的邊）。 */
export function startupClosure(graph, entries = STARTUP_ENTRIES) {
    const seen = new Set(entries);
    const queue = [...entries];
    while (queue.length > 0) {
        const current = queue.pop();
        for (const target of graph.forward.get(current) ?? []) {
            const key = edgeKey(current, target);
            if (seen.has(target) || graph.typeOnly.has(key) || graph.dynamic.has(key)) continue;
            seen.add(target);
            queue.push(target);
        }
    }
    return seen;
}

export function checkStartupWeight(root, graph) {
    if (!STARTUP_ENTRIES.every(entry => graph.fileSet?.has(entry))) return [];
    const findings = [];
    for (const file of [...startupClosure(graph)].sort()) {
        let text;
        try {
            text = fs.readFileSync(path.join(root, file), 'utf8');
        } catch {
            continue;
        }
        const heavy = new Set(scanModuleSpecifiers(text, file)
            .filter(({ specifier, typeOnly, dynamic }) => !typeOnly && !dynamic && isHeavy(specifier))
            .map(({ specifier }) => specifier));
        for (const specifier of heavy) {
            findings.push({
                code: 'D306',
                file,
                message: `首屏闭包里静态引入了重型包 ${specifier}：改成 React.lazy / 动态 import()，或者别让首屏路径静态引用这个文件`,
                key: `D306:${file}:${specifier}`,
            });
        }
    }
    return findings;
}
