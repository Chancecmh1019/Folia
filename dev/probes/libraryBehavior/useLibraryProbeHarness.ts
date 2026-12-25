import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { LocalSong } from '../../../src/types';
import type { FoliaPlaylistSummary } from '../../../src/types/foliaPlaylist';
import type { ProviderCollection } from '../../../src/types/onlineMusic';
import type { HomeSurfaceProps } from '../../../src/components/app/home/homeSurfaceTypes';
import {
    createLocalGridViewCollection,
    createNavidromeGridViewCollection,
    createOnlineGridViewCollection,
    type GridViewCollectionDescriptor,
} from '../../../src/components/app/home/gridViewCollectionAdapters';
import { buildLocalHomeGroups } from '../../../src/library/core/home/localHomeModel';
import { buildFoliaHomeGroups } from '../../../src/library/core/home/foliaHomeModel';
import { getLocalCoverAssetUrl } from '../../../src/services/localCoverAssetUrl';
import { getFoliaPlaylistSummaries } from '../../../src/services/foliaPlaylist/foliaPlaylistService';
import { useLocalLibraryCatalog, type LocalLibraryCatalogSnapshot } from '../../../src/hooks/useLocalLibraryCatalog';
import {
    notifyCollectionPop,
    useCollectionNavigationStore,
    type CollectionNavigationSnapshot,
} from '../../../src/stores/useCollectionNavigationStore';
import { resolveCollectionPopTo } from '../../../src/library/core/collection/collectionNavigation';
import type { CollectionNavigationOrigin } from '../../../src/library/core/collection/collection.contract';
import { useOnlineProviderAccountStore } from '../../../src/stores/useOnlineProviderAccountStore';
import { useLibrarySuiteStore } from '../../../src/library/core/suite/useLibrarySuiteStore';
import { DEFAULT_LIBRARY_SUITE_ID } from '../../../src/library/core/suite/librarySuites';
import { useLibraryBrowseSessionStore } from '../../../src/library/core/shared/useLibraryBrowseSessionStore';
import { unregisterOnlineMusicProvider } from '../../../src/services/onlineMusic/providerRegistry';
import { DEFAULT_THEME } from '../../../src/services/baseThemes';
import {
    LOCAL_PLAYLIST_NAME,
    NAVIDROME_ALBUM_ID,
    NAVIDROME_ALBUM_SONGS,
    NAVIDROME_DUPES_PLAYLIST_ID,
    NAVIDROME_DUPES_PLAYLIST_SONGS,
    NAVIDROME_PLAYLIST_ID,
    NAVIDROME_PLAYLIST_SONGS,
    NAVIDROME_HOME_ARTISTS,
    ONLINE_ARTISTS,
    ONLINE_FIXTURES,
    PROBE_PROVIDER_A,
    PROBE_PROVIDER_B,
    type ArtistFixtureId,
    type OnlineFixtureId,
    type ProbeFixtureId,
} from './fixtureRules';
import { describeOnlineFixture, registerFakeProviders, resetFakeProviders } from './fakeProviders';
import { IN_MEMORY_LOCAL_PLAYLIST, LOCAL_FIXTURE_SONGS, readLocalLibrary, seedLocalLibrary } from './localFixtures';
import { installNavidromeShim, NAVIDROME_PROBE_CONFIG } from './navidromeShim';
import { recordProbeCall } from './probeLog';
import { PROBE_SURFACE_CALLBACKS, resetProbeQueue } from './probeSurfaceCallbacks';
import { useStatusMessageStore } from '../../../src/stores/useStatusMessageStore';
import { probeRefreshGate, releaseAllProbeRefreshGates } from './probeGates';
import { installLibraryProbeApi } from './libraryProbeApi';

// dev/probes/libraryBehavior/useLibraryProbeHarness.ts
// 探針的「假 App」：裝配 GridViewOverlayHost 需要的 surfaceProps（回撥全部記賬）、導航回撥
// （去掉 history 的 useAppNavigation），以及把 fixture id 換成首頁同款集合描述的入口。

const NAVIDROME_CONFIG_KEY = 'navidrome_config';
const ALL_FIXTURES = [
    ...Object.keys(ONLINE_FIXTURES),
    'local-all',
    'local-folder',
    'local-playlist',
    'local-album',
    'navi-album',
    'navi-playlist',
    'navi-playlist-dupes',
] as ProbeFixtureId[];
const SANDBOX_ONLY: ReadonlySet<ProbeFixtureId> = new Set([
    'local-playlist',
    'local-album',
    'navi-album',
    'navi-playlist',
    'navi-playlist-dupes',
]);

export const isProbeSandbox = (): boolean => (
    Boolean(navigator.webdriver) || new URLSearchParams(window.location.search).has('sandbox')
);

const STATIC_CATALOG: LocalLibraryCatalogSnapshot = {
    entities: [],
    assignments: [],
    ready: true,
    failed: false,
    reload: async () => {},
};

// 首頁「歌單」頁籤裡能看到的那幾張：每日推薦在真實首頁屬於電臺頁籤，不在歌單列表裡。
const buildPlaylistList = (): ProviderCollection[] => (
    (Object.keys(ONLINE_FIXTURES) as OnlineFixtureId[])
        .filter(id => ONLINE_FIXTURES[id].type === 'playlist')
        .map(describeOnlineFixture)
);

// 等價於瀏覽器後退（popstate）：先發「將要彈棧」的通知（宿主據此讓 suite 跑 beforeBack），再改 store。
// 應用內返回（返回按鈕、Escape）也落到這裡，和真實應用裡 backCollection 走 history.back() 一樣。
const popNavigation = () => {
    const store = useCollectionNavigationStore.getState();
    const snapshot = store.snapshot;
    if (!snapshot || snapshot.stack.length <= 1) {
        notifyCollectionPop(null);
        store.clear();
        return;
    }
    const next = { ...snapshot, stack: snapshot.stack.slice(0, -1) };
    notifyCollectionPop(next);
    store.restore(next);
};

// 彈到 to（更淺的一層；null 是整個關掉）：和瀏覽器後退同一個順序，先通知再改 store。真實應用裡面包屑跳層
// 走 history.go(-k)，落地後的 popstate 也是這個順序（見 useAppNavigation 的 traverseCollectionTo）。
const popNavigationTo = (to: CollectionNavigationSnapshot | null) => {
    notifyCollectionPop(to);
    useCollectionNavigationStore.getState().restore(to);
};

// 壓棧（N1 摺疊緊鄰往返）：要進入的正好是上一層時當作一次返回，與真實應用一致（那裡走 backCollection）。
const pushNavigation = (collection: GridViewCollectionDescriptor) => {
    const decision = useCollectionNavigationStore.getState().push(collection);
    if (decision.kind === 'back') popNavigation();
};

// 麵包屑跳層：depth 是保留的層數，0 為整個關掉。
const popNavigationToDepth = (depth: number) => {
    const to = resolveCollectionPopTo(useCollectionNavigationStore.getState().snapshot, depth);
    if (to !== undefined) popNavigationTo(to);
};

export type LibraryProbeHarness = {
    sandbox: boolean;
    ready: boolean;
    fixtures: ProbeFixtureId[];
    surfaceProps: HomeSurfaceProps;
    open: (fixtureId: ProbeFixtureId) => void;
    back: () => void;
    onOpenCollection: (collection: GridViewCollectionDescriptor) => void;
    onPushCollection: (collection: GridViewCollectionDescriptor) => void;
};

// Outside the sandbox the static catalog is used: the live one is given no songs (and so lends no album covers).
const NO_LOCAL_SONGS: LocalSong[] = [];

export const useLibraryProbeHarness = (): LibraryProbeHarness => {
    const { t } = useTranslation();
    const sandbox = useMemo(isProbeSandbox, []);
    const [ready, setReady] = useState(false);
    const [localSongs, setLocalSongs] = useState<LocalSong[]>(sandbox ? [] : LOCAL_FIXTURE_SONGS);
    const [localPlaylists, setLocalPlaylists] = useState<FoliaPlaylistSummary[]>(sandbox ? [] : [IN_MEMORY_LOCAL_PLAYLIST]);
    const [playlists, setPlaylists] = useState<ProviderCollection[]>([]);
    const liveCatalog = useLocalLibraryCatalog(sandbox ? localSongs : NO_LOCAL_SONGS);
    const localLibraryCatalog = sandbox ? liveCatalog : STATIC_CATALOG;

    // 假 provider、Navidrome 墊片和種子資料都在掛載時裝、解除安裝時拆：gallery 會 eager import 全部探針，
    // 模組頂層的副作用會汙染別的探針。
    useEffect(() => {
        registerFakeProviders();
        resetFakeProviders();
        resetProbeQueue();
        releaseAllProbeRefreshGates();
        // 全域性 toast 通道上的每一條都記賬（歌手頁的入隊提示走它，不經過 onStatusMessage）。
        useStatusMessageStore.getState().setMessage(null);
        const unsubscribeToasts = useStatusMessageStore.subscribe((state, previous) => {
            if (!state.message || state.message === previous.message) return;
            recordProbeCall({ kind: 'toast', ids: [], text: state.message.text, status: state.message.type });
        });
        setPlaylists(buildPlaylistList());
        const previousProviderId = useOnlineProviderAccountStore.getState().activeProviderId;
        // 直接 setState，不走 setActiveProviderId：後者會寫 localStorage，手動開啟探針會改掉開發者自己的選擇。
        useOnlineProviderAccountStore.setState({ activeProviderId: PROBE_PROVIDER_A });
        useCollectionNavigationStore.getState().clear();
        // 每次掛載都從預設 suite（網格）、空會話開始；用例需要 TUI 時自己切。
        useLibrarySuiteStore.setState({ suite: DEFAULT_LIBRARY_SUITE_ID });
        useLibraryBrowseSessionStore.setState({ sessions: {}, order: [] });

        let cancelled = false;
        let uninstallShim: (() => void) | undefined;
        const previousNavidromeConfig = localStorage.getItem(NAVIDROME_CONFIG_KEY);
        if (sandbox) {
            localStorage.setItem(NAVIDROME_CONFIG_KEY, JSON.stringify(NAVIDROME_PROBE_CONFIG));
            uninstallShim = installNavidromeShim();
            void seedLocalLibrary().then(({ songs, playlists: seededPlaylists }) => {
                if (cancelled) return;
                setLocalSongs(songs);
                setLocalPlaylists(seededPlaylists);
                setReady(true);
            });
        } else {
            setReady(true);
        }

        return () => {
            cancelled = true;
            unsubscribeToasts();
            uninstallShim?.();
            if (sandbox) {
                if (previousNavidromeConfig === null) localStorage.removeItem(NAVIDROME_CONFIG_KEY);
                else localStorage.setItem(NAVIDROME_CONFIG_KEY, previousNavidromeConfig);
            }
            useCollectionNavigationStore.getState().clear();
            useOnlineProviderAccountStore.setState({ activeProviderId: previousProviderId });
            unregisterOnlineMusicProvider(PROBE_PROVIDER_A);
            unregisterOnlineMusicProvider(PROBE_PROVIDER_B);
        };
    }, [sandbox]);

    const refreshLocal = useCallback(async () => {
        recordProbeCall({ kind: 'refreshLocalSongs', ids: [] });
        await probeRefreshGate('refreshLocalSongs').wait();
        if (!sandbox) return;
        const { songs, playlists: storedPlaylists } = await readLocalLibrary();
        setLocalSongs(songs);
        setLocalPlaylists(storedPlaylists);
    }, [sandbox]);

    const surfaceProps = useMemo<HomeSurfaceProps>(() => ({
        ...PROBE_SURFACE_CALLBACKS,
        onRefreshUser: async () => {
            recordProbeCall({ kind: 'refreshUser', ids: [] });
            await probeRefreshGate('refreshUser').wait();
            setPlaylists(buildPlaylistList());
        },
        onRefreshLocalSongs: refreshLocal,
        onRefreshLocalPlaylists: async () => {
            if (sandbox) setLocalPlaylists((await getFoliaPlaylistSummaries()).filter(playlist => playlist.name === LOCAL_PLAYLIST_NAME));
        },
        user: { id: 'probe-user', nickname: 'Probe User' },
        playlists,
        localSongs,
        localLibraryCatalog,
        localPlaylists,
        localMusicState: {
            activeRow: 0,
            selectedGroup: null,
            detailStack: [],
            detailOriginView: null,
            focusedFolderIndex: 0,
            focusedAlbumIndex: 0,
            focusedArtistIndex: 0,
            focusedPlaylistIndex: 0,
        },
        setLocalMusicState: () => {},
        onSearchCommitted: () => {},
        theme: DEFAULT_THEME,
    }), [localLibraryCatalog, localPlaylists, localSongs, playlists, refreshLocal, sandbox]);

    const onOpenCollection = useCallback((collection: GridViewCollectionDescriptor) => {
        useCollectionNavigationStore.getState().openRoot(collection, 'home');
    }, []);
    const onPushCollection = useCallback((collection: GridViewCollectionDescriptor) => {
        pushNavigation(collection);
    }, []);

    // 把 fixture id 換成首頁同款的集合描述：線上走 createOnlineGridViewCollection，本地走 Grid3D 的分組。
    const resolveFixture = useCallback((fixtureId: ProbeFixtureId): GridViewCollectionDescriptor | null => {
        if (fixtureId in ONLINE_FIXTURES) {
            const id = fixtureId as OnlineFixtureId;
            return createOnlineGridViewCollection(describeOnlineFixture(id), ONLINE_FIXTURES[id].providerId);
        }
        if (fixtureId === 'navi-album') {
            return createNavidromeGridViewCollection({ id: NAVIDROME_ALBUM_ID, name: 'Navi Album', trackCount: NAVIDROME_ALBUM_SONGS.length }, 'album');
        }
        if (fixtureId === 'navi-playlist') {
            return createNavidromeGridViewCollection({
                id: NAVIDROME_PLAYLIST_ID,
                name: 'Navi Playlist',
                trackCount: NAVIDROME_PLAYLIST_SONGS.length,
                editable: true,
            } as Parameters<typeof createNavidromeGridViewCollection>[0], 'playlist');
        }
        if (fixtureId === 'navi-playlist-dupes') {
            return createNavidromeGridViewCollection({
                id: NAVIDROME_DUPES_PLAYLIST_ID,
                name: 'Navi Duplicates',
                trackCount: NAVIDROME_DUPES_PLAYLIST_SONGS.length,
                editable: true,
            } as Parameters<typeof createNavidromeGridViewCollection>[0], 'playlist');
        }
        const groups = buildLocalHomeGroups(localSongs, t, localLibraryCatalog.ready ? localLibraryCatalog : undefined, getLocalCoverAssetUrl);
        const group = fixtureId === 'local-all'
            ? groups.folders.find(candidate => candidate.isVirtual)
            : fixtureId === 'local-folder'
                ? groups.folders.find(candidate => candidate.id === 'folder-Folder A')
                : fixtureId === 'local-playlist'
                    ? buildFoliaHomeGroups(localPlaylists, localSongs, t, getLocalCoverAssetUrl).find(candidate => candidate.name === LOCAL_PLAYLIST_NAME)
                    : groups.albums.find(candidate => candidate.name === 'Alpha Album' && candidate.entityId);
        return group ? createLocalGridViewCollection(group) : null;
    }, [localLibraryCatalog, localPlaylists, localSongs, t]);

    const open = useCallback((fixtureId: ProbeFixtureId, origin: CollectionNavigationOrigin = 'home') => {
        if (SANDBOX_ONLY.has(fixtureId) && !sandbox) {
            console.warn(`[libraryBehavior] ${fixtureId} needs sandbox mode (?probe=libraryBehavior&sandbox)`);
            return;
        }
        const collection = resolveFixture(fixtureId);
        if (!collection) {
            console.warn(`[libraryBehavior] fixture ${fixtureId} is not available yet`);
            return;
        }
        if (origin === 'home') onOpenCollection(collection);
        else useCollectionNavigationStore.getState().openRoot(collection, origin);
    }, [onOpenCollection, resolveFixture, sandbox]);

    // 從當前集合壓入一個 fixture 集合（經 onPushCollection，N1 的規則與真實宿主一致）。
    const push = useCallback((fixtureId: ProbeFixtureId): boolean => {
        if (SANDBOX_ONLY.has(fixtureId) && !sandbox) return false;
        const collection = resolveFixture(fixtureId);
        if (!collection || !useCollectionNavigationStore.getState().snapshot) return false;
        onPushCollection(collection);
        return true;
    }, [onPushCollection, resolveFixture, sandbox]);

    // 從當前集合壓入一個本地歌手頁（首頁同款的分組描述）。用來驗證沒實現歌手頁的 suite 回退到網格；
    // 直接寫導航 store，與真實介面裡點歌手名之後宿主做的壓棧是同一個動作（只是沒有轉場）。
    const pushArtist = useCallback((): boolean => {
        if (!sandbox) return false;
        const groups = buildLocalHomeGroups(localSongs, t, localLibraryCatalog.ready ? localLibraryCatalog : undefined, getLocalCoverAssetUrl);
        const artist = groups.artists.find(candidate => candidate.entityId) ?? groups.artists[0];
        if (!artist || !useCollectionNavigationStore.getState().snapshot) return false;
        onPushCollection(createLocalGridViewCollection(artist));
        return true;
    }, [localLibraryCatalog, localSongs, onPushCollection, sandbox, t]);

    // 以根層開啟一個歌手頁。線上用搜索結果同款的描述（createSearchArtistCollection 解析出的形狀），
    // Navidrome 與本地用首頁同款（本地走 Grid3D 的歌手分組）。
    const openArtist = useCallback((fixtureId: ArtistFixtureId): boolean => {
        if (fixtureId === 'artist-main' || fixtureId === 'artist-guest') {
            const rule = ONLINE_ARTISTS[fixtureId];
            onOpenCollection({ source: 'online', providerId: rule.providerId, id: rule.artistId, name: rule.name, type: 'artist' });
            return true;
        }
        if (!sandbox) return false;
        if (fixtureId === 'navi-artist' || fixtureId === 'navi-artist-2') {
            const artist = NAVIDROME_HOME_ARTISTS[fixtureId === 'navi-artist' ? 0 : 1];
            onOpenCollection({ source: 'navidrome', id: artist.id, name: artist.name, type: 'artist' });
            return true;
        }
        const groups = buildLocalHomeGroups(localSongs, t, localLibraryCatalog.ready ? localLibraryCatalog : undefined, getLocalCoverAssetUrl);
        const artist = groups.artists.find(candidate => candidate.entityId);
        if (!artist) return false;
        onOpenCollection(createLocalGridViewCollection(artist));
        return true;
    }, [localLibraryCatalog, localSongs, onOpenCollection, sandbox, t]);

    const latestRef = useRef({ open, ready, push, pushArtist, openArtist, refreshLocal });
    latestRef.current = { open, ready, push, pushArtist, openArtist, refreshLocal };
    useEffect(() => installLibraryProbeApi({
        sandbox,
        fixtures: () => ALL_FIXTURES,
        ready: () => latestRef.current.ready,
        open: (fixtureId, origin) => latestRef.current.open(fixtureId, origin),
        back: popNavigation,
        push: fixtureId => latestRef.current.push(fixtureId),
        pushArtist: () => latestRef.current.pushArtist(),
        openArtist: fixtureId => latestRef.current.openArtist(fixtureId),
        refreshLocal: () => latestRef.current.refreshLocal(),
    }), [sandbox]);

    return {
        sandbox,
        ready,
        fixtures: ALL_FIXTURES,
        surfaceProps,
        open,
        back: popNavigation,
        onOpenCollection,
        onPushCollection,
    };
};

export {
    popNavigation as onProbeBackCollection,
    pushNavigation as onProbePushCollection,
    popNavigationToDepth as onProbePopCollectionTo,
};
