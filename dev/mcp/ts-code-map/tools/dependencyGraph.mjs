import { withTruncation } from '../format.mjs';
import { buildModuleGraph, closure, edgeKey } from '../graph/modules.mjs';
// dev/mcp/ts-code-map/tools/dependencyGraph.mjs

const PER_LEVEL = 25;

/**
 * 只有直連那一層能確定判斷純型別依賴。多個起點（目錄模式）時，所有連到它的邊都是
 * 型別邊才算；只要有一條是值匯入，就是真的執行時依賴。
 */
function typeOnlyAtLevel1(graph, starts, rel, direction) {
    let seen = 0;
    for (const start of starts) {
        const from = direction === 'reverse' ? rel : start;
        const to = direction === 'reverse' ? start : rel;
        if (!graph.forward.get(from)?.has(to)) continue;
        seen++;
        if (!graph.typeOnly.has(edgeKey(from, to))) return false;
    }
    return seen > 0;
}

function renderSide(label, hits, starts, graph, direction) {
    if (hits.size === 0) return [`${label}: 無`];

    const byLevel = new Map();
    for (const [rel, level] of hits) {
        if (!byLevel.has(level)) byLevel.set(level, []);
        byLevel.get(level).push(rel);
    }

    const out = [`${label} (${hits.size}):`];
    for (const [level, items] of [...byLevel].sort((a, b) => a[0] - b[0])) {
        out.push(`  第 ${level} 層 (${items.length}):`);
        const rows = items.slice(0, PER_LEVEL).map(rel => {
            const typeish = level === 1 && typeOnlyAtLevel1(graph, starts, rel, direction);
            const viaGlob = level === 1 && starts.some(start => graph.globEdges.has(
                direction === 'reverse' ? edgeKey(rel, start) : edgeKey(start, rel)));
            return `    ${rel}${typeish ? '  (僅型別)' : ''}${viaGlob ? '  (經 import.meta.glob 自動註冊)' : ''}`;
        });
        out.push(withTruncation(rows, items.length, PER_LEVEL, '本層上限 25（不是 depth）'));
    }
    return out;
}

export default {
    name: 'dependency_graph',
    description:
        '看一個檔案或目錄的模組依賴：正向（它 import 了誰）和反向（誰 import 了它）。'
        + '判斷模組邊界、找某個 service 的全部使用方時用它。圖每次即時重建，不會過期。'
        + '純 `import type` 的邊標記為「僅型別」；`import.meta.glob` 自動註冊的邊也會展開並標出來。',
    inputSchema: {
        type: 'object',
        properties: {
            target: { type: 'string', description: '檔案路徑或目錄，如 src/services/onlineMusic/omni.ts 或 src/stores' },
            direction: { type: 'string', description: 'forward（依賴誰）/ reverse（被誰依賴）/ both，預設 both' },
            depth: { type: 'number', description: '追幾層，預設 1' },
        },
        required: ['target'],
    },
    async run({ root }, { target, direction = 'both', depth = 1 }) {
        const graph = buildModuleGraph(root);
        const normalised = target.replace(/^\.\//, '').replace(/\/$/, '');

        const starts = graph.fileSet.has(normalised)
            ? [normalised]
            : graph.files.filter(f => f.startsWith(`${normalised}/`));

        if (starts.length === 0) {
            return `${target} 不是圖裡的原始檔或目錄。圖只收錄 git 跟蹤的 ts/tsx/js/jsx/mjs/cjs。`;
        }

        const scope = starts.length === 1 ? starts[0] : `${normalised}/  (${starts.length} 個檔案)`;
        const out = [`${scope}  depth=${depth}`];

        if (direction !== 'reverse') {
            out.push('', ...renderSide('正向依賴（它 import 的）', closure(graph, starts, 'forward', depth), starts, graph, 'forward'));
        }
        if (direction !== 'forward') {
            out.push('', ...renderSide('反向依賴（import 它的）', closure(graph, starts, 'reverse', depth), starts, graph, 'reverse'));
        }
        return out.join('\n');
    },
};
