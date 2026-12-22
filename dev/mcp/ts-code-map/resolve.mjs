import fs from 'node:fs';
import path from 'node:path';
import { textualHits } from './files.mjs';
import { rankSymbols } from './format.mjs';
// dev/mcp/ts-code-map/resolve.mjs

/**
 * 把 agent 說得出口的東西（符號名、檔名）解析成 LSP 要的 position。
 *
 * agent 不知道行列號，所有工具因此都按名字定址，位置解析集中在這裡。
 */

/**
 * 標出所有 import / re-export 宣告佔用的行。
 *
 * documentSymbol 會把 import 說明符當成 Variable 符號返回（`import React` 裡的 React
 * 會以 kind=13 出現在第 0 行），不濾掉的話每個 outline 頂部都是一堆假符號。
 * 支援跨行的 `import {\n A,\n B\n} from '...'`。
 */
export function importLineSet(text) {
    const lines = text.split('\n');
    const marked = new Set();
    for (let i = 0; i < lines.length; i++) {
        if (!/^\s*(import\b|export\s+(type\s+)?\{)/.test(lines[i])) continue;
        marked.add(i);
        // 單行就結束的情況：本行已經出現 from '...' 或以 ; 收尾。
        if (/\bfrom\s*['"]/.test(lines[i]) || /;\s*$/.test(lines[i])) continue;
        for (let j = i + 1; j < lines.length && j <= i + 60; j++) {
            marked.add(j);
            if (/\bfrom\s*['"]/.test(lines[j]) || /;\s*$/.test(lines[j])) { i = j; break; }
        }
    }
    return marked;
}

/** 取檔案的符號樹，並濾掉 import 噪聲。 */
export async function outlineOf(client, relPath) {
    const uri = await client.ensureOpen(relPath);
    const symbols = (await client.request('textDocument/documentSymbol', { textDocument: { uri } })) ?? [];
    const text = fs.readFileSync(path.resolve(client.root, relPath), 'utf8');
    const importLines = importLineSet(text);
    const keep = nodes => nodes
        .filter(node => !importLines.has((node.selectionRange ?? node.range).start.line))
        .map(node => ({ ...node, children: node.children ? keep(node.children) : [] }));
    return { uri, symbols: keep(symbols), lines: text.split('\n') };
}

/** 在符號樹裡按名字深度優先查詢，收集所有同名命中。 */
export function collectByName(symbols, name, out = []) {
    for (const symbol of symbols) {
        if (symbol.name === name) out.push(symbol);
        if (symbol.children?.length) collectByName(symbol.children, name, out);
    }
    return out;
}

/**
 * 分層角色排序：越靠前越可能是「定義處」而不是「使用處」。
 * 元件幾乎總是消費方，測試永遠排最後。
 */
const ROLE_ORDER = [
    [/^src\/(stores|library\/core\/state)\//, 0],
    [/^src\/(types|library\/core\/contracts\/)/, 1],
    [/^src\/(services|library\/core\/services)\//, 2],
    [/^src\/(utils|library\/core\/model)\//, 3],
    [/^(shared|sync-server|worker|api|api-ts)\//, 4],
    [/^src\/(hooks|library\/core\/bindings)\//, 5],
    [/^src\/(components|library\/(suites|app))\//, 7],
    [/(^|\/)(test|tests)\/|\.(test|spec)\.[tj]sx?$/, 9],
];
const roleRank = rel => ROLE_ORDER.find(([pattern]) => pattern.test(rel))?.[1] ?? 6;

/**
 * 解析成 { relPath, uri, position, symbol }。
 * 給了 file 就在該檔案內定位；沒給就走 workspace/symbol 全庫找並排序取最優。
 */
export async function resolveTarget(client, { symbol: name, file, line }) {
    if (!name) throw new Error('缺少 symbol 引數');

    if (file) {
        const { uri, symbols } = await outlineOf(client, file);
        const hits = collectByName(symbols, name);
        if (hits.length === 0) throw new Error(`${file} 裡沒有名為 ${name} 的符號`);
        const picked = (line && hits.find(h => (h.selectionRange ?? h.range).start.line === line - 1)) || hits[0];
        return {
            relPath: file,
            uri,
            position: (picked.selectionRange ?? picked.range).start,
            symbol: picked,
            alternatives: hits.length - 1,
        };
    }

    await client.start();
    const found = (await client.request('workspace/symbol', { query: name })) ?? [];
    const exact = found.filter(s => s.name === name);
    const pool = exact.length ? exact : found.filter(s => s.name.toLowerCase() === name.toLowerCase());
    if (pool.length === 0) {
        throw new Error(`全庫沒有找到符號 ${name}。先用 find_symbol 做模糊搜尋確認名字。`);
    }

    const relOf = s => client.relFor(s.location.uri);
    let ranked = rankSymbols(pool, name, relOf);

    // 同名宣告有多個時怎麼選主宣告。
    //
    // 按 LSP 返回順序會挑中函式內的區域性變數（lyricsFontScale 曾解析到某個 hook 裡只用兩次的
    // 區域性值）；純按文本密度又會挑中用得最兇的消費方（VisualizerFume 裡出現 24 次）。
    // 兩者都不是「定義在哪」。這裡改用分層角色排序：狀態和契約層比消費層更可能是源頭，
    // 同層內再按密度。這只是啟發式，所以候選列表一定要報給呼叫方自己判斷。
    let candidates = [];
    if (ranked.length > 1) {
        const weights = textualHits(client.root, name);
        ranked = [...ranked].sort((a, b) => roleRank(relOf(a)) - roleRank(relOf(b))
            || (weights.get(relOf(b)) ?? 0) - (weights.get(relOf(a)) ?? 0));
        const seen = new Set();
        for (const symbol of ranked) {
            const rel = relOf(symbol);
            if (seen.has(rel)) continue;
            seen.add(rel);
            candidates.push({ rel, line: symbol.location.range.start.line + 1, weight: weights.get(rel) ?? 0 });
        }
    }

    const best = (line && ranked.find(s => s.location.range.start.line === line - 1)) || ranked[0];
    const relPath = relOf(best);
    await client.ensureOpen(relPath);
    return {
        relPath,
        uri: best.location.uri,
        position: best.location.range.start,
        symbol: best,
        alternatives: ranked.length - 1,
        candidates,
    };
}
