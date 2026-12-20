import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocalSong } from '@/types';
import type { ProviderCollection, ProviderPage } from '@/types/onlineMusic';
import type { LibraryHomeActionsController, LibraryHomeResources } from '@/library/core/home/homeModel.contract';
import { createFavoriteAlbumsFeed, createRadioFeed } from '@/library/core/home/online/onlineHomeFeeds.service';
import { createNavidromeHomeLibrary, type NavidromeHomeLibraryDeps } from '@/library/core/home/navidrome/navidromeHomeLibrary.service';
import { createLocalDirectoryTrees } from '@/library/core/directory/localDirectoryTrees.service';
import { invalidateLeftHomeTab, releaseLibraryHomeResources } from '@/library/core/home/libraryHomeLifetime.service';
import { attachOnlineHomeFeeds } from '@/library/core/home/online/useLibraryHomeOnlineFeeds';
import {
    closeOpenLibraryDirectory,
    getLibraryDirectorySession,
    useLibraryDirectorySessionStore,
} from '@/library/core/directory/useLibraryDirectorySessionStore';
import { hasDirectorySessionState } from '@/library/core/directory/directorySession';

// test/unit/library/core/homeLifetime.test.ts
// 首頁資料與目錄會話的壽命跟著語義（P3.4）：換 suite 時舊的首頁 surface 解除安裝、新的掛載，同一份首頁資源被新 surface
// 認領 / ensure，不再請求；只有首頁真的離開（releaseLibraryHomeResources）或離開某個頁籤（invalidateLeftHomeTab）
// 才作廢。目錄會話跟著「開啟 / 關閉目錄」：開啟著的目錄再開啟一次（另一套 suite 接手）保留會話，關閉就丟掉。

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

const navidromeDeps = (): NavidromeHomeLibraryDeps => ({
    getConfig: () => ({ serverUrl: 'http://navi', username: 'u', passwordHash: 'h' }),
    getAlbumList2: vi.fn(async () => []),
    getPlaylists: vi.fn(async () => []),
    getArtists: vi.fn(async () => []),
    getRandomSongs: vi.fn(async () => []),
    getStarred2: vi.fn(async () => []),
});

const createResources = () => {
    const getUserAlbums = vi.fn(async (): Promise<ProviderPage<ProviderCollection>> => ({ items: [], hasMore: false, nextOffset: 0 }));
    const getHomeFeed = vi.fn(async () => ({ personalFm: [], dailySongs: [], recommendedCollections: [] }));
    const navidrome = navidromeDeps();
    const loadTrees = vi.fn(async () => []);
    const resources: LibraryHomeResources = {
        favoriteAlbums: createFavoriteAlbumsFeed({ getUserAlbums }),
        radioFeed: createRadioFeed({ getHomeFeed, songCoverUrl: () => undefined }),
        actions: {} as LibraryHomeActionsController,
        navidromeOverview: createNavidromeHomeLibrary(navidrome),
        localDirectoryTrees: createLocalDirectoryTrees({ loadTrees }),
    };
    return { resources, getUserAlbums, getHomeFeed, navidromeAlbums: navidrome.getAlbumList2 as ReturnType<typeof vi.fn>, loadTrees };
};

const songs = [{ id: '1' }] as LocalSong[];
const ATTACH = { providerId: 'p', userId: 'u1', canUseAlbums: true, canUseRadio: true } as const;

/** 一個首頁 surface 掛載時做的事（任何 suite 都一樣）：認領線上資料、ensure 當前頁籤的資料。 */
const mountSurface = (resources: LibraryHomeResources, tab: 'albums' | 'radio') => {
    attachOnlineHomeFeeds(resources, { ...ATTACH, tab });
    void resources.navidromeOverview.ensure();
    void resources.localDirectoryTrees.ensure(songs);
};

describe('home resources across suites', () => {
    it('a second surface (another suite) claiming the same data requests nothing', async () => {
        const { resources, getUserAlbums, getHomeFeed, navidromeAlbums, loadTrees } = createResources();
        mountSurface(resources, 'albums');
        await flush();
        expect(getUserAlbums).toHaveBeenCalledTimes(1);
        expect(navidromeAlbums).toHaveBeenCalled();
        const navidromeCalls = navidromeAlbums.mock.calls.length;

        // 換 suite：舊 surface 解除安裝（不放掉任何東西），新 surface 掛載、認領同一份。
        mountSurface(resources, 'albums');
        await flush();
        expect(getUserAlbums).toHaveBeenCalledTimes(1);
        expect(getHomeFeed).not.toHaveBeenCalled();
        expect(navidromeAlbums).toHaveBeenCalledTimes(navidromeCalls);
        expect(loadTrees).toHaveBeenCalledTimes(1);
    });

    it('leaving the home releases everything: coming back reads again', async () => {
        const { resources, getUserAlbums, navidromeAlbums, loadTrees } = createResources();
        mountSurface(resources, 'albums');
        await flush();
        const navidromeCalls = navidromeAlbums.mock.calls.length;

        releaseLibraryHomeResources(resources);
        expect(resources.favoriteAlbums.getSnapshot()).toMatchObject({ owner: null, loaded: false, data: [] });
        mountSurface(resources, 'albums');
        await flush();
        expect(getUserAlbums).toHaveBeenCalledTimes(2);
        expect(navidromeAlbums.mock.calls.length).toBeGreaterThan(navidromeCalls);
        expect(loadTrees).toHaveBeenCalledTimes(2);
    });

    it('leaving the Navidrome or local tab makes that tab read again next time; online tabs stay', async () => {
        const { resources, getUserAlbums, navidromeAlbums, loadTrees } = createResources();
        mountSurface(resources, 'albums');
        await flush();
        const navidromeCalls = navidromeAlbums.mock.calls.length;

        invalidateLeftHomeTab(resources, 'albums', 'playlist');
        mountSurface(resources, 'albums');
        await flush();
        expect(getUserAlbums).toHaveBeenCalledTimes(1);
        expect(navidromeAlbums).toHaveBeenCalledTimes(navidromeCalls);

        invalidateLeftHomeTab(resources, 'navidrome', 'local');
        invalidateLeftHomeTab(resources, 'local', 'local');
        await resources.navidromeOverview.ensure();
        await resources.localDirectoryTrees.ensure(songs);
        expect(navidromeAlbums.mock.calls.length).toBeGreaterThan(navidromeCalls);
        expect(loadTrees).toHaveBeenCalledTimes(1);

        invalidateLeftHomeTab(resources, 'local', 'radio');
        await resources.localDirectoryTrees.ensure(songs);
        expect(loadTrees).toHaveBeenCalledTimes(2);
    });
});

describe('ensure on the page-scoped resources', () => {
    it('the Navidrome overview reads once until invalidated, and an explicit load always reads', async () => {
        const deps = navidromeDeps();
        const overview = createNavidromeHomeLibrary(deps);
        const calls = () => (deps.getPlaylists as ReturnType<typeof vi.fn>).mock.calls.length;
        await Promise.all([overview.ensure(), overview.ensure()]);
        expect(calls()).toBe(1);
        await overview.load();
        expect(calls()).toBe(2);
        await overview.ensure();
        expect(calls()).toBe(2);
        overview.invalidate();
        await overview.ensure();
        expect(calls()).toBe(3);
    });

    it('the folder trees read again only for a new library array or after invalidation', async () => {
        const loadTrees = vi.fn(async () => []);
        const trees = createLocalDirectoryTrees({ loadTrees });
        await Promise.all([trees.ensure(songs), trees.ensure(songs)]);
        expect(loadTrees).toHaveBeenCalledTimes(1);
        // 服務自己讀曲庫的重讀（恢復忽略目錄之後）不改變「按哪份曲庫讀過」。
        await trees.load();
        await trees.ensure(songs);
        expect(loadTrees).toHaveBeenCalledTimes(2);
        await trees.ensure([...songs]);
        expect(loadTrees).toHaveBeenCalledTimes(3);
        trees.invalidate();
        await trees.ensure(songs);
        expect(loadTrees).toHaveBeenCalledTimes(4);
    });
});

describe('directory open / close', () => {
    const store = () => useLibraryDirectorySessionStore.getState();
    beforeEach(() => useLibraryDirectorySessionStore.setState({ sessions: {}, openDirectoryKey: null }));

    it('opening the directory that is already open keeps its session (another suite takes over)', () => {
        store().openDirectory('home:local:folders');
        store().setQuery('home:local:folders', 'alpha');
        store().setSelected('home:local:folders', ['a', 'b'], true);
        store().setVisibilityMode('home:local:folders', 'manage');

        store().openDirectory('home:local:folders');
        expect(getLibraryDirectorySession('home:local:folders')).toEqual({
            query: 'alpha',
            selectedIds: ['a', 'b'],
            visibilityMode: 'manage',
        });
        expect(store().openDirectoryKey).toBe('home:local:folders');
    });

    it('opening a closed directory starts empty; opening another closes the previous one', () => {
        store().setQuery('home:local:albums', 'stale');
        store().openDirectory('home:local:albums');
        expect(getLibraryDirectorySession('home:local:albums').query).toBe('');

        store().setQuery('home:local:albums', 'beta');
        store().openDirectory('home:local:artists');
        expect(store().openDirectoryKey).toBe('home:local:artists');
        expect(store().sessions['home:local:albums']).toBeUndefined();
    });

    it('closing drops the whole session; closing a directory that is not open leaves the open one alone', () => {
        store().openDirectory('home:local:folders');
        store().setQuery('home:local:folders', 'alpha');
        store().setQuery('home:navidrome:albums', 'stale');
        store().closeDirectory('home:navidrome:albums');
        expect(store().openDirectoryKey).toBe('home:local:folders');
        expect(store().sessions['home:navidrome:albums']).toBeUndefined();

        store().closeDirectory('home:local:folders');
        expect(store().openDirectoryKey).toBeNull();
        expect(hasDirectorySessionState(getLibraryDirectorySession('home:local:folders'))).toBe(false);
    });

    it('leaving the home closes whatever directory is open', () => {
        closeOpenLibraryDirectory();
        expect(store().openDirectoryKey).toBeNull();
        store().openDirectory('home:online:p:playlists');
        store().setSelected('home:online:p:playlists', ['x'], true);
        closeOpenLibraryDirectory();
        expect(store().openDirectoryKey).toBeNull();
        expect(store().sessions).toEqual({});
    });

    it('a session carries state only with a query, a selection or a manage view', () => {
        const empty = { query: '', selectedIds: [], visibilityMode: 'browse' as const };
        expect(hasDirectorySessionState(empty)).toBe(false);
        expect(hasDirectorySessionState({ ...empty, query: 'a' })).toBe(true);
        expect(hasDirectorySessionState({ ...empty, selectedIds: ['a'] })).toBe(true);
        expect(hasDirectorySessionState({ ...empty, visibilityMode: 'manage-hidden-only' })).toBe(true);
    });
});
