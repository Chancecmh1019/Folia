import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/library/gridView.geometry.ts
// gridView.surface.tsx 畫的那幾張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/**
 * 海報牆右下角那顆操作按鈕，座標系是 page。
 *
 * 它和播放頁那顆側邊手柄是同一個手勢（都走 SlideActionButton 或它的同形實現），
 * 所以畫法也照那邊：按鈕貼右下角，背後一條向左的滑軌畫成虛線 —— 它在那裡，只是沒顯出來。
 */
export const GRID_ACTION_BUTTON_GEOMETRY = {
    shelf: { left: 0.06, right: 0.06, top: 0.12, bottom: 0.26 },
    button: { right: 0.05, bottom: 0.07, width: 0.07, square: true },
    track: { right: 0.05, bottom: 0.07, width: 0.32, height: 0.135 },
    /** 滑軌左端那枚圖示要停在軌道**裡**：right 比軌道左沿再往裡收一點點。 */
    trackEnd: { right: 0.31, bottom: 0.082, width: 0.055, square: true },
    listPanel: { right: 0.04, top: 0.08, width: 0.30, bottom: 0.06 },
    filterBar: { left: 0.22, right: 0.22, top: 0.06, height: 0.10 },
} satisfies Record<string, PonderRelativeRect>;

/**
 * 集合頁那片網格里的卡片，座標系是 page。
 *
 * 編輯模式和「手動匹配歌曲資訊」共用這一張：兩件事講的都是同一張卡上按鈕的增減，
 * 各畫一份只會讓兩邊的卡長得不一樣。
 */
export const GRID_VIEW_CARDS_GEOMETRY = {
    cards: { left: 0.06, right: 0.06, top: 0.16, bottom: 0.16 },
    /** 相對 cards：中間那張。 */
    card: { left: 0.36, top: 0, width: 0.28, height: 1 },
    /** 以下都相對 card。 */
    title: { left: 0.08, right: 0.20, bottom: 0.30, height: 0.07 },
    pencil: { right: 0.06, bottom: 0.295, width: 0.12, square: true },
    actions: { left: 0.12, right: 0.12, bottom: 0.07, height: 0.14 },
    removeBadge: { right: 0.04, top: 0.04, width: 0.14, square: true },
} satisfies Record<string, PonderRelativeRect>;

/**
 * 資訊面板底部那一列來源專屬動作，座標系是那一列自身。
 *
 * 最後一顆是刪除，紅的。它和上面幾顆長得一樣只差顏色，這正是要單獨講的理由。
 */
export const LOCAL_FOLDER_ACTIONS_GEOMETRY = {
    playAll: { left: 0.04, right: 0.04, top: 0.04, height: 0.15 },
    addQueue: { left: 0.04, right: 0.04, top: 0.22, height: 0.15 },
    reimport: { left: 0.04, right: 0.04, top: 0.40, height: 0.15 },
    organize: { left: 0.04, right: 0.04, top: 0.58, height: 0.15 },
    remove: { left: 0.04, right: 0.04, top: 0.76, height: 0.15 },
} satisfies Record<string, PonderRelativeRect>;

/** 曲目列表側板，座標系是那塊面板。排序那兩顆只在本地資料夾裡出現。 */
export const LOCAL_TRACK_LIST_GEOMETRY = {
    header: { left: 0.04, right: 0.04, top: 0.03, height: 0.09 },
    direction: { left: 0.05, top: 0.035, width: 0.085, square: true },
    sortMenu: { right: 0.05, top: 0.035, width: 0.085, square: true },
    rows: { left: 0.04, right: 0.04, top: 0.15, bottom: 0.03 },
    menu: { right: 0.05, top: 0.14, width: 0.52, height: 0.34 },
} satisfies Record<string, PonderRelativeRect>;
