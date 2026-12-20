import type { FoliumSourceLoginFailure, FoliumSourceLoginStep } from '@folia/folium';
import { QQ_WEB_SIGN_IN_UNCONFIGURED } from './qqBackendDeclaration';
import { isQqError } from './qqEnv';
import { QQ_API_NOT_RUNNING } from './qqTransport';
import { qqStatusFailure } from './qqFailure';

// sources/qq/core/qqLoginFailure.ts
// QQ 音樂登入失敗時交給登入視窗的事實。後端的錯誤是什麼意思，只在這裡說。

// 登入的某一步拋了錯（都出自 qqTransport.ts 的 requestQq）。
export const describeQqLoginFailure = (_step: FoliumSourceLoginStep, error: unknown): FoliumSourceLoginFailure | null => {
    // 請求是裸 fetch：連不上時它拋 TypeError。
    if (error instanceof TypeError) return { case: 'unreachable' };
    if (!isQqError(error)) return null;
    if (error.message === QQ_WEB_SIGN_IN_UNCONFIGURED) return { case: 'refused', mainCode: 'web-sign-in-not-configured' };
    if (error.message.startsWith(QQ_API_NOT_RUNNING)) return { case: 'local-service-unavailable' };
    const status = qqStatusFailure(error);
    // 502 而回答裡沒有 QQ 的碼：後端沒能連上 QQ（斷網時就是這樣），不是 QQ 拒絕了。後端照樣要過一會才肯再給
    // 二維碼，等多久留在事實裡，重來的操作先等。
    const upstreamCode = (error.cause as { upstreamCode?: unknown } | null | undefined)?.upstreamCode;
    if (status?.httpStatus === 502 && upstreamCode === undefined) return { case: 'unreachable', ...status };
    return status;
};

/**
 * login_qr_check 回了 801 到 803 之外的狀態碼。800 帶著 upstreamCode 時是上游要求稍後再試（`wait`），
 * 不是二維碼過期；`upstreamCode` 是上游的風控編號，照舊不解釋它的意思。
 */
export const qqCheckFailure = (response: any, wait = false): FoliumSourceLoginFailure => {
    const code = Number(response?.code);
    return {
        ...(wait ? { case: 'retry-later' as const } : {}),
        ...(Number.isFinite(code) ? { code: String(code) } : {}),
        ...(typeof response?.message === 'string' && response.message ? { message: response.message } : {}),
        ...(response?.upstreamCode === undefined ? {} : { upstreamCode: String(response.upstreamCode) }),
        ...(typeof response?.retryAfterMs === 'number' ? { retryAfterMs: response.retryAfterMs } : {}),
    };
};

// 平臺拒絕了這次登入、原因在賬號本身的那幾種（被封、受限、繫結有問題）：登入視窗用 Folia 自己的話說
// 怎麼回事、該做什麼（qqProvider.ts 的 caseNotes），不引後端的英文預設，也不說稍後重試會好。
const QQ_ACCOUNT_HINT_NOTES: Readonly<Record<string, string>> = {
    'login.account-banned': 'login.case.accountBanned',
    'login.account-restricted': 'login.case.accountRestricted',
    'login.account-binding': 'login.case.accountBinding',
};

/** 賬號本身的問題那幾種 hint 在登入視窗說的那一句（模組文字的 key）；別的 key 和沒有 key 是 undefined。 */
export const qqAccountHintNote = (key: string | null | undefined): string | undefined => (
    key && Object.hasOwn(QQ_ACCOUNT_HINT_NOTES, key) ? QQ_ACCOUNT_HINT_NOTES[key] : undefined
);

/**
 * 800 失敗帶的 `failureHint`（qq-music-api 3.3.3 起）：`key` 是固定的，`message` 是後端給人看的英文原話。
 * 登入太頻繁是稍後再試；`login.rejected` 是 refused，引後端的原話；賬號本身的問題（qqAccountHintNote）也是 refused，
 * 引的仍是回答本身的原話，該怎麼做由登入視窗按 QQ 的 caseNotes 說；用 QQ 音樂 App 掃了手機 QQ 的碼是 wrong-scan-app，
 * 同樣由 caseNotes 說。認不出的 key 和沒有 hint 的回 null，照舊按別的欄位分。
 * 登入裝置已滿不在這裡：它在 qqProvider.ts 裡先認出來。
 * `channel` 是這張碼走的通道：後端認掃錯 App 時不看通道，可 `qqmusic` 的碼三種 App 都能掃，那裡說掃錯了不成立，
 * 回 null 照一般的拒絕處理。不知道通道時照舊。
 * 後端給的 `retryAfterMs` 都留著：失敗之後後端在那之前不給新碼（qrService 的 backoff），重來要先等。
 */
export const qqHintFailure = (response: any, channel?: string): FoliumSourceLoginFailure | null => {
    const hint = response?.failureHint;
    const key = typeof hint?.key === 'string' ? hint.key : '';
    if (key === 'login.rate-limited') return qqCheckFailure(response, true);
    if (key === 'login.wrong-scan-app') return channel === 'qqmusic' ? null : { ...qqCheckFailure(response), case: 'wrong-scan-app' };
    if (qqAccountHintNote(key)) return { ...qqCheckFailure(response), case: 'refused' };
    if (key !== 'login.rejected') return null;
    const said = typeof hint?.message === 'string' ? hint.message.trim() : '';
    return { ...qqCheckFailure(response), case: 'refused', ...(said ? { message: said } : {}) };
};
