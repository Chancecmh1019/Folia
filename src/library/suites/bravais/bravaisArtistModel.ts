import type { SongResult } from '../../../types';
import type { LibraryArtistAlbum, LibraryArtistAlbumSync, LibraryArtistLoadError, LibraryArtistSnapshot } from '../../core/artist/artist.contract';
import { ARTIST_ALBUM_PAGE_SIZE, artistAlbumCoverUrl } from '../../core/artist/artistModel';
import { artistAlbumEntryKey, artistSongEntryKey } from '../../core/artist/artistSurface';
import type { BravaisItem } from './bravaisLayer';
import { formatDuration, formatEntryBadge, type TrackDescription } from './bravaisProjection';
import { formatCollectionBadge, resolveCollectionTrackCount } from './bravaisTileForm';
import type { BravaisSeamStatus, BravaisSeamSync } from './bravaisSeamModels';

// src/library/suites/bravais/bravaisArtistModel.ts
// 歌手頁的純投影（設計稿 §10.4 / §10.6）：熱門歌曲與專輯混排成一面牆的條目（熱門歌曲在前、專輯在後——無限拼貼裡
// 起點磁貼是第 1 首熱門歌曲，有限拼貼裡熱門歌曲的 rank 離縫最近）；專輯後臺分頁期間無限拼貼的迴圈週期（新頁只翻
// 原本空著的 slot）；縫底的狀態行（載入、錯誤、空、過濾無結果分開）與後設資料行的專輯分頁進度 / 續頁。
// 條目 key 用 core 的歌手頁條目鍵（song:<播放鍵> / album:<id>），與網格、TUI 寫進瀏覽會話的焦點同一套。

/** 混排條目：熱門歌曲（全部，不受過濾影響）在前，專輯（按過濾之後的）在後。 */
export const projectArtistItems = ({
    topSongs,
    albums,
    describeTrack,
    unknownArtist,
    albumLabel,
    trackCountLabel,
}: {
    topSongs: readonly SongResult[];
    albums: readonly LibraryArtistAlbum[];
    describeTrack: (track: SongResult) => TrackDescription;
    unknownArtist: string;
    /** 專輯磁貼的徽標（「專輯」）。 */
    albumLabel: string;
    /** 專輯的「N 首」（進可訪問名；設計稿 §7.7，標籤上另寫「專輯 · N」）；曲目數未知時沒有。 */
    trackCountLabel: (count: number) => string;
}): BravaisItem[] => {
    const items: BravaisItem[] = [];
    const seen = new Set<string>();
    // 同一個播放鍵出現兩次（上游的熱門歌曲偶有重複）：後一份帶序號，層內 key 唯一；會話焦點認第一份。
    const uniqueKey = (key: string) => {
        let candidate = key;
        for (let copy = 1; seen.has(candidate); copy += 1) candidate = `${key}#${copy}`;
        seen.add(candidate);
        return candidate;
    };
    topSongs.forEach((song, index) => {
        const description = describeTrack(song);
        items.push({
            key: uniqueKey(artistSongEntryKey(song)),
            kind: 'track',
            title: song.name,
            subtitle: description.artists.join(', ') || description.album || unknownArtist,
            coverUrl: description.coverUrl,
            badge: formatEntryBadge(index, topSongs.length),
            badgeIsIndex: true,
            playbackKey: description.playbackKey,
            album: description.album || undefined,
            artists: description.artists,
            durationLabel: formatDuration(description.durationMs),
            unavailable: description.unavailable || undefined,
        });
    });
    albums.forEach(album => {
        const year = albumYear(album);
        const count = resolveCollectionTrackCount('stack', album.trackCount);
        const item: BravaisItem = {
            key: uniqueKey(artistAlbumEntryKey(album)),
            kind: 'album',
            title: String(album.name ?? ''),
            subtitle: year,
            coverUrl: artistAlbumCoverUrl(album),
            badge: formatCollectionBadge(albumLabel, count),
        };
        if (count !== undefined) item.trackCountLabel = trackCountLabel(count);
        items.push(item);
    });
    return items;
};

const albumYear = (album: LibraryArtistAlbum) => {
    const publishedAt = album.publishedAt;
    if (typeof publishedAt !== 'number' || !Number.isFinite(publishedAt) || publishedAt <= 0) return '';
    return String(new Date(publishedAt).getFullYear());
};

const isAlbumSyncPending = (sync: LibraryArtistAlbumSync) => sync.state !== 'none';

/** 上游總數不可信（沒有、比已到的還少）時，按頁大小翻倍分檔估一個週期：同一檔裡每來一頁只翻新 slot。 */
const estimateAlbumPeriod = (loaded: number) => {
    let period = ARTIST_ALBUM_PAGE_SIZE;
    while (period < loaded + ARTIST_ALBUM_PAGE_SIZE) period *= 2;
    return period;
};

/**
 * 專輯後臺分頁期間無限拼貼的迴圈週期（與集合的補頁週期同一個思路，見 bravaisCollectionStatus.resolveWallPeriodCount）：
 * 分頁進行中或中斷時按「熱門歌曲數 + 專輯總數」算週期——已到的條目位置不變、還沒到的位置是牆面，新頁只讓這些 slot
 * 翻牌。專輯總數優先用詳情裡的 albumCount；沒有（或比已到的還少）時按頁大小翻倍分檔估，跨檔時整面對齊一次。
 * 分頁結束後回到條目數（總數與實際不符時在結束那一刻對齊一次）。有限拼貼的規劃條目數也用它，分頁不會超出容量重規劃。
 */
export const resolveArtistWallPeriod = ({
    topSongCount,
    albumCount,
    albumTotal,
    albumSync,
}: {
    topSongCount: number;
    /** 已到的全部專輯（未過濾）。 */
    albumCount: number;
    albumTotal: number | undefined;
    albumSync: LibraryArtistAlbumSync;
}): number => {
    const itemCount = topSongCount + albumCount;
    if (!isAlbumSyncPending(albumSync)) return itemCount;
    const total = typeof albumTotal === 'number' && Number.isFinite(albumTotal) && albumTotal >= albumCount
        ? Math.floor(albumTotal)
        : estimateAlbumPeriod(albumCount);
    return topSongCount + Math.max(albumCount, total);
};

export type ArtistStatusLabels = {
    loading: string;
    loadFailed: (error: LibraryArtistLoadError) => string;
    empty: string;
    noMatch: string;
    retry: string;
    clearFilter: string;
    albumsSyncing: (loaded: number, total: number | undefined) => string;
    albumsInterrupted: (loaded: number) => string;
};

export type ArtistStatusHandlers = {
    /** 錯誤態的「重試」（resource.reload）；沒宣告或不支援時不給。 */
    reload?: () => void;
    /** 專輯分頁失敗中斷時的「續頁」（retryAlbums）；沒宣告時不給。 */
    retryAlbums?: () => void;
    clearFilter: () => void;
};

export type ArtistStatusProjection = {
    status?: BravaisSeamStatus;
    sync?: BravaisSeamSync;
    /** 首屏載入中（空畫框輕微呼吸）；錯誤不呼吸。 */
    loading: boolean;
};

/**
 * 歌手頁的狀態（設計稿 §10.6）：載入中（idle / loading）、錯誤（重試 = 從頭重新載入）、空（ready 但沒有詳情，或
 * 既沒有熱門歌曲也沒有專輯）、過濾無結果（有專輯但一張都沒匹配上；熱門歌曲不參與過濾，牆上仍有它們）。
 * 專輯分頁：進行中顯示已到 / 總數；失敗中斷時整行是「續頁」；被暫停（離開過）按進行中處理。
 */
export const projectArtistStatus = (
    input: {
        snapshot: Pick<LibraryArtistSnapshot, 'status' | 'error' | 'detail' | 'topSongs' | 'albums' | 'albumSync'> | null;
        albumTotal: number | undefined;
        shownAlbumCount: number;
        isFilterActive: boolean;
    },
    labels: ArtistStatusLabels,
    handlers: ArtistStatusHandlers,
): ArtistStatusProjection => {
    const { snapshot } = input;
    const status = snapshot?.status ?? 'idle';
    const isLoading = status === 'idle' || status === 'loading';
    const itemCount = (snapshot?.topSongs.length ?? 0) + (snapshot?.albums.length ?? 0);
    let line: BravaisSeamStatus | undefined;
    if (status === 'error') {
        line = {
            tone: 'error',
            text: labels.loadFailed(snapshot?.error ?? 'load-failed'),
            action: handlers.reload ? { id: 'retry', label: labels.retry, run: handlers.reload } : undefined,
        };
    } else if (isLoading) {
        line = { tone: 'loading', text: labels.loading };
    } else if (!snapshot?.detail || itemCount === 0) {
        line = { tone: 'empty', text: labels.empty };
    } else if (input.isFilterActive && input.shownAlbumCount === 0 && (snapshot?.albums.length ?? 0) > 0) {
        line = { tone: 'no-match', text: labels.noMatch, action: { id: 'clear-filter', label: labels.clearFilter, run: handlers.clearFilter } };
    }

    let sync: BravaisSeamSync | undefined;
    const albumSync = snapshot?.albumSync;
    const loaded = snapshot?.albums.length ?? 0;
    if (status === 'ready' && albumSync && albumSync.state !== 'none') {
        if (albumSync.state === 'interrupted' && albumSync.reason === 'failed') {
            sync = {
                state: 'interrupted',
                label: `${labels.albumsInterrupted(loaded)} · ${labels.retry}`,
                onResume: handlers.retryAlbums,
            };
        } else {
            sync = { state: 'syncing', label: labels.albumsSyncing(loaded, input.albumTotal) };
        }
    }
    return { status: line, sync, loading: isLoading && itemCount === 0 };
};
