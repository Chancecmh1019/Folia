import type { SongResult } from '../types';
import { getPlaybackSongKey } from './appPlaybackGuards';

// src/utils/fmQueue.ts
// 私人 FM 續歌時，新的一批裡哪些能接到佇列後面。

/**
 * 只留下佇列裡還沒有、批內也不重複的歌。佇列按歌曲鍵定位當前曲目，同一首歌出現兩次會讓「下一首」
 * 跳回前一次的位置；而 FM 每批都可能和之前重複（QQ 的猜您喜歡明說不保證每批是新歌）。
 */
export const freshFmSongs = (queue: readonly SongResult[], batch: readonly SongResult[]): SongResult[] => {
    const seen = new Set(queue.map(getPlaybackSongKey));
    return batch.filter(song => {
        const key = getPlaybackSongKey(song);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
};
