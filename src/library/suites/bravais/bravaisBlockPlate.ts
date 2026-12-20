import { getSeamBoundaryX, getSeamBoundaryY } from '../../../components/wall/seamPlan';
import { getBlockSize, getBlockSlots, type WallSlot } from '../../../components/wall/wallSlots';
import { BRAVAIS_METRICS } from './bravaisConstants';
import { resolveSlotFace, type BravaisDisplay } from './bravaisDisplay';
import { isPlateHole, isSeeThroughFace } from './bravaisLook';

// src/library/suites/bravais/bravaisBlockPlate.ts
// 透光的實色底板（設計稿 §11）按塊畫，純計算。每個已掛載的 12×8 塊一張內聯 SVG：實色、evenodd 路徑，外框減去塊裡
// 最多 12 個窗洞（部分透明的結構窗、透明檔有限牆的空 slot、全透明檔透著的內容磁貼）。SVG 放在世界層裡、磁貼之下，
// 隨相機一起平移，所以拖動不寫任何東西；不用 CSS 遮罩。
//
// 外框只向左 / 上多蓋 PLATE_BLEED（落在前一塊尾部的縫隙裡：那裡沒有磁貼），相鄰塊之間沒有接縫，也不伸進下一塊的
// 磁貼；右 / 下止於本塊尾部縫隙的末尾。例外是縫右側的第一列塊：縫兩側的牆各讓出半個開口加半個 GAP，前一塊
// （在左半）的尾部縫隙不在右半，這一列向左多蓋一整個 GAP，正好鋪到縫的右邊沿（縫全開時）——縫的開口下面沒有底板，
// 透明檔的半透明紙條透得出去。
//
// 洞按塊裡全部 12 個 slot 算（不看裁剪），所以拖動、補掛只會新掛塊，已掛的塊路徑不變；窗集合變了（翻牌開關窗、換擋、
// 有限牆空 slot 變化、聚焦卡讓位）只有受影響的塊路徑會變。
// 聚焦卡讓位期間這一塊的路徑由 useBravaisReflowDriver 與磁貼同一幀逐幀重畫。讓位途中兩個窗可能短暫交疊，evenodd 下
// 交疊處會被填回實色，所以有交疊時先把洞拆成互不重疊的矩形（disjointRects）。

export type PlateRect = { x: number; y: number; width: number; height: number };

/** 外框向左 / 上多蓋的世界畫素（前一塊尾部縫隙的一部分）。 */
export const PLATE_BLEED = 2;

/** 一個塊的底板：SVG 在世界裡的外框、路徑（原點在外框左上角）與它的洞。 */
export type PlateBlock = {
    key: string;
    column: number;
    row: number;
    x: number;
    y: number;
    width: number;
    height: number;
    d: string;
    /** 挖洞的 slot 與它們此刻（讓位落定後）的矩形；讓位的逐幀重畫按 key 換成磁貼的即時矩形。 */
    holes: readonly { key: string; rect: PlateRect }[];
};

export type PlateBlockSet = { left: readonly PlateBlock[]; right: readonly PlateBlock[] };

export const EMPTY_PLATE_BLOCKS: PlateBlockSet = Object.freeze({ left: [], right: [] });

export const blockKeyOf = (slot: Pick<WallSlot, 'column' | 'row'>) => `${slot.column},${slot.row}`;

/** 一個塊的世界矩形（塊寬含它尾部的縫隙；探索形狀的塊含街）。 */
export const getBlockRect = (column: number, row: number, size = getBlockSize(BRAVAIS_METRICS)): PlateRect => {
    return { x: column * size.width, y: row * size.height, width: size.width, height: size.height };
};

/** 塊在縫錨點左邊（進左半世界層）：與 BravaisWall 分 slot 同一條規則（縫開在塊邊界上，塊不會跨過錨點）。 */
export const isLeftOfAnchor = (column: number, anchorX: number | null, size = getBlockSize(BRAVAIS_METRICS)) => (
    anchorX !== null && getBlockRect(column, 0, size).x < anchorX
);

/** 塊在橫的縫上面（進上半，即 left 那個世界層）：與 BravaisWall 分 slot 同一條規則。 */
export const isAboveAnchor = (row: number, anchorY: number | null, size = getBlockSize(BRAVAIS_METRICS)) => (
    anchorY !== null && getBlockRect(0, row, size).y < anchorY
);

/**
 * 底板 SVG 的外框：向左 / 上多蓋 PLATE_BLEED；縫右側第一列向左鋪到縫的右邊沿（塊是一整個 GAP，探索形狀還含半條街），
 * 縫左側那一列止於縫的左邊沿（塊正好是塊尾；探索形狀的街有一半在錨點右邊，不伸進開口）。橫的縫（anchorY）同理：
 * 縫下面第一行向上鋪到縫的下邊沿，縫上面那一行止於縫的上邊沿。
 */
export const getPlateFrame = (
    column: number,
    row: number,
    anchorX: number | null,
    size = getBlockSize(BRAVAIS_METRICS),
    anchorY: number | null = null,
): PlateRect => {
    const block = getBlockRect(column, row, size);
    const isAnchor = (boundary: number) => anchorX !== null && Math.abs(getSeamBoundaryX(boundary, BRAVAIS_METRICS, size.width) - anchorX) < 1e-6;
    const isRowAnchor = (boundary: number) => anchorY !== null && Math.abs(getSeamBoundaryY(boundary, BRAVAIS_METRICS, size.height) - anchorY) < 1e-6;
    const x = isAnchor(column) ? anchorX! - BRAVAIS_METRICS.gap / 2 : block.x - PLATE_BLEED;
    const right = isAnchor(column + 1) ? anchorX! + BRAVAIS_METRICS.gap / 2 : block.x + block.width;
    const y = isRowAnchor(row) ? anchorY! - BRAVAIS_METRICS.gap / 2 : block.y - PLATE_BLEED;
    const bottom = isRowAnchor(row + 1) ? anchorY! + BRAVAIS_METRICS.gap / 2 : block.y + block.height;
    return { x, y, width: right - x, height: bottom - y };
};

/** 已掛載的塊（slot 列表裡出現過的），按首次出現的順序。 */
export const collectMountedBlocks = (slots: readonly WallSlot[]) => {
    const blocks = new Map<string, { column: number; row: number }>();
    for (const slot of slots) {
        const key = blockKeyOf(slot);
        if (!blocks.has(key)) blocks.set(key, { column: slot.column, row: slot.row });
    }
    return blocks;
};

/** 塊裡要挖洞的 slot 與矩形（讓位中的塊取讓位後的矩形；展開的那張畫封面，不算洞）。 */
export const collectBlockHoles = (
    column: number,
    row: number,
    display: BravaisDisplay,
    expandedSlotKey: string | null,
    reflow: ReadonlyMap<string, PlateRect>,
) => {
    const holes: { key: string; rect: PlateRect }[] = [];
    for (const slot of display.shape.blockSlots(column, row)) {
        const { kind } = resolveSlotFace(display, slot);
        if (!isPlateHole(kind, isSeeThroughFace(display.look, kind, slot.key === expandedSlotKey))) continue;
        const rect = reflow.get(slot.key) ?? slot;
        holes.push({ key: slot.key, rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height } });
    }
    return holes;
};

const round = (value: number) => Math.round(value * 100) / 100;

const overlaps = (a: PlateRect, b: PlateRect) => (
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
);

/**
 * 一組可能互相重疊的矩形 → 覆蓋同一片區域、互不重疊的矩形（座標壓縮成格子，按橫帶取連續的段，上下相同的段並起來）。
 * 沒有重疊時原樣返回。
 */
export const disjointRects = (rects: readonly PlateRect[]): readonly PlateRect[] => {
    if (!rects.some((rect, index) => rects.slice(index + 1).some(other => overlaps(rect, other)))) return rects;
    const xs = [...new Set(rects.flatMap(rect => [rect.x, rect.x + rect.width]))].sort((a, b) => a - b);
    const ys = [...new Set(rects.flatMap(rect => [rect.y, rect.y + rect.height]))].sort((a, b) => a - b);
    const covered = (x0: number, x1: number, y0: number, y1: number) => rects.some(rect => (
        rect.x <= x0 && rect.x + rect.width >= x1 && rect.y <= y0 && rect.y + rect.height >= y1
    ));
    const out: PlateRect[] = [];
    /** 上一條橫帶的段（左右邊界 → 已輸出的矩形），與這一條完全相同的段往下接長。 */
    let open = new Map<string, PlateRect>();
    for (let row = 0; row < ys.length - 1; row += 1) {
        const y0 = ys[row]!;
        const y1 = ys[row + 1]!;
        const next = new Map<string, PlateRect>();
        let start: number | null = null;
        for (let column = 0; column <= xs.length - 1; column += 1) {
            const inside = column < xs.length - 1 && covered(xs[column]!, xs[column + 1]!, y0, y1);
            if (inside && start === null) start = xs[column]!;
            if (!inside && start !== null) {
                const end = xs[column]!;
                const key = `${start}|${end}`;
                const above = open.get(key);
                if (above && above.y + above.height === y0) {
                    above.height = y1 - above.y;
                    next.set(key, above);
                } else {
                    const rect = { x: start, y: y0, width: end - start, height: y1 - y0 };
                    out.push(rect);
                    next.set(key, rect);
                }
                start = null;
            }
        }
        open = next;
    }
    return out;
};

/**
 * 底板路徑：外框一個矩形，每個洞一個矩形，evenodd 填充。洞先裁到外框裡（磁貼越出塊的部分由鄰塊的底板蓋著），
 * 互相重疊的洞先拆成互不重疊的矩形（evenodd 下重疊處會被填回實色）。座標相對外框左上角。
 */
export const buildPlatePath = (frame: PlateRect, holes: readonly PlateRect[]) => {
    let d = `M0 0h${round(frame.width)}v${round(frame.height)}h${round(-frame.width)}Z`;
    const right = frame.x + frame.width;
    const bottom = frame.y + frame.height;
    const clipped: PlateRect[] = [];
    for (const hole of holes) {
        const left = Math.max(frame.x, hole.x);
        const top = Math.max(frame.y, hole.y);
        const width = Math.min(right, hole.x + hole.width) - left;
        const height = Math.min(bottom, hole.y + hole.height) - top;
        if (width <= 0 || height <= 0) continue;
        clipped.push({ x: left, y: top, width, height });
    }
    for (const hole of disjointRects(clipped)) {
        d += `M${round(hole.x - frame.x)} ${round(hole.y - frame.y)}h${round(hole.width)}v${round(hole.height)}h${round(-hole.width)}Z`;
    }
    return d;
};

/** 一個塊的底板（外框、路徑、洞）。 */
export const buildPlateBlock = (
    column: number,
    row: number,
    display: BravaisDisplay,
    expandedSlotKey: string | null,
    reflow: ReadonlyMap<string, PlateRect>,
    anchorX: number | null,
    anchorY: number | null = null,
): PlateBlock => {
    const frame = getPlateFrame(column, row, anchorX, display.shape.blockSize, anchorY);
    const holes = collectBlockHoles(column, row, display, expandedSlotKey, reflow);
    return {
        key: `${column},${row}`,
        column,
        row,
        ...frame,
        d: buildPlatePath(frame, holes.map(hole => hole.rect)),
        holes,
    };
};

/** 判斷兩份塊底板畫的是不是同一個東西（路徑與外框都相同）。 */
export const isSamePlateBlock = (a: PlateBlock, b: PlateBlock) => (
    a.d === b.d && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
);
