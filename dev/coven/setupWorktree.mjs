import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
// dev/coven/setupWorktree.mjs
// Folia 的工作 worktree 怎麼準備（Coven 適配層的 worktree.setup，generator 開工時跑 npm run coven:setup）。
// 先 npm ci --ignore-scripts；失敗、而且失敗的是下面登記過的“可能被擋的包”時，在 worktree 旁邊的臨時目錄裡
// 用去掉這些包的 package.json 和 lock 再裝一次，把 node_modules 挪進 worktree。worktree 裡跟蹤的檔案一個都不動，
// 少裝了什麼由 inspect 告訴 verify，寫進結果。2026-11-09 雲端幹跑（WoO 1）時 KuGouMusicApi 的 tarball 返回 403，
// generator 自己想了這個辦法；使用者定把它寫成固定的準備步驟，generator 不再各自想辦法。

/** 可能在某些環境裝不上、少了它也能做大部分驗證的包。 */
export const BLOCKABLE_PACKAGES = [
    { name: 'kugoumusicapi', why: '酷狗的 API 包，從 GitHub 下載 tarball，部分雲端環境會被擋（403）', affects: '涉及酷狗的單測和真跑' },
];

/**
 * 跑 npm。Windows 上 npm 是 .cmd，要經過 shell；引數都是這裡寫死的常量，拼成一條命令字串交給 shell
 * （陣列加 shell: true 會觸發 Node 的 DEP0190 警告：引數不轉義、直接拼接）。
 * @param {string} cwd
 * @param {string[]} args 只能是寫死的常量
 */
const NPM_TIMEOUT_MS = 20 * 60_000;
const npm = (cwd, args) => (process.platform === 'win32'
    ? spawnSync(`npm ${args.join(' ')}`, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: NPM_TIMEOUT_MS, shell: true })
    : spawnSync('npm', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: NPM_TIMEOUT_MS }));

const outputOf = result => `${result.stdout ?? ''}${result.stderr ?? ''}`;

/** 下載失敗的跡象。只有和登記過的包名或下載地址同時出現才算“被擋”：lock 對不上、檔案被佔用（EPERM）這類失敗不能悄悄跳過包。 */
const DOWNLOAD_FAILURE = /\b(?:403|e403|e404|etarget|econnreset|etimedout|enotfound|eai_again|econnrefused)\b|forbidden|tarball|fetch failed|unable to (?:access|get)/i;

/** 失敗輸出裡，哪些登記過的包下載失敗了（包名或它在 lock 裡的下載地址，加上下載失敗的跡象）。 */
export function blockedPackagesIn(output, lock) {
    const text = output.toLowerCase();
    if (!DOWNLOAD_FAILURE.test(output)) return [];
    return BLOCKABLE_PACKAGES.filter(entry => {
        const resolved = lock?.packages?.[`node_modules/${entry.name}`]?.resolved;
        return text.includes(entry.name) || (resolved && text.includes(resolved.toLowerCase()));
    });
}

/**
 * 去掉一些包以後的 package.json 和 lock（純函式，不改傳進來的物件）。
 * lock 裡刪掉這個包和它自己 node_modules 下的全部條目，以及根條目裡對它的依賴。
 */
export function withoutPackages(pkg, lock, names) {
    const nextPkg = structuredClone(pkg);
    const nextLock = structuredClone(lock);
    for (const name of names) {
        for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
            if (nextPkg[field]) delete nextPkg[field][name];
            if (nextLock.packages?.['']?.[field]) delete nextLock.packages[''][field][name];
        }
        for (const key of Object.keys(nextLock.packages ?? {})) {
            if (key === `node_modules/${name}` || key.startsWith(`node_modules/${name}/`)) delete nextLock.packages[key];
        }
    }
    return { pkg: nextPkg, lock: nextLock };
}

/**
 * 準備 worktree：裝依賴（必要時跳過被擋的包），要跑 ESLint 時再裝隔離環境。
 * @param {string} worktree
 * @param {{ lint?: boolean }} [options]
 */
export function setupWorktree(worktree, { lint = false } = {}) {
    console.log('npm ci --ignore-scripts …');
    const first = npm(worktree, ['ci', '--ignore-scripts', '--no-audit', '--no-fund']);
    if (first.status !== 0) {
        const lock = JSON.parse(fs.readFileSync(path.join(worktree, 'package-lock.json'), 'utf8'));
        const blocked = blockedPackagesIn(outputOf(first), lock);
        if (blocked.length === 0) throw new Error(`npm ci 失敗，而且不是登記過的被擋的包：\n${outputOf(first).split('\n').slice(-30).join('\n')}`);
        console.log(`裝不上 ${blocked.map(entry => entry.name).join('、')}（${blocked.map(entry => entry.why).join('；')}），去掉它們再裝一次。`);
        const pkg = JSON.parse(fs.readFileSync(path.join(worktree, 'package.json'), 'utf8'));
        const stripped = withoutPackages(pkg, lock, blocked.map(entry => entry.name));
        // 放在 worktree 旁邊（同一個盤，挪 node_modules 只是改名；也不會讓 worktree 多出未跟蹤的檔案）
        const temp = fs.mkdtempSync(path.join(path.dirname(worktree), `.coven-setup-${path.basename(worktree)}-`));
        try {
            fs.writeFileSync(path.join(temp, 'package.json'), `${JSON.stringify(stripped.pkg, null, 2)}\n`);
            fs.writeFileSync(path.join(temp, 'package-lock.json'), `${JSON.stringify(stripped.lock, null, 2)}\n`);
            // 專案的 npm 設定（registry、allow-remote 之類）要跟過去，兩次安裝的行為才一致
            if (fs.existsSync(path.join(worktree, '.npmrc'))) fs.copyFileSync(path.join(worktree, '.npmrc'), path.join(temp, '.npmrc'));
            const second = npm(temp, ['ci', '--ignore-scripts', '--no-audit', '--no-fund']);
            if (second.status !== 0) throw new Error(`去掉 ${blocked.map(entry => entry.name).join('、')} 以后 npm ci 還是失敗：\n${outputOf(second).split('\n').slice(-30).join('\n')}`);
            // 舊的 node_modules 先挪進臨時目錄留著，新的挪進去成功了再刪（worktree 和臨時目錄不在一個檔案系統上時 rename 會失敗）；
            // 備份在臨時目錄裡，finally 一起清掉，worktree 裡不會留下未跟蹤的目錄
            const target = path.join(worktree, 'node_modules');
            const backup = path.join(temp, 'node_modules.old');
            if (fs.existsSync(target)) fs.renameSync(target, backup);
            try {
                fs.renameSync(path.join(temp, 'node_modules'), target);
            } catch (error) {
                if (fs.existsSync(backup)) fs.renameSync(backup, target);
                throw new Error(`沒能把裝好的 node_modules 挪進 worktree：${error.message}`, { cause: error });
            }
            fs.rmSync(backup, { recursive: true, force: true });
        } finally {
            fs.rmSync(temp, { recursive: true, force: true });
        }
    }
    if (lint) {
        console.log('npm run lint:install …');
        const result = npm(worktree, ['run', 'lint:install']);
        if (result.status !== 0) throw new Error(`lint:install 失敗：\n${outputOf(result).split('\n').slice(-30).join('\n')}`);
    }
    console.log('worktree 準備好了。');
}

/** 少裝了哪些登記過的包（verify 寫進結果，evaluator 據此判斷某些失敗是不是環境造成的）。 */
export function missingPackageNotes(worktree) {
    const pkgFile = path.join(worktree, 'package.json');
    if (!fs.existsSync(pkgFile) || !fs.existsSync(path.join(worktree, 'node_modules'))) return [];
    const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
    const declared = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.optionalDependencies };
    return BLOCKABLE_PACKAGES
        .filter(entry => declared[entry.name] && !fs.existsSync(path.join(worktree, 'node_modules', entry.name)))
        .map(entry => `沒裝 ${entry.name}（${entry.why}）：${entry.affects}可能因此失敗，這類失敗不算這次改動的`);
}
