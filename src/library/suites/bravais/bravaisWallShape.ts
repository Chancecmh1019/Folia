import type { BlockSlot } from '../../../components/wall/blockTemplates';
import { getPitch, overlaps, type Bounds } from '../../../components/wall/layout';
import { nearestSeamBoundaryX, nearestSeamBoundaryY } from '../../../components/wall/seamPlan';
import {
    getBlockSize,
    getBlockSlots,
    getWallSlot,
    layoutFocusedBlock,
    parseWallSlotKey,
    wallSlotKey,
    type WallSlot,
} from '../../../components/wall/wallSlots';
import { buildStrip, createExploreLayout, lotIndexAt, type Lot } from '../../../components/app/lattice/exploreLayout';
import { cutGrownLot } from '../../../components/app/lattice/lotSeats';
import { LOT_COLS, LOT_ROWS } from '../../../components/app/lattice/lotTables';
import type { WallSection } from '../../../components/app/lattice/wallLayout';
import { BRAVAIS_METRICS } from './bravaisConstants';
import type { BravaisItem } from './bravaisLayer';

// src/library/suites/bravais/bravaisWallShape.ts
// 牆的形狀（純計算）：塊場怎麼切成 slot。一層牆只有一種形狀，顯示（BravaisDisplay.shape）帶著它，stage 裡凡是按塊找 slot
// 的地方（裁剪、鍵盤走位、聚焦讓位、反查、底板、縫的塊邊界）都問它，不再直接問 wall 的塊模板。
// - 塊（blocks）：wall 引擎的 12 × 8 塊、每塊 12 個模板 slot，塊與塊只隔一道 GAP。集合、歌手頁與首頁的卡片頁籤都是它。
// - 探索（explore）：網格探索拼貼的排法（lattice/exploreLayout）原樣搬上來——一個 section 一塊地（lot），地上是標題
//   與 1–13 個座位（lotSeats），地與地之間多半格的街；塊 (column, row) 放第 lotIndexAt(column − 原點列, row − 原點行)
//   塊地，所以原點那一塊是第一個 section，往下按頁面順序，每一列是同一條地帶錯開 stride 塊地。座位 i 是 slot i，標題是
//   最後一個 slot（座位數那個序號）。原點是起點 slot 所在的塊（一般是離縫最近的那塊）。
// 形狀只決定 slot 在哪、顯示第幾項；翻牌、波次與入場都按 slot key 走，換形狀時由 useBravaisDisplay 先在舊形狀上整牆
// 出場、再在新形狀上整牆入場（磁貼按塊的矩形套 blockKey 重新掛載，不會在原地跳）；探索頁的 section 補到時
// （isGrownExploreShape）原地重排，只有換了地的塊重新掛載落回。

type SlotAddress = { column: number; row: number; slotIndex: number };
type Point = { x: number; y: number };

export type BravaisWallShape = {
    /** 形狀的身份：變了就是另一套 slot 矩形（磁貼按它重新掛載）。 */
    id: string;
    kind: 'blocks' | 'explore';
    /** 相鄰兩塊左上角的距離（探索形狀含街）。 */
    blockSize: { width: number; height: number };
    blockSlots: (column: number, row: number) => WallSlot[];
    slotAt: (column: number, row: number, slotIndex: number) => WallSlot | null;
    /** 聚焦卡展開時這一塊的新矩形（slot 序號不變）；不能展開時為 null。 */
    grownBlock: (column: number, row: number, slotIndex: number) => WallSlot[] | null;
    /** 這個 slot 顯示第幾項；null 的形狀（塊）按 wall/startTile 的迴圈規則算。 */
    entryAt: ((slot: SlotAddress) => number | null) | null;
    /** 這個 slot 是不是 section 標題（給出它是第幾個 section）。 */
    headingAt: (slot: SlotAddress) => number | null;
    /** 第 index 項離 near 最近的那一份；null 的形狀（塊）按迴圈規則倒推（bravaisItemSlots）。 */
    nearestEntry: ((index: number, near: Point) => WallSlot | null) | null;
    /** 一個世界點所在的塊裡當起點的 slot key（換形狀時起點從舊形狀搬過來）。 */
    startKeyAt: (point: Point) => string;
    /** 這一塊的矩形套是哪一份（磁貼按它掛載：兩個形狀在同一塊上給同一個值，這塊的 slot 矩形就一樣）。 */
    blockKey: (column: number, row: number) => string;
    /** 探索形狀的原點與地帶（每塊地的 section、分段、座位數與條目）；塊是 null。 */
    strip: { origin: { column: number; row: number }; lots: readonly string[] } | null;
};

const PITCH = getPitch(BRAVAIS_METRICS);
const BLOCK_SIZE = getBlockSize(BRAVAIS_METRICS);
const blockOf = (point: Point, size: { width: number; height: number }) => ({
    column: Math.floor(point.x / size.width),
    row: Math.floor(point.y / size.height),
});

const nearestIn = (slots: readonly WallSlot[], point: Point) => {
    let best: WallSlot | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const slot of slots) {
        const distance = (slot.centerX - point.x) ** 2 + (slot.centerY - point.y) ** 2;
        if (distance < bestDistance) {
            bestDistance = distance;
            best = slot;
        }
    }
    return best;
};

export const BRAVAIS_BLOCK_SHAPE: BravaisWallShape = {
    id: 'blocks',
    kind: 'blocks',
    blockSize: BLOCK_SIZE,
    blockSlots: (column, row) => getBlockSlots(column, row, BRAVAIS_METRICS),
    slotAt: (column, row, slotIndex) => getWallSlot(column, row, slotIndex, BRAVAIS_METRICS),
    grownBlock: (column, row, slotIndex) => layoutFocusedBlock(column, row, slotIndex, BRAVAIS_METRICS),
    entryAt: null,
    headingAt: () => null,
    nearestEntry: null,
    startKeyAt: (point) => {
        const { column, row } = blockOf(point, BLOCK_SIZE);
        return nearestIn(getBlockSlots(column, row, BRAVAIS_METRICS), point)?.key ?? wallSlotKey(column, row, 0);
    },
    blockKey: () => 'blocks',
    strip: null,
};

/** 探索形狀的塊距：一塊地加半格的街（與 exploreLayout 的 pitchX / pitchY 相同）。 */
export const EXPLORE_BLOCK_SIZE = {
    width: LOT_COLS * PITCH + BRAVAIS_METRICS.cellSize / 2,
    height: LOT_ROWS * PITCH + BRAVAIS_METRICS.cellSize / 2,
};

const toSlot = (column: number, row: number, slotIndex: number, rect: BlockSlot): WallSlot => {
    const x = column * EXPLORE_BLOCK_SIZE.width + rect.x * PITCH;
    const y = row * EXPLORE_BLOCK_SIZE.height + rect.y * PITCH;
    const width = rect.cols * PITCH - BRAVAIS_METRICS.gap;
    const height = rect.rows * PITCH - BRAVAIS_METRICS.gap;
    return {
        key: wallSlotKey(column, row, slotIndex),
        column,
        row,
        slotIndex,
        x,
        y,
        width,
        height,
        centerX: x + width / 2,
        centerY: y + height / 2,
        area: rect.cols * rect.rows,
    };
};

/** 一塊地的矩形：座位按序號，標題排在最後。 */
const lotRects = (lot: Lot, seats: readonly BlockSlot[] = lot.seats) => [...seats, lot.heading];

export const createExploreShape = (sections: readonly WallSection[], origin: { column: number; row: number }): BravaisWallShape => {
    const standing = sections.filter(section => section.entries.length > 0);
    const lots = buildStrip(standing);
    // 反查第幾項離哪最近：沿用網格探索牆的 nearest（它的塊地座標 = 這裡的塊座標減去原點）。
    const layout = createExploreLayout(standing, BRAVAIS_METRICS);
    const lotAt = (column: number, row: number) => lots[lotIndexAt(column - origin.column, row - origin.row, lots.length)];
    const slotAt = (column: number, row: number, slotIndex: number) => {
        const rect = lotRects(lotAt(column, row))[slotIndex];
        return rect ? toSlot(column, row, slotIndex, rect) : null;
    };
    // 一塊地的矩形只由 section（定映象）、分段與座位數決定。
    const lotKey = (lot: Lot) => `${standing[lot.section].key}/${lot.part}/${lot.seats.length}`;
    return {
        id: `explore:${origin.column},${origin.row}:${lots.map(lot => `${standing[lot.section].key}/${lot.seats.length}`).join('|')}`,
        kind: 'explore',
        blockSize: EXPLORE_BLOCK_SIZE,
        blockSlots: (column, row) => lotRects(lotAt(column, row)).map((rect, index) => toSlot(column, row, index, rect)),
        slotAt,
        grownBlock: (column, row, slotIndex) => {
            const lot = lotAt(column, row);
            if (slotIndex < 0 || slotIndex >= lot.seats.length) return null;
            const grown = cutGrownLot(lot.seats.length, lot.mirrors, slotIndex);
            return lotRects(lot, grown).map((rect, index) => toSlot(column, row, index, rect));
        },
        entryAt: slot => lotAt(slot.column, slot.row).tiles[slot.slotIndex] ?? null,
        headingAt: (slot) => {
            const lot = lotAt(slot.column, slot.row);
            return slot.slotIndex === lot.seats.length ? lot.section : null;
        },
        nearestEntry: (index, near) => {
            const place = layout.nearest(index, {
                x: near.x - origin.column * EXPLORE_BLOCK_SIZE.width,
                y: near.y - origin.row * EXPLORE_BLOCK_SIZE.height,
            });
            return place ? slotAt(place.repeatX + origin.column, place.repeatY + origin.row, place.cellSlot) : null;
        },
        startKeyAt: (point) => {
            const { column, row } = blockOf(point, EXPLORE_BLOCK_SIZE);
            return wallSlotKey(column, row, 0);
        },
        blockKey: (column, row) => `explore:${lotKey(lotAt(column, row))}`,
        strip: { origin, lots: lots.map(lot => `${lotKey(lot)}:${lot.tiles.join('.')}`) },
    };
};

/**
 * 探索頁的 section 補到了：原點不變、原來的地原樣排在地帶前面（條目也一樣）。這時原地重排，不整牆出入場——
 * 地數變了，lotIndexAt 讓原點那一列以外的塊多半換了地；換了地的塊重新掛載落回，沒換的原樣不動。
 */
export const isGrownExploreShape = (from: BravaisWallShape, to: BravaisWallShape) => {
    if (!from.strip || !to.strip) return false;
    const { origin, lots } = from.strip;
    return origin.column === to.strip.origin.column && origin.row === to.strip.origin.row
        && to.strip.lots.length > lots.length
        && lots.every((lot, index) => lot === to.strip!.lots[index]);
};

/**
 * 原地重排時已渲染的 slot 分兩份：塊換了地的（按新的 blockKey 重新掛載、落回）與留在原地的（磁貼不重新掛載，
 * 同一個序號上的條目變了就照平常的資料更新翻）。兩個形狀的塊距一樣，同一個 slot 鍵在同一塊上。
 */
export const splitGrownSlots = (from: BravaisWallShape, to: BravaisWallShape, slots: readonly WallSlot[]) => {
    const kept: WallSlot[] = [];
    const remounted: WallSlot[] = [];
    for (const slot of slots) {
        (from.blockKey(slot.column, slot.row) === to.blockKey(slot.column, slot.row) ? kept : remounted).push(slot);
    }
    return { kept, remounted };
};

/** 層描述裡的形狀（只有探索頁簽有）：section 的排法與每個 section 的標題磁貼。 */
export type BravaisLayerShape = {
    kind: 'explore';
    sections: readonly WallSection[];
    /** 每個有條目的 section 一張標題磁貼（按 section 的序號；不能點、不進鍵盤走位）。 */
    headings: readonly BravaisItem[];
};

const exploreShapes = new WeakMap<readonly WallSection[], Map<string, BravaisWallShape>>();

/**
 * 一層的形狀：沒給（或探索頁還沒有可鋪的 section）就是塊；探索按起點 slot 所在的塊定原點。同一份 section、同一個原點
 * 給同一個物件（顯示每次重建，形狀不跟著換身份）。
 */
export const resolveLayerShape = (shape: BravaisLayerShape | undefined, startSlotKey: string | null): BravaisWallShape => {
    if (!shape || !shape.sections.some(section => section.entries.length > 0)) return BRAVAIS_BLOCK_SHAPE;
    const address = startSlotKey ? parseWallSlotKey(startSlotKey) : null;
    const origin = { column: address?.column ?? 0, row: address?.row ?? 0 };
    const key = `${origin.column},${origin.row}`;
    const cached = exploreShapes.get(shape.sections) ?? new Map<string, BravaisWallShape>();
    exploreShapes.set(shape.sections, cached);
    const found = cached.get(key);
    if (found) return found;
    const created = createExploreShape(shape.sections, origin);
    cached.set(key, created);
    return created;
};

export const shapeSlotFromKey = (shape: BravaisWallShape, key: string | null): WallSlot | null => {
    const address = key ? parseWallSlotKey(key) : null;
    return address ? shape.slotAt(address.column, address.row, address.slotIndex) : null;
};

/**
 * 探索形狀上的起點：落在座位上就照用；標題、地外的序號（另一種形狀記下的鍵）換成同一塊的第一個座位，
 * 鍵盤焦點不會落在標題上。
 */
export const exploreStartKey = (shape: BravaisWallShape, key: string | null): string | null => {
    const address = key ? parseWallSlotKey(key) : null;
    if (!address) return key;
    return shape.entryAt?.(address) != null ? key : wallSlotKey(address.column, address.row, 0);
};

/** 舊形狀上的一個起點 slot 搬到新形狀上：它中心所在的那一塊裡當起點的 slot。 */
export const moveStartSlotKey = (key: string | null, from: BravaisWallShape, to: BravaisWallShape): string | null => {
    if (from.id === to.id) return key;
    const slot = shapeSlotFromKey(from, key);
    return slot ? to.startKeyAt({ x: slot.centerX, y: slot.centerY }) : null;
};

/**
 * 換層的起點只搬一次：舊牆上的 slot（被點的那張、離縫最近的）從舊形狀搬到這一層的形狀上；記憶裡的已經搬好
 * （fitBravaisLayoutToShape），照用。slot 是翻牌從哪開始（世界座標，兩邊都可以用）。
 */
export const resolveShiftStart = (
    start: { onPrevious: string | null } | { remembered: string },
    from: BravaisWallShape,
    layerShape: BravaisLayerShape | undefined,
): { key: string | null; slot: WallSlot | null } => {
    if ('remembered' in start) {
        return { key: start.remembered, slot: shapeSlotFromKey(resolveLayerShape(layerShape, start.remembered), start.remembered) };
    }
    return {
        key: moveStartSlotKey(start.onPrevious, from, resolveLayerShape(layerShape, null)),
        slot: shapeSlotFromKey(from, start.onPrevious),
    };
};

/** 與世界矩形相交的 slot（有上限，縮得很小時也不會卡住一幀）：與 wall 的 collectWallSlots 同一個做法，塊按形狀取。 */
export const collectShapeSlots = (shape: BravaisWallShape, bounds: Bounds, limit = Number.POSITIVE_INFINITY): WallSlot[] => {
    const { width, height } = shape.blockSize;
    const result: WallSlot[] = [];
    for (let row = Math.floor(bounds.top / height); row <= Math.floor(bounds.bottom / height); row += 1) {
        for (let column = Math.floor(bounds.left / width); column <= Math.floor(bounds.right / width); column += 1) {
            for (const slot of shape.blockSlots(column, row)) {
                if (!overlaps({ left: slot.x, right: slot.x + slot.width, top: slot.y, bottom: slot.y + slot.height }, bounds)) continue;
                result.push(slot);
                if (result.length >= limit) return result;
            }
        }
    }
    return result;
};

/** 離 x 最近的塊邊界（縫開在它上面；探索形狀的邊界在街的正中）。 */
export const nearestShapeBoundaryX = (shape: BravaisWallShape, x: number) => (
    nearestSeamBoundaryX(x, BRAVAIS_METRICS, shape.blockSize.width)
);

/** 離 y 最近的塊行邊界（橫向的縫開在它上面；探索形狀的邊界在街的正中）。 */
export const nearestShapeBoundaryY = (shape: BravaisWallShape, y: number) => (
    nearestSeamBoundaryY(y, BRAVAIS_METRICS, shape.blockSize.height)
);
