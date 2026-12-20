import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
// packages/coven/src/common.mjs
// Coven 指令碼共用的東西：宿主儲存庫裡 .coven/ 下的檔案、git 和 gh 的呼叫、命令列引數。
// root 都是宿主儲存庫的根目錄（host.mjs 的 loadHost 給出），harness 自己不假定裝在哪裡。
// .coven/ 是監控 session 所在檢出的本地目錄（宿主儲存庫要 git 忽略它）。工作 session 在自己的 worktree 裡，那裡沒有 .coven/state.json，
// 所以寫 GitHub 的命令（claim、pr）在那裡一律拒絕執行（requireSupervisor）。

export const COVEN_DIR = '.coven';
export const STATE_FILE = `${COVEN_DIR}/state.json`;

export const covenPath = (root, ...parts) => path.join(root, COVEN_DIR, ...parts);

export function readJson(file, fallback) {
    if (!fs.existsSync(file)) {
        if (fallback !== undefined) return fallback;
        throw new Error(`找不到 ${file}`);
    }
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** 先寫臨時檔案再改名，監控 session 中途被關掉也不會留下半個 JSON。 */
export function writeJson(file, data) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temp, `${JSON.stringify(data, null, 4)}\n`);
    fs.renameSync(temp, file);
}

export function writeText(file, text) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
}

/** 只有監控 session 的檢出裡才有 .coven/state.json；寫 GitHub 的命令先過這一關。 */
export function requireSupervisor(root) {
    if (!hasState(root)) {
        throw new Error(`${STATE_FILE} 不存在：只有监控 session 能执行这个命令（先 coven state init）。工作 session 不做任何 GitHub 写操作。`);
    }
    return requireCurrentFormat(loadState(root));
}

export const hasState = root => fs.existsSync(path.join(root, STATE_FILE));

/**
 * 讀賬本，補上後來加的欄位：costs（每一筆用量，含不屬於任務的 planner 用量）、升級的編號。
 * 這些欄位加在同一個格式版本里，舊賬本讀進來照樣能接著跑。
 */
export function loadState(root) {
    const state = readJson(path.join(root, STATE_FILE));
    if (state && typeof state === 'object') {
        state.costs ??= [];
        state.escalations ??= [];
        state.escalations.forEach((entry, index) => {
            entry.id ??= `e${index + 1}`;
            entry.decision ??= null;
            entry.resolution ??= null;
        });
    }
    return state;
}

/** 賬本的格式版本：2 起執行和任務用樂譜編目的代號（catalogue.mjs）。 */
export const STATE_VERSION = 2;

/** 舊格式的執行（日期加範圍名的執行、coven/run-* 整合分支、自由格式的任務名）不能接著跑：直接說清楚怎麼辦，不要走到 PR 才報錯。 */
export function requireCurrentFormat(state) {
    if (state?.version !== STATE_VERSION) {
        throw new Error(`.coven/state.json 是旧格式的运行 ${state?.run}（代号改成乐谱编目之前开的），不能接着跑：先 coven state finish --force 收尾，再重新 init`);
    }
    return state;
}

export const saveState = (root, state) => writeJson(path.join(root, STATE_FILE), state);

/**
 * 這次是不是幹跑：狀態檔案裡記的 dryRun，或者 HD0 還沒拍板（配置裡 hd0Confirmed 為 false）。
 * 兩者任一為真都只打印、不寫 GitHub。
 */
export const isDryRun = (state, config) => Boolean(state?.dryRun) || !config.hd0Confirmed;

function run(command, args, options = {}) {
    const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...options });
    if (result.error?.code === 'ETIMEDOUT') throw new Error(`${command} ${args.slice(0, 3).join(' ')} 过了 ${Math.round(options.timeout / 1000)} 秒还没返回，已经停掉`);
    if (result.error) throw new Error(`${command} 没跑起来：${result.error.message}`);
    if (result.status !== 0 && !options.allowFailure) {
        throw new Error(`${command} ${args.slice(0, 3).join(' ')} 失败（退出码 ${result.status}）：${(result.stderr || result.stdout).trim().slice(0, 2000)}`);
    }
    return result;
}

export const git = (cwd, args, options) => run('git', args, { cwd, ...options }).stdout;

/** 允許失敗的 git：返回 { ok, output }，由呼叫方決定失敗了怎麼辦（比如作品號被別人先佔了就換下一個）。 */
export function tryGit(cwd, args) {
    const result = run('git', args, { cwd, allowFailure: true });
    return { ok: result.status === 0, status: result.status, output: `${result.stdout}${result.stderr}`.trim() };
}

/** gh 卡住（網路、登入彈窗）時不要一直等：監控 session 和 Compass 都是一條一條同步呼叫的，卡一條就全停。 */
const GH_TIMEOUT_MS = 120_000;

// 單獨的程序組（Windows 上沒有控制台）：維護者在終端裡按 Ctrl+C 停 Aeolian 時，正在跑的 gh 不跟著被殺，
// 手上這一步照常做完再停（不然代理剛跑完的結論會因為一次被打斷的 gh 作廢）
export const gh = (args, options) => run('gh', args, { timeout: GH_TIMEOUT_MS, detached: true, windowsHide: true, ...options }).stdout;

/** gh api 的分頁結果，配 --jq 輸出一行一個 JSON。 */
export function ghApiLines(endpoint, jq) {
    const out = gh(['api', '--paginate', endpoint, '--jq', jq]);
    return out.split('\n').filter(line => line.trim()).map(line => JSON.parse(line));
}

/** 引數裡有 --help（或 -h）：命令列入口接住它，列印這個命令的用法，什麼都不做。每個命令都先解析引數再動手。 */
export class HelpRequested extends Error {
    constructor() {
        super('要看用法：coven <命令> --help');
        this.name = 'HelpRequested';
    }
}

/**
 * 命令列引數：`--key value`、`--flag`，其餘按位置。不認識的選項直接報錯：
 * 打錯一個字（`--tasks`）不能被當成“沒指定”，否則 `set --state done` 會改到整個範圍。
 * @param {string[]} argv
 * @param {string[]} flags 不帶值的開關
 * @param {string[]} values 帶值的選項
 */
export function parseArgs(argv, flags = [], values = []) {
    const positional = [];
    const options = {};
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        // 只在選項的位置認 --help：`--note -h` 裡的 -h 是 --note 的值，照常往下走
        if (arg === '--help' || arg === '-h') throw new HelpRequested();
        if (!arg.startsWith('--')) {
            positional.push(arg);
            continue;
        }
        const name = arg.slice(2);
        if (flags.includes(name)) options[name] = true;
        else if (!values.includes(name)) throw new Error(`不认识的选项 ${arg}（可用：${[...flags, ...values].map(entry => `--${entry}`).join(' ') || '无'}）`);
        else {
            const value = argv[++i];
            if (value === undefined) throw new Error(`${arg} 后面要跟一个值`);
            options[name] = value;
        }
    }
    return { positional, options };
}

export const splitList = value => (value ? String(value).split(',').map(part => part.trim()).filter(Boolean) : []);

/** 命令列入口的統一收尾：出錯列印一行中文原因，退出碼 2。 */
export function runCli(main) {
    Promise.resolve().then(main).catch(error => {
        console.error(`[Coven] ${error?.message ?? error}`);
        process.exitCode = 2;
    });
}

export const nowIso = () => new Date().toISOString();

/**
 * 跑工作區程式碼（單測、型別檢查）時去掉環境變數裡的 GitHub 令牌。這只是少給一樣東西，不是隔離：
 * gh 的登入在系統鑰匙串裡，git 走 ssh，工作區程式碼照樣能用。真正的防線是 D803（不跑越界的改動）和不跑外部程式碼（D820）。
 */
export function withoutTokens(env = process.env) {
    const copy = { ...env };
    for (const name of ['GH_TOKEN', 'GITHUB_TOKEN', 'GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN']) delete copy[name];
    return copy;
}

/** 幹跑時 PR 沒有號：給人看的地方寫“幹跑 PR”，不寫成像真 PR 的 #dry-…。 */
export const prLabel = pr => (typeof pr === 'number' ? `PR #${pr}` : pr ? '干跑 PR' : '');

/** 儲存庫裡某個目錄下已跟蹤的檔案（算風險下限時，目錄型的 scope 要看裡面有什麼）。 */
export const trackedFilesUnder = (root, dir) => git(root, ['ls-files', '-z', '--', dir]).split('\0').filter(Boolean);

/** 維護者所在時區的日期 YYYY-MM-DD（記在執行的賬本里，北京時間晚上不會差一天）。 */
export const localDate = (iso, timeZone = 'UTC') => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
