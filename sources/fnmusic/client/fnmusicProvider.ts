import type {
    FoliumSourceCollection,
    FoliumSourceDef,
    FoliumSourceLibrary,
    FoliumSourceLyricsResult,
    FoliumSourceMutations,
    FoliumSourceNamedRef,
    FoliumSourcePage,
    FoliumSourceSong,
    FoliumSourceUser,
    FoliumText,
    FoliumSourceCatalog,
} from '@folia/folium';
import {
    fnMusicBridgeStatus,
    fnMusicCoverUrl,
    fnMusicError,
    fnMusicLogin,
    fnMusicLogout,
    fnMusicStreamSource,
    fnmusicRequest,
} from './fnmusicTransport';

// sources/fnmusic/client/fnmusicProvider.ts
// 飛牛音樂（飛牛 fnOS 官方音樂伺服器）音源的定義（folium.sources.register 收的那份）：每個能力族一組成員，形狀是
// 公開契約的。宿主的開關由實現了哪些能力推導，和遷之前手寫的開關表一致：搜尋、播放、歌詞（Folia 歌詞文件）、
// 賬號（表單登入）、曲庫（歌單、專輯、紅心）、目錄（歌單、專輯、歌手）、改動（紅心、歌單增刪歌、建歌單），沒有推薦。
// 模組只在桌面版的主窗口裡跑（模組系統的橋只有 Electron 有），所以沒有遷之前「網頁版沒有橋」的那一支。
//
// 欄位對映（見模組 README）：
//  歌曲: guid / title / artists[{guid,name}] / album{guid,name,coverId,artists} /
//        duration(ms) / coverId / trackNo / discNo / isFavorite / isCue / createdAt(秒)
//  搜索: GET /music/api/v1/search/track?q=&page=&size= → { total, list }
//  歌詞: GET /music/api/v1/lyric/list?trackGUID= → { list, preferred }
//  播放: 主程序橋回媒體路由 stream 的地址（轉發 /music/api/v1/track/stream?guid=）

/** What the definition needs of the host besides the transport: the mod's own texts, as keys. */
export interface FnMusicSourceEnv {
    text(key: string): FoliumText;
}

type FnMusicRecord = Record<string, unknown>;
const record = (value: unknown): FnMusicRecord => (
    value && typeof value === 'object' && !Array.isArray(value) ? value as FnMusicRecord : {}
);
/** A field as text: strings as they are, numbers too (ids may come as numbers); anything else is empty. */
const text = (value: unknown): string => (typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '');
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const artistsOf = (raw: unknown): FoliumSourceNamedRef[] => {
    const seen = new Set<string>();
    return list(raw).flatMap(entry => {
        const single = record(entry);
        const name = text(typeof entry === 'string' ? entry : (single.name ?? single.artistName));
        const id = text(typeof entry === 'string' ? entry : (single.guid ?? single.id ?? single.artistId));
        if (!name || seen.has(name)) return [];
        seen.add(name);
        // 遷之前沒有 guid 的歌手也按名字開目錄（catalogRef 用名字作 id），照舊。
        return [{ id: id || name, name }];
    });
};

const coverOf = (coverId: unknown): string => fnMusicCoverUrl(text(coverId));

/** 歸一化一首飛牛音樂歌曲（欄位名取自網頁端 Sj 對映器）。封面地址由 coverId 生成，coverId 也存在 data 裡。 */
export const normalizeFnMusicSong = (raw: unknown): FoliumSourceSong => {
    const item = record(raw);
    const id = text(item.guid ?? item.id ?? item.mediaId ?? '');
    if (!id) throw fnMusicError('invalid-response', '飛牛音樂的歌曲資料缺少識別碼（GUID）。');
    const album = record(item.album);
    const albumId = text(album.guid ?? item.albumId ?? '');
    const coverId = text(item.coverId ?? album.coverId ?? '');
    return {
        id,
        title: text(item.title ?? item.trackName ?? item.name ?? ''),
        artists: artistsOf(item.artists),
        album: {
            id: albumId,
            name: text(album.name ?? item.albumName ?? ''),
            coverUrl: coverOf(coverId),
            // 沒有專輯 guid 的歌，專輯名不開目錄（遷之前 catalogRef 只在有 guid 時給）。
            ...(albumId ? {} : { ref: false }),
        },
        durationMs: Math.max(0, Number(item.duration ?? item.durationMs ?? 0)) || 0,
        data: {
            coverId,
            createdAt: (item.createdAt as number | string | null | undefined) ?? null,
            updatedAt: (item.updatedAt as number | string | null | undefined) ?? null,
            isFavorite: Boolean(item.isFavorite),
            isCue: Boolean(item.isCue),
            trackNo: (item.trackNo as number | string | null | undefined) ?? null,
            discNo: (item.discNo as number | string | null | undefined) ?? null,
        },
    };
};

const songPage = (items: FoliumSourceSong[], total: number, offset: number): FoliumSourcePage<FoliumSourceSong> => ({
    items,
    total,
    hasMore: offset + items.length < total,
    nextOffset: offset + items.length,
});

/** 歌詞項取文本欄位（Folia 歌詞文件）。介面欄位名做了多候選相容。 */
const lyricTextOf = (raw: unknown): string => {
    const item = record(raw);
    return text(item.lyric ?? item.lyrics ?? item.content ?? item.lrc ?? item.text ?? '');
};

/** 數量欄位（網頁端可能是 number 或數字字串）。 */
const countOf = (value: unknown): number | undefined => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : undefined;
};

type Query = Record<string, string | number | boolean | undefined>;

/** 列表介面信封：可能為 { total, list }，也可能直接是陣列。list 缺失按空列表處理，total 缺失按 list 長度。 */
const pageList = async (path: string, params: Query | undefined): Promise<{ total: number; list: unknown[] }> => {
    const raw = await fnmusicRequest(path, params);
    if (Array.isArray(raw)) return { total: raw.length, list: raw };
    const envelope = record(raw);
    const items = list(envelope.list);
    const total = Number(envelope.total ?? items.length) || items.length;
    return { total, list: items };
};

const pageParams = (limit: number, offset: number) => ({ page: Math.floor(offset / limit) + 1, size: limit });

/** 歌單/專輯/歌手列表項 → 收藏卡片（欄位名與網頁端 bundle 對齊）。 */
const collectionOf = (type: 'playlist' | 'album' | 'artist') => (raw: unknown): FoliumSourceCollection => {
    const item = record(raw);
    const artists = Array.isArray(item.artists)
        ? item.artists.flatMap((entry: unknown) => {
            const a = record(entry);
            const artistName = text(a.name ?? a.artistName);
            return artistName ? [{ name: artistName, id: text(a.guid ?? a.id ?? a.artistId ?? artistName) }] : [];
        })
        : undefined;
    const trackCount = countOf(item.trackCount ?? item.track_total ?? item.songCount ?? item.trackTotal);
    const albumCount = countOf(item.albumCount ?? item.album_total);
    const description = text(item.description ?? item.summary ?? '');
    return {
        id: text(item.guid ?? item.id ?? ''),
        type,
        name: text(item.name ?? item.title ?? ''),
        coverUrl: coverOf(item.coverId),
        ...(description ? { description } : {}),
        ...(trackCount !== undefined ? { trackCount } : {}),
        ...(albumCount !== undefined ? { albumCount } : {}),
        ...(artists ? { artists } : {}),
    };
};

/** detail 介面響應 → 收藏卡片；沒有 id 回 null。 */
const collectionDetailOf = (type: 'playlist' | 'album' | 'artist') => (raw: unknown): FoliumSourceCollection | null => {
    const item = record(raw);
    return text(item.guid ?? item.id ?? '') ? collectionOf(type)(item) : null;
};

const collectionPage = async (path: string, type: 'playlist' | 'album', limit: number, offset: number): Promise<FoliumSourcePage<FoliumSourceCollection>> => {
    const { total, list: items } = await pageList(path, pageParams(limit, offset));
    const collections = items.map(collectionOf(type));
    return { items: collections, total, hasMore: offset + collections.length < total, nextOffset: offset + collections.length };
};

const tracksPage = async (path: string, idParam: string, id: string, limit: number, offset: number): Promise<FoliumSourcePage<FoliumSourceSong>> => {
    const { total, list: items } = await pageList(path, { [idParam]: id, ...pageParams(limit, offset) });
    return songPage(items.map(normalizeFnMusicSong), total, offset);
};

const songIdOf = (song: string | FoliumSourceSong): string => (typeof song === 'string' ? song : song.id);

export const fnMusicLibrary: FoliumSourceLibrary = {
    /** 我的歌單。請求失敗拋錯（不返回空頁）：賬號讀失敗時保留舊資料，避免空列表覆蓋賬戶歌單。 */
    getUserPlaylists: (_userId, limit, offset) => collectionPage('/music/api/v1/playlist/list', 'playlist', limit, offset),

    /** 專輯列表（Folia 的「專輯」頁）。請求失敗拋錯（不返回空頁）。 */
    getUserAlbums: (_userId, limit, offset) => collectionPage('/music/api/v1/album/list', 'album', limit, offset),

    /** 我喜歡的歌曲 id 全量（favorite-track/list 分頁迴圈）。只讀到尾才 whole:true，
     *  中途失敗或超過頁數上限必須 whole:false（否則未讀到的歌會被去掉紅心並存進快照）。 */
    async getLikedSongIds() {
        const ids: string[] = [];
        const PAGE = 100;
        const MAX_PAGES = 20;
        let complete = false;
        try {
            for (let page = 1; page <= MAX_PAGES; page += 1) {
                const raw = record(await fnmusicRequest('/music/api/v1/favorite-track/list', { page, size: PAGE }));
                const items = list(raw.list);
                ids.push(...items
                    .map(entry => text(record(entry).trackGUID ?? record(entry).guid ?? record(entry).id ?? ''))
                    .filter(Boolean));
                const total = Number(raw.total ?? 0);
                if (items.length < PAGE) { complete = true; break; }
                if (total > 0 && ids.length >= total) { complete = true; break; }
            }
        } catch (error) {
            // 日誌交錯誤本體（棧/欄位都在），不只 message。
            console.warn('[FnMusic] favorite-track/list failed:', error);
        }
        return { ids, whole: complete };
    },
};

/** 變更能力：紅心（favorite-track create/delete）、新增/移除歌單曲目（playlist add-track/remove-track）、建歌單（playlist create）。
 *  飛牛音樂沒有"收藏歌單"介面（網頁端無此功能），明確停用。 */
export const fnMusicMutations: FoliumSourceMutations = {
    async likeSong(song, liked) {
        await fnmusicRequest(
            liked ? '/music/api/v1/favorite-track/create' : '/music/api/v1/favorite-track/delete',
            undefined,
            { method: 'POST', body: { trackGUID: songIdOf(song) } },
        );
    },
    canSubscribe: () => false,
    canAddToPlaylist: () => true,
    async createPlaylist(name) {
        const raw = await fnmusicRequest('/music/api/v1/playlist/create', undefined, { method: 'POST', body: { name } });
        return collectionOf('playlist')(raw);
    },
    async updatePlaylistTracks(operation, playlist, tracks) {
        const playlistId = typeof playlist === 'string' ? playlist : playlist.id;
        await fnmusicRequest(
            operation === 'add' ? '/music/api/v1/playlist/add-track' : '/music/api/v1/playlist/remove-track',
            undefined,
            { method: 'POST', body: { guid: playlistId, trackGUIDs: tracks.map(songIdOf) } },
        );
    },
};

export const fnMusicCatalog: FoliumSourceCatalog = {
    /** 歌單內歌曲：/music/api/v1/track/playlist-detail/list?playlistGUID=&page=&size= */
    getPlaylistTracks: (id, limit, offset) => tracksPage('/music/api/v1/track/playlist-detail/list', 'playlistGUID', id, limit, offset),
    getPlaylistDetail: async id => collectionDetailOf('playlist')(await fnmusicRequest('/music/api/v1/playlist/detail', { guid: id })),
    /** 專輯內歌曲：/music/api/v1/track/album-detail/list?albumGUID=&page=&size= */
    getAlbumTracks: (id, limit = 100, offset = 0) => tracksPage('/music/api/v1/track/album-detail/list', 'albumGUID', id, limit, offset),
    getAlbumDetail: async id => collectionDetailOf('album')(await fnmusicRequest('/music/api/v1/album/detail', { guid: id })),
    /** 歌手歌曲：/music/api/v1/track/artist-detail/list?artistGUID=&page=&size= */
    getArtistSongs: (id, limit, offset) => tracksPage('/music/api/v1/track/artist-detail/list', 'artistGUID', id, limit, offset),
    getArtistDetail: async id => collectionDetailOf('artist')(await fnmusicRequest('/music/api/v1/artist/detail', { guid: id })),
};

/** 歌詞：/music/api/v1/lyric/list 的 preferred 那份排第一，取第一份有文字的，按 Folia 歌詞文件交給宿主解析。 */
const getLyrics = async (song: FoliumSourceSong): Promise<FoliumSourceLyricsResult | null> => {
    const raw = record(await fnmusicRequest('/music/api/v1/lyric/list', { trackGUID: song.id }));
    const items = list(raw.list);
    if (items.length === 0) return null;
    const preferredIndex = Number(raw.preferred ?? 0);
    const candidates = items.length > 1 && Number.isFinite(preferredIndex) && preferredIndex >= 0 && preferredIndex < items.length
        ? [items[preferredIndex], ...items.slice(0, preferredIndex), ...items.slice(preferredIndex + 1)]
        : items;
    for (const candidate of candidates) {
        const lyricText = lyricTextOf(candidate);
        if (lyricText) return { main: { format: 'folia', text: lyricText } };
    }
    return null;
};

const toUser = (status: Awaited<ReturnType<typeof fnMusicBridgeStatus>>): FoliumSourceUser | null => {
    if (!status?.authenticated) return null;
    // 賬號 id 用 NAS 上的使用者 guid；沒有時用「登入名@伺服器」，兩臺 NAS 上同名的賬號不會被當成一個。
    const host = status.base ? (() => { try { return new URL(status.base).host; } catch { return status.base; } })() : '';
    const username = status.username || 'fnmusic-user';
    return {
        id: status.userId || (host ? `${username}@${host}` : username),
        nickname: status.nickname || username,
    };
};

/** The source of the manifest's `sources[0]` (id `fnmusic`). */
export const createFnMusicSource = (env: FnMusicSourceEnv): FoliumSourceDef => ({
    id: 'fnmusic',
    // The full name stays as the built-in provider wrote it, in every language; the short one is the mod's own.
    displayName: '飛牛音樂',
    shortName: env.text('name.short'),
    mark: { letter: '飛', color: '#0891b2' },
    capabilities: {
        'search@1': {
            // 遷之前「有登入的平臺算要賬號」：沒登入時搜尋頁不列它（搜什麼都要先連上 NAS）。
            access: 'account',
            async searchSongs(query, limit, offset) {
                if (!query.trim()) return songPage([], 0, offset);
                const raw = record(await fnmusicRequest('/music/api/v1/search/track', { q: query, ...pageParams(limit, offset) }));
                const items = list(raw.list);
                const total = Number(raw.total ?? items.length) || items.length;
                return songPage(items.map(normalizeFnMusicSong), total, offset);
            },
        },
        'songs@1': {
            async getSong(id) {
                const raw = await fnmusicRequest('/music/api/v1/track/metadata', { trackGUID: id });
                const item = record(raw);
                return normalizeFnMusicSong(item.track ?? item.song ?? raw);
            },
        },
        'playback.audio@1': {
            // track/stream 只回 NAS 上的原始檔案，沒有可選的音質：只列一檔，音質選項不給不起作用的檔位。
            audioQualityLevels: ['standard'],
            async getAudioSource(song) {
                return { url: await fnMusicStreamSource(song.id) };
            },
        },
        // 不是別的歌的歌詞來源（遷之前不在歌詞來源表裡），沒有 crossSource。
        'lyrics@1': { getLyrics },
        'auth@1': {
            getLoginTexts: () => ({ title: env.text('login.title'), note: env.text('login.note') }),
            // 表單式登入：登入視窗按宣告渲染欄位，提交後由本音源完成登入（主程序儲存憑據）。
            getLoginForm: () => ({
                fields: [
                    { key: 'base', type: 'url', label: env.text('form.serverUrl'), placeholder: env.text('form.serverUrlPlaceholder'), required: true },
                    { key: 'username', type: 'text', label: env.text('form.username'), placeholder: env.text('form.usernamePlaceholder'), required: true },
                    { key: 'password', type: 'password', label: env.text('form.password'), required: true },
                ],
                submitLabel: env.text('form.submit'),
                note: env.text('form.note'),
                // 錯誤按 code 顯示（120001 → auth-required；網路失敗 → network；地址不成形 → unavailable；其餘 → invalid-response）。
                errors: {
                    'auth-required': env.text('error.badCredentials'),
                    network: env.text('error.network'),
                    'invalid-response': env.text('error.badResponse'),
                    unavailable: env.text('error.badServerUrl'),
                },
            }),
            async submitLoginForm(values) {
                // 不傳 deviceId：主程序橋複用已儲存的值（首次登入才生成），避免每次重新登入都在 NAS 裝置列表裡新增一臺 Folia。
                await fnMusicLogin({ base: text(values.base), username: text(values.username), password: text(values.password) });
            },
            getLoginStatus: async () => toUser(await fnMusicBridgeStatus()),
            async logout() {
                await fnMusicLogout();
            },
            // 賬號密碼登入走表單（登入視窗按宣告渲染），沒有掃碼或網頁登入。
            startLogin: () => Promise.reject(fnMusicError('auth-required', '請在登入視窗填寫飛牛音樂的伺服器位址與帳號。')),
            async checkLogin() {
                const status = await fnMusicBridgeStatus();
                return status?.authenticated ? { state: 'confirmed' } : { state: 'error', message: '登入未完成' };
            },
            describeLoginFailure: (_step, error) => ({
                case: 'unknown',
                message: error instanceof Error ? error.message : '登入失敗',
            }),
        },
        'library@1': fnMusicLibrary,
        'catalog@1': fnMusicCatalog,
        'mutations@1': fnMusicMutations,
    },
});
