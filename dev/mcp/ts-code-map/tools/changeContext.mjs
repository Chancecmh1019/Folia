import { execFileSync } from 'node:child_process';
import { areaOf, toDisplayLine } from '../format.mjs';
import { outlineOf } from '../resolve.mjs';
// dev/mcp/ts-code-map/tools/changeContext.mjs

const SOURCE_EXT = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const MAX_FILES = 20;
const MAX_SYMBOLS_PROBED = 15;
/**
 * 頂層的 Property/Key 一定是物件字面量的鍵（比如呼叫引數裡的 `{ target: ..., depth: ... }`），
 * 不是宣告，報出來只會是一串 0 引用的噪聲。
 */
const NOISE_KINDS = new Set([7, 20]);

const git = (root, args) => {
    try {
        return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 32 << 20 });
    } catch {
        return '';
    }
};

/** 從 `--unified=0` 的 diff 裡摳出每個檔案在新版本中被改動的行號區間。 */
function parseDiff(diff) {
    const perFile = new Map();
    let current = null;
    for (const line of diff.split('\n')) {
        if (line.startsWith('+++ ')) {
            const target = line.slice(4).trim();
            // 靠 --no-prefix 拿到乾淨路徑：儲存庫可能開了 diff.mnemonicPrefix，
            // 那樣字首是 w/ i/ c/ 而不是 b/，寫死剝 b/ 會得到錯的路徑。
            current = target === '/dev/null' ? null : target;
            if (current && !perFile.has(current)) perFile.set(current, []);
            continue;
        }
        if (!current || !line.startsWith('@@')) continue;
        const match = /@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
        if (!match) continue;
        const start = Number(match[1]);
        const count = match[2] === undefined ? 1 : Number(match[2]);
        if (count > 0) perFile.get(current).push([start, start + count - 1]);
    }
    return perFile;
}

export default {
    name: 'change_context',
    description:
        '總結當前 git 改動碰到了哪些符號，以及每個符號被誰引用。'
        + 'review 自己或別人的改動、判斷這次改動的波及範圍時用它，不用手動讀 diff 再逐個查引用。',
    inputSchema: {
        type: 'object',
        properties: {
            base: { type: 'string', description: '對比基線，如 main 或某個 commit。省略則看工作區相對 HEAD 的改動。' },
        },
    },
    async run({ client, root }, { base } = {}) {
        let diff = base
            ? git(root, ['diff', '--unified=0', '--no-color', '--no-prefix', `${base}...HEAD`])
            : git(root, ['diff', '--unified=0', '--no-color', '--no-prefix', 'HEAD']);
        let scope = base ? `${base}...HEAD` : '工作區 vs HEAD';

        if (!diff.trim() && !base) {
            diff = git(root, ['diff', '--unified=0', '--no-color', '--no-prefix', 'HEAD~1', 'HEAD']);
            scope = 'HEAD~1..HEAD（工作區沒有改動，退回看上一個 commit）';
        }
        if (!diff.trim()) return `${scope}：沒有改動。`;

        const perFile = parseDiff(diff);
        const out = [`改動範圍: ${scope}`, `涉及文件: ${perFile.size}`];
        const touched = [];
        let probed = 0;

        for (const [rel, ranges] of [...perFile].slice(0, MAX_FILES)) {
            if (!SOURCE_EXT.test(rel)) {
                out.push('', `${rel}  (非原始碼，跳過符號分析)`);
                continue;
            }
            let symbols;
            try {
                ({ symbols } = await outlineOf(client, rel));
            } catch {
                out.push('', `${rel}  (讀不到，可能已刪除)`);
                continue;
            }

            // 頂層符號的 range 覆蓋到任何一個改動區間，就算這次改到了它。
            const hit = symbols.filter(node =>
                !NOISE_KINDS.has(node.kind)
                && ranges.some(([from, to]) =>
                    toDisplayLine(node.range.start.line) <= to && toDisplayLine(node.range.end.line) >= from));

            out.push('', `${rel}  (${ranges.length} 處改動)`);
            if (hit.length === 0) {
                out.push('  改動不在任何頂層符號內（import、常量或檔案級程式碼）');
                continue;
            }

            for (const node of hit) {
                touched.push(rel);
                if (probed >= MAX_SYMBOLS_PROBED) {
                    out.push(`  ${node.name}  (已達引用探測上限，未統計)`);
                    continue;
                }
                probed++;
                const uri = await client.ensureOpen(rel);
                const refs = (await client.request('textDocument/references', {
                    textDocument: { uri },
                    position: (node.selectionRange ?? node.range).start,
                    context: { includeDeclaration: false },
                }).catch(() => null)) ?? [];
                const files = new Set(refs.map(ref => client.relFor(ref.uri)));
                const areas = [...new Set([...files].map(areaOf))].join(', ');
                out.push(`  ${node.name}  被 ${refs.length} 處引用，分布在 ${files.size} 個檔案${areas ? ` (${areas})` : ''}`);
            }
        }

        if (perFile.size > MAX_FILES) out.push('', `… 還有 ${perFile.size - MAX_FILES} 個檔案未展開`);
        out.push('', `提示: 想看某個符號的完整影響面用 impact，看具體引用位置用 references。`);
        return out.join('\n');
    },
};
