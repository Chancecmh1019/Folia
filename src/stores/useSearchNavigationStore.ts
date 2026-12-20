import { create } from 'zustand';
import { getNavidromeConfig, navidromeApi } from '../services/navidromeService';
import type { HomeOnlineViewTab, HomeViewTab, LocalSong, SongResult, UnifiedSong } from '../types';
import type { OmniCollection, OmniSearchKind, OnlineProviderId, ProviderAccountSummary } from '../types/onlineMusic';
import {
    applyLocalLibraryEntityDisplay,
    buildUnifiedLocalSong,
    type LocalLibraryDisplayCatalog,
} from '../services/playbackAdapters';
import { omni } from '../services/onlineMusic/omni';
import { getSourceDeclaration } from '../services/onlineMusic/sourceDeclarations';
import { useOnlineProviderAccountStore } from './useOnlineProviderAccountStore';
import { isModsBridgeAvailable } from '../mods/ipc';
import type { SubsonicAlbum, SubsonicPlaylist } from '../types/navidrome';
import type {
    LocalGridViewCollectionDescriptor,
    NavidromeGridViewCollectionDescriptor,
} from '../library/core/collection/collection.contract';
import { isLocalPlaybackSong, isNavidromePlaybackSong } from '../utils/appPlaybackGuards';
import { sanitizeSearchHistory, withSearchHistoryQuery, withoutSearchHistoryQuery } from '../utils/searchHistory';
import { searchFailureState } from '../utils/searchFailureLabel';
import { getStoredString, readStoredString, setStoredString } from './storagePrimitives';

const LAST_HOME_VIEW_TAB_KEY = 'last_home_view_tab';
/** 線上組上次停在哪一頁（首頁兩級頁籤：從別的組回到線上組時回到它）。 */
const LAST_HOME_ONLINE_TAB_KEY = 'last_home_online_tab';
/** 搜尋歷史：字串陣列的 JSON，最近的在前。列表的規則（去重、淘汰）在 utils/searchHistory.ts。 */
const SEARCH_HISTORY_KEY = 'folia_search_history_v1';
const DEFAULT_SEARCH_LIMIT = 30;
export type SearchSource = OnlineProviderId | 'local' | 'navidrome';
export type SearchReturnView = 'home' | 'player';
/** 搜什麼：單曲、專輯或歌單。線上平臺搜得到幾種問 omni.getProviderSearchKinds，本地與 Navidrome 三種都有。 */
export type SearchKind = OmniSearchKind;

/**
 * 專輯、歌單搜尋的一條結果：線上平臺的是 omni 的集合（開啟時再轉成集合描述）；本地與 Navidrome 的
 * 直接就是集合描述（帶 source），開啟時原樣交給集合導航。
 */
export type SearchCollectionResult =
    | OmniCollection
    | LocalGridViewCollectionDescriptor
    | NavidromeGridViewCollectionDescriptor;

/** 這條結果是不是本地或 Navidrome 的集合描述（線上平臺的 omni 集合沒有 source）。 */
export const isLibrarySearchCollection = (
    collection: SearchCollectionResult,
): collection is LocalGridViewCollectionDescriptor | NavidromeGridViewCollectionDescriptor => 'source' in collection;

export type SearchExecutorDeps = {
    localSongs: LocalSong[];
    localLibraryCatalog?: LocalLibraryDisplayCatalog;
    t: (key: string, fallback?: string) => string;
};

/** 讀本地曲庫的專輯或歌單（與首頁本地頁籤同一套分組）。 */
export type LocalSearchCollectionsReader = (kind: 'album' | 'playlist') => LocalGridViewCollectionDescriptor[];

// 搜本地專輯、歌單時從哪讀：由應用登記（usePlaybackQueueController），而不是放進每次的 deps——
// 首頁、命令面板、搜尋頁各自拼 deps，放進 deps 就得每個入口都記得帶上。沒登記時搜不到。
let localSearchCollectionsReader: LocalSearchCollectionsReader | null = null;

/** 登記（或用 null 撤下）本地專輯、歌單的讀取函式。 */
export const setLocalSearchCollectionsReader = (reader: LocalSearchCollectionsReader | null) => {
    localSearchCollectionsReader = reader;
};

type SearchExecutionResult = {
    /** 單曲搜尋的結果；搜專輯、歌單時是空的。 */
    results: UnifiedSong[];
    /** 專輯、歌單搜尋的結果；搜單曲時是空的。 */
    collections: SearchCollectionResult[];
    hasMore: boolean;
    nextOffset: number;
    total?: number;
};

type SearchCacheEntry = {
    results: UnifiedSong[];
    collections: SearchCollectionResult[];
    offset: number;
    hasMore: boolean;
    total: number | null;
    scrollTop: number;
};

interface SearchNavigationState {
    homeViewTab: HomeViewTab;
    /** 線上組上次停在哪一頁；homeViewTab 是線上頁時與它相同。 */
    homeOnlineTab: HomeOnlineViewTab;
    searchQuery: string;
    /** 結果是按哪個詞搜出來的（提交或恢復時定下）；searchQuery 是輸入框里正在打的字。 */
    submittedQuery: string;
    searchSourceTab: SearchSource;
    searchKind: SearchKind;
    searchResults: UnifiedSong[] | null;
    /** 搜專輯、歌單時的結果（searchKind 不是 'song'）；還沒搜過是 null。 */
    collectionResults: SearchCollectionResult[] | null;
    /** 平臺說一共有多少條；沒說是 null。 */
    resultTotal: number | null;
    searchReturnView: SearchReturnView;
    isSearchOpen: boolean;
    isSearching: boolean;
    isLoadingMore: boolean;
    searchError: string | null;
    requestId: number;
    offset: number;
    limit: number;
    hasMore: boolean;
    scrollTop: number;
    searchCache: Record<string, SearchCacheEntry>;
    /**
     * 搜過的詞，最近的在前（跨會話保留）。只由 submitSearch 記：所有搜尋入口都經過它，
     * 所以這裡不提供「記一條」的動作，介面只能讀、刪一條或清空。
     */
    searchHistory: string[];
    forgetSearchHistoryQuery: (query: string) => void;
    clearSearchHistory: () => void;
    setHomeViewTab: (tab: HomeViewTab) => void;
    setSearchQuery: (query: string) => void;
    setSearchScrollTop: (scrollTop: number) => void;
    restoreSearch: (payload: { query: string; sourceTab: SearchSource; kind?: SearchKind; returnView?: SearchReturnView; }) => void;
    hideSearchOverlay: () => void;
    /**
     * 選著的來源不在 `sources` 裡了（退出了那個平臺的登入、mod 源被關掉、本地曲庫清空）：換成 `fallback`，那個來源的
     * 結果與在途的搜尋一起作廢。還在裡面就什麼都不動（切換當前平臺不重置搜尋）。
     */
    keepSearchSourceWithin: (sources: readonly SearchSource[], fallback: SearchSource) => boolean;
    /** `kind` 不給就沿用當前的；來源搜不到這一種時退回單曲（resolveSearchKind）。 */
    submitSearch: (payload: { query?: string; sourceTab: SearchSource; kind?: SearchKind; deps: SearchExecutorDeps; returnView?: SearchReturnView; }) => Promise<boolean>;
    loadMoreSearchResults: (payload: { deps: SearchExecutorDeps; }) => Promise<void>;
}

const getSearchCacheKey = (query: string, sourceTab: SearchSource, kind: SearchKind) => (
    `${sourceTab}:${kind}:${query.trim().toLowerCase()}`
);

/** 這個來源能搜的種類：線上平臺問 omni，本地與 Navidrome 單曲、專輯、歌單都有。單曲總在第一個。 */
export const getSearchKinds = (sourceTab: SearchSource): SearchKind[] => {
    if (sourceTab === 'local' || sourceTab === 'navidrome') return ['song', 'album', 'playlist'];
    const kinds = omni.getProviderSearchKinds(sourceTab);
    return kinds.includes('song') ? kinds : ['song', ...kinds];
};

/** 來源搜不到要的那一種（換到了沒有專輯搜尋的平臺）就搜單曲。 */
export const resolveSearchKind = (sourceTab: SearchSource, kind: SearchKind): SearchKind => (
    getSearchKinds(sourceTab).includes(kind) ? kind : 'song'
);

/** No search has picked a source yet: a search then goes to the platform in effect. There is no default platform. */
export const UNSET_SEARCH_SOURCE: SearchSource = '';

/** The platform in effect, read when a search is about to go out ('' when no platform is registered). */
const activeSearchProvider = (): OnlineProviderId => omni.getActiveProviderSummary()?.providerId ?? '';

/** The source a home tab searches: its own for local and Navidrome, else the platform in effect (`activeProviderId`); the Folia tab searches that platform too. */
export const resolveSearchSource = (
    tab: HomeViewTab | SearchSource,
    activeProviderId: OnlineProviderId = activeSearchProvider(),
): SearchSource => {
    if (tab === 'local' || tab === 'navidrome') {
        return tab;
    }
    if (tab === UNSET_SEARCH_SOURCE) return activeProviderId;
    if (tab !== 'playlist' && tab !== 'albums' && tab !== 'radio' && tab !== 'explore' && tab !== 'folia') return tab as OnlineProviderId;
    return activeProviderId;
};

/** A fresh web session must not implicitly search an unconfigured first source when an enabled guest source is ready. */
export function selectFreshWebSearchSource(
    active: OnlineProviderId,
    chosen: OnlineProviderId,
    providers: readonly ProviderAccountSummary[],
    canSearchAsGuest: (provider: ProviderAccountSummary) => boolean,
): OnlineProviderId {
    if (chosen || providers.find(provider => provider.providerId === active)?.availability.configured !== false) return active;
    return providers.find(provider => provider.availability.configured && canSearchAsGuest(provider))?.providerId ?? active;
}

/** Resolves only the implicit home search; account selection and an explicit search tab never change. */
export function resolveHomeOnlineSearchSource(active: OnlineProviderId): OnlineProviderId {
    if (typeof window === 'undefined' || isModsBridgeAvailable()) return active;
    return selectFreshWebSearchSource(
        active,
        useOnlineProviderAccountStore.getState().chosenProviderId,
        omni.getProviderSummaries(),
        provider => omni.getProviderSearchKinds(provider.providerId).includes('song')
            && (getSourceDeclaration(provider.providerId)?.search?.access
                ?? (provider.requiresAccount === false ? 'anonymous' : 'account')) === 'anonymous',
    );
}

export const resolveCommandPaletteSearchSource = (
    currentSong: SongResult | null,
    searchSourceTab: SearchSource,
    activeOnlineProviderId: OnlineProviderId,
): SearchSource => {
    if (currentSong && isLocalPlaybackSong(currentSong)) return 'local';
    if (currentSong && isNavidromePlaybackSong(currentSong)) return 'navidrome';
    if (currentSong || searchSourceTab === UNSET_SEARCH_SOURCE) return activeOnlineProviderId;
    return searchSourceTab;
};

const mapLocalSongToUnifiedSong = (
    song: LocalSong,
    catalog?: LocalLibraryDisplayCatalog,
): UnifiedSong => applyLocalLibraryEntityDisplay(buildUnifiedLocalSong({
        localSong: song,
        matchedSong: null,
        coverUrl: song.useOnlineCover ? song.onlineMetadata?.coverUrl || null : null,
        preferOnlineMetadata: false,
    }), catalog);

// 本地曲庫一次全篩完（總數就有了），但和線上一樣一頁一頁交出去：只給這一頁做展示對映，翻頁從 offset 接著切。
const searchLocalSongs = (
    deps: SearchExecutorDeps,
    query: string,
    limit: number,
    offset: number,
): SearchExecutionResult => {
    const lowerQuery = query.toLowerCase();
    const matches = deps.localSongs.filter(song => {
        const title = song.title.toLowerCase();
        const artist = [
            ...song.importedMetadata.artistNames,
            ...song.onlineMetadata?.artists.map(item => item.name) || [],
        ].join(' ').toLowerCase();
        const album = [song.importedMetadata.albumName, song.onlineMetadata?.album?.name]
            .filter(Boolean).join(' ').toLowerCase();
        return title.includes(lowerQuery) || artist.includes(lowerQuery) || album.includes(lowerQuery);
    });
    const nextOffset = Math.min(offset + limit, matches.length);
    const results = matches
        .slice(offset, nextOffset)
        .map(song => mapLocalSongToUnifiedSong(song, deps.localLibraryCatalog));

    return {
        results,
        collections: [],
        hasMore: nextOffset < matches.length,
        nextOffset,
        total: matches.length,
    };
};

// Navidrome 的 search3 用 songCount / songOffset 分頁、不答總數：這一頁裝滿了就當後面還有。
const searchNavidromeSongs = async (query: string, limit: number, offset: number): Promise<SearchExecutionResult> => {
    const config = getNavidromeConfig();
    if (!config) {
        return { results: [], collections: [], hasMore: false, nextOffset: offset };
    }

    const response = await navidromeApi.search(config, query, 0, 0, limit, offset);
    const songs = response.song || [];
    const results = songs.map(song => {
        const navidromeSong = navidromeApi.toNavidromeSong(config, song);
        return navidromeSong as UnifiedSong;
    });

    return {
        results,
        collections: [],
        hasMore: songs.length >= limit,
        nextOffset: offset + songs.length,
    };
};

/** 一組已經在手裡的結果按 offset / limit 切出一頁（本地的分組與 Navidrome 的歌單是整份讀來的）。 */
const pageOf = <T,>(items: readonly T[], limit: number, offset: number) => {
    const nextOffset = Math.min(offset + limit, items.length);
    return { page: items.slice(offset, nextOffset), nextOffset, hasMore: nextOffset < items.length, total: items.length };
};

const nameMatches = (lowerQuery: string, names: Array<string | undefined>) => (
    names.some(name => name?.toLowerCase().includes(lowerQuery))
);

// 本地專輯、歌單：從首頁本地頁籤的那套分組裡按名字（專輯也按專輯歌手）篩，再切頁。
const searchLocalCollections = (
    kind: Exclude<SearchKind, 'song'>,
    query: string,
    limit: number,
    offset: number,
): SearchExecutionResult => {
    const lowerQuery = query.toLowerCase();
    const matches = (localSearchCollectionsReader?.(kind) ?? []).filter(collection => nameMatches(
        lowerQuery,
        [collection.name, ...(collection.artists ?? []).map(artist => artist.name)],
    ));
    const { page, nextOffset, hasMore, total } = pageOf(matches, limit, offset);
    return { results: [], collections: page, hasMore, nextOffset, total };
};

const toNavidromeAlbumCollection = (
    album: SubsonicAlbum,
    coverArtUrl: (coverArtId: string) => string,
): NavidromeGridViewCollectionDescriptor => ({
    source: 'navidrome',
    type: 'album',
    id: album.id,
    name: album.name,
    coverUrl: album.coverArt ? coverArtUrl(album.coverArt) : undefined,
    description: album.artist,
    trackCount: album.songCount,
    artists: album.artists?.length
        ? album.artists.map(artist => ({ id: artist.id, name: artist.name }))
        : album.artist ? [{ id: album.artistId, name: album.artist }] : undefined,
    albumArtist: album.artist,
    albumYear: album.year,
    albumGenre: album.genre,
    albumDuration: album.duration,
    publishedAt: album.year ? new Date(album.year, 0, 1).getTime() : undefined,
    editable: false,
});

const toNavidromePlaylistCollection = (
    playlist: SubsonicPlaylist,
    coverArtUrl: (coverArtId: string) => string,
): NavidromeGridViewCollectionDescriptor => ({
    source: 'navidrome',
    type: 'playlist',
    id: playlist.id,
    name: playlist.name,
    coverUrl: playlist.coverArt ? coverArtUrl(playlist.coverArt) : undefined,
    description: playlist.comment || playlist.owner,
    trackCount: playlist.songCount,
    creator: playlist.owner ? { id: playlist.owner, nickname: playlist.owner } : undefined,
    editable: true,
});

// Navidrome 專輯走 search3 的 albumCount / albumOffset（不答總數，這一頁裝滿就當還有）；
// search3 不搜歌單：歌單整份讀來按名字篩，再切頁。
const searchNavidromeCollections = async (
    kind: Exclude<SearchKind, 'song'>,
    query: string,
    limit: number,
    offset: number,
): Promise<SearchExecutionResult> => {
    const config = getNavidromeConfig();
    if (!config) {
        return { results: [], collections: [], hasMore: false, nextOffset: offset };
    }
    const coverArtUrl = (coverArtId: string) => navidromeApi.getCoverArtUrl(config, coverArtId, 300);

    if (kind === 'album') {
        const response = await navidromeApi.search(config, query, 0, limit, 0, 0, offset);
        const albums = response.album || [];
        return {
            results: [],
            collections: albums.map(album => toNavidromeAlbumCollection(album, coverArtUrl)),
            hasMore: albums.length >= limit,
            nextOffset: offset + albums.length,
        };
    }

    const lowerQuery = query.toLowerCase();
    const playlists = (await navidromeApi.getPlaylists(config))
        .filter(playlist => nameMatches(lowerQuery, [playlist.name, playlist.comment]));
    const { page, nextOffset, hasMore, total } = pageOf(playlists, limit, offset);
    return {
        results: [],
        collections: page.map(playlist => toNavidromePlaylistCollection(playlist, coverArtUrl)),
        hasMore,
        nextOffset,
        total,
    };
};

const searchOnlineProviderSongs = async (
    providerId: OnlineProviderId,
    query: string,
    limit: number,
    offset: number,
): Promise<SearchExecutionResult> => {
    const page = await omni.searchProviderSongs(providerId, query, { limit, offset });
    return { results: page.items, collections: [], hasMore: page.hasMore, nextOffset: page.nextOffset, total: page.total };
};

const searchOnlineProviderCollections = async (
    providerId: OnlineProviderId,
    kind: Exclude<SearchKind, 'song'>,
    query: string,
    limit: number,
    offset: number,
): Promise<SearchExecutionResult> => {
    const page = await omni.searchProviderCollections(providerId, kind, query, { limit, offset });
    return { results: [], collections: page.items, hasMore: page.hasMore, nextOffset: page.nextOffset, total: page.total };
};

const totalOf = (result: SearchExecutionResult): number | null => (
    typeof result.total === 'number' && Number.isFinite(result.total) && result.total >= 0 ? result.total : null
);

const executeSearch = async (
    query: string,
    sourceTab: SearchSource,
    kind: SearchKind,
    offset: number,
    limit: number,
    deps: SearchExecutorDeps
): Promise<SearchExecutionResult> => {
    if (sourceTab === 'local') {
        return kind === 'song'
            ? searchLocalSongs(deps, query, limit, offset)
            : searchLocalCollections(kind, query, limit, offset);
    }

    if (sourceTab === 'navidrome') {
        return kind === 'song'
            ? searchNavidromeSongs(query, limit, offset)
            : searchNavidromeCollections(kind, query, limit, offset);
    }

    return kind === 'song'
        ? searchOnlineProviderSongs(sourceTab, query, limit, offset)
        : searchOnlineProviderCollections(sourceTab, kind, query, limit, offset);
};

const isHomeOnlineViewTab = (tab: unknown): tab is HomeOnlineViewTab => (
    tab === 'playlist' || tab === 'albums' || tab === 'radio' || tab === 'explore'
);

/**
 * 上次停在哪一頁。舊版本（首頁還是一排平鋪的頁籤）存的六個值原樣有效：它們就是現在的「頁」，組由頁推出，
 * 不需要改寫存下的值。
 */
const getInitialHomeViewTab = (): HomeViewTab => {
    if (typeof window === 'undefined') {
        return 'playlist';
    }
    const savedTab = localStorage.getItem(LAST_HOME_VIEW_TAB_KEY);
    return isHomeOnlineViewTab(savedTab) || savedTab === 'local' || savedTab === 'navidrome' || savedTab === 'folia'
        ? savedTab
        : 'playlist';
};

/** 線上組上次停在哪一頁：沒存過（舊版本升級上來）時，上次停的那一頁是線上頁就是它，否則是歌單。 */
const getInitialHomeOnlineTab = (homeViewTab: HomeViewTab): HomeOnlineViewTab => {
    const savedTab = readStoredString(LAST_HOME_ONLINE_TAB_KEY);
    if (isHomeOnlineViewTab(savedTab)) return savedTab;
    return isHomeOnlineViewTab(homeViewTab) ? homeViewTab : 'playlist';
};

const readSearchHistory = (): string[] => {
    try {
        const raw = getStoredString(SEARCH_HISTORY_KEY, '');
        return raw ? sanitizeSearchHistory(JSON.parse(raw)) : [];
    } catch (error) {
        console.warn('[SearchStore] Failed to restore search history:', error);
        return [];
    }
};

const writeSearchHistory = (history: string[]) => {
    try {
        setStoredString(SEARCH_HISTORY_KEY, JSON.stringify(history));
    } catch (error) {
        console.warn('[SearchStore] Failed to save search history:', error);
    }
};

export const useSearchNavigationStore = create<SearchNavigationState>((set, get) => ({
    homeViewTab: getInitialHomeViewTab(),
    homeOnlineTab: getInitialHomeOnlineTab(getInitialHomeViewTab()),
    searchQuery: '',
    submittedQuery: '',
    searchSourceTab: UNSET_SEARCH_SOURCE,
    searchKind: 'song',
    searchResults: null,
    collectionResults: null,
    resultTotal: null,
    searchReturnView: 'home',
    isSearchOpen: false,
    isSearching: false,
    isLoadingMore: false,
    searchError: null,
    requestId: 0,
    offset: 0,
    limit: DEFAULT_SEARCH_LIMIT,
    hasMore: false,
    scrollTop: 0,
    searchCache: {},
    searchHistory: readSearchHistory(),
    forgetSearchHistoryQuery: (query) => {
        const current = get().searchHistory;
        const next = withoutSearchHistoryQuery(current, query);
        if (next.length === current.length) return;
        writeSearchHistory(next);
        set({ searchHistory: next });
    },
    clearSearchHistory: () => {
        if (get().searchHistory.length === 0) return;
        writeSearchHistory([]);
        set({ searchHistory: [] });
    },
    setHomeViewTab: (tab) => {
        if (typeof window !== 'undefined') {
            localStorage.setItem(LAST_HOME_VIEW_TAB_KEY, tab);
        }
        if (isHomeOnlineViewTab(tab)) setStoredString(LAST_HOME_ONLINE_TAB_KEY, tab);
        set(isHomeOnlineViewTab(tab) ? { homeViewTab: tab, homeOnlineTab: tab } : { homeViewTab: tab });
    },
    setSearchQuery: (query) => set({ searchQuery: query }),
    setSearchScrollTop: (scrollTop) => set(state => {
        // 滾的是按 submittedQuery 搜出來的那組結果；輸入框裡改了字也還是它。
        const cacheKey = getSearchCacheKey(state.submittedQuery, state.searchSourceTab, state.searchKind);
        const cached = state.searchCache[cacheKey];
        return {
            scrollTop,
            searchCache: cached
                ? {
                    ...state.searchCache,
                    [cacheKey]: { ...cached, scrollTop },
                }
                : state.searchCache,
        };
    }),
    // 舊的歷史記錄沒有 kind：按當前的種類恢復。requestId 往前走一格：還在途的搜尋或載入更多晚到時不再寫進恢復出來的這一組。
    restoreSearch: ({ query, sourceTab, kind, returnView = 'home' }) => set(state => {
        const searchKind = resolveSearchKind(sourceTab, kind ?? state.searchKind);
        const cached = state.searchCache[getSearchCacheKey(query, sourceTab, searchKind)];
        return {
            requestId: state.requestId + 1,
            searchQuery: query,
            submittedQuery: query,
            searchSourceTab: sourceTab,
            searchKind,
            searchReturnView: returnView,
            searchResults: cached?.results ?? null,
            collectionResults: cached?.collections ?? null,
            resultTotal: cached?.total ?? null,
            offset: cached?.offset ?? 0,
            hasMore: cached?.hasMore ?? false,
            scrollTop: cached?.scrollTop ?? 0,
            searchError: null,
            isSearching: false,
            isLoadingMore: false,
            isSearchOpen: true,
        };
    }),
    hideSearchOverlay: () => set({ isSearchOpen: false, searchReturnView: 'home' }),
    keepSearchSourceWithin: (sources, fallback) => {
        const state = get();
        if (sources.includes(state.searchSourceTab)) return false;
        set({
            searchSourceTab: fallback,
            searchKind: resolveSearchKind(fallback, state.searchKind),
            searchResults: null,
            collectionResults: null,
            resultTotal: null,
            isSearching: false,
            isLoadingMore: false,
            searchError: null,
            requestId: state.requestId + 1,
            offset: 0,
            hasMore: false,
            scrollTop: 0,
        });
        return true;
    },
    submitSearch: async ({ query, sourceTab: givenSourceTab, kind, deps, returnView = 'home' }) => {
        const trimmedQuery = (query ?? get().searchQuery).trim();
        if (!trimmedQuery) {
            return false;
        }
        // Before any search picked a source, the platform in effect is searched.
        const sourceTab = resolveSearchSource(givenSourceTab);
        if (!sourceTab) return false;
        // An online source that is not registered (no platform at all, or the chosen one missing for now) is not
        // searched: there is nothing to ask, and nothing to show but the empty state (Folium 2.0 plan §7).
        if (sourceTab !== 'local' && sourceTab !== 'navidrome' && !omni.getProviderSummaries().some(provider => provider.providerId === sourceTab)) {
            console.info(`[SearchStore] ${sourceTab} is not registered; the search is not sent`);
            return false;
        }

        const searchKind = resolveSearchKind(sourceTab, kind ?? get().searchKind);
        const requestId = get().requestId + 1;
        // 提交的那一刻就記進歷史：首頁、命令面板、搜尋頁都從這裡過，結果回來之前歷史已經是新的。
        const searchHistory = withSearchHistoryQuery(get().searchHistory, trimmedQuery);
        writeSearchHistory(searchHistory);
        set({
            searchHistory,
            searchQuery: trimmedQuery,
            submittedQuery: trimmedQuery,
            searchSourceTab: sourceTab,
            searchKind,
            searchReturnView: returnView,
            isSearchOpen: true,
            isSearching: true,
            isLoadingMore: false,
            searchError: null,
            requestId,
            searchResults: null,
            collectionResults: null,
            resultTotal: null,
            offset: 0,
            hasMore: false,
            scrollTop: 0,
        });

        try {
            const result = await executeSearch(trimmedQuery, sourceTab, searchKind, 0, get().limit, deps);
            // 被另一次提交或一次歷史恢復作廢了：回 false，呼叫方不再拿它壓歷史。作廢它的那一次自己會導航；
            // 恢復時歷史已經是恢復後的樣子，再壓一條就會把人拉回一個沒有結果的搜尋頁。
            if (get().requestId !== requestId) {
                return false;
            }
            const total = totalOf(result);
            set(state => ({
                searchResults: result.results,
                collectionResults: result.collections,
                resultTotal: total,
                hasMore: result.hasMore,
                offset: result.nextOffset,
                isSearching: false,
                // 上一組結果的列表解除安裝時會把它的滾動位置寫回來（SearchResultsList 的 cleanup）：新結果從頂上開始。
                scrollTop: 0,
                searchCache: {
                    ...state.searchCache,
                    [getSearchCacheKey(trimmedQuery, sourceTab, searchKind)]: {
                        results: result.results,
                        collections: result.collections,
                        hasMore: result.hasMore,
                        offset: result.nextOffset,
                        total,
                        scrollTop: 0,
                    },
                },
            }));
            return true;
        } catch (error) {
            console.error('[SearchStore] submitSearch failed:', error);
            if (get().requestId !== requestId) {
                return false;
            }
            set({
                searchResults: [],
                collectionResults: [],
                resultTotal: null,
                hasMore: false,
                offset: 0,
                isSearching: false,
                scrollTop: 0,
                searchError: searchFailureState(sourceTab, error),
            });
            return true;
        }
    },
    loadMoreSearchResults: async ({ deps }) => {
        // 接著翻的是已經顯示的那組結果，按搜出它的詞翻，不按輸入框裡改到一半的字。
        const {
            submittedQuery: searchQuery,
            searchSourceTab,
            searchKind,
            searchResults,
            collectionResults,
            hasMore,
            isSearching,
            isLoadingMore,
            offset,
            limit,
        } = get();

        if (
            !hasMore
            || isSearching
            || isLoadingMore
            || !searchQuery.trim()
        ) {
            return;
        }

        const requestId = get().requestId;
        set({ isLoadingMore: true, searchError: null });

        try {
            const result = await executeSearch(searchQuery, searchSourceTab, searchKind, offset, limit, deps);
            if (get().requestId !== requestId) {
                return;
            }
            set(state => {
                const results = [...(searchResults || []), ...result.results];
                const collections = [...(collectionResults || []), ...result.collections];
                const total = totalOf(result) ?? state.resultTotal;
                // 平臺說還有、這一頁卻是空的（或游標沒往前走）：當作到頭了。滾到底會自動接著要，
                // 不在這裡停下，就會對著同一個 offset 一直要下去。
                const advanced = result.results.length + result.collections.length > 0 && result.nextOffset > offset;
                const hasMore = result.hasMore && advanced;
                return {
                    searchResults: results,
                    collectionResults: collections,
                    resultTotal: total,
                    hasMore,
                    offset: result.nextOffset,
                    isLoadingMore: false,
                    searchCache: {
                        ...state.searchCache,
                        [getSearchCacheKey(searchQuery, searchSourceTab, searchKind)]: {
                            results,
                            collections,
                            hasMore,
                            offset: result.nextOffset,
                            total,
                            scrollTop: state.scrollTop,
                        },
                    },
                };
            });
        } catch (error) {
            console.error('[SearchStore] loadMoreSearchResults failed:', error);
            if (get().requestId === requestId) {
                set({
                    isLoadingMore: false,
                    searchError: searchFailureState(searchSourceTab, error),
                });
            }
        }
    },
}));
