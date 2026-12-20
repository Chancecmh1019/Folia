import type { Timeline } from 'animejs';

// src/components/ponder/ponderTimelineSeek.ts
// 把課程時間線撥到某個時間。只引 animejs 的型別，庫本身仍然只由 usePonderTimeline 帶進來。

/**
 * 把時間線撥到 atMs，不觸發回撥；撥完的畫面和從頭播到 atMs 一樣。
 *
 * 往回撥要先回到開頭再撥過去。anime.js 往回走時跳過已經播完的那幾段，而同一個屬性上排在
 * 後面、自己帶著起始值的那一段，在它開始之前也不寫值 —— 這個屬性就沒人寫，留著撥之前的樣子
 * （聚焦框還停在後一個目標上或者不見了、名字標籤沒有、游標在後一步的落點）。
 * 回到開頭時每個屬性的第一段會寫下起始值，再往後撥就是按順序各寫一遍。
 */
export const seekPonderTimeline = (timeline: Timeline, atMs: number): void => {
    if (atMs < timeline.iterationCurrentTime) {
        timeline.seek(0, true);
    }
    timeline.seek(atMs, true);
};
