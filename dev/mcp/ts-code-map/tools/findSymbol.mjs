import fs from 'node:fs';
import path from 'node:path';
import { kindName, location, rankSymbols, refineKind, withTruncation } from '../format.mjs';
// dev/mcp/ts-code-map/tools/findSymbol.mjs

export default {
    name: 'find_symbol',
    description:
        '按名稱或模糊名稱在整個 TypeScript 專案裡查符號，返回 path:line 與種類。'
        + '定位任何函式、元件、hook、store、型別時先用它，不要用 grep 掃全庫。',
    inputSchema: {
        type: 'object',
        properties: {
            query: { type: 'string', description: '符號名或其片段，大小寫不敏感' },
            kind: { type: 'string', description: '只保留某一种，如 function / class / interface / const' },
            limit: { type: 'number', description: '最多返回多少條，預設 30' },
        },
        required: ['query'],
    },
    async run({ client }, { query, kind, limit = 30 }) {
        await client.start();
        const found = (await client.request('workspace/symbol', { query })) ?? [];
        const relOf = symbol => client.relFor(symbol.location.uri);

        const filtered = kind ? found.filter(s => kindName(s.kind) === kind) : found;
        const ranked = rankSymbols(filtered, query, relOf);

        const seen = new Set();
        const rows = [];
        for (const symbol of ranked) {
            const rel = relOf(symbol);
            const key = `${rel}:${symbol.location.range.start.line}:${symbol.name}`;
            if (seen.has(key)) continue;
            seen.add(key);
            rows.push(symbol);
        }

        if (rows.length === 0) return `沒有匹配 "${query}" 的符號。`;

        // workspace/symbol 不帶宣告行文本，kind 又很粗糙（const 箭頭函式報成 var）。
        // 只為要顯示的這幾十行讀一次原始檔，按檔案快取，代價可以忽略。
        const fileCache = new Map();
        const declLine = (rel, lspLine) => {
            if (!fileCache.has(rel)) {
                try {
                    fileCache.set(rel, fs.readFileSync(path.resolve(client.root, rel), 'utf8').split('\n'));
                } catch {
                    fileCache.set(rel, []);
                }
            }
            return fileCache.get(rel)[lspLine];
        };

        const lines = rows.slice(0, limit).map(symbol => {
            const rel = relOf(symbol);
            const lspLine = symbol.location.range.start.line;
            const kind = refineKind(symbol.kind, declLine(rel, lspLine), symbol.name);
            const container = symbol.containerName ? `  (in ${symbol.containerName})` : '';
            return `${location(rel, lspLine)}  ${kind}  ${symbol.name}${container}`;
        });
        return withTruncation(lines, rows.length, limit);
    },
};
