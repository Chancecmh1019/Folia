import type { LocalSong, SongResult } from '../../../types';
import type { SubsonicAlbum, SubsonicArtist } from '../../../types/navidrome';
import type { ProviderCollection } from '../../../types/onlineMusic';
import { followEntityRedirect } from '../../../utils/localLibraryIndex';
import type { LibraryCollectionDescriptor } from '../collection/collection.contract';
import type {
    LibraryArtistAlbum,
    LibraryArtistDetail,
    LibraryArtistLocalLibrary,
} from './artist.contract';
import { appendUniqueByKey } from '../collection/collectionPaging';
import { buildLocalCatalogIndex, resolveLocalCatalogLink } from '../shared/localCatalogLinks';

// src/library/core/artist/artistModel.ts
// 歌手頁的純變換（原先寫在 ArtistGridView 的載入函式與 useMemo 裡）：線上詳情對映、Navidrome 歌手對映、
// 本地歌手的派生（實體重定向、歌、專輯表與封面兜底、熱門歌曲）、專輯篩選與開啟專輯時交給宿主的連結提示。
// 封面解析、本地歌曲轉播放曲目與翻譯都由呼叫方注入（model 不碰 service 與 i18n 例項）。

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** 熱門歌曲最多幾首（線上請求的 limit、Navidrome / 本地的截斷）。 */
export const ARTIST_TOP_SONG_LIMIT = 10;
/** 線上專輯每頁幾張、頁與頁之間的間隔、offset 上限（與原 ArtistGridView 相同）。 */
export const ARTIST_ALBUM_PAGE_SIZE = 50;
export const ARTIST_ALBUM_PAGE_GAP_MS = 60;
export const ARTIST_ALBUM_OFFSET_CAP = 10000;
/** Navidrome 歌手的熱門歌曲取自前幾張專輯的歌。 */
export const NAVIDROME_TOP_SONG_ALBUM_COUNT = 5;
/** 本地歌沒有專輯歸屬時，它們歸到這張「未知專輯」下。 */
export const UNKNOWN_LOCAL_ALBUM_KEY = '__unknown-album__';

/**
 * 公網的 http 封面升到 https（混合內容會被攔）；Subsonic（/rest/）與區域網地址保持原樣。
 * 判據與原 ArtistGridView 的 toHttps 完全相同（包括它對 '10.' / '172.' 的寬鬆子串匹配）。
 */
export const toHttpsCoverUrl = (url?: string): string => {
    if (!url) return '';
    if (
        url.startsWith('http:') &&
        !url.includes('/rest/') &&
        !url.includes('localhost') &&
        !url.includes('127.0.0.1') &&
        !url.includes('192.168.') &&
        !url.includes('10.') &&
        !url.includes('172.')
    ) {
        return url.replace('http:', 'https:');
    }
    return url;
};

/** 專輯卡用的封面：只認 coverUrl（不再讀舊的 picUrl），並升到 https。 */
export const artistAlbumCoverUrl = (album: { readonly coverUrl?: unknown; readonly [field: string]: unknown } | null | undefined): string | undefined => {
    const coverUrl = album?.coverUrl;
    return typeof coverUrl === 'string' && coverUrl ? toHttpsCoverUrl(coverUrl) : undefined;
};

/** 線上 provider 的歌手詳情 → 歌手頁詳情。 */
export const mapOnlineArtistDetail = (detail: ProviderCollection): LibraryArtistDetail => ({
    id: detail.id,
    name: detail.name,
    coverUrl: detail.coverUrl,
    description: detail.description,
    trackCount: detail.trackCount,
    albumCount: detail.albumCount,
    aliases: detail.aliases,
});

/** 「全部歌曲」那一層集合的型別（omni 的 getCollectionTracks 把它接到 catalog.getArtistSongs）。 */
export const ARTIST_SONGS_COLLECTION_TYPE = 'artist_songs';

/**
 * 歌手的「全部歌曲」（#918）：壓進導航棧的那一層線上集合，id 就是歌手的 id，曲目經 omni 分頁讀歌手的歌。
 * 只給線上歌手（本地與 Navidrome 的歌都在專輯裡）；名字由呼叫方翻譯好，封面與曲目數取歌手詳情。
 */
export const artistSongsCollection = (
    collection: LibraryCollectionDescriptor,
    detail: LibraryArtistDetail | null,
    name: string,
): LibraryCollectionDescriptor | null => {
    if (collection.source !== 'online') return null;
    const coverUrl = detail?.coverUrl || collection.coverUrl;
    // 只是開頭的估計：omni 讀這一層時最多讀到它的上限，第一頁答來的總數（同樣按上限截）會蓋掉這個數。
    const trackCount = detail?.trackCount || undefined;
    return {
        source: 'online',
        providerId: collection.providerId,
        id: collection.id,
        type: ARTIST_SONGS_COLLECTION_TYPE,
        name,
        isOwned: false,
        artists: [{ id: collection.id, name: detail?.name || collection.name }],
        ...(coverUrl ? { coverUrl } : {}),
        ...(trackCount ? { trackCount } : {}),
    };
};

/** 線上專輯分頁追加：按 id 去重，保持上游順序。 */
export const appendArtistAlbums = (
    current: readonly LibraryArtistAlbum[],
    page: readonly LibraryArtistAlbum[],
): LibraryArtistAlbum[] => appendUniqueByKey(current, page, album => String(album.id));

/** 線上專輯（provider 的集合）→ 歌手頁專輯：provider 的欄位原樣保留（開啟時作為連結提示）。 */
export const toOnlineArtistAlbum = (album: ProviderCollection): LibraryArtistAlbum => ({ ...album });

export type NavidromeArtistMapping = {
    detail: LibraryArtistDetail;
    albums: LibraryArtistAlbum[];
    /** 熱門歌曲從這幾張專輯裡取（按順序）。 */
    topSongAlbumIds: string[];
};

/** Navidrome 的 getArtist 結果 → 詳情與專輯；封面地址由呼叫方按 Subsonic 配置生成。 */
export const mapNavidromeArtist = (
    artist: SubsonicArtist & { album?: SubsonicAlbum[] },
    {
        fallbackName,
        coverArtUrl,
        t,
    }: { fallbackName: string; coverArtUrl: (coverArtId: string) => string; t: Translate },
): NavidromeArtistMapping => {
    const albums = artist.album || [];
    return {
        detail: {
            name: artist.name || fallbackName,
            coverUrl: albums[0]?.coverArt ? coverArtUrl(albums[0].coverArt) : undefined,
            description: t('navidrome.artists') || 'Artists',
            trackCount: 0,
            albumCount: albums.length,
        },
        albums: albums.map(album => ({
            id: album.id,
            name: album.name,
            coverUrl: album.coverArt ? coverArtUrl(album.coverArt) : undefined,
            publishedAt: album.year ? new Date(album.year, 0, 1).getTime() : undefined,
            trackCount: typeof album.songCount === 'number' && album.songCount > 0 ? album.songCount : undefined,
        })),
        topSongAlbumIds: albums.slice(0, NAVIDROME_TOP_SONG_ALBUM_COUNT).map(album => album.id),
    };
};

export type LocalArtistDeps = {
    /** 本地歌自己的封面（線上後設資料封面或內嵌封面），沒有時為空。 */
    resolveCoverUrl: (song: LocalSong) => string | undefined;
    /** 本地歌 → 播放用的曲目（帶 catalog 的顯示名）。 */
    toTracks: (songs: LocalSong[], catalog: LibraryArtistLocalLibrary['catalog']) => SongResult[];
    /** 給曲目換上展示用的封面。 */
    applyCover: (track: SongResult, coverUrl: string) => SongResult;
    t: Translate;
};

export type LocalArtistDerivation = {
    detail: LibraryArtistDetail;
    topSongs: SongResult[];
    albums: LibraryArtistAlbum[];
};

/**
 * 本地歌手：從 catalog 與本地歌曲派生詳情、熱門歌曲（前 10 首）與專輯。實體 id 跟隨合併重定向；
 * 專輯按歌的歸屬分組，封面取組裡第一首有封面的歌；熱門歌曲自己沒封面時用所在專輯的封面。
 * 實體不存在（或不是歌手）時為 null。呼叫方保證 catalog 已就緒。
 */
export const deriveLocalArtist = (
    entityId: string,
    local: LibraryArtistLocalLibrary,
    deps: LocalArtistDeps,
): LocalArtistDerivation | null => {
    const { catalog, songs } = local;
    const index = buildLocalCatalogIndex(catalog);
    const link = resolveLocalCatalogLink(catalog, songs, { kind: 'artist', entityId }, index);
    if (!link) return null;
    const artistName = link.entity.displayName;
    const artistSongs = link.songs;

    const albumKeyOf = (song: LocalSong) => {
        const albumEntityId = index.assignmentsBySongId.get(song.id)?.albumEntityId;
        const activeId = albumEntityId ? followEntityRedirect(albumEntityId, index.entitiesById) : undefined;
        return activeId ? index.entitiesById.get(activeId) : undefined;
    };

    const albumMap = new Map<string, { id: string; name: string; coverUrl?: string; publishedAt?: number; trackCount: number }>();
    artistSongs.forEach(song => {
        const albumEntity = albumKeyOf(song);
        const albumKey = albumEntity?.id || UNKNOWN_LOCAL_ALBUM_KEY;
        const coverUrl = deps.resolveCoverUrl(song);
        const existing = albumMap.get(albumKey);
        if (!existing) {
            albumMap.set(albumKey, {
                id: albumKey,
                name: albumEntity?.displayName || deps.t('localMusic.unknownAlbum'),
                coverUrl: coverUrl || undefined,
                publishedAt: undefined,
                trackCount: 1,
            });
        } else {
            existing.trackCount += 1;
            if (coverUrl && !existing.coverUrl) existing.coverUrl = coverUrl;
        }
    });
    const albums = Array.from(albumMap.values());

    const topLocalSongs = artistSongs.slice(0, ARTIST_TOP_SONG_LIMIT);
    const topSongs = deps.toTracks(topLocalSongs, catalog).map((track, position) => {
        const localSong = topLocalSongs[position];
        const albumKey = albumKeyOf(localSong)?.id || UNKNOWN_LOCAL_ALBUM_KEY;
        const coverUrl = deps.resolveCoverUrl(localSong) || track.album.coverUrl || albumMap.get(albumKey)?.coverUrl;
        return coverUrl ? deps.applyCover(track, coverUrl) : track;
    });

    return {
        detail: {
            name: artistName,
            coverUrl: albums[0]?.coverUrl || undefined,
            description: deps.t('artistGrid.localArtist', { artistName }),
            trackCount: artistSongs.length,
            albumCount: albums.length,
        },
        topSongs,
        albums,
    };
};

/** 本地歌手描述裡的實體 id（首頁分組描述帶 entityId，沒有時用 id）。 */
export const localArtistEntityId = (descriptor: LibraryCollectionDescriptor): string => (
    String((descriptor.source === 'local' && descriptor.entityId) || descriptor.id)
);

/** 歌手頁的篩選只看專輯名（大小寫不敏感的包含）；熱門歌曲不受影響。 */
export const filterArtistAlbums = <TAlbum extends { name?: unknown }>(albums: readonly TAlbum[], query: string): TAlbum[] => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [...albums];
    return albums.filter(album => String(album.name || '').toLowerCase().includes(needle));
};

/** 開啟專輯時交給宿主的連結提示：來源與 provider 取自歌手頁（專輯自己帶 provider 時優先）。 */
export type ArtistAlbumLink = LibraryArtistAlbum & {
    readonly type: 'album';
    readonly source: LibraryCollectionDescriptor['source'];
    readonly providerId?: string;
};

export const artistAlbumLink = (
    album: LibraryArtistAlbum,
    artist: Pick<LibraryCollectionDescriptor, 'source'> & { providerId?: string },
): ArtistAlbumLink => ({
    ...album,
    id: album.id,
    name: album.name,
    coverUrl: artistAlbumCoverUrl(album),
    type: 'album',
    source: artist.source,
    providerId: album.providerId || artist.providerId,
});
