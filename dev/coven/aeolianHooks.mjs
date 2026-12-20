import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBotComment, parseMarker } from '../../.github/scripts/triage/lib/comments.mjs';
import { canClose } from '../../.github/scripts/triage/lib/guards.mjs';
import { summarizeTimeline } from '../../.github/scripts/triage/lib/model.mjs';
import { prepareBodyForLlm, scrubCredentials } from '../../.github/scripts/triage/lib/sanitize.mjs';
// dev/coven/aeolianHooks.mjs
// Aeolian 的 Folia 部分（適配層的 aeolian 段）：兩個角色（worker、reviewer）提示裡的專案片段、送進模型前的正文壓縮和憑據擦除、
// 分類機器人（.github/scripts/triage/）已有結論的摘要，以及關閉前的護欄。清洗和護欄直接用分類機器人的那一份，
// 已知問題從它的登入診斷表（login-playbook.json）和超範圍主題生成，不另抄一份。

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readJson = file => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));

let cached = null;
/** 分類機器人的配置和登入診斷表（只讀，程序內讀一次）。 */
function triage() {
    cached ??= { config: readJson('.github/triage/config.json'), playbook: readJson('.github/triage/login-playbook.json') };
    return cached;
}

/** worker 讀的正文比分類機器人寬：它要真的回答問題，報錯棧和復現步驟要多留一些。 */
const PREPARE_LIMITS = { headChars: 8000, tailChars: 2000, codeBlockMaxLines: 80 };

export function knownIssues() {
    const { config, playbook } = triage();
    const causes = playbook.causes.map(cause => [
        `- **${cause.title}**（${cause.providers.join(' / ') || '所有平台'}）：${cause.symptoms}`,
        ...cause.steps.map((step, index) => `  ${index + 1}. ${step}`),
    ].join('\n'));
    const outOfScope = config.outOfScope.map(item => `- 超出项目范围：${item.description}（选 escalate，不要回答成用户问题）`);
    return [...causes, ...outOfScope].join('\n');
}

/** 分類機器人在這個 issue 上已經給出的結論（它的隱藏標記裡存著）。 */
export function triageFacts(comments) {
    const { config } = triage();
    const found = findBotComment(comments, config.botLogin, 'triage');
    const state = found?.state ?? null;
    if (!state) return null;
    const lines = [];
    if (state.module) lines.push(`模块：${state.module}`);
    if (state.missing?.length) lines.push(`它认为缺的信息：${state.missing.join('、')}`);
    if (state.providerRequest) lines.push('它认为这是新平台接入请求');
    if (state.diagnosis?.causes?.length) lines.push(`登录诊断命中：${state.diagnosis.causes.join('、')}`);
    if (state.reason) lines.push(`它的分类理由：${state.reason}`);
    if (state.tldr?.length) lines.push(`摘要：${state.tldr.join('；')}`);
    const closes = comments.map(comment => parseMarker(comment.body)).filter(marker => marker?.kind === 'close');
    if (closes.length > 0) lines.push(`它曾经关闭过这个 issue（${closes.map(marker => marker.reason).join('、')}）`);
    return lines.length > 0 ? lines.join('\n') : null;
}

/**
 * 關閉前的護欄：分類機器人的 canClose，理由 aeolian。維護者是作者、有 assignee 或 milestone、鎖定、重開過、
 * 機器人關過、帶 announcement / bot: skip 的都不關，停下來等維護者。
 */
export function canCloseForAeolian({ issue, verdict, timeline, requestedBy }) {
    const { config } = triage();
    const normalized = {
        number: issue.number, labels: issue.labels, state: issue.state, authorAssociation: issue.association,
        assignees: issue.assignees, hasMilestone: issue.milestone, locked: issue.locked,
    };
    const history = summarizeTimeline(timeline, { botLogin: config.botLogin, labels: issue.labels });
    return canClose({
        reason: 'aeolian', issue: normalized, history: { ...history, maintainerCommented: false },
        evidence: { verdict: verdict.verdict, requestedBy, replied: true },
        // 幹跑時由 tracker 不寫，這裡照真跑判斷，幹跑的日誌才看得出真跑會不會關
        mode: 'live', closesSoFar: 0, config,
    });
}

export const aeolianHooks = {
    prompts: {
        // worker：第一輪判斷、寫契約、實現，之後的輪次按問題接著改
        worker: () => ({
            about: 'Folia 是一个中文为主的音乐播放器（Electron 桌面版为主，也有自行部署的网页版），支持本地音乐库、Navidrome 和网易云、QQ 音乐、酷狗等在线音源，以歌词可视化（多种歌词样式）为特色。在线音源以音源模组的形式放在 `sources/<id>/`，模组 API 叫 Folium。',
            reading: [
                '- `README.md`：功能、安装、各版本的差别。',
                '- `docs/technical.md`：网页版部署和环境变量；`docs/qq-music-deployment.md`：QQ 音乐后端部署。',
                '- `sources/README.md` 和 `sources/<id>/README.md`：各音乐平台的能力和限制。',
                '- `docs/CODEMAP.md`：代码地图，判断是不是缺陷、缺陷在哪时用它定位，再读对应源码。',
                '- `src/i18n/locales/zh-TW.ts` 里的界面文字：回复里提到设置项时用界面上的原名。',
                '- 要动手实现时再读 `docs/repository-layout.md`（目录、模块边界、提交和测试的规矩）和 `skills/development-workflow/SKILL.md`（严重度标准、什么算简单修复）。',
            ].join('\n'),
            knownIssues: knownIssues(),
            replyStyle: [
                '回复的写法：',
                '- 用 issue 的语言写（中文 issue 用简体中文）。先一句话说结论，再给编号的步骤。',
                '- 只写能从仓库里的文档或代码确认的事；版本号、设置项名字照仓库里的写。',
                '- 新平台接入请求不是用户问题：选 escalate。',
            ].join('\n'),
            scopeNote: 'Dedicatus 基线和 ESLint 抑制文件不用写：它们总是允许改，但只许变小。',
            criteria: [
                '   - 一项 `{"kind":"typecheck"}`。',
                '   - 一项 `{"kind":"dedicatus"}`：模块图和改过的文件的 ESLint 都没有新的 error（和 CI 查的一样）。',
                '   - 修缺陷要有能复现它的单测：`{"kind":"unit","target":["test/unit/…"]}`，写要新加或要改的测试文件（新文件也写进 `scope.paths`）。',
                '   - 一项 `{"kind":"review"}`：reviewer 读 diff，确认修的是根因、没有带进回归。',
                '   - 改到界面或播放行为的，加一项 `{"kind":"preview"}`（浏览器预览）或 `{"kind":"desktop"}`（桌面版），写清真跑应用时要看的场景。只写代理在本机就能跑通的场景（不用登录真实账号、不用管理员身份、不换系统）。',
                '   - 要真实账号登录、管理员身份、macOS 或 Linux、特定硬件才能看到的，写一项 `{"kind":"manual"}`：写清维护者要怎么测、看什么。有这一项的 PR 不会自动合并。',
            ].join('\n'),
            prTitle: '照 Conventional Commits，描述用中文，例如 `fix(lyrics): 歌词来源切换后不再显示旧歌词`',
            extraRules: [
                '在线音源在 `sources/<id>/`（音源模组），平台的接口变化、登录失效多半在那里修；模组版本号由发布流程管，不要写进范围。',
                '要改 `dev/coven/`、`packages/coven/`、`dev/dedicatus/` 的规则、`docs/repository-layout.md`、`skills/`、CI 或依赖的，是 R4。',
            ].join('\n'),
            steps: [
                '- 按 `skills/development-workflow` 的第 1–3 步做：读相关代码 → 改 → 自检。修缺陷先写能复现它的单测，再修到它过。',
                '- 改了界面文字要同步所有语言的 `src/i18n/locales/`。',
            ].join('\n'),
            scopeException: '（Dedicatus 基线和 ESLint 抑制文件除外，它们只许变小）',
            selfChecks: '`npm run typecheck`、契约里列的单测（`npx vitest run <文件>`）、`npm run dedicatus -- --all`',
            commitExample: 'fix(lyrics): 歌词来源切换后不再显示旧歌词',
            forbidden: [
                '- 改 `dev/coven/`、`packages/coven/`、`dev/dedicatus/` 的规则、`docs/repository-layout.md`、`skills/`、`.github/`、`package.json`、锁文件。',
                '- 碰 `.dev-credentials/`。',
                '- 加 `eslint-disable`。',
            ].join('\n'),
        }),
        // reviewer：外部 PR 先只讀地看（screen）、評審 PR（reviewChecks）、複核 worker 的改動（evaluateChecks）
        reviewer: () => ({
            reading: [
                '- `docs/repository-layout.md`：目录、模块边界、提交和测试的规矩。',
                '- `skills/development-workflow/SKILL.md`：严重度标准。',
                '- `docs/CODEMAP.md`：模块图。',
            ].join('\n'),
            reviewChecks: [
                '   - 跑 `npm run typecheck` 和改到的模块的单测；`npm run dedicatus -- --all` 看有没有新的架构违规。',
                '   - 改了界面文字的，所有语言的 `src/i18n/locales/` 都要改；不能用各音乐平台的商标 logo。',
            ].join('\n'),
            evaluateChecks: '   - review：修的是不是根因、有没有带进回归；单测是不是真的覆盖了这个缺陷（没修时会失败）；有没有出 `scope.paths`；有没有新加的 `eslint-disable`、基线条目或抑制条目；界面文字是不是所有语言都改了。',
            severity: ' `skills/development-workflow` 的严重度标准',
            runApp: '必须真跑应用：浏览器预览（开发服务器 + `?skipStartup&mockSong`）或 skills/run-desktop，写清做了什么、看到了什么；没跑成就判不过。',
            screenNotes: [
                'Folia 的单测用 vitest（`test/`），类型检查是 `vue-tsc`。`sources/<id>/` 是音源模组，正常会有对音乐平台的网络请求，但只在运行时（应用里）发，不在单测导入时发。',
                '评审时会跑 `npm run typecheck`（`tsc` 加 `dev/sources/typecheck.mjs`）、单测（vitest 收集 `test/` 和各处的 `*.test.*`）和 `npm run dedicatus`（`dev/dedicatus/`）：这些被执行的文件要重点看。`dev/`、`scripts/` 下的改动编排器已经先拦过，不会走到你这里。',
            ].join('\n'),
        }),
    },
    prepare: text => prepareBodyForLlm(text, PREPARE_LIMITS),
    scrub: scrubCredentials,
    triageFacts,
    canClose: canCloseForAeolian,
};
