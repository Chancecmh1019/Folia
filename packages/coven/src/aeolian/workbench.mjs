import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { git, tryGit } from '../common.mjs';
import { verifyTask } from '../verify.mjs';
// packages/coven/src/aeolian/workbench.mjs
// 實現和 PR 評審要的本地 git 操作：每個條目一個 worktree（<workspace>/issue-<號>、pr-<號>），裝依賴、提交、跑確定性驗收、推送。
// 全是確定性的程式碼，代理不碰：generator 只改檔案，提交和推送在這裡用維護者本機的 git 做。守護程序經它操作，測試換成假的。


/**
 * @param {{ host: { root: string, config: any, adapter: any }, aeolian: any, log?: (line: string) => void }} options
 */
export function createWorkbench({ host, aeolian, log = () => {} }) {
    const { root, config, adapter } = host;
    const baseBranch = config.baseBranch ?? 'main';
    const signCommits = Boolean(config.git?.signCommits);
    const dirOf = item => path.resolve(root, aeolian.workspace, `${item.kind}-${item.number}`);
    const branchOf = item => `aeolian/${item.kind}-${item.number}`;

    const fetch = (...refspecs) => {
        const result = tryGit(root, ['fetch', '--force', 'origin', ...refspecs]);
        if (!result.ok) throw new Error(`git fetch 失败：${result.output.slice(0, 300)}`);
    };

    const head = dir => git(dir, ['rev-parse', 'HEAD']).trim();

    /** worktree 在不在；不在就從 ref 建一個（分離頭）。 */
    function ensureDir(dir, ref) {
        if (fs.existsSync(path.join(dir, '.git'))) return;
        fs.mkdirSync(path.dirname(dir), { recursive: true });
        git(root, ['worktree', 'add', '--detach', '--force', dir, ref]);
    }

    /** 回到某個提交、切到本地分支，丟掉沒提交的改動和未跟蹤的檔案（node_modules 這類忽略的檔案留著）。 */
    function checkout(dir, branch, ref) {
        git(dir, ['checkout', '--force', '-B', branch, ref]);
        git(dir, ['clean', '-fd']);
    }

    /**
     * 裝依賴：鎖檔案沒變、node_modules 還在就不重灌。標記放在 worktree 旁邊（<workspace>/.issue-7.setup），
     * 不放進 worktree：不然沒忽略 node_modules 的儲存庫裡它會被 git add -A 提交上去。
     */
    function setup(dir) {
        const lock = path.join(dir, 'package-lock.json');
        const hash = fs.existsSync(lock) ? crypto.createHash('sha256').update(fs.readFileSync(lock)).digest('hex') : 'none';
        const mark = path.join(path.dirname(dir), `.${path.basename(dir)}.setup`);
        const installed = !fs.existsSync(path.join(dir, 'package.json')) || fs.existsSync(path.join(dir, 'node_modules'));
        if (installed && fs.existsSync(mark) && fs.readFileSync(mark, 'utf8') === hash) return;
        log(`装依赖：${dir}`);
        adapter.worktree.setup?.({ root, worktree: dir, flags: {} });
        fs.writeFileSync(mark, hash);
    }

    return {
        dirOf,
        branchOf,

        /**
         * issue 這條路：第一輪從 origin/<base> 新開分支，之後的輪次接著上一輪的提交（只丟掉沒提交的東西）。
         * @returns {{ dir: string, base: string, start: string }}
         */
        prepareIssue(item, { fresh }) {
            fetch(baseBranch);
            const dir = dirOf(item);
            ensureDir(dir, `origin/${baseBranch}`);
            if (fresh) checkout(dir, branchOf(item), `origin/${baseBranch}`);
            else {
                git(dir, ['reset', '--hard']);
                git(dir, ['clean', '-fd']);
            }
            setup(dir);
            return { dir, base: `origin/${baseBranch}`, start: head(dir) };
        },

        /**
         * PR 這條路：取 PR 的頭（refs/aeolian/pr-<號>），檢出到 sha（必須是 PR 現在的頭，或者之前推上去的那個）。
         * install 為 false 時（screen）用另一個從來不裝依賴的目錄（<workspace>/pr-<號>-screen）：clean -fd 不清忽略的檔案，
         * 評審用的目錄裡還留著上一輪裝好的 node_modules。fresh 為 false 時接著本地分支上一輪的提交。
         * @returns {{ dir: string, base: string, start: string }}
         */
        preparePr(item, pull, { sha, install, fresh = true }) {
            fetch(`pull/${pull.number}/head:refs/aeolian/pr-${pull.number}`, pull.base);
            const dir = install ? dirOf(item) : `${dirOf(item)}-screen`;
            ensureDir(dir, sha);
            // screen 的目錄用分離頭：同一個分支不能同時在兩個 worktree 裡檢出（評審的目錄佔著 aeolian/pr-<號>）
            if (!install) {
                git(dir, ['checkout', '--detach', '--force', sha]);
                git(dir, ['clean', '-fd']);
            } else if (fresh) checkout(dir, branchOf(item), sha);
            else {
                git(dir, ['reset', '--hard']);
                git(dir, ['clean', '-fd']);
            }
            if (install) setup(dir);
            return { dir, base: `origin/${pull.base}`, start: head(dir) };
        },

        /** 和基點比改到的檔案（改名的新舊路徑都算）。 */
        changedFiles(dir, base) {
            const mergeBase = git(dir, ['merge-base', base, 'HEAD']).trim();
            // -z：路徑原樣輸出（不然帶引號、反斜槓、換行的檔名會被加引號轉義，按路徑的規則就對不上）
            const parts = git(dir, ['diff', '-z', '--name-status', '-M', mergeBase, 'HEAD']).split('\0').filter(Boolean);
            const files = [];
            for (let index = 0; index < parts.length;) {
                const status = parts[index++];
                const count = /^[RC]/.test(status) ? 2 : 1;
                files.push(...parts.slice(index, index + count));
                index += count;
            }
            return [...new Set(files)];
        },

        /** 儲存庫根目錄下的條目（目錄以 / 結尾）：PR 評審的契約不限路徑。 */
        topLevel(dir) {
            return git(dir, ['ls-tree', 'HEAD']).split('\n').filter(Boolean).map(line => {
                const [meta, name] = line.split('\t');
                return meta.split(' ')[1] === 'tree' ? `${name}/` : name;
            });
        },

        /**
         * generator 留下的改動提交成一個提交，返回新的頭。它自己提交了（不該，但不算錯）就用它的；什麼都沒改就報錯。
         * @param {string} start generator 開工時的頭
         */
        commit(dir, message, start) {
            if (!git(dir, ['status', '--porcelain']).trim()) {
                if (head(dir) !== start) return head(dir);
                throw new Error('generator 没有改任何文件');
            }
            git(dir, ['add', '-A']);
            git(dir, ['-c', `commit.gpgsign=${signCommits}`, 'commit', '-q', '-m', message]);
            return head(dir);
        },

        head,

        /** 回到某個提交（evaluator、reviewer 可以改檔案做實驗，做完丟掉）。 */
        resetTo(dir, sha) {
            git(dir, ['reset', '--hard', sha]);
            git(dir, ['clean', '-fd']);
        },

        /** 確定性驗收（Coven 的 verify）：契約是這次觸發裡 planner 給的，就當批准過。 */
        verify(item, { dir, base, contract }) {
            return verifyTask(host, { taskId: item.key, worktree: dir, base, contract, approved: { contract } });
        },

        /**
         * 推送。issue 這條路推到本儲存庫的 aeolian/issue-<號>：遠端已經是 sha 就不再推；遠端有提交、又不是 Aeolian 上次推的
         * （expected，跨觸發記在賬本里）就不覆蓋，拋 code 為 D855 的錯；
         * PR 這條路推回 PR 的分支（fork 的推到 fork），不強推。推的是 sha（verify 通過的那個提交），不是工作區現在的頭。
         * @returns {string} 推上去的提交
         */
        push(item, { dir, sha, pull = null, expected = null }) {
            if (!pull) {
                const branch = branchOf(item);
                const remote = git(root, ['ls-remote', 'origin', `refs/heads/${branch}`]).split('\t')[0].trim();
                if (remote === sha) return sha;
                if (remote && remote !== expected) {
                    throw Object.assign(new Error(`${branch} 上有别人推的提交（${remote.slice(0, 7)}），不覆盖`), { code: 'D855' });
                }
                git(dir, ['push', `--force-with-lease=refs/heads/${branch}:${remote}`, 'origin', `${sha}:refs/heads/${branch}`]);
                return sha;
            }
            const origin = git(root, ['remote', 'get-url', 'origin']).trim();
            const url = pull.crossRepo
                ? (/^git@|^ssh:/.test(origin) ? `git@github.com:${pull.headRepo}.git` : `https://github.com/${pull.headRepo}.git`)
                : 'origin';
            git(dir, ['push', url, `${sha}:refs/heads/${pull.headRef}`]);
            return sha;
        },
    };
}
