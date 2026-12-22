// dev/dedicatus/checks/notes.mjs
// D506：`@note` 註釋被刪除、改寫或翻譯。docs/repository-layout.md 規定沒有明確指令不能動 `@note`，這裡拿 diff 機器核對。
// 保護的是整條註釋：`@note` 那一行，加上緊跟著的註釋續行（多行說明、水印下面配套的那行）。
// 字串和文件裡提到這個詞不算。只是挪了位置（同一行原樣出現在新增的行裡，哪個檔案都算，按出現次數配對）不報。
// 得到明確指令的改動登記在 `dev/dedicatus/noteApprovals.json`：只認這次 diff 新加的條目（和基點上的表比），
// 一條只放行它點名的那個檔案；合進 main 以後它就成了基點上的舊條目，不再放行以後的改動。

const NOTE_COMMENT = /^\s*(?:\/\/+|\/\*+|\*+|#+)\s*@note\b/;
const COMMENT_LINE = /^\s*(?:\/\/|\/\*|\*|#)/;

/** 一行是不是 `@note` 註釋的開頭。 */
export const isNoteComment = text => NOTE_COMMENT.test(text);

/**
 * 一個檔案裡屬於 `@note` 註釋的行號（從 1 起）：`@note` 那行，以及緊跟著的、不空的註釋行。
 * @param {string} text
 * @returns {Set<number>}
 */
export function noteBlockLines(text) {
    const lines = new Set();
    let inBlock = false;
    text.split('\n').forEach((line, index) => {
        if (isNoteComment(line)) inBlock = true;
        else if (!inBlock || !COMMENT_LINE.test(line) || line.trim() === '') inBlock = false;
        if (inBlock) lines.add(index + 1);
    });
    return lines;
}

/**
 * 被刪掉、且沒有原樣出現在新增行裡的 `@note` 註釋行（含續行）。
 * @param {import('../diff.mjs').FileDiff[]} files parseDiff 的結果
 * @param {(oldPath: string) => string | null} readOld 改動前的檔案內容（用來認出續行）；讀不到就只認 `@note` 那一行
 * @returns {{ file: string, line: number | null, text: string }[]} file、line 儘量給改動後的位置（註解要落在 PR 的新程式碼上）
 */
export function findNoteChanges(files, readOld = () => null) {
    const addedCounts = new Map();
    for (const file of files) {
        for (const entry of file.added) {
            const text = entry.text.trim();
            addedCounts.set(text, (addedCounts.get(text) ?? 0) + 1);
        }
    }
    const changes = [];
    for (const file of files) {
        if (file.removed.length === 0) continue;
        const old = file.oldPath ? readOld(file.oldPath) : null;
        const blocks = old === null ? null : noteBlockLines(old);
        for (const entry of file.removed) {
            const protectedLine = isNoteComment(entry.text) || Boolean(blocks?.has(entry.oldLine));
            if (!protectedLine) continue;
            const text = entry.text.trim();
            const left = addedCounts.get(text) ?? 0;
            if (left > 0) {
                addedCounts.set(text, left - 1);
                continue;
            }
            changes.push(file.newPath
                ? { file: file.newPath, line: entry.newLine, text }
                : { file: file.oldPath ?? '', line: null, text });
        }
    }
    return changes;
}

/** 記錄 `@note` 改動得到明確指令的登記表（儲存庫根目錄起的路徑）。 */
export const NOTE_APPROVALS_FILE = 'dev/dedicatus/noteApprovals.json';

/** 登記表的條目；文本讀不出或格式不對時拋錯。缺檔案（null）當成空表。 */
function parseApprovals(text) {
    if (text === null) return [];
    const data = JSON.parse(text);
    if (!Array.isArray(data?.approvals)) throw new Error('頂層要是 { "approvals": [...] }');
    return data.approvals;
}

const approvalKey = entry => JSON.stringify([entry?.file, entry?.reason, entry?.approvedBy]);

/**
 * 這次 diff 新加的批准：當前登記表裡有、基點上的登記表裡沒有的條目（改過任何欄位的舊條目也算新加的）。
 * 每條要寫 `file`（改動後的路徑，刪掉的檔案寫原路徑）、`reason`（改了什麼）、`approvedBy`（誰、在哪裡給的指令，如 PR 或 issue 連結），缺一項報問題、不放行。
 * @param {string | null} currentText 當前（工作區）的登記表
 * @param {string | null} baseText 基點上的登記表
 * @returns {{ files: Set<string>, problems: string[] }}
 */
export function newNoteApprovals(currentText, baseText) {
    let current;
    let base;
    try {
        current = parseApprovals(currentText);
    } catch (error) {
        return { files: new Set(), problems: [`讀不出登記表：${error?.message ?? error}`] };
    }
    try {
        base = parseApprovals(baseText);
    } catch {
        // 基點上的表壞了就分不出哪些是新加的：一條都不放行，免得舊條目全被當成新的
        return { files: new Set(), problems: [] };
    }
    const old = new Set(base.map(approvalKey));
    const files = new Set();
    const problems = [];
    for (const entry of current) {
        if (old.has(approvalKey(entry))) continue;
        const missing = ['file', 'reason', 'approvedBy'].filter(field => typeof entry?.[field] !== 'string' || entry[field].trim() === '');
        if (missing.length > 0) {
            problems.push(`條目缺少 ${missing.join('、')}：${JSON.stringify(entry)}`);
            continue;
        }
        files.add(entry.file.trim());
    }
    return { files, problems };
}

/**
 * D506 的結果。approvals 是 newNoteApprovals 的結果：點名的檔案裡的改動不報，登記表本身的問題報在登記表上。
 * @param {import('../diff.mjs').FileDiff[]} files
 * @param {(oldPath: string) => string | null} readOld
 * @param {{ files: Set<string>, problems: string[] }} [approvals]
 */
export function checkNotes(files, readOld, approvals = { files: new Set(), problems: [] }) {
    const findings = approvals.problems.map(problem => ({
        code: 'D506',
        file: NOTE_APPROVALS_FILE,
        message: `@note 改動登記表有問題，沒有放行：${problem}`,
        key: `D506:${NOTE_APPROVALS_FILE}:${problem}`,
    }));
    // findNoteChanges 給的 file 是改動後的路徑，刪掉的檔案是原路徑，和登記表的寫法一致
    return [...findings, ...findNoteChanges(files, readOld).filter(entry => !approvals.files.has(entry.file)).map(entry => ({
        code: 'D506',
        file: entry.file,
        ...(entry.line ? { line: entry.line } : {}),
        message: `@note 註釋被刪除或改寫：${entry.text.length > 80 ? `${entry.text.slice(0, 80)}…` : entry.text}`,
        key: `D506:${entry.file}:${entry.text}`,
    }))];
}
