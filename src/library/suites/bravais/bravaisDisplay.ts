import type { FlipOrigin, FlipPlan, FlipSlotChange } from '../../../components/wall/flipPlan';
import { getBlockReservedMask } from '../../../components/wall/blockReservedSlots';
import { getInfiniteSlotItem, getStartWrapOffset } from '../../../components/wall/startTile';
import { parseWallSlotKey, wallSlotKey, type WallSlot } from '../../../components/wall/wallSlots';
import type { LibraryWallLook } from '../../../utils/libraryWallLook';
import { BRAVAIS_BLOCK_SHAPE, exploreStartKey, resolveLayerShape, type BravaisWallShape } from './bravaisWallShape';
import type { BravaisItem, BravaisLayer } from './bravaisLayer';
import type { WallWavePlan } from './bravaisWallWave';
import type { BravaisShiftKind } from './bravaisShift';
import { resolveFiniteRank, type BravaisFiniteState } from './bravaisFiniteWall';
import {
    bravaisFaceKey,
    isSeeThroughFace,
    resolveEmptySlotKind,
    resolveReservedPerBlock,
    resolveStartSlotKey,
    SOLID_WALL_LOOK,
    type BravaisTileKind,
    type BravaisWallLook,
} from './bravaisLook';

// src/library/suites/bravais/bravaisDisplay.ts
// 牆上此刻顯示的是哪一層、每個 slot 顯示哪一項（純計算）。無限拼貼按起點 slot 求迴圈偏移（起點磁貼是第 1 項，
// 條目數變了重新求）；有限拼貼（過濾）在 B7 接 finiteWall 的 rank→slot。
// 換層 / 資料變化時 stage 對已渲染的 slot 逐個比較前後顯示的條目 key，交給 wall 的 planFlip 排翻牌。

/**
 * 一次翻牌在單張磁貼上的安排：轉到 90° 時換成 `to`（null = 牆面）。B9：`wave` 表示這是整牆出場 → 入場
 * （bravaisWallWave）——delay 是出場開始的時刻，inDelay 是落回開始的時刻（都從這次轉場開始算）。
 */
export type BravaisFlipStep = { token: number; to: string | null; delay: number; direction: -1 | 1; wave?: { inDelay: number } };

/**
 * B11 整牆入場（從搜尋頁 / 播放頁開啟集合，下面沒有首頁牆）：沒有出場段——磁貼立刻換成新內容、保持抬起，按離視口
 * 左上角（corner，世界座標）的對角線距離錯開落回（bravaisWallWave 的 getWaveStagger）。剛掛載的磁貼同樣按它落回，
 * 所以不依賴換層那一刻渲染著哪些 slot（stage 剛掛載時還沒有）。reduced：降低動態效果時換成 0.18s 淡入、不錯開。
 */
export type BravaisEntrance = {
    token: number;
    corner: { left: number; top: number };
    /** performance.now() 時刻；until 之後掛載的磁貼不再入場。 */
    startedAt: number;
    until: number;
    reduced: boolean;
    /** 只有之後掛載的磁貼落回，已經在牆上的不動（探索頁的 section 補到時原地重排，見 isGrownExploreShape）。 */
    mountsOnly?: boolean;
};

/** 牆上最近一次換層（B11）：種類與序號，stage 根節點據此標記（探針數「返回只翻一次」）。first 是 stage 掛載時直接畫出。 */
export type BravaisShift = { kind: BravaisShiftKind | 'first'; seq: number };

export type BravaisDisplay = {
    layer: BravaisLayer;
    /** 牆的形狀（bravaisWallShape）：slot 在哪、顯示第幾項。按層的 shape 與起點 slot 定。 */
    shape: BravaisWallShape;
    /** 無限拼貼的起點 slot（顯示第 1 項）；沒有就以 0 為偏移。 */
    startSlotKey: string | null;
    wrapOffset: number;
    /** 換層翻牌：slot key → 這張磁貼怎麼翻。沒有翻牌時為空。 */
    flips: ReadonlyMap<string, BravaisFlipStep>;
    flipToken: number;
    /** B7：過濾時的有限拼貼（嚴格 rank）；null / 預設是無限拼貼。 */
    finite?: BravaisFiniteState | null;
    /** B7：remove-entry 的第一段——這些條目先翻成牆面，後面的 rank 再前移（展示層按住舊幀）。 */
    hiddenKeys?: ReadonlySet<string>;
    /** 透光檔位（B6b③）：決定空 slot 是窗還是空畫框、全透明檔的內容磁貼透不透。 */
    look: LibraryWallLook;
    /**
     * 部分透明的結構窗：每塊保留幾個 slot（rank→slot 跳過它們）；其餘檔位為 0。無限拼貼的週期 / 偏移、有限拼貼的規劃
     * （`finite` 須用同一個 k 規劃，見 planBravaisFinite）與反查 slot 都按它跳過窗位。
     */
    reservedPerBlock: number;
    /** B11：這一層是整牆入場進來的（資料更新沿用到入場放完）。 */
    entrance?: BravaisEntrance | null;
    /** B11：最近一次換層（資料更新沿用）。 */
    shift?: BravaisShift | null;
};

/** 無限拼貼的迴圈週期按多少條算（補頁期間是上游總數，見 BravaisLayerWall.periodCount）。 */
export const layerPeriodCount = (layer: BravaisLayer) => Math.max(layer.items.length, layer.wall?.periodCount ?? 0);

const NO_FLIPS: ReadonlyMap<string, BravaisFlipStep> = new Map();

const wallSlotKeyOf = (slot: Pick<WallSlot, 'column' | 'row' | 'slotIndex'> & { key?: string }) => (
    slot.key ?? wallSlotKey(slot.column, slot.row, slot.slotIndex)
);

/** 起點 slot 的迴圈偏移；條目數變了要重新求（B5：層裡存起點 slot，不只存偏移）。 */
export const resolveWrapOffset = (startSlotKey: string | null, itemCount: number, reservedPerBlock = 0) => {
    const address = startSlotKey ? parseWallSlotKey(startSlotKey) : null;
    return getStartWrapOffset(address, itemCount, reservedPerBlock);
};

/**
 * 一層在牆上的顯示。`wallLook` 預設為實色（沒有窗）；部分透明時內容跳過每塊的結構窗，起點 slot 若恰好是窗就挪到
 * 同塊最近的非窗 slot（起點磁貼不落在窗上）。
 */
export const createBravaisDisplay = (
    layer: BravaisLayer,
    startSlotKey: string | null,
    flip?: { token: number; plan: FlipPlan },
    wallLook: BravaisWallLook = SOLID_WALL_LOOK,
): BravaisDisplay => {
    const shape = resolveLayerShape(layer.shape, startSlotKey);
    // 結構窗只開在塊上（探索形狀的地按 section 切座位，沒有窗位）。
    const reservedPerBlock = shape === BRAVAIS_BLOCK_SHAPE ? resolveReservedPerBlock(wallLook) : 0;
    const start = shape === BRAVAIS_BLOCK_SHAPE ? resolveStartSlotKey(startSlotKey, reservedPerBlock) : exploreStartKey(shape, startSlotKey);
    return {
        layer,
        shape,
        startSlotKey: start,
        wrapOffset: shape === BRAVAIS_BLOCK_SHAPE ? resolveWrapOffset(start, layerPeriodCount(layer), reservedPerBlock) : 0,
        flips: flip ? toFlipSteps(flip.token, flip.plan) : NO_FLIPS,
        flipToken: flip?.token ?? 0,
        look: wallLook.look,
        reservedPerBlock,
    };
};

/** 顯示用的透光偏好是不是已經是這一份（換檔 / 換窗數走同一層的資料更新）。 */
export const isDisplayedWallLook = (display: BravaisDisplay, wallLook: BravaisWallLook) => (
    display.look === wallLook.look
    && display.reservedPerBlock === (display.shape === BRAVAIS_BLOCK_SHAPE ? resolveReservedPerBlock(wallLook) : 0)
);

/** 一個 slot 顯示的條目；牆面（空畫框）為 null。 */
export const resolveSlotItem = (display: BravaisDisplay | null, slot: Pick<WallSlot, 'column' | 'row' | 'slotIndex'>): BravaisItem | null => {
    if (!display) return null;
    const { items } = display.layer;
    if (items.length === 0) return null;
    // B7：有限拼貼按 rank 取（rank ≥ 條目數是牆面）；無限拼貼的週期可能大於條目數（補頁中），超出的位置是牆面。
    // B6b③：兩種拼貼都跳過部分透明的結構窗（有限拼貼的 rank 順序本身就不含窗位；無限拼貼的窗位是 null）。
    // 探索形狀：slot 顯示第幾項由它所在的地與座位定（bravaisWallShape）。
    const index = display.finite
        ? resolveFiniteRank(display.finite, { key: wallSlotKeyOf(slot) })
        : display.shape.entryAt
            ? display.shape.entryAt(slot)
            : getInfiniteSlotItem(slot, layerPeriodCount(display.layer), display.wrapOffset, display.reservedPerBlock);
    const item = index === null ? null : items[index] ?? null;
    return item && display.hiddenKeys?.has(item.key) ? null : item;
};

export const resolveSlotItemKey = (display: BravaisDisplay | null, slot: WallSlot) => resolveSlotItem(display, slot)?.key ?? null;

/** 一個 slot 的內容與種類（透光：沒有內容的 slot 是窗還是空畫框）。 */
export const resolveSlotFace = (
    display: BravaisDisplay | null,
    slot: Pick<WallSlot, 'column' | 'row' | 'slotIndex'>,
): { item: BravaisItem | null; kind: BravaisTileKind } => {
    // 探索形狀的 section 標題：一張只有字的磁貼（不是條目，點它、鍵盤走位都不落在它上面）。
    const section = display ? display.shape.headingAt(slot) : null;
    if (section !== null) {
        const heading = display?.layer.shape?.headings[section] ?? null;
        return heading ? { item: heading, kind: 'heading' } : { item: null, kind: 'wall' };
    }
    const item = resolveSlotItem(display, slot);
    if (item) return { item, kind: 'content' };
    if (!display) return { item: null, kind: 'wall' };
    const reserved = display.reservedPerBlock > 0
        && getBlockReservedMask(slot.column, slot.row, display.reservedPerBlock)[slot.slotIndex] === true;
    return { item: null, kind: resolveEmptySlotKind(display.look, reserved, display.layer.mode) };
};

/** 翻牌比較用的「面」的身份（不考慮聚焦卡：換層與換檔都會先收起它）。 */
export const resolveSlotFaceKey = (display: BravaisDisplay | null, slot: WallSlot): string | null => {
    const { item, kind } = resolveSlotFace(display, slot);
    return bravaisFaceKey(item?.key ?? null, kind, isSeeThroughFace(display?.look ?? 'solid', kind, false));
};

/** 換顯示前後，已渲染的 slot 各顯示什麼（交給 planFlip）。比較的是「面」：開窗、關窗、透不透也算變化。 */
export const diffDisplays = (
    before: BravaisDisplay | null,
    after: BravaisDisplay,
    slots: readonly WallSlot[],
): FlipSlotChange[] => slots.map(slot => ({
    slot,
    from: resolveSlotFaceKey(before, slot),
    to: resolveSlotFaceKey(after, slot),
}));

export const toFlipSteps = (token: number, plan: FlipPlan): ReadonlyMap<string, BravaisFlipStep> => {
    if (plan.flips.length === 0) return NO_FLIPS;
    return new Map(plan.flips.map(step => [step.key, { token, to: step.to, delay: step.delay, direction: step.direction }]));
};

/** 整牆出場 / 入場的計劃 → 每張磁貼的安排（B9：換首頁頁籤）。 */
export const toWaveSteps = (token: number, plan: WallWavePlan): ReadonlyMap<string, BravaisFlipStep> => {
    if (plan.steps.length === 0) return NO_FLIPS;
    return new Map(plan.steps.map(step => [step.key, { token, to: step.to, delay: step.outDelay, direction: 1, wave: { inDelay: step.inDelay } }]));
};

/** 離一個世界點最近的 slot（沒有起點的層用縫點定起點；第一次按方向鍵落在離縫最近的磁貼）。 */
export const findNearestSlot = <T extends Pick<WallSlot, 'centerX' | 'centerY'>>(
    slots: readonly T[],
    point: { x: number; y: number },
    accept: (slot: T) => boolean = () => true,
): T | null => {
    let best: T | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const slot of slots) {
        if (!accept(slot)) continue;
        const distance = (slot.centerX - point.x) ** 2 + (slot.centerY - point.y) ** 2;
        if (distance < bestDistance) {
            bestDistance = distance;
            best = slot;
        }
    }
    return best;
};

/** 翻牌的起點：push 是被點的磁貼（起點磁貼），其餘（back、換頁籤、資料到達）是縫點。 */
export const pointOrigin = (point: { x: number; y: number }): FlipOrigin => ({ kind: 'point', x: point.x, y: point.y });

/**
 * 單張磁貼怎麼從「正在顯示的」換到「該顯示的」（翻牌狀態機的純部分）：
 * - none：內容沒變（同一 key 的資料更新就地重新整理）；
 * - flip：這次翻牌安排了它、目標正是現在該顯示的那一項——轉到 90° 時換（整牆波次是抬起 → 落回）；
 * - fade：同上，但降低了動態效果（B11）：淡出 → 換內容 → 淡入，合計 0.18s，不錯開；
 * - swap：其餘（屏外、超出 400 張上限、目標又變了）直接換。
 */
export const resolveTileTransition = (
    shownKey: string | null,
    targetKey: string | null,
    step: BravaisFlipStep | undefined,
    reducedMotion: boolean,
): 'none' | 'flip' | 'fade' | 'swap' => {
    if (shownKey === targetKey) return 'none';
    if (step && step.to === targetKey) return reducedMotion ? 'fade' : 'flip';
    return 'swap';
};

/**
 * 離一個世界點最近、顯示著某一項的 slot（無限拼貼上同一項有好幾份）：只在周圍 `radius` 圈塊裡找（原型的 locateNowPlaying），
 * 找不到就是 null（那一項不在這一層，或離得太遠）。塊按顯示的形狀取。
 */
export const findItemSlotNear = (
    display: BravaisDisplay | null,
    itemKey: string,
    point: { x: number; y: number },
    radius = 4,
): WallSlot | null => {
    if (!display) return null;
    const blockSize = display.shape.blockSize;
    const collectBlock = display.shape.blockSlots;
    const column = Math.floor(point.x / blockSize.width);
    const row = Math.floor(point.y / blockSize.height);
    const candidates: WallSlot[] = [];
    for (let y = row - radius; y <= row + radius; y += 1) {
        for (let x = column - radius; x <= column + radius; x += 1) {
            for (const slot of collectBlock(x, y)) {
                if (resolveSlotItem(display, slot)?.key === itemKey) candidates.push(slot);
            }
        }
    }
    return findNearestSlot(candidates, point);
};

const NO_REFLOW: ReadonlyMap<string, WallSlot> = new Map();

/** 聚焦卡展開時它所在塊的新矩形（slot key → 矩形；塊是 12 個，探索形狀的地是它的座位與標題）。 */
export const resolveFocusReflow = (expandedSlotKey: string | null, shape: BravaisWallShape = BRAVAIS_BLOCK_SHAPE): ReadonlyMap<string, WallSlot> => {
    const address = expandedSlotKey ? parseWallSlotKey(expandedSlotKey) : null;
    if (!address) return NO_REFLOW;
    const slots = shape.grownBlock(address.column, address.row, address.slotIndex);
    return slots ? new Map(slots.map(slot => [slot.key, slot])) : NO_REFLOW;
};
