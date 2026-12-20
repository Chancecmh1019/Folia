import { describe, expect, it } from 'vitest';
import { SEAM_EDGE_MARGIN } from '@/components/wall/seamPlan';
import { getViewLineX } from '@/components/wall/wallView';
import { computeBravaisFrame, planPosterOpening, tiltEdgeRoom, type BravaisFrameInput } from '@/library/suites/bravais/bravaisFrame';
import { BRAVAIS_SEAM_FULL_WIDTH } from '@/library/suites/bravais/bravaisConstants';
import { tiltedScreenBox, resolveTiltedRevealCenter } from '@/library/suites/bravais/bravaisTiltReveal';

// test/unit/library/bravais/bravaisTiltReveal.test.ts
// 海報在場時的鍵盤讓位：按傾斜後畫出來的樣子讓磁貼完整可見（左右也挪，不再只上下）；能讓海報整張張開時優先，往回走時
// 海報重新張開。傾斜的資訊條（集合頁、首頁給了傾斜角時）走同一套演算法，只是縫貼邊要留邊距。

const view = { width: 1600, height: 900, scale: 0.76 };
const POSTER = 680;
const PAD = 24;
const INSET = 96;
const plan = planPosterOpening({ center: { x: 0, y: 0 }, view, width: POSTER });

const frameAt = (center = plan.center, tiltDeg = -10): BravaisFrameInput => ({
    center,
    view,
    anchorX: plan.anchorX,
    openWidth: POSTER,
    contentWidth: POSTER,
    hidden: false,
    poster: true,
    tiltDeg,
});

const tile = (dx: number, dy: number) => ({ x: plan.anchorX + dx, y: plan.center.y + dy, width: 200, height: 200 });

const reveal = (rect: ReturnType<typeof tile>, frame = frameAt()) => resolveTiltedRevealCenter({
    rect,
    frame,
    seamWidth: POSTER,
    pad: PAD,
    bottomInset: INSET,
});

const expectOnScreen = (rect: ReturnType<typeof tile>, frame: BravaisFrameInput) => {
    const box = tiltedScreenBox(rect, frame);
    expect(box.left).toBeGreaterThanOrEqual(PAD - 1);
    expect(box.right).toBeLessThanOrEqual(view.width - PAD + 1);
    expect(box.top).toBeGreaterThanOrEqual(PAD - 1);
    expect(box.bottom).toBeLessThanOrEqual(view.height - INSET + 1);
};

describe('poster reveal', () => {
    it('stays put when the tile already shows beside the open poster', () => {
        const rect = tile(150, -100);
        expectOnScreen(rect, frameAt());
        expect(reveal(rect)).toEqual(plan.center);
    });

    it('pans right to a tile past the right edge, measured on the tilted wall', () => {
        const rect = tile(3000, -100);
        expect(tiltedScreenBox(rect, frameAt()).right).toBeGreaterThan(view.width);
        const next = reveal(rect);
        expect(next.x).toBeGreaterThan(plan.center.x);
        expectOnScreen(rect, frameAt(next));
    });

    it('follows a tile that the tilt lifts above the top edge', () => {
        // 傾斜 −10° 時右邊的磁貼被抬高：沒傾斜時看得見的，傾斜後可能出了上緣。
        const rect = tile(1100, -480);
        expect(tiltedScreenBox(rect, frameAt(plan.center, 0)).top).toBeGreaterThan(-1);
        expect(tiltedScreenBox(rect, frameAt()).top).toBeLessThan(PAD);
        const next = reveal(rect);
        expectOnScreen(rect, frameAt(next));
    });

    it('reopens the poster when coming back to a tile that fits beside it', () => {
        const far = reveal(tile(3000, -100));
        const rect = tile(150, -100);
        const back = reveal(rect, frameAt(far));
        expect(back.x).toBeCloseTo(plan.center.x, 3);
        expectOnScreen(rect, frameAt(back));
    });

    it('works without the tilt (reduced motion)', () => {
        const rect = tile(3000, 600);
        const next = reveal(rect, frameAt(plan.center, 0));
        expectOnScreen(rect, frameAt(next, 0));
    });
});

describe('tilted info strip reveal', () => {
    // 集合頁的資訊條開在視口中間的一條塊邊界上、整層傾斜 −6°（不是海報：貼著視口邊會收窄）。
    const STRIP = BRAVAIS_SEAM_FULL_WIDTH;
    const anchorX = 0;
    const home = { x: 0, y: 0 };
    const stripFrame = (center = home, tiltDeg = -6): BravaisFrameInput => ({
        center,
        view,
        anchorX,
        openWidth: STRIP,
        contentWidth: STRIP,
        hidden: false,
        tiltDeg,
    });
    const stripReveal = (rect: ReturnType<typeof tile>, frame = stripFrame()) => resolveTiltedRevealCenter({
        rect,
        frame,
        seamWidth: STRIP,
        pad: PAD,
        bottomInset: INSET,
    });
    const tileAt = (dx: number, dy: number) => ({ x: anchorX + dx, y: dy, width: 200, height: 200 });

    it('stays put when the tile already shows on the tilted wall', () => {
        const rect = tileAt(300, -100);
        expectOnScreen(rect, stripFrame());
        expect(stripReveal(rect)).toEqual(home);
    });

    it('follows a tile that only the tilt pushes off the bottom edge', () => {
        // 縫左邊的磁貼被傾斜壓低：沒傾斜時在安全區之上，傾斜後出了下緣。
        const rect = tileAt(-900, 240);
        expect(tiltedScreenBox(rect, stripFrame(home, 0)).bottom).toBeLessThanOrEqual(view.height - INSET);
        expect(tiltedScreenBox(rect, stripFrame()).bottom).toBeGreaterThan(view.height - INSET);
        const next = stripReveal(rect);
        expectOnScreen(rect, stripFrame(next));
    });

    it('reopens the strip, edge margin included, when coming back to a tile that fits beside it', () => {
        // 相機在右邊：縫被視口左邊擠窄了（中線在螢幕 x = 100，整條張開要 150 + 邊距）。磁貼就在縫右邊、本來就看得見，
        // 不用挪也行；能讓縫整條張開時挪到那裡——縫的左緣離視口左邊正好留出 SEAM_EDGE_MARGIN 加傾斜要的那一段。
        const squeezed = { x: anchorX + (getViewLineX(view) - 100) / view.scale, y: 0 };
        expect(computeBravaisFrame(stripFrame(squeezed)).seam.width).toBeLessThan(STRIP - 1);
        const rect = tileAt(300, -100);
        expectOnScreen(rect, stripFrame(squeezed));
        const next = stripReveal(rect, stripFrame(squeezed));
        expect(next.x).toBeLessThan(squeezed.x);
        expectOnScreen(rect, stripFrame(next));
        const drawn = computeBravaisFrame(stripFrame(next));
        expect(drawn.seam.width).toBeCloseTo(STRIP);
        // 傾斜著多留一段：轉過去的上端不橫著出屏。
        expect(drawn.seam.x - drawn.seam.width / 2).toBeCloseTo(SEAM_EDGE_MARGIN + tiltEdgeRoom(view.height, -6), 0);
    });

    it('lets the strip go when the tile is too far to show beside it', () => {
        const rect = tileAt(4000, -100);
        const next = stripReveal(rect);
        expectOnScreen(rect, stripFrame(next));
        expect(computeBravaisFrame(stripFrame(next)).seam.width).toBeLessThan(STRIP);
    });
});
