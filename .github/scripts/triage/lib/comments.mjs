// .github/scripts/triage/lib/comments.mjs
// bot 評論的模板與隱藏 marker。marker 裡存 bot 自己的狀態（追問時間、模組、TL;DR 等），
// 下一次執行靠它 upsert 同一條評論，不刷屏。所有對外文字都出自這裡的固定模板。

const MARKER_PREFIX = '<!-- folia-triage:v1 ';
const MARKER_RE = /<!-- folia-triage:v1 (\{[\s\S]*?\}) -->/;

export function renderMarker(state) {
    // JSON 裡出現 `-->` 會提前結束 HTML 註釋，把 `>` 轉義掉。
    return `${MARKER_PREFIX}${JSON.stringify(state).replace(/>/g, '\\u003e')} -->`;
}

export function parseMarker(body) {
    const match = MARKER_RE.exec(String(body ?? ''));
    if (!match) return null;
    try {
        const state = JSON.parse(match[1]);
        return state && typeof state === 'object' && typeof state.kind === 'string' ? state : null;
    } catch {
        return null;
    }
}

export const hasMarker = body => String(body ?? '').includes('<!-- folia-triage');

// 在評論列表裡找 bot 自己發的、指定 kind 的最新一條。
export function findBotComment(comments, botLogin, kind) {
    for (let index = comments.length - 1; index >= 0; index -= 1) {
        const comment = comments[index];
        if (comment.author !== botLogin) continue;
        const state = parseMarker(comment.body);
        if (state?.kind === kind) return { comment, state };
    }
    return null;
}

const FOOTER = '<sub>由 triage bot 自動處理。判斷有誤請直接回覆，維護者會複核。</sub>';

const MISSING_ITEMS = {
    version: 'Folia 版本號：開啟 Folia，點選左上角問號按鈕，複製中間一行表示版本號的文字',
    deployment: '部署型別：electron 桌面版 / cloudflare / 其他線上部署',
    errorLog: '報錯資訊：按 `Ctrl+Shift+I` 開啟 devtools，切到 console，重現問題後複製紅色報錯（或截圖）',
    description: '問題描述與重現步驟',
    qrDiagnostics: '掃碼診斷資訊：Folia 已把診斷複製到剪貼簿，直接貼上到這裡即可',
};

export const PROVIDER_REQUEST_TEXT = '新增音樂平台需要相應的 API 後端。我們會盡可能支援使用者需求較高的平臺，但這類功能需要較長時間評估，因此無法保證實現。';

// 掃碼登入診斷段落。已知原因的處理步驟出自維護者寫的 login-playbook.json；
// AI 只貢獻 analysis 與 suggestions 兩段文字（已在 schema.mjs 無害化），並明確標註來源。
export function renderDiagnosisSection(diagnosis, playbook) {
    const byId = new Map(playbook.causes.map(cause => [cause.id, cause]));
    const causes = diagnosis.causes.map(id => byId.get(id)).filter(Boolean);
    const suggestions = diagnosis.suggestions ?? [];
    if (!causes.length && !diagnosis.analysis && !suggestions.length) return null;
    const lines = ['### 登入問題初步診斷'];
    lines.push(diagnosis.analysis
        ? `> 以下分析由 AI 根據診斷報告自動生成，可能不準確，維護者會複核。\n\n${diagnosis.analysis}`
        : '根據診斷報告自動匹配到以下已知問題，維護者會複核。');
    causes.forEach((cause, index) => {
        const heading = causes.length > 1 ? `可能原因 ${index + 1}` : '可能原因';
        lines.push(`**${heading}：${cause.title}**\n${cause.steps.map((step, n) => `${n + 1}. ${step}`).join('\n')}`);
    });
    if (suggestions.length) {
        lines.push(`**${causes.length ? '其他排查建議' : '排查建議'}**（AI 生成）\n${suggestions.map(item => `- ${item}`).join('\n')}`);
    }
    lines.push(diagnosis.needsMaintainer
        ? '自動診斷不能完全解釋這個問題，維護者會進一步排查。可以先試試上面的方法，有新進展請直接回覆。'
        : '按上面的方法處理後如果已經能正常登入，可以直接關閉本 issue；仍然失敗請回覆說明，維護者會跟進。');
    return lines.join('\n\n');
}

// 截止日期按北京時間寫給人看（儲存庫以中文使用者為主）。
const beijingDate = iso => new Date(Date.parse(iso) + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);

// 請作者拆分或改寫的段落。只說內容的問題，不揣測是怎麼寫出來的：判斷可能有誤，措辭要經得起誤判。
export function renderRewriteSection({ deadline, days }) {
    return [
        '### 請拆分或改寫這個 issue',
        '這個 issue 一次提出了很多項彼此獨立的需求，維護者沒法逐條討論、評估和跟進。請二選一：',
        '- 改寫成**一個**具體的需求：說明您遇到的實際場景、現在哪裡不方便、希望怎樣改，其餘的先刪掉；',
        '- 或者把每一項拆成單獨的 issue 分別提交，再把這裡改成其中一項。',
        '',
        `請在 ${days} 天內（北京時間 ${beijingDate(deadline)} 前）編輯這個 issue，改好後標記會自動撤掉；到期仍未修改將自動關閉。`,
    ].join('\n');
}

export function renderRewriteComment({ at, deadline, days }) {
    return [renderMarker({ kind: 'rewrite', at }), renderRewriteSection({ deadline, days }), FOOTER].join('\n\n');
}

// 統一的 triage 評論。sections 裡每一項都可預設，預設就不渲染對應段落。
export function renderTriageComment({ state, module, moduleDescription, tldr, diagnosis, playbook, providerRequest, missing, infoReceived, related, reason, rateLimited, rewrite, rewriteReceived }) {
    const parts = [renderMarker(state)];
    if (module) {
        parts.push(`**初步歸屬模組**：\`${module}\`（${moduleDescription}）\n<sub>自動判斷，如有誤維護者可直接修改 \`module: *\` 標籤。</sub>`);
    }
    if (tldr?.length) {
        parts.push(`### TL;DR\n> 由 AI 自動生成，可能不準確，以原文為準。\n\n${tldr.map(line => `- ${line}`).join('\n')}`);
    }
    const diagnosisSection = diagnosis && playbook ? renderDiagnosisSection(diagnosis, playbook) : null;
    if (diagnosisSection) parts.push(diagnosisSection);
    if (providerRequest) {
        const lines = [PROVIDER_REQUEST_TEXT];
        for (const issue of providerRequest.inProgress) lines.push(`相關平臺的支援正在開發中，進度見 #${issue}。`);
        parts.push(`### 關於新平臺支援\n${lines.join('\n\n')}`);
    }
    if (rewrite) parts.push(renderRewriteSection(rewrite));
    else if (rewriteReceived) parts.push('### 請拆分或改寫這個 issue\n已收到修改，等待維護者處理。');
    if (missing?.length) {
        parts.push(`### 需要補充的資訊\n為了定位問題，請補充以下內容（編輯 issue 或直接回覆都可以）：\n${missing.map(key => `- [ ] ${MISSING_ITEMS[key]}`).join('\n')}\n\n超過 14 天未補充，issue 會被自動關閉。`);
    } else if (infoReceived) {
        parts.push('### 需要補充的資訊\n已收到補充資訊，等待維護者處理。');
    }
    if (related?.length) {
        parts.push(`### 可能相關\n${related.map(number => `- #${number}`).join('\n')}`);
    }
    if (rateLimited) {
        parts.push('<sub>當前自動分類請求較多，詳細分類稍後補充。</sub>');
    }
    if (reason) {
        parts.push(`<details><summary>分類依據</summary>\n\n${reason}\n\n</details>`);
    }
    parts.push(FOOTER);
    return parts.join('\n\n');
}

// 作者後來補了診斷報告時單獨回一條：更新 triage 評論不會觸發通知，使用者看不到。
export function renderDiagnosisComment({ at, reportHash, section }) {
    return [renderMarker({ kind: 'diagnosis', reportHash, at }), section, FOOTER].join('\n\n');
}

const CLOSE_TEXT = {
    'qr-aggregate': ({ target }) => `這份掃碼登入診斷與 #${target} 屬於同一類問題，已合併到 #${target} 統一跟蹤。如果您認為是不同的問題，請直接回覆說明。`,
    'web-deployment': ({ causes }) => [
        '這份診斷來自自行部署的網頁版：登入失敗是因為這個網站沒有配置音樂平臺的 API 服務，或者連不上它。這是部署配置問題，不是 Folia 本身的 bug，已關閉。',
        '如果您只是在使用別人部署的網站，請把診斷報告交給這個網站的部署者；如果您就是部署者，可以按下面的步驟處理：',
        ...causes.map(cause => `**${cause.title}**\n${cause.steps.map((step, n) => `${n + 1}. ${step}`).join('\n')}`),
        '在官方版本（Folia GitHub Releases 的桌面版，或官方 Docker 映像檔）上也能重現的話，請用官方版本重新生成診斷後回覆，維護者會複核。',
    ].join('\n\n'),
    'unofficial-build': () => [
        '診斷報告顯示這不是 Folia 儲存庫 CI 建置的官方版本，也不是文件裡的自部署方式（`build: unofficial`），可能是他人打包、fork 或修改過的版本，本儲存庫無法排查其中的問題，已關閉。',
        '請將問題回報給這個版本的提供者。如果在官方版本（Folia GitHub Releases 的桌面版，或官方 Docker 映像檔）上也能重現，請用官方版本重新生成診斷後回覆，維護者會複核。',
    ].join('\n\n'),
    duplicate: ({ target }) => `該 issue 與 #${target} 重複，已關閉，請在 #${target} 繼續討論。`,
    invalid: () => '該 issue 沒有有效內容，已關閉。請按模板重新填寫後回覆，或重新提交。',
    out_of_scope: ({ topicDescription }) => `該請求屬於「${topicDescription}」，超出 Folia 專案範圍，已關閉。`,
    'needs-info-timeout': ({ days }) => `超過 ${days} 天未補充所需資訊，已自動關閉。補充資訊後回覆即可，維護者會複核。`,
    'rewrite-timeout': ({ days }) => `超過 ${days} 天沒有拆分或改寫，已自動關閉。歡迎把其中最重要的一項需求單獨整理成新的 issue 提交。`,
    stale: ({ days }) => `該 issue 被標記為 stale 后 ${days} 天仍無活動，已自動關閉。如果問題依然存在，請回覆說明。`,
};

export function renderCloseComment(reason, details) {
    return [renderMarker({ kind: 'close', reason, at: details.at }), CLOSE_TEXT[reason](details), FOOTER].join('\n\n');
}

export function renderStaleComment({ at, inactiveDays, closeAfterDays, willClose, isPullRequest = false }) {
    const tail = willClose ? `${closeAfterDays} 天內仍無活動將自動關閉。` : `${isPullRequest ? 'PR' : '這類 issue'}不會被自動關閉。`;
    return [renderMarker({ kind: 'stale', at }), `該條目已 ${inactiveDays} 天無活動，標記為 stale。${tail}回覆即可取消標記。`, FOOTER].join('\n\n');
}

export function renderPrComment({ state, titleHint, pausedHits, scope }) {
    const parts = [renderMarker(state)];
    if (titleHint) {
        parts.push('### 標題格式\nPR 標題建議使用 `型別(範圍): 描述` 的格式，例如 `fix(qq): 修復掃碼登入失敗`。型別可選 feat / fix / docs / refactor / perf / test / chore。');
    }
    for (const hit of pausedHits ?? []) {
        const files = hit.files.slice(0, 10).map(file => `- \`${file}\``).join('\n');
        const more = hit.files.length > 10 ? `\n- …以及另外 ${hit.files.length - 10} 個檔案` : '';
        parts.push(`### 涉及暫停接受的區域\n根据 #${hit.announcement}${hit.note ? `（${hit.note}）` : ''}，以下改動所在區域暫停接受 PR，合併前請先與維護者確認：\n${files}${more}`);
    }
    if (scope) {
        parts.push(`### 改動規模\n排除 lockfile、程式碼地圖和快照後，本 PR 改動 ${scope.lines} 行、${scope.files} 個檔案，超過建議上限（${scope.maxLines} 行 / ${scope.maxFiles} 個檔案）。建議拆成多個獨立的 PR，便於審閱。`);
    }
    if (parts.length === 1) parts.push('之前提示的問題已解決。');
    parts.push(FOOTER);
    return parts.join('\n\n');
}

export function renderBreakerNotice({ windowKey, reasons, at }) {
    return [renderMarker({ kind: 'breaker', windowKey, at }), `**triage 熔斷已觸發**（${windowKey}）\n\n${reasons.map(reason => `- ${reason}`).join('\n')}\n\n熔斷期間新 issue 只走確定性規則，並打上 \`bot: rate-limited\`，解除後由定時任務補跑分類。`].join('\n\n');
}
