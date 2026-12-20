import { gh as runGh } from '../common.mjs';
// packages/coven/src/aeolian/tracker.mjs
// Aeolian 讀寫 GitHub 的唯一入口（借本機 gh 的登入，用維護者本人的賬號）。代理不碰這裡：它們只返回 JSON，
// 由守護程序把結果交給這裡執行。幹跑時讀照常、寫只打日誌並返回假的 id。

const ISSUE_JQ = '{number, title, body: (.body // ""), state, locked, author: .user.login, authorType: .user.type, association: .author_association, labels: [.labels[].name], assignees: (.assignees | length), milestone: (.milestone != null), isPullRequest: (.pull_request != null), createdAt: .created_at, updatedAt: .updated_at}';
const COMMENT_JQ = '.[] | {id, author: .user.login, authorType: .user.type, association: .author_association, createdAt: .created_at, updatedAt: .updated_at, body}';
const TIMELINE_JQ = '.[] | select(.event == "labeled" or .event == "unlabeled" or .event == "closed" or .event == "reopened") | {event, actor: {login: (.actor.login // "")}, label: {name: (.label.name // null)}, created_at}';
const WRITE_PERMISSIONS = new Set(['admin', 'maintain', 'write']);
const PULL_JQ = '{number, title, body: (.body // ""), state, merged, draft, author: .user.login, head: .head.sha, headRef: .head.ref, headRepo: (.head.repo.full_name // null), base: .base.ref, canModify: (.maintainer_can_modify // false), crossRepo: ((.head.repo.full_name // "") != .base.repo.full_name)}';
const FAILED_CONCLUSIONS = new Set(['failure', 'timed_out', 'cancelled', 'startup_failure', 'stale']);

/**
 * @param {{ repo: string, dryRun: boolean, log?: (line: string) => void, gh?: (args: string[]) => string }} options gh 只給測試替換
 */
export function createTracker({ repo, dryRun, log = () => {}, gh = runGh }) {
    const permissions = new Map();
    let dryIds = 0;
    const api = (endpoint, jq, extra = []) => gh(['api', ...extra, endpoint, ...(jq ? ['--jq', jq] : [])]);
    const lines = (endpoint, jq) => api(endpoint, jq, ['--paginate']).split('\n').filter(line => line.trim()).map(line => JSON.parse(line));
    const write = (what, run) => {
        if (dryRun) {
            log(`[干跑] ${what}`);
            return null;
        }
        log(what);
        return run();
    };
    return {
        dryRun,
        /** 當前 gh 登入的賬號。 */
        me: () => api('user', '.login').trim(),
        /** 帶某個標籤、還開著的 issue 和 PR（issues 介面兩種都列）。 */
        listLabeled: label => lines(`repos/${repo}/issues?state=open&per_page=100&labels=${encodeURIComponent(label)}`, `.[] | ${ISSUE_JQ}`),
        /** 最近還開著的 issue（給 intake 當重複候選），不含 PR。 */
        recentOpenIssues: (limit = 100) => JSON.parse(api(`repos/${repo}/issues?state=open&per_page=${limit}&sort=created&direction=desc`, `[.[] | select(.pull_request == null) | {number, title}]`)),
        issue: number => JSON.parse(api(`repos/${repo}/issues/${number}`, ISSUE_JQ)),
        comments: number => lines(`repos/${repo}/issues/${number}/comments?per_page=100`, COMMENT_JQ),
        /** 時間線裡和標籤、開關有關的事件（欄位和 REST 原樣一致，triage 的 summarizeTimeline 能直接用）。 */
        timeline: number => lines(`repos/${repo}/issues/${number}/timeline?per_page=100`, TIMELINE_JQ),
        /** 有沒有寫許可權（admin、maintain、write）。標籤可以由有 triage 許可權的人加，那不算維護者。 */
        isMaintainer(login) {
            if (!login) return false;
            if (!permissions.has(login)) {
                let permission = 'none';
                try {
                    permission = api(`repos/${repo}/collaborators/${encodeURIComponent(login)}/permission`, '.permission').trim();
                } catch (error) {
                    // 不是協作者時介面返回 404，記下“不是”；別的錯（網路、限流）往上拋，這一輪先不處理，下一輪再查，不能快取成“不是”
                    if (!/\b404\b|Not Found/i.test(String(error?.message ?? error))) throw error;
                }
                permissions.set(login, WRITE_PERMISSIONS.has(permission));
            }
            return permissions.get(login);
        },
        comment(number, body) {
            const created = write(`评论 #${number}`, () => JSON.parse(api(`repos/${repo}/issues/${number}/comments`, null, ['-X', 'POST', '-f', `body=${body}`])));
            return created ? { id: created.id, url: created.html_url, createdAt: created.created_at } : { id: `dry-${++dryIds}`, url: null, createdAt: null };
        },
        editComment(number, id, body) {
            write(`改评论 #${number}/${id}`, () => api(`repos/${repo}/issues/comments/${id}`, null, ['-X', 'PATCH', '-f', `body=${body}`]));
        },
        addLabels(number, labels) {
            if (labels.length === 0) return;
            write(`#${number} 加标签 ${labels.join('、')}`, () => api(`repos/${repo}/issues/${number}/labels`, null, ['-X', 'POST', ...labels.flatMap(label => ['-f', `labels[]=${label}`])]));
        },
        removeLabel(number, label) {
            write(`#${number} 去掉标签 ${label}`, () => {
                try {
                    api(`repos/${repo}/issues/${number}/labels/${encodeURIComponent(label)}`, null, ['-X', 'DELETE']);
                } catch (error) {
                    // 標籤已經不在了（別人剛撤掉）不算錯
                    if (!/404|Label does not exist/i.test(String(error?.message))) throw error;
                }
            });
        },
        close(number, reason = 'not_planned') {
            write(`关闭 #${number}（${reason}）`, () => api(`repos/${repo}/issues/${number}`, null, ['-X', 'PATCH', '-f', 'state=closed', '-f', `state_reason=${reason}`]));
        },
        // ---- PR ----
        /** 一個 PR：頭提交、分支、能不能推（維護者可以改 fork 的分支）。 */
        pull: number => JSON.parse(api(`repos/${repo}/pulls/${number}`, PULL_JQ)),
        /** PR 改到的檔案（改名的新舊路徑都算）。 */
        pullFiles: number => lines(`repos/${repo}/pulls/${number}/files?per_page=100`, '.[] | {filename, previous: (.previous_filename // null)}')
            .flatMap(entry => [entry.filename, entry.previous]).filter(Boolean),
        /** 某個提交上的檢查（check run 和老式的 status 都算）。 */
        checks(sha) {
            const runs = lines(`repos/${repo}/commits/${sha}/check-runs?per_page=100`, '.check_runs[] | {name, status, conclusion}');
            const statuses = lines(`repos/${repo}/commits/${sha}/status`, '.statuses[] | {name: .context, state}');
            return { runs, statuses };
        },
        /** 本儲存庫某個分支開出的 PR（開著的、關了的、合了的都算），沒有是 null。 */
        findPull(branch) {
            const owner = repo.split('/')[0];
            const found = lines(`repos/${repo}/pulls?state=all&per_page=10&head=${encodeURIComponent(`${owner}:${branch}`)}`, '.[] | {number, state, merged: (.merged_at != null)}');
            return found[0] ?? null;
        },
        createPull({ title, body, head, base, labels = [] }) {
            const created = write(`开 PR ${head} → ${base}`, () => JSON.parse(api(`repos/${repo}/pulls`, '{number, url: .html_url}', ['-X', 'POST', '-f', `title=${title}`, '-f', `body=${body}`, '-f', `head=${head}`, '-f', `base=${base}`])));
            // 標籤是附帶的：加不上只記一筆，不能讓開 PR 按失敗重試（PR 已經開了）
            if (created && labels.length > 0) {
                try {
                    api(`repos/${repo}/issues/${created.number}/labels`, null, ['-X', 'POST', ...labels.flatMap(label => ['-f', `labels[]=${label}`])]);
                } catch (error) {
                    log(`PR #${created.number} 加标签失败：${error?.message ?? error}`);
                }
            }
            return created ?? { number: null, url: null };
        },
        /** 合併；sha 是評審通過的那個提交，PR 的頭變了 GitHub 會拒絕（409）。 */
        mergePull(number, sha, method = 'merge') {
            write(`合并 PR #${number}（${method}，${sha.slice(0, 7)}）`, () => api(`repos/${repo}/pulls/${number}/merge`, null, ['-X', 'PUT', '-f', `sha=${sha}`, '-f', `merge_method=${method}`]));
        },
        /** 儲存庫裡沒有的標籤建出來（顏色、說明來自配置）。 */
        ensureLabels(definitions) {
            const existing = new Set(lines(`repos/${repo}/labels?per_page=100`, '.[] | .name | {name: .}').map(entry => entry.name));
            for (const [name, def] of Object.entries(definitions)) {
                if (existing.has(name)) continue;
                write(`建标签 ${name}`, () => api(`repos/${repo}/labels`, null, ['-X', 'POST', '-f', `name=${name}`, '-f', `color=${def.color}`, '-f', `description=${def.description}`]));
            }
        },
    };
}

/**
 * 觸發標籤最近一次是誰、什麼時候加的（標籤現在不在就是 null）。
 * @param {Array<{ event: string, actor: { login: string }, label: { name: string|null }, created_at: string }>} timeline
 */
export function triggerOf(timeline, label, currentLabels) {
    if (!currentLabels.includes(label)) return null;
    const added = timeline.filter(event => event.event === 'labeled' && event.label?.name === label).at(-1);
    return added ? { at: added.created_at, by: added.actor?.login ?? '' } : null;
}

/** 某個標籤在某個時間之後加過沒有（判斷別的維護者的 Aeolian 是不是已經處理完這一次觸發）。 */
export const labeledAfter = (timeline, label, at) => timeline.some(event => event.event === 'labeled' && event.label?.name === label && event.created_at > at);

/**
 * 一個提交上的檢查彙總成 CI 的狀態。被忽略的檢查（配置的 aeolian.ignoreChecks）不算。
 * 有一項失敗就是 failure（不等別的跑完）；還有沒跑完的是 pending；fork 來的 PR 的工作流要維護者批准才跑（action_required）也算 pending。
 * 一項檢查都沒有時算 pending：剛推上去，檢查還沒出來。required（配置的 aeolian.requiredChecks，正則）裡的每一項都要出現、
 * 跑完、成功才算 success：已經出現的檢查都綠了不代表全部，別的工作流可能還沒排上隊。
 * @param {{ runs: Array<{ name: string, status: string, conclusion: string|null }>, statuses: Array<{ name: string, state: string }> }} checks
 * @param {string[]} ignore 正則
 * @param {string[]} required 正則
 * @returns {{ ci: 'pending'|'success'|'failure', failing: string[], needsApproval: boolean }}
 */
export function ciStateOf({ runs, statuses }, ignore = [], required = []) {
    const ignored = name => ignore.some(pattern => new RegExp(pattern, 'i').test(name));
    const entries = [
        ...runs.filter(run => !ignored(run.name)).map(run => ({ name: run.name, done: run.status === 'completed', failed: FAILED_CONCLUSIONS.has(run.conclusion), approval: run.conclusion === 'action_required' })),
        ...statuses.filter(status => !ignored(status.name)).map(status => ({ name: status.name, done: status.state !== 'pending', failed: ['failure', 'error'].includes(status.state), approval: false })),
    ];
    const failing = entries.filter(entry => entry.failed).map(entry => entry.name);
    const needsApproval = entries.some(entry => entry.approval);
    if (failing.length > 0) return { ci: 'failure', failing, needsApproval };
    if (entries.length === 0 || needsApproval || entries.some(entry => !entry.done)) return { ci: 'pending', failing: [], needsApproval };
    const missing = required.filter(pattern => !entries.some(entry => new RegExp(pattern).test(entry.name)));
    if (missing.length > 0) return { ci: 'pending', failing: [], needsApproval: false };
    return { ci: 'success', failing: [], needsApproval: false };
}
