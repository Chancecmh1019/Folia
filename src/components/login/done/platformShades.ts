import { parseThemeColor, rgbToHex, type Rgb } from '../../../utils/themeColorMath';

// src/components/login/done/platformShades.ts
// 登入成功時鋪滿視窗的那一面顏色：平臺的顏色做成有深淺的一面，左上亮一點、右下暗一點，都在同一個
// 色相里（在 OKLCH 裡只動明度，彩度幾乎不動，所以不發灰、不偏色）。樣機用的是 CSS 的
// oklch(from …)；網頁版可能跑在不認它的瀏覽器裡，所以深淺在這裡算成普通的顏色。

type Oklch = { l: number; c: number; h: number };

const toLinear = (channel: number): number => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (value: number): number => {
    const clamped = Math.min(1, Math.max(0, value));
    return Math.round(255 * (clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055));
};

const toOklch = ({ r, g, b }: Rgb): Oklch => {
    const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)];
    const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
    const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, c: Math.hypot(a, bb), h: Math.atan2(bb, a) };
};

const toRgb = ({ l, c, h }: Oklch): Rgb => {
    const a = c * Math.cos(h);
    const b = c * Math.sin(h);
    const ll = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const mm = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const ss = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return {
        r: fromLinear(4.0767416621 * ll - 3.3077115913 * mm + 0.2309699292 * ss),
        g: fromLinear(-1.2684380046 * ll + 2.6097574011 * mm - 0.3413193965 * ss),
        b: fromLinear(-0.0041960863 * ll - 0.7034186147 * mm + 1.707614701 * ss),
    };
};

export interface PlatformShades {
    /** 亮的一頭（左上）和暗的一頭（右下）。 */
    light: string;
    dark: string;
    /** 右下角再壓暗的那一塊，七成不透明。 */
    corner: string;
    /** 白色圓底上的對勾：平臺的顏色，太亮的（黃、淺綠）壓到在白底上看得清。 */
    tick: string;
    /** 這一面顏色，可以直接當 background。 */
    surface: string;
}

/** 從平臺的顏色算出那一面的深淺。認不出的顏色原樣用，沒有深淺。 */
export const platformShades = (color: string): PlatformShades => {
    const rgb = parseThemeColor(color);
    if (!rgb) return { light: color, dark: color, corner: 'transparent', tick: color, surface: color };
    const base = toOklch(rgb);
    const shade = (lightness: number, chroma = base.c): Rgb => toRgb({ l: Math.min(1, Math.max(0, lightness)), c: chroma, h: base.h });
    const light = rgbToHex(shade(base.l + 0.04));
    const dark = rgbToHex(shade(base.l - 0.075, base.c + 0.01));
    const deep = shade(base.l - 0.13, base.c + 0.01);
    const corner = `rgba(${deep.r}, ${deep.g}, ${deep.b}, 0.7)`;
    return {
        light,
        dark,
        corner,
        tick: rgbToHex(shade(Math.min(base.l, 0.58))),
        surface: [
            'radial-gradient(85% 120% at 10% -12%, rgba(255, 255, 255, 0.1), transparent 60%)',
            `radial-gradient(75% 110% at 104% 112%, ${corner}, transparent 64%)`,
            `linear-gradient(135deg, ${light}, ${color} 46%, ${dark})`,
        ].join(', '),
    };
};
