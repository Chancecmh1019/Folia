import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LocalSong } from '../../../src/types';
import type { FoliaPlaylistSummary } from '../../../src/types/foliaPlaylist';
import type { ProviderCollection } from '../../../src/types/onlineMusic';
import type { HomeViewModel } from '../../../src/components/app/home/buildHomeModel';
import type { HomeLocalMusicState, HomeSurfaceProps } from '../../../src/components/app/home/homeSurfaceTypes';
import type { GridViewCollectionDescriptor } from '../../../src/components/app/home/gridViewCollectionAdapters';
import { useLocalLibraryCatalog } from '../../../src/hooks/useLocalLibraryCatalog';
import { getFoliaPlaylistSummaries } from '../../../src/services/foliaPlaylist/foliaPlaylistService';
import type { LibraryAccountController } from '../../../src/library/core/account/account.contract';
import { useLibraryAccountController, type LibraryAccountHostTables } from '../../../src/library/app/useLibraryAccountController';
import { useLibraryAccountProviders } from '../../../src/library/core/account/useLibraryAccount';
import { resolveActiveProviderSummary } from '../../../src/library/core/account/accountRules';
import { useCollectionNavigationStore } from '../../../src/stores/useCollectionNavigationStore';
import { useOnlineProviderAccountStore } from '../../../src/stores/useOnlineProviderAccountStore';
import { useStatusMessageStore } from '../../../src/stores/useStatusMessageStore';
import { useLibrarySuiteStore } from '../../../src/library/core/suite/useLibrarySuiteStore';
import { useLibraryBrowseSessionStore } from '../../../src/library/core/shared/useLibraryBrowseSessionStore';
import { DEFAULT_LIBRARY_SUITE_ID } from '../../../src/library/core/suite/librarySuites';
import { collectionKey } from '../../../src/library/core/collection/collectionIdentity';
import { omni } from '../../../src/services/onlineMusic/omni';
import { unregisterOnlineMusicProvider } from '../../../src/services/onlineMusic/providerRegistry';
import { DEFAULT_THEME } from '../../../src/services/baseThemes';
import { homeUserId, homeUserName, PROBE_PROVIDER_A, PROBE_PROVIDER_B } from '../libraryBehavior/fixtureRules';
import { registerFakeProviders, resetFakeProviders } from '../libraryBehavior/fakeProviders';
import { installNavidromeShim, NAVIDROME_PROBE_CONFIG } from '../libraryBehavior/navidromeShim';
import { recordProbeCall } from '../libraryBehavior/probeLog';
import { probeRefreshGate, releaseAllProbeRefreshGates } from '../libraryBehavior/probeGates';
import { PROBE_SURFACE_CALLBACKS } from '../libraryBehavior/probeSurfaceCallbacks';
import {
    isProbeSandbox,
    onProbeBackCollection,
    onProbePopCollectionTo,
    onProbePushCollection,
} from '../libraryBehavior/useLibraryProbeHarness';
import { readHomeLibrary, seedHomeLibrary } from './homeLocalFixtures';
import { installHomeServiceHook } from './serviceStubs';
import { installHomeProbeApi } from './homeProbeApi';
import type { HomeProbeDescriptor } from './probeApi';

// dev/probes/homeBehavior/useHomeProbeHarness.ts
// 首頁探針的「假 App」，分兩段：
// - useHomeProbeEnvironment：掛載時裝好假 provider（首頁檔）、兩個已登入賬戶、Navidrome 配置與墊片、
//   本地曲庫種子和服務鉤子，解除安裝時全部拆掉；就緒前不渲染首頁（平臺 hook 要在 provider 註冊之後才第一次跑，
//   否則它會把選中的 provider 回退成 netease 並寫進 localStorage）。
// - useHomeProbeModel：按 App 的方式裝出 HomeViewModel（真實的賬戶 controller、本地曲庫狀態、
//   只記賬的播放回調），交給真實的 Home 元件；同時安裝 window.__homeProbe。

const NAVIDROME_CONFIG_KEY = 'navidrome_config';
const ACTIVE_PROVIDER_STORAGE_KEY = 'active_online_provider_id';
const PROBE_PROVIDERS = [PROBE_PROVIDER_A, PROBE_PROVIDER_B];
const PAGE_LIMIT = 50;

export type HomeProbeLibrary = { songs: LocalSong[]; playlists: FoliaPlaylistSummary[] };

// 一個 provider 的賬戶：按 App 重新整理歌單的方式翻頁取使用者歌單，再取雲盤；請求都經假 provider 記賬。
const loadProbeAccount = async (providerId: string): Promise<void> => {
    const user = { id: homeUserId(providerId), nickname: homeUserName(providerId) };
    const store = useOnlineProviderAccountStore.getState();
    if (!store.accounts[providerId]?.user) {
        store.updateAccount(providerId, {
            status: 'authenticated',
            user,
            collections: [],
            hydration: 'ready',
            freshness: 'fresh',
        });
    }
    // The app's own account read: the fake provider's playlists and cloud collection land in the store.
    await omni.readAccount(providerId, 'sync');
};

const loadProbeAccounts = () => Promise.all(PROBE_PROVIDERS.map(loadProbeAccount));

/** 裝好探針環境；返回就緒後的本地曲庫（未就緒為 null）。 */
export const useHomeProbeEnvironment = (sandbox: boolean): HomeProbeLibrary | null => {
    const [library, setLibrary] = useState<HomeProbeLibrary | null>(null);

    useEffect(() => {
        if (!sandbox) return undefined;
        registerFakeProviders('home');
        resetFakeProviders();
        releaseAllProbeRefreshGates();
        const accountStore = useOnlineProviderAccountStore.getState();
        const previousProviderId = accountStore.activeProviderId;
        const previousStoredProviderId = localStorage.getItem(ACTIVE_PROVIDER_STORAGE_KEY);
        const previousAccounts = accountStore.accounts;
        // 直接 setState，不走 setActiveProviderId：後者寫 localStorage（切換 provider 時平臺照常會寫，解除安裝時還原）。
        useOnlineProviderAccountStore.setState({ activeProviderId: PROBE_PROVIDER_A });
        useCollectionNavigationStore.getState().clear();
        useLibrarySuiteStore.setState({ suite: DEFAULT_LIBRARY_SUITE_ID });
        useLibraryBrowseSessionStore.setState({ sessions: {}, order: [] });

        const previousNavidromeConfig = localStorage.getItem(NAVIDROME_CONFIG_KEY);
        localStorage.setItem(NAVIDROME_CONFIG_KEY, JSON.stringify(NAVIDROME_PROBE_CONFIG));
        const uninstallShim = installNavidromeShim();
        const uninstallServiceHook = installHomeServiceHook();
        // 全域性 toast 通道上的每一條都記賬：歌單檔案的匯入對話方塊自己在這條通道上報結果，不經過 onStatusMessage。
        useStatusMessageStore.getState().setMessage(null);
        const unsubscribeToasts = useStatusMessageStore.subscribe((state, previous) => {
            if (!state.message || state.message === previous.message) return;
            recordProbeCall({ kind: 'toast', ids: [], text: state.message.text, status: state.message.type });
        });

        let cancelled = false;
        void Promise.all([seedHomeLibrary(), loadProbeAccounts()]).then(([seeded]) => {
            if (!cancelled) setLibrary(seeded);
        });

        return () => {
            cancelled = true;
            setLibrary(null);
            unsubscribeToasts();
            uninstallServiceHook();
            uninstallShim();
            if (previousNavidromeConfig === null) localStorage.removeItem(NAVIDROME_CONFIG_KEY);
            else localStorage.setItem(NAVIDROME_CONFIG_KEY, previousNavidromeConfig);
            if (previousStoredProviderId === null) localStorage.removeItem(ACTIVE_PROVIDER_STORAGE_KEY);
            else localStorage.setItem(ACTIVE_PROVIDER_STORAGE_KEY, previousStoredProviderId);
            useCollectionNavigationStore.getState().clear();
            useOnlineProviderAccountStore.setState({ activeProviderId: previousProviderId, accounts: previousAccounts });
            PROBE_PROVIDERS.forEach(unregisterOnlineMusicProvider);
        };
    }, [sandbox]);

    return library;
};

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

// 賬戶 controller 的宿主表：探針不登出，切換時也不清播放、不問（與原先不帶 prepare 的平臺一樣），
// 常量保證身份穩定。
const PROBE_ACCOUNT_TABLES: LibraryAccountHostTables = {
    logout: async () => {},
    confirmLogout: async () => true,
    switchCleanup: { leaveProvider: () => {}, holdsSongsOf: () => false, dropSongsOf: () => {} },
};

/** 切換平臺並當場確認（首頁用例只關心切換之後的資料，不經確認框）；返回是否切了過去。 */
const switchAndConfirm = async (account: LibraryAccountController, providerId: string): Promise<boolean> => {
    const request = account.requestSwitch(providerId);
    const pending = account.getSnapshot().pendingSwitch;
    if (pending?.to === providerId) void account.confirmSwitch(pending.id);
    return (await request).status === 'switched';
};

// 宿主收到的集合描述，只留可序列化、用例要斷言的欄位。
const summarizeDescriptor = (collection: GridViewCollectionDescriptor): HomeProbeDescriptor => {
    const raw = collection as unknown as Record<string, unknown>;
    return {
        key: collectionKey(collection),
        source: collection.source,
        ...(collection.source === 'online' ? { providerId: collection.providerId } : {}),
        type: String(collection.type),
        id: String(collection.id),
        name: String(collection.name),
        ...(Array.isArray(raw.songIds) ? { songIds: raw.songIds as string[] } : {}),
        ...(raw.isVirtual !== undefined ? { isVirtual: Boolean(raw.isVirtual) } : {}),
        ...(raw.editable !== undefined ? { editable: Boolean(raw.editable) } : {}),
        ...(typeof raw.entityId === 'string' ? { entityId: raw.entityId } : {}),
    };
};

/** 首頁模型（交給真實的 Home）與 Home 的掛載 key（remount 時變）。 */
export const useHomeProbeModel = (initial: HomeProbeLibrary): { model: HomeViewModel; mountKey: number } => {
    const [localSongs, setLocalSongs] = useState<LocalSong[]>(initial.songs);
    const [localPlaylists, setLocalPlaylists] = useState<FoliaPlaylistSummary[]>(initial.playlists);
    const [localMusicState, setLocalMusicState] = useState<HomeLocalMusicState>(INITIAL_LOCAL_STATE);
    const [navidromeFocusedAlbumIndex, setNavidromeFocusedAlbumIndex] = useState(0);
    const [mountKey, setMountKey] = useState(0);
    const [stage, setStage] = useState<{ enabled: boolean; active?: boolean }>({ enabled: false });
    const localLibraryCatalog = useLocalLibraryCatalog(localSongs);
    const account = useLibraryAccountController(PROBE_ACCOUNT_TABLES);
    const { providers, activeProviderId } = useLibraryAccountProviders(account);
    const activeProvider = resolveActiveProviderSummary(providers, activeProviderId);

    const refreshLocal = useCallback(async () => {
        recordProbeCall({ kind: 'refreshLocalSongs', ids: [] });
        await probeRefreshGate('refreshLocalSongs').wait();
        const { songs, playlists } = await readHomeLibrary();
        setLocalSongs(songs);
        setLocalPlaylists(playlists);
    }, []);

    const refreshUser = useCallback(async () => {
        recordProbeCall({ kind: 'refreshUser', ids: [] });
        await probeRefreshGate('refreshUser').wait();
        await loadProbeAccounts();
    }, []);

    const onOpenCollection = useCallback((collection: GridViewCollectionDescriptor) => {
        const summary = summarizeDescriptor(collection);
        recordProbeCall({ kind: 'openCollection', ids: summary.songIds ?? [], key: summary.key, detail: summary });
        useCollectionNavigationStore.getState().openRoot(collection, 'home');
    }, []);
    const onPushCollection = useCallback((collection: GridViewCollectionDescriptor) => {
        onProbePushCollection(collection);
    }, []);

    const activeCollections = activeProvider?.collections;
    // 前往 Lattice（首頁工具格「佇列拼貼」、bravais 工具面板）：只記賬。預設不給（首頁工具格與原來一樣），用例經 setLattice 開啟。
    const [latticeEnabled, setLatticeEnabled] = useState(false);
    const openLattice = useCallback(() => recordProbeCall({ kind: 'openLattice', ids: [] }), []);
    const surfaceProps = useMemo<HomeSurfaceProps>(() => ({
        ...PROBE_SURFACE_CALLBACKS,
        onRefreshUser: () => void refreshUser(),
        onRefreshLocalSongs: refreshLocal,
        onRefreshLocalPlaylists: async () => setLocalPlaylists(await getFoliaPlaylistSummaries()),
        user: activeProvider?.user ?? null,
        playlists: activeCollections?.filter(collection => collection.type !== 'cloud') ?? [],
        cloudPlaylist: activeCollections?.find(collection => collection.type === 'cloud') ?? null,
        localSongs,
        localLibraryCatalog,
        localPlaylists,
        localMusicState,
        setLocalMusicState,
        navidromeEnabled: true,
        navidromeFocusedAlbumIndex,
        setNavidromeFocusedAlbumIndex,
        onSearchCommitted: (query, sourceTab) => recordProbeCall({ kind: 'searchCommitted', ids: [], text: query, key: String(sourceTab) }),
        onOpenSettings: () => {},
        stageEnabled: stage.enabled,
        stageIsActive: Boolean(stage.active),
        onOpenStagePlayer: stage.enabled ? () => recordProbeCall({ kind: 'openStagePlayer', ids: [] }) : undefined,
        onOpenLattice: latticeEnabled ? openLattice : undefined,
        theme: DEFAULT_THEME,
    }), [
        stage,
        activeCollections,
        localLibraryCatalog,
        localMusicState,
        localPlaylists,
        localSongs,
        navidromeFocusedAlbumIndex,
        activeProvider?.user,
        refreshLocal,
        refreshUser,
        openLattice,
        latticeEnabled,
    ]);

    const model = useMemo<HomeViewModel>(() => ({
        surfaceProps,
        account,
        onOpenCollection,
        onPushCollection,
        onPopCollectionTo: onProbePopCollectionTo,
        onBackCollection: onProbeBackCollection,
    }), [account, onOpenCollection, onPushCollection, surfaceProps]);

    const latestRef = useRef({ account, localSongs, localPlaylists });
    latestRef.current = { account, localSongs, localPlaylists };
    useEffect(() => installHomeProbeApi({
        sandbox: true,
        ready: () => true,
        remount: () => setMountKey(key => key + 1),
        localSongIds: () => latestRef.current.localSongs.map(song => song.id),
        localPlaylists: () => latestRef.current.localPlaylists.map(playlist => ({
            id: playlist.id,
            name: playlist.name,
            // 摘要裡記著歌單開頭那一段的本地歌；探針的歌單都很短，就是全部。
            songIds: playlist.coverLocalSongIds ?? [],
        })),
        providers: () => latestRef.current.account.getSnapshot().providers.map(provider => provider.providerId),
        activeProvider: () => latestRef.current.account.getSnapshot().activeProviderId,
        switchProvider: providerId => switchAndConfirm(latestRef.current.account, providerId),
        signOut: providerId => useOnlineProviderAccountStore.getState().clearAccount(providerId),
        setStage,
        setLattice: setLatticeEnabled,
    }), []);

    return { model, mountKey };
};

export { isProbeSandbox };
