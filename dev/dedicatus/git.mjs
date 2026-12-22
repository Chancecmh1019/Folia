import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// dev/dedicatus/git.mjs
// Dedicatus 用到的幾個 git 讀操作：取某個版本的檔案、算比較基點、取 diff。只讀，不改儲存庫。

const git = (root, args) => execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
});

/** `ref:path` 的內容；那個版本里沒有這個檔案返回 null。ref 本身必須存在（由 resolveBase 保證）。 */
export function showAt(root, ref, file) {
    try {
        return git(root, ['show', `${ref}:${file}`]);
    } catch {
        return null;
    }
}

/**
 * 比較基點。ref 不存在直接拋錯（報 D004），免得淺克隆缺了基點時 D001 悄悄跳過。
 * 本機有完整歷史時取和 HEAD 的 merge-base，只看這條分支自己的改動；
 * CI 裡是淺克隆、算不出 merge-base，就直接用給的 ref（CI 傳的是 PR 合併提交的第一個父提交，本來就是基點）。
 */
export function resolveBase(root, ref) {
    try {
        git(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
    } catch {
        throw new Error(`找不到比較基點 ${ref}（淺克隆的話要多取一層歷史，本機先 git fetch）`);
    }
    try {
        return git(root, ['merge-base', ref, 'HEAD']).trim();
    } catch {
        return ref;
    }
}

/** 這個 ref 在本機存不存在（不拋錯）。 */
export function hasRef(root, ref) {
    try {
        git(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
        return true;
    } catch {
        return false;
    }
}

/**
 * 把某個版本的幾個目錄解到臨時目錄裡（git archive + tar），給“目標分支上本來就有哪些問題”用。
 * 只取程式碼目錄，約 50MB；用完呼叫返回的 cleanup。
 * @returns {{ dir: string, cleanup: () => void }}
 */
export function extractTree(root, ref, pathspecs) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dedicatus-base-'));
    const archive = path.join(dir, '..', `${path.basename(dir)}.tar`);
    const cleanup = () => {
        fs.rmSync(dir, { recursive: true, force: true });
        fs.rmSync(archive, { force: true });
    };
    try {
        const present = pathspecs.filter(spec => {
            try {
                git(root, ['cat-file', '-e', `${ref}:${spec}`]);
                return true;
            } catch {
                return false;
            }
        });
        git(root, ['archive', '--format=tar', '-o', archive, ref, '--', ...present]);
        // 用相對路徑：Windows 上的 GNU tar 會把 `C:\...` 當成遠端主機名。
        execFileSync('tar', ['-xf', `../${path.basename(archive)}`], { cwd: dir, stdio: 'ignore' });
        return { dir, cleanup };
    } catch (error) {
        cleanup();
        throw new Error(`解不開比較基點 ${ref} 的程式碼：${error?.message ?? error}`, { cause: error });
    }
}

/**
 * 基點到工作區（含未提交的改動）的 diff：零上下文、識別改名、固定 a/ b/ 字首（不受使用者 diff 配置影響）。
 * 不含還沒 `git add` 的新檔案，它們由 untrackedFiles + diff.mjs 的 addedFileDiff 補上。
 */
export function diffFrom(root, base) {
    return git(root, ['diff', '-U0', '-M', '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/', base]);
}

/** 文本檔案最大讀多少：再大的多半是生成的資料，不當成這次寫的程式碼。 */
const MAX_UNTRACKED_BYTES = 2 * 1024 * 1024;

/**
 * 還沒 `git add` 的新檔案（遵守 .gitignore），連同內容。代理和人常在 add 之前就跑檢查，
 * 漏了它們的話新檔案裡的問題一條都不報（2026-11-08 雲端實測）。目錄（巢狀的儲存庫）、二進位制和太大的檔案跳過。
 * @returns {{ file: string, text: string }[]}
 */
export function untrackedFiles(root) {
    const listed = git(root, ['ls-files', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean);
    const files = [];
    for (const file of listed) {
        if (file.endsWith('/')) continue;
        const full = path.join(root, file);
        let stat;
        try {
            stat = fs.statSync(full);
        } catch {
            continue;
        }
        if (!stat.isFile() || stat.size > MAX_UNTRACKED_BYTES) continue;
        const bytes = fs.readFileSync(full);
        if (bytes.subarray(0, 8000).includes(0)) continue;
        files.push({ file, text: bytes.toString('utf8') });
    }
    return files;
}
