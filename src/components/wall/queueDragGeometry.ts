// src/components/wall/queueDragGeometry.ts
// 牆面工具佇列浮島（WallToolsQueueIsland）拖拽排序的純幾何：指標位置 → 落點下標、落點兩側的行該讓開多少、
// 指標貼近上下邊緣時的自動滾動速度（以及「從邊緣區裡開始拖時，離開那一區之後才啟用那一側」的抑制）。
// 不 import React，useQueueDragReorder 每一幀調它們，單測直接測。
// 行高是固定的（虛擬列表的每一行一樣高），所以「落點」就是被拖那一行的中線落在第幾個槽裡：
// 其餘行按 queueRowShift 讓開之後，被拖的那首正好佔住這個槽，它也就是 moveQueueSong 的 to（移動完成後的下標）。

/** 浮島裡一行的高度（px）。 */
export const QUEUE_ISLAND_ROW_HEIGHT = 40;
/** 指標在手柄上按下後要移動超過這麼多才算開始拖（px），免得手抖把一次點選當成拖拽。 */
export const QUEUE_DRAG_THRESHOLD_PX = 4;
/** 指標離列表上下邊緣這麼近時開始自動滾動（px）。 */
export const QUEUE_AUTOSCROLL_EDGE_PX = 32;
/** 自動滾動最快每幀這麼多（px），貼到邊緣或越出邊緣時達到。 */
export const QUEUE_AUTOSCROLL_MAX_SPEED = 14;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * 落點下標：被拖那一行的中線在列表內容座標裡的位置（clientY − 列表頂 + scrollTop − 抓取點偏移 + 半行高）
 * 落在第幾個槽。夾在 [0, rowCount − 1]；沒有行時返回 0。
 */
export const resolveDropIndex = ({
    centerY,
    rowHeight = QUEUE_ISLAND_ROW_HEIGHT,
    rowCount,
}: {
    centerY: number;
    rowHeight?: number;
    rowCount: number;
}): number => {
    if (rowCount <= 0 || !Number.isFinite(centerY)) return 0;
    return clamp(Math.floor(centerY / rowHeight), 0, rowCount - 1);
};

/**
 * 拖拽中第 index 行該讓開多少（px）：被拖的那首從 from 去 to，中間的行朝 from 的方向挪一行。
 * 往下拖（from < to）時 (from, to] 上移一行；往上拖時 [to, from) 下移一行；其餘與被拖的那行本身不動。
 * 行元件按 rowProps 裡的 from / to 自己算，所以拖拽中途才掛載的行（自動滾動帶進視口的）也對得上。
 */
export const queueRowShift = (index: number, from: number, to: number, rowHeight = QUEUE_ISLAND_ROW_HEIGHT): number => {
    if (index === from || from === to) return 0;
    if (from < to && index > from && index <= to) return -rowHeight;
    if (to < from && index >= to && index < from) return rowHeight;
    return 0;
};

/** 列表上下邊緣感應區的寬度：預設 edge，列表放不下 edge 兩倍高時按一半高收窄，免得上下兩區重疊。 */
const autoScrollZone = (top: number, bottom: number, edge: number) => Math.min(edge, Math.max(0, (bottom - top) / 2));

/** 自動滾動的一側：上邊緣區或下邊緣區。 */
export type QueueAutoScrollEdge = 'top' | 'bottom';

/** 指標此刻落在哪一側的邊緣感應區裡（越出列表也算那一側），都不在時 null。 */
export const autoScrollEdgeAt = ({
    pointerY,
    top,
    bottom,
    edge = QUEUE_AUTOSCROLL_EDGE_PX,
}: {
    pointerY: number;
    top: number;
    bottom: number;
    edge?: number;
}): QueueAutoScrollEdge | null => {
    const zone = autoScrollZone(top, bottom, edge);
    if (zone <= 0) return null;
    if (pointerY < top + zone) return 'top';
    if (pointerY > bottom - zone) return 'bottom';
    return null;
};

/**
 * 自動滾動速度（px / 幀，負數往上）：指標進入上 / 下邊緣 edge 以內時按深入程度線性加速，貼邊或越出時最快。
 * 列表放不下 edge 兩倍高時邊緣區按一半高收窄，免得上下兩區重疊。
 */
export const autoScrollVelocity = ({
    pointerY,
    top,
    bottom,
    edge = QUEUE_AUTOSCROLL_EDGE_PX,
    maxSpeed = QUEUE_AUTOSCROLL_MAX_SPEED,
}: {
    pointerY: number;
    top: number;
    bottom: number;
    edge?: number;
    maxSpeed?: number;
}): number => {
    const zone = autoScrollZone(top, bottom, edge);
    if (zone <= 0) return 0;
    if (pointerY < top + zone) {
        const depth = clamp((top + zone - pointerY) / zone, 0, 1);
        return -maxSpeed * depth;
    }
    if (pointerY > bottom - zone) {
        const depth = clamp((pointerY - (bottom - zone)) / zone, 0, 1);
        return maxSpeed * depth;
    }
    return 0;
};

/**
 * 帶「起點抑制」的自動滾動：拖拽是在某一側的邊緣感應區裡開始的（按住最上 / 最下一行的手柄），那一側先不滾——
 * 否則剛越過拖拽閾值列表就自己滾走；指標離開那一區之後抑制解除，再回到那一側邊緣才照常滾。另一側不受影響。
 * suppressedEdge 是此刻被抑制的一側（開始時取 autoScrollEdgeAt(起點)），返回這一幀的速度與更新後的抑制側。
 */
export const resolveAutoScroll = ({
    pointerY,
    top,
    bottom,
    suppressedEdge,
    edge = QUEUE_AUTOSCROLL_EDGE_PX,
    maxSpeed = QUEUE_AUTOSCROLL_MAX_SPEED,
}: {
    pointerY: number;
    top: number;
    bottom: number;
    suppressedEdge: QueueAutoScrollEdge | null;
    edge?: number;
    maxSpeed?: number;
}): { velocity: number; suppressedEdge: QueueAutoScrollEdge | null } => {
    if (suppressedEdge !== null && autoScrollEdgeAt({ pointerY, top, bottom, edge }) === suppressedEdge) {
        return { velocity: 0, suppressedEdge };
    }
    return { velocity: autoScrollVelocity({ pointerY, top, bottom, edge, maxSpeed }), suppressedEdge: null };
};
