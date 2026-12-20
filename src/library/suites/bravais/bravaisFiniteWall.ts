import {
    getFiniteCameraRange,
    getRankedContentBounds,
    planFiniteWall,
    type WallCameraRange,
} from '../../../components/wall/finiteWall';
import type { WallView, WallViewCenter } from '../../../components/wall/wallView';
import type { WallSlot } from '../../../components/wall/wallSlots';
import { BRAVAIS_METRICS } from './bravaisConstants';

// src/library/suites/bravais/bravaisFiniteWall.ts
// 雙模式裡的有限拼貼（設計稿 §4「歌單 / 歌手頁的雙模式」）：過濾時退化為以縫為中心的有限拼貼，嚴格 rank（rank i 永遠
// 在第 i 個 slot），不重複，剩下的 slot 是牆面。世界與 rank 順序只在進入有限態、縫換了位置（orderStale）或條目數
// 超出容量時規劃一次（B5：用層的全量條目數規劃，過濾只改有內容的 rank 數），所以逐字收窄時翻動的只是內容變了的 slot。
// 相機鉗制在有內容的部分（帶彈性回彈，裝得下一屏時鎖定）。純計算。

export type BravaisFiniteState = {
    /** 規劃時縫錨點的世界 x 與相機 y（橫的縫是相機 x 與錨點 y）：rank 的原點。 */
    origin: { x: number; y: number };
    /** 規劃時縫的方向（原點的哪一個分量是錨點）。 */
    axis: 'x' | 'y';
    capacity: number;
    /** B6b③：規劃時跳過的每塊結構窗數（部分透明檔的 k，其餘為 0）；rank 順序不含這些窗位。 */
    reservedPerBlock: number;
    order: readonly WallSlot[];
    rankOfSlot: ReadonlyMap<string, number>;
};

/**
 * 以縫為中心規劃有限拼貼：`count` 是層的全量條目數（過濾前），世界至少鋪滿當前視口。`reservedPerBlock` 是部分透明檔
 * 每塊的結構窗數（B6b③）：rank i → 第 i 個非窗 slot，容量相應變小；須與顯示的 `reservedPerBlock` 一致。
 */
export const planBravaisFinite = ({
    count,
    anchorX,
    anchorY = null,
    center,
    view,
    reservedPerBlock = 0,
}: {
    count: number;
    anchorX: number | null;
    /** 橫的縫的錨點（這時 anchorX 是 null）。 */
    anchorY?: number | null;
    center: WallViewCenter;
    view: WallView;
    reservedPerBlock?: number;
}): BravaisFiniteState => {
    const origin = { x: anchorX ?? center.x, y: anchorY ?? center.y };
    const plan = planFiniteWall({ itemCount: count, metrics: BRAVAIS_METRICS, view, origin, viewCenter: center, reservedPerBlock });
    const axis = anchorY !== null ? 'y' : 'x';
    return { origin, axis, capacity: plan.capacity, reservedPerBlock, order: plan.order, rankOfSlot: plan.rankOfSlot };
};

/**
 * 還能不能沿用上一次的規劃：縫換了塊邊界（orderStale，設計稿 §5「在當前視口另開一道縫」）、條目數超出了容量時重新規劃；
 * 只是過濾詞變了（N 變了）就沿用，嚴格 rank 的位置因此不變。透光換檔 / 換窗數（每塊窗數變了）也重新規劃。
 */
export const canReuseFinitePlan = (
    previous: BravaisFiniteState | null | undefined,
    { anchorX, anchorY = null, count, reservedPerBlock = 0 }: { anchorX: number | null; anchorY?: number | null; count: number; reservedPerBlock?: number },
): previous is BravaisFiniteState => Boolean(
    previous
    && (anchorY !== null
        ? previous.axis === 'y' && previous.origin.y === anchorY
        : previous.axis === 'x' && anchorX !== null && previous.origin.x === anchorX)
    && previous.reservedPerBlock === reservedPerBlock
    && count <= previous.capacity,
);

/** 這個 slot 在有限拼貼裡的 rank；不在世界裡就是 null（牆面）。 */
export const resolveFiniteRank = (finite: BravaisFiniteState, slot: Pick<WallSlot, 'key'>): number | null => (
    finite.rankOfSlot.get(slot.key) ?? null
);

/** 有限態的相機可行範圍：內容外框（前 itemCount 個 rank）減去縫兩側的屏寬（橫的縫是上下的屏高），裝得下時鎖到錨點。 */
export const resolveFiniteCameraRange = ({
    finite,
    itemCount,
    view,
    seamWidth,
    seam,
}: {
    finite: BravaisFiniteState;
    itemCount: number;
    view: WallView;
    seamWidth: number;
    /** 規劃之後縫換了方向（同一層沿用規劃）：按此刻的方向與縫的世界點算；預設按規劃時的。 */
    seam?: { axis: 'x' | 'y'; anchor: { x: number; y: number } };
}): WallCameraRange => getFiniteCameraRange({
    contentBounds: getRankedContentBounds(finite.order as WallSlot[], itemCount),
    anchor: seam?.anchor ?? finite.origin,
    view,
    seamWidth,
    seamAxis: seam?.axis ?? finite.axis,
});

/** 拖動時的彈性：超出範圍的部分按阻尼縮短（絕對位置的對映，不累積誤差）。 */
export const rubberBand = (value: number, min: number, max: number, resistance = 0.35) => {
    if (value < min) return min - (min - value) * resistance;
    if (value > max) return max + (value - max) * resistance;
    return value;
};
