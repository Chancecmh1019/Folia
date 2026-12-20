import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { withoutTokens } from '../../common.mjs';
// packages/coven/src/aeolian/agents/spawn.mjs
// 起代理程序。命令和引數來自配置（可信），提示走 stdin（不可信的 issue 正文不進命令列）。
// Windows 上 npx、codex 這類是 .cmd：Node 不許不經 shell 直接起 .cmd，要找出真實路徑、按需經 cmd.exe 起，引數自己加引號。
// 代理不碰 GitHub，寫 GitHub 只由編排器做。光去掉環境裡的令牌不夠：gh 的登入存在鑰匙串和 hosts.yml 裡，
// git 有憑據助手和 ssh 金鑰。所以代理程序的 gh 指向一個空配置目錄、令牌換成無效值，git 的憑據助手清空、不許彈窗問、
// 不許走 ssh。這只是縱深防禦：同一個使用者的程序總有辦法讀到本機憑據，真正的邊界是 policy.mjs 不讓只讀角色跑任意命令。

/** 在 PATH 裡找命令（Windows 按 PATHEXT 補副檔名）；找不到原樣返回，讓 spawn 報錯。 */
export function resolveCommand(command, env = process.env) {
    if (path.isAbsolute(command) || command.includes('/') || command.includes('\\')) return command;
    // Windows 上不帶副檔名的同名檔案（npm 給 Git Bash 裝的 npx 指令碼）起不來，只認 PATHEXT 裡的副檔名
    const exts = process.platform === 'win32' ? (env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean).map(ext => ext.toLowerCase()) : [''];
    for (const dir of String(env.PATH ?? env.Path ?? '').split(path.delimiter).filter(Boolean)) {
        for (const ext of exts) {
            const candidate = path.join(dir, `${command}${ext}`);
            try {
                if (fs.statSync(candidate).isFile()) return candidate;
            } catch {
                // 這個目錄裡沒有
            }
        }
    }
    return command;
}

/** 代理程序裡壓過一切的環境變數：讓 gh、git 拿不到維護者的憑據。 */
export function lockedEnv() {
    const emptyGhConfig = path.join(os.tmpdir(), 'aeolian-agent-no-gh');
    fs.mkdirSync(emptyGhConfig, { recursive: true });
    return {
        GH_TOKEN: 'aeolian-agent-has-no-github-access',
        GITHUB_TOKEN: 'aeolian-agent-has-no-github-access',
        GH_CONFIG_DIR: emptyGhConfig,
        GH_PROMPT_DISABLED: '1',
        GIT_TERMINAL_PROMPT: '0',
        GCM_INTERACTIVE: 'never',
        // 空的 credential.helper 把之前配的助手全部清掉；代理不該提交，真提交了也不簽名（GPG 的密碼框會把無人值守的程序卡住）
        GIT_CONFIG_COUNT: '2',
        GIT_CONFIG_KEY_0: 'credential.helper',
        GIT_CONFIG_VALUE_0: '',
        GIT_CONFIG_KEY_1: 'commit.gpgsign',
        GIT_CONFIG_VALUE_1: 'false',
        // git 走 ssh 時用維護者的金鑰和 ssh-agent：換成一個必然失敗的命令
        GIT_SSH_COMMAND: 'exit 1',
    };
}

/** 代理程序裡要去掉的環境變數（ssh-agent 的套接字）。 */
const DROPPED_ENV = ['SSH_AUTH_SOCK', 'SSH_AGENT_PID', 'GIT_SSH'];

const quoteForCmd = arg => (/^[\w@%+=:,./\\-]+$/.test(arg) ? arg : `"${String(arg).replace(/"/g, '""')}"`);

/**
 * 起一個代理程序，stdio 全是管道。
 * @param {{ command: string, args?: string[], cwd: string, env?: Record<string, string> }} spec
 */
export function spawnAgent({ command, args = [], cwd, env = {} }) {
    const fullEnv = { ...withoutTokens(), ...env, ...lockedEnv() };
    for (const name of DROPPED_ENV) delete fullEnv[name];
    const resolved = resolveCommand(command, fullEnv);
    const viaShell = process.platform === 'win32' && /\.(cmd|bat)$/i.test(resolved);
    const child = viaShell
        ? spawn(process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', `"${[resolved, ...args].map(quoteForCmd).join(' ')}"`], { cwd, env: fullEnv, windowsHide: true, windowsVerbatimArguments: true })
        : spawn(resolved, args, { cwd, env: fullEnv, windowsHide: true });
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    return child;
}

/** 把 {{model}} 這類佔位換成值；值是空的那一對“選項 值”整個去掉（例如沒配 effort 就不傳 --effort）。 */
export function fillArgs(args, vars) {
    const out = [];
    for (let index = 0; index < args.length; index++) {
        const arg = String(args[index]);
        const filled = arg.replace(/\{\{\s*(\w+)\s*\}\}/g, (_match, name) => (vars[name] == null ? '\u0000' : String(vars[name])));
        if (!filled.includes('\u0000')) {
            out.push(filled);
            continue;
        }
        // 佔位沒有值：去掉它，前一個是選項名（--xxx）的話一起去掉
        if (out.length > 0 && /^--?[\w-]+$/.test(out.at(-1)) && filled === '\u0000') out.pop();
    }
    return out;
}

const PIPE_DRAIN_MS = 3000;

/**
 * 程序退出（或起不來）時 resolve，帶退出碼。平時等 'close'（輸出讀完）；程序已經退出、管道卻被還活著的孫程序佔著時，
 * 等 PIPE_DRAIN_MS 後自己關掉管道，不然會一直掛著。
 */
export const exited = child => new Promise(resolve => {
    child.once('error', error => resolve({ code: null, error }));
    child.once('close', code => resolve({ code, error: null }));
    child.once('exit', (code) => {
        const timer = setTimeout(() => {
            child.stdout?.destroy();
            child.stderr?.destroy();
            resolve({ code, error: null });
        }, PIPE_DRAIN_MS);
        timer.unref?.();
    });
});

/**
 * 連同子孫程序一起停掉。Windows 上經 cmd.exe 起的 .cmd（npx、codex）真正幹活的是孫程序，child.kill() 只殺得到 cmd.exe。
 */
export function killTree(child) {
    if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
    if (process.platform === 'win32') {
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    } else {
        child.kill('SIGTERM');
    }
}

/** 留住輸出的最後一段，出錯時報給人看。 */
export function tail(limit = 4000) {
    let text = '';
    return {
        push(chunk) {
            text = `${text}${chunk}`.slice(-limit);
        },
        get text() {
            return text;
        },
    };
}
