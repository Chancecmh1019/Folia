import type { FoliumSourceForeignSong, FoliumSourceSong } from '@folia/folium';

// sources/lxmusic/client/lxCounterparts.ts
// 「對應歌曲」（songs@1.counterpartSources / getCounterparts）：別家音源的一首歌，在洛雪這邊是哪一首。
// 洛雪的歌 id 是 `<平臺鍵>:<平臺自己的 id>`，所以三家可以只憑 id 換算，不聯網、不搜尋：
//   網易雲（netease）→ `wy:<數字 id>`；QQ 音樂（qq）→ `tx:<songmid>`；酷狗（kugou）→ `kg:<小寫的 hash>`。
// 只做這種精確的換算：id 的樣子不對（QQ 的歌沒有 songmid、酷狗的不是 hash）就答沒有，不按歌名歌手去找。
// 只答當前指令碼支援的平臺：指令碼取不了某家的地址，把歌換過去也播不了。
// 答出來的歌帶上傳進來的歌名、歌手、專輯名、封面、時長（介面要顯示），不為此發請求。專輯、歌手都開不了頁面。

/** 別家音源的 id → 洛雪的平臺鍵。酷我沒有對應的內建音源。 */
export const LX_PLATFORM_OF_SOURCE: Readonly<Record<string, string>> = Object.freeze({
    netease: 'wy',
    qq: 'tx',
    kugou: 'kg',
});

/** 當前指令碼支援的平臺裡，能替哪些別家音源答。 */
export const counterpartSourcesOf = (platforms: readonly string[]): string[] => (
    Object.keys(LX_PLATFORM_OF_SOURCE).filter(sourceId => platforms.includes(LX_PLATFORM_OF_SOURCE[sourceId]))
);

const NETEASE_ID = /^[1-9]\d{0,19}$/;
const QQ_SONGMID = /^[0-9A-Za-z]{8,32}$/;
const QQ_NUMERIC_ID = /^[1-9]\d{0,19}$/;
const KUGOU_HASH = /^[0-9a-fA-F]{32}$/;

const clip = (value: unknown, max = 512): string => (typeof value === 'string' ? value.slice(0, max) : '');

/** 那首歌在它平臺上、洛雪指令碼認的 id；認不出來回 null。 */
const nativeIdOf = (platform: string, song: FoliumSourceForeignSong): string | null => {
    const id = typeof song.id === 'string' ? song.id : '';
    if (platform === 'wy') return NETEASE_ID.test(id) ? id : null;
    if (platform === 'kg') return KUGOU_HASH.test(id) ? id.toLowerCase() : null;
    if (platform === 'tx') {
        // QQ 的歌 id 是 songmid；上游沒給 songmid 時那邊拿數字 id 頂上，這種換不了（指令碼認的是 songmid）。
        if (!QQ_SONGMID.test(id)) return null;
        const hasNumericPublicId = typeof song.publicId === 'string' && QQ_NUMERIC_ID.test(song.publicId);
        return hasNumericPublicId || /[A-Za-z]/.test(id) ? id : null;
    }
    return null;
};

/** 一首別家的歌在洛雪這邊的那首；沒有精確對應回 null。`platforms` 是當前指令碼支援的平臺鍵。 */
export const counterpartOf = (song: FoliumSourceForeignSong | null | undefined, platforms: readonly string[]): FoliumSourceSong | null => {
    if (!song || typeof song !== 'object' || typeof song.sourceId !== 'string') return null;
    if (!Object.hasOwn(LX_PLATFORM_OF_SOURCE, song.sourceId)) return null;
    const platform = LX_PLATFORM_OF_SOURCE[song.sourceId];
    if (!platforms.includes(platform)) return null;
    const nativeId = nativeIdOf(platform, song);
    const title = clip(song.title);
    if (!nativeId || !title) return null;

    const artists = (Array.isArray(song.artists) ? song.artists : []).map(name => clip(name)).filter(Boolean).slice(0, 32);
    const albumName = clip(song.album);
    const coverUrl = /^https?:\/\//i.test(clip(song.coverUrl, 2048)) ? clip(song.coverUrl, 2048) : '';
    const durationMs = typeof song.durationMs === 'number' && Number.isFinite(song.durationMs) && song.durationMs > 0 ? Math.round(song.durationMs) : 0;
    const numericId = platform === 'tx' && typeof song.publicId === 'string' && QQ_NUMERIC_ID.test(song.publicId) ? song.publicId : '';
    return {
        id: `${platform}:${nativeId}`,
        title,
        artists: artists.map(name => ({ id: '', name, ref: false })),
        ...(albumName || coverUrl ? { album: { id: '', name: albumName, ref: false, ...(coverUrl ? { coverUrl } : {}) } } : {}),
        ...(durationMs ? { durationMs } : {}),
        ...(coverUrl ? { coverUrl } : {}),
        // 和 main 入口自己讀出來的歌同一個形狀（catalog.ts 的 songOf）：QQ 的數字 id 有些指令碼要用。
        data: { platform, ...(numericId ? { songId: numericId } : {}) },
    };
};

/** 一批；和傳入的順序一一對應。 */
export const counterpartsOf = (songs: readonly FoliumSourceForeignSong[], platforms: readonly string[]): (FoliumSourceSong | null)[] => (
    (Array.isArray(songs) ? songs as readonly FoliumSourceForeignSong[] : []).map(song => counterpartOf(song, platforms))
);
