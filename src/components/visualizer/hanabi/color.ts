// Copyright (c) 2026 chthollyphile
import type { Theme } from '../../../types';
import { parseColorChannels } from '../../../utils/colorMix';
import type { HanabiPalette, HanabiTuning, PaletteRole } from './types';

// src/components/visualizer/hanabi/color.ts
// 花火的調色盤：預設的 PaletteRole（日式 PV 的高飽和平塗色、夜空裡的煙花色）× 主題色 × tuning.colorMode → HanabiPalette。
// 色塊上的字色按亮度自動選，並把色塊調到與字色有足夠的對比度。

type Rgb = [number, number, number];

const rgbOfHex = (hex: number): Rgb => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];

export const hexOfRgb = (rgb: Rgb) => {
    const c = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
    return (c(rgb[0]) << 16) | (c(rgb[1]) << 8) | c(rgb[2]);
};

export const cssOfHex = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;

const rgbOfCss = (color: string | undefined): Rgb | null => {
    const channels = color ? parseColorChannels(color) : null;
    return channels ? [channels.r / 255, channels.g / 255, channels.b / 255] : null;
};

/** 0xRRGGBB，解析失敗返回 fallback。 */
export const hexOfCss = (color: string | undefined, fallback: number) => {
    const rgb = rgbOfCss(color);
    return rgb ? hexOfRgb(rgb) : fallback;
};

// ─── HSL ───────────────────────────────────────────────────────────────

type Hsl = [number, number, number];

const toHsl = ([r, g, b]: Rgb): Hsl => {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h / 6, s, l];
};

const toRgb = ([h, s, l]: Hsl): Rgb => {
    if (s === 0) return [l, l, l];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const channel = (t: number) => {
        const x = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
        if (x < 1 / 6) return p + (q - p) * 6 * x;
        if (x < 1 / 2) return q;
        if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
        return p;
    };
    return [channel(h + 1 / 3), channel(h), channel(h - 1 / 3)];
};

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** 色相沿最短方向往 target 轉 amount。 */
const mixHue = (from: number, to: number, amount: number) => {
    let delta = to - from;
    if (delta > 0.5) delta -= 1;
    if (delta < -0.5) delta += 1;
    return (from + delta * amount + 1) % 1;
};

/** 調成煙花色：飽和度至少 sat、亮度落在 [minL, maxL]。 */
const vivid = (hex: number, sat: number, minL: number, maxL: number) => {
    const [h, s, l] = toHsl(rgbOfHex(hex));
    // 灰色（沒有色相）保持灰，只抬亮度。
    const saturation = s < 0.05 ? s : Math.max(s, sat);
    return hexOfRgb(toRgb([h, saturation, Math.min(maxL, Math.max(minL, l))]));
};

// ─── 對比度 ─────────────────────────────────────────────────────────────

const linear = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

export const relativeLuminance = (hex: number) => {
    const [r, g, b] = rgbOfHex(hex);
    return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
};

export const contrastRatio = (a: number, b: number) => {
    const la = relativeLuminance(a);
    const lb = relativeLuminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

/** 色塊上的深色字：深梅紫，比純黑軟，和拼貼件的字同色。 */
const DARK_INK = 0x2b1f3d;
const LIGHT_INK = 0xffffff;
/** 色塊與字色的最低對比度。 */
export const MIN_BLOCK_CONTRAST = 3.2;

/** 把色塊的亮度朝遠離字色的方向推，直到對比度夠（最多推到頭）。 */
const separate = (block: number, ink: number) => {
    if (contrastRatio(block, ink) >= MIN_BLOCK_CONTRAST) return block;
    const [h, s, l] = toHsl(rgbOfHex(block));
    const darker = relativeLuminance(ink) > 0.5;
    for (let step = 1; step <= 20; step += 1) {
        const next = hexOfRgb(toRgb([h, s, clamp01(darker ? l - step * 0.04 : l + step * 0.04)]));
        if (contrastRatio(next, ink) >= MIN_BLOCK_CONTRAST) return next;
    }
    return darker ? 0x000000 : 0xffffff;
};

/**
 * 把 color 的亮度往遠離 against 的方向推（色相、飽和度不變），直到對比度達到 min；兩個方向都試，取先夠的那個。
 * 推到頭也不夠時退回黑 / 白裡對比度高的那個。
 */
export const ensureContrast = (color: number, against: number, min: number) => {
    if (contrastRatio(color, against) >= min) return color;
    const [h, s, l] = toHsl(rgbOfHex(color));
    // 底色偏亮時先試變暗，偏暗時先試變亮。
    const directions = relativeLuminance(against) > 0.18 ? [-1, 1] : [1, -1];
    for (let step = 1; step <= 25; step += 1) {
        for (const direction of directions) {
            const next = hexOfRgb(toRgb([h, s, clamp01(l + direction * step * 0.04)]));
            if (contrastRatio(next, against) >= min) return next;
        }
    }
    return contrastRatio(0x000000, against) >= contrastRatio(0xffffff, against) ? 0x000000 : 0xffffff;
};

/** 被唱到時變的顏色與字底的最低對比度；閃一下、翻牌背面只有一瞬，要求低一些。 */
export const MIN_SUNG_CONTRAST = 3;
export const MIN_FLASH_CONTRAST = 2;

/** 字後面沒有色塊時的底：paper 是與背景反差的那一頭，底就取另一頭（深色夜空 / 淺色背景）。 */
export const hanabiBackdropOf = (palette: HanabiPalette) => (relativeLuminance(palette.paper) > 0.5 ? 0x0b0d24 : 0xf3efe9);

export interface HanabiGlyphColors {
    /** 平時的字色（色塊上的墨色 / 紙白，或關鍵字色）。 */
    ink: number;
    /** 被唱到時變成的顏色（sing: color）、下劃線的顏色。 */
    sung: number;
    /** 閃一下的顏色（sing: flash）。 */
    flash: number;
    /** 翻牌入場轉到背面時的顏色。 */
    back: number;
}

/**
 * 一個字的幾種顏色，都按它身後的色塊（under，沒有色塊時是 hanabiBackdropOf）來挑：平時的字色推到與色塊對比度夠；
 * 被唱到的顏色在強調色、煙花色、輝光色裡挑第一個與色塊對比度夠、又和平時字色分得開的，都不夠時把強調色推開。
 * 「混合」配色下第一塊色塊與強調色都取自主題強調色，不這樣挑的話唱完的字會變成色塊的顏色、看不見。
 */
export const resolveHanabiGlyphColors = (palette: HanabiPalette, base: number, under: number): HanabiGlyphColors => {
    const ink = ensureContrast(base, under, MIN_SUNG_CONTRAST);
    const candidates = [palette.accent, ...palette.sparks, palette.glow];
    const sung = candidates.find(color => contrastRatio(color, under) >= MIN_SUNG_CONTRAST && contrastRatio(color, ink) >= 1.3)
        ?? ensureContrast(palette.accent, under, MIN_SUNG_CONTRAST);
    return {
        ink,
        sung,
        flash: ensureContrast(palette.glow, under, MIN_FLASH_CONTRAST),
        back: ensureContrast(palette.sparks[0] ?? palette.accent, under, MIN_FLASH_CONTRAST),
    };
};

// ─── 八種角色的鮮豔配色 ─────────────────────────────────────────────────

interface RoleColors {
    blocks: number[];
    sparks: number[];
    accent: number;
    glow: number;
}

const ROLES: Record<PaletteRole, RoleColors> = {
    // 夜空：藏青、桃紅、堇的色塊，金、粉、水色的煙花。
    night: { blocks: [0x1d2b7a, 0xd62f74, 0x5b3cc4], sparks: [0xffd166, 0xff6fa5, 0x7bdff2, 0xffffff, 0xb79cff], accent: 0xffd166, glow: 0xffe3a3 },
    // 祭：硃紅、瑠璃、柿色。
    festival: { blocks: [0xe60033, 0x1e50a2, 0xd9480f], sparks: [0xffcc1a, 0xff3355, 0x3cc8ff, 0x6dff9a, 0xffffff], accent: 0xffc400, glow: 0xffa24a },
    // 粉彩：櫻粉、天藍、檸檬。
    pastel: { blocks: [0xff9ec0, 0x8fd8ff, 0xfff08a], sparks: [0xffc4e1, 0xa8e8ff, 0xfff5b0, 0xd4bfff], accent: 0xff7fb2, glow: 0xfff0f6 },
    // 黑白：紙白與灰，墨字，火花偏暖白。
    mono: { blocks: [0xf4f1ea, 0xc9c3b3], sparks: [0xffffff, 0xe8e2d0, 0xfff3d6], accent: 0xffffff, glow: 0xfff7e6 },
    // 金：山吹金與淡金，金色的冠。
    gold: { blocks: [0xf2b01e, 0xffd970, 0xfff1c9], sparks: [0xffd36e, 0xffae3b, 0xfff1c1, 0xff8a3d], accent: 0xffc94a, glow: 0xffcf70 },
    // 霓虹：品紅、青、紫。
    neon: { blocks: [0xff2bd6, 0x00e5ff, 0x7a2cff], sparks: [0xff2bd6, 0x00f0ff, 0xb8ff1f, 0xffffff, 0x8f6bff], accent: 0x00f0ff, glow: 0xff6bf0 },
    // 櫻：桃紅與白。
    sakura: { blocks: [0xff5f9e, 0xfff4f8, 0xffb8d2], sparks: [0xffb7d5, 0xffffff, 0xff6fae, 0xffe0ec], accent: 0xff4f93, glow: 0xffd6e8 },
    // 可愛：泡泡糖粉、天藍、檸檬黃的色塊，粉彩煙花（folia 為日系可愛 PV 加的角色）。
    kawaii: { blocks: [0xff7eb6, 0x7fd8ff, 0xffe066], sparks: [0xffb3d9, 0xa0f0ff, 0xfff3a0, 0xd9b8ff, 0xffffff], accent: 0xff5fa2, glow: 0xffd1e8 },
    // 海：群青、碧、白。
    ocean: { blocks: [0x0a5cff, 0x00c2b8, 0xeaf6ff], sparks: [0x5ce1ff, 0x2bffd5, 0xffffff, 0x4d86ff], accent: 0x5ce1ff, glow: 0xa8f0ff },
};

export const PALETTE_ROLES = Object.keys(ROLES) as PaletteRole[];

/** 主題色 → 同一套結構（色塊用主色 / 強調色 / 次色，煙花用它們調亮調飽和的版本）。 */
const themeColors = (theme: Theme): RoleColors => {
    const primary = hexOfCss(theme.primaryColor, 0xffffff);
    const accent = hexOfCss(theme.accentColor, 0xffd166);
    const secondary = hexOfCss(theme.secondaryColor, accent);
    const spark = (hex: number) => vivid(hex, 0.6, 0.58, 0.8);
    return {
        blocks: [vivid(accent, 0.55, 0.3, 0.7), vivid(primary, 0.45, 0.25, 0.75), vivid(secondary, 0.5, 0.3, 0.7)],
        sparks: [spark(accent), spark(primary), spark(secondary), 0xffffff],
        accent: spark(accent),
        glow: vivid(accent, 0.5, 0.75, 0.88),
    };
};

/** 主題強調色低於這個飽和度（灰、黑白主題）時不進色塊與火花：灰色塊壓不住畫面，放在淺色底上還會看不見。 */
const MIX_MIN_SATURATION = 0.2;

/** mixed：鮮豔配色的色相往主題強調色轉 40%，第一塊色塊直接用主題強調色（強調色是灰的就保留預設自己的配色）。 */
const mixColors = (role: RoleColors, theme: Theme): RoleColors => {
    const target = toHsl(rgbOfHex(hexOfCss(theme.accentColor, role.accent)));
    if (target[1] < MIX_MIN_SATURATION) return role;
    const themed = themeColors(theme);
    const lean = (hex: number) => {
        const [h, s, l] = toHsl(rgbOfHex(hex));
        if (s < 0.05) return hex;
        return hexOfRgb(toRgb([mixHue(h, target[0], 0.4), s, l]));
    };
    return {
        blocks: [themed.blocks[0]!, ...role.blocks.slice(1).map(lean)],
        sparks: [themed.sparks[0]!, ...role.sparks.slice(1).map(lean)],
        accent: themed.accent,
        glow: lean(role.glow),
    };
};

/** 關鍵字色（主題 wordColors）：整詞命中或包含關鍵字。 */
export const keywordColorOf = (theme: Theme): ((text: string) => number | null) | undefined => {
    const entries = (theme.wordColors ?? [])
        .map(entry => ({ word: entry.word.trim().toLowerCase(), color: rgbOfCss(entry.color) }))
        .filter((entry): entry is { word: string; color: Rgb } => entry.word.length > 0 && entry.color !== null);
    if (entries.length === 0) return undefined;
    return text => {
        const key = text.trim().toLowerCase();
        if (!key) return null;
        const hit = entries.find(entry => key === entry.word || key.includes(entry.word));
        return hit ? hexOfRgb(hit.color) : null;
    };
};

/**
 * 一個鏡頭的調色盤。paper 與背景（主題 backgroundColor）反差：深底上是紙白、淺底上是墨色；
 * ink 在深淺兩色裡挑與所有色塊最低對比度最大的一個，再把對比度不夠的色塊推亮 / 推暗。
 */
export const resolveHanabiPalette = (role: PaletteRole, theme: Theme, colorMode: HanabiTuning['colorMode']): HanabiPalette => {
    const base = ROLES[role] ?? ROLES.night;
    const colors = colorMode === 'theme' ? themeColors(theme) : colorMode === 'mixed' ? mixColors(base, theme) : base;
    const background = hexOfCss(theme.backgroundColor, 0x000000);
    const paper = relativeLuminance(background) > 0.4 ? DARK_INK : LIGHT_INK;
    const worst = (ink: number) => Math.min(...colors.blocks.map(block => contrastRatio(block, ink)));
    const ink = worst(DARK_INK) >= worst(LIGHT_INK) ? DARK_INK : LIGHT_INK;
    return {
        ink,
        paper,
        blocks: colors.blocks.map(block => separate(block, ink)),
        sparks: colors.sparks,
        accent: colors.accent,
        glow: colors.glow,
    };
};
