import type { BravaisItem } from './bravaisLayer';

// src/library/suites/bravais/bravaisTileForm.ts
// 磁貼按種類換的「樣子」（設計稿 §7.7）：牆上歌曲 / 專輯 / 歌單 / 歌手混排時，只靠左上角的小型別標籤分不清，
// 所以集合在右下邊緣露出一疊錯開的頁邊（疊頁邊）、標籤帶曲目數，歌手換雙色調人像，歌曲保持滿版海報。
// 判定只看條目的種類與「點了是否直接播放」，不看顯示文字。
// 2026-10-09（使用者實測）：左側 18px 的書脊多了破壞整體美觀，換成不佔內容面積的疊頁邊；曲目數並進型別標籤。

/** poster = 滿版海報（歌曲、私人 FM）；stack = 集合（會開啟成一張曲目表，疊頁邊）；portrait = 雙色調人像（歌手）。 */
export type BravaisTileForm = 'poster' | 'stack' | 'portrait';

/**
 * 條目畫成哪種樣子：
 * - 專輯、歌單、資料夾、每日推薦（feed 裡不直接播放的那張）：開啟是一張有限的曲目表，是集合（疊頁邊）；
 * - 私人 FM（feed、direct）：點了直接播放的電臺流，不是集合，保持海報；
 * - 歌手：雙色調人像；歌曲：海報。
 * 疊頁邊畫不畫還要看設定（useLibraryWallLookStore 的 collectionStackEdges）；關掉時集合仍是 stack，只是不畫頁邊。
 */
export const resolveBravaisTileForm = (item: Pick<BravaisItem, 'kind' | 'direct'>): BravaisTileForm => {
    switch (item.kind) {
        case 'artist': return 'portrait';
        case 'album':
        case 'playlist':
        case 'folder':
        case 'tag': return 'stack';
        case 'feed': return item.direct ? 'poster' : 'stack';
        default: return 'poster';
    }
};

/** 集合的曲目數：只有集合、曲目數已知（正整數）時才有。 */
export const resolveCollectionTrackCount = (form: BravaisTileForm, trackCount: number | undefined): number | undefined => (
    form === 'stack' && typeof trackCount === 'number' && Number.isFinite(trackCount) && trackCount > 0
        ? Math.floor(trackCount)
        : undefined
);

/**
 * 型別標籤帶曲目數：「歌單 · 124」「Album · 12」。中點兩側各一個空格，與副標題的分隔一致，三種語言都自然；
 * 曲目數未知時只寫型別。
 */
export const formatCollectionBadge = (kindLabel: string, trackCount: number | undefined): string => (
    trackCount === undefined ? kindLabel : `${kindLabel} · ${trackCount}`
);
