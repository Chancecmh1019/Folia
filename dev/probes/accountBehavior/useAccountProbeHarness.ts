import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { OnlineMusicProvider, OnlineProviderId } from '../../../src/types/onlineMusic';
import type { HomeViewModel } from '../../../src/components/app/home/buildHomeModel';
import type { HomeLocalMusicState, HomeSurfaceProps } from '../../../src/components/app/home/homeSurfaceTypes';
import type { LocalLibraryCatalogSnapshot } from '../../../src/hooks/useLocalLibraryCatalog';
import type { LibraryAccountController } from '../../../src/library/core/account/account.contract';
import { useLibraryAccountController } from '../../../src/library/app/useLibraryAccountController';
import { useLibraryAccountProviders } from '../../../src/library/core/account/useLibraryAccount';
import { resolveActiveProviderSummary } from '../../../src/library/core/account/accountRules';
import { omni } from '../../../src/services/onlineMusic/omni';
import {
    listOnlineMusicProviders,
    registerOnlineMusicProvider,
    unregisterOnlineMusicProvider,
} from '../../../src/services/onlineMusic/providerRegistry';
import { useOnlineProviderAccountStore } from '../../../src/stores/useOnlineProviderAccountStore';
import { useCollectionNavigationStore } from '../../../src/stores/useCollectionNavigationStore';
import { useLibrarySuiteStore } from '../../../src/library/core/suite/useLibrarySuiteStore';
import { DEFAULT_LIBRARY_SUITE_ID } from '../../../src/library/core/suite/librarySuites';
import { DEFAULT_THEME } from '../../../src/services/baseThemes';
import { PROBE_SURFACE_CALLBACKS } from '../libraryBehavior/probeSurfaceCallbacks';
import {
    onProbeBackCollection,
    onProbePopCollectionTo,
    onProbePushCollection,
} from '../libraryBehavior/useLibraryProbeHarness';
import {
    ACCOUNT_INITIAL_ACTIVE,
    ACCOUNT_NETEASE,
    ACCOUNT_PROVIDERS,
    accountUser,
} from './accountFixtureRules';
import {
    clearAccountCalls,
    createFakeAuthProvider,
    failCreate,
    failRefresh,
    getAccountCalls,
    recordAccountCall,
    resetFakeAuth,
    scriptQrStates,
    setFakeNeteaseBackend,
    setFakeNeteaseRestart,
    setQrTtl,
    setSelfCheck,
} from './fakeAuthProviders';
import { probeSwitchCleanup } from './probeSwitchCleanup';
import type { AccountProbeApi } from './probeApi';

// dev/probes/accountBehavior/useAccountProbeHarness.ts
// 賬戶探針的「假 App」，分兩段：
// - useAccountProbeEnvironment：掛載時把內建 provider 換成六個假 provider、種好賬戶與當前平臺（假網易的本地後端
//   也在 fakeAuthProviders 裡），解除安裝時全部還原；就緒前不渲染首頁（平臺 hook 第一次跑時 provider 必須已經註冊，
//   否則它會把當前平臺回退成 netease 並寫進 localStorage）。
// - useAccountProbeModel：按 App 的方式裝出 HomeViewModel——真實的賬戶 controller（useLibraryAccountController，
//   登出表與 App 同形、只記賬，切換清理是應用的埠外包一層記賬；讀賬號走預設裝配 omni.readAccount），交給真實的
//   Home（registry 解析出的網格首頁 Grid3D）；登入畫在共用的登入窗口裡（src/components/login 的 LoginHost，
//   由 accountBehavior.probe.tsx 照 App 掛一個）；同時安裝 window.__accountProbe。

const ACTIVE_PROVIDER_STORAGE_KEY = 'active_online_provider_id';

const seedAccount = (providerId: string, status: 'authenticated' | 'anonymous'): void => {
    const store = useOnlineProviderAccountStore.getState();
    if (status === 'anonymous') {
        store.clearAccount(providerId);
        return;
    }
    store.updateAccount(providerId, {
        status: 'authenticated',
        user: accountUser(providerId),
        collections: [],
        hydration: 'ready',
        freshness: 'fresh',
        error: undefined,
    });
};

/** 裝好探針環境；返回是否就緒。 */
export const useAccountProbeEnvironment = (): boolean => {
    const [ready, setReady] = useState(false);

    useEffect(() => {
        const builtins: OnlineMusicProvider[] = listOnlineMusicProviders();
        builtins.forEach(provider => unregisterOnlineMusicProvider(provider.id));
        resetFakeAuth();
        ACCOUNT_PROVIDERS.forEach(rule => registerOnlineMusicProvider(createFakeAuthProvider(rule)));

        const accountStore = useOnlineProviderAccountStore.getState();
        const previousAccounts = accountStore.accounts;
        const previousProviderId = accountStore.activeProviderId;
        const previousStoredProviderId = localStorage.getItem(ACTIVE_PROVIDER_STORAGE_KEY);
        // 直接 setState，不走 setActiveProviderId：後者寫 localStorage（切換時平臺照常會寫，解除安裝時還原）。
        useOnlineProviderAccountStore.setState({ accounts: {}, activeProviderId: ACCOUNT_INITIAL_ACTIVE });
        ACCOUNT_PROVIDERS.forEach(rule => {
            if (rule.initial) seedAccount(rule.id, rule.initial);
        });

        useCollectionNavigationStore.getState().clear();
        useLibrarySuiteStore.setState({ suite: DEFAULT_LIBRARY_SUITE_ID });
        setReady(true);

        return () => {
            setReady(false);
            useCollectionNavigationStore.getState().clear();
            useOnlineProviderAccountStore.setState({ accounts: previousAccounts, activeProviderId: previousProviderId });
            if (previousStoredProviderId === null) localStorage.removeItem(ACTIVE_PROVIDER_STORAGE_KEY);
            else localStorage.setItem(ACTIVE_PROVIDER_STORAGE_KEY, previousStoredProviderId);
            ACCOUNT_PROVIDERS.forEach(rule => unregisterOnlineMusicProvider(rule.id));
            builtins.forEach(registerOnlineMusicProvider);
        };
    }, []);

    return ready;
};

// ---- 宿主注入給賬戶 controller 的表：與 App 的同形（退出、退出前的那一問、播放器埠），只記賬 ----
// 讀賬號不由宿主注入：controller 走預設裝配（omni.readAccount），落到假 provider 的 getLoginStatus，
// 那裡記 refresh、按 failRefresh 的編排失敗（fakeAuthProviders.ts）。

// 宿主登出：先記一筆，再走 omni.logout 和清賬戶（酷狗等 provider 的登出還會清自己的完整登入態）。
const logoutProbeAccount = async (providerId: OnlineProviderId): Promise<void> => {
    recordAccountCall({ op: 'host-logout', providerId });
    await omni.signOutAccount(providerId);
    useOnlineProviderAccountStore.getState().clearAccount(providerId);
};

const AUTH_PROVIDER_IDS = ACCOUNT_PROVIDERS.filter(rule => rule.auth).map(rule => rule.id);
const INITIAL_LOCAL_STATE: HomeLocalMusicState = {
    activeRow: 0,
    selectedGroup: null,
    detailStack: [],
    detailOriginView: null,
    focusedFolderIndex: 0,
    focusedAlbumIndex: 0,
    focusedArtistIndex: 0,
    focusedPlaylistIndex: 0,
};

const EMPTY_CATALOG: LocalLibraryCatalogSnapshot = {
    entities: [],
    assignments: [],
    ready: true,
    failed: false,
    reload: async () => {},
};

const NO_OP = () => {};

const PROBE_ACCOUNT_TABLES = { logout: logoutProbeAccount, confirmLogout: async () => true, switchCleanup: probeSwitchCleanup };

export type AccountProbeModel = {
    model: HomeViewModel;
    account: LibraryAccountController;
    accountTabVisible: boolean;
};

/** 首頁模型（交給真實的 Home）、賬戶 controller 與賬戶面板開關；同時安裝 window.__accountProbe。 */
export const useAccountProbeModel = (): AccountProbeModel => {
    const [localMusicState, setLocalMusicState] = useState<HomeLocalMusicState>(INITIAL_LOCAL_STATE);
    const [accountTabVisible, setAccountTabVisible] = useState(false);
    const account = useLibraryAccountController(PROBE_ACCOUNT_TABLES);
    const { providers, activeProviderId } = useLibraryAccountProviders(account);
    const activeProvider = resolveActiveProviderSummary(providers, activeProviderId);

    const onOpenCollection = useCallback<HomeViewModel['onOpenCollection']>(collection => {
        useCollectionNavigationStore.getState().openRoot(collection, 'home');
    }, []);
    const onPushCollection = useCallback<HomeViewModel['onPushCollection']>(collection => {
        onProbePushCollection(collection);
    }, []);

    const activeCollections = activeProvider?.collections;
    const surfaceProps = useMemo<HomeSurfaceProps>(() => ({
        ...PROBE_SURFACE_CALLBACKS,
        onRefreshUser: NO_OP,
        onRefreshLocalSongs: NO_OP,
        onRefreshLocalPlaylists: NO_OP,
        user: activeProvider?.user ?? null,
        playlists: activeCollections?.filter(collection => collection.type !== 'cloud') ?? [],
        cloudPlaylist: activeCollections?.find(collection => collection.type === 'cloud') ?? null,
        localSongs: [],
        localLibraryCatalog: EMPTY_CATALOG,
        localPlaylists: [],
        localMusicState,
        setLocalMusicState,
        navidromeEnabled: false,
        onSearchCommitted: NO_OP,
        onOpenSettings: NO_OP,
        theme: DEFAULT_THEME,
    }), [activeCollections, activeProvider?.user, localMusicState]);

    const model = useMemo<HomeViewModel>(() => ({
        surfaceProps,
        account,
        onOpenCollection,
        onPushCollection,
        onPopCollectionTo: onProbePopCollectionTo,
        onBackCollection: onProbeBackCollection,
    }), [account, onOpenCollection, onPushCollection, surfaceProps]);

    const accountRef = useRef(account);
    accountRef.current = account;
    useEffect(() => {
        let switchResult: string | null = null;
        const api: AccountProbeApi = {
            ready: () => true,
            providers: () => accountRef.current.getSnapshot().providers.map(provider => provider.providerId),
            activeProvider: () => useOnlineProviderAccountStore.getState().activeProviderId,
            accountStatus: providerId => useOnlineProviderAccountStore.getState().accounts[providerId]?.status ?? 'unknown',
            pendingSwitch: () => accountRef.current.getSnapshot().pendingSwitch?.to ?? null,
            requestGeneration: () => omni.getActiveRequestGeneration(),
            calls: () => getAccountCalls(),
            clearLog: clearAccountCalls,
            scriptQr: scriptQrStates,
            setQrTtl,
            failRefresh,
            failCreate,
            setSelfCheck,
            setAccount: seedAccount,
            setActive: providerId => useOnlineProviderAccountStore.setState({ activeProviderId: providerId }),
            setNeteaseBackend: setFakeNeteaseBackend,
            setBackendRestart: setFakeNeteaseRestart,
            suite: () => useLibrarySuiteStore.getState().suite,
            setSuite: suiteId => useLibrarySuiteStore.getState().setSuite(suiteId),
            startLogin: async providerId => (await accountRef.current.startLogin(providerId)).status,
            requestSwitch: providerId => {
                switchResult = null;
                void accountRef.current.requestSwitch(providerId).then(result => {
                    switchResult = result.status === 'declined' ? `declined:${result.reason}` : result.status;
                });
            },
            switchResult: () => switchResult,
            showAccountTab: setAccountTabVisible,
        };
        window.__accountProbe = api;
        return () => {
            if (window.__accountProbe === api) delete window.__accountProbe;
        };
    }, []);

    return { model, account, accountTabVisible };
};
