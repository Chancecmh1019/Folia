import type { SongResult } from '../types';
import { isStagePlaybackSong } from './appPlaybackGuards';

// src/utils/queueReorder.ts
// 播放佇列的純變換與判定：單項移動（牆面工具的佇列浮島拖拽、Electron 舞臺的 move 請求共用）、「下一首播放」的挪動，
// 以及「當前佇列能不能存成本地歌單」（播放頁面板的佇列頁與牆面工具的佇列浮島共用同一個判定）。

/**
 * 把 from 位置的一項移到 to 位置（to 是移動完成後它所在的下標）。
 * from === to 或任一下標越界時原樣返回同一個陣列（呼叫方可以據此判斷「沒變」）。
 */
export const moveQueueItem = <T>(queue: readonly T[], from: number, to: number): T[] => {
    const length = queue.length;
    const inRange = (index: number) => Number.isInteger(index) && index >= 0 && index < length;
    if (from === to || !inRange(from) || !inRange(to)) return queue as T[];
    const next = [...queue];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    return next;
};

/**
 * 「下一首播放」：把 index 那一項挪到 currentIndex 的下一位（currentIndex 是正在播放那首的下標，不在佇列裡時為 -1，
 * 這時挪到隊首）。插入位置按「移除前」算成 currentIndex + 1，移除後再插入自然落在當前那首後面——當前那首在隊尾時也一樣
 * （不能把目標夾到 length − 1，否則會插到當前那首前面）。index 越界、本來就在那裡、或就是當前那一項時原樣返回同一個陣列。
 */
export const moveQueueItemToNext = <T>(queue: readonly T[], index: number, currentIndex: number): T[] => {
    const target = currentIndex + 1;
    if (!Number.isInteger(index) || index < 0 || index >= queue.length || index === currentIndex || index === target) {
        return queue as T[];
    }
    return moveQueueItem(queue, index, index < target ? target - 1 : target);
};

/**
 * 當前佇列能不能存成一張 Folia 歌單：有正在播放的歌，佇列裡至少有一首有來源的歌（本地、Navidrome、任何線上音源，
 * 混著也行）。舞臺歌沒有來源，進不了歌單；整個佇列都是它時不能存。
 */
export const canSaveQueueAsPlaylist = (currentSong: SongResult | null | undefined, queue: readonly SongResult[]): boolean => (
    Boolean(currentSong) && queue.some(song => !isStagePlaybackSong(song))
);
