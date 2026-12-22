import { describe, expect, it } from 'vitest';
import adapter from '../../../dev/coven/adapter.mjs';
import { canCloseForAeolian, knownIssues, triageFacts } from '../../../dev/coven/aeolianHooks.mjs';
import config from '../../../dev/coven/config.json';
import playbook from '../../../.github/triage/login-playbook.json';
import { renderMarker } from '../../../.github/scripts/triage/lib/comments.mjs';
import { aeolianAdapterOf, aeolianConfigOf } from '../../../packages/coven/src/aeolian/config.mjs';

// test/unit/coven/aeolianHooks.test.ts
// Aeolian 的 Folia 部分（dev/coven/aeolianHooks.mjs）：配置和適配層的 aeolian 段過得了 harness 的檢查，
// 已知問題從分類機器人的登入診斷表生成，分類機器人的結論從它的隱藏標記讀，關閉走它的護欄。

const issue = (overrides: Record<string, unknown> = {}) => ({
    number: 5, labels: ['aeolian: go'], state: 'open', association: 'NONE', assignees: 0, milestone: false, locked: false, ...overrides,
});

describe('folia aeolian config', () => {
    it('passes the harness checks', () => {
        const aeolian = aeolianConfigOf(config);
        expect(aeolian.labels.go.name).toBe('aeolian: go');
        expect(Object.keys(aeolian.agents)).toEqual(expect.arrayContaining(['claude-acp', 'agy-acp', 'codex-acp', 'claude-cli', 'codex-cli', 'agy-cli']));
        expect(() => aeolianAdapterOf(adapter, config)).not.toThrow();
        // 實現和 PR 評審打開了：兩個角色都要配，外部 PR 改依賴和 CI 的不在本機跑，previous host 的檢查不算
        expect(aeolian).toMatchObject({ implement: true, review: true });
        expect(Object.keys(aeolian.roles).sort()).toEqual(['reviewer', 'worker']);
        for (const role of ['worker', 'reviewer']) expect(aeolian.roles[role].agent).toBe('claude-acp');
        // claude-acp 寫級別用 Claude Code 自己的 auto 模式判斷許可權；別的代理來要許可權時交給判斷模型
        expect(aeolian.agents['claude-acp'].modes).toEqual({ 'read-only': 'default', write: 'auto' });
        expect(aeolian.judge).toMatchObject({ agent: 'claude-judge', model: 'haiku' });
        expect(aeolian.agents['claude-judge'].sessionMeta['read-only'].claudeCode.options.tools).toEqual([]);
        const unsafe = aeolian.unsafePaths.map((pattern: string) => new RegExp(pattern));
        for (const file of ['package.json', 'package-lock.json', '.github/workflows/ci.yml', 'vite.config.ts', 'vitest.config.mts']) expect(unsafe.some((rule: RegExp) => rule.test(file))).toBe(true);
        expect(unsafe.some((rule: RegExp) => rule.test('src/App.vue'))).toBe(false);
        expect(aeolian.ignoreChecks).toEqual([]);
        const extra = aeolian.extraUnsafePaths.map((pattern: string) => new RegExp(pattern));
        for (const file of ['dev/dedicatus/cli.mjs', 'dev/sources/typecheck.mjs', 'scripts/build.mjs']) expect(extra.some((rule: RegExp) => rule.test(file))).toBe(true);
        expect(aeolian.requiredChecks).toEqual(['^Run unit tests$', '^Typecheck sync-server$']);
    });

    it('rejects the old role names and a judge on an unknown agent', () => {
        const withRoles = (roles: object, extra: object = {}) => ({ ...config, aeolian: { ...config.aeolian, roles, ...extra } });
        expect(() => aeolianConfigOf(withRoles({ ...config.aeolian.roles, planner: { agent: 'claude-acp' } }))).toThrow(/planner 已经合并/);
        expect(() => aeolianConfigOf(withRoles({ worker: config.aeolian.roles.worker }))).toThrow(/reviewer/);
        expect(() => aeolianConfigOf(withRoles(config.aeolian.roles, { judge: { agent: 'nope' } }))).toThrow(/judge\.agent/);
    });
});

describe('folia aeolian hooks', () => {
    it('lists every known login cause from the playbook', () => {
        const text = knownIssues();
        for (const cause of playbook.causes) expect(text).toContain(cause.title);
    });

    it('reads the triage bot\'s own conclusion from its hidden marker', () => {
        const body = `${renderMarker({ kind: 'triage', module: 'playback', missing: ['version'], reason: '播放失敗' })}\n正文`;
        const facts = triageFacts([{ author: 'github-actions[bot]', body }, { author: 'someone', body: renderMarker({ kind: 'triage', module: 'fake' }) }]);
        expect(facts).toContain('模組：playback');
        expect(facts).toContain('version');
        expect(facts).not.toContain('fake');
        expect(triageFacts([])).toBeNull();
    });

    it('closes through the triage guard', () => {
        const timeline: unknown[] = [];
        const answer = { verdict: 'answer' };
        expect(canCloseForAeolian({ issue: issue(), verdict: answer, timeline, requestedBy: 'm' }).allowed).toBe(true);
        expect(canCloseForAeolian({ issue: issue({ association: 'OWNER' }), verdict: answer, timeline, requestedBy: 'm' }).allowed).toBe(false);
        expect(canCloseForAeolian({ issue: issue({ labels: ['bot: skip'] }), verdict: answer, timeline, requestedBy: 'm' }).allowed).toBe(false);
        const reopened = [{ event: 'reopened', actor: { login: 'x' }, created_at: '2026-12-01T00:00:00Z' }];
        expect(canCloseForAeolian({ issue: issue(), verdict: answer, timeline: reopened, requestedBy: 'm' }).allowed).toBe(false);
    });
});
