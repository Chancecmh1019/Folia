import type { NavidromeConfig, SubsonicAlbum, SubsonicArtist, SubsonicPlaylist, SubsonicSong } from '../../../../types/navidrome';
import type { LibraryNavidromeHomeResource, LibraryNavidromeHomeSnapshot } from '../homeModel.contract';
import { EMPTY_NAVIDROME_HOME_DATA } from './navidromeHomeModel';

// src/library/core/home/navidrome/navidromeHomeLibrary.service.ts
// Navidrome 首頁概覽的讀取（原 suites/grid/home/useNavidromeGridLibrary 的請求部分）：字母序專輯按頁讀完
// （每頁 500，最多 20 頁），最近新增 / 最近播放各取 500（保持伺服器順序），再並行取歌單、歌手、100 首隨機歌、
// 收藏的歌。每次 load 先重讀伺服器配置（設定裡改了配置，下次進 Navidrome 頁籤就生效），領一個 generation，
// 舊的讀取晚到時丟掉。上游經注入的 deps（預設裝配在 navidromeHomeLibraryDeps）。
// 資源由首頁宿主持有（library/app/useLibraryHomeResources），顯示 Navidrome 頁籤的 surface 掛載時 ensure：
// 換 suite 時新 surface 的 ensure 不會再讀；宿主在離開 Navidrome 頁籤或首頁時 invalidate，下次進來重讀
// （與原先「每次進頁籤都重新請求」一致）。

export const NAVIDROME_ALBUM_PAGE_SIZE = 500;
export const NAVIDROME_MAX_ALBUM_PAGES = 20;
export const NAVIDROME_RECENT_ALBUM_LIMIT = 500;
export const NAVIDROME_RANDOM_SONG_COUNT = 100;

export type NavidromeHomeLibraryDeps = {
    getConfig(): NavidromeConfig | null;
    getAlbumList2(config: NavidromeConfig, type: 'alphabeticalByName' | 'newest' | 'recent', size: number, offset?: number): Promise<SubsonicAlbum[]>;
    getPlaylists(config: NavidromeConfig): Promise<SubsonicPlaylist[]>;
    getArtists(config: NavidromeConfig): Promise<SubsonicArtist[]>;
    getRandomSongs(config: NavidromeConfig, size: number): Promise<SubsonicSong[]>;
    getStarred2(config: NavidromeConfig): Promise<SubsonicSong[]>;
};

/** 讀完全部字母序專輯：某一頁不滿一頁就停；讀取作廢時不再請求後面的頁。 */
export const loadAllNavidromeAlbums = async (
    deps: Pick<NavidromeHomeLibraryDeps, 'getAlbumList2'>,
    config: NavidromeConfig,
    isCurrent: () => boolean = () => true,
): Promise<SubsonicAlbum[]> => {
    const albums: SubsonicAlbum[] = [];
    for (let page = 0; page < NAVIDROME_MAX_ALBUM_PAGES && isCurrent(); page += 1) {
        const pageAlbums = await deps.getAlbumList2(config, 'alphabeticalByName', NAVIDROME_ALBUM_PAGE_SIZE, page * NAVIDROME_ALBUM_PAGE_SIZE);
        albums.push(...pageAlbums);
        if (pageAlbums.length < NAVIDROME_ALBUM_PAGE_SIZE) break;
    }
    return albums;
};

export const createNavidromeHomeLibrary = (deps: NavidromeHomeLibraryDeps): LibraryNavidromeHomeResource => {
    let snapshot: LibraryNavidromeHomeSnapshot = { config: deps.getConfig(), isLoading: false, data: EMPTY_NAVIDROME_HOME_DATA };
    let generation = 0;
    /** 作廢之後發起過讀取（正在讀或已經讀完）：ensure 不再讀。 */
    let requested = false;
    let inFlight: Promise<void> = Promise.resolve();
    const listeners = new Set<() => void>();

    const commit = (next: LibraryNavidromeHomeSnapshot) => {
        snapshot = next;
        listeners.forEach(listener => listener());
    };

    const resource: LibraryNavidromeHomeResource = {
        getSnapshot: () => snapshot,
        subscribe: (listener) => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        load: () => {
            requested = true;
            inFlight = load();
            return inFlight;
        },
        ensure: () => (requested ? inFlight : resource.load()),
        invalidate: () => {
            requested = false;
        },
    };

    /** 讀一次概覽：先重讀配置，領一個 generation，作廢的讀取不再寫入。 */
    async function load(): Promise<void> {
        const ticket = ++generation;
        const isCurrent = () => ticket === generation;
        const config = deps.getConfig();
        if (!config) {
            commit({ config: null, isLoading: false, data: EMPTY_NAVIDROME_HOME_DATA });
            return;
        }
        commit({ ...snapshot, config, isLoading: true });
        try {
            const albums = await loadAllNavidromeAlbums(deps, config, isCurrent);
            if (!isCurrent()) return;
            const [
                recentlyAddedAlbums,
                recentlyPlayedAlbums,
                playlists,
                artists,
                randomSongs,
                favoriteSongs,
            ] = await Promise.all([
                deps.getAlbumList2(config, 'newest', NAVIDROME_RECENT_ALBUM_LIMIT),
                deps.getAlbumList2(config, 'recent', NAVIDROME_RECENT_ALBUM_LIMIT),
                deps.getPlaylists(config),
                deps.getArtists(config),
                deps.getRandomSongs(config, NAVIDROME_RANDOM_SONG_COUNT),
                deps.getStarred2(config),
            ]);
            if (!isCurrent()) return;
            commit({
                config,
                isLoading: false,
                data: { albums, recentlyAddedAlbums, recentlyPlayedAlbums, playlists, artists, randomSongs, favoriteSongs },
            });
        } catch (error) {
            if (!isCurrent()) return;
            console.error('[LibraryHome] Failed to load the Navidrome overview:', error);
            commit({ ...snapshot, isLoading: false });
        }
    }

    return resource;
};
