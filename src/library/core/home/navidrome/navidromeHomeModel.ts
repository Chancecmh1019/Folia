import type { TFunction } from 'i18next';
import type { SubsonicAlbum, SubsonicArtist } from '../../../../types/navidrome';
import type { NavidromeGridViewCollectionType } from '../../collection/collection.contract';
import type { LibraryHomeCard, LibraryHomeListAction, LibraryNavidromeHomeData } from '../homeModel.contract';
import { createCoverPlaceholder, pickRandomSongCoverUrl } from '../../../../utils/coverPlaceholders';

// src/library/core/home/navidrome/navidromeHomeModel.ts
// Navidrome 頁籤的模型（原樣搬自 NavidromeGrid3DView）：五個 section、各 section 的卡片（含兩個虛擬歌單
// 「隨機」「收藏」，現在帶 isVirtual）、開啟卡片時的集合型別、重新整理動作。封面 URL 要帶伺服器鑑權引數，由呼叫方
// 注入（navidromeApi.getCoverArtUrl 綁好配置）；虛擬歌單的封面從歌曲裡隨機挑一張（與原先一樣每次組裝都重挑）。

export type NavidromeHomeSection = 'albums' | 'recently-added' | 'recently-played' | 'playlists' | 'artists';

export const NAVIDROME_RANDOM_PLAYLIST_ID = '__navi_random__';
export const NAVIDROME_FAVORITES_PLAYLIST_ID = '__navi_favorites__';

/** section 的順序與文案 key。 */
export const NAVIDROME_HOME_SECTIONS: readonly { key: NavidromeHomeSection; labelKey: string }[] = [
    { key: 'albums', labelKey: 'navidrome.albums' },
    { key: 'recently-added', labelKey: 'navidrome.recentlyAdded' },
    { key: 'recently-played', labelKey: 'navidrome.recents' },
    { key: 'playlists', labelKey: 'home.playlists' },
    { key: 'artists', labelKey: 'navidrome.artists' },
];

export const DEFAULT_NAVIDROME_HOME_SECTION: NavidromeHomeSection = 'albums';

export const isNavidromeHomeSection = (value: unknown): value is NavidromeHomeSection => (
    NAVIDROME_HOME_SECTIONS.some(section => section.key === value)
);

export const navidromeSectionLabelKey = (section: NavidromeHomeSection): string => (
    NAVIDROME_HOME_SECTIONS.find(entry => entry.key === section)?.labelKey ?? 'navidrome.albums'
);

/** 列表為空時的文案 key。 */
export const navidromeSectionEmptyKey = (section: NavidromeHomeSection): string => (
    section === 'playlists'
        ? 'navidrome.noPlaylistsFound'
        : section === 'artists'
            ? 'navidrome.noArtistsFound'
            : 'navidrome.noAlbumsFound'
);

/** Navidrome 封面 id → URL（navidromeApi.getCoverArtUrl 綁好當前配置）。 */
export type NavidromeCoverArtUrl = (coverArtId: string, size?: number) => string;

/** 專輯卡（全部專輯、最近新增、最近播放共用）。專輯卡沒有 type（不可隱藏）。 */
export const buildNavidromeAlbumCards = (albums: readonly SubsonicAlbum[], coverArtUrl: NavidromeCoverArtUrl): LibraryHomeCard[] => (
    albums.map(album => ({
        id: album.id,
        name: album.name,
        coverUrl: album.coverArt ? coverArtUrl(album.coverArt, 600) : createCoverPlaceholder(album.name, 'playlist'),
        description: album.artist,
        trackCount: album.songCount,
        albumArtist: album.artist,
        albumYear: album.year,
        albumGenre: album.genre,
        albumDuration: album.duration,
    }))
);

/** 歌單卡：虛擬的「隨機」「收藏」在前（isVirtual），然後是伺服器上的歌單（可編輯）。 */
export const buildNavidromePlaylistCards = (
    data: Pick<LibraryNavidromeHomeData, 'randomSongs' | 'favoriteSongs' | 'playlists'>,
    { t, coverArtUrl }: { t: TFunction; coverArtUrl: NavidromeCoverArtUrl },
): LibraryHomeCard[] => {
    const randomCover = pickRandomSongCoverUrl(data.randomSongs, coverArtUrl);
    const favoritesCover = pickRandomSongCoverUrl(data.favoriteSongs, coverArtUrl);
    return [
        {
            id: NAVIDROME_RANDOM_PLAYLIST_ID,
            name: t('navidrome.random') || 'Random',
            coverUrl: randomCover || createCoverPlaceholder(t('navidrome.random') || 'Random', 'playlist'),
            description: t('navidrome.randomDesc'),
            trackCount: data.randomSongs.length,
            type: 'playlist',
            isVirtual: true,
        },
        {
            id: NAVIDROME_FAVORITES_PLAYLIST_ID,
            name: t('navidrome.favorites') || 'Favorites',
            coverUrl: favoritesCover || createCoverPlaceholder(t('navidrome.favorites') || 'Favorites', 'playlist'),
            description: t('navidrome.favorites'),
            trackCount: data.favoriteSongs.length,
            type: 'playlist',
            isVirtual: true,
        },
        ...data.playlists.map(playlist => ({
            id: playlist.id,
            name: playlist.name,
            coverUrl: playlist.coverArt ? coverArtUrl(playlist.coverArt, 600) : createCoverPlaceholder(playlist.name, 'playlist'),
            description: playlist.owner || t('home.playlists'),
            trackCount: playlist.songCount,
            editable: true,
            type: 'playlist',
        })),
    ];
};

/** 歌手卡（沒有 type，不可隱藏）。 */
export const buildNavidromeArtistCards = (
    artists: readonly SubsonicArtist[],
    { t, coverArtUrl }: { t: TFunction; coverArtUrl: NavidromeCoverArtUrl },
): LibraryHomeCard[] => artists.map(artist => ({
    id: artist.id,
    name: artist.name,
    coverUrl: artist.coverArt
        ? coverArtUrl(artist.coverArt, 600)
        : artist.artistImageUrl || createCoverPlaceholder(artist.name, 'artist'),
    description: t('navidrome.artists'),
    trackCount: artist.albumCount,
}));

/** 某個 section 的卡片。 */
export const buildNavidromeSectionCards = (
    section: NavidromeHomeSection,
    data: LibraryNavidromeHomeData,
    deps: { t: TFunction; coverArtUrl: NavidromeCoverArtUrl },
): LibraryHomeCard[] => {
    switch (section) {
        case 'albums': return buildNavidromeAlbumCards(data.albums, deps.coverArtUrl);
        case 'recently-added': return buildNavidromeAlbumCards(data.recentlyAddedAlbums, deps.coverArtUrl);
        case 'recently-played': return buildNavidromeAlbumCards(data.recentlyPlayedAlbums, deps.coverArtUrl);
        case 'playlists': return buildNavidromePlaylistCards(data, deps);
        case 'artists': return buildNavidromeArtistCards(data.artists, deps);
    }
    return [];
};

/** 開啟卡片時的集合型別：三個專輯 section 是 album，歌手是 artist，歌單裡兩個虛擬歌單各有型別。 */
export const resolveNavidromeCollectionType = (
    section: NavidromeHomeSection,
    cardId: string | number,
): NavidromeGridViewCollectionType => {
    if (section === 'albums' || section === 'recently-added' || section === 'recently-played') return 'album';
    if (section === 'artists') return 'artist';
    if (cardId === NAVIDROME_RANDOM_PLAYLIST_ID) return 'random';
    if (cardId === NAVIDROME_FAVORITES_PLAYLIST_ID) return 'favorites';
    return 'playlist';
};

/** Navidrome 頁籤右上角的重新整理（讀取中停用）。 */
export const resolveNavidromeHomeActions = (isLoading: boolean): LibraryHomeListAction[] => [{
    id: 'refresh',
    labelKey: 'options.audioOutputRefresh',
    fallbackLabel: 'Refresh',
    pending: isLoading,
    disabled: isLoading,
}];

export const EMPTY_NAVIDROME_HOME_DATA: LibraryNavidromeHomeData = Object.freeze({
    albums: [],
    recentlyAddedAlbums: [],
    recentlyPlayedAlbums: [],
    playlists: [],
    artists: [],
    randomSongs: [],
    favoriteSongs: [],
}) as LibraryNavidromeHomeData;
