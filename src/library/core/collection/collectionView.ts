import type { LocalSong, SongResult, UnifiedSong } from '../../../types';
import { getPlaybackSongKey } from '../../../utils/appPlaybackGuards';
import {
    compareLocalFolderSongs,
    type LocalAlbumGroupKey,
    type LocalAlbumGroupResolver,
    type LocalSongFolderSortDirection,
    type LocalSongFolderSortField,
} from '../../../utils/localSongSorting';

// src/library/core/collection/collectionView.ts
// 從已載入的曲目派生出「這次展示什麼、能播什麼、操作作用在哪些歌上」。與渲染形態無關：
// 網格和列表拿到的是同一份順序和同一個操作範圍。邏輯原樣搬自 GridView，包括本地排序只在
// 資料夾 / 全部歌曲裡生效、隱藏集合同時按 key 與 key-下標 兩種拼法匹配這些細節。

export type LocalTrackSortContext = {
    songsById: ReadonlyMap<string, LocalSong>;
    field: LocalSongFolderSortField;
    direction: LocalSongFolderSortDirection;
};

/**
 * 本地曲目按「專輯實體」分組，而不是檔案裡的專輯標籤：使用者重新命名或合併實體後，
 * 顯示曲目已經帶上了實體的 entityId 和 displayName。
 */
export const buildLocalAlbumGroupResolver = (tracks: readonly SongResult[]): LocalAlbumGroupResolver => {
    const groups = new Map<string, LocalAlbumGroupKey>();
    tracks.forEach(track => {
        const localRef = (track as UnifiedSong).localRef;
        if (!localRef) return;
        groups.set(localRef.songId, {
            entityId: track.album?.entityId,
            name: track.album?.name || '',
        });
    });
    return song => groups.get(song.id);
};

/**
 * 展示順序：先去掉被隱藏的條目，再按本地排序（僅當給了排序上下文且有本地曲庫時）。
 * `hiddenKeys` 裡既可以是 playback key，也可以是 `${playbackKey}-${下標}`。
 */
export const deriveDisplayTracks = (
    tracks: SongResult[],
    hiddenKeys: ReadonlySet<string>,
    localSort: LocalTrackSortContext | null,
): SongResult[] => {
    const visibleTracks = hiddenKeys.size === 0
        ? tracks
        : tracks.filter((track, index) => (
            !hiddenKeys.has(`${getPlaybackSongKey(track)}-${index}`)
            && !hiddenKeys.has(getPlaybackSongKey(track))
        ));
    if (!localSort || localSort.songsById.size === 0) {
        return visibleTracks;
    }

    const resolveAlbumGroup = buildLocalAlbumGroupResolver(tracks);
    return [...visibleTracks].sort((left, right) => {
        const leftLocalRef = (left as UnifiedSong).localRef;
        const rightLocalRef = (right as UnifiedSong).localRef;
        const leftLocalSong = leftLocalRef ? localSort.songsById.get(leftLocalRef.songId) : undefined;
        const rightLocalSong = rightLocalRef ? localSort.songsById.get(rightLocalRef.songId) : undefined;
        if (!leftLocalSong || !rightLocalSong) return 0;
        return compareLocalFolderSongs(
            leftLocalSong,
            rightLocalSong,
            localSort.field,
            localSort.direction,
            resolveAlbumGroup,
        );
    });
};

/** 可播放的曲目（保持順序）。可用性判定來自 provider，所以由呼叫方注入。 */
export const derivePlayableTracks = (
    displayTracks: SongResult[],
    isUnavailable: (track: SongResult) => boolean,
): SongResult[] => displayTracks.filter(track => !isUnavailable(track));

/**
 * 「播放 / 入隊當前範圍」作用的歌：沒有篩選時是全部可播放曲目，有篩選時是命中的可播放曲目。
 * `matchedTracks` 為 null 表示沒有篩選。
 */
export const resolveContextTracks = (
    matchedTracks: readonly SongResult[] | null,
    playableTracks: SongResult[],
    isUnavailable: (track: SongResult) => boolean,
): SongResult[] => (
    matchedTracks === null
        ? playableTracks
        : matchedTracks.filter(track => !isUnavailable(track))
);

/**
 * 点一首歌时成为队列的歌。筛选只是临时缩小显示：默认是整个集合的可播放曲目，从点的这首开始，清掉筛选再点同一首
 * 进的是同一个队列；设置「点歌只播放筛选结果」开着时才是当前范围。没有筛选时两者是同一批歌。
 */
export const resolveTrackClickQueue = (
    playableTracks: SongResult[],
    contextTracks: SongResult[],
    filteredOnly: boolean,
): SongResult[] => (filteredOnly ? contextTracks : playableTracks);
