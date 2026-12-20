// .github/scripts/triage/lib/login-diagnosis.mjs
// 掃碼登入診斷：從 issue 裡取出 Folia 生成的診斷報告，按維護者維護的已知原因表（login-playbook.json）做確定性匹配，
// 再與 LLM 的判斷合併成一份寫進 bot 狀態的診斷結果。純函式；LLM 呼叫在 io/run-issue.mjs。

import { scrubCredentials, truncateHeadTail } from './sanitize.mjs';

const REPORT_RE = /### Folia QR login diagnostics\s*```[^\n]*\n([\s\S]*?)```/g;
const ID_RE = /^[a-z0-9-]+$/;

// 校驗已知原因表並預編譯匹配規則；結構不對直接 throw，與 config.json 的處理一致。
export function validatePlaybook(playbook) {
    if (!playbook || typeof playbook !== 'object') throw new Error('login playbook: 不是对象');
    if (playbook.version !== 1) throw new Error(`login playbook: 不支持的 version ${playbook.version}`);
    for (const key of ['minConfidence', 'maxCauses', 'reportChars', 'descriptionChars']) {
        if (typeof playbook[key] !== 'number') throw new Error(`login playbook: 缺少数字字段 ${key}`);
    }
    if (!Array.isArray(playbook.causes)) throw new Error('login playbook: causes 必须是数组');
    const seen = new Set();
    for (const cause of playbook.causes) {
        if (!ID_RE.test(cause.id ?? '') || seen.has(cause.id)) throw new Error(`login playbook: id 非法或重复 ${cause.id}`);
        seen.add(cause.id);
        if (!Array.isArray(cause.providers) || !Array.isArray(cause.match)) throw new Error(`login playbook: ${cause.id} 缺少 providers / match`);
        if (!cause.title || !cause.symptoms || !Array.isArray(cause.steps) || cause.steps.length === 0) {
            throw new Error(`login playbook: ${cause.id} 缺少 title / symptoms / steps`);
        }
        // match 每一項是一條正則，或一組必須同時命中的正則。
        cause.matchers = cause.match.map(item => (Array.isArray(item) ? item : [item]).map(source => new RegExp(source, 'im')));
    }
    return playbook;
}

export const causeAppliesTo = (cause, provider) => cause.providers.length === 0 || cause.providers.includes(provider);

// 取出 issue 正文與作者補充評論裡的最後一份診斷報告（程式碼塊內的原文）；沒有就返回 null。
export function extractQrReport(texts) {
    let last = null;
    for (const text of texts) {
        for (const match of String(text ?? '').matchAll(REPORT_RE)) last = match[1].trim();
    }
    return last || null;
}

export const stripQrReports = text => String(text ?? '').replace(REPORT_RE, '').replace(/### Folia QR login diagnostics/g, '');

// 確定性匹配：返回命中的已知原因 id，按表內順序。
export function matchPlaybook(report, provider, playbook) {
    return playbook.causes
        .filter(cause => causeAppliesTo(cause, provider))
        .filter(cause => cause.matchers.some(group => group.every(pattern => pattern.test(report))))
        .map(cause => cause.id);
}

// 送進 LLM 的報告：擦憑據、去掉呼叫棧行（只佔 token，原因在上一行的錯誤原文裡），再按頭尾截斷。
export function reportForLlm(report, maxChars) {
    const compact = scrubCredentials(report)
        .split('\n')
        .filter(line => !/^\s+at\s+\S/.test(line))
        .join('\n');
    const head = Math.floor(maxChars * 0.7);
    return truncateHeadTail(compact, head, maxChars - head);
}

// 合併規則命中與 LLM 判斷，得到寫進 bot 狀態的診斷結果。
// LLM 不可用時：報告沒變就沿用上一次的 LLM 結論，否則只保留規則命中。返回 null 表示沒有任何可說的內容。
export function mergeDiagnosis({ reportHash, ruleCauses, llm, previous, playbook }) {
    const source = llm?.status === 'ok'
        ? { kind: 'llm', value: llm.value }
        : previous?.source === 'llm' && previous.reportHash === reportHash
            ? { kind: 'llm', value: { causes: previous.llmCauses ?? [], analysis: previous.analysis, suggestions: previous.suggestions ?? [], needsMaintainer: previous.needsMaintainer } }
            : { kind: 'rules', value: null };
    const llmCauses = (source.value?.causes ?? [])
        .filter(item => item.confidence >= playbook.minConfidence)
        .map(item => item.id);
    const causes = [...new Set([...ruleCauses, ...llmCauses])].slice(0, playbook.maxCauses);
    const analysis = source.value?.analysis || null;
    const suggestions = source.value?.suggestions ?? [];
    if (!causes.length && !analysis && !suggestions.length) return null;
    return {
        reportHash,
        source: source.kind,
        causes,
        ruleCauses,
        llmCauses: source.value?.causes ?? [],
        analysis,
        suggestions,
        needsMaintainer: source.value?.needsMaintainer ?? null,
    };
}
