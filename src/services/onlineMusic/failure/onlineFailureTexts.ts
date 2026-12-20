import type { OnlineFailureCaseId } from '../../../types/onlineMusic';
import { omni } from '../omni';
import type { OnlineFailure } from './onlineFailureCase';

// src/services/onlineMusic/failure/onlineFailureTexts.ts
// 一次失敗給用的人看的三部分：標題（發生了什麼，帶平臺的名字）、該做什麼、平臺的原話。每一種情況的標題和
// 該做什麼都是 i18n key，少寫一種情況，編譯不過。標題和登入失敗的說法一樣，但是另起的 key：登入的話改了，
// 播放的話不跟著動。

type Translate = (key: string, values?: Record<string, string | number>) => string;

// 沒有 `title` 的說這種請求「失敗」。`title` 裡有 {{provider}} 的（NAMES_PROVIDER），不知道平臺時說 `bare`，
// 沒寫 `bare` 也說「失敗」。
const TEXTS: Record<OnlineFailureCaseId, { title?: string; bare?: string; note?: string; bareNote?: string }> = {
    unreachable: { title: 'failure.unreachable', note: 'failure.noteCheckNetwork' },
    'local-service-stopped': { title: 'failure.localServiceStopped', note: 'failure.noteRestartApp' },
    // 標題自己就說了該做什麼；不知道是哪個平臺時標題只剩「播放失敗」，才要這一句。
    'retry-later': { title: 'failure.retryLater', bareNote: 'failure.noteRetryLater' },
    'sign-in-needed': { title: 'failure.signInNeeded', bare: 'status.loginExpired', note: 'failure.noteSignIn' },
    // 「該做什麼」那句說的是現在唯一點這種名的那個平臺的賬號；再有平臺點它，要給它自己的一句。
    'account-refused': { title: 'failure.accountRefused', note: 'failure.noteAccountRefused' },
    // 這幾句自己就說了該做什麼。
    'subscription-required': { title: 'status.songSubscriptionRequired', bare: 'status.loginExpired' },
    'purchase-required': { title: 'status.songPurchaseRequired' },
    'entitlement-required': { title: 'status.songEntitlementRequired' },
    'preview-only': { title: 'status.songPreviewOnly' },
    'region-restricted': { title: 'status.songRegionRestricted' },
    'not-configured': { title: 'status.songServiceNotConfigured' },
    'taken-down': { title: 'status.songUnavailable' },
    'no-audio': { title: 'failure.noAudio' },
    'audio-unplayable': { title: 'failure.audioUnplayable' },
    'not-public': { title: 'playlist.loadNotPublic' },
    refused: { title: 'failure.refused', note: 'failure.noteRetryLater' },
    unknown: { note: 'failure.noteUnknown' },
};

// 標題裡要填平臺名字的幾種。
const NAMES_PROVIDER = new Set<OnlineFailureCaseId>(['unreachable', 'local-service-stopped', 'retry-later', 'sign-in-needed', 'account-refused', 'subscription-required', 'no-audio', 'refused']);

// 發出請求時沒有登入的賬號：說登入後才能播放，不說登入已失效，也不說「重新」登入。
const SIGNED_OUT = { title: 'failure.signInRequired', bare: 'status.songLoginRequired' };

// 平臺要求等多久而知道是幾秒時說出秒數。
const WAIT_TITLE = { title: 'failure.retryLaterIn', bare: 'status.songRateLimited' };

// 平臺透出來的「可能」的原因，說在該做什麼那一行。
const LIKELY_NOTES = {
    'sign-in': 'failure.noteMaybeSignIn',
    subscription: 'failure.noteMaybeSubscription',
    region: 'failure.noteMaybeRegion',
} as const;

// MediaError 的碼和它的名字。
const MEDIA_ERROR_NAMES: Record<string, string> = {
    1: 'MEDIA_ERR_ABORTED',
    2: 'MEDIA_ERR_NETWORK',
    3: 'MEDIA_ERR_DECODE',
    4: 'MEDIA_ERR_SRC_NOT_SUPPORTED',
};

/**
 * 引的話：平臺的原話，帶著它的碼；只有碼就引碼；都沒有而知道 HTTP 狀態碼就引它；什麼都沒有就不引。
 * 媒體元素的失敗引的是 MediaError 的碼和它的名字，瀏覽器自己的那句話只進日誌。
 */
export const onlineFailureQuote = (shown: OnlineFailure): { text: string; code?: string } | undefined => {
    const { message, code, httpStatus } = shown.facts;
    if (shown.operation === 'media') return code ? { text: MEDIA_ERROR_NAMES[code] ?? code, code } : undefined;
    if (message) return { text: message, code };
    if (code) return { text: code };
    return httpStatus === undefined ? undefined : { text: `HTTP ${httpStatus}` };
};

/** 一次失敗給用的人看的標題、該做什麼和引的話，都已經翻好。 */
export const onlineFailureMessage = (shown: OnlineFailure, t: Translate): { title: string; note?: string; quote?: { text: string; code?: string } } => {
    const { signedOut, retryAfterMs, likelyCause } = shown.facts;
    const signInFirst = shown.case === 'sign-in-needed' && signedOut === true;
    const seconds = shown.case === 'retry-later' && retryAfterMs !== undefined && retryAfterMs > 0
        ? Math.max(1, Math.ceil(retryAfterMs / 1000))
        : undefined;
    const texts = signInFirst
        ? SIGNED_OUT
        : seconds !== undefined ? WAIT_TITLE : TEXTS[shown.case];
    const failed = shown.operation === 'collection' ? 'playlist.loadFailedPlain' : 'status.playbackFailed';
    const provider = shown.providerId ? omni.getProviderLabel(shown.providerId) : undefined;
    const values = seconds === undefined ? undefined : { seconds };
    const title = !texts.title
        ? t(failed)
        : !NAMES_PROVIDER.has(shown.case)
            ? t(texts.title)
            : provider ? t(texts.title, { ...values, provider }) : texts.bare ? t(texts.bare, values) : t(failed);
    const quote = onlineFailureQuote(shown);
    const own = TEXTS[shown.case];
    const note = likelyCause
        ? LIKELY_NOTES[likelyCause]
        : signInFirst || seconds !== undefined ? undefined : own.note ?? (provider ? undefined : own.bareNote);
    return { title, ...(note ? { note: t(note) } : {}), ...(quote ? { quote } : {}) };
};
