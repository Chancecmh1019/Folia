import type { LoginCaseKind } from '../../../types/loginFailure';
import type { LoginCaseId, LoginStep } from '../../../types/onlineMusic';

// src/components/login/window/loginCaseTexts.ts
// 登入沒有成功時視窗說的話：每一種情況的標題和標題下面的那一句，都是 i18n key。標題裡的 {{provider}}
// 由視窗填上平臺的名字。只在某個平臺上才說得通的那一句由那個平臺自己宣告（LoginTexts.caseNotes），
// 它在的時候用它，不在才用這裡的。少寫一種情況，編譯不過。

export const LOGIN_CASE_TEXTS: Record<LoginCaseId, { title: string; note?: string }> = {
    'code-expired': { title: 'login.caseCodeExpired' },
    'expired-after-scan': { title: 'login.caseNotConfirmed', note: 'login.caseCodeExpired' },
    'browser-unfinished': { title: 'login.caseUnfinished' },
    'not-authorized': { title: 'login.caseNotAuthorized' },
    unreachable: { title: 'login.caseUnreachable', note: 'login.noteCheckNetwork' },
    'no-answer': { title: 'login.caseNoAnswer', note: 'login.noteCheckNetwork' },
    refused: { title: 'login.caseRefused', note: 'login.noteRetryLater' },
    'retry-later': { title: 'login.caseRetryLater' },
    'device-limit': { title: 'login.caseDeviceLimit', note: 'login.noteDeviceLimit' },
    'wrong-scan-app': { title: 'login.caseWrongScanApp', note: 'login.noteWrongScanApp' },
    'local-service-stopped': { title: 'login.caseLocalService' },
    'local-service-unavailable': { title: 'login.caseLocalService' },
    'cannot-listen': { title: 'login.caseCannotListen' },
    'no-browser': { title: 'login.caseNoBrowser' },
    'browser-still-open': { title: 'login.caseBrowserStillOpen', note: 'login.noteCloseBrowser' },
    'browser-closed-early': { title: 'login.caseBrowserClosedEarly' },
    'browser-unread': { title: 'login.caseBrowserUnread' },
    'browser-not-opened': { title: 'login.caseBrowserNotOpened' },
    'account-not-read': { title: 'login.caseAccountNotRead' },
    unknown: { title: 'login.caseUnknown', note: 'login.noteUnknown' },
};

/** 類別的名字，詳情裡的「類別」那一行用。 */
export const LOGIN_KIND_TEXTS: Record<LoginCaseKind, string> = {
    A: 'login.kindUnfinished',
    B: 'login.kindUnreachable',
    C: 'login.kindRefused',
    D: 'login.kindLocalService',
    E: 'login.kindBrowser',
    F: 'login.kindAccount',
    G: 'login.kindUnknown',
};

/** 環節的名字，詳情裡的「環節」那一行用。'wait' 在瀏覽器登入裡是另一句。 */
export const loginStepText = (step: LoginStep, inBrowser: boolean): string => {
    if (step === 'start') return inBrowser ? 'login.stepStartBrowser' : 'login.stepStartCode';
    if (step === 'open') return 'login.stepOpen';
    if (step === 'wait') return inBrowser ? 'login.stepWaitBrowser' : 'login.stepWaitPhone';
    return step === 'check' ? 'login.stepCheck' : 'login.stepAccount';
};
