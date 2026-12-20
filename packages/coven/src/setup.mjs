import fs from 'node:fs';
import path from 'node:path';
import { STATE_FILE, parseArgs } from './common.mjs';
// packages/coven/src/setup.mjs
// 按適配層準備一個工作 worktree（Folia：裝依賴、要跑 ESLint 時裝隔離環境）。generator 開工第一步在自己的 worktree 根目錄裡跑，
// 不要自己想辦法繞過裝不上的依賴：退路由適配層統一定，verify 會把“少裝了什麼”記進結果。

export const usage = ({ adapter }) => {
    const flags = adapter.worktree.flags ?? [];
    return [
        `coven setup [--worktree <路径>]${flags.map(flag => ` [--${flag}]`).join('')}`,
        '  在工作 worktree 的根目录里跑，按适配层准备它（装依赖等）。不给 --worktree 就是当前所在的 worktree；',
        '  在监控 session 的检出里（有 .coven/state.json）必须写 --worktree。',
        flags.length > 0 ? `  开关由适配层 ${adapter.id} 定：${flags.map(flag => `--${flag}`).join(' ')}` : `  适配层 ${adapter.id} 没有额外的开关。`,
    ].join('\n');
};

export async function run(host, argv) {
    const flags = host.adapter.worktree.flags ?? [];
    const { options } = parseArgs(argv, flags, ['worktree']);
    // 監控 session 的檢出裡有 .coven/state.json：沒寫 --worktree 多半是在錯的目錄裡跑（子代理的工作目錄被重置回了監控 session 那裡）
    if (!options.worktree && fs.existsSync(path.join(host.root, STATE_FILE))) {
        throw new Error('这里是监控 session 的检出，不是工作 worktree：先 cd 进你的 worktree，或者写 --worktree <路径>');
    }
    const worktree = path.resolve(options.worktree ?? host.root);
    const setup = host.adapter.worktree.setup;
    if (!setup) {
        console.log(`适配层 ${host.adapter.id} 没有准备步骤，worktree 不用准备。`);
        return;
    }
    await setup({ root: host.root, worktree, flags: Object.fromEntries(flags.map(flag => [flag, Boolean(options[flag])])) });
    for (const note of host.adapter.worktree.inspect?.(worktree) ?? []) console.log(`注意：${note}`);
}
