// src/utils/libraryWallSeamStyle.ts
// bravais 資訊條（縫）實色模式的預設樣式（設計稿 §5「縫的材質」）：取值、預設值、規範化，以及每個預設的材質——
// 以 CSS 自定義屬性給出（紙色、整條背景、印刷預設的墨色）。stage 把它們寫在根節點上、由 bravais 的樣式消費，設定分割槽的
// 色樣用同一份字串畫預覽，兩邊不各寫一遍。純資料（葉子層）：不讀 store、不 import React。
//
// 規則：
// - 全是靜態背景（CSS 漸變 / 內聯 SVG 的 data URI），不用圖片資源、不做動畫；圖案的定位錨在縫的水平中線與頂邊
//   （縫從中線向兩側張開，開合時圖案不橫向滑動）。
// - 主題系（paper / frost / 四種圖案）跟主題變數走（--bg-color / --text-primary / --text-accent / --text-secondary），
//   日光 / 暗色兩種模式自然成立；文字仍是主題主色，圖案只用 ≤16% 的主題色細線 / 細點，不改變紙的明暗檔。
// - 印刷系（white / black）是固定的紙與墨，不隨主題翻轉：在縫裡把主題變數換成墨色（含強調色——單色印刷），
//   對比度約 17:1；另有一道雙細線框與一層很淡的紙紋（單色 feTurbulence，固定 180px 的平鋪，只柵格化一次）。
// - 「始終透明」開著時預設不生效（stage 不寫這些變數），見 useLibraryWallLookStore。

/** 預設：主題紙色（現狀，預設）/ 純白印刷 / 純黑印刷 / 磨砂主題色 / 細點陣 / 斜線 / 等高線 / 格紋。 */
export type LibraryWallSeamStyle = 'paper' | 'white' | 'black' | 'frost' | 'dots' | 'hatch' | 'contour' | 'check';

/** 設定分割槽與命令面板列出的順序。 */
export const LIBRARY_WALL_SEAM_STYLES: readonly LibraryWallSeamStyle[] = Object.freeze([
    'paper', 'white', 'black', 'frost', 'dots', 'hatch', 'contour', 'check',
] as const);

export const DEFAULT_LIBRARY_WALL_SEAM_STYLE: LibraryWallSeamStyle = 'paper';

export const isLibraryWallSeamStyle = (value: unknown): value is LibraryWallSeamStyle => (
    typeof value === 'string' && (LIBRARY_WALL_SEAM_STYLES as readonly string[]).includes(value)
);

/** 儲存或匯入的取值：認識的原樣返回，其餘回預設（主題紙色）。 */
export const normalizeLibraryWallSeamStyle = (value: unknown): LibraryWallSeamStyle => (
    isLibraryWallSeamStyle(value) ? value : DEFAULT_LIBRARY_WALL_SEAM_STYLE
);

/** 各預設的介面名（設定分割槽、匯入確認框共用；命令面板的 picker 另帶英文兜底）。 */
export const LIBRARY_WALL_SEAM_STYLE_LABEL_KEYS: Readonly<Record<LibraryWallSeamStyle, string>> = Object.freeze({
    paper: 'options.bravaisSeamStylePaper',
    white: 'options.bravaisSeamStyleWhite',
    black: 'options.bravaisSeamStyleBlack',
    frost: 'options.bravaisSeamStyleFrost',
    dots: 'options.bravaisSeamStyleDots',
    hatch: 'options.bravaisSeamStyleHatch',
    contour: 'options.bravaisSeamStyleContour',
    check: 'options.bravaisSeamStyleCheck',
});

/** 印刷系預設：墨色是固定值，縫裡的主題變數換成它。 */
export const isPrintSeamStyle = (style: LibraryWallSeamStyle) => style === 'white' || style === 'black';

const THEME_PAPER = 'color-mix(in srgb, var(--bg-color, #070707) 90%, var(--text-primary, #f7f4ee))';
const mixTheme = (variable: string, fallback: string, percent: number) => (
    `color-mix(in srgb, var(${variable}, ${fallback}) ${percent}%, transparent)`
);

/** 單色紙紋：feTurbulence 的紅通道對映成很淡的 alpha（約 1%–5%），顏色是給定的墨色。 */
const grain = (rgb: string) => {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='g'>`
        + `<feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/>`
        + `<feColorMatrix values='0 0 0 0 ${rgb} 0 0 0 0 ${rgb} 0 0 0 0 ${rgb} .12 0 0 0 -.03'/></filter>`
        + `<rect width='100%' height='100%' filter='url(#g)'/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 50% 0 / 180px 180px`;
};

/** 印刷的雙細線：兩側各一道 1px 的外框線，再往裡 4px 一道更淡的線（像印刷品的版框）。 */
const printRules = (ink: string) => (
    `linear-gradient(90deg, ${ink} 0 1px, transparent 1px 5px, color-mix(in srgb, ${ink} 55%, transparent) 5px 6px, `
    + `transparent 6px calc(100% - 6px), color-mix(in srgb, ${ink} 55%, transparent) calc(100% - 6px) calc(100% - 5px), `
    + `transparent calc(100% - 5px) calc(100% - 1px), ${ink} calc(100% - 1px))`
);

export type LibraryWallSeamStyleLook = {
    /** 紙的底色（縫裡的下拉框等控制元件也用它）。 */
    paper: string;
    /** 整條縫的 background 簡寫（圖案層在前、紙色在最後）。 */
    surface: string;
    /** 印刷系的墨色與次級墨色；主題係為 null（文字沿用主題主色）。 */
    ink: string | null;
    inkSoft: string | null;
};

const PRINT_WHITE_INK = '#141414';
const PRINT_BLACK_INK = '#f3f1ec';

/** 每個預設的材質。paper 是現狀（由 bravais.css 自己畫，包括透光檔下的半透明紙），這裡給出等價的不透明預覽。 */
export const LIBRARY_WALL_SEAM_STYLE_LOOKS: Readonly<Record<LibraryWallSeamStyle, LibraryWallSeamStyleLook>> = Object.freeze({
    paper: { paper: THEME_PAPER, surface: THEME_PAPER, ink: null, inkSoft: null },
    white: {
        paper: '#f7f6f2',
        surface: `${printRules('rgb(20 20 20 / 22%)')}, ${grain('0')}, #f7f6f2`,
        ink: PRINT_WHITE_INK,
        inkSoft: 'rgb(20 20 20 / 62%)',
    },
    black: {
        paper: '#101010',
        surface: `${printRules('rgb(243 241 236 / 24%)')}, ${grain('1')}, #101010`,
        ink: PRINT_BLACK_INK,
        inkSoft: 'rgb(243 241 236 / 64%)',
    },
    // 磨砂主題色：強調色 20% 混進底色的半透明紙（82%），上面一層強調色 → 第二色的斜向漸變（14% / 12%）與很淡的顆粒。
    // 實色檔下透出的是牆面的光暈，透光檔下隱約透出 visualizer。
    frost: {
        paper: 'color-mix(in srgb, color-mix(in srgb, var(--bg-color, #070707) 80%, var(--text-accent, #fd5c47)) 82%, transparent)',
        surface: `linear-gradient(165deg, ${mixTheme('--text-accent', '#fd5c47', 14)}, ${mixTheme('--text-secondary', '#6a48ff', 12)}), `
            + `${grain('1')}, `
            + 'color-mix(in srgb, color-mix(in srgb, var(--bg-color, #070707) 80%, var(--text-accent, #fd5c47)) 82%, transparent)',
        ink: null,
        inkSoft: null,
    },
    // 細點陣：主色 16% 的 1px 圓點，9px 一格。
    dots: {
        paper: THEME_PAPER,
        surface: `radial-gradient(circle, ${mixTheme('--text-primary', '#f7f4ee', 16)} 0 1px, transparent 1.6px) 50% 0 / 9px 9px, ${THEME_PAPER}`,
        ink: null,
        inkSoft: null,
    },
    // 斜線：強調色 14% 的 1px 斜線，每 7px 一道（像雕版的排線）。
    hatch: {
        paper: THEME_PAPER,
        surface: `repeating-linear-gradient(135deg, ${mixTheme('--text-accent', '#fd5c47', 14)} 0 1px, transparent 1px 7px), ${THEME_PAPER}`,
        ink: null,
        inkSoft: null,
    },
    // 等高線：兩組同心橢圓環（主色 10%、第二色 14%，各 1px、16px / 22px 一圈），中心偏在縫中線的左上與右下（相對中線的
    // 固定畫素偏移），穿過縫的是一段段弧線，交疊成地形圖的樣子。橢圓與偏移都是絕對尺寸：縫開合（變寬）時環不變形、不滑動。
    contour: {
        paper: THEME_PAPER,
        surface: `repeating-radial-gradient(ellipse 300px 190px at calc(50% - 150px) 24%, transparent 0 15px, ${mixTheme('--text-primary', '#f7f4ee', 10)} 15px 16px), `
            + `repeating-radial-gradient(ellipse 240px 330px at calc(50% + 170px) 82%, transparent 0 21px, ${mixTheme('--text-secondary', '#6a48ff', 14)} 21px 22px), `
            + THEME_PAPER,
        ink: null,
        inkSoft: null,
    },
    // 格紋（gingham）：強調色 7% 的橫豎兩組半格條紋，交疊處 14%，14px 一格；外加第二色 10% 的 1px 細格線。
    check: {
        paper: THEME_PAPER,
        surface: `linear-gradient(90deg, ${mixTheme('--text-accent', '#fd5c47', 7)} 50%, transparent 50%) 50% 0 / 14px 14px, `
            + `linear-gradient(${mixTheme('--text-accent', '#fd5c47', 7)} 50%, transparent 50%) 50% 0 / 14px 14px, `
            + `linear-gradient(90deg, ${mixTheme('--text-secondary', '#6a48ff', 10)} 0 1px, transparent 1px) 50% 0 / 56px 56px, `
            + THEME_PAPER,
        ink: null,
        inkSoft: null,
    },
});

/**
 * stage 根節點上寫的自定義屬性（paper 不寫：bravais.css 的現狀，含透光檔的半透明紙）。
 * 印刷系另給墨色，bravais 的樣式在縫裡把主題變數換成它。
 */
export const libraryWallSeamStyleVars = (style: LibraryWallSeamStyle): Record<string, string> | null => {
    if (style === 'paper') return null;
    const look = LIBRARY_WALL_SEAM_STYLE_LOOKS[style];
    return {
        '--bravais-seam-paper': look.paper,
        '--bravais-seam-surface': look.surface,
        ...(look.ink && look.inkSoft ? { '--bravais-seam-print-ink': look.ink, '--bravais-seam-print-ink-soft': look.inkSoft } : {}),
    };
};
