import fs from 'node:fs';
import path from 'node:path';
// dev/dedicatus/ipc/scanIpc.mjs
// 讀出主程序註冊的 IPC 通道和 preload 呼叫的通道（零依賴，按文本掃描）。D605（通道的信任級別與來源校驗）和
// D606（preload 與主程序對得上）的契約測試用它。只認字串字面量的通道名；迴圈裡拼出來的（hifiIpc、modSystem）認不出。

const listCjs = (root, dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(entry => {
    const relative = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : listCjs(root, relative);
    return entry.name.endsWith('.cjs') ? [relative] : [];
});

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

/**
 * 收 `event` 的守衛開頭，前面允許有註釋：第一條語句是 `if (!isX(event))` / `if (!isX(event.sender))`
 * （前面可以用 `||` 連著別的條件，比如只在某個平臺上開放：`if (process.platform !== 'win32' || !isX(event.sender))`；
 * `&&` 連著的不算，那樣只在條件成立時才校驗），或者 `assertX(event)`。
 */
const GUARD_FIRST_STATEMENT = /^(?:async\s+)?(?:function\s*\w*\s*)?\(?\s*(?:event|_event|e)\b[^{]*\{\s*(?:\/\/[^\n]*\n\s*)*(?:if\s*\(\s*(?:[^{&]*?\|\|\s*)?!\s*is\w+\(\s*(?:event|e)(?:\.sender)?\s*\)|assert\w*\(\s*(?:event|e)\s*\))/;
/** 表示式體直接按來源二選一：`(event) => (isX(event.sender) ? 真的值 : 受限的值)`。 */
const GUARD_TERNARY = /^(?:async\s+)?\(?\s*(?:event|e)\s*\)?\s*=>\s*\(?\s*is\w+\(\s*(?:event|e)(?:\.sender)?\s*\)\s*\?/;

/**
 * 校驗來源的處理函式工廠：名字 → 定義它的檔案、它交給 isTrusted 的是什麼（event 還是 webContents）、
 * 工廠本身校驗來源的那一句。契約測試讀這些檔案，確認工廠還在校驗。
 * @type {Record<string, { file: string, trustedTakes: 'event' | 'webContents', check: RegExp }>}
 */
export const GUARD_FACTORIES = {
    createSenderGuardedHandler: { file: 'electron/ipcAccessGuard.cjs', trustedTakes: 'event', check: /if \(!isTrusted\(event\)\)/ },
};

const FACTORY_NAMES = Object.keys(GUARD_FACTORIES).join('|');
/** 同一檔案裡直接交回守衛工廠結果的本地包裝：`const guarded = (…) => createSenderGuardedHandler(`、`function guarded(…) { return createSenderGuardedHandler(`。 */
const LOCAL_WRAPPERS = new RegExp(String.raw`(?:\b(?:const|let)\s+(\w+)\s*=\s*(?:\([^)]*\)|\w+)\s*=>\s*\(?\s*|\bfunction\s+(\w+)\s*\([^)]*\)\s*\{\s*return\s+)(${FACTORY_NAMES})\(`, 'g');
/** 交給工廠的判斷函式：只認 `isTrusted: isX` 這種直接給名字的；寫成箭頭函式的自己決定交什麼，不追究（null）。 */
const trustedCheckOf = text => /isTrusted:\s*([\w.]+)\b(?!\s*\()/.exec(text)?.[1] ?? null;

/**
 * 本檔案裡守衛工廠的本地包裝（#654：同一組通道共用一個 `guarded(channel, handler)`）：包裝名 → 工廠、交給工廠的判斷函式。
 * @returns {Map<string, { factory: string, isTrusted: string | null }>}
 */
const localWrappers = text => {
    const wrappers = new Map();
    for (const match of text.matchAll(LOCAL_WRAPPERS)) {
        const body = text.slice(match.index, match.index + match[0].length + 600);
        wrappers.set(match[1] ?? match[2], { factory: match[3], isTrusted: trustedCheckOf(body) });
    }
    return wrappers;
};

/**
 * 主程序註冊的通道。經本地包裝交給守衛工廠的，factory 記工廠、via 記包裝名。
 * @returns {{ file: string, line: number, channel: string, kind: string, guarded: boolean, factory: string | null, isTrusted: string | null, via?: string }[]}
 */
export function scanMainChannels(root) {
    const found = [];
    for (const file of listCjs(root, 'electron')) {
        if (file === 'electron/preload.cjs') continue;
        const text = fs.readFileSync(path.join(root, file), 'utf8');
        const wrappers = localWrappers(text);
        for (const match of text.matchAll(/ipcMain\.(handle|on|handleOnce|once)\(\s*(['"`])([^'"`]+)\2\s*,\s*/g)) {
            const rest = text.slice(match.index + match[0].length, match.index + match[0].length + 600);
            const direct = Object.keys(GUARD_FACTORIES).find(name => rest.startsWith(`${name}(`)) ?? null;
            const via = direct ? null : [...wrappers.keys()].find(name => rest.startsWith(`${name}(`)) ?? null;
            const factory = direct ?? (via ? wrappers.get(via).factory : null);
            found.push({
                file,
                line: lineOf(text, match.index),
                channel: match[3],
                kind: match[1],
                guarded: factory !== null || GUARD_FIRST_STATEMENT.test(rest) || GUARD_TERNARY.test(rest),
                factory,
                isTrusted: direct ? trustedCheckOf(rest) : via ? wrappers.get(via).isTrusted : null,
                ...(via ? { via } : {}),
            });
        }
    }
    return found;
}

/**
 * preload 呼叫的通道。
 * @returns {{ line: number, channel: string, kind: string }[]}
 */
export function scanPreloadChannels(root) {
    const text = fs.readFileSync(path.join(root, 'electron/preload.cjs'), 'utf8');
    return [...text.matchAll(/ipcRenderer\.(invoke|send|sendSync|on|once|removeListener|removeAllListeners)\(\s*(['"`])([^'"`]+)\2/g)]
        .map(match => ({ line: lineOf(text, match.index), channel: match[3], kind: match[1] }));
}
