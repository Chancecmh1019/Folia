import { OnlineProviderError } from '../../../types/onlineMusic';
import type { OnlineFailureCaseId, OnlineFailureDetail, OnlineFailureOperation, OnlineProviderId, ProviderErrorCode } from '../../../types/onlineMusic';
import { codeText } from '../../../utils/errorText';
import { OnlineRequestTimeout } from './onlineRequestLimit';

// src/services/onlineMusic/failure/onlineFailureCase.ts
// 一首線上歌拿不到播放地址、一個集合讀不出歌曲，或者媒體元素放不了一首線上歌時：把知道的事實拼在一起，
// 再分成一種有名字的情況。提示條和集合的空白處按情況說發生了什麼、該做什麼，再引平臺的原話（onlineFailureTexts.ts）。
// 這裡不認識任何平臺，和登入失敗的分法一樣（login/loginFailureCase.ts）：某個平臺自己的狀態碼是什麼意思，
// 由那個平臺的 adapter 說（`describeFailure`）。新增一個平臺不用改這個檔案。

// 一次失敗的全部事實：provider 交出來的，加上丟擲的錯的共用程式碼。丟擲的錯自己的那句話不在裡面：它多半是
// Folia 自己的英文，只進日誌（logOnlineFailure）。
export interface OnlineFailureFacts extends OnlineFailureDetail {
    // 丟擲的是 OnlineProviderError 時它的 code。
    errorCode?: ProviderErrorCode;
    // 請求到了時限也沒有回答（onlineRequestLimit.ts）。
    timedOut?: boolean;
}

export interface OnlineFailure {
    case: OnlineFailureCaseId;
    // 'media'：地址拿到了，媒體元素卻放不了，重新要地址也沒有用。
    operation: OnlineFailureOperation | 'media';
    providerId?: OnlineProviderId;
    facts: OnlineFailureFacts;
}

// stops：播放時停下，不往下一首跳（用的人自己能處理的幾種：登入、會員、購買、許可權、試聽、地區，和換到桌面版
// 或配好服務才能放的）。
// retry：沒有下一首可跳時給一個「重試」（再要一次可能就好了的幾種）。
// unplayable：「無法播放時自動跳過」開啟時也倒數跳過的停下的幾種：這首歌在這個賬號上放不了，跳過它，
// 下一首多半能放。登入和服務沒配好不在裡面：登入了、配好了這首就能放，下一首也一樣放不了。
const CASES: Record<OnlineFailureCaseId, { stops: boolean; retry: boolean; unplayable?: true }> = {
    unreachable: { stops: false, retry: true },
    'local-service-stopped': { stops: false, retry: true },
    'retry-later': { stops: false, retry: false },
    'sign-in-needed': { stops: true, retry: false },
    // 平臺不讓這個賬號播放（不是哪一首）：和登入一樣停下，跳到下一首也一樣放不了。
    'account-refused': { stops: true, retry: false },
    'subscription-required': { stops: true, retry: false, unplayable: true },
    'purchase-required': { stops: true, retry: false, unplayable: true },
    'entitlement-required': { stops: true, retry: false, unplayable: true },
    'preview-only': { stops: true, retry: false, unplayable: true },
    'region-restricted': { stops: true, retry: false, unplayable: true },
    'not-configured': { stops: true, retry: false },
    // 只有平臺的記錄說它下架了才是這一種（getAvailability），或者 provider 自己點名。
    'taken-down': { stops: false, retry: false },
    'no-audio': { stops: false, retry: false },
    'audio-unplayable': { stops: false, retry: false },
    'not-public': { stops: false, retry: false },
    refused: { stops: false, retry: true },
    unknown: { stops: false, retry: true },
};

export const ONLINE_FAILURE_CASE_IDS = Object.keys(CASES) as OnlineFailureCaseId[];

/**
 * 這次失敗停不停下播放。`autoSkipUnplayable` 是「無法播放時自動跳過」那個設定，由呼叫的地方在失敗的那一刻讀出來：
 * 開啟時，這首歌在這個賬號上放不了的幾種也照別的失敗一樣倒數跳過。
 */
export const stopsPlayback = (shown: OnlineFailure, autoSkipUnplayable = false): boolean => (
    CASES[shown.case].stops && !(autoSkipUnplayable && CASES[shown.case].unplayable)
);
export const offersRetry = (shown: OnlineFailure): boolean => CASES[shown.case].retry;

/**
 * 要地址的請求連不上時，先自己再要幾次，每次之前等這麼久；都不行才告訴用的人。到了時限的請求只再要一次：
 * 它已經等過很久了。別的情況再要一次也一樣，不自動重來。
 */
export const autoRetryDelaysMs = (shown: OnlineFailure): readonly number[] => (
    shown.case !== 'unreachable' ? [] : shown.facts.timedOut ? [2000] : [1000, 3000]
);

// 共用程式碼裡用的人自己能處理的那幾種：它們直接就是那一種情況。
const REFUSAL_CASES: Partial<Record<ProviderErrorCode, OnlineFailureCaseId>> = {
    'auth-required': 'sign-in-needed',
    'subscription-required': 'subscription-required',
    'preview-only': 'preview-only',
    'region-restricted': 'region-restricted',
    'not-public': 'not-public',
};

// 規則按這個順序看：共用程式碼裡的拒絕（adapter 自己認定的登入失效，比 provider 對同一個錯的轉述準），
// 點了名的情況，平臺要求等多久，HTTP 狀態（429 是稍後再試，5xx 是連不上，別的 4xx 是平臺拒絕），
// 沒有狀態的網路錯誤，平臺沒給播放地址，平臺說的碼或話。
const caseIdOf = (facts: OnlineFailureFacts): OnlineFailureCaseId => {
    const refusal = facts.errorCode && REFUSAL_CASES[facts.errorCode];
    if (refusal) return refusal;
    if (facts.case) return facts.case;
    const status = facts.httpStatus;
    if (facts.retryAfterMs !== undefined || status === 429) return 'retry-later';
    if (status !== undefined && status >= 500) return 'unreachable';
    if (status !== undefined && status >= 400) return 'refused';
    if (facts.errorCode === 'network') return 'unreachable';
    if (facts.errorCode === 'not-playable') return 'no-audio';
    // 平臺自己說了話：它拒絕了這次請求。
    if (facts.code !== undefined || facts.message !== undefined) return 'refused';
    return 'unknown';
};

// provider 對一個丟擲的錯的說法，記在那個錯上。
const describedErrors = new WeakMap<object, OnlineFailureDetail>();

// omni 在要地址、讀集合拋錯時呼叫：把 provider 的說法留在錯上，錯本身原樣往外拋。
export const noteOnlineFailure = (error: unknown, detail: OnlineFailureDetail | null | undefined): void => {
    if (detail && typeof error === 'object' && error !== null) describedErrors.set(error, detail);
};

const LIKELY_CAUSES = new Set<NonNullable<OnlineFailureDetail['likelyCause']>>(['sign-in', 'subscription', 'region']);

const withoutEmpty = <T extends object>(value: T): T => (
    Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as T
);

/**
 * 拼出一次失敗並分出情況。`detail` 是呼叫的地方自己知道的（沒有地址時的 `{ case: 'no-audio' }`）；`error` 是丟擲的錯：
 * 從它身上只取 provider 對它的說法（由 `noteOnlineFailure` 留下）和它的共用程式碼。
 */
export const onlineFailureOf = (
    // `signedOut`：發出請求時這個平臺沒有登入的賬號（呼叫的地方在請求之前讀的）。
    at: { operation: OnlineFailureOperation; providerId?: OnlineProviderId; signedOut?: boolean },
    source: { error?: unknown; detail?: OnlineFailureDetail },
): OnlineFailure => {
    const { error } = source;
    const detail = source.detail ?? (typeof error === 'object' && error !== null ? describedErrors.get(error) : undefined) ?? {};
    // 丟擲的錯自己帶著的 HTTP 狀態和要求等多久（transport 讀出來時放在錯上），provider 沒說時用它們。
    const thrown = error instanceof OnlineProviderError ? error : undefined;
    const status = detail.httpStatus ?? thrown?.httpStatus;
    const wait = detail.retryAfterMs ?? thrown?.retryAfterMs;
    const facts = withoutEmpty<OnlineFailureFacts>({
        // 點的名不在表裡就是原因不明。
        case: detail.case === undefined ? undefined : Object.hasOwn(CASES, detail.case) ? detail.case : 'unknown',
        code: codeText(detail.code),
        message: typeof detail.message === 'string' && detail.message !== '' ? detail.message : undefined,
        httpStatus: Number.isInteger(status) ? status : undefined,
        upstreamCode: codeText(detail.upstreamCode),
        retryAfterMs: typeof wait === 'number' && Number.isFinite(wait) && wait >= 0 ? wait : undefined,
        likelyCause: detail.likelyCause && LIKELY_CAUSES.has(detail.likelyCause) ? detail.likelyCause : undefined,
        signedOut: at.signedOut === true || detail.signedOut === true ? true : undefined,
        // 共用的代號是幾個固定的詞；一個 mod 自己造的錯可以在這裡放任何東西，只收字串和數。
        errorCode: thrown ? codeText(thrown.code) as ProviderErrorCode | undefined : undefined,
        timedOut: error instanceof OnlineRequestTimeout ? true : undefined,
    });
    return withoutEmpty({ case: caseIdOf(facts), operation: at.operation, providerId: at.providerId, facts });
};

/**
 * 媒體元素放不了一首線上歌、重新要地址也沒有用時的失敗。MediaError 2 是讀音訊時斷了網；3（解碼失敗）、
 * 4（格式不支援）和沒有碼的，是這首歌的音訊放不了。碼記在 `code`；瀏覽器自己的那句話記在 `message`，
 * 只進日誌，介面引的是碼和它的名字。
 */
export const mediaFailureOf = (media: { code?: number; message?: string } | null, providerId?: OnlineProviderId): OnlineFailure => {
    const code = Number.isInteger(media?.code) ? String(media?.code) : undefined;
    return withoutEmpty({
        case: code === '2' ? 'unreachable' as const : 'audio-unplayable' as const,
        operation: 'media' as const,
        providerId,
        facts: withoutEmpty<OnlineFailureFacts>({ code, message: media?.message || undefined }),
    });
};

/**
 * 給維護者的那一行：是哪一種請求、哪個平臺、哪一種情況，和全部事實。`thrown` 是丟擲的錯，原樣跟在後面
 * （會話日誌記下它的呼叫棧）；螢幕上從不顯示它。
 */
export const logOnlineFailure = (shown: OnlineFailure, thrown?: unknown): void => {
    console.warn(`[OnlineFailure] ${shown.operation} ${shown.providerId ?? '-'} ${shown.case}`, {
        operation: shown.operation,
        provider: shown.providerId,
        case: shown.case,
        ...shown.facts,
    }, ...(thrown === undefined ? [] : [thrown]));
};
