import { pickAdjacentRect, type WallDirection, type WallRect } from '../../../components/wall/wallNavigation';
import type { WallSlot } from '../../../components/wall/wallSlots';
import { BRAVAIS_METRICS } from './bravaisConstants';
import { BRAVAIS_BLOCK_SHAPE, type BravaisWallShape } from './bravaisWallShape';

// src/library/suites/bravais/bravaisNavigation.ts
// 方向鍵在 bravais 牆上走到哪一張（純計算）：打分複用 wall 的 pickAdjacentRect（與 Lattice 的
// findAdjacentInstance 同一套），候選是周圍塊裡有內容的 slot，矩形用聚焦讓位後的實際矩形。bravais 的塊場按絕對塊座標
// 取模板（不按 Lattice 的迴圈 cell），所以候選在這裡按塊座標列，而不是借 Lattice 的幾何。
// 周圍一圈塊裡找不到（有限牆的空畫框，B7）時再向外擴，最多三圈（原型）。

export const findAdjacentSlot = (
    from: WallSlot,
    direction: WallDirection,
    {
        drawn = slot => slot,
        hasContent,
        shape = BRAVAIS_BLOCK_SHAPE,
    }: {
        /** slot 此刻畫在哪（聚焦卡所在的塊已讓位）。 */
        drawn?: (slot: WallSlot) => WallRect;
        hasContent: (slot: WallSlot) => boolean;
        /** 牆的形狀：塊按它取（探索形狀的地是座位與標題）。 */
        shape?: BravaisWallShape;
    },
): WallSlot | null => {
    const source = drawn(from);
    for (let radius = 1; radius <= 3; radius += 1) {
        const candidates: Array<{ value: WallSlot; rect: WallRect }> = [];
        for (let row = from.row - radius; row <= from.row + radius; row += 1) {
            for (let column = from.column - radius; column <= from.column + radius; column += 1) {
                for (const slot of shape.blockSlots(column, row)) {
                    if (slot.key === from.key || !hasContent(slot)) continue;
                    candidates.push({ value: slot, rect: drawn(slot) });
                }
            }
        }
        const next = pickAdjacentRect(source, candidates, direction, BRAVAIS_METRICS);
        if (next) return next;
    }
    return null;
};
