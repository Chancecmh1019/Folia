import type { SongResult } from '../../../types';
import { getPlaybackSongKey } from '../../../utils/appPlaybackGuards';

// src/library/core/collection/collectionEntries.ts
// 集合內「條目」的身份。同一首歌可以在一個歌單裡出現多次，所以條目身份不能只用歌曲身份：
// 第 n 次出現記作 `${playbackKey}-${n}`（首次為 0）。這正是網格卡片 id 的格式，
// 換成別的 renderer 也用同一個鍵，焦點和恢復記錄才能互通。

/**
 * id 裡的重複序號必須在使用前知道：同一首歌在歌單裡出現兩次時，第二個的 id 是 `<key>-1`。
 * 這需要一遍「key → 已出現次數」的掃描 —— 但它只做字串比較與 Map 計數，比塑形整個物件便宜
 * 一個量級；而且字首沒變時可以複用上一次的結果（分頁追加是最常見的情形）。
 */
export interface DuplicateOccurrenceCache {
    source: SongResult[];
    seen: Map<string, number>;
    occurrences: Map<number, number>;
}

export interface DuplicateOccurrences {
    seen: Map<string, number>;
    occurrences: Map<number, number>;
}

export const buildDuplicateOccurrences = (
    tracks: SongResult[],
    previous: DuplicateOccurrenceCache | null,
): DuplicateOccurrences => {
    const reusablePrefix = Boolean(previous)
        && previous!.source.length <= tracks.length
        && previous!.source.every((track, index) => track === tracks[index]);
    const seen = reusablePrefix ? previous!.seen : new Map<string, number>();
    const occurrences = reusablePrefix ? previous!.occurrences : new Map<number, number>();
    for (let index = reusablePrefix ? previous!.source.length : 0; index < tracks.length; index += 1) {
        const key = getPlaybackSongKey(tracks[index]);
        const count = seen.get(key) ?? 0;
        if (count > 0) {
            occurrences.set(index, count);
        }
        seen.set(key, count + 1);
    }
    return { seen, occurrences };
};

/** 條目鍵的唯一拼法。 */
export const formatEntryKey = (playbackKey: string, occurrence: number): string => `${playbackKey}-${occurrence}`;

/** 第 index 個條目的鍵；越界時返回 null。 */
export const entryKeyAt = (
    tracks: readonly SongResult[],
    occurrences: ReadonlyMap<number, number>,
    index: number,
): string | null => {
    const track = tracks[index];
    return track ? formatEntryKey(getPlaybackSongKey(track), occurrences.get(index) ?? 0) : null;
};

/** 按條目鍵找下標；找不到返回 -1。只比較字串，不需要塑形任何檢視物件。 */
export const findEntryIndex = (
    tracks: readonly SongResult[],
    occurrences: ReadonlyMap<number, number>,
    entryKey: string,
): number => {
    for (let index = 0; index < tracks.length; index += 1) {
        if (entryKeyAt(tracks, occurrences, index) === entryKey) {
            return index;
        }
    }
    return -1;
};

/**
 * 焦點所在的條目被刪掉（或被替換，例如每日推薦「不喜歡」換上的新歌）之後，焦點該落在第幾行：
 * 原位置的下一行；刪的是最後一行時落到新的最後一行（即上一行）；沒有行了返回 -1。
 *
 * 不按條目鍵去找「下一行」：同一首歌的重複條目被刪掉一個之後，後面那些的重複序號會前移，
 * 鍵會變。改為數「被刪那一行之前、仍然留在新列表裡的行」——它們的鍵不受影響（重複序號只看前面），
 * 這個數就是下一行在新列表裡的位置。按歌刪（線上 / 本地歌單刪掉同一首的全部條目）時，
 * 前面那些同歌條目也一起消失，結果照樣正確。
 */
export const resolveRowAfterRemoval = (
    previousRowKeys: readonly string[],
    removedRow: number,
    nextRowKeys: readonly string[],
): number => {
    if (nextRowKeys.length === 0) return -1;
    const remaining = new Set(nextRowKeys);
    let survivorsBefore = 0;
    for (let row = 0; row < Math.min(removedRow, previousRowKeys.length); row += 1) {
        if (remaining.has(previousRowKeys[row])) survivorsBefore += 1;
    }
    return Math.min(survivorsBefore, nextRowKeys.length - 1);
};
