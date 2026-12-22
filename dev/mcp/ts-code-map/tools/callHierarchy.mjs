import path from 'node:path';
import { location, withTruncation } from '../format.mjs';
import { resolveTarget } from '../resolve.mjs';
// dev/mcp/ts-code-map/tools/callHierarchy.mjs

const MAX_ROWS = 120;

async function prepare(client, target, name) {
    const items = await client.request('textDocument/prepareCallHierarchy', {
        textDocument: { uri: target.uri },
        position: target.position,
    });
    if (!items?.length) {
        throw new Error(`${name} 上取不到 call hierarchy —— 它可能不是函式/方法。用 references 看引用。`);
    }
    return items[0];
}

/** 依賴庫裡的東西（Array.filter 之類）對理解本專案程式碼沒有價值，預設不展示。 */
const isVendor = rel => rel.startsWith('node_modules/') || rel.includes('/node_modules/') || rel.endsWith('.d.ts');

/**
 * 模組頂層的呼叫，LSP 給的 item.name 是檔案的絕對路徑，直接顯示很難看也沒資訊量。
 */
const displayName = (name, rel) =>
    (path.isAbsolute(name) || name === rel) ? `<模組頂層> ${path.basename(rel)}` : name;

/**
 * 沿呼叫鏈走 depth 層。
 * 環要擋住（互相呼叫的兩個函式會無限遞迴），重複展開也要擋（同一個函式在多條路徑上出現時
 * 只展開一次，否則寬的呼叫圖會指數爆炸）。
 */
async function walk(client, item, direction, depth, expanded, rows, level, stats) {
    if (depth <= 0 || rows.length >= MAX_ROWS) return;
    const method = direction === 'in' ? 'callHierarchy/incomingCalls' : 'callHierarchy/outgoingCalls';
    const calls = (await client.request(method, { item }).catch(() => null)) ?? [];

    for (const call of calls) {
        if (rows.length >= MAX_ROWS) return;
        const node = direction === 'in' ? call.from : call.to;
        const rel = client.relFor(node.uri);
        if (isVendor(rel)) { stats.vendor++; continue; }

        const key = `${rel}:${node.selectionRange.start.line}`;
        const seenBefore = expanded.has(key);

        rows.push(`${'  '.repeat(level)}${displayName(node.name, rel)}  ${location(rel, node.selectionRange.start.line)}${seenBefore ? '  (已在上面展開)' : ''}`);
        if (seenBefore) continue;
        expanded.add(key);
        await walk(client, node, direction, depth - 1, expanded, rows, level + 1, stats);
    }
}

function makeTool({ name, direction, description, rootLabel }) {
    return {
        name,
        description,
        inputSchema: {
            type: 'object',
            properties: {
                symbol: { type: 'string', description: '函式或方法名' },
                file: { type: 'string', description: '限定宣告所在檔案，省略則全庫找' },
                line: { type: 'number', description: '同名符號消歧用的 1-based 行號' },
                depth: { type: 'number', description: '追幾層，預設 1' },
            },
            required: ['symbol'],
        },
        async run({ client }, { symbol, file, line, depth = 1 }) {
            const target = await resolveTarget(client, { symbol, file, line });
            const item = await prepare(client, target, symbol);

            const rows = [];
            const stats = { vendor: 0 };
            await walk(client, item, direction, depth, new Set(), rows, 1, stats);

            const header = `${symbol}  ${location(target.relPath, target.position.line)}  (${rootLabel}, depth=${depth})`;
            const footer = stats.vendor > 0 ? `\n(已略過 ${stats.vendor} 個依賴庫/型別聲明裡的條目)` : '';
            if (rows.length === 0) return `${header}\n  沒有${rootLabel}。${footer}`;
            return `${header}\n${withTruncation(rows, rows.length, MAX_ROWS, 'depth')}${footer}`;
        },
    };
}

export const callers = makeTool({
    name: 'callers',
    direction: 'in',
    rootLabel: '呼叫方',
    description:
        '誰呼叫了這個函式，按呼叫鏈展開。判斷改一個函式會波及哪些上游路徑時用它。'
        + '只看引用位置用 references，要順著呼叫鏈往上追用這個。',
});

export const callees = makeTool({
    name: 'callees',
    direction: 'out',
    rootLabel: '被呼叫方',
    description:
        '這個函式呼叫了誰，按呼叫鏈展開。想快速搞清一個函式的實現依賴、不想讀它全部原始碼時用它。',
});
