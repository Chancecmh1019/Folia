import { describe, expect, it } from 'vitest';
import type { LibraryCollectionDescriptor } from '@/library/core/collection/collection.contract';
import { formatAlbumDuration, projectBravaisSeamAlbum } from '@/library/suites/bravais/bravaisAlbumModel';
import { resolveAlbumComposition } from '@/library/suites/bravais/bravaisPosterComposition';
import { albumPaletteVars, resolveBravaisAlbumPalette } from '@/library/suites/bravais/bravaisPosterPalette';
import { parseColorChannels } from '@/utils/colorMix';

// test/unit/library/bravais/bravaisAlbumPoster.test.ts
// 專輯海報：資訊只有專輯型別的集合有（詳情蓋在描述上、年份可以從發行時間裡取）；構圖按專輯定死；顏色是淺紙底、深色塊，
// 強調色挑封面上又飽和、又和色塊差得開的那個。

const labels = { kind: '专辑', trackCount: (count: number) => `${count} 首` };
// 線上歌手的規則在 catalogRefs 裡單測；這裡只認 catalogRef。
const resolveOnlineArtist = (_providerId: string, artist: { catalogRef?: { id: string | number } }) => artist.catalogRef?.id;
const collection = (patch: Partial<LibraryCollectionDescriptor>) => ({ id: 'c', name: 'Cedar', type: 'album', ...patch }) as unknown as LibraryCollectionDescriptor;

describe('album seam projection', () => {
    it('only exists for albums', () => {
        expect(projectBravaisSeamAlbum({ collection: collection({ type: 'playlist' }), detail: null, trackCount: 3, labels, resolveOnlineArtist })).toBeUndefined();
        expect(projectBravaisSeamAlbum({ collection: collection({}), detail: null, trackCount: 0, labels, resolveOnlineArtist })).toEqual({
            coverUrl: undefined, artists: [], kicker: '专辑', facts: [],
        });
    });

    it('lays the detail over the descriptor and reads the year from the release time', () => {
        const album = projectBravaisSeamAlbum({
            collection: collection({ coverUrl: 'a.jpg', artists: [{ id: '1', name: 'Old' }] } as Partial<LibraryCollectionDescriptor>),
            detail: { artists: [{ id: '2', name: 'Singer' }], publishedAt: Date.UTC(2021, 5, 1), albumDuration: 1830, albumGenre: 'Dream Pop' } as never,
            trackCount: 10,
            labels,
            resolveOnlineArtist,
        });
        expect(album).toEqual({ coverUrl: 'a.jpg', artists: [{ name: 'Singer', targetId: '2' }], kicker: '专辑 · 2021', facts: ['10 首', '30:30', 'Dream Pop'] });
    });

    // #1058：帶 id 的專輯歌手可以點開（本地的用實體 id，線上的帶著目錄引用）；只有一串名字時不能點。
    it('marks which album artists can be opened', () => {
        const project = (patch: Partial<LibraryCollectionDescriptor>) => projectBravaisSeamAlbum({ collection: collection(patch), detail: null, trackCount: 1, labels, resolveOnlineArtist })!.artists;
        expect(project({ artists: [{ id: 'raw', entityId: 'artist-entity', name: 'Local' }] } as Partial<LibraryCollectionDescriptor>))
            .toEqual([{ name: 'Local', targetId: 'artist-entity' }]);
        const catalogRef = { providerId: 'appleMusic', kind: 'artist', id: '7' };
        expect(project({ source: 'online', providerId: 'appleMusic', artists: [{ id: '7', name: 'Online', catalogRef }, { id: '3', name: 'Stand-in' }] } as Partial<LibraryCollectionDescriptor>))
            .toEqual([{ name: 'Online', targetId: '7', catalogRef }, { name: 'Stand-in' }]);
        expect(project({ source: 'navidrome', artists: [{ id: 'ar-1', name: 'Navi' }, { id: '', name: 'Unlinked' }] } as Partial<LibraryCollectionDescriptor>))
            .toEqual([{ name: 'Navi', targetId: 'ar-1' }, { name: 'Unlinked' }]);
        expect(project({ albumArtist: 'A, B' })).toEqual([{ name: 'A, B' }]);
    });

    // 單位是秒：超過 10000 秒（約 2 小時 47 分）的專輯以前被當成毫秒，顯示成十幾秒。
    it('formats durations in seconds, long albums included', () => {
        expect(formatAlbumDuration(245)).toBe('4:05');
        expect(formatAlbumDuration(3725)).toBe('1:02:05');
        expect(formatAlbumDuration(12_000)).toBe('3:20:00');
        expect(formatAlbumDuration(undefined)).toBe('');
        expect(formatAlbumDuration(0)).toBe('');
    });
});

describe('album poster composition', () => {
    it('is fixed per album and keeps the divider in the middle band', () => {
        expect(resolveAlbumComposition('album:x')).toEqual(resolveAlbumComposition('album:x'));
        for (let index = 0; index < 40; index += 1) {
            const { divider, coverDeg } = resolveAlbumComposition(`album:${index}`);
            expect(Math.min(divider.left, divider.right)).toBeGreaterThanOrEqual(44);
            expect(Math.max(divider.left, divider.right)).toBeLessThanOrEqual(62);
            expect(Math.abs(coverDeg)).toBeGreaterThanOrEqual(2.5);
        }
    });
});

describe('album palette', () => {
    const luminance = (color: string) => {
        const { r, g, b } = parseColorChannels(color)!;
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };

    it('needs at least two colours', () => {
        expect(resolveBravaisAlbumPalette(['#223366'])).toBeNull();
        expect(albumPaletteVars(null)).toEqual({});
    });

    it('puts light paper over a dark block and picks a vivid accent away from the block', () => {
        const palette = resolveBravaisAlbumPalette(['#2a3a6e', '#1c2850', '#e8e2d2', '#e4572e'])!;
        expect(luminance(palette.paper)).toBeGreaterThan(200);
        expect(luminance(palette.block)).toBeLessThan(80);
        const { r, g, b } = parseColorChannels(palette.accent)!;
        expect(r).toBeGreaterThan(g + 40);
        expect(r).toBeGreaterThan(b + 40);
        expect(albumPaletteVars(palette)['--bravais-album-accent']).toBe(palette.accent);
    });
});
