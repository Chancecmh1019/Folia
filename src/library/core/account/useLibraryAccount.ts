import { useMemo, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { OnlineProviderId, ProviderAccountSummary } from '../../../types/onlineMusic';
import type {
    LibraryAccountController,
    LibraryAccountSnapshot,
    LibraryLoginSessionSnapshot,
    LibraryProviderSwitchRequest,
    LoginSelfCheckItem,
} from './account.contract';
import {
    resolveLoginReportRoute,
    resolveProviderSwitchCopy,
    type LibraryLoginReportEnvironment,
    type LibraryLoginReportRoute,
} from './accountRules';
import { translateHomeMessage } from '../home/homeSources';
import {
    LOGIN_SELF_CHECK_COPY,
    resolveLoginSelfCheckItemLabel,
    resolveLoginSelfCheckProxyMessage,
    resolveLoginSelfCheckVerdictMessage,
    summarizeLoginSelfCheck,
} from './loginSelfCheckRules';

// src/library/core/account/useLibraryAccount.ts
// 線上賬戶 controller 的 React 繫結：useSyncExternalStore 訂閱 controller 快照，把切換確認與失敗後的自檢翻譯好
// 交給 suite 與登入視窗。細粒度 selector 只訂閱快照裡的一塊（controller 保證各塊在未變時保持身份），
// 登入視窗不會因為賬戶列表重新整理而重渲染。controller 由宿主建立（A4），這裡不建立、不 dispose。

/** 訂閱快照裡的一塊；selector 必須返回快照裡已有的引用（或原始值），不能每次新建物件。 */
export const useLibraryAccountSelector = <T,>(
    controller: LibraryAccountController,
    selector: (snapshot: LibraryAccountSnapshot) => T,
): T => useSyncExternalStore(
    controller.subscribe,
    () => selector(controller.getSnapshot()),
    () => selector(controller.getSnapshot()),
);

const selectLogin = (snapshot: LibraryAccountSnapshot) => snapshot.login;
const selectPendingSwitch = (snapshot: LibraryAccountSnapshot) => snapshot.pendingSwitch;
const selectProviders = (snapshot: LibraryAccountSnapshot) => snapshot.providers;
const selectActiveProviderId = (snapshot: LibraryAccountSnapshot) => snapshot.activeProviderId;
const selectSnapshot = (snapshot: LibraryAccountSnapshot) => snapshot;
/** 有一個平臺正在同步資料（同一時間只有一個）：「同步資料」按鈕據它轉圈、不可再按。 */
export const selectAccountSyncPending = (snapshot: LibraryAccountSnapshot) => snapshot.sync.status === 'pending';
/** 正在同步資料的那個平臺；沒有在同步是 null。 */
export const selectAccountSyncProviderId = (snapshot: LibraryAccountSnapshot) => snapshot.sync.providerId;

/** 已翻譯的失敗後自檢。 */
export type LibraryLoginSelfCheckView = {
    title: string;
    /** 還在檢查：介面顯示 runningText。 */
    running: boolean;
    runningText: string;
    /** 結論；還在跑或自檢本身出錯時為 null。 */
    verdict: string | null;
    /** 代理提示；沒有會影響登入請求的代理時為 null。 */
    proxyNote: string | null;
    /** 自檢本身出錯時的說明。 */
    error: string | null;
    /** 逐項結果（標籤已翻譯，detail 是錯誤碼、域名等原文）。 */
    items: Array<LoginSelfCheckItem & { label: string }>;
};

/** 翻譯失敗後的自檢（純函式）。 */
export const translateLoginSelfCheck = (
    t: TFunction,
    selfCheck: LibraryLoginSessionSnapshot['selfCheck'],
    providerLabel: string,
): LibraryLoginSelfCheckView | null => {
    if (!selfCheck) return null;
    const base = {
        title: translateHomeMessage(t, LOGIN_SELF_CHECK_COPY.title),
        runningText: translateHomeMessage(t, LOGIN_SELF_CHECK_COPY.running),
    };
    if (selfCheck.status === 'running') {
        return { ...base, running: true, verdict: null, proxyNote: null, error: null, items: [] };
    }
    if (selfCheck.status === 'failed') {
        return {
            ...base,
            running: false,
            verdict: null,
            proxyNote: null,
            error: t(LOGIN_SELF_CHECK_COPY.failedKey, { message: selfCheck.message }),
            items: [],
        };
    }
    const proxyMessage = resolveLoginSelfCheckProxyMessage(selfCheck.verdict, providerLabel);
    return {
        ...base,
        running: false,
        verdict: translateHomeMessage(t, resolveLoginSelfCheckVerdictMessage(selfCheck.verdict, providerLabel)),
        proxyNote: proxyMessage ? translateHomeMessage(t, proxyMessage) : null,
        error: null,
        items: summarizeLoginSelfCheck(selfCheck.result)
            .filter(item => item.state !== 'skip')
            .map(item => ({ ...item, label: translateHomeMessage(t, resolveLoginSelfCheckItemLabel(item.id, selfCheck.result.runtime)) })),
    };
};

/** 已翻譯的切換確認。 */
export type LibraryProviderSwitchView = {
    request: LibraryProviderSwitchRequest;
    title: string;
    description: string;
};

// 確認框裡的平臺名：與 omni.getProviderLabel 相同的取法（shortName → displayName → id）。
const providerLabelOf = (providers: readonly ProviderAccountSummary[], providerId: OnlineProviderId): string => {
    const provider = providers.find(candidate => candidate.providerId === providerId);
    return provider?.shortName || provider?.displayName || providerId;
};

/** 翻譯一個待確認切換（純函式）。 */
export const translateProviderSwitch = (
    t: TFunction,
    request: LibraryProviderSwitchRequest,
    providers: readonly ProviderAccountSummary[],
): LibraryProviderSwitchView => {
    const copy = resolveProviderSwitchCopy(providerLabelOf(providers, request.to));
    return {
        request,
        title: translateHomeMessage(t, copy.title),
        description: translateHomeMessage(t, copy.description),
    };
};

// The page runs on the Web when there is no Electron bridge.
const LOGIN_REPORT_ENVIRONMENT: LibraryLoginReportEnvironment = {
    web: typeof window !== 'undefined' && !window.electron,
};

/** 這一次登入的診斷報告該交給誰（core/account/accountRules 的 resolveLoginReportRoute，環境是這個頁面的）。 */
export const resolveLoginSessionReportRoute = (
    session: Pick<LibraryLoginSessionSnapshot, 'failure' | 'selfCheck'>,
): LibraryLoginReportRoute => resolveLoginReportRoute(LOGIN_REPORT_ENVIRONMENT, session);

/** 只訂閱登入會話（原始快照，登入視窗自己定畫什麼）：沒有登入時為 null。 */
export const useLibraryAccountLogin = (controller: LibraryAccountController): LibraryLoginSessionSnapshot | null => (
    useLibraryAccountSelector(controller, selectLogin)
);

/** 只訂閱待確認切換（平臺名要讀 provider 列表，所以也訂閱它）：沒有待確認請求時為 null。 */
export const useLibraryAccountPendingSwitch = (controller: LibraryAccountController): LibraryProviderSwitchView | null => {
    const { t } = useTranslation();
    const request = useLibraryAccountSelector(controller, selectPendingSwitch);
    const providers = useLibraryAccountSelector(controller, selectProviders);
    return useMemo(() => (request ? translateProviderSwitch(t, request, providers) : null), [providers, request, t]);
};

/** 只訂閱 provider 列表與當前平臺（賬戶列表 / 切換器用）。 */
export const useLibraryAccountProviders = (controller: LibraryAccountController): {
    providers: ProviderAccountSummary[];
    activeProviderId: OnlineProviderId;
} => {
    const providers = useLibraryAccountSelector(controller, selectProviders);
    const activeProviderId = useLibraryAccountSelector(controller, selectActiveProviderId);
    return useMemo(() => ({ providers, activeProviderId }), [activeProviderId, providers]);
};

export type LibraryAccountView = {
    snapshot: LibraryAccountSnapshot;
    pendingSwitch: LibraryProviderSwitchView | null;
};

/** 整份快照 + 已翻譯的切換確認（account surface 一次拿全用）。 */
export const useLibraryAccount = (controller: LibraryAccountController): LibraryAccountView => {
    const snapshot = useLibraryAccountSelector(controller, selectSnapshot);
    const pendingSwitch = useLibraryAccountPendingSwitch(controller);
    return useMemo(() => ({ snapshot, pendingSwitch }), [pendingSwitch, snapshot]);
};
