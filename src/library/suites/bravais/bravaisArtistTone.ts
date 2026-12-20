import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { loadImagePixels } from '../../../utils/colorExtractor';
import { getSizedCoverUrl } from '../../../utils/coverUrl';
import { rgbToHsl, type Rgb } from '../../../utils/themeColorMath';

// src/library/suites/bravais/bravaisArtistTone.ts
// 歌手雙色調人像的亮端「取自頭像」（設計稿 §7.7）：頭像的平均色 → 同色相、提飽和提亮度的一色 hsl(h 62% 66%)。
// - 取色複用 utils/colorExtractor 的 loadImagePixels（匿名跨源請求、縮到 50×50 讀畫素）；讀不到（載入失敗、沒有 CORS
//   頭、畫布被汙染）或頭像幾乎沒有色相（黑白照）時結果是 null，磁貼回退到主題強調色（CSS 裡的預設值）。
// - 結果按頭像 URL 快取在模組裡（含失敗），同一個頭像在牆上出現多少次、翻牌多少次都只取一次；同時最多取 3 張，
//   其餘排隊。牆的首幀不等它：沒有結果時先畫回退色，結果到了磁貼只換一個 CSS 變數，由 CSS 過渡過去。

/** 取色用的頭像尺寸（與牆上最小的封面檔同一檔，多半已經在快取裡）。 */
const SAMPLE_COVER_PX = 256;
const MAX_ACTIVE = 3;
const MAX_ENTRIES = 800;
/** 平均色的色度（max − min，0–1）低於它就當沒有色相：黑白照取不出「同色相」，回退強調色。 */
const MIN_CHROMA = 0.04;

/** 畫素的平均色（跳過半透明的畫素）；沒有可用畫素時為 null。 */
export const averagePixelColor = (pixels: Uint8ClampedArray): Rgb | null => {
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    for (let index = 0; index < pixels.length; index += 4) {
        if (pixels[index + 3] < 128) continue;
        r += pixels[index];
        g += pixels[index + 1];
        b += pixels[index + 2];
        count += 1;
    }
    return count ? { r: r / count, g: g / count, b: b / count } : null;
};

/** 平均色 → 雙色調的亮端：同色相、飽和 62%、亮度 66%；幾乎沒有色相時為 null（回退強調色）。 */
export const resolveArtistToneLight = (average: Rgb): string | null => {
    const chroma = (Math.max(average.r, average.g, average.b) - Math.min(average.r, average.g, average.b)) / 255;
    if (!(chroma >= MIN_CHROMA)) return null;
    return `hsl(${Math.round(rgbToHsl(average).h)} 62% 66%)`;
};

/**
 * 取色結果：顏色 = 取到了；null = 取不到（沒有 CORS 頭、黑白照……），回退強調色；false = 頭像本身載入不出來（壞地址），
 * 磁貼不畫人像層（與任何載入不出來的封面一樣露出空卡底色）。
 */
export type BravaisArtistTone = string | null | false;

/** url → 取色結果。沒有條目 = 還沒取。 */
const tones = new Map<string, BravaisArtistTone>();
const listeners = new Map<string, Set<() => void>>();
const queued: string[] = [];
const pending = new Set<string>();
let active = 0;

const settle = (url: string, tone: BravaisArtistTone) => {
    tones.delete(url);
    tones.set(url, tone);
    while (tones.size > MAX_ENTRIES) {
        const oldest = tones.keys().next().value as string | undefined;
        if (oldest === undefined) break;
        tones.delete(oldest);
    }
    listeners.get(url)?.forEach(listener => listener());
};

/** 不帶 CORS 再載入一次：分清「圖片本身壞了」與「只是讀不了畫素」（多半命中海報已經載入過的那份快取）。 */
const imageLoads = (url: string): Promise<boolean> => new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(true);
    image.onerror = () => resolve(false);
    image.src = url;
});

/** 取一張頭像的亮端（不經快取；佇列用）。 */
export const sampleArtistTone = async (url: string): Promise<BravaisArtistTone> => {
    const sampleUrl = getSizedCoverUrl(url, SAMPLE_COVER_PX) || url;
    const pixels = await loadImagePixels(sampleUrl, { silent: true });
    if (!pixels) return (await imageLoads(sampleUrl)) ? null : false;
    const average = averagePixelColor(pixels);
    return average ? resolveArtistToneLight(average) : null;
};

const pump = () => {
    while (active < MAX_ACTIVE && queued.length > 0) {
        const url = queued.shift()!;
        active += 1;
        void sampleArtistTone(url)
            .catch(() => null)
            .then((tone) => {
                active -= 1;
                pending.delete(url);
                settle(url, tone);
                pump();
            });
    }
};

/** 此刻快取裡的結果；undefined = 還沒取 / 在取。 */
export const peekArtistTone = (url: string): BravaisArtistTone | undefined => tones.get(url);

/** 排隊取色（已快取或正在取的不重複取）。 */
export const requestArtistTone = (url: string) => {
    if (!url || tones.has(url) || pending.has(url)) return;
    pending.add(url);
    queued.push(url);
    pump();
};

const subscribeTone = (url: string, listener: () => void) => {
    const set = listeners.get(url) ?? new Set<() => void>();
    set.add(listener);
    listeners.set(url, set);
    return () => {
        set.delete(listener);
        if (set.size === 0) listeners.delete(url);
    };
};

const NO_SUBSCRIPTION = () => () => { };

/**
 * 一張歌手磁貼的取色結果：沒有頭像 → null（回退，人像層畫在程式生成的漸變上）；還沒取到 → undefined（先畫回退色）；
 * 取到 → 顏色；頭像載入不出來 → false。enabled 為假（不是歌手、全透明檔不畫人像）時什麼都不做。
 */
export const useBravaisArtistTone = (coverUrl: string | undefined, enabled: boolean): BravaisArtistTone | undefined => {
    const url = enabled ? coverUrl ?? '' : '';
    const subscribe = useCallback((listener: () => void) => (url ? subscribeTone(url, listener) : NO_SUBSCRIPTION()), [url]);
    const tone = useSyncExternalStore(subscribe, () => (url ? tones.get(url) : undefined));
    useEffect(() => {
        if (url) requestArtistTone(url);
    }, [url]);
    if (!enabled) return undefined;
    return url ? tone : null;
};
