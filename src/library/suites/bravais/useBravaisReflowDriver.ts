import { useLayoutEffect, useRef, type MutableRefObject, type RefObject } from 'react';
import { buildPlatePath, type PlateBlock, type PlateBlockSet, type PlateRect } from './bravaisBlockPlate';
import { BRAVAIS_BLOCK_SHAPE, shapeSlotFromKey, type BravaisWallShape } from './bravaisWallShape';
import { BRAVAIS_REFLOW_MS, bravaisReflowEase } from './bravaisReflowMotion';

// src/library/suites/bravais/useBravaisReflowDriver.ts
// 聚焦卡塊內讓位（展開、同塊換卡、收起 / 換塊時的歸位）由這裡逐幀驅動：同一個 rAF 回撥裡先寫塊裡各磁貼外框的
// 位置與尺寸（內聯樣式，不經過 React），再按它們此刻的矩形重畫這些塊的透光底板路徑（<path d>）。
// 2026-10-09 之前讓位是外框上的 CSS 過渡、底板在主執行緒逐幀跟：transform 過渡跑在合成執行緒上，visualizer 佔著主執行緒時
// 底板的洞落後好幾幀，窗磁貼移出洞外，看上去是一塊實心（使用者實測）。改成磁貼與洞在同一幀裡寫，主執行緒再忙也只是
// 掉幀，兩者不會錯開。緩動與時長仍是 Lattice 的讓位彈簧（bravaisReflowMotion）。
// - 每個動的 slot 一條軌跡：起點是它此刻畫著的矩形（被打斷時從當時的位置起步），終點是 React 渲染的落定矩形；
//   React 提交後、繪製前（useLayoutEffect）就把外框拉回起點，所以沒有閃一下終點。放完寫回終點（與 React 渲染的
//   樣式是同一個字串），摘掉標記。
// - 動著的磁貼掛 data-bravais-reflowing，正在逐幀重畫的底板掛 data-bravais-plate-live（用例據此等落定）。
// - 降低動態效果時不動：直接是 React 渲染的落定矩形。
// - 軌跡記著排它時牆的形狀。牆換了形狀（探索頁籤與別的頁籤互換、探索頁換形狀）時，舊形狀上還沒放完的軌跡作廢，
//   磁貼寫回 React 此刻渲染的矩形：同一個 slot 鍵在新形狀上是另一塊矩形，磁貼也已按新形狀重新掛載，接著寫會把舊形狀
//   的矩形寫進新磁貼，React 之後不會改回來。收起的歸位（約 650ms）與換形狀的整牆出場（約 660ms）幾乎一樣長，晚一幀
//   就寫壞（2026-10-18 使用者實測：探索頁展開一首歌再換頁籤，那一塊的磁貼疊在一起）。

export const BRAVAIS_REFLOWING_ATTRIBUTE = 'data-bravais-reflowing';
const PLATE_LIVE_ATTRIBUTE = 'data-bravais-plate-live';

export type BravaisReflowRects = ReadonlyMap<string, PlateRect>;
/** shapeId：排這條軌跡時牆的形狀（BravaisWallShape.id）。 */
export type ReflowTrack = { from: PlateRect; to: PlateRect; start: number; shapeId: string };

const rectOf = ({ x, y, width, height }: PlateRect): PlateRect => ({ x, y, width, height });
const isSameRect = (a: PlateRect, b: PlateRect) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/** slot 不在任何讓位表裡時畫在哪（牆此刻形狀裡的原位）。 */
const restingRect = (slotKey: string, shape: BravaisWallShape): PlateRect | null => {
    const slot = shapeSlotFromKey(shape, slotKey);
    return slot ? rectOf(slot) : null;
};

const blockKeyOf = (slotKey: string) => slotKey.split(',').slice(0, 2).join(',');

const isTrackDone = (track: ReflowTrack, now: number) => now - track.start >= BRAVAIS_REFLOW_MS;

/** 一條軌跡在 `now` 時刻的矩形（彈簧不過沖，始終在起止之間）。 */
export const sampleReflowTrack = (track: ReflowTrack, now: number): PlateRect => {
    const progress = Math.min(1, Math.max(0, (now - track.start) / BRAVAIS_REFLOW_MS));
    if (progress >= 1) return track.to;
    const eased = bravaisReflowEase(progress);
    const mix = (from: number, to: number) => from + (to - from) * eased;
    return {
        x: mix(track.from.x, track.to.x),
        y: mix(track.from.y, track.to.y),
        width: mix(track.from.width, track.to.width),
        height: mix(track.from.height, track.to.height),
    };
};

/**
 * 讓位表從 `previous` 換成 `next`（`now` 時刻）：兩張表裡出現過的 slot 各起一條新軌跡，從此刻畫著的矩形（還在動就是
 * 它的即時矩形，否則是上一張表 / 原位）到新的落定矩形；起止相同的不動。別的還沒放完的軌跡（例如另一塊的歸位）照舊；
 * 別的形狀上排的不算在動（見 splitStaleTracks）。純函式。
 */
export const planReflowTracks = (
    tracks: ReadonlyMap<string, ReflowTrack>,
    previous: BravaisReflowRects,
    next: BravaisReflowRects,
    now: number,
    shape: BravaisWallShape = BRAVAIS_BLOCK_SHAPE,
): Map<string, ReflowTrack> => {
    const out = new Map<string, ReflowTrack>();
    for (const [key, track] of tracks) {
        if (!isTrackDone(track, now) && track.shapeId === shape.id) out.set(key, track);
    }
    for (const key of new Set([...previous.keys(), ...next.keys()])) {
        const resting = restingRect(key, shape);
        const running = out.get(key);
        const from = running ? sampleReflowTrack(running, now) : previous.get(key) ?? resting;
        const to = next.get(key) ?? resting;
        if (!from || !to || isSameRect(from, to)) {
            out.delete(key);
            continue;
        }
        out.set(key, { from: rectOf(from), to: rectOf(to), start: now, shapeId: shape.id });
    }
    return out;
};

/**
 * 牆換成了 `shape`：別的形狀上排的軌跡作廢，給出這些 slot 此刻該畫的矩形（React 渲染的那份：讓位表裡的，否則是
 * 這個形狀裡的原位；這個形狀裡沒有這個 slot 時為 null）。同一形狀的軌跡照舊。純函式。
 */
export const splitStaleTracks = (
    tracks: ReadonlyMap<string, ReflowTrack>,
    reflow: BravaisReflowRects,
    shape: BravaisWallShape,
): { live: Map<string, ReflowTrack>; settled: Map<string, PlateRect | null> } => {
    const live = new Map<string, ReflowTrack>();
    const settled = new Map<string, PlateRect | null>();
    for (const [key, track] of tracks) {
        if (track.shapeId === shape.id) {
            live.set(key, track);
            continue;
        }
        const rect = reflow.get(key);
        settled.set(key, rect ? rectOf(rect) : restingRect(key, shape));
    }
    return { live, settled };
};

const writeTileRect = (tile: HTMLElement, rect: PlateRect) => {
    tile.style.transform = `translate3d(${rect.x}px, ${rect.y}px, 0)`;
    tile.style.width = `${rect.width}px`;
    tile.style.height = `${rect.height}px`;
};

const findPlate = (plates: PlateBlockSet, blockKey: string): PlateBlock | undefined => (
    plates.left.find(block => block.key === blockKey) ?? plates.right.find(block => block.key === blockKey)
);

export const useBravaisReflowDriver = ({
    reflow,
    enabled,
    fieldRef,
    platesRef,
    getShape,
}: {
    /** 聚焦卡所在塊的讓位矩形（slot key → 落定矩形）；空表示沒有聚焦卡。 */
    reflow: BravaisReflowRects;
    /** false = 降低動態效果：不動，直接落定。 */
    enabled: boolean;
    fieldRef: RefObject<HTMLElement | null>;
    /** 此刻渲染的塊底板（每次渲染更新）；實色檔為空。 */
    platesRef: MutableRefObject<PlateBlockSet>;
    /** 牆此刻的形狀（不在讓位表裡的 slot 回到它的原位）。 */
    getShape: () => BravaisWallShape;
}) => {
    const previousRef = useRef(reflow);
    const tracksRef = useRef<Map<string, ReflowTrack>>(new Map());
    /** 上一幀逐幀重畫過的塊（這一幀沒有動的了就寫回落定路徑）。 */
    const liveBlocksRef = useRef<Set<string>>(new Set());
    const rafRef = useRef(0);

    /** 牆換了形狀：舊形狀上的軌跡作廢，還在的磁貼寫回 React 此刻渲染的矩形、摘掉標記（底板由 draw 寫回落定路徑）。 */
    const dropStaleTracks = (field: HTMLElement) => {
        // previousRef 在 effect 一開頭就換成了這次的讓位表，所以此刻就是 React 渲染的那一份。
        const { live, settled } = splitStaleTracks(tracksRef.current, previousRef.current, getShape());
        if (settled.size === 0) return;
        tracksRef.current = live;
        for (const [key, rect] of settled) {
            const tile = field.querySelector<HTMLElement>(`[data-bravais-slot="${key}"]`);
            if (!tile) continue;
            if (rect) writeTileRect(tile, rect);
            tile.removeAttribute(BRAVAIS_REFLOWING_ATTRIBUTE);
        }
    };

    const draw = (now: number) => {
        const field = fieldRef.current;
        if (!field) return;
        dropStaleTracks(field);
        const tracks = tracksRef.current;
        const live = new Map<string, Map<string, PlateRect>>();
        const touched = new Set(liveBlocksRef.current);
        for (const [key, track] of [...tracks]) {
            const done = isTrackDone(track, now);
            const rect = sampleReflowTrack(track, now);
            const tile = field.querySelector<HTMLElement>(`[data-bravais-slot="${key}"]`);
            if (tile) {
                writeTileRect(tile, rect);
                if (done) tile.removeAttribute(BRAVAIS_REFLOWING_ATTRIBUTE);
                else tile.setAttribute(BRAVAIS_REFLOWING_ATTRIBUTE, '');
            }
            const blockKey = blockKeyOf(key);
            touched.add(blockKey);
            if (done) {
                tracks.delete(key);
            } else {
                const rects = live.get(blockKey) ?? new Map<string, PlateRect>();
                rects.set(key, rect);
                live.set(blockKey, rects);
            }
        }
        // 底板：還有在動的塊按磁貼此刻的矩形挖洞，放完的塊寫回落定路徑（與 React 渲染的那份是同一個字串）。
        const plates = platesRef.current;
        for (const blockKey of touched) {
            const plate = findPlate(plates, blockKey);
            const svg = field.querySelector<SVGSVGElement>(`[data-bravais-plate-block="${blockKey}"]`);
            const path = svg?.querySelector('path');
            if (!plate || !svg || !path) continue;
            const rects = live.get(blockKey);
            const d = rects ? buildPlatePath(plate, plate.holes.map(hole => rects.get(hole.key) ?? hole.rect)) : plate.d;
            if (path.getAttribute('d') !== d) path.setAttribute('d', d);
            if (rects) svg.setAttribute(PLATE_LIVE_ATTRIBUTE, '');
            else svg.removeAttribute(PLATE_LIVE_ATTRIBUTE);
        }
        liveBlocksRef.current = new Set(live.keys());
    };

    const tick = (now: number) => {
        rafRef.current = 0;
        draw(now);
        if (tracksRef.current.size > 0) rafRef.current = requestAnimationFrame(tick);
    };

    useLayoutEffect(() => {
        const previous = previousRef.current;
        previousRef.current = reflow;
        if (previous === reflow) return;
        const now = performance.now();
        if (!enabled) {
            // 落定：還在動的寫到終點（React 已渲染終點，這裡只摘內聯樣式的中間值與標記）。
            for (const track of tracksRef.current.values()) track.start = now - BRAVAIS_REFLOW_MS;
            draw(now);
            return;
        }
        // 換了形狀時舊形狀上還在動的先作廢，不併進這次的規劃。
        if (fieldRef.current) dropStaleTracks(fieldRef.current);
        tracksRef.current = planReflowTracks(tracksRef.current, previous, reflow, now, getShape());
        // React 剛把外框寫成終點：繪製前拉回起點。
        draw(now);
        if (tracksRef.current.size > 0 && rafRef.current === 0) rafRef.current = requestAnimationFrame(tick);
    // tick / draw 只讀 ref。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [enabled, reflow]);

    useLayoutEffect(() => () => {
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
    }, []);
};
