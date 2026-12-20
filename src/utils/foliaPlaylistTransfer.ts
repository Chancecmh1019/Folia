import type { SongResult } from '../types';
import type { FoliaPlaylistEntry, FoliaPlaylistOrigin } from '../types/foliaPlaylist';
import { getPlaybackSongKey, isStagePlaybackSong } from './appPlaybackGuards';
import { toStoredSongSnapshot } from './songSnapshot';

// src/utils/foliaPlaylistTransfer.ts
// 把平臺歌單轉存成 Folia 歌單、以及之後「從原歌單重新整理」的純規則（不碰資料庫、不問音源）。
// 儲存在 src/services/foliaPlaylist/foliaPlaylistService.ts；「對應歌曲」是呼叫方先問好了傳進來的
// （counterparts：原歌的 key → 目標音源的那首）。
//
// 條目上的兩個標記：
// - fromOrigin：這一條是跟著原歌單來的（轉存時帶進來，或重新整理時加的）。使用者自己加進這張歌單的沒有它。
// - originalKey：換了音源的條目記著原歌單裡是哪首。一條條目在原歌單那邊的身份是 `originalKey ?? key`。
//
// 重新整理的規則（保守，只加不刪）：
// - 原歌單裡現在有的歌：歌單裡已經有它（按原歌的 key 找，或按它在目標音源的那首的 key 找）就留著那一條，
//   還沒換音源、現在能換的順手換掉；沒有的加進來（能換就換）。
// - 認下來的那一條如果是使用者自己加的（沒有 fromOrigin）：這一次只打上標記，不換音源、不挪位置；
//   從下一次重新整理起它才跟著原歌單走。第 1 步存下的舊轉存歌單（條目上都沒有標記）也是這樣過渡的。
// - 原歌單裡已經沒有的歌：留在歌單裡，位置不動，只把 fromOrigin 去掉（從此算使用者自己的，不再跟著原歌單）。
// - 使用者自己加的條目：原樣留著，位置不動。
// - 順序：原歌單的歌（留下的和新加的）之間按原歌單現在的順序排，先填跟著原歌單的舊條目原來佔的那些位置，填不下的排在最後。
//   歌單裡只有原歌單的歌時，結果就是原歌單的順序。
// - 同一個 key 在歌單裡只有一條：換音源會撞上已有條目時不換；新加的歌撞上已有條目時不加。

/**
 * 要轉存的集合裡一首能放進歌單的都沒有（比如全是舞臺歌）：不建歌單。`rejected` 是不收的首數。
 */
export class FoliaNothingToSaveError extends Error {
    readonly rejected: number;

    constructor(rejected: number) {
        super('None of the songs can go into a playlist');
        this.name = 'FoliaNothingToSaveError';
        this.rejected = rejected;
    }
}

export interface FoliaTransferCounts {
    /** 換成目標音源來播的條目數。 */
    swapped: number;
    /** 沒換的條目數（沒有目標音源、目標音源沒有對應的、或這首本來就不是能問的來源）。 */
    notSwapped: number;
    /** 傳進來的歌裡重複的（同一首，或換完之後和別的條目是同一首）。 */
    duplicates: number;
    /** 不收的：舞台歌。 */
    rejected: number;
}

export interface FoliaRefreshCounts {
    /** 原歌單裡新出現、加進歌單的。 */
    added: number;
    /** 這次換成目標音源來播的（新加的和原來沒換的都算）。 */
    swapped: number;
    /** 原歌單裡已經沒有、留在歌單裡改算使用者自己的。 */
    detached: number;
    /** 原歌單裡的歌因為和歌單裡已有的條目重複而沒加的。 */
    duplicates: number;
    /** 不收的：舞台歌。 */
    rejected: number;
}

export type FoliaCounterparts = ReadonlyMap<string, SongResult>;

/** 一條條目在原歌單那邊的身份。 */
export const getFoliaEntryOriginKey = (entry: Pick<FoliaPlaylistEntry, 'key' | 'originalKey'>): string => entry.originalKey ?? entry.key;

/** 呼叫方問回來的答案（和 songs 一一對應）整理成「原歌的 key → 對應的那首」。 */
export const toFoliaCounterparts = (
    songs: readonly SongResult[],
    answers: readonly (SongResult | null | undefined)[],
): Map<string, SongResult> => {
    const counterparts = new Map<string, SongResult>();
    songs.forEach((song, index) => {
        const answer = answers[index];
        if (!answer || isStagePlaybackSong(song) || isStagePlaybackSong(answer)) return;
        const key = getPlaybackSongKey(song);
        if (getPlaybackSongKey(answer) !== key && !counterparts.has(key)) counterparts.set(key, answer);
    });
    return counterparts;
};

const originEntry = (song: SongResult, counterpart: SongResult | undefined, addedAt: number): FoliaPlaylistEntry => {
    const originKey = getPlaybackSongKey(song);
    return counterpart
        ? { key: getPlaybackSongKey(counterpart), song: toStoredSongSnapshot(counterpart), addedAt, originalKey: originKey, fromOrigin: true }
        : { key: originKey, song: toStoredSongSnapshot(song), addedAt, fromOrigin: true };
};

/** 轉存：原歌單的歌按原來的順序變成條目，有對應的換成目標音源的那首並記下原來是哪首。 */
export const buildFoliaTransferEntries = (
    songs: readonly SongResult[],
    counterparts: FoliaCounterparts = new Map(),
    now: number = Date.now(),
): { entries: FoliaPlaylistEntry[]; counts: FoliaTransferCounts } => {
    const counts: FoliaTransferCounts = { swapped: 0, notSwapped: 0, duplicates: 0, rejected: 0 };
    const entries: FoliaPlaylistEntry[] = [];
    const playKeys = new Set<string>();
    const originKeys = new Set<string>();
    for (const song of songs) {
        if (isStagePlaybackSong(song)) {
            counts.rejected += 1;
            continue;
        }
        const originKey = getPlaybackSongKey(song);
        if (originKeys.has(originKey)) {
            counts.duplicates += 1;
            continue;
        }
        originKeys.add(originKey);
        const counterpart = counterparts.get(originKey);
        // 換過去會和已有條目是同一首（兩首原歌對應到同一首）：這首不換，照原樣留。
        const swap = counterpart && !playKeys.has(getPlaybackSongKey(counterpart)) ? counterpart : undefined;
        const entry = originEntry(song, swap, now);
        if (playKeys.has(entry.key)) {
            counts.duplicates += 1;
            continue;
        }
        playKeys.add(entry.key);
        entries.push(entry);
        if (swap) counts.swapped += 1;
        else counts.notSwapped += 1;
    }
    return { entries, counts };
};

/** 從原歌單重新整理：見檔案頭的規則。`changed` 為 false 時 entries 就是傳進來的那個陣列。 */
export const refreshFoliaPlaylistEntries = (
    entries: readonly FoliaPlaylistEntry[],
    originSongs: readonly SongResult[],
    counterparts: FoliaCounterparts = new Map(),
    now: number = Date.now(),
): { entries: FoliaPlaylistEntry[]; counts: FoliaRefreshCounts; changed: boolean } => {
    const counts: FoliaRefreshCounts = { added: 0, swapped: 0, detached: 0, duplicates: 0, rejected: 0 };
    const indexByOriginKey = new Map<string, number>();
    const indexByKey = new Map<string, number>();
    entries.forEach((entry, index) => {
        // 跟著原歌單來的條目優先：同一首原歌，使用者又手動加了一條沒換音源的，認原來那條。
        const originKey = getFoliaEntryOriginKey(entry);
        const known = indexByOriginKey.get(originKey);
        if (known === undefined || (entry.fromOrigin && !entries[known].fromOrigin)) indexByOriginKey.set(originKey, index);
        indexByKey.set(entry.key, index);
    });

    // 現在歌單裡用著的 key（換音源、加歌之前都要看會不會撞上）。
    const usedKeys = new Set(entries.map(entry => entry.key));
    // 被原歌單裡的歌認領了的舊條目：舊下標 → 重新整理之後的那一條。
    const claimed = new Map<number, FoliaPlaylistEntry>();
    // 原歌單的順序：認領的舊條目（記下標）和新加的條目。這一次才認下的使用者條目不在裡面（它不挪位置）。
    const ordered: Array<{ index: number } | { entry: FoliaPlaylistEntry }> = [];
    const adopted = new Set<number>();
    const seenOriginKeys = new Set<string>();

    for (const song of originSongs) {
        if (isStagePlaybackSong(song)) {
            counts.rejected += 1;
            continue;
        }
        const originKey = getPlaybackSongKey(song);
        if (seenOriginKeys.has(originKey)) continue;
        seenOriginKeys.add(originKey);
        const counterpart = counterparts.get(originKey);
        const counterpartKey = counterpart ? getPlaybackSongKey(counterpart) : null;

        let index = indexByOriginKey.get(originKey);
        if (index !== undefined && claimed.has(index)) index = undefined;
        // 歌單裡沒有這首原歌，但已經有它在目標音源的那首（使用者自己加的）：就認那一條。
        let viaCounterpart = false;
        if (index === undefined && counterpartKey !== null) {
            const other = indexByKey.get(counterpartKey);
            if (other !== undefined && !claimed.has(other)) {
                index = other;
                viaCounterpart = true;
            }
        }

        if (index !== undefined) {
            const old = entries[index];
            let next = old;
            if (!old.fromOrigin) {
                // 使用者自己加的條目：只認下來，不換音源、不挪位置。
                next = { ...old, ...(viaCounterpart ? { originalKey: originKey } : {}), fromOrigin: true };
                adopted.add(index);
            } else if (counterpart && counterpartKey !== null && old.originalKey === undefined && !usedKeys.has(counterpartKey)) {
                // 還沒換音源、現在能換：換掉，加進歌單的時間不變。
                next = { ...old, key: counterpartKey, song: toStoredSongSnapshot(counterpart), originalKey: originKey, fromOrigin: true };
                usedKeys.delete(old.key);
                usedKeys.add(counterpartKey);
                counts.swapped += 1;
            }
            claimed.set(index, next);
            if (!adopted.has(index)) ordered.push({ index });
            continue;
        }

        const swap = counterpart && counterpartKey !== null && !usedKeys.has(counterpartKey) ? counterpart : undefined;
        const entry = originEntry(song, swap, now);
        if (usedKeys.has(entry.key)) {
            counts.duplicates += 1;
            continue;
        }
        usedKeys.add(entry.key);
        ordered.push({ entry });
        counts.added += 1;
        if (swap) counts.swapped += 1;
    }

    // 認領的舊條目原來佔的位置，按原歌單的順序重新填（新加的也排在這個順序裡）；沒被認領的條目位置不動。
    const queue = ordered.map(item => ('index' in item ? claimed.get(item.index) as FoliaPlaylistEntry : item.entry));
    let cursor = 0;
    const next: FoliaPlaylistEntry[] = entries.map((entry, index) => {
        if (adopted.has(index)) return claimed.get(index) as FoliaPlaylistEntry;
        if (claimed.has(index)) {
            const filled = queue[cursor];
            cursor += 1;
            return filled;
        }
        if (!entry.fromOrigin) return entry;
        // 原歌單裡已經沒有了：留著，改算使用者自己的。
        counts.detached += 1;
        const { fromOrigin: _fromOrigin, ...detached } = entry;
        return detached;
    });
    next.push(...queue.slice(cursor));

    const changed = next.length !== entries.length || next.some((entry, index) => entry !== entries[index]);
    return changed ? { entries: next, counts, changed } : { entries: entries as FoliaPlaylistEntry[], counts, changed };
};

/**
 * 這張歌單的出處是不是還要使用者確認一次才能拿去「從原歌單更新」：出處是讀入的檔案說的（fromFile），而且還沒確認過。
 * 自己轉存來的歌單沒有 fromFile，不用問。
 */
export const foliaOriginNeedsConfirmation = (origin: Pick<FoliaPlaylistOrigin, 'fromFile' | 'confirmedAt'> | null | undefined): boolean => (
    Boolean(origin?.fromFile) && !(typeof origin?.confirmedAt === 'number' && origin.confirmedAt > 0)
);
