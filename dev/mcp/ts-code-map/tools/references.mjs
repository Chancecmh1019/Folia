import fs from 'node:fs';
import path from 'node:path';
import { textualHits } from '../files.mjs';
import { compactSignature, location, withTruncation } from '../format.mjs';
import { resolveTarget } from '../resolve.mjs';
// dev/mcp/ts-code-map/tools/references.mjs

const MAX_HIGHLIGHT_FILES = 25;
const MAX_LINES_PER_GROUP = 12;
const MAX_TEXTUAL_FILES = 60;
const IS_TEST = rel => /(^|\/)(test|tests|__tests__)\//.test(rel) || /\.(test|spec)\.[tj]sx?$/.test(rel);
/**
 * 只認無歧義的型別位置標記。`foo: Bar` 裡的冒號和物件字面量 `{ key: value }` 無法靠正則
 * 區分，所以寧可漏判（落進 read）也不誤判。
 */
const TYPE_MARKER = /(<|\bextends\s+|\bimplements\s+|\bsatisfies\s+|\bas\s+)\s*$/;

export default {
    name: 'references',
    description:
        '找一個符號的完整影響面：語義引用（按 write/read/type/test 分組）、同名的其他宣告、'
        + '以及只有文本命中的文件。判斷「誰在用它」「改了會影響誰」時用它。'
        + '檔案列表不截斷，只截斷每組的程式碼行細節。',
    inputSchema: {
        type: 'object',
        properties: {
            symbol: { type: 'string', description: '符號名' },
            file: { type: 'string', description: '限定宣告所在檔案，省略則全庫找' },
            line: { type: 'number', description: '同名符號消歧用的 1-based 行號' },
            lines_per_group: { type: 'number', description: '每組最多顯示幾行程式碼細節，預設 12' },
        },
        required: ['symbol'],
    },
    async run({ client, root }, { symbol: name, file, line, lines_per_group = MAX_LINES_PER_GROUP }) {
        const target = await resolveTarget(client, { symbol: name, file, line });

        const refs = (await client.request('textDocument/references', {
            textDocument: { uri: target.uri },
            position: target.position,
            context: { includeDeclaration: false },
        })) ?? [];

        const hover = await client.request('textDocument/hover', {
            textDocument: { uri: target.uri }, position: target.position,
        });
        const declaresType = /^\s*(type|interface)\s/.test(compactSignature(hover?.contents, 80));

        const byFile = new Map();
        for (const ref of refs) {
            const rel = client.relFor(ref.uri);
            if (!byFile.has(rel)) byFile.set(rel, []);
            byFile.get(rel).push(ref);
        }

        const groups = { write: [], read: [], type: [], test: [] };
        let highlighted = 0;
        for (const [rel, fileRefs] of byFile) {
            let writeKeys = new Set();
            if (!IS_TEST(rel) && !declaresType && highlighted < MAX_HIGHLIGHT_FILES) {
                highlighted++;
                const uri = await client.ensureOpen(rel);
                const highlights = (await client.request('textDocument/documentHighlight', {
                    textDocument: { uri }, position: fileRefs[0].range.start,
                }).catch(() => null)) ?? [];
                writeKeys = new Set(highlights.filter(h => h.kind === 3)
                    .map(h => `${h.range.start.line}:${h.range.start.character}`));
            }

            const lines = fs.readFileSync(path.resolve(root, rel), 'utf8').split('\n');
            for (const ref of fileRefs) {
                const { line: lspLine, character } = ref.range.start;
                const text = lines[lspLine] ?? '';
                const entry = `  ${location(rel, lspLine)}  ${text.trim().slice(0, 120)}`;
                if (IS_TEST(rel)) groups.test.push(entry);
                else if (declaresType) groups.type.push(entry);
                else if (writeKeys.has(`${lspLine}:${character}`)) groups.write.push(entry);
                else if (/\bimport\s+type\b/.test(text) || TYPE_MARKER.test(text.slice(0, character))) groups.type.push(entry);
                else groups.read.push(entry);
            }
        }

        // 同名的其他宣告：同一個概念常在 store、配置型別、編解碼裡各宣告一次，互不引用。
        const sameName = ((await client.request('workspace/symbol', { query: name })) ?? [])
            .filter(s => s.name === name);
        const declFiles = [...new Set(sameName.map(s => client.relFor(s.location.uri)))]
            .filter(rel => rel !== target.relPath && !rel.startsWith('dev/mcp/'));

        // 只有文本命中的檔案：props 透傳、物件展開、區域性別名——LSP 結構上追不到這些。
        const textual = textualHits(root, name);
        const accounted = new Set([target.relPath, ...byFile.keys(), ...declFiles]);
        const textOnly = [...textual.entries()]
            .filter(([rel]) => !accounted.has(rel))
            .sort((a, b) => b[1] - a[1]);

        const out = [`${name}  聲明於 ${location(target.relPath, target.position.line)}`];
        // 同名宣告有多個時必須說清楚選了哪個，否則「語義引用只有 2 處」會被當成完整答案。
        if (target.candidates?.length > 1) {
            out.push(`注意: 有 ${target.candidates.length} 個檔案各自聲明瞭 ${name}。這裡按分層角色挑了最可能是`
                + '定義處的那個（stores/types 優先於 components），這只是啟發式。要看別的用 file / line 限定：');
            for (const c of target.candidates.slice(0, 5)) {
                out.push(`  ${c.rel}:${c.line}  (該檔案內 ${c.weight} 處)${c.rel === target.relPath ? '  <- 當前' : ''}`);
            }
        }

        out.push('', `== 語義引用 (${refs.length} 處 / ${byFile.size} 個檔案) ==`);
        if (refs.length === 0) out.push('  無');
        for (const [label, entries] of Object.entries(groups)) {
            if (entries.length === 0) continue;
            out.push(`${label} (${entries.length}):`);
            out.push(withTruncation(entries.slice(0, lines_per_group), entries.length, lines_per_group, 'lines_per_group'));
        }

        if (declFiles.length > 0) {
            out.push('', `== 同名的其他宣告 (${declFiles.length} 個檔案) ==`);
            // 路徑很便宜，這裡絕不截斷——截斷檔案列表正是之前召回率只有 20% 的原因。
            for (const rel of declFiles.sort()) out.push(`  ${rel}`);
        }

        if (textOnly.length > 0) {
            out.push('', `== 僅文本命中 (${textOnly.length} 個檔案) ==`);
            out.push('LSP 追不到：多半經 props 透傳、物件展開（`...obj`）或區域性別名使用。需人工確認。');
            for (const [rel, count] of textOnly.slice(0, MAX_TEXTUAL_FILES)) out.push(`  ${rel}  (${count} 處)`);
            if (textOnly.length > MAX_TEXTUAL_FILES) {
                out.push(`  … 還有 ${textOnly.length - MAX_TEXTUAL_FILES} 個（名字太常見，考慮換更具體的符號名）`);
            }
        }

        const total = new Set([target.relPath, ...byFile.keys(), ...declFiles, ...textOnly.map(([rel]) => rel)]).size;
        out.push('', `合計 ${total} 個檔案出現這個名字。語義部分精確，文本部分需人工確認。`);
        return out.join('\n');
    },
};
