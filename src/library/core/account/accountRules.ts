import { OnlineProviderError } from '../../../types/onlineMusic';
import type { LoginLocalServiceStatus, OnlineProviderId, ProviderAccountSummary } from '../../../types/onlineMusic';
import type { LoginFailure } from '../../../types/loginFailure';
import type {
    LibraryLoginLocalServiceState,
    LibraryLoginPhase,
    LibraryAccountSyncRejectReason,
    LibraryLoginSessionSnapshot,
    LibraryLogoutRejectReason,
    LibraryProviderUnavailableReason,
} from './account.contract';
import type { LibraryHomeMessage } from '../home/homeModel.contract';
import { errorMessage } from '../../../utils/errorText';
import { canSwitchToProviderDirectly } from './onlineProviderAccountView';

// src/library/core/account/accountRules.ts
// 線上賬戶的純規則（Library v2 · A1）：選平臺走哪一支、當前平臺的回落、切換確認的文案、能否登出、登入會話的派生
// （是否在選方式、是否在登入途中、能否重來、等待再試到什麼時刻、本地服務能否重啟）、診斷報告交給誰、寫進日誌的
// 錯誤描述。任何 suite、登入視窗與賬戶 controller 共用；這裡只返回 i18n key，翻譯在繫結 / UI。

// ─── 選平臺 ─────────────────────────────────────────────────────────────

export type LibraryProviderSelection =
    | { kind: 'unavailable'; reason: LibraryProviderUnavailableReason }
    | { kind: 'switch' }
    | { kind: 'login' };

/**
 * 選一個平臺時走哪一支：不在列表裡 / 未配置 → unavailable；能直接切（已登入，或 mod 源這類無賬戶的）→ switch；
 * 否則 → login（未登入、登入失效、賬戶還在解析都要登入）。
 */
export const resolveProviderSelection = (provider: ProviderAccountSummary | undefined): LibraryProviderSelection => {
    if (!provider) return { kind: 'unavailable', reason: 'unknown-provider' };
    if (!provider.availability.configured) return { kind: 'unavailable', reason: 'not-configured' };
    if (canSwitchToProviderDirectly(provider)) return { kind: 'switch' };
    return { kind: 'login' };
};

/** 平臺列表上的動作文案：能直接切是「切換到」，否則「登入」。 */
export const resolveProviderSelectLabel = (provider: ProviderAccountSummary): LibraryHomeMessage => ({
    key: canSwitchToProviderDirectly(provider) ? 'home.switchToProvider' : 'home.loginToProvider',
    values: { provider: provider.shortName || provider.displayName },
});

// ─── 當前平臺 ───────────────────────────────────────────────────────────

/**
 * 存的當前平臺不在 provider 列表裡（音源還沒註冊、被停用，mod 源被關掉）時，只在記憶體裡回落到列表裡的第一個；
 * 列表是空的（零音源）時仍是存的那個，介面按「沒有這個平臺」走空狀態。沒有預設平臺；存的值和賬戶快取都不動，
 * 那個平臺回來時它又是當前平臺。
 */
export const resolveActiveProviderId = (
    providers: readonly ProviderAccountSummary[],
    storedProviderId: OnlineProviderId,
): OnlineProviderId => (
    providers.some(provider => provider.providerId === storedProviderId)
        ? storedProviderId
        : providers[0]?.providerId ?? storedProviderId
);

/** 當前平臺的摘要；列表為空時沒有。 */
export const resolveActiveProviderSummary = (
    providers: readonly ProviderAccountSummary[],
    activeProviderId: OnlineProviderId,
): ProviderAccountSummary | undefined => (
    providers.find(provider => provider.providerId === activeProviderId) || providers[0]
);

// ─── 切換確認 ───────────────────────────────────────────────────────────

/** 切換確認框的文案（播放器裡有歌時才問）；平臺名由呼叫方經賬戶埠的 getProviderLabel 取。 */
export const resolveProviderSwitchCopy = (providerLabel: string): { title: LibraryHomeMessage; description: LibraryHomeMessage } => ({
    title: { key: 'home.switchOnlineProvider' },
    description: { key: 'home.confirmOnlineProviderSwitch', values: { provider: providerLabel } },
});

// ─── 登出 ───────────────────────────────────────────────────────────────

export type LibraryLogoutEligibility =
    | { allowed: true }
    | { allowed: false; reason: LibraryLogoutRejectReason };

/** 已登入的平臺可以登出（不只是當前平臺：登入窗口裡選中的任何一個已登入的平臺都有「退出登入」）。 */
export const resolveLogoutEligibility = (provider: ProviderAccountSummary | undefined): LibraryLogoutEligibility => {
    if (!provider) return { allowed: false, reason: 'unknown-provider' };
    if (provider.status !== 'authenticated') return { allowed: false, reason: 'not-authenticated' };
    return { allowed: true };
};

/** 登出入口可用（與 controller 的判定相同）；平臺列表只在哪一行放它（例如只在當前平臺那一行）由介面自己定。 */
export const canLogoutProvider = (provider: ProviderAccountSummary | undefined): boolean => (
    resolveLogoutEligibility(provider).allowed
);

// ─── 同步資料 ───────────────────────────────────────────────────────────

export type LibraryAccountSyncEligibility =
    | { allowed: true }
    | { allowed: false; reason: LibraryAccountSyncRejectReason };

/**
 * 有賬號的平臺可以同步資料：平臺確認了登入著，或者賬號已經顯示（啟動時存著的賬號先顯示、平臺還沒回答的那一會兒，
 * 同步就是再問一次）。不用登入的平臺、沒有人登入的平臺沒有賬戶資料可同步。
 */
export const resolveAccountSyncEligibility = (provider: ProviderAccountSummary | undefined): LibraryAccountSyncEligibility => {
    if (!provider) return { allowed: false, reason: 'unknown-provider' };
    if (provider.status !== 'authenticated' && !provider.user) return { allowed: false, reason: 'not-signed-in' };
    return { allowed: true };
};

// ─── 登入會話的派生 ─────────────────────────────────────────────────────

type LoginMethodState = Pick<LibraryLoginSessionSnapshot, 'methods' | 'selectedMethodId'>;

/** 多方式且還沒選：停在第一步，不向平臺要碼。 */
export const isAwaitingLoginMethod = ({ methods, selectedMethodId }: LoginMethodState): boolean => (
    methods.length > 0 && selectedMethodId == null
);

/**
 * 登入正在進行：平臺還在說有哪幾種登入方式、正在要碼、等著掃或等著確認、確認了正在讀賬號，或者讀到了正在做登入
 * 之後的檢查。這時再來一次會取消掉它、向平臺再要一把新的 key（再選一次同一行什麼都不做；本地服務重啟之後不再開始一次）。
 */
export const isLoginUnderWay = (phase: LibraryLoginPhase): boolean => (
    phase === 'resolving-methods' || phase === 'loading' || phase === 'waiting' || phase === 'scanned' || phase === 'confirmed'
    || phase === 'checking'
);

/** 平臺要求稍後再試、又沒說等多久時等的時間。 */
const DEFAULT_RETRY_WAIT_MS = 20_000;
/** 倒數最多數這麼久：平臺說得再久（或者把單位說錯了），五分鐘後按鈕也能點；還不行，平臺會再說一次。 */
const MAX_RETRY_WAIT_MS = 5 * 60_000;

/** 「稍後再試」等到什麼時刻（毫秒時間戳）：從失敗的那一刻算起，等平臺說的那麼久，至多五分鐘。 */
export const retryWaitEndsAt = (failure: LoginFailure): number => (
    failure.at + Math.min(failure.facts.retryAfterMs ?? DEFAULT_RETRY_WAIT_MS, MAX_RETRY_WAIT_MS)
);

/** 離那個時刻還有幾秒，向上取整；到了或者過了是 0。 */
export const secondsLeft = (endsAt: number, now: number): number => Math.max(0, Math.ceil((endsAt - now) / 1000));

/**
 * 重來從什麼時刻起可以（毫秒時間戳）：要先等的情況（wait-then-retry）等到 retryWaitEndsAt，別的不用等（0）。
 * 窗口裡的按鈕、二維碼那一塊上的重新整理和 controller 守同一個時刻：不然重來會撞上平臺的攔截。
 */
export const retryOpensAt = (failure: LoginFailure): number => (
    failure.case.action === 'wait-then-retry' ? retryWaitEndsAt(failure) : 0
);

/**
 * 能不能（重新）開始：等用的人開啟瀏覽器（ready）、過期或出錯之後，且不在選方式的第一步、沒有在等平臺要求的時刻。
 * `now` 是此刻（毫秒時間戳）。
 */
export const canRetryLogin = (
    session: Pick<LibraryLoginSessionSnapshot, 'phase' | 'methods' | 'selectedMethodId' | 'failure'>,
    now: number,
): boolean => (
    (session.phase === 'ready' || session.phase === 'expired' || session.phase === 'error')
    && !isAwaitingLoginMethod(session)
    && (session.failure === null || now >= retryOpensAt(session.failure))
);

const NO_LOCAL_SERVICE: LibraryLoginLocalServiceState = Object.freeze({ available: false, failed: false, error: null, restarting: false });

/** 本地服務的樣子（provider 沒有這樣的服務時 status 是 null）。 */
export const resolveLocalServiceState = (status: LoginLocalServiceStatus | null): LibraryLoginLocalServiceState => (
    status ? { available: true, failed: status.failed, error: status.error, restarting: status.restarting } : NO_LOCAL_SERVICE
);

/** 本地服務此刻能不能重啟：有這樣的服務，而且沒有正在重啟。 */
export const canRestartLocalService = (state: LibraryLoginLocalServiceState): boolean => state.available && !state.restarting;

// ─── 診斷報告交給誰 ─────────────────────────────────────────────────────

export type LibraryLoginReportEnvironment = { web: boolean };
export type LibraryLoginReportRoute = 'github' | 'web-deployment';

export const resolveLoginReportRoute = (
    environment: LibraryLoginReportEnvironment,
    session: Pick<LibraryLoginSessionSnapshot, 'failure' | 'selfCheck'>,
): LibraryLoginReportRoute => {
    const remoteUnreachable = session.selfCheck?.status === 'done' && session.selfCheck.verdict.kind === 'remote-unreachable';
    // 網頁版一開始就失敗（沒配 VITE_*_API_BASE、Failed to fetch、跨域）幾乎都是部署配置問題。
    if (environment.web && (session.failure?.facts.step === 'start' || remoteUnreachable)) return 'web-deployment';
    return 'github';
};

/** 不去 GitHub 時代替意見回饋按鈕的那句說明。 */
export const LOGIN_REPORT_ELSEWHERE_COPY: Readonly<Record<Exclude<LibraryLoginReportRoute, 'github'>, LibraryHomeMessage>> = {
    'web-deployment': { key: 'home.qrReportWebDeployment' },
};

// ─── 登入 / 賬戶錯誤的日誌描述 ──────────────────────────────────────────

/**
 * 寫進日誌與診斷時間線的錯誤描述（登入會話與賬戶 controller 共用，不分 provider）：錯誤名、原文與代號，
 * OnlineProviderError 的 HTTP 狀態、平臺要求的等待時長和是否網路層的瞬時失敗，以及它的 cause。
 */
export const describeLoginError = (error: unknown): Record<string, unknown> => {
    if (!(error instanceof Error)) return { name: 'Error', message: errorMessage(error) };
    const record = error as Error & Record<string, unknown>;
    const cause = error instanceof OnlineProviderError ? error.cause : record.cause;
    const detail: Record<string, unknown> = {
        name: error.name,
        message: error.message,
        code: record.code,
        httpStatus: Number.isInteger(record.httpStatus) ? record.httpStatus : undefined,
        retryAfterMs: typeof record.retryAfterMs === 'number' && Number.isFinite(record.retryAfterMs) ? record.retryAfterMs : undefined,
        transient: typeof record.transient === 'boolean' ? record.transient : undefined,
        cause: cause instanceof Error ? `${cause.name}: ${cause.message}` : cause,
    };
    return Object.fromEntries(Object.entries(detail).filter(([, value]) => value !== undefined && value !== null));
};
