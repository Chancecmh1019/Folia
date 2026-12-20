import type { LibraryLoginPhase } from '../../../library/core/account/account.contract';
import type { LoginFailure } from '../../../types/loginFailure';
import type { LoginTexts, OnlineProviderId, ProviderAccountSummary } from '../../../types/onlineMusic';
import { omni } from '../../../services/onlineMusic/omni';
import type { RowStatus } from '../platformRows';
import { LOGIN_CASE_TEXTS } from './loginCaseTexts';

// src/components/login/window/loginView.ts
// 登入窗口裡看不出來、要靠規則定的那幾件事：選中一行之後右邊是什麼，視窗此刻是哪一種樣子、它的標題
// 是哪一句，失敗時第二行說哪一句、引誰的話，步驟標記走到哪一步。都是純函式。登入走到哪一步、能不能重來、
// 等待再試等到什麼時候在賬戶 controller 的快照和 library/core/account/accountRules 裡。
// 一行的狀態和那一列的順序在 ../platformRows.ts：主頁的按鈕和切換器也用它們。

/** 搜尋框裡的字篩出的行：名字、短名或介面上顯示的名字（可能是翻譯過的）裡有它，不分大小寫。 */
export const filterRows = (
    rows: readonly ProviderAccountSummary[],
    query: string,
    shownName?: (row: ProviderAccountSummary) => string,
): ProviderAccountSummary[] => {
    const wanted = query.trim().toLowerCase();
    return wanted
        ? rows.filter(row => `${row.shortName}\n${row.displayName}\n${shownName?.(row) ?? ''}`.toLowerCase().includes(wanted))
        : [...rows];
};

/**
 * 選中一行之後右邊是什麼：賬號；不用登入；或者登入（先選登入方式、瀏覽器登入先等用的人點按鈕、掃碼登入當場取
 * 二維碼，由賬戶 controller 按平臺定）。不能選的行是 null。
 */
export type RowLead = 'account' | 'accountless' | 'sign-in';

export const rowLeadsTo = (status: RowStatus): RowLead | null => {
    if (status === 'off') return null;
    if (status === 'signed-in') return 'account';
    if (status === 'accountless') return 'accountless';
    return 'sign-in';
};

/** 視窗右邊此刻的樣子。 */
export type LoginScene =
    | 'none'            // 還沒有選平臺
    | 'account'
    | 'accountless'
    | 'methods'         // 等用的人選登入方式
    | 'form'            // 表單式登入：賬號密碼類平臺（getLoginForm），或者選中的那一種方式自帶表單（LoginMethod.form）
    | 'browser-ready'   // 瀏覽器登入，等用的人點按鈕
    | 'preparing'       // 正在取二維碼，或者正在開啟瀏覽器
    | 'code'            // 二維碼等著掃
    | 'browser'         // 等瀏覽器裡確認
    | 'scanned'
    | 'reading'         // 確認了，正在讀賬號
    | 'checking'        // 賬號讀到了，正在做平臺的登入後檢查
    | 'setup'           // 平臺的配置清單（登入之後的檢查給的，或者從賬號那一幅開啟的）
    | 'failed';

/**
 * 賬號那一幅畫的是什麼：有資料的賬號；已登入、卻沒有資料（只有平臺的名字，照樣能切換和退出）；
 * 或者這一幅開著的時候登入沒有了（'gone'：留一個重新登入的按鈕）。
 */
export const accountView = (status: RowStatus | null, hasUser: boolean): 'user' | 'nameless' | 'gone' => (
    status !== 'signed-in' ? 'gone' : hasUser ? 'user' : 'nameless'
);

export const loginScene = ({ lead, phase, inBrowser, failed, providerId, setup = false }: {
    /** 選中的那一行通向什麼；null 是沒有選。 */
    lead: RowLead | null;
    /** 這一行的登入走到哪一步；還沒有登入會話（正在開始）是 null。 */
    phase: LibraryLoginPhase | null;
    inBrowser: boolean;
    /** 登入交出了一種失敗。「瀏覽器沒有開啟」時登入還在等，也算。 */
    failed: boolean;
    /** 選中的平臺；null 是沒有選。表單式登入平臺（賬號密碼類）不自動開始登入，直接給表單。 */
    providerId?: OnlineProviderId | null;
    /** 選中的平臺開著一份配置清單：不管這一行通向什麼，都畫清單。 */
    setup?: boolean;
}): LoginScene => {
    if (lead === null) return 'none';
    if (setup) return 'setup';
    if (lead === 'account' || lead === 'accountless') return lead;
    if (failed) return 'failed';
    // 表單式登入平臺：彈窗右側直接給賬號密碼錶單，不在彈窗裡自動開始登入。
    if (lead === 'sign-in' && providerId && omni.getLoginForm(providerId)) return 'form';
    switch (phase) {
        case 'choosing-method': return 'methods';
        case 'ready': return 'browser-ready';
        case 'form': return 'form';
        case 'waiting': return inBrowser ? 'browser' : 'code';
        case 'scanned': return 'scanned';
        case 'confirmed': return 'reading';
        case 'checking': return 'checking';
        default: return 'preparing';
    }
};

/**
 * 一種樣子的標題是哪一句（i18n key）。'title' 是平臺自己的登入標題，'name' 是平臺或賬號的名字，
 * 'case' 是失敗的那一種情況的標題。
 */
export const sceneHeadline = (scene: LoginScene, inBrowser: boolean): string => {
    switch (scene) {
        case 'none': return 'login.choosePlatform';
        case 'account': case 'accountless': return 'name';
        case 'methods': return 'home.loginMethodTitle';
        case 'preparing': return inBrowser ? 'home.loginBrowserLoading' : 'title';
        case 'browser': return 'home.loginCodeWaiting';
        case 'scanned': return 'home.qrScanned';
        case 'reading': return 'login.readingAccount';
        case 'checking': return 'login.checkingAccount';
        case 'failed': return 'case';
        case 'form': return 'title';
        default: return 'title';
    }
};

/**
 * 失敗標題下面的第二行是哪一句（i18n key）：平臺對這一種情況說的那一句（LoginTexts.caseNotes），沒有就是
 * 共用的那一句；都沒有就沒有第二行。
 */
export const failureNoteKey = (failure: LoginFailure, caseNotes: LoginTexts['caseNotes']): string | undefined => (
    caseNotes?.[failure.case.id] || LOGIN_CASE_TEXTS[failure.case.id].note
);

/**
 * 安靜的框裡引的話：平臺的原話，帶著它的碼；只有碼就引碼。平臺什麼都沒說、而這一種情況要重啟本地服務時，
 * 引那個服務自己的錯誤原話。都沒有就不引。
 */
export const failureQuote = (failure: LoginFailure, serviceError: string | null): { text: string; code?: string } | undefined => {
    const { message, code } = failure.facts;
    if (message) return { text: message, code };
    if (code) return { text: code };
    const serviceSaid = failure.case.action === 'restart-service' ? serviceError || undefined : undefined;
    return serviceSaid ? { text: serviceSaid } : undefined;
};

export type StepMark = 'code' | 'browser' | 'phone' | 'account' | 'check';

/**
 * 步驟標記：有哪幾個、現在在第幾個。不在登入途中就沒有。平臺讀到賬號之後還要多查一步（`checks`）時，
 * 最後多一格「檢查」。
 */
export const stepMarks = (scene: LoginScene, inBrowser: boolean, checks = false): { marks: StepMark[]; current: number } | null => {
    const marks: StepMark[] = inBrowser ? ['browser', 'account'] : ['code', 'phone', 'account'];
    if (checks) marks.push('check');
    if (scene === 'preparing' || scene === 'code' || scene === 'browser') return { marks, current: 0 };
    if (scene === 'scanned') return { marks, current: 1 };
    if (scene === 'reading') return { marks, current: marks.indexOf('account') };
    if (scene === 'checking') return { marks, current: marks.length - 1 };
    return null;
};
