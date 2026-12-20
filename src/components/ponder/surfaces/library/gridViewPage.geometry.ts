import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/library/gridViewPage.geometry.ts
// gridViewPage.surface.tsx 畫的那幾張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/** GridView 的卡片陣列：六列錯行，座標系是 cards。 */
export const GRID_VIEW_CARD_COLUMNS = 6;
export const GRID_VIEW_CARD_COUNT = 17;
export const GRID_VIEW_FOCUSED_CARD = 8;

/**
 * 按序號算出一張卡在 cards 裡的位置。錨點和介面都走它，錯行偏移只寫一遍。
 *
 * 列距、卡寬和錯行量三個數要滿足 5×列距 + 卡寬 + 錯行量 ≤ 1：不滿足的話，錯行的那幾排
 * 最後一張會整塊長到 cards 之外 —— 螢幕上就是一張卡莫名其妙地比別的排凸出去一截。
 * 整排再按剩下的空隙左右居中，錯行的一半往右、另一半往左。
 */
const GRID_VIEW_CARD_PITCH = 0.15;
const GRID_VIEW_CARD_WIDTH = 0.13;
const GRID_VIEW_CARD_STAGGER = 0.075;
const GRID_VIEW_CARD_INSET = (
    1 - ((GRID_VIEW_CARD_COLUMNS - 1) * GRID_VIEW_CARD_PITCH + GRID_VIEW_CARD_WIDTH + GRID_VIEW_CARD_STAGGER)
) / 2;

export const gridViewCardRect = (index: number): PonderRelativeRect => {
    const column = index % GRID_VIEW_CARD_COLUMNS;
    const row = Math.floor(index / GRID_VIEW_CARD_COLUMNS);
    return {
        left: GRID_VIEW_CARD_INSET + column * GRID_VIEW_CARD_PITCH + (row % 2 ? GRID_VIEW_CARD_STAGGER : 0),
        top: row * 0.34,
        width: GRID_VIEW_CARD_WIDTH,
        height: 0.26,
    };
};

export const GRID_VIEW_GEOMETRY = {
    back: { left: 0.03, top: 0.04, width: 0.06, square: true },
    title: { left: 0.33, top: 0.04, width: 0.34, height: 0.10 },
    cards: { left: 0.07, right: 0.07, top: 0.17, bottom: 0.08 },
    /** 相對 cards。 */
    card: gridViewCardRect(GRID_VIEW_FOCUSED_CARD),
    info: { left: 0.04, top: 0.16, bottom: 0.07, width: 0.34 },
    filter: { left: 0.22, right: 0.22, top: 0.08, height: 0.11 },
} satisfies Record<string, PonderRelativeRect>;
