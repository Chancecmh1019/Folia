import fs from 'node:fs';
import { integrationBranchOf, isIntegrationBranch, runLabel, scopeLabel, taskBranchOf, taskLabel, tempoLabel, titleWithCatalogue } from './catalogue.mjs';
import { githubIo, keysOfTask, unheldItems, updateClaims } from './claim.mjs';
import { covenPath, gh, git, isDryRun, nowIso, parseArgs, prLabel, readJson, requireSupervisor, saveState, tryGit, writeText } from './common.mjs';
import { approvedFile, compareWithApproved, contractFile, contractFingerprint, failingCriteria, renderContract } from './contract.mjs';
import { transition } from './state.mjs';
// packages/coven/src/pr.mjs
// 開 PR 的唯一入口：只指向本次執行的整合分支（coven/op<n>），不碰 main。
// 開之前把關：契約批准過（D801）且沒被改（D804）、驗收項全過（D802）、verify 的結果對應分支當前的提交且全部通過、
// 最近一輪評審通過、評審記錄在。正文帶契約、驗證結果、評審結論、輪數和花費。
// 標題末尾自動帶上任務的代號（`refactor(lyrics): …… [Op. 3 No. 2]`），正文首行寫全代號、範圍和速度術語。
// 只有監控 session 能執行（要有 .coven/state.json）。開 PR 和合並之前先續租（一小時內續過的不動評論），再核對條目還歸自己。
// 幹跑時不推送、不開 PR：正文寫到 .coven/prs/<任務>.md，標題記進賬本；幹跑的“合併”在本地把工作分支合進整合分支，
// 後面的任務從整合分支切出時就能看到前面任務的提交（依賴前面任務的演練才走得通）。

export const usage = () => [
    'coven pr --task <任务> --title "<类型>(<模块>): <一句话>" [--branch <工作分支>]',
    '    评审通过后开 PR，只指向本次的集成分支；标题末尾自动加任务号。类型照改动的性质写：refactor、style、fix……',
    'coven pr --merge --task <任务> --by <维护者账号>',
    '    维护者说合时执行（HD3），只合目标是集成分支、提交就是评审看过的那个的 PR',
].join('\n');

/**
 * 開 PR 前的檢查（純函式）。返回問題列表，空陣列才能開。
 * 評審結論繫結提交和契約指紋：評審通過之後分支又有新提交、或者契約變了，都要重新評審，不能帶著 evaluator 沒看過的提交開 PR。
 */
export function prPreflight({ state, taskId, contract, approved, verify, branch, branchHead, reviewExists }) {
    const problems = [];
    const task = state.tasks[taskId];
    if (!task) return [`状态文件里没有任务 ${taskId}`];
    if (!isIntegrationBranch(state.integrationBranch) || state.integrationBranch !== integrationBranchOf(state.run)) problems.push(`集成分支 ${state.integrationBranch} 不是这次运行的 ${integrationBranchOf(state.run)}，Coven 的 PR 不直接进 main`);
    if (branch !== taskBranchOf(taskId)) problems.push(`工作分支 ${branch} 不是这个任务的 ${taskBranchOf(taskId)}`);
    if (!approved) problems.push('D801：契约还没批准');
    else problems.push(...compareWithApproved(approved.contract, contract).map(problem => `${problem.code}：${problem.message}`));
    const failing = failingCriteria(contract);
    if (failing.length > 0) problems.push(`D802：还有验收项没过：${failing.join('、')}`);
    if (!verify) problems.push('还没跑 coven verify');
    else {
        if (verify.task !== taskId) problems.push(`verify 的结果是任务 ${verify.task} 的`);
        if (verify.head !== branchHead) problems.push(`verify 的结果是 ${verify.head.slice(0, 7)} 的，分支现在是 ${branchHead.slice(0, 7)}：重跑 coven verify`);
        if (verify.base !== state.integrationBranch) problems.push(`verify 是和 ${verify.base} 比的，要和集成分支 ${state.integrationBranch} 比（不要用 --base）`);
        if ((verify.changed ?? []).length === 0) problems.push('工作分支相对集成分支没有任何改动');
        for (const check of verify.checks.filter(entry => !entry.ok)) problems.push(`${check.id}（${check.kind}）没过：${check.summary.split('\n')[0]}`);
    }
    if (task.phase !== 'evaluating') problems.push(`任务在 ${task.phase} 阶段，评审通过（evaluating）之后才能开 PR`);
    const verdict = task.lastVerdict;
    if (!verdict?.passes || verdict.round !== task.rounds) problems.push('最近一轮评审没有通过（coven contract verdict）');
    else {
        if (verdict.head !== branchHead) problems.push(`评审看的是 ${String(verdict.head).slice(0, 7)}，分支现在是 ${branchHead.slice(0, 7)}：新提交要重新评审`);
        if (verdict.fingerprint !== contractFingerprint(contract)) problems.push('评审之后契约变了：要重新评审');
    }
    if (!reviewExists) problems.push(`缺评审记录 .coven/reviews/${taskId}-r${task.rounds}.md`);
    return problems;
}

/** PR 正文。 */
export function renderPrBody({ state, taskId, contract, verify, reviewText }) {
    const task = state.tasks[taskId];
    const checks = verify.checks.map(check => `- ${check.ok ? '✅' : '❌'} ${check.id}（${check.kind}）：${check.summary.split('\n')[0]}`);
    return [
        `> Coven ${taskLabel(taskId, contract.title)} · ${scopeLabel(state.scope)} · ${tempoLabel(contract.risk)} · 评审 ${task.rounds} 轮 · 用量 ${task.tokens ?? 0} token`,
        `> 合进 ${runLabel(state.run)} 的集成分支 \`${state.integrationBranch}\`，整次运行结束后再由维护者开一个 PR 进 main。`,
        '',
        '## 契约',
        '',
        renderContract(contract),
        '',
        `## 确定性验证（${verify.head.slice(0, 7)}）`,
        '',
        ...checks,
        '',
        '<details><summary>改动的文件</summary>',
        '',
        ...verify.changed.map(entry => `- \`${entry}\``),
        '',
        '</details>',
        '',
        '## 评审结论',
        '',
        reviewText.replace(/^# .*\n/, '').trim(),
        '',
    ].join('\n');
}

function openPr({ root, state, config, task, taskId, options, dryRun, io, itemPattern }) {
    if (!options.title) throw new Error('--title 要写 PR 标题（Conventional Commits，类型照改动的性质写：refactor、style、fix……）');
    const branch = options.branch ?? task.branch ?? taskBranchOf(taskId);
    const contract = readJson(contractFile(root, taskId));
    const approved = fs.existsSync(approvedFile(root, taskId)) ? readJson(approvedFile(root, taskId)) : null;
    const verifyFile = covenPath(root, 'verify', `${taskId}-latest.json`);
    const verify = fs.existsSync(verifyFile) ? readJson(verifyFile) : null;
    const reviewFile = covenPath(root, 'reviews', `${taskId}-r${task.rounds}.md`);
    const branchHead = git(root, ['rev-parse', `refs/heads/${branch}`]).trim();
    const problems = prPreflight({ state, taskId, contract, approved, verify, branch, branchHead, reviewExists: fs.existsSync(reviewFile) });
    if (problems.length > 0) throw new Error(`不能开 PR：\n${problems.map(problem => `- ${problem}`).join('\n')}`);

    const title = titleWithCatalogue(options.title, taskId);
    task.prTitle = title;
    const bodyFile = covenPath(root, 'prs', `${taskId}.md`);
    writeText(bodyFile, renderPrBody({ state, taskId, contract, verify, reviewText: fs.readFileSync(reviewFile, 'utf8') }));
    const log = entry => {
        state.github.push({ at: nowIso(), dryRun, ...entry });
        saveState(root, state);
    };
    if (dryRun) {
        if (!task.pr) {
            task.pr = `dry-${taskId}`;
            log({ action: 'pr.create', pr: task.pr, title, branch, head: branchHead, base: state.integrationBranch });
        }
        console.log(`[干跑] 不推送、不开 PR。标题：${title}\n正文在 .coven/prs/${taskId}.md，标题记在账本里（coven state show）`);
    } else {
        const remote = git(root, ['ls-remote', '--heads', 'origin', state.integrationBranch]).trim();
        if (!remote) throw new Error(`origin 上还没有集成分支 ${state.integrationBranch}：先推上去`);
        // 每次都推（冪等）：上次開了 PR 之後中斷、又評審過新提交的，PR 要跟上評審看過的那個提交
        git(root, ['push', 'origin', `refs/heads/${branch}:refs/heads/${branch}`]);
        log({ action: 'push', branch, head: branchHead });
        if (task.pr) {
            console.log(`上次已经开了 PR #${task.pr}，推了 ${branchHead.slice(0, 7)}，接着改阶段和认领。`);
        } else {
            // 上次 gh pr create 成功了、記錄卻沒落盤：認回那個 PR，不重複開。只認本儲存庫的分支，不認 fork 上同名的
            const owner = config.repo.split('/')[0];
            const existing = JSON.parse(gh(['pr', 'list', '--repo', config.repo, '--head', branch, '--base', state.integrationBranch, '--state', 'open', '--json', 'number,url,headRepositoryOwner']))
                .filter(entry => entry.headRepositoryOwner?.login === owner);
            if (existing.length > 0) {
                task.pr = existing[0].number;
                log({ action: 'pr.create', pr: task.pr, url: existing[0].url, adopted: true });
                console.log(`分支上已经有 PR #${task.pr}（上次开的），认回来：${existing[0].url}`);
            } else {
                const labels = (config.prLabels ?? []).flatMap(label => ['--label', label]);
                const url = gh(['pr', 'create', '--repo', config.repo, '--base', state.integrationBranch, '--head', branch, '--title', title, '--body-file', bodyFile, ...labels]).trim().split('\n').at(-1);
                const number = Number(/\/pull\/(\d+)/.exec(url)?.[1]);
                if (!number) throw new Error(`gh pr create 没返回 PR 地址：${url}`);
                task.pr = number;
                log({ action: 'pr.create', pr: number, url, title });
                console.log(`开了 PR #${number}：${url}`);
            }
        }
    }
    const problem = transition(task, 'pr');
    if (problem) throw new Error(problem);
    saveState(root, state);
    const { lost } = updateClaims({ keys: keysOfTask(state, taskId), state, config, io, change: { state: 'working', pr: task.pr }, itemPattern });
    for (const entry of lost) console.log(`D830 ${entry.item} 已经不归这个监控 session：PR 开了，但要告诉维护者协调。`);
    saveState(root, state);
}

/**
 * 幹跑的合併：不切換任何檢出，在本地把工作分支合進整合分支（git merge-tree 算出合併結果，commit-tree 建合併提交，
 * update-ref 只在整合分支還停在原處時才移動它）。有衝突就報錯，整合分支不動。
 * 已經合過（上次合完、記賬之前中斷了）就不再合一次，直接返回整合分支現在的提交。
 * @returns {string} 合併提交
 */
export function mergeLocally(root, { into, from, message }) {
    const checkedOut = git(root, ['worktree', 'list', '--porcelain']).split('\n').some(line => line === `branch refs/heads/${into}`);
    if (checkedOut) throw new Error(`${into} 正在某个 worktree 里检出着，干跑合并不能移动它：先切走`);
    const target = git(root, ['rev-parse', `refs/heads/${into}`]).trim();
    const source = git(root, ['rev-parse', `refs/heads/${from}`]).trim();
    if (tryGit(root, ['merge-base', '--is-ancestor', source, target]).ok) return target;
    const tree = tryGit(root, ['merge-tree', '--write-tree', '--messages', target, source]);
    if (tree.status === 1) throw new Error(`${from} 合进 ${into} 有冲突，干跑合并没做：${tree.output.slice(0, 500)}`);
    if (!tree.ok) throw new Error(`git merge-tree 没跑成（要 git 2.38 以上）：${tree.output.slice(0, 500)}`);
    const treeId = tree.output.split('\n')[0].trim();
    // 幹跑的合併提交只留在本地、不推送：沒配 git 身份的機器（CI、新開的雲端環境）用一個固定的名字，不要因此失敗
    const hasIdentity = tryGit(root, ['config', 'user.name']).ok && tryGit(root, ['config', 'user.email']).ok;
    const identity = hasIdentity ? {} : { env: { ...process.env, GIT_AUTHOR_NAME: 'Coven', GIT_AUTHOR_EMAIL: 'coven@localhost', GIT_COMMITTER_NAME: 'Coven', GIT_COMMITTER_EMAIL: 'coven@localhost' } };
    const commit = git(root, ['commit-tree', treeId, '-p', target, '-p', source, '-m', message], identity).trim();
    git(root, ['update-ref', `refs/heads/${into}`, commit, target]);
    return commit;
}

/** 維護者說“合 #n”時由監控 session 執行：只合進本次的整合分支，只合評審看過的那個提交（HD3）。 */
function mergePr({ root, state, config, task, taskId, options, dryRun, io, itemPattern }) {
    if (task.phase !== 'pr' || !task.pr) throw new Error(`任务在 ${task.phase} 阶段，还没有开出的 PR`);
    if (!options.by) throw new Error('合并是 HD3：写明是哪位维护者说要合的，--by <账号>');
    let merged = null;
    if (dryRun) {
        const branch = task.branch ?? taskBranchOf(taskId);
        const head = git(root, ['rev-parse', `refs/heads/${branch}`]).trim();
        if (head !== task.lastVerdict?.head) throw new Error(`${branch} 现在是 ${head.slice(0, 7)}，不是评审看过的那个：先重新验证和评审`);
        merged = mergeLocally(root, { into: state.integrationBranch, from: branch, message: `Merge ${branch} into ${state.integrationBranch}（干跑合并 ${taskLabel(taskId, task.title)}）` });
    } else {
        const view = JSON.parse(gh(['pr', 'view', String(task.pr), '--repo', config.repo, '--json', 'baseRefName,state,headRefOid']));
        if (view.baseRefName !== state.integrationBranch) throw new Error(`PR #${task.pr} 的目标是 ${view.baseRefName}，不是集成分支 ${state.integrationBranch}：不合`);
        if (view.state !== 'OPEN') throw new Error(`PR #${task.pr} 是 ${view.state}`);
        if (view.headRefOid !== task.lastVerdict?.head) throw new Error(`PR #${task.pr} 的提交 ${view.headRefOid.slice(0, 7)} 不是评审看过的那个：先重新验证和评审`);
        gh(['pr', 'merge', String(task.pr), '--repo', config.repo, '--merge', '--match-head-commit', view.headRefOid]);
    }
    state.github.push({ at: nowIso(), dryRun, action: 'pr.merge', pr: task.pr, ...(merged ? { commit: merged } : {}) });
    state.interventions.push({ at: nowIso(), kind: 'HD3', note: `@${options.by} 说合 ${prLabel(task.pr)}` });
    const problem = transition(task, 'done');
    if (problem) throw new Error(problem);
    saveState(root, state);
    updateClaims({ keys: keysOfTask(state, taskId), state, config, io, change: { state: 'done' }, itemPattern });
    saveState(root, state);
    console.log(dryRun
        ? `[干跑] 在本地把 ${task.branch ?? taskBranchOf(taskId)} 合进了 ${state.integrationBranch}（${merged.slice(0, 7)}），${taskId} 完成。`
        : `合了 PR #${task.pr}，${taskId} 完成。`);
}

export async function run(host, argv) {
    const { root, config } = host;
    const itemPattern = host.adapter.itemKeyPattern ?? null;
    const { options } = parseArgs(argv, ['merge'], ['task', 'title', 'branch', 'by']);
    const state = requireSupervisor(root);
    const taskId = options.task;
    const task = state.tasks[taskId];
    if (!task) throw new Error('--task 要是状态文件里登记过的任务');
    const dryRun = isDryRun(state, config);
    const io = githubIo(state, config, { dryRun, readRemote: Boolean(state.trackingIssue), persist: () => saveState(root, state) });
    if (options.merge) {
        if (!options.by) throw new Error('合并是 HD3：写明是哪位维护者说要合的，--by <账号>');
        if (task.phase !== 'pr' || !task.pr) throw new Error(`任务在 ${task.phase} 阶段，还没有开出的 PR`);
    } else {
        if (!options.title) throw new Error('--title 要写 PR 标题（Conventional Commits，类型照改动的性质写：refactor、style、fix……）');
        if (task.phase !== 'evaluating') throw new Error(`任务在 ${task.phase} 阶段，评审通过（evaluating）之后才能开 PR`);
    }
    const keys = keysOfTask(state, taskId);
    // 先續一次租（自己的租約過期了、沒人接手的也能原地續上），再核對條目還歸這個監控 session
    updateClaims({ keys, state, config, io, itemPattern });
    saveState(root, state);
    const unheld = unheldItems({ keys, state, config, io, itemPattern });
    if (unheld.length > 0) {
        throw new Error(`D830：这些条目现在不归这个监控 session，不推送、不开 PR，告诉维护者：\n${unheld.map(entry => `- ${entry.item}${entry.holder ? `（@${entry.holder.owner} 持有）` : '（没有有效认领）'}`).join('\n')}`);
    }
    if (options.merge) mergePr({ root, state, config, task, taskId, options, dryRun, io, itemPattern });
    else openPr({ root, state, config, task, taskId, options, dryRun, io, itemPattern });
}
