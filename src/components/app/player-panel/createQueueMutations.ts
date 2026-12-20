import type { Dispatch, SetStateAction } from 'react';
import { buildNavidromeQueue } from '../../../services/playbackAdapters';
import { applyQueueAddBehavior } from '../../../utils/queueAddBehavior';
import type { NavidromeSong } from '../../../types/navidrome';
import type { QueueAddBehavior, SongResult, StatusMessage } from '../../../types';
import { queueIndexOf } from '../../../utils/playbackNeighbors';
import { applyQueueBatchOperation as transformQueueBatch } from '../../../utils/queueBatchOperations';
import { moveQueueItem, moveQueueItemToNext } from '../../../utils/queueReorder';
import { refreshPrefetchAfterQueueEdit } from '../../../services/prefetchService';
import type { AudioQualityPreference, MediaId } from '../../../types/onlineMusic';
import type { QueueBatchAction } from '../../command-palette/queueQuery';
import { setStatusMessage as setStatusMsg } from '../../../stores/useStatusMessageStore';
import { setPlayQueue } from '../../../stores/usePlaybackStore';

// src/components/app/player-panel/createQueueMutations.ts

type CreateQueueMutationsParams = {
    currentSong: SongResult | null;
    playQueue: SongResult[];
    persistLastPlaybackCache: (song: SongResult | null, queue: SongResult[]) => Promise<void>;
    t: (key: string) => string;
    queueAddBehavior: QueueAddBehavior;
    /** 就地編輯後重新預取用（與切歌預取同一份音質與賬號）。 */
    audioQuality: AudioQualityPreference;
    userId?: MediaId | null;
};

// Creates queue mutations that are triggered from app-level panel and home surfaces.
export const createQueueMutations = ({
    currentSong,
    playQueue,
    persistLastPlaybackCache,
    t,
    queueAddBehavior,
    audioQuality,
    userId,
}: CreateQueueMutationsParams) => {
    const addNavidromeSongsToQueue = (songs: NavidromeSong[]) => {
        if (songs.length === 0) {
            return;
        }

        const unifiedSongs = buildNavidromeQueue(songs);
        const baseQueue = playQueue.length > 0 ? playQueue : (currentSong ? [currentSong] : []);
        const { nextQueue, affectedSongs, changed } = applyQueueAddBehavior({
            queue: baseQueue,
            songs: unifiedSongs,
            currentSong,
            behavior: queueAddBehavior,
        });

        setPlayQueue(nextQueue);
        void persistLastPlaybackCache(currentSong, nextQueue);

        if (changed && affectedSongs.length > 0) {
            setStatusMsg({
                type: 'success',
                text: queueAddBehavior === 'next' ? t('status.insertedToNext') : t('status.queueUpdated'),
                channel: 'queue-edit',
                durationMs: 1200,
            });
        }
    };

    // 所有就地編輯（播放頁佇列頁、命令面板、牆面工具的佇列浮島）都經這裡：寫 store、持久化，正在播放那首前後的
    // 預取視窗變了就重新預取（prefetchService.refreshPrefetchAfterQueueEdit；編輯前的佇列就是這一份 playQueue）。
    const updateQueueOrder = (nextQueue: SongResult[]) => {
        setPlayQueue(nextQueue);
        void persistLastPlaybackCache(currentSong, nextQueue);
        refreshPrefetchAfterQueueEdit(currentSong, playQueue, nextQueue, audioQuality, userId);
    };

    const removeQueueSong = (index: number) => {
        updateQueueOrder(playQueue.filter((_, songIndex) => songIndex !== index));
    };

    const moveQueueSongToEnd = (index: number) => {
        if (index < 0 || index >= playQueue.length - 1) return;
        const nextQueue = [...playQueue];
        const [song] = nextQueue.splice(index, 1);
        nextQueue.push(song);
        updateQueueOrder(nextQueue);
    };

    const moveQueueSongToNext = (index: number) => {
        const nextQueue = moveQueueItemToNext(playQueue, index, queueIndexOf(playQueue, currentSong));
        if (nextQueue === playQueue) return;
        updateQueueOrder(nextQueue);
    };

    // 把 from 的那首移到 to（拖拽排序）；沒變或越界時什麼都不做。
    const moveQueueSong = (from: number, to: number) => {
        const nextQueue = moveQueueItem(playQueue, from, to);
        if (nextQueue === playQueue) return;
        updateQueueOrder(nextQueue);
    };

    const applyQueueBatchOperation = (action: QueueBatchAction, targetIndices: number[]) => {
        const result = transformQueueBatch({
            queue: playQueue,
            targetIndices,
            currentSong,
            action,
        });
        if (result.affectedCount === 0) {
            return false;
        }

        if (result.changed) {
            updateQueueOrder(result.nextQueue);
        }
        const statusKey = action === 'remove'
            ? 'status.queueBatchRemoved'
            : action === 'next'
                ? 'status.queueBatchMovedNext'
                : 'status.queueBatchMovedEnd';
        setStatusMsg({
            type: 'success',
            text: t(statusKey).replace('{{count}}', String(result.affectedCount)),
            channel: 'queue-edit',
            durationMs: 1600,
        });
        return true;
    };

    return {
        /** 整個換成這個順序（速記簿「播放佇列」頁的拖動排序與批次操作）：和其餘就地編輯同一條路。 */
        setQueueOrder: updateQueueOrder,
        addNavidromeSongsToQueue,
        applyQueueBatchOperation,
        removeQueueSong,
        moveQueueSongToEnd,
        moveQueueSongToNext,
        moveQueueSong,
    };
};
