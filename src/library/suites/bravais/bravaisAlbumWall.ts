import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { BLOCK_COLS, BLOCK_ROWS } from '../../../components/wall/blockTemplates';
import { getPitch } from '../../../components/wall/layout';
import { loadImagePixels } from '../../../utils/colorExtractor';
import { getCoverIdentity, getSizedCoverUrl } from '../../../utils/coverUrl';
import { BRAVAIS_METRICS } from './bravaisConstants';
import type { BravaisCoverArt, BravaisItem } from './bravaisLayer';
import { createRandom, hashPosterSeed } from './bravaisPosterComposition';

// src/library/suites/bravais/bravaisAlbumWall.ts
// 專輯海報旁那面牆上的曲目怎麼畫封面（has-album-wall，bravaisAlbumPoster.css）。兩種模式，按這張專輯裡的封面分：
// - 拼貼（mosaic）：所有曲目都是同一張封面（或沒有封面）——按塊切：每個塊（BLOCK_COLS × BLOCK_ROWS 格）鋪一整張封面，
//   鋪滿塊、居中（邊長 BRAVAIS_ALBUM_MOSAIC_PX，上下裁掉一點），塊裡的磁貼拼起來正好是一張；接縫落在塊與塊之間。
// - 碎片（shard）：有的曲目帶自己的封面（單曲）——每張封面第一次出現時完整畫出來；重複出現的、沒有封面的畫成從那張
//   封面上「有內容的地方」切下來的碎片（放大 2–3.5 倍，切點由曲目鍵定死），套海報的雙色調與網點，懸停與正在播放時還原。
// 「有內容的地方」：封面縮到 50×50 讀畫素（colorExtractor 的 loadImagePixels），按亮度梯度找出細節最多的幾塊
// （findCoverSpots），結果按封面快取；讀不到畫素（沒有 CORS 頭）時切點落在中心附近。
// 「同一張封面」按 getCoverIdentity 比：尺寸引數、網易雲的 p1/p2 主機、QQ/酷狗/酷我寫在路徑裡的尺寸都不算區別。
// 曲目順序不動。

const PITCH = getPitch(BRAVAIS_METRICS);
/** 一個塊裡磁貼佔的範圍（世界座標的畫素；塊尾那道縫不算）。 */
const MOSAIC_BLOCK_W = BLOCK_COLS * PITCH - BRAVAIS_METRICS.gap;
const MOSAIC_BLOCK_H = BLOCK_ROWS * PITCH - BRAVAIS_METRICS.gap;
/** 拼貼裡一張封面的邊長：鋪滿一個塊。 */
export const BRAVAIS_ALBUM_MOSAIC_PX = Math.max(MOSAIC_BLOCK_W, MOSAIC_BLOCK_H);
/** 碎片的放大倍數（相對磁貼長邊）。 */
const SHARD_ZOOM = [2, 3.5] as const;
const SPOT_COUNT = 6;
const SAMPLE_COVER_PX = 128;

/**
 * 给专辑墙上的曲目定封面画法（纯投影，不改顺序）。albumCoverUrl 是专辑封面；本地专辑（lendsToCoverless）是专辑借给
 * 没封面的歌的那张（集合描述的 automaticCoverUrl），没给时用曲目上借到的那张。
 */
export const assignAlbumCoverArt = (
    items: readonly BravaisItem[],
    albumCoverUrl: string | undefined,
    { lendsToCoverless = false }: { lendsToCoverless?: boolean } = {},
): readonly BravaisItem[] => {
    const albumUrl = albumCoverUrl || items.find(item => item.albumCoverLent && item.coverUrl)?.coverUrl;
    const ownCover = (item: BravaisItem) => (item.albumCoverLent ? '' : getCoverIdentity(item.coverUrl));
    const album = getCoverIdentity(albumUrl);
    const covers = new Set(items.map(ownCover).filter(Boolean));
    // 本地专辑的封面只借给没封面的歌：歌全都自带同一张封面时，专辑设了别的封面（自定义的）也还是拼它们自己那张。
    const albumIgnored = lendsToCoverless && items.every(item => ownCover(item));
    const single = covers.size === 0 || (covers.size === 1 && (albumIgnored || !album || covers.has(album)));
    if (single) {
        const url = (album && (covers.size === 0 || covers.has(album)) ? albumUrl : undefined)
            || items.find(item => ownCover(item))?.coverUrl;
        if (!url) return items;
        const art: BravaisCoverArt = { mode: 'mosaic', url };
        return items.map(item => ({ ...item, coverArt: art }));
    }
    const seen = new Set<string>();
    return items.map((item) => {
        const cover = ownCover(item);
        if (!cover) return albumUrl ? { ...item, coverUrl: albumUrl, coverArt: { mode: 'shard', url: albumUrl } } : item;
        if (!seen.has(cover)) {
            seen.add(cover);
            return item;
        }
        return { ...item, coverArt: { mode: 'shard', url: item.coverUrl! } };
    });
};

/** 一處有內容的地方（0–1，塊的中心）。 */
export type BravaisCoverSpot = { x: number; y: number };

const FALLBACK_SPOTS: readonly BravaisCoverSpot[] = [
    { x: 0.5, y: 0.5 }, { x: 0.35, y: 0.4 }, { x: 0.65, y: 0.6 }, { x: 0.4, y: 0.65 }, { x: 0.6, y: 0.35 },
];

/**
 * 正方形畫素（RGBA，side × side）裡細節最多的幾塊：亮度梯度在 window × window 的窗裡求和，窗按半窗步進，
 * 由高到低挑、彼此至少隔一個窗；全平的圖（沒有梯度）回退到中心附近。
 */
export const findCoverSpots = (pixels: Uint8ClampedArray, side: number, count = SPOT_COUNT): readonly BravaisCoverSpot[] => {
    const lum = new Float32Array(side * side);
    for (let index = 0; index < side * side; index += 1) {
        lum[index] = 0.2126 * pixels[index * 4] + 0.7152 * pixels[index * 4 + 1] + 0.0722 * pixels[index * 4 + 2];
    }
    const energy = new Float32Array(side * side);
    for (let y = 1; y < side - 1; y += 1) {
        for (let x = 1; x < side - 1; x += 1) {
            const index = y * side + x;
            energy[index] = Math.abs(lum[index + 1] - lum[index - 1]) + Math.abs(lum[index + side] - lum[index - side]);
        }
    }
    const window = Math.max(4, Math.round(side / 5));
    const step = Math.max(2, Math.round(window / 2));
    const candidates: { x: number; y: number; score: number }[] = [];
    for (let top = 0; top + window <= side; top += step) {
        for (let left = 0; left + window <= side; left += step) {
            let score = 0;
            for (let y = top; y < top + window; y += 1) for (let x = left; x < left + window; x += 1) score += energy[y * side + x];
            candidates.push({ x: (left + window / 2) / side, y: (top + window / 2) / side, score });
        }
    }
    candidates.sort((a, b) => b.score - a.score);
    if (!candidates.length || candidates[0].score <= 0) return FALLBACK_SPOTS.slice(0, count);
    const gap = window / side;
    const spots: BravaisCoverSpot[] = [];
    for (const candidate of candidates) {
        if (candidate.score <= 0) break;
        if (spots.some(spot => Math.max(Math.abs(spot.x - candidate.x), Math.abs(spot.y - candidate.y)) < gap)) continue;
        spots.push({ x: candidate.x, y: candidate.y });
        if (spots.length >= count) break;
    }
    return spots;
};

type Rect = { width: number; height: number };
export type BravaisArtPlacement = { size: number; x: number; y: number };

/** 拼貼：磁貼所在的塊（slot 鍵裡的塊座標）與它在世界裡的位置 → 背景偏移，塊里居中鋪滿的那張封面露出這一格。 */
export const mosaicPlacement = (rect: { x: number; y: number }, block: { column: number; row: number }): BravaisArtPlacement => {
    const size = BRAVAIS_ALBUM_MOSAIC_PX;
    const left = block.column * BLOCK_COLS * PITCH + (MOSAIC_BLOCK_W - size) / 2;
    const top = block.row * BLOCK_ROWS * PITCH + (MOSAIC_BLOCK_H - size) / 2;
    return { size, x: left - rect.x, y: top - rect.y };
};

/** 碎片：按種子挑一處、放大，把那一處放到磁貼中間（不露出封面以外）。 */
export const shardPlacement = (spots: readonly BravaisCoverSpot[], seed: string, rect: Rect): BravaisArtPlacement => {
    const random = createRandom(hashPosterSeed(`shard:${seed}`));
    const list = spots.length ? spots : FALLBACK_SPOTS;
    const spot = list[Math.floor(random() * list.length) % list.length];
    const size = Math.max(rect.width, rect.height) * (SHARD_ZOOM[0] + (SHARD_ZOOM[1] - SHARD_ZOOM[0]) * random());
    const clamp = (value: number, extent: number) => Math.min(0, Math.max(extent - size, value));
    return {
        size,
        x: clamp(rect.width / 2 - spot.x * size, rect.width),
        y: clamp(rect.height / 2 - spot.y * size, rect.height),
    };
};

// ---- 切點快取（按封面地址，含讀不到的） ----
const spotsByUrl = new Map<string, readonly BravaisCoverSpot[]>();
const pending = new Set<string>();
const listeners = new Map<string, Set<() => void>>();
const MAX_ENTRIES = 400;

const settle = (url: string, spots: readonly BravaisCoverSpot[]) => {
    pending.delete(url);
    spotsByUrl.set(url, spots);
    while (spotsByUrl.size > MAX_ENTRIES) {
        const oldest = spotsByUrl.keys().next().value as string | undefined;
        if (oldest === undefined) break;
        spotsByUrl.delete(oldest);
    }
    listeners.get(url)?.forEach(listener => listener());
};

const requestSpots = (url: string) => {
    if (spotsByUrl.has(url) || pending.has(url)) return;
    pending.add(url);
    void loadImagePixels(getSizedCoverUrl(url, SAMPLE_COVER_PX) || url, { silent: true })
        .catch(() => null)
        .then(pixels => settle(url, pixels ? findCoverSpots(pixels, Math.round(Math.sqrt(pixels.length / 4))) : FALLBACK_SPOTS));
};

const subscribeSpots = (url: string, listener: () => void) => {
    const set = listeners.get(url) ?? new Set<() => void>();
    set.add(listener);
    listeners.set(url, set);
    return () => {
        set.delete(listener);
        if (set.size === 0) listeners.delete(url);
    };
};

const NO_SUBSCRIPTION = () => () => { };

/** 一張封面的切點；還沒取到時是 undefined（碎片先不畫，露出底下的整張封面）。 */
export const useBravaisCoverSpots = (url: string | undefined): readonly BravaisCoverSpot[] | undefined => {
    const key = getCoverIdentity(url) ? url! : '';
    const subscribe = useCallback((listener: () => void) => (key ? subscribeSpots(key, listener) : NO_SUBSCRIPTION()), [key]);
    const spots = useSyncExternalStore(subscribe, () => (key ? spotsByUrl.get(key) : undefined));
    useEffect(() => {
        if (key) requestSpots(key);
    }, [key]);
    return spots;
};
