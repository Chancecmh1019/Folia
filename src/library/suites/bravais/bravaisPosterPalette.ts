import { useEffect, useState } from 'react';
import type { Theme } from '../../../types';
import { mixColors, parseColorChannels } from '../../../utils/colorMix';
import { resolveTemperaPalette } from '../../../components/visualizer/tempera/temperaPalette';
import { extractRepresentativeColors } from '../../../utils/colorExtractor';
import { getSizedCoverUrl } from '../../../utils/coverUrl';
import type { BravaisItem } from './bravaisLayer';

// src/library/suites/bravais/bravaisPosterPalette.ts
// 歌手海報與旁邊那面牆共用的一套顏色：和凝彩一樣，從封面取色、走凝彩的漸變調色盤（resolveTemperaPalette 的 gradient：
// 每個封面色往主題方向混一點，再按明暗排到紙色 → 墨色的四檔階梯上）。取色的封面是這位歌手最火的三張專輯——熱門歌曲
// 是按熱度排的，取前幾首所屬專輯裡不重複的前三張封面；熱門歌曲沒有封面時退回牆上的專輯。
// 海報的底色、幾何形、虛影、立體字的殘影、碎字，牆上封面的那層色調，海報與牆之間的漸隱，都從這一套裡取（CSS 變數
// 寫在 stage 根節點上）。沒取到顏色（沒有封面、跨源讀不到畫素）時是 null，CSS 裡的灰色就是回退。

const SOURCE_COVER_COUNT = 3;
const SAMPLE_COVER_PX = 128;

/** 最火的三張專輯封面：熱門歌曲（按熱度）所屬專輯在前，不夠再用牆上的專輯。 */
export const resolvePosterPaletteSources = (items: readonly BravaisItem[]): string[] => {
    const urls: string[] = [];
    const add = (url: string | undefined) => {
        if (url && !urls.includes(url) && urls.length < SOURCE_COVER_COUNT) urls.push(url);
    };
    items.forEach(item => { if (item.kind === 'track') add(item.coverUrl); });
    items.forEach(item => { if (item.kind === 'album') add(item.coverUrl); });
    return urls;
};

export type BravaisPosterPalette = {
    /** 海報底色（中心）與壓暗的四周。 */
    ground: string;
    groundDeep: string;
    edge: string;
    /** 裝定妝照的幾何形裡墊底的顏色、它的虛影。 */
    shape: string;
    ghost: string;
    /** 立體殘影從淺到深的四層。 */
    extrude: readonly [string, string, string, string];
    /** 碎字。 */
    scrap: string;
    /** 牆上封面那層色調。 */
    wallTint: string;
};

/** 海報自己的「主題」：深色紙、淺色墨，主色與副色就是封面色（凝彩的 gradient 會把封面色往它們混一點）。 */
const posterTheme = (colors: readonly string[]): Theme => ({
    name: 'bravais-poster',
    backgroundColor: '#2b2b2e',
    primaryColor: '#f4f4f4',
    accentColor: colors[0],
    secondaryColor: colors[1] ?? colors[0],
    fontStyle: 'sans',
    animationIntensity: 'normal',
});

/** 封面色 → 海報的一套顏色。少於兩個顏色時沒有調色盤（回退到 CSS 裡的灰）。 */
export const resolveBravaisPosterPalette = (colors: readonly string[]): BravaisPosterPalette | null => {
    if (colors.length < 2) return null;
    const palette = resolveTemperaPalette(posterTheme(colors), { colorMode: 'gradient' }, [...colors]);
    const { paper, tone1, tone2, tone3 } = palette;
    return {
        ground: tone2,
        groundDeep: mixColors(tone1, tone2, 0.4),
        edge: mixColors(paper, tone1, 0.5),
        shape: mixColors(paper, tone1, 0.3),
        ghost: tone1,
        extrude: [tone3, mixColors(tone2, tone3, 0.5), tone2, tone1],
        scrap: tone3,
        wallTint: tone3,
    };
};

/**
 * 專輯海報的一套顏色（參考稿 album.png）：上半是淺色點陣紙、下半是一塊深色、標題是奶油色的立體大字、下劃線與
 * 主按鈕是強調色。同樣走凝彩的漸變調色盤，只是主題換成淺紙深墨：四檔階梯裡最深、最飽和的兩檔分別當色塊與強調色。
 * 右邊那面牆的雙色調（封面碎片 / 拼貼）也從這裡取：暗部 = 色塊，亮部 = 強調色。
 */
export type BravaisAlbumPalette = {
    paper: string;
    ink: string;
    block: string;
    blockDeep: string;
    title: string;
    extrude: readonly [string, string, string, string];
    accent: string;
};

const ALBUM_PAPER = '#efe9dc';
const ALBUM_INK = '#141210';

const channelsOf = (color: string) => parseColorChannels(color) ?? { r: 128, g: 128, b: 128 };
const luminanceOf = (color: string) => {
    const { r, g, b } = channelsOf(color);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const saturationOf = (color: string) => {
    const { r, g, b } = channelsOf(color);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    return max === 0 ? 0 : (max - min) / max;
};

export const resolveBravaisAlbumPalette = (colors: readonly string[]): BravaisAlbumPalette | null => {
    if (colors.length < 2) return null;
    const palette = resolveTemperaPalette(
        { ...posterTheme(colors), backgroundColor: ALBUM_PAPER, primaryColor: ALBUM_INK },
        { colorMode: 'gradient' },
        [...colors],
    );
    const tones = [palette.tone1, palette.tone2, palette.tone3, palette.tone4];
    // 色塊：最深的那檔（再往墨色壓一點，奶油色的字壓在上面才讀得清）。強調色：剩下幾檔（連同封面原色）裡又飽和、
    // 又和色塊差得開的那個——只看飽和度會挑到和色塊同一個藍，下劃線就看不見了。
    const darkest = [...tones].sort((a, b) => luminanceOf(a) - luminanceOf(b))[0];
    const block = mixColors(darkest, ALBUM_INK, 0.25);
    const distanceToBlock = (color: string) => {
        const a = channelsOf(color);
        const b = channelsOf(block);
        return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b) / 441;
    };
    const accent = [...tones.filter(tone => tone !== darkest), ...colors]
        .map(color => ({ color, score: saturationOf(color) * distanceToBlock(color) }))
        .sort((a, b) => b.score - a.score)[0]?.color ?? palette.accent;
    const title = mixColors(ALBUM_PAPER, accent, 0.12);
    return {
        paper: mixColors(ALBUM_PAPER, tones[0], 0.06),
        ink: ALBUM_INK,
        block,
        blockDeep: mixColors(block, ALBUM_INK, 0.45),
        title,
        extrude: [mixColors(title, block, 0.25), mixColors(title, block, 0.45), mixColors(title, block, 0.65), mixColors(block, ALBUM_INK, 0.3)],
        accent,
    };
};

/** 專輯調色盤 → stage 根節點上的 CSS 變數（專輯海報、縫的底、牆上碎片與拼貼的雙色調都讀它們）。 */
export const albumPaletteVars = (palette: BravaisAlbumPalette | null): Record<string, string> => (palette ? {
    '--bravais-album-paper': palette.paper,
    '--bravais-album-ink': palette.ink,
    '--bravais-album-block': palette.block,
    '--bravais-album-block-deep': palette.blockDeep,
    '--bravais-album-title': palette.title,
    '--bravais-album-extrude-1': palette.extrude[0],
    '--bravais-album-extrude-2': palette.extrude[1],
    '--bravais-album-extrude-3': palette.extrude[2],
    '--bravais-album-extrude-4': palette.extrude[3],
    '--bravais-album-accent': palette.accent,
} : {});

/** 幾張封面各取兩個代表色，交錯排（第一張的主色、第二張的主色、第三張的主色、第一張的次色……）。 */
export const interleavePosterColors = (perCover: readonly (readonly string[])[]) => {
    const out: string[] = [];
    for (let rank = 0; rank < 2; rank += 1) perCover.forEach(colors => { if (colors[rank]) out.push(colors[rank]); });
    return out;
};

/** 封面組合 → 調色盤（含取不到的 null），模組裡快取，同一位歌手 / 同一張專輯只取一次。 */
export type BravaisPosterPalettes = { artist: BravaisPosterPalette | null; album: BravaisAlbumPalette | null };
const cache = new Map<string, BravaisPosterPalettes | null>();
const ALBUM_SAMPLE_COLORS = 5;

export const useBravaisPosterPalette = (urls: readonly string[], enabled: boolean): BravaisPosterPalettes | null => {
    const key = enabled ? urls.join('\n') : '';
    const [palette, setPalette] = useState<BravaisPosterPalettes | null>(() => (key ? cache.get(key) ?? null : null));
    useEffect(() => {
        if (!key) {
            setPalette(null);
            return undefined;
        }
        if (cache.has(key)) {
            setPalette(cache.get(key) ?? null);
            return undefined;
        }
        let cancelled = false;
        const sample = (url: string, count: number) => extractRepresentativeColors(getSizedCoverUrl(url, SAMPLE_COVER_PX), count).catch(() => [] as string[]);
        // 專輯那套主要看第一張（專輯封面）：多取幾個色，強調色才挑得到封面上那一小塊亮色。
        Promise.all([Promise.all(urls.map(url => sample(url, 2))), urls[0] ? sample(urls[0], ALBUM_SAMPLE_COLORS) : []])
            .then(([perCover, lead]) => {
                const colors = interleavePosterColors(perCover);
                const artist = resolveBravaisPosterPalette(colors);
                const next = artist ? { artist, album: resolveBravaisAlbumPalette([...colors, ...lead.filter(color => !colors.includes(color))]) } : null;
                cache.set(key, next);
                if (!cancelled) setPalette(next);
            });
        return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key 已經編碼了 urls
    }, [key]);
    return palette;
};

/** 調色盤 → stage 根節點上的 CSS 變數（海報、牆的色調、漸隱都讀它們）。 */
export const posterPaletteVars = (palette: BravaisPosterPalette | null): Record<string, string> => (palette ? {
    '--bravais-poster-ground': palette.ground,
    '--bravais-poster-ground-deep': palette.groundDeep,
    '--bravais-poster-edge': palette.edge,
    '--bravais-poster-shape-fill': palette.shape,
    '--bravais-poster-ghost': palette.ghost,
    '--bravais-poster-extrude-1': palette.extrude[0],
    '--bravais-poster-extrude-2': palette.extrude[1],
    '--bravais-poster-extrude-3': palette.extrude[2],
    '--bravais-poster-extrude-4': palette.extrude[3],
    '--bravais-poster-scrap': palette.scrap,
    '--bravais-poster-wall-tint': palette.wallTint,
} : {});
