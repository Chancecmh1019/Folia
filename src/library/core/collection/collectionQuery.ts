import type { SongResult } from '../../../types';

// src/library/core/collection/collectionQuery.ts
// 集合內篩選：一首歌參與匹配的文本，以及按 query 選出命中的下標。
//
// 匹配文本必須與 GridView 原先對網格項做的那一遍逐字等價（單測裡有逐字複製的舊實現做對拍）：
// 歌名 + 別名 + 譯名、歌手（逗號拼一次、空格拼一次）、專輯名。網格項的 name 是 ReactNode，
// 原實現裡那一項從來不參與匹配，這裡也不加。

/** 一首歌參與篩選的文本（已轉小寫）。 */
export const getTrackSearchText = (track: SongResult): string => {
    const titleText = [
        track.name,
        track.aliases?.join(' '),
        track.translatedNames?.join(' '),
    ].filter(Boolean).join(' ');
    const artistNames = track.artists?.map(artist => artist.name);
    return [
        titleText,
        artistNames?.join(', '),
        track.album?.name,
        artistNames?.join(' '),
    ]
        .filter(value => value !== undefined && value !== null)
        .join(' ')
        .toLowerCase();
};

export const normalizeTrackQuery = (query: string): string => query.trim().toLowerCase();

/**
 * 命中 query 的下標（保持原順序）。query 為空時返回 null，表示「沒有篩選」，
 * 與「篩選後一首都沒有」（空陣列）區分開。
 */
export const matchTrackIndexes = (tracks: readonly SongResult[], query: string): number[] | null => {
    const needle = normalizeTrackQuery(query);
    if (!needle) return null;
    const matches: number[] = [];
    tracks.forEach((track, index) => {
        if (getTrackSearchText(track).includes(needle)) {
            matches.push(index);
        }
    });
    return matches;
};
