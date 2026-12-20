// dev/dedicatus/diff.mjs
// 解析 `git diff -U0 -M`（固定 a/ b/ 字首、不轉義路徑）的輸出，給 Dedicatus 的幾處用：
// `@note` 檢查（D506）看刪掉的行，ESLint 結果按改動的行過濾，基線和抑制按改名遷移。
// 檔案頭只在 `diff --git` 和第一個 `@@` 之間認：內容裡以 `-- ` 開頭的行刪掉後會變成 `--- …`，不能當成檔案頭。

/**
 * @typedef {{ oldPath: string | null, newPath: string | null,
 *   removed: { oldLine: number, newLine: number, text: string }[],
 *   added: { newLine: number, text: string }[] }} FileDiff
 */

/** @param {string} text @returns {FileDiff[]} */
export function parseDiff(text) {
    const files = [];
    let current = null;
    let inHeader = false;
    let oldLine = 0;
    let newLine = 0;
    for (const raw of text.split('\n')) {
        if (raw.startsWith('diff --git ')) {
            const names = /^diff --git a\/(.+) b\/(.+)$/.exec(raw);
            current = { oldPath: names?.[1] ?? null, newPath: names?.[2] ?? null, removed: [], added: [] };
            files.push(current);
            inHeader = true;
            continue;
        }
        if (!current) continue;
        if (inHeader) {
            if (raw.startsWith('rename from ')) current.oldPath = raw.slice('rename from '.length);
            else if (raw.startsWith('rename to ')) current.newPath = raw.slice('rename to '.length);
            else if (raw.startsWith('new file mode')) current.oldPath = null;
            else if (raw.startsWith('deleted file mode')) current.newPath = null;
            else if (raw.startsWith('--- ')) current.oldPath = raw === '--- /dev/null' ? null : raw.slice(4).replace(/^a\//, '');
            else if (raw.startsWith('+++ ')) current.newPath = raw === '+++ /dev/null' ? null : raw.slice(4).replace(/^b\//, '');
        }
        const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
        if (hunk) {
            inHeader = false;
            oldLine = Number(hunk[1]);
            newLine = Number(hunk[2]);
            continue;
        }
        if (inHeader) continue;
        if (raw.startsWith('-')) {
            current.removed.push({ oldLine, newLine, text: raw.slice(1) });
            oldLine += 1;
        } else if (raw.startsWith('+')) {
            current.added.push({ newLine, text: raw.slice(1) });
            newLine += 1;
        }
    }
    return files;
}

/**
 * 還沒 `git add` 的新檔案寫成和 parseDiff 一樣的結構：整個檔案都是新加的行。
 * 檔案已經在 diff 裡（例如 add 之後又刪了索引裡的記錄）就不重複加。
 * @param {FileDiff[]} files parseDiff 的結果
 * @param {{ file: string, text: string }[]} untracked git.mjs 的 untrackedFiles
 * @returns {FileDiff[]}
 */
export function withUntracked(files, untracked) {
    const known = new Set(files.map(file => file.newPath).filter(Boolean));
    const added = untracked.filter(({ file }) => !known.has(file)).map(({ file, text }) => {
        const lines = text.split('\n');
        if (lines.at(-1) === '') lines.pop();
        return { oldPath: null, newPath: file, removed: [], added: lines.map((line, index) => ({ newLine: index + 1, text: line })) };
    });
    return [...files, ...added];
}

/** 改動後的檔案 → 新增或改寫過的行號。 */
export function changedLines(files) {
    const lines = new Map();
    for (const file of files) {
        if (!file.newPath) continue;
        const set = lines.get(file.newPath) ?? new Set();
        for (const entry of file.added) set.add(entry.newLine);
        lines.set(file.newPath, set);
    }
    return lines;
}

/** 太短的行（`}`、`return null;` 這類）到處都有，不拿來判斷“挪動”。 */
const MOVE_MIN_LENGTH = 12;
/**
 * 一段挪過來的程式碼至少要有這麼多行配得上。單獨一行配上多半是巧合（`<AnimatePresence>`、`} catch (error) {`），
 * 不算挪動：否則全新的檔案會被要求跑 --adopt-moved，落在這些行上的問題也會漏掉。只有兩行的一段，還要求刪掉的那邊
 * 也是同一個檔案裡隔得一樣遠的兩行（挪了一個兩行的小函式），兩行各自在別處被刪過的巧合不算。
 * 代價：挪的時候每隔一行就改一行、或者只挪了一行長程式碼的，不算挪動，那幾行上的舊違規要當成新寫的處理。
 */
const MOVE_MIN_RUN = 2;

/**
 * 挪過來的行：新增的行裡，和別處刪掉的行（任何檔案）去掉首尾空白後一模一樣的，按出現次數一對一配對；
 * 只有連成一段的才算（相鄰的新增行裡至少 MOVE_MIN_RUN 行配得上，中間的短行和空行不打斷這一段）。
 * 湊不成一段的配對把額度還回去，免得一行巧合佔掉別處真正挪過來的那一行。
 * 拆檔案、調整順序時搬過去的舊程式碼靠它和真正新寫的程式碼分開。
 * @returns {Map<string, Set<number>>} 改動後的檔案 → 挪過來的行號
 */
export function movedLines(files) {
    const removedCounts = new Map();
    /** 刪掉的行在哪兒：兩行的一段要核對刪掉的那邊是不是也挨在一起。 */
    const removedAt = new Map();
    for (const file of files) {
        for (const entry of file.removed) {
            const text = entry.text.trim();
            if (text.length < MOVE_MIN_LENGTH) continue;
            removedCounts.set(text, (removedCounts.get(text) ?? 0) + 1);
            if (!removedAt.has(text)) removedAt.set(text, []);
            removedAt.get(text).push({ file: file.oldPath ?? file.newPath, line: entry.oldLine });
        }
    }
    /** 兩行在刪掉的那邊也是同一個檔案裡、隔得一樣遠的兩行。 */
    const removedTogether = (first, second) => (removedAt.get(first.text) ?? []).some(a => (removedAt.get(second.text) ?? [])
        .some(b => a.file === b.file && b.line - a.line === second.line - first.line));
    const moved = new Map();
    for (const file of files) {
        if (!file.newPath) continue;
        const entries = [...file.added].sort((a, b) => a.newLine - b.newLine);
        /** @type {{ line: number, text: string }[]} */
        let run = [];
        let previousLine = null;
        const closeRun = () => {
            if (run.length > MOVE_MIN_RUN || (run.length === MOVE_MIN_RUN && removedTogether(run[0], run[1]))) {
                if (!moved.has(file.newPath)) moved.set(file.newPath, new Set());
                for (const { line } of run) moved.get(file.newPath).add(line);
            } else {
                for (const { text } of run) removedCounts.set(text, (removedCounts.get(text) ?? 0) + 1);
            }
            run = [];
        };
        for (const entry of entries) {
            if (previousLine !== null && entry.newLine !== previousLine + 1) closeRun();
            previousLine = entry.newLine;
            const text = entry.text.trim();
            if (text.length < MOVE_MIN_LENGTH) continue;
            const left = removedCounts.get(text) ?? 0;
            if (left === 0) {
                closeRun();
                continue;
            }
            removedCounts.set(text, left - 1);
            run.push({ line: entry.newLine, text });
        }
        closeRun();
    }
    return moved;
}

/** 真正新寫或改寫的行：改動的行去掉挪過來的。 */
export function writtenLines(files) {
    const changed = changedLines(files);
    const moved = movedLines(files);
    for (const [file, lines] of moved) {
        const set = changed.get(file);
        if (!set) continue;
        for (const line of lines) set.delete(line);
    }
    return changed;
}

/** 這次新建的檔案（改名的目標不算）。 */
export function addedFiles(files) {
    return new Set(files.filter(file => !file.oldPath && file.newPath).map(file => file.newPath));
}

/** 改名：舊路徑 → 新路徑（只算兩頭都在的；新建和刪除不算）。 */
export function renames(files) {
    const map = new Map();
    for (const file of files) {
        if (file.oldPath && file.newPath && file.oldPath !== file.newPath) map.set(file.oldPath, file.newPath);
    }
    return map;
}
