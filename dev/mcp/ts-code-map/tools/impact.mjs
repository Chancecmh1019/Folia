import { textualHits } from '../files.mjs';
import { location, renderBuckets } from '../format.mjs';
import { buildModuleGraph, closure } from '../graph/modules.mjs';
import { resolveTarget } from '../resolve.mjs';
// dev/mcp/ts-code-map/tools/impact.mjs

const looksLikePath = value => value.includes('/') || /\.[a-z]+$/i.test(value);

export default {
    name: 'impact',
    description:
        '改一個符號或檔案會波及哪些地方（blast radius），按目錄分桶給出。'
        + '動手改之前先問一下它，判斷改動是區域性的還是會擴散。'
        + '符號模式會把所有同名宣告和文本命中一起算進來，再沿模組依賴外擴。'
        + '結果是傳遞閉包上界，會高估影響面，只作範圍參考。',
    inputSchema: {
        type: 'object',
        properties: {
            target: { type: 'string', description: '符號名，或檔案路徑' },
            file: { type: 'string', description: '符號模式下限定宣告所在檔案，用于消歧' },
            line: { type: 'number', description: '符號模式下消歧用的 1-based 行號' },
            depth: { type: 'number', description: '模組依賴追幾層，預設 2' },
        },
        required: ['target'],
    },
    async run({ client, root }, { target, file, line, depth = 2 }) {
        const graph = buildModuleGraph(root);
        const out = [];
        let seedFiles;

        if (!file && looksLikePath(target) && graph.fileSet.has(target.replace(/^\.\//, ''))) {
            seedFiles = [target.replace(/^\.\//, '')];
            out.push(`文件 ${seedFiles[0]}  depth=${depth}`);
        } else {
            const resolved = await resolveTarget(client, { symbol: target, file, line });
            const refs = (await client.request('textDocument/references', {
                textDocument: { uri: resolved.uri },
                position: resolved.position,
                context: { includeDeclaration: false },
            })) ?? [];
            const direct = [...new Set(refs.map(ref => client.relFor(ref.uri)))];

            // 只看一個宣告會嚴重低估：lyricsFontScale 曾經解析到某個函式內的區域性變數，
            // 於是把一個橫跨 46 個檔案的功能面報成 3 個。同名宣告和文本命中必須一起算。
            const sameName = ((await client.request('workspace/symbol', { query: target })) ?? [])
                .filter(s => s.name === target)
                .map(s => client.relFor(s.location.uri))
                .filter(rel => !rel.startsWith('dev/mcp/'));
            const textual = [...textualHits(root, target).keys()];

            out.push(`符號 ${target}  聲明於 ${location(resolved.relPath, resolved.position.line)}  depth=${depth}`);
            if (resolved.alternatives > 0) {
                out.push(`（另有 ${resolved.alternatives} 個同名符號，已一併計入；要只看某一個用 file/line 限定）`);
            }
            out.push('', `直接相關的檔案 (${new Set([...direct, ...sameName, ...textual]).size}):`);
            out.push(...renderBuckets([...new Set([...direct, ...sameName, ...textual])]));
            seedFiles = [...new Set([resolved.relPath, ...direct, ...sameName, ...textual])];
        }

        const downstream = closure(graph, seedFiles, 'reverse', depth);
        const indirect = [...downstream.keys()].filter(rel => !seedFiles.includes(rel));

        out.push('', `再往外 ${depth} 層模組依賴 (${indirect.length}):`);
        out.push(...(indirect.length ? renderBuckets(indirect) : ['  無']));

        const total = new Set([...seedFiles, ...indirect]).size;
        out.push('', `合計約 ${total} 個檔案在影響範圍內。這是傳遞閉包上界，實際受影響的通常更少。`);
        return out.join('\n');
    },
};
