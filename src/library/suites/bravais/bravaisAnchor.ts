import type { SeamAxis } from '../../../components/wall/seamPlan';
import type { WallViewCenter } from '../../../components/wall/wallView';

// src/library/suites/bravais/bravaisAnchor.ts
// 縫的錨點（純資料）：豎的縫開在塊邊界上（世界 x），資訊條橫向時橫的縫開在塊行邊界上（世界 y），兩者至多一個不是 null。
// 幀狀態裡是 anchorX / anchorY 兩個欄位，這裡給它們一個合在一起的寫法和幾個常用的讀法（方向、離縫最近的那個世界點）。

export type BravaisAnchor = { x: number | null; y: number | null };

export const NO_ANCHOR: BravaisAnchor = Object.freeze({ x: null, y: null });

/** 豎的縫的錨點。 */
export const columnAnchor = (x: number | null): BravaisAnchor => (x === null ? NO_ANCHOR : { x, y: null });

/** 橫的縫的錨點。 */
export const rowAnchor = (y: number | null): BravaisAnchor => (y === null ? NO_ANCHOR : { x: null, y });

/** 錨點在哪個方向上；沒有錨點時為 null。 */
export const anchorAxis = (anchor: BravaisAnchor): SeamAxis | null => {
    if (anchor.y !== null) return 'y';
    if (anchor.x !== null) return 'x';
    return null;
};

/** 幀狀態（或佈局記憶）裡的錨點。 */
export const anchorOf = (state: { anchorX: number | null; anchorY?: number | null }): BravaisAnchor => (
    state.anchorY !== undefined && state.anchorY !== null ? rowAnchor(state.anchorY) : columnAnchor(state.anchorX)
);

export const isSameAnchor = (first: BravaisAnchor, second: BravaisAnchor) => first.x === second.x && first.y === second.y;

/** 「縫在哪」的世界點：豎的縫取錨點 x、相機 y，橫的縫取相機 x、錨點 y，沒有縫時是相機。離縫最近、從縫翻牌都按它。 */
export const seamPointOf = (state: { anchorX: number | null; anchorY?: number | null; center: WallViewCenter }) => ({
    x: state.anchorX ?? state.center.x,
    y: state.anchorY ?? state.center.y,
});

/** 可見範圍（getViewWorldBounds）按縫放寬的那一項：豎的縫放寬左右，橫的縫放寬上下。 */
export const seamBoundsOf = (state: { anchorY?: number | null; openWidth: number }) => (
    state.anchorY !== undefined && state.anchorY !== null ? { seamHeight: state.openWidth } : { seamWidth: state.openWidth }
);
