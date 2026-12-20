// .github/scripts/triage/lib/decide-stale.mjs
// 陳舊清理決策：needs-rewrite 到期關閉、needs-info 超期關閉、長期無活動標記 stale、stale 超期關閉。
// 起點時間取 bot 的 marker 或時間線裡的打標籤時間，而不是 updated_at——bot 自己的操作也會重新整理它。

import { canClose } from './guards.mjs';
import { findBotComment, renderCloseComment, renderStaleComment } from './comments.mjs';
import { isBotLogin } from './model.mjs';
import { createPlan, finalizePlan } from './plan.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;
const daysSince = (iso, now) => (now - Date.parse(iso)) / DAY_MS;

function isExempt(issue, config, aggregateNumbers) {
    if (issue.labels.some(name => config.stale.exemptLabels.includes(name))) return '带豁免标签';
    if (aggregateNumbers.includes(issue.number)) return '汇总 issue';
    if (issue.assignees > 0) return '已有 assignee';
    if (issue.hasMilestone) return '已设置 milestone';
    if (issue.locked) return '已锁定';
    return null;
}

// 輸入一條 open 的 issue/PR 及其評論、時間線摘要；輸出 Plan。closesSoFar 用於每次執行的關閉上限。
export function decideStale({ issue, comments, timeline, config, mode, now, closesSoFar = 0 }) {
    const plan = createPlan(issue.number, issue.isPullRequest ? 'pr' : 'issue');
    const nowIso = new Date(now).toISOString();
    const botLogin = config.botLogin;
    const aggregateNumbers = config.aggregates.map(item => item.issue);
    const humanComments = comments.filter(comment => comment.author !== botLogin && !isBotLogin(comment.author));
    const history = { reopened: timeline.reopened, botClosedBefore: timeline.botClosedBefore, maintainerCommented: false };
    const close = (reason, details) => {
        const verdict = canClose({ reason, issue, history, mode, closesSoFar, config });
        if (!verdict.allowed) {
            plan.blocked.push({ reason, blockedBy: verdict.blockedBy });
            return false;
        }
        plan.labelsAdd.push('bot: auto-closed');
        plan.comments.push(renderCloseComment(reason, { at: nowIso, ...details }));
        plan.close = { reason, stateReason: 'not_planned' };
        return true;
    };

    // 0. needs-rewrite 到期：stale 的豁免標籤對它不生效（#1298 被誤打了 provider-request，按豁免就永遠關不掉）；
    //    assignee、milestone、鎖定、bot: skip、重開過這些護欄照常由 canClose 把關。作者改好後由 triage 撤掉標籤，所以這裡不看回復。
    if (!issue.isPullRequest && issue.labels.includes('needs-rewrite') && !aggregateNumbers.includes(issue.number)) {
        const askedAt = findBotComment(comments, botLogin, 'triage')?.state.rewrite?.askedAt ?? timeline.labeledAt('needs-rewrite');
        if (askedAt && daysSince(askedAt, now) > config.wishlist.graceDays) close('rewrite-timeout', { days: config.wishlist.graceDays });
        else plan.notes.push('needs-rewrite 未到期');
        return finalizePlan(plan, issue.labels, config);
    }

    const exempt = isExempt(issue, config, aggregateNumbers);
    if (exempt) {
        plan.notes.push(`豁免：${exempt}`);
        return finalizePlan(plan, issue.labels, config);
    }

    // 1. needs-info 超期：起點之後作者沒有任何回覆。作者編輯正文會觸發重新追問並重新整理起點。
    if (!issue.isPullRequest && issue.labels.includes('needs-info')) {
        const askedAt = findBotComment(comments, botLogin, 'triage')?.state.askedAt ?? timeline.labeledAt('needs-info');
        if (askedAt) {
            const authorReplied = humanComments.some(comment => comment.author === issue.author && Date.parse(comment.createdAt) > Date.parse(askedAt));
            if (!authorReplied && daysSince(askedAt, now) > config.stale.needsInfoDays) {
                close('needs-info-timeout', { days: config.stale.needsInfoDays });
                return finalizePlan(plan, issue.labels, config);
            }
        }
    }

    // 2. 已經是 stale：有新的人類活動就撤標籤，否則到期後按型別決定是否關閉。
    if (issue.labels.includes('stale')) {
        const staleAt = findBotComment(comments, botLogin, 'stale')?.state.at ?? timeline.labeledAt('stale');
        if (!staleAt) return finalizePlan(plan, issue.labels, config);
        if (humanComments.some(comment => Date.parse(comment.createdAt) > Date.parse(staleAt))) {
            plan.labelsRemove.push('stale');
            return finalizePlan(plan, issue.labels, config);
        }
        const closable = !issue.isPullRequest && issue.labels.some(name => config.stale.closeLabels.includes(name)) && !issue.labels.includes('enhancement');
        if (closable && daysSince(staleAt, now) > config.stale.closeAfterStaleDays) {
            close('stale', { days: config.stale.closeAfterStaleDays });
        }
        return finalizePlan(plan, issue.labels, config);
    }

    // 3. 長期無活動：最後一次人類活動是建立或最後一條人類評論。
    const lastActivity = Math.max(Date.parse(issue.createdAt), ...humanComments.map(comment => Date.parse(comment.createdAt)));
    if ((now - lastActivity) / DAY_MS > config.stale.inactiveDays) {
        const willClose = !issue.isPullRequest && issue.labels.some(name => config.stale.closeLabels.includes(name)) && !issue.labels.includes('enhancement');
        plan.labelsAdd.push('stale');
        plan.comments.push(renderStaleComment({ at: nowIso, inactiveDays: config.stale.inactiveDays, closeAfterDays: config.stale.closeAfterStaleDays, willClose, isPullRequest: issue.isPullRequest }));
    }
    return finalizePlan(plan, issue.labels, config);
}
