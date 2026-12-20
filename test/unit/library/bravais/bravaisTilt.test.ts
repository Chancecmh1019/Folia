import { describe, expect, it } from 'vitest';
import { BRAVAIS_TILT_DEG } from '@/library/suites/bravais/bravaisConstants';
import { reanchorLift, rotateAround, seamPlanEdge, seamTiltInsets, tiltEdgeRoom, type BravaisFrameInput } from '@/library/suites/bravais/bravaisFrame';
import { tiltedScreenBox } from '@/library/suites/bravais/bravaisTiltReveal';
import { resolveBravaisTiltDeg, resolveBravaisTiltPage, type BravaisTiltInput } from '@/library/suites/bravais/bravaisTilt';

// test/unit/library/bravais/bravaisTilt.test.ts
// 整層的傾斜角：哪一套縫的內容算哪一種頁面（首頁 / 集合頁 / 海報，各取 BRAVAIS_TILT_DEG 裡的角度），什麼時候不傾斜
// （面板、表單、搜尋框、摺疊、橫向的縫、合上的縫、有限拼貼、降低動態效果），以及傾斜的資訊條裡內容上下縮排多少。

const input = (patch: Partial<BravaisTiltInput> = {}): BravaisTiltInput => ({
    variant: 'poster',
    openWidth: 600,
    targetAxis: 'x',
    renderedAxis: 'x',
    finite: false,
    reducedMotion: false,
    collectionTilt: true,
    ...patch,
});

// 每一格角度都不一樣、都不是 0：出廠的表裡首頁與集合頁是 0，拿它測分不清「取了這一格」和「沒傾斜」。
const TABLE = { home: -4, collection: -6, poster: -10 };
const tilt = (patch: Partial<BravaisTiltInput> = {}) => resolveBravaisTiltDeg(input(patch), TABLE);

describe('resolveBravaisTiltPage', () => {
    it('groups the seam contents by page kind', () => {
        expect(resolveBravaisTiltPage('poster')).toBe('poster');
        expect(resolveBravaisTiltPage('home')).toBe('home');
        expect(resolveBravaisTiltPage('home-spine')).toBe('home');
        expect(resolveBravaisTiltPage('home-wide')).toBe('home');
        expect(resolveBravaisTiltPage('full')).toBe('collection');
        expect(resolveBravaisTiltPage('spine')).toBe('collection');
    });

    it('keeps panels, forms, the home search and the folded seam upright', () => {
        for (const variant of ['panel', 'form', 'search', 'none'] as const) {
            expect(resolveBravaisTiltPage(variant)).toBeNull();
            expect(tilt({ variant })).toBe(0);
        }
    });
});

describe('resolveBravaisTiltDeg', () => {
    it('takes each page kind from its own entry of the table', () => {
        expect(tilt({ variant: 'poster' })).toBe(-10);
        expect(tilt({ variant: 'home' })).toBe(-4);
        expect(tilt({ variant: 'home-spine' })).toBe(-4);
        expect(tilt({ variant: 'full' })).toBe(-6);
        expect(tilt({ variant: 'spine' })).toBe(-6);
    });

    it('reads the shipped table by default: the home stays upright, playlists lean a little, the poster the most', () => {
        expect(BRAVAIS_TILT_DEG).toEqual({ home: 0, collection: -4, poster: -10 });
        expect(resolveBravaisTiltDeg(input({ variant: 'poster' }))).toBe(-10);
        expect(resolveBravaisTiltDeg(input({ variant: 'home' }))).toBe(0);
        expect(resolveBravaisTiltDeg(input({ variant: 'full' }))).toBe(-4);
        expect(resolveBravaisTiltDeg(input({ variant: 'spine' }))).toBe(-4);
    });

    // 下面每一條只動一個條件，其餘都是「會傾斜」的樣子（集合頁的資訊條，表裡 −6）。
    it('straightens while the seam is shut', () => {
        expect(tilt({ variant: 'full', openWidth: 0 })).toBe(0);
    });

    it('keeps collection pages upright when collection tilt is off, the home and poster still follow the table', () => {
        expect(tilt({ variant: 'full', collectionTilt: false })).toBe(0);
        expect(tilt({ variant: 'spine', collectionTilt: false })).toBe(0);
        expect(tilt({ variant: 'poster', collectionTilt: false })).toBe(-10);
        expect(tilt({ variant: 'home', collectionTilt: false })).toBe(-4);
    });

    it('straightens with reduced motion', () => {
        expect(tilt({ variant: 'full', reducedMotion: true })).toBe(0);
    });

    it('straightens on a finite wall (a filter is on)', () => {
        expect(tilt({ variant: 'full', finite: true })).toBe(0);
        expect(tilt({ variant: 'home', finite: true })).toBe(0);
    });

    it('does not tilt a seam that is going to run across, even before the upright one has left', () => {
        expect(tilt({ variant: 'full', targetAxis: 'y', renderedAxis: 'x' })).toBe(0);
        expect(tilt({ variant: 'full', targetAxis: null, renderedAxis: 'x' })).toBe(0);
    });

    it('waits for a row strip to close before turning for the upright seam that replaces it', () => {
        expect(tilt({ variant: 'full', targetAxis: 'x', renderedAxis: 'y' })).toBe(0);
        expect(tilt({ variant: 'full', targetAxis: 'x', renderedAxis: null })).toBe(-6);
        expect(tilt({ variant: 'full', targetAxis: 'x', renderedAxis: 'x' })).toBe(-6);
    });
});

describe('rotateAround', () => {
    it('turns like CSS rotate: positive is clockwise on a y-down screen', () => {
        const turned = rotateAround(110, 50, { pivotX: 100, pivotY: 50 }, 90);
        expect(turned.x).toBeCloseTo(100);
        expect(turned.y).toBeCloseTo(60);
    });

    it('leaves the pivot and an untilted point alone', () => {
        expect(rotateAround(100, 50, { pivotX: 100, pivotY: 50 }, -10)).toEqual({ x: 100, y: 50 });
        expect(rotateAround(7, 9, { pivotX: 100, pivotY: 50 }, 0)).toEqual({ x: 7, y: 9 });
    });
});

describe('seamTiltInsets', () => {
    // 內容那一列（右緣是轉軸所在的縫右緣，寬 width，上下各縮排 insets）轉過去之後四個角的螢幕 y。
    const cornerYs = (width: number, height: number, deg: number) => {
        const { top, bottom } = seamTiltInsets({ width, height, deg });
        const pivot = { pivotX: width, pivotY: height / 2 };
        return [[0, top], [width, top], [0, height - bottom], [width, height - bottom]].map(([x, y]) => rotateAround(x, y, pivot, deg).y);
    };

    it('does nothing without a tilt', () => {
        expect(seamTiltInsets({ width: 300, height: 900, deg: 0 })).toEqual({ top: 0, bottom: 0 });
    });

    it('keeps all four corners of the content between the top and bottom edges', () => {
        for (const deg of [-10, -4, 3, 10]) {
            for (const [width, height] of [[300, 900], [120, 700], [64, 1300]]) {
                for (const y of cornerYs(width, height, deg)) {
                    expect(y).toBeGreaterThanOrEqual(-0.01);
                    expect(y).toBeLessThanOrEqual(height + 0.01);
                }
            }
        }
    });

    it('insets the side whose corner the turn pushes out, and no more than that', () => {
        // 逆時針（負）：左下角往下掉；順時針：左上角往上翹。
        const counter = seamTiltInsets({ width: 300, height: 900, deg: -10 });
        expect(counter.top).toBe(0);
        expect(counter.bottom).toBeGreaterThan(40);
        expect(counter.bottom).toBeLessThan(50);
        const clockwise = seamTiltInsets({ width: 300, height: 900, deg: 10 });
        expect(clockwise.bottom).toBe(0);
        expect(clockwise.top).toBeCloseTo(counter.bottom);
    });

    it('grows from nothing with the angle, so the content does not jump when the turn starts', () => {
        expect(seamTiltInsets({ width: 300, height: 900, deg: -0.05 }).bottom).toBeLessThan(0.5);
    });
});

describe('reanchorLift', () => {
    const view = { width: 1440, height: 900, scale: 0.76 };
    const frameAt = (patch: Partial<BravaisFrameInput> = {}): BravaisFrameInput => ({
        center: { x: 0, y: 0 },
        view,
        anchorX: 3000,
        openWidth: 0,
        contentWidth: 300,
        hidden: false,
        tiltDeg: -4,
        ...patch,
    });
    /** 一個世界點此刻畫在螢幕上的哪裡（兩半牆的讓位、傾斜與墊的那一截都算上）。 */
    const drawn = (frame: BravaisFrameInput, x: number, y: number) => {
        const box = tiltedScreenBox({ x, y, width: 0, height: 0 }, frame);
        return { x: box.left, y: box.top };
    };
    // 縫被拖到右邊 3000 世界單位外（收起了），在視口裡另一條塊邊界上重新裂開。
    const next = 0;
    const pivotShift = (3000 - next) * view.scale;

    it('is nothing without a tilt, without a seam, or when the anchor does not move', () => {
        expect(reanchorLift(frameAt({ tiltDeg: 0 }), next)).toBe(0);
        expect(reanchorLift(frameAt({ anchorX: null }), next)).toBe(0);
        expect(reanchorLift(frameAt(), null)).toBe(0);
        expect(reanchorLift(frameAt(), 3000)).toBeCloseTo(0);
    });

    it('keeps the wall where it was when the anchor jumps under a tilt', () => {
        for (const tiltDeg of [-4, -10, 6]) {
            const before = frameAt({ tiltDeg });
            const lift = reanchorLift(before, next);
            // 牆上的一點（兩條錨點都在它右邊，落在同一半面）。
            const [x, y] = [-600, 250];
            const from = drawn(before, x, y);
            const jumped = drawn({ ...before, anchorX: next }, x, y);
            const held = drawn({ ...before, anchorX: next, liftY: lift }, x, y);
            // 不墊：順著紙的豎向跳了約 支點挪的距離 × |sin|。
            expect(Math.hypot(jumped.x - from.x, jumped.y - from.y)).toBeGreaterThan(pivotShift * Math.abs(Math.sin(tiltDeg * Math.PI / 180)) * 0.95);
            // 墊上：只剩垂直於紙豎向的那一點（支點挪的距離 × (1 − cos)）。
            const left = Math.hypot(held.x - from.x, held.y - from.y);
            expect(left).toBeLessThanOrEqual(pivotShift * (1 - Math.cos(tiltDeg * Math.PI / 180)) + 0.01);
        }
    });

    it('measures the pivot as it is drawn at that moment, opening included', () => {
        // 新縫立刻張著 300（開口沒有歸零）：支點還多挪了半個開口。
        const closed = reanchorLift(frameAt(), next);
        const open = reanchorLift(frameAt({ openWidth: 300 }), next);
        expect(open - closed).toBeCloseTo(150 * Math.sin(-4 * Math.PI / 180));
    });
});

describe('tiltEdgeRoom', () => {
    it('is the sideways reach of a tilted seam end: half the viewport height times |sin|', () => {
        expect(tiltEdgeRoom(900, 0)).toBe(0);
        expect(tiltEdgeRoom(900, -4)).toBeCloseTo(450 * Math.sin(4 * Math.PI / 180));
        expect(tiltEdgeRoom(900, 4)).toBeCloseTo(tiltEdgeRoom(900, -4));
    });

    it('covers how far the ends of a tilted strip lean out past its own left and right edges', () => {
        // 縫的右緣半高是轉軸。逆時針（負）：上端往左、下端往右；往外探出縫自己左右緣的距離不超過它。
        const [width, height, deg] = [300, 900, -4];
        const pivot = { pivotX: width, pivotY: height / 2 };
        const room = tiltEdgeRoom(height, deg);
        const xs = [[0, 0], [width, 0], [0, height], [width, height]].map(([x, y]) => rotateAround(x, y, pivot, deg).x);
        expect(0 - Math.min(...xs)).toBeGreaterThan(room * 0.9);
        expect(0 - Math.min(...xs)).toBeLessThanOrEqual(room + 0.01);
        expect(Math.max(...xs) - width).toBeGreaterThan(room * 0.9);
        expect(Math.max(...xs) - width).toBeLessThanOrEqual(room + 0.01);
    });

    it('is added to the planning margin only when the viewport has room for it on both sides', () => {
        const room = tiltEdgeRoom(900, -4);
        expect(seamPlanEdge({ view: { width: 1440, height: 900 }, openWidth: 300, tiltDeg: -4, edge: 14 })).toBeCloseTo(14 + room);
        expect(seamPlanEdge({ view: { width: 1440, height: 900 }, openWidth: 300, tiltDeg: 0, edge: 14 })).toBe(14);
        // 正好放得下 / 差一點放不下。
        const fits = 300 + 2 * (14 + room);
        expect(seamPlanEdge({ view: { width: fits, height: 900 }, openWidth: 300, tiltDeg: -4, edge: 14 })).toBeCloseTo(14 + room);
        expect(seamPlanEdge({ view: { width: fits - 1, height: 900 }, openWidth: 300, tiltDeg: -4, edge: 14 })).toBe(14);
    });
});
