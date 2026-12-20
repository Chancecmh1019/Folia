import { omni } from '../../../services/onlineMusic/omni';
import { dropLoginRequestLimits } from '@folia/folium-source-kit';
import { useOnlineProviderAccountStore } from '../../../stores/useOnlineProviderAccountStore';
import { formatBuildProvenance } from '../../../utils/buildProvenance';
import type {
    LibraryAccountAuthPort,
    LibraryAccountClock,
    LibraryAccountControllerDeps,
    LibraryAccountLogger,
    LibraryAccountStorePort,
    LibraryLoginDiagnosticsEnvironment,
    LibraryProviderAccountPort,
    LibraryProviderSwitchCleanupPort,
} from './account.contract';

// src/library/core/account/providerAccountDeps.service.ts
// 線上賬戶 controller 的預設裝配：登入的 auth 轉給 omni 的同名方法（外加不再給登入請求計時的那一個）；provider
// 列表與當前平臺讀 useOnlineProviderAccountStore + omni（mod 源增刪經 omni.subscribeProviders）；讀賬號走
// omni.readAccount（services/onlineMusic/account/accountRead）；時鐘用 window 定時器；診斷環境讀 __APP_VERSION__、
// navigator 與建置來源。退出、退出前的那一問與播放器埠屬於宿主（App），由呼叫方以函式形狀傳入。
// 單測給 createProviderAccountController 注入假埠，不經過這裡。

/** 登入的 auth：omni 的同名方法（經 omni.xxx() 呼叫，this 仍是 omni）。 */
export const omniAccountAuthPort: LibraryAccountAuthPort = {
    resolveLoginMethods: providerId => omni.resolveLoginMethods(providerId),
    startLogin: (providerId, methodId) => omni.startLogin(providerId, methodId),
    checkLogin: (providerId, key) => omni.checkLogin(providerId, key),
    cancelLogin: (providerId, key) => omni.cancelLogin(providerId, key),
    confirmsLoginInBrowser: providerId => omni.confirmsLoginInBrowser(providerId),
    opensLoginPageItself: (providerId, key) => omni.opensLoginPageItself(providerId, key),
    openLoginPage: (providerId, key) => omni.openLoginPage(providerId, key),
    getLoginTtlMs: providerId => omni.getLoginTtlMs(providerId),
    getLoginTexts: providerId => omni.getLoginTexts(providerId),
    getLoginLocalService: providerId => omni.getLoginLocalService(providerId),
    getLoginDiagnostics: providerId => omni.getLoginDiagnostics(providerId),
    canRunLoginSelfCheck: providerId => omni.canRunLoginSelfCheck(providerId),
    runLoginSelfCheck: providerId => omni.runLoginSelfCheck(providerId),
    getProviderCapabilities: providerId => omni.getProviderCapabilities(providerId),
    checksAfterLogin: providerId => omni.checksAfterLogin(providerId),
    checkAfterLogin: (providerId, methodId) => omni.checkAfterLogin(providerId, methodId),
    hasSetup: providerId => omni.hasSetup(providerId),
    getSetup: providerId => omni.getSetup(providerId),
    runSetupAction: (providerId, stepId, actionId, value) => omni.runSetupAction(providerId, stepId, actionId, value),
    dropRequestLimits: dropLoginRequestLimits,
};

/** provider 列表 × 賬戶 store；訂閱同時聽賬戶 store 與 provider 登入檔。 */
export const accountStorePort: LibraryAccountStorePort = {
    listProviders: () => omni.getProviderSummaries(),
    getProviderLabel: providerId => omni.getProviderLabel(providerId),
    getStoredActiveProviderId: () => useOnlineProviderAccountStore.getState().activeProviderId,
    getChosenProviderId: () => useOnlineProviderAccountStore.getState().chosenProviderId,
    setActiveProviderId: providerId => useOnlineProviderAccountStore.getState().setActiveProviderId(providerId),
    invalidateActiveRequests: () => omni.invalidateActiveRequests(),
    subscribe: listener => {
        const unsubscribeStore = useOnlineProviderAccountStore.subscribe(() => listener());
        const unsubscribeRegistry = omni.subscribeProviders(listener);
        return () => {
            unsubscribeStore();
            unsubscribeRegistry();
        };
    },
};

/**
 * 讀賬號：登入確認之後讀到了、或者讀到了人卻沒讀到歌單（登入本身成了）都算成；平臺說沒人登入、問不到是沒讀到。
 * 切過去之後只讀，不判。同步資料要人和歌單都讀到才算成。readAccount 從不 reject。
 */
export const readProviderAccount: LibraryProviderAccountPort['refresh'] = async (providerId, reason) => {
    const outcome = await omni.readAccount(providerId, reason);
    if (reason === 'switch') return true;
    if (reason === 'sync') return outcome === 'read';
    return outcome === 'read' || outcome === 'not read';
};

/** 提交表單式登入（FormLogin 渲染的欄位）：轉 omni 的 submitLoginForm，某一種方式的表單轉 submitLoginMethodForm；失敗拋 OnlineProviderError。 */
export const submitProviderLoginForm: LibraryProviderAccountPort['submitLoginForm'] = async (providerId, values, methodId) => {
    if (methodId === undefined) await omni.submitLoginForm(providerId, values);
    else await omni.submitLoginMethodForm(providerId, methodId, values);
};

/** window 定時器（呼叫時才讀 window，模組載入不依賴瀏覽器環境）。 */
export const windowAccountClock: LibraryAccountClock = {
    now: () => Date.now(),
    setTimeout: (callback, ms) => window.setTimeout(callback, ms),
    clearTimeout: handle => window.clearTimeout(handle as number),
};

// 網頁版的站點 origin；桌面版頁面是 file:// 等本地協議，返回 null。
const resolveWebOrigin = (): string | null => {
    if (typeof window === 'undefined' || window.electron) return null;
    const { protocol, origin } = window.location;
    return protocol === 'http:' || protocol === 'https:' ? origin : null;
};

/** 診斷報告的環境資訊。 */
export const resolveLoginDiagnosticsEnvironment = (): LibraryLoginDiagnosticsEnvironment => ({
    appVersion: typeof __APP_VERSION__ === 'undefined' ? null : __APP_VERSION__,
    userAgent: typeof navigator === 'undefined' ? '' : navigator.userAgent,
    build: formatBuildProvenance(),
    origin: resolveWebOrigin(),
});

/**
 * 宿主提供的埠（可以用 ref 指向每次渲染的最新實現）：退出與退出前的那一問（App 的 useProviderSignOut），
 * 平臺換了時的播放器埠（app/createLibraryAccountPort）。
 */
export type ProviderAccountHostPorts = {
    logout: LibraryProviderAccountPort['logout'];
    confirmLogout: LibraryProviderAccountPort['confirmLogout'];
    switchCleanup: LibraryProviderSwitchCleanupPort;
    log?: LibraryAccountLogger;
};

/** 組裝 controller 的全部依賴：宿主埠 + 上面的預設埠。 */
export const createProviderAccountDeps = (host: ProviderAccountHostPorts): LibraryAccountControllerDeps => ({
    auth: omniAccountAuthPort,
    accounts: accountStorePort,
    providerAccounts: {
        refresh: readProviderAccount,
        submitLoginForm: submitProviderLoginForm,
        logout: host.logout,
        confirmLogout: host.confirmLogout,
    },
    switchCleanup: host.switchCleanup,
    clock: windowAccountClock,
    diagnostics: resolveLoginDiagnosticsEnvironment(),
    log: host.log,
});
