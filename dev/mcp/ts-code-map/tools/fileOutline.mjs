import { refineKind, toDisplayLine, withTruncation } from '../format.mjs';
import { outlineOf } from '../resolve.mjs';
// dev/mcp/ts-code-map/tools/fileOutline.mjs

export default {
    name: 'file_outline',
    description:
        '列出一個檔案的符號結構（帶行號），用來代替通讀大檔案。'
        + '想知道某檔案裡有什麼、某個東西在第幾行時用它，不要直接 Read 整個檔案。'
        + '預設只列頂層；要看某個符號的成員用 inspect_symbol。',
    inputSchema: {
        type: 'object',
        properties: {
            file: { type: 'string', description: '儲存庫相對路徑，如 src/components/app/Home.tsx' },
            depth: { type: 'number', description: '展開層數，預設 1（只列頂層）' },
            limit: { type: 'number', description: '最多輸出多少行，預設 200' },
        },
        required: ['file'],
    },
    async run({ client }, { file, depth = 1, limit = 200 }) {
        const { symbols, lines } = await outlineOf(client, file);
        if (symbols.length === 0) return `${file} 裡沒有可列出的頂層符號。`;

        const rows = [];
        const walk = (nodes, level) => {
            for (const node of nodes) {
                const lspLine = (node.selectionRange ?? node.range).start.line;
                const kind = refineKind(node.kind, lines[lspLine], node.name);
                rows.push(`${'  '.repeat(level)}${toDisplayLine(lspLine)}: ${kind} ${node.name}`);
                if (level + 1 < depth && node.children?.length) walk(node.children, level + 1);
            }
        };
        walk(symbols, 0);

        return `${file}  (${lines.length} 行, ${symbols.length} 個頂層符號)\n${withTruncation(rows.slice(0, limit), rows.length, limit)}`;
    },
};
