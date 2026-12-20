import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
// dev/mcp/ts-code-map/files.mjs

/**
 * 列出儲存庫裡的檔案。
 *
 * 優先用 `git ls-files`（它天然尊重 .gitignore），但**不能依賴它**：在受限沙箱裡
 * spawn git 會直接 EPERM，之前 impact 和 dependency_graph 就是這麼整個掛掉的。
 * 拿不到就退回自己走檔案系統。
 */

const DENY = new Set([
    'node_modules', '.git', 'dist', 'dist-runtime', 'release', 'build-output',
    'dev-dist', 'test-results', 'coverage', '.next', '.vite', 'out', '__pycache__',
]);

let cached = null;

function walk(root) {
    const found = [];
    const stack = [''];
    while (stack.length > 0) {
        const rel = stack.pop();
        let entries;
        try {
            entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true });
        } catch {
            continue;
        }
        for (const entry of entries) {
            if (entry.name.startsWith('.') && entry.name !== '.github') continue;
            if (DENY.has(entry.name)) continue;
            const childRel = rel ? `${rel}/${entry.name}` : entry.name;
            if (entry.isDirectory()) stack.push(childRel);
            else if (entry.isFile()) found.push(childRel);
        }
    }
    return found.sort();
}

/** 儲存庫全部檔案的相對路徑。結果按程序快取——單次工具呼叫裡會被問好幾遍。 */
export function listFiles(root) {
    if (cached && cached.root === root) return cached.files;

    let files;
    let source;
    try {
        // --others --exclude-standard 把「新建但還沒 git add」的檔案也算進來。
        // 只用 ls-files 的話，本地生成的地圖會漏掉新檔案，而 CI 的乾淨檢出裡沒有未跟蹤檔案，
        // 於是同一份程式碼在兩邊生成出不同的地圖，codemap:check 會莫名其妙地失敗。
        files = execFileSync(
            'git',
            ['ls-files', '--cached', '--others', '--exclude-standard'],
            { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20, timeout: 15_000, stdio: ['ignore', 'pipe', 'ignore'] },
        )
            .split('\n')
            .filter(Boolean);
        source = 'git';
        if (files.length === 0) throw new Error('git ls-files 返回空');
    } catch {
        files = walk(root);
        source = 'fs';
    }

    cached = { root, files, source };
    return files;
}

/** 上一次 listFiles 是走 git 還是退回了檔案系統，用於診斷。 */
export const lastListSource = () => cached?.source ?? 'none';

/** 清掉快取。改動檔案後想立刻反映時用。 */
export const resetFileCache = () => { cached = null; };

const TEXT_SCANNABLE = /\.(ts|tsx|js|jsx|mjs|cjs|snap)$/;

/**
 * 這個名字在每個原始檔裡的文本出現次數。
 *
 * 語義引用會被物件展開、props 透傳和區域性別名切斷，那部分只能靠文本補。
 * 排除 dev/mcp 自身，免得工具把自己的文件和程式碼算進影響面。
 */
export function textualHits(root, name) {
    const word = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g');
    const perFile = new Map();
    for (const rel of listFiles(root)) {
        if (!TEXT_SCANNABLE.test(rel) || rel.startsWith('dev/mcp/')) continue;
        let text;
        try { text = fs.readFileSync(path.join(root, rel), 'utf8'); } catch { continue; }
        if (!text.includes(name)) continue;
        const count = (text.match(word) ?? []).length;
        if (count > 0) perFile.set(rel, count);
    }
    return perFile;
}
