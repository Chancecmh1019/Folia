import type { FoliumSourceError, FoliumSourceFailureDetail } from '@folia/folium';
import { isQqError } from './qqEnv';
import { QQ_API_BASE_MISSING, QQ_API_NOT_RUNNING, readBackendMessage, readUpstreamRefusalCode } from './qqTransport';

// sources/qq/core/qqFailure.ts
// QQ 音樂要播放地址、讀歌單和專輯的歌曲沒有成功時交出的事實（describeFailure）。
// 後端的錯誤是什麼意思，只在這裡說（登入的那一份在 qqLoginFailure.ts，HTTP 狀態的讀法兩邊共用）。

/**
 * 401 和 404 之外的非 2xx：狀態碼在 requestQq 寫的那句話裡，後端的回答在 cause 裡；後端要求等多久（429 時帶著，
 * 在回答裡或 Retry-After 頭裡）照樣交出去，後端的原話（多數路由的 message，播放等路由的 500 只給 error）也交出去。
 * 不是這樣一個錯的回 null。
 */
export const qqStatusFailure = (error: FoliumSourceError & { cause?: unknown }): { httpStatus: number; retryAfterMs?: number; message?: string } | null => {
    const status = /^QQMusicApi request failed: (\d{3})$/.exec(error.message)?.[1];
    if (!status) return null;
    const answer = error.cause as { retryAfterMs?: unknown } | null | undefined;
    const wait = typeof answer?.retryAfterMs === 'number' ? answer.retryAfterMs : error.retryAfterMs;
    const said = readBackendMessage(answer);
    return {
        httpStatus: Number(status),
        ...(typeof wait === 'number' ? { retryAfterMs: wait } : {}),
        ...(said ? { message: said } : {}),
    };
};

// 後端對沒配好的能力回 501（serverless 入口缺少配置）：再試也一樣。
const HTTP_NOT_IMPLEMENTED = 501;

// 新路由的錯誤正文帶後端自己分的 `kind`（qq-music-api protocol/errors.js）。這幾種是 QQ 答了話、只是拒絕或答得不對：
// 算平臺拒絕，不自動重來，上游的數字碼一併交出。連不上 QQ（`network`）、QQ 回了非 200（`upstream-http`）和認不得的
// kind 都不在這裡，照共用的規則按 5xx 算連不上。
const REFUSED_KINDS: ReadonlySet<string> = new Set([
    'upstream-business', 'upstream-gateway', 'invalid-response',
    'device-limit', 'account-restricted', 'account-banned', 'account-binding', 'login-rejected',
]);

// 後端說話的那一處的碼，是一個數時。
const codeOf = (value: unknown): string | undefined => (
    value === undefined || value === null || !Number.isFinite(Number(value)) ? undefined : String(Number(value))
);

// 只有播放地址（'audio'）和讀集合的歌（'collection'）來這裡：宿主只為這兩種呼叫 describeFailure。
// 寫入（加歌、收藏、紅心）的失敗不經過這裡，所以下面的分法不用再按 operation 分。
export const describeQqFailure = (_operation: 'audio' | 'collection', error: unknown): FoliumSourceFailureDetail | null => {
    // 請求是裸 fetch：連不上時它拋 TypeError（Failed to fetch）。別的 TypeError 是讀回答時出的錯，不是網路。
    if (error instanceof TypeError && /fetch/i.test(error.message)) return { case: 'unreachable' };
    if (!isQqError(error)) return null;
    // 登入視窗叫它 local-service-unavailable（登入視窗重啟不了它）；在別處兩種本地服務說的是同一句。
    if (error.message.startsWith(QQ_API_NOT_RUNNING)) return { case: 'local-service-stopped' };
    if (error.message === QQ_API_BASE_MISSING) return { case: 'not-configured' };
    // 後端答了，沒給連結（qqProvider.ts）：它透出來的「可能」的原因在 cause 上。
    if (error.code === 'not-playable') {
        const likely = (error.cause as { likelyCause?: FoliumSourceFailureDetail['likelyCause'] } | null | undefined)?.likelyCause;
        return { case: 'no-audio', ...(likely ? { likelyCause: likely } : {}) };
    }
    const status = qqStatusFailure(error);
    if (status) {
        if (status.httpStatus === HTTP_NOT_IMPLEMENTED) return { case: 'not-configured', ...status };
        // 500（3.2.0 起帶憑證的舊路由也會回 502）只是後端的外殼：QQ 音樂其實答了話，只是拒絕了（QqProtocolError 的模板）。
        // 新路由的 502 帶 errorKey，是另一套回答，不在這裡認。
        const errorKey = (error.cause as { errorKey?: unknown } | null | undefined)?.errorKey;
        const shell = status.httpStatus === 500 || (status.httpStatus === 502 && typeof errorKey !== 'string');
        const refusal = shell ? readUpstreamRefusalCode(status.message ?? '') : undefined;
        if (refusal !== undefined) return { case: 'refused', ...status, ...(typeof refusal === 'number' ? { code: String(refusal) } : {}) };
        const answer = error.cause as { kind?: unknown; upstreamCode?: unknown } | null | undefined;
        if (status.httpStatus === 502 && typeof answer?.kind === 'string' && REFUSED_KINDS.has(answer.kind)) {
            const upstreamCode = codeOf(answer.upstreamCode);
            return { case: 'refused', ...status, ...(upstreamCode ? { upstreamCode } : {}) };
        }
        return status;
    }
    // 後端答了 200，QQ 音樂在回答的某一處拒絕了（qqTransport.ts 的 assertUpstreamAccepted）：那一處就是 cause。
    if (error.message.includes('was rejected upstream')) {
        const node = error.cause as { code?: unknown; subcode?: unknown; message?: unknown } | undefined;
        const code = codeOf(node?.code);
        const subcode = codeOf(node?.subcode);
        const said = typeof node?.message === 'string' ? node.message.trim() : '';
        return {
            ...(code ? { code } : {}),
            ...(subcode && subcode !== code ? { upstreamCode: subcode } : {}),
            ...(said ? { message: said } : {}),
        };
    }
    return null;
};
