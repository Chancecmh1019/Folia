import type { CoverPalette } from './coverPaletteAnalysis';

// src/utils/builtinTheme/themeNameTable.ts
// The built-in theme naming table. Names mirror the AI theme contract's paired form
// (e.g. 憂鬱破曉 / 憂鬱子夜): light and dark share the Chinese prefix and differ only in the suffix,
// then both carry the English Built-in marker so a generated theme never reads as an AI one.

export const BUILTIN_NAME_SUFFIX = ' Built-in';

const NEUTRAL_SATURATION_CEILING = 0.12;

const NEUTRAL_PREFIXES = ['月白', '銀灰', '素墨', '霧白', '灰燼'];

const HUE_PREFIX_BUCKETS: { maxHue: number; prefixes: string[]; }[] = [
    { maxHue: 20, prefixes: ['緋色', '硃砂', '珊瑚', '赤霞', '石榴'] },
    { maxHue: 45, prefixes: ['琥珀', '暮光', '橘光', '麥浪', '落日'] },
    { maxHue: 70, prefixes: ['鎏金', '稻香', '芒草', '秋黃', '沙丘'] },
    { maxHue: 105, prefixes: ['新柳', '青苔', '竹露', '草木', '春蕪'] },
    { maxHue: 165, prefixes: ['苔痕', '松風', '薄荷', '翡翠', '深林'] },
    { maxHue: 205, prefixes: ['潮汐', '霧藍', '海霧', '天青', '汀洲'] },
    { maxHue: 255, prefixes: ['深藍', '靛青', '群青', '遠洋', '藍調'] },
    { maxHue: 300, prefixes: ['紫煙', '丁香', '暮靄', '紫棠', '薰衣'] },
    { maxHue: 360, prefixes: ['玫影', '桃夭', '藕荷', '薔薇', '胭脂'] },
];

const LIGHT_SUFFIXES = ['破曉', '晨光', '微光', '初雪', '白晝', '浮雲', '日砂'];
const DARK_SUFFIXES = ['子夜', '夜色', '深潭', '暗湧', '沉夜', '夜航', '星屑'];

const pickFrom = <T,>(items: readonly T[], random: () => number): T => (
    items[Math.min(items.length - 1, Math.floor(random() * items.length))]
);

const resolveHuePrefixes = (hue: number) => (
    HUE_PREFIX_BUCKETS.find(bucket => hue < bucket.maxHue)?.prefixes
    ?? HUE_PREFIX_BUCKETS[HUE_PREFIX_BUCKETS.length - 1].prefixes
);

// Light and dark share the hue-matched prefix; only the day/night suffix differs.
export const pickBuiltinThemeNames = (
    palette: CoverPalette,
    random: () => number,
): { light: string; dark: string; } => {
    const prefixes = palette.baseSaturation < NEUTRAL_SATURATION_CEILING
        ? NEUTRAL_PREFIXES
        : resolveHuePrefixes(palette.baseHue);
    const prefix = pickFrom(prefixes, random);

    return {
        light: `${prefix}${pickFrom(LIGHT_SUFFIXES, random)}${BUILTIN_NAME_SUFFIX}`,
        dark: `${prefix}${pickFrom(DARK_SUFFIXES, random)}${BUILTIN_NAME_SUFFIX}`,
    };
};
