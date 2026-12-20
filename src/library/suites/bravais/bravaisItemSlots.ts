import { getBlockReservedMask } from '../../../components/wall/blockReservedSlots';
import { getWrapPeriod } from '../../../components/wall/startTile';
import { getBlockSize, getWallSlot, type WallSlot } from '../../../components/wall/wallSlots';
import { BRAVAIS_METRICS } from './bravaisConstants';
import { layerPeriodCount, type BravaisDisplay } from './bravaisDisplay';

// src/library/suites/bravais/bravaisItemSlots.ts
// 反查：某一項此刻顯示在牆上的哪個 slot（列表面板單擊定位、remove-entry 的翻牌起點、用會話焦點擺初始焦點）。
// 有限拼貼只有一份（rank → slot 直接查）；無限拼貼每個週期都有一份，按 wall/startTile 的迴圈規則倒推：週期內第 p 個位置
// 顯示第 p mod N 項，位置 p = 塊序 × 每塊容量 + 塊內第幾個非保留 slot，再在離給定點最近的那個週期副本里取。純計算，
// 不掃描裁剪範圍，所以離屏很遠的條目（5000 首的歌單）也是常數時間。

const mod = (value: number, size: number) => ((value % size) + size) % size;

/** 塊裡第 `within` 個非保留 slot 的序號（沒有保留位時就是 within）。 */
const nthContentSlot = (column: number, row: number, within: number, reservedPerBlock: number) => {
    if (reservedPerBlock <= 0) return within;
    const mask = getBlockReservedMask(column, row, reservedPerBlock);
    let seen = 0;
    for (let index = 0; index < mask.length; index += 1) {
        if (mask[index]) continue;
        if (seen === within) return index;
        seen += 1;
    }
    return null;
};

/** 離 `near` 最近的那個週期副本里，週期第 `position` 位所在的 slot。 */
const nearestCopy = (
    position: number,
    period: ReturnType<typeof getWrapPeriod>,
    near: { x: number; y: number },
    reservedPerBlock: number,
): WallSlot | null => {
    const block = getBlockSize(BRAVAIS_METRICS);
    const blockIndex = Math.floor(position / period.perBlock);
    const within = position % period.perBlock;
    const baseColumn = blockIndex % period.blocksPerRow;
    const baseRow = Math.floor(blockIndex / period.blocksPerRow);
    // 離 near 最近的週期：先按塊座標取整，再看前後各一個週期（塊裡 slot 的中心與塊中心不同）。
    const columnCycle = Math.round((near.x / block.width - baseColumn - 0.5) / period.blocksPerRow);
    const rowCycle = Math.round((near.y / block.height - baseRow - 0.5) / period.blockRows);
    let best: WallSlot | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
            const column = baseColumn + (columnCycle + dx) * period.blocksPerRow;
            const row = baseRow + (rowCycle + dy) * period.blockRows;
            const slotIndex = nthContentSlot(column, row, within, reservedPerBlock);
            const slot = slotIndex === null ? null : getWallSlot(column, row, slotIndex, BRAVAIS_METRICS);
            if (!slot) continue;
            const distance = (slot.centerX - near.x) ** 2 + (slot.centerY - near.y) ** 2;
            if (distance < bestDistance) {
                bestDistance = distance;
                best = slot;
            }
        }
    }
    return best;
};

/**
 * 無限拼貼上第 `index` 項離 `near` 最近的一份。一個週期裡同一項可能出現不止一次（週期按整塊湊滿），都算候選。
 */
export const findInfiniteItemSlot = ({
    index,
    periodCount,
    wrapOffset,
    near,
    reservedPerBlock = 0,
}: {
    index: number;
    periodCount: number;
    wrapOffset: number;
    near: { x: number; y: number };
    reservedPerBlock?: number;
}): WallSlot | null => {
    if (periodCount <= 0 || index < 0 || index >= periodCount) return null;
    const period = getWrapPeriod(periodCount, reservedPerBlock);
    const total = period.blocksPerRow * period.blockRows * period.perBlock;
    const raw = mod(index - wrapOffset, periodCount);
    let best: WallSlot | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let position = raw; position < total; position += periodCount) {
        const slot = nearestCopy(position, period, near, reservedPerBlock);
        if (!slot) continue;
        const distance = (slot.centerX - near.x) ** 2 + (slot.centerY - near.y) ** 2;
        if (distance < bestDistance) {
            bestDistance = distance;
            best = slot;
        }
    }
    return best;
};

/** 某一項（條目 key）在當前顯示裡離 `near` 最近的 slot；不在這一層、或被過濾掉 / 正在移除時是 null。 */
export const findDisplayItemSlot = (
    display: BravaisDisplay | null,
    itemKey: string,
    near: { x: number; y: number },
): WallSlot | null => {
    if (!display || display.hiddenKeys?.has(itemKey)) return null;
    const index = display.layer.items.findIndex(item => item.key === itemKey);
    if (index < 0) return null;
    if (display.finite) {
        const slot = display.finite.order[index];
        return slot ?? null;
    }
    // 探索形狀：按網格探索牆的反查（離 near 最近的那塊地上的那個座位）。
    if (display.shape.nearestEntry) return display.shape.nearestEntry(index, near);
    return findInfiniteItemSlot({
        index,
        periodCount: layerPeriodCount(display.layer),
        wrapOffset: display.wrapOffset,
        near,
        reservedPerBlock: display.reservedPerBlock,
    });
};
