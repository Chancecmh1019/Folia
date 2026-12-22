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
    const outOfScope = config.outOfScope.map(item => `- 超出專案範圍：${item.description}（選 escalate，不要回答成使用者問題）`);
    return [...causes, ...outOfScope].join('\n');
}

/** 分類機器人在這個 issue 上已經給出的結論（它的隱藏標記裡存著）。 */
export function triageFacts(comments) {
    const { config } = triage();
    const found = findBotComment(comments, config.botLogin, 'triage');
    const state = found?.state ?? null;
    if (!state) return null;
    const lines = [];
    if (state.module) lines.push(`模組：${state.module}`);
    if (state.missing?.length) lines.push(`它認為缺的資訊：${state.missing.join('、')}`);
    if (state.providerRequest) lines.push('它認為這是新平臺接入請求');
    if (state.diagnosis?.causes?.length) lines.push(`登入診斷命中：${state.diagnosis.causes.join('、')}`);
    if (state.reason) lines.push(`它的分類理由：${state.reason}`);
    if (state.tldr?.length) lines.push(`摘要：${state.tldr.join('；')}`);
    const closes = comments.map(comment => parseMarker(comment.body)).filter(marker => marker?.kind === 'close');
    if (closes.length > 0) lines.push(`它曾經關閉過這個 issue（${closes.map(marker => marker.reason).join('、')}）`);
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
            about: 'Folia 是一箇中文為主的音樂播放器（Electron 桌面版為主，也有自行部署的網頁版），支援本機音樂庫、Navidrome 和網易雲、QQ 音樂、酷狗等線上音源，以歌詞視覺化（多種歌詞樣式）為特色。線上音源以音源模組的形式放在 `sources/<id>/`，模組 API 叫 Folium。',
            reading: [
                '- `README.md`：功能、安裝、各版本的差別。',
                '- `docs/technical.md`：網頁版部署和環境變數；`docs/qq-music-deployment.md`：QQ 音樂後端部署。',
                '- `sources/README.md` 和 `sources/<id>/README.md`：各音樂平臺的能力和限制。',
                '- `docs/CODEMAP.md`：程式碼地圖，判斷是不是缺陷、缺陷在哪時用它定位，再讀對應原始碼。',
                '- `src/i18n/locales/zh-TW.ts` 里的界面文字：回覆裡提到設定項時用介面上的原名。',
                '- 要動手實現時再讀 `docs/repository-layout.md`（目錄、模組邊界、提交和測試的規矩）和 `skills/development-workflow/SKILL.md`（嚴重度標準、什麼算簡單修復）。',
            ].join('\n'),
            knownIssues: knownIssues(),
            replyStyle: [
                '回覆的寫法：',
                '- 用 issue 的語言寫（中文 issue 用簡體中文）。先一句話說結論，再給編號的步驟。',
                '- 只寫能從儲存庫裡的文件或程式碼確認的事；版本號、設定項名字照儲存庫裡的寫。',
                '- 新平臺接入請求不是使用者問題：選 escalate。',
            ].join('\n'),
            scopeNote: 'Dedicatus 基線和 ESLint 抑制檔案不用寫：它們總是允許改，但只許變小。',
            criteria: [
                '   - 一項 `{"kind":"typecheck"}`。',
                '   - 一項 `{"kind":"dedicatus"}`：模組圖和改過的檔案的 ESLint 都沒有新的 error（和 CI 查的一樣）。',
                '   - 修缺陷要有能復現它的單測：`{"kind":"unit","target":["test/unit/…"]}`，寫要新加或要改的測試檔案（新檔案也寫進 `scope.paths`）。',
                '   - 一項 `{"kind":"review"}`：reviewer 讀 diff，確認修的是根因、沒有帶進迴歸。',
                '   - 改到介面或播放行為的，加一項 `{"kind":"preview"}`（瀏覽器預覽）或 `{"kind":"desktop"}`（桌面版），寫清真跑應用時要看的場景。只寫代理在本機就能跑通的場景（不用登入真實賬號、不用管理員身份、不換系統）。',
                '   - 要真實賬號登入、管理員身份、macOS 或 Linux、特定硬件才能看到的，寫一項 `{"kind":"manual"}`：寫清維護者要怎麼測、看什麼。有這一項的 PR 不會自動合併。',
            ].join('\n'),
            prTitle: '照 Conventional Commits，描述用中文，例如 `fix(lyrics): 歌詞來源切換後不再顯示舊歌詞`',
            extraRules: [
                '線上音源在 `sources/<id>/`（音源模組），平臺的介面變化、登入失效多半在那裡修；模組版本號由釋出流程管，不要寫進範圍。',
                '要改 `dev/coven/`、`packages/coven/`、`dev/dedicatus/` 的規則、`docs/repository-layout.md`、`skills/`、CI 或依賴的，是 R4。',
            ].join('\n'),
            steps: [
                '- 按 `skills/development-workflow` 的第 1–3 步做：讀相關程式碼 → 改 → 自檢。修缺陷先寫能復現它的單測，再修到它過。',
                '- 改了介面文字要同步所有語言的 `src/i18n/locales/`。',
            ].join('\n'),
            scopeException: '（Dedicatus 基線和 ESLint 抑制文件除外，它們只許變小）',
            selfChecks: '`npm run typecheck`、契約裡列的單測（`npx vitest run <文件>`）、`npm run dedicatus -- --all`',
            commitExample: 'fix(lyrics): 歌詞來源切換後不再顯示舊歌詞',
            forbidden: [
                '- 改 `dev/coven/`、`packages/coven/`、`dev/dedicatus/` 的規則、`docs/repository-layout.md`、`skills/`、`.github/`、`package.json`、鎖檔案。',
                '- 碰 `.dev-credentials/`。',
                '- 加 `eslint-disable`。',
            ].join('\n'),
        }),
        // reviewer：外部 PR 先只讀地看（screen）、評審 PR（reviewChecks）、複核 worker 的改動（evaluateChecks）
        reviewer: () => ({
            reading: [
                '- `docs/repository-layout.md`：目錄、模組邊界、提交和測試的規矩。',
                '- `skills/development-workflow/SKILL.md`：嚴重度標準。',
                '- `docs/CODEMAP.md`：模組圖。',
            ].join('\n'),
            reviewChecks: [
                '   - 跑 `npm run typecheck` 和改到的模組的單測；`npm run dedicatus -- --all` 看有沒有新的架構違規。',
                '   - 改了界面文字的，所有語言的 `src/i18n/locales/` 都要改；不能用各音樂平臺的商標 logo。',
            ].join('\n'),
            evaluateChecks: '   - review：修的是不是根因、有沒有帶進迴歸；單測是不是真的覆蓋了這個缺陷（沒修時會失敗）；有沒有出 `scope.paths`；有沒有新加的 `eslint-disable`、基線條目或抑制條目；介面文字是不是所有語言都改了。',
            severity: ' `skills/development-workflow` 的嚴重度標準',
            runApp: '必須真跑應用：瀏覽器預覽（開發伺服器 + `?skipStartup&mockSong`）或 skills/run-desktop，寫清做了什麼、看到了什麼；沒跑成就判不過。',
            screenNotes: [
                'Folia 的單測用 vitest（`test/`），型別檢查是 `vue-tsc`。`sources/<id>/` 是音源模組，正常會有對音樂平臺的網路請求，但只在執行時（應用裡）發，不在單測匯入時發。',
                '評審時會跑 `npm run typecheck`（`tsc` 加 `dev/sources/typecheck.mjs`）、單測（vitest 收集 `test/` 和各處的 `*.test.*`）和 `npm run dedicatus`（`dev/dedicatus/`）：這些被執行的檔案要重點看。`dev/`、`scripts/` 下的改動編排器已經先攔過，不會走到您這裡。',
            ].join('\n'),
        }),
    },
    prepare: text => prepareBodyForLlm(text, PREPARE_LIMITS),
    scrub: scrubCredentials,
    triageFacts,
    canClose: canCloseForAeolian,
};
