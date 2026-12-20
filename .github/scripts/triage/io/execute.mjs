// .github/scripts/triage/io/execute.mjs
// 把 Plan 落地到 GitHub。dry-run 不呼叫這裡；執行順序是：建缺失標籤 → 改標籤 → 評論 → 關閉，
// 這樣關閉失敗時評論和標籤至少已經說明了原因。

import { appendFileSync } from 'node:fs';
import { findBotComment } from '../lib/comments.mjs';
import { normalizeComment } from '../lib/model.mjs';

async function ensureLabel(gh, config, name, known) {
    if (known.has(name)) return;
    const spec = config.labels.managed[name];
    if (spec) {
        try {
            await gh.request('POST', '/labels', { name, color: spec.color, description: spec.description });
        } catch (error) {
            // 422 表示同名標籤已存在；已有標籤的顏色和描述一律不改。
            if (error.status !== 422) throw error;
        }
    }
    known.add(name);
}

// 執行一份 Plan。comments 可傳入已拉取的評論列表，省一次請求。
export async function executePlan(gh, plan, config, { comments, knownLabels = new Set() } = {}) {
    for (const name of plan.labelsAdd) await ensureLabel(gh, config, name, knownLabels);
    if (plan.labelsAdd.length) await gh.request('POST', `/issues/${plan.number}/labels`, { labels: plan.labelsAdd });
    for (const name of plan.labelsRemove) {
        try {
            await gh.request('DELETE', `/issues/${plan.number}/labels/${encodeURIComponent(name)}`);
        } catch (error) {
            if (error.status !== 404) throw error;
        }
    }
    if (plan.upsert) {
        const list = comments ?? (await gh.listComments(plan.number)).map(normalizeComment);
        const existing = findBotComment(list, config.botLogin, plan.upsert.kind);
        if (!existing) await gh.request('POST', `/issues/${plan.number}/comments`, { body: plan.upsert.body });
        else if (existing.comment.body !== plan.upsert.body) await gh.request('PATCH', `/issues/comments/${existing.comment.id}`, { body: plan.upsert.body });
    }
    for (const body of plan.comments) await gh.request('POST', `/issues/${plan.number}/comments`, { body });
    if (plan.close) await gh.request('PATCH', `/issues/${plan.number}`, { state: 'closed', state_reason: plan.close.stateReason });
}

export function writeSummary(markdown) {
    const target = process.env.GITHUB_STEP_SUMMARY;
    if (target) appendFileSync(target, `${markdown}\n`);
    else process.stdout.write(`${markdown}\n`);
}
