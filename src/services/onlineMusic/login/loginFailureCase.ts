import { OnlineProviderError } from '../../../types/onlineMusic';
import type { LoginCaseId, LoginFailureDetail, LoginStep, ProviderErrorCode } from '../../../types/onlineMusic';
import type { LoginCase, LoginCaseAction, LoginCaseKind, LoginFailureFacts } from '../../../types/loginFailure';
import { isLoginRequestTimeout } from '@folia/folium-source-kit';
import { codeText } from '../../../utils/errorText';

// src/services/onlineMusic/login/loginFailureCase.ts
// 登入沒有成功時：把知道的事實拼在一起，再分成一種有名字的情況，登入視窗按情況給標題和操作。
// 這裡不認識任何平臺。某個平臺自己的狀態碼是什麼意思，由那個平臺的 adapter 說（`describeLoginFailure`
// 和 checkLogin 回的 `failure`）：它交出共用的事實，或者直接點名是哪一種情況。新增一個平臺不用改這個檔案。
// 情況、事實和失敗的型別在 src/types/loginFailure.ts。

// 'retry' 是重新來一次：掃碼登入是重新整理二維碼，瀏覽器登入是重新登入。
const CASES: Record<LoginCaseId, { kind: LoginCaseKind; action: LoginCaseAction | 'retry'; details: boolean }> = {
    'code-expired': { kind: 'A', action: 'refresh-code', details: false },
    'expired-after-scan': { kind: 'A', action: 'refresh-code', details: true },
    'browser-unfinished': { kind: 'A', action: 'sign-in-again', details: false },
    'not-authorized': { kind: 'A', action: 'sign-in-again', details: true },
    unreachable: { kind: 'B', action: 'retry', details: true },
    'no-answer': { kind: 'B', action: 'retry', details: true },
    refused: { kind: 'C', action: 'retry', details: true },
    'retry-later': { kind: 'C', action: 'wait-then-retry', details: true },
    // 賬號登入的裝置已經滿了：平臺拒絕，用的人在手機上退出不用的裝置之後再來一次。
    'device-limit': { kind: 'C', action: 'retry', details: true },
    // 掃碼用的 App 和選的登入方式對不上：平臺拒絕，用的人換對的 App 或改選登入方式之後再來一次。
    'wrong-scan-app': { kind: 'C', action: 'retry', details: true },
    // 本地服務沒有在跑：前一種可以在登入窗口裡重啟它，後一種不能，只能重來。
    'local-service-stopped': { kind: 'D', action: 'restart-service', details: true },
    'local-service-unavailable': { kind: 'D', action: 'retry', details: true },
    'cannot-listen': { kind: 'D', action: 'retry', details: true },
    'no-browser': { kind: 'E', action: 'retry', details: true },
    'browser-still-open': { kind: 'E', action: 'retry', details: true },
    'browser-closed-early': { kind: 'E', action: 'retry', details: true },
    'browser-unread': { kind: 'E', action: 'retry', details: true },
    'browser-not-opened': { kind: 'E', action: 'reopen-browser', details: true },
    'account-not-read': { kind: 'F', action: 'retry', details: true },
    unknown: { kind: 'G', action: 'retry', details: true },
};

export const LOGIN_CASE_IDS = Object.keys(CASES) as LoginCaseId[];

// 規則按這個順序看：點了名的情況，步驟，平臺要求等多久，HTTP 狀態（429 是稍後再試，5xx 是連不上，
// 別的 4xx 是平臺拒絕），沒有狀態的網路錯誤，平臺說的碼或話。
const caseIdOf = (facts: LoginFailureFacts): LoginCaseId => {
    if (facts.case) return facts.case;
    if (facts.step === 'open') return 'browser-not-opened';
    if (facts.step === 'account') return 'account-not-read';
    if (facts.step === 'wait') return facts.inBrowser ? 'browser-unfinished' : facts.scanned ? 'expired-after-scan' : 'code-expired';
    const status = facts.httpStatus;
    if (facts.retryAfterMs !== undefined || status === 429) return 'retry-later';
    if (status !== undefined && status >= 500) return 'unreachable';
    if (status !== undefined && status >= 400) return 'refused';
    if (facts.errorCode === 'network' && status === undefined) return 'unreachable';
    // 平臺自己說了話：它拒絕了這次登入。
    if (facts.code !== undefined || facts.message !== undefined) return 'refused';
    return 'unknown';
};

// 按事實分出是哪一種情況。provider 點了名的照它的；其餘按步驟和共用的事實分，都對不上就是原因不明。
// 平臺說了過多久才能再來一次時（`retryAfterMs`），重來的操作先等到那時：不然它只會撞上平臺的攔截。
export const loginCaseOf = (facts: LoginFailureFacts): LoginCase => {
    const id = caseIdOf(facts);
    const { kind, action, details } = CASES[id];
    const again = action === 'retry' ? (facts.inBrowser ? 'sign-in-again' : 'refresh-code') : action;
    const waits = facts.retryAfterMs !== undefined && (again === 'refresh-code' || again === 'sign-in-again');
    return { id, kind, action: waits ? 'wait-then-retry' : again, details };
};

// provider 對一個丟擲的錯的說法，記在那個錯上。
const describedErrors = new WeakMap<object, LoginFailureDetail>();

// omni 在登入的某一步拋錯時呼叫：把 provider 的說法留在錯上，錯本身原樣往外拋。
export const noteLoginFailure = (error: unknown, detail: LoginFailureDetail | null | undefined): void => {
    if (detail && typeof error === 'object' && error !== null) describedErrors.set(error, detail);
};

/**
 * 拼出一次登入失敗的事實。`detail` 是 provider 隨 error 狀態交出來的；`error` 是丟擲的錯：從它身上只取
 * provider 對它的說法（由 `noteLoginFailure` 留下）、它是不是撞上了時限、和它的共用程式碼。
 */
export const loginFailureFacts = (
    at: { step: LoginStep; inBrowser: boolean; scanned: boolean },
    source: { detail?: LoginFailureDetail; error?: unknown } = {},
): LoginFailureFacts => {
    const { error } = source;
    const detail = source.detail ?? (typeof error === 'object' && error !== null ? describedErrors.get(error) : undefined) ?? {};
    // provider 沒有點名時，撞上登入請求時限的錯是「沒有回應」；點的名不在表裡就是原因不明。
    const named = detail.case === undefined
        ? (isLoginRequestTimeout(error) ? 'no-answer' as const : undefined)
        : Object.hasOwn(CASES, detail.case) ? detail.case : 'unknown' as const;
    const wait = detail.retryAfterMs;
    const facts = {
        ...at,
        case: named,
        code: codeText(detail.code),
        message: typeof detail.message === 'string' && detail.message !== '' ? detail.message : undefined,
        httpStatus: Number.isInteger(detail.httpStatus) ? detail.httpStatus : undefined,
        upstreamCode: codeText(detail.upstreamCode),
        retryAfterMs: typeof wait === 'number' && Number.isFinite(wait) && wait >= 0 ? wait : undefined,
        mainCode: codeText(detail.mainCode),
        // 共用的代號是幾個固定的詞；一個 mod 自己造的錯可以在這裡放任何東西，只收字串和數。
        errorCode: error instanceof OnlineProviderError ? codeText(error.code) as ProviderErrorCode | undefined : undefined,
    };
    return Object.fromEntries(Object.entries(facts).filter(([, value]) => value !== undefined)) as unknown as LoginFailureFacts;
};
