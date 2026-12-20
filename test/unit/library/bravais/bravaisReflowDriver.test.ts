import { describe, expect, it } from 'vitest';
import type { WallSection } from '@/components/app/lattice/wallLayout';
import { getBlockSlots } from '@/components/wall/wallSlots';
import { resolveFocusReflow } from '@/library/suites/bravais/bravaisDisplay';
import { BRAVAIS_REFLOW_MS } from '@/library/suites/bravais/bravaisReflowMotion';
import { BRAVAIS_BLOCK_SHAPE, createExploreShape, shapeSlotFromKey } from '@/library/suites/bravais/bravaisWallShape';
import { planReflowTracks, sampleReflowTrack, splitStaleTracks } from '@/library/suites/bravais/useBravaisReflowDriver';

// test/unit/library/bravais/bravaisReflowDriver.test.ts
// 聚焦卡塊內讓位的逐幀驅動（2026-10-09 起，磁貼外框與透光底板同一幀寫）：每個動的 slot 一條軌跡，起點是它此刻畫著的
// 矩形（被打斷時是即時矩形），終點是落定矩形；沒動的不進表；另一塊還沒放完的歸位照舊。
// 2026-10-18：軌跡記著排它時的形狀，牆換了形狀就作廢（探索頁展開一首歌再換頁籤，歸位還沒放完就換上塊形狀，
// 舊形狀的矩形被寫進新磁貼，那一塊疊在一起）。

const metrics = { cellSize: 128, gap: 8 };
const NONE = new Map();
const slots = getBlockSlots(0, 0, metrics);
const expandA = resolveFocusReflow(slots[0]!.key);
const expandB = resolveFocusReflow(slots[5]!.key);
const otherBlock = resolveFocusReflow(getBlockSlots(1, 0, metrics)[0]!.key);

describe('planReflowTracks', () => {
    it('expanding moves each re-geared slot from its resting rect to its reflowed rect', () => {
        const tracks = planReflowTracks(new Map(), NONE, expandA, 0);
        expect(tracks.size).toBeGreaterThan(0);
        for (const slot of slots) {
            const to = expandA.get(slot.key)!;
            const moved = to.x !== slot.x || to.y !== slot.y || to.width !== slot.width || to.height !== slot.height;
            expect(tracks.has(slot.key)).toBe(moved);
            if (!moved) continue;
            const track = tracks.get(slot.key)!;
            expect(track.from).toEqual({ x: slot.x, y: slot.y, width: slot.width, height: slot.height });
            expect(sampleReflowTrack(track, 0)).toEqual(track.from);
            expect(sampleReflowTrack(track, BRAVAIS_REFLOW_MS)).toEqual(track.to);
        }
    });

    it('an interruption starts from where the tile is drawn right now', () => {
        const first = planReflowTracks(new Map(), NONE, expandA, 0);
        const half = BRAVAIS_REFLOW_MS / 2;
        const second = planReflowTracks(first, expandA, expandB, half);
        for (const [key, track] of second) {
            const running = first.get(key);
            if (running) expect(track.from).toEqual(sampleReflowTrack(running, half));
            expect(expandB.get(key)).toMatchObject(track.to);
            expect(track.start).toBe(half);
        }
    });

    it('switching blocks keeps the old block returning while the new one opens; finished tracks drop out', () => {
        const opened = planReflowTracks(new Map(), NONE, expandA, 0);
        const switched = planReflowTracks(opened, expandA, otherBlock, BRAVAIS_REFLOW_MS * 2);
        const keys = [...switched.keys()];
        expect(keys.some(key => key.startsWith('0,0,'))).toBe(true);
        expect(keys.some(key => key.startsWith('1,0,'))).toBe(true);
        // 0,0 那一塊歸位的起點是它的讓位矩形（第一段早已放完）。
        for (const key of keys.filter(name => name.startsWith('0,0,'))) expect(expandA.get(key)).toMatchObject(switched.get(key)!.from);
        expect(planReflowTracks(switched, otherBlock, otherBlock, BRAVAIS_REFLOW_MS * 4).size).toBe(0);
    });

    it('stays within the start and end rects (the spring never overshoots)', () => {
        const [track] = planReflowTracks(new Map(), NONE, expandA, 0).values();
        for (let t = 0; t <= BRAVAIS_REFLOW_MS; t += BRAVAIS_REFLOW_MS / 50) {
            const rect = sampleReflowTrack(track!, t);
            expect(rect.x).toBeGreaterThanOrEqual(Math.min(track!.from.x, track!.to.x) - 1e-9);
            expect(rect.x).toBeLessThanOrEqual(Math.max(track!.from.x, track!.to.x) + 1e-9);
            expect(rect.width).toBeGreaterThanOrEqual(Math.min(track!.from.width, track!.to.width) - 1e-9);
            expect(rect.width).toBeLessThanOrEqual(Math.max(track!.from.width, track!.to.width) + 1e-9);
        }
    });
});

describe('splitStaleTracks', () => {
    const sections: WallSection[] = [
        { key: 'a', heading: 'A', entries: Array.from({ length: 8 }, (_, index) => ({ index, kind: 'song' as const })) },
        { key: 'b', heading: 'B', entries: Array.from({ length: 8 }, (_, index) => ({ index: index + 8, kind: 'playlist' as const })) },
    ];
    const explore = createExploreShape(sections, { column: 0, row: 0 });
    const grown = resolveFocusReflow('0,0,0', explore);
    // 探索頁上收起聚焦卡：歸位軌跡按探索形狀排。
    const collapsing = planReflowTracks(planReflowTracks(new Map(), NONE, grown, 0, explore), grown, NONE, BRAVAIS_REFLOW_MS * 2, explore);

    it('tracks remember the shape they were planned on', () => {
        expect(collapsing.size).toBeGreaterThan(0);
        for (const track of collapsing.values()) expect(track.shapeId).toBe(explore.id);
    });

    it('on the same shape every track keeps running', () => {
        const { live, settled } = splitStaleTracks(collapsing, NONE, explore);
        expect(settled.size).toBe(0);
        expect([...live.keys()]).toEqual([...collapsing.keys()]);
    });

    it('once the wall is on another shape, the old tracks drop and each tile settles on its rect in the new shape', () => {
        const { live, settled } = splitStaleTracks(collapsing, NONE, BRAVAIS_BLOCK_SHAPE);
        expect(live.size).toBe(0);
        expect([...settled.keys()]).toEqual([...collapsing.keys()]);
        for (const [key, rect] of settled) {
            const slot = shapeSlotFromKey(BRAVAIS_BLOCK_SHAPE, key);
            expect(rect).toEqual(slot ? { x: slot.x, y: slot.y, width: slot.width, height: slot.height } : null);
        }
    });

    it('a stale track is not carried into the next plan on the new shape', () => {
        const opened = planReflowTracks(collapsing, NONE, expandA, BRAVAIS_REFLOW_MS * 2);
        for (const track of opened.values()) expect(track.shapeId).toBe(BRAVAIS_BLOCK_SHAPE.id);
        for (const [key, track] of opened) expect(expandA.get(key)).toMatchObject(track.to);
    });
});
