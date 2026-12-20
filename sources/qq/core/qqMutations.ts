import type { FoliumSourceCollection, FoliumSourceMutations, FoliumSourceSong } from '@folia/folium';
import { qqError } from './qqEnv';
import { normalizeQqCollection, qqSongMidOf as songMidOf } from './qqNormalize';
import { qqListKindOf } from './qqLists';
import { requestQqSongDetail } from './qqSongDetail';
import { hasUsableQqSession, requestQq } from './qqTransport';

// sources/qq/core/qqMutations.ts
// QQ 音樂的寫入：往自建歌單加歌刪歌、收藏歌單，以及查詢收藏狀態（qq-music-api 3.3.0）；紅心與收藏專輯（3.3.1）。
// 寫入只送一次、不自動重試；後端回錯誤時結果可能已經生效，交給呼叫方重新讀歌單確認，這裡不重發。

// 後端只接受目錄號 1–199、沒有系統型別標記的自建歌單；「我喜歡」是 201，走紅心介面。
const QQ_MAX_NORMAL_DIR_ID = 199;
// 一次寫入最多 100 首。
const QQ_TRACKS_PER_WRITE = 100;

const positiveInteger = (value: unknown): number | null => {
    const number = typeof value === 'string' && /^\d{1,15}$/.test(value.trim()) ? Number(value) : value;
    return typeof number === 'number' && Number.isSafeInteger(number) && number > 0 ? number : null;
};

const playlistTid = (playlist: string | FoliumSourceCollection): number | null => (
    typeof playlist === 'object'
        ? positiveInteger(playlist.data?.tid ?? playlist.id)
        : positiveInteger(playlist)
);

/** 能不能往這個歌單里加歌刪歌：本人的、普通目錄、帶得出 tid 的歌單。收藏的、「我喜歡」和系統目錄都不行。 */
export const canEditQqPlaylistTracks = (playlist: FoliumSourceCollection): boolean => {
    if (playlist.type !== 'playlist' || playlist.isLiked) return false;
    const data = playlist.data;
    if (data?.owned !== true) return false;
    const dirId = Number(data.dirId);
    // 與後端同一條判定：沒有型別標記，或標記正好是數字 0。
    const dirType = data.dirType;
    return Number.isInteger(dirId) && dirId >= 1 && dirId <= QQ_MAX_NORMAL_DIR_ID
        && (dirType === undefined || dirType === 0)
        // 只認上游給的 tid：沒有 tid 的自建條目正規化時 id 會退成 dirId，拿它去寫只會被後端拒收。
        && positiveInteger(data.tid) !== null;
};

const qqSongMidOf = (song: string | FoliumSourceSong): string => (typeof song === 'object' ? songMidOf(song) : '');

/**
 * 寫入要的是數字歌曲 id（songId），歌單與曲庫裡的歌正規化時都存了它。只有 songmid 的歌（老快取、個別搜尋結果）
 * 補查一次歌曲詳情取回 id；仍拿不到就報錯，不拿 songmid 去猜。
 */
const resolveQqSongId = async (song: string | FoliumSourceSong): Promise<number> => {
    if (typeof song !== 'object') {
        const id = positiveInteger(song);
        if (id !== null) return id;
    } else {
        const id = positiveInteger(song.data?.songId) ?? positiveInteger(song.id);
        if (id !== null) return id;
        const songMid = qqSongMidOf(song);
        const detail = songMid ? await requestQqSongDetail(songMid) : null;
        const detailId = detail ? positiveInteger(detail.data?.songId) : null;
        if (detailId !== null) return detailId;
    }
    throw qqError('invalid-response', 'QQ song has no numeric song id for a playlist write');
};

/** 沒有改動時，讀回的結果是不是已經是使用者要的樣子（加歌：都在；刪歌：都不在）。 */
const alreadyApplied = (operation: 'add' | 'del', response: any): boolean => {
    const status = response?.verification?.status;
    return operation === 'add' ? status === 'present' : status === 'absent';
};

const updatePlaylistTracks: NonNullable<FoliumSourceMutations['updatePlaylistTracks']> = async (operation, playlist, tracks) => {
    if (typeof playlist === 'object' && !canEditQqPlaylistTracks(playlist)) {
        throw qqError('unsupported', 'QQ playlist does not accept track mutations');
    }
    const tid = playlistTid(playlist);
    if (tid === null) throw qqError('invalid-response', 'QQ playlist has no tid');
    if (tracks.length === 0) return;

    // `type: 0` 是呼叫方明確確認的普通曲庫歌曲；Folia 裡能加進歌單的 QQ 歌都來自曲庫，不沿用讀取條目裡的 type。
    const songIds = [...new Set(await Promise.all(tracks.map(resolveQqSongId)))];
    for (let start = 0; start < songIds.length; start += QQ_TRACKS_PER_WRITE) {
        const songs = songIds.slice(start, start + QQ_TRACKS_PER_WRITE).map(id => ({ id, type: 0 }));
        const response = await requestQq<any>('user_playlist_tracks', {}, { tid: String(tid), op: operation, songs });
        // changed:false 是上游明說這次沒有改動。3.3.1 起後端會讀回歌單說明這批歌現在在不在：加歌時都在、刪歌時都不在，
        // 就是使用者要的結果，算成功；其餘（方向不對、讀不出來、舊後端沒有這個欄位）不當成功，
        // 免得介面說「已更新」或把沒刪掉的歌從列表裡拿掉。
        if (response?.changed !== true && !alreadyApplied(operation, response)) {
            throw qqError('invalid-response', `QQMusicApi user_playlist_tracks reported no change (${operation})`,
                response,
            );
        }
    }
};

const subscribePlaylist: NonNullable<FoliumSourceMutations['subscribePlaylist']> = async (playlist, subscribed) => {
    const tid = playlistTid(playlist);
    if (tid === null) throw qqError('invalid-response', 'QQ playlist has no tid');
    const response = await requestQq<any>('user_playlist_subscribe', {}, { tid: String(tid), subscribed });
    if (response?.subscribed !== subscribed) {
        throw qqError('invalid-response', 'QQMusicApi user_playlist_subscribe returned no confirmation', response);
    }
};

/**
 * 紅心與取消紅心。後端要數字 id 與 songmid 一起核對，type 0 是呼叫方確認的普通曲庫歌曲；
 * 回包的 liked 對上才算成功。結果不明時後端回 502，寫入可能已經生效，這裡不重送。
 */
const likeSong: NonNullable<FoliumSourceMutations['likeSong']> = async (song, liked) => {
    // 只認真的 songmid：沒有 mid 的條目 id 會退成數字 id，送去只會被後端核對失敗。
    const mid = typeof song === 'object' ? String(song.data?.songMid || song.lyricIds?.qq || '').trim() : '';
    if (!mid) throw qqError('invalid-response', 'QQ song has no songmid for a like write');
    const id = await resolveQqSongId(song);
    const response = await requestQq<any>('user_song_like', {}, { song: { id, mid, type: 0 }, liked });
    if (response?.liked !== liked) {
        throw qqError('invalid-response', 'QQMusicApi user_song_like returned no confirmation', response);
    }
};

/** 收藏與取消收藏專輯，按專輯 mid 送；回包的 subscribed 對上才算成功，同樣不重送。 */
const subscribeAlbum: NonNullable<FoliumSourceMutations['subscribeAlbum']> = async (id, subscribed) => {
    const albumMid = String(id ?? '').trim();
    if (!albumMid) throw qqError('invalid-response', 'QQ album has no mid for a subscription write');
    const response = await requestQq<any>('user_album_subscribe', {}, { id: albumMid, subscribed });
    if (response?.subscribed !== subscribed) {
        throw qqError('invalid-response', 'QQMusicApi user_album_subscribe returned no confirmation', response);
    }
};

/**
 * 查收藏狀態。沒登入就是沒收藏；後端明確回 `unknown` 時報錯而不是回 false：查不出來就別報一個結論，
 * 收藏按鈕的狀態留空（介面按未收藏顯示，點了只會去收藏，不會誤取消）。
 */
export const getQqSubscriptionStatus = async (type: 'playlist' | 'album', id: string): Promise<boolean> => {
    if (!hasUsableQqSession()) return false;
    const key = type === 'playlist' ? positiveInteger(id) : String(id ?? '').trim();
    if (key === null || key === '') return false;
    const response = await requestQq<any>('user_subscription_status', { type, ids: String(key) });
    const items = Array.isArray(response?.items) ? response.items : [];
    const status = items.find((item: any) => String(item?.id) === String(key))?.status;
    if (status === 'subscribed') return true;
    if (status === 'not-subscribed') return false;
    throw qqError('invalid-response', `QQ subscription status is ${String(status ?? 'missing')}`, response);
};

/**
 * 建一張自己的空歌單（qq-music-api 3.3.3）。後端寫一次、從自建清單讀回才回成功，名稱也是讀回的；
 * 結果不明時回 502，可能已經建好了，這裡不重送。
 */
const createPlaylist: NonNullable<FoliumSourceMutations['createPlaylist']> = async name => {
    const response = await requestQq<any>('user_playlist_create', {}, { name });
    if (positiveInteger(response?.tid) === null || positiveInteger(response?.dirId) === null) {
        throw qqError('invalid-response', 'QQMusicApi user_playlist_create returned no playlist', response);
    }
    // 和自建清單裡的條目同一個形狀（有 dirName 就是自建的），讀賬號時也就是同一張。
    return normalizeQqCollection({
        tid: response.tid,
        dirId: response.dirId,
        dirName: typeof response.name === 'string' && response.name ? response.name : name,
        songNum: 0,
    });
};

export const qqMutations: FoliumSourceMutations = {
    canAddToPlaylist: canEditQqPlaylistTracks,
    canEditPlaylistTracks: canEditQqPlaylistTracks,
    // 排行榜和電臺（探索頁的卡片）不是歌單，收藏不了。
    canSubscribe: collection => qqListKindOf(collection) === null,
    createPlaylist,
    updatePlaylistTracks,
    subscribePlaylist,
    likeSong,
    subscribeAlbum,
};
