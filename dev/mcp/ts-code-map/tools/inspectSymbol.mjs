import fs from 'node:fs';
import path from 'node:path';
import { CONTAINER_KINDS, compactSignature, extractDoc, refineKind, toDisplayLine } from '../format.mjs';
import { collectByName, outlineOf, resolveTarget } from '../resolve.mjs';
// dev/mcp/ts-code-map/tools/inspectSymbol.mjs

const MAX_BODY_LINES = 200;

export default {
    name: 'inspect_symbol',
    description:
        '看一個符號的簽名、型別、JSDoc、所在行範圍和成員列表；body=true 時才附上原始碼。'
        + '想知道某個函式怎麼用、引數是什麼時用它，不要為了看簽名去 Read 整個檔案。',
    inputSchema: {
        type: 'object',
        properties: {
            symbol: { type: 'string', description: '符號名' },
            file: { type: 'string', description: '限定文件，省略則全庫找' },
            line: { type: 'number', description: '同名符號消歧用的 1-based 行號' },
            body: { type: 'boolean', description: '是否附上實現原始碼，預設 false' },
            max_body_lines: { type: 'number', description: 'body=true 時最多給多少行，預設 200' },
            body_from: { type: 'number', description: '只要 body 的某一段時，起始的 1-based 行號' },
        },
        required: ['symbol'],
    },
    async run({ client }, { symbol: name, file, line, body = false, max_body_lines = MAX_BODY_LINES, body_from }) {
        const target = await resolveTarget(client, { symbol: name, file, line });
        const { relPath, uri, position } = target;

        const hover = await client.request('textDocument/hover', {
            textDocument: { uri },
            position,
        });

        // workspace/symbol 只給名字位置，成員和完整範圍要回到檔案的符號樹上取。
        const { symbols, lines } = await outlineOf(client, relPath);
        const node = collectByName(symbols, name).find(
            candidate => (candidate.selectionRange ?? candidate.range).start.line === position.line,
        );

        const out = [`${name}  ${refineKind(node?.kind ?? target.symbol.kind, lines[position.line], name)}`];
        const range = node?.range;
        out.push(range
            ? `位置: ${relPath}:${toDisplayLine(range.start.line)}-${toDisplayLine(range.end.line)}`
            : `位置: ${relPath}:${toDisplayLine(position.line)}`);
        if (target.alternatives > 0) {
            out.push(`注意: 另有 ${target.alternatives} 個同名符號，用 file/line 引數消歧`);
        }

        const signature = compactSignature(hover?.contents);
        if (signature) out.push(`簽名: ${signature}`);
        const doc = extractDoc(hover?.contents);
        if (doc) out.push(`說明: ${doc}`);

        // 只有 class/interface/enum 這類容器的 children 才是真成員；函式的 children 是解構引數，
        // 簽名裡已經有了，再列一遍純屬噪聲（buildHomeModel 會因此多出 36 行）。
        if (node?.children?.length && CONTAINER_KINDS.has(node.kind)) {
            const members = node.children.map(child => {
                const childLine = (child.selectionRange ?? child.range).start.line;
                return `  ${toDisplayLine(childLine)}: ${refineKind(child.kind, lines[childLine], child.name)} ${child.name}`;
            });
            out.push(`成員 (${node.children.length}):`, ...members.slice(0, 40));
            if (members.length > 40) out.push(`  … 還有 ${members.length - 40} 個`);
        }

        if (body && range) {
            const lines = fs.readFileSync(path.resolve(client.root, relPath), 'utf8').split('\n');
            // body_from 讓呼叫方能取符號體內的任意一段——大元件裡想看的那幾行常常在兩百行之外。
            const from = body_from ? Math.max(range.start.line, body_from - 1) : range.start.line;
            const slice = lines.slice(from, range.end.line + 1);
            const shown = slice.slice(0, max_body_lines);
            out.push('', `\`\`\`ts  // ${relPath}:${toDisplayLine(from)}-${toDisplayLine(from + shown.length - 1)}`, ...shown);
            if (slice.length > shown.length) {
                out.push(`// … 還有 ${slice.length - shown.length} 行；用 body_from=${toDisplayLine(from + shown.length)} 繼續，或調大 max_body_lines`);
            }
            out.push('```');
        }

        return out.join('\n');
    },
};
