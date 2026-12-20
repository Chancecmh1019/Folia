import { describe, expect, it } from 'vitest';
import type { BravaisItem } from '@/library/suites/bravais/bravaisLayer';
import {
    hashPosterSeed,
    posterShapeClipPath,
    resolvePosterComposition,
    risePosterPoints,
} from '@/library/suites/bravais/bravaisPosterComposition';
import {
    interleavePosterColors,
    posterPaletteVars,
    resolveBravaisPosterPalette,
    resolvePosterPaletteSources,
} from '@/library/suites/bravais/bravaisPosterPalette';

// test/unit/library/bravais/bravaisPosterLook.test.ts
// 歌手海報的構圖與顏色：構圖按種子定死（同一個歌手每次一樣、換歌手會變，幾何形不壓到下面的文字區）；顏色從最火的三張
// 專輯封面取（熱門歌曲所屬專輯在前、去重、不夠再用牆上的專輯），走凝彩的漸變調色盤，取不到時回退到 CSS 的灰。

const track = (key: string, coverUrl?: string): BravaisItem => ({ key, kind: 'track', title: key, subtitle: '', badge: '', coverUrl });
const album = (key: string, coverUrl?: string): BravaisItem => ({ key, kind: 'album', title: key, subtitle: '', badge: '', coverUrl });

describe('poster composition', () => {
    it('is the same for the same artist and varies between artists', () => {
        expect(resolvePosterComposition('artist:a')).toEqual(resolvePosterComposition('artist:a'));
        const seeds = Array.from({ length: 24 }, (_, index) => `artist:${index}`);
        const shapes = new Set(seeds.map(seed => posterShapeClipPath(resolvePosterComposition(seed).shape)));
        expect(shapes.size).toBeGreaterThan(3);
    });

    it('keeps the shape in the upper part, clear of the name and the buttons, and never a triangle', () => {
        for (let index = 0; index < 64; index += 1) {
            const { shape, scraps, through } = resolvePosterComposition(`seed-${index}`);
            if (shape.kind === 'polygon') shape.points.forEach(([x, y]) => {
                expect(y).toBeLessThanOrEqual(76);
                expect(x).toBeGreaterThanOrEqual(0);
                expect(x).toBeLessThanOrEqual(100);
            });
            else expect(shape.cy).toBeLessThanOrEqual(40);
            expect(scraps).toHaveLength(2);
            // 沒有三角形（倒三角太像梗圖模板）：多邊形至少四個角。
            if (shape.kind === 'polygon') expect(shape.points.length).toBeGreaterThanOrEqual(4);
            expect(through).toHaveLength(2);
        }
    });

    it('keeps the scrap words in the upper half, apart vertically', () => {
        for (let index = 0; index < 64; index += 1) {
            const { scraps } = resolvePosterComposition(`seed-${index}`);
            for (let a = 0; a < scraps.length; a += 1) for (let b = a + 1; b < scraps.length; b += 1) {
                expect(Math.abs(scraps[a].y - scraps[b].y)).toBeGreaterThanOrEqual(10);
            }
            // 都在上半，不壓在熱門歌與按鈕底下。
            scraps.forEach(scrap => expect(scrap.y).toBeLessThan(50));
        }
    });

    it('extends shapes that touch the top edge up along their own sides', () => {
        // 側邊是豎的：直接往上；斜的：沿斜邊繼續走（[18,0]→[46,74] 這條線在 y = -74 處 x = -10）。
        expect(risePosterPoints([[18, 0], [100, 0], [100, 58], [46, 74]], 74)).toEqual([[-10, -74], [100, -74], [100, 58], [46, 74]]);
        // 不貼上緣的點不動。
        expect(risePosterPoints([[10, 5], [90, 5], [50, 60]])).toEqual([[10, 5], [90, 5], [50, 60]]);
    });

    it('hashes strings to stable 32-bit seeds', () => {
        expect(hashPosterSeed('artist:a')).toBe(hashPosterSeed('artist:a'));
        expect(hashPosterSeed('artist:a')).not.toBe(hashPosterSeed('artist:b'));
    });
});

describe('poster palette', () => {
    it('takes the covers of the top songs first, deduplicated, then the albums on the wall', () => {
        const items = [track('t1', 'a.jpg'), track('t2', 'a.jpg'), track('t3'), track('t4', 'b.jpg'), album('al1', 'c.jpg'), album('al2', 'd.jpg')];
        expect(resolvePosterPaletteSources(items)).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
        expect(resolvePosterPaletteSources([track('t1')])).toEqual([]);
    });

    it('interleaves the main colour of each cover before the second ones', () => {
        expect(interleavePosterColors([['#a1', '#a2'], ['#b1', '#b2'], ['#c1']])).toEqual(['#a1', '#b1', '#c1', '#a2', '#b2']);
    });

    it('builds the shared colours from the covers, and falls back without enough colour', () => {
        expect(resolveBravaisPosterPalette(['#c0392b'])).toBeNull();
        expect(posterPaletteVars(null)).toEqual({});
        const palette = resolveBravaisPosterPalette(['#c0392b', '#2c3e50', '#f1c40f'])!;
        expect(palette.extrude).toHaveLength(4);
        const vars = posterPaletteVars(palette);
        expect(vars['--bravais-poster-ground']).toBe(palette.ground);
        expect(vars['--bravais-poster-wall-tint']).toBe(palette.wallTint);
    });
});
