import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/basics/signIn.geometry.ts
// signIn.surface.tsx 畫的那張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄：
// 兩邊各寫一遍百分比必然走散，高亮框就會落在畫出來的元素旁邊。

/**
 * 沒有人登入時的主頁，座標系是整頁（按 1440 × 900 量的）。
 *
 * 中間是一句標題、兩行提示和「登入」按鈕；右下角那一枚一直都在。登入視窗寬 772、高 420，居中。
 * 按鈕和右下角那一枚比真的畫大了兩成：照原樣縮排這張圖裡，它們只剩二三十畫素，看不出是什麼。
 */
export const SIGN_IN_GEOMETRY = {
    title: { left: 0.42, top: 0.415, width: 0.16, height: 0.03 },
    prompt: { left: 0.39, top: 0.46, width: 0.22, height: 0.04 },
    homeButton: { left: 0.442, top: 0.526, width: 0.116, height: 0.064 },
    pill: { right: 0.017, bottom: 0.027, width: 0.088, height: 0.07 },
    window: { left: 0.232, top: 0.267, width: 0.536, height: 0.467 },
} satisfies Record<string, PonderRelativeRect>;

/**
 * 登入窗口裡的幾塊，座標系是視窗。
 *
 * 左邊一列是全部平臺；右邊頂上是「登入到 平臺」和關閉，下面左邊那一塊畫（二維碼，或者賬號的頭像），
 * 它右邊是標題、一句說明和操作；登入途中右下角有一串步驟標記。
 */
export const SIGN_IN_WINDOW = {
    column: { left: 0, top: 0, width: 0.275, height: 1 },
    title: { left: 0.306, top: 0.045, width: 0.24, height: 0.062 },
    close: { right: 0.03, top: 0.052, width: 0.026, square: true },
    tile: { left: 0.306, top: 0.31, width: 0.259, square: true },
    message: { left: 0.596, top: 0.33, right: 0.031, height: 0.2 },
    steps: { right: 0.031, top: 0.72, width: 0.172, height: 0.068 },
    /** 賬號那一幅：頭像那一塊和它右邊的名字，合起來是「這個平臺的賬號」。 */
    account: { left: 0.306, top: 0.31, right: 0.031, height: 0.476 },
    actions: { left: 0.596, top: 0.71, width: 0.262, height: 0.077 },
} satisfies Record<string, PonderRelativeRect>;

/** 那一列裡一共畫幾行。 */
export const SIGN_IN_ROW_COUNT = 6;

/** 那一列裡的第幾行（從 0 數），座標系是視窗。一行高 36，行與行挨著。 */
export const signInRowRect = (index: number): PonderRelativeRect => (
    { left: 0.0104, top: 0.019 + index * 0.0857, width: 0.254, height: 0.0857 }
);

/** 已經登入的那一行畫在第幾行：它的右端有頭像，賬號那一章點的就是它。 */
export const SIGN_IN_SIGNED_IN_ROW = 1;
