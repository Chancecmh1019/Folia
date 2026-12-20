import type { PonderRelativeRect } from '../../../../types/ponder';

// src/components/ponder/surfaces/library/scratchpad.geometry.ts
// scratchpad.surface.tsx 畫的那張合成介面的尺寸。座標系一律是「所屬容器的 0..1」。
// 介面用 relativeRectStyle 把一條記錄翻成定位，教程的 relative 錨點原樣引用同一條記錄。
// 速記簿是 Bravais 樣式（左緣面板、展開整頁那張紙）：尺寸照真實介面在 1440 × 900 時量。

/**
 * 整頁，座標系是整頁（按 1440 × 900 量的）。
 *
 * 底下是一面資料庫的磁貼牆，其中一張歌曲磁貼是指標停著的那張；左緣貼著速記簿的標籤（米白小條）。
 * 面板開啟時貼著左緣、從頂到底蓋在牆上；展開整頁時整頁都是它。
 * 標籤比真的畫大了一些：照原樣縮排這張圖裡，它只剩一道細線。
 */
export const SCRATCHPAD_GEOMETRY = {
    handle: { left: 0, top: 0.08, width: 0.028, height: 0.16 },
    card: { left: 0.43, top: 0.2, width: 0.17, height: 0.44 },
    /** 面板：368px 寬，從視窗頂到底。 */
    drawer: { left: 0, top: 0, width: 0.256, bottom: 0 },
    canvas: { left: 0, top: 0, right: 0, bottom: 0 },
} satisfies Record<string, PonderRelativeRect>;

/** 牆上其餘的磁貼（只是背景），座標系是整頁。 */
export const SCRATCHPAD_WALL_TILES: readonly PonderRelativeRect[] = [
    { left: 0.06, top: 0.06, width: 0.17, height: 0.3 },
    { left: 0.06, top: 0.38, width: 0.17, height: 0.56 },
    { left: 0.245, top: 0.06, width: 0.17, height: 0.48 },
    { left: 0.245, top: 0.56, width: 0.17, height: 0.38 },
    { left: 0.43, top: 0.06, width: 0.17, height: 0.12 },
    { left: 0.43, top: 0.66, width: 0.17, height: 0.28 },
    { left: 0.615, top: 0.06, width: 0.17, height: 0.4 },
    { left: 0.615, top: 0.48, width: 0.17, height: 0.46 },
    { left: 0.8, top: 0.06, width: 0.17, height: 0.56 },
    { left: 0.8, top: 0.64, width: 0.17, height: 0.3 },
];

/** 指標停著的那張歌曲磁貼裡的兩顆懸浮按鈕，座標系是磁貼。左邊加入速記簿，右邊收藏到歌單。 */
export const SCRATCHPAD_CARD = {
    collect: { right: 0.27, top: 0.04, width: 0.19, square: true },
    save: { right: 0.05, top: 0.04, width: 0.19, square: true },
    title: { left: 0.08, bottom: 0.1, width: 0.6, height: 0.04 },
    artist: { left: 0.08, bottom: 0.06, width: 0.36, height: 0.022 },
} satisfies Record<string, PonderRelativeRect>;

/**
 * 面板裡的幾塊，座標系是面板（368 × 900）。
 *
 * 三頁各一條米白的紙：這一頁的資訊條在頂上（探出面板一截，左端壓一顆墨色的返回鈕收起面板，右端一顆「展開整頁」），
 * 另外兩頁是壓在底部的兩條細紙帶（點一下換過去）。資訊條下面是放大的問候、一道短槓、一行說明；然後是按來源分的兩組：組頭寫來源與首數，
 * 右端「本組全部入隊」「本組加入歌單」；每一行是封面、歌名、歌手 · 出處，懸停時右端出四顆。細紙帶上面一排：全部入隊、替換佇列播放、清空。
 */
export const SCRATCHPAD_DRAWER = {
    /** 資訊條左端的返回鈕（收起面板）。 */
    fold: { left: 0.033, top: 0.063, width: 0.087, square: true },
    /** 資訊條右端探出面板的那一截上（所以伸出面板右邊）。 */
    expand: { left: 0.962, top: 0.063, width: 0.087, square: true },
    band: { left: 0, top: 0.044, width: 1.098, height: 0.071 },
    greeting: { left: 0.049, top: 0.14, right: 0.04, height: 0.03 },
    rule: { left: 0.049, top: 0.183, width: 0.098, height: 0.0045 },
    hint: { left: 0.049, top: 0.198, right: 0.04, height: 0.016 },
    footer: { left: 0.049, right: 0.038, bottom: 0.104, height: 0.036 },
    enqueueAll: { left: 0.049, bottom: 0.104, width: 0.26, height: 0.036 },
    replaceQueue: { left: 0.326, bottom: 0.104, width: 0.33, height: 0.036 },
    clear: { right: 0.038, bottom: 0.104, width: 0.087, height: 0.036 },
    /** 底部兩條細紙帶（上面一格、下面一格），也探出面板一截。 */
    slimUpper: { left: 0, top: 0.913, width: 1.098, height: 0.031 },
    slimLower: { left: 0, top: 0.951, width: 1.098, height: 0.031 },
} satisfies Record<string, PonderRelativeRect>;

/** 面板裡兩組的行數：第一組（線上平臺）三行，第二組（本地）兩行。 */
export const SCRATCHPAD_GROUP_SIZES = [3, 2] as const;

const DRAWER_LIST_TOP = 0.235;
const DRAWER_HEADER_HEIGHT = 0.038;
const DRAWER_ROW_HEIGHT = 0.058;
const DRAWER_GROUP_GAP = 0.011;
/** 行與組頭鋪滿面板。 */
const DRAWER_LIST_LEFT = 0;

/** 第 group 組的組頭從哪兒起（座標系是面板的高）。 */
const drawerGroupTop = (group: number) => {
    let top = DRAWER_LIST_TOP;
    for (let index = 0; index < group; index += 1) {
        top += DRAWER_HEADER_HEIGHT + SCRATCHPAD_GROUP_SIZES[index] * DRAWER_ROW_HEIGHT + DRAWER_GROUP_GAP;
    }
    return top;
};

/** 第 group 組的組頭，座標系是面板。 */
export const scratchpadGroupHeaderRect = (group: number): PonderRelativeRect => (
    { left: DRAWER_LIST_LEFT, right: 0, top: drawerGroupTop(group), height: DRAWER_HEADER_HEIGHT }
);

/** 組頭右端那兩顆（本組全部入隊、本組加入歌單），座標系是面板。 */
export const scratchpadGroupActionsRect = (group: number): PonderRelativeRect => (
    { right: 0.02, top: drawerGroupTop(group) + 0.004, width: 0.19, height: DRAWER_HEADER_HEIGHT - 0.008 }
);

/** 第 group 組的第 row 行，座標系是面板。 */
export const scratchpadRowRect = (group: number, row: number): PonderRelativeRect => (
    { left: DRAWER_LIST_LEFT, right: 0, top: drawerGroupTop(group) + DRAWER_HEADER_HEIGHT + row * DRAWER_ROW_HEIGHT, height: DRAWER_ROW_HEIGHT }
);

/** 懸停的那一行右端的四顆（插進佇列播放、加入佇列、加入歌單、移出速記簿），座標系是面板。 */
export const scratchpadRowActionsRect = (group: number, row: number): PonderRelativeRect => (
    { right: 0.02, top: drawerGroupTop(group) + DRAWER_HEADER_HEIGHT + row * DRAWER_ROW_HEIGHT + 0.011, width: 0.36, height: DRAWER_ROW_HEIGHT - 0.022 }
);

/** 懸停著、演示行內按鈕的那一行。 */
export const SCRATCHPAD_HOVER_ROW = { group: 0, row: 1 } as const;

/**
 * 展開整頁之後的幾塊，座標系是整頁。真實介面裡整張紙斜 4°；這張圖擺正了畫，框才對得上。
 *
 * 頂上橫貫一條米白資訊條（左端壓一顆墨色的返回鈕，然後是計數、標題、說明，右端是這一頁的按鈕）；右上角一塊黑色直角三角寫問候。
 * 下面兩組，每組一條組頭（右端多一顆「選中本組」），下面一排筆記本卡；右邊一列是跳到欄與操作提示；
 * 另外兩頁收成兩條細紙帶壓在底下。有選中時，選中的卡片旁邊浮出一塊墨色的板：「已選 N 首」和對選中的那幾顆。
 */
export const SCRATCHPAD_CANVAS = {
    band: { left: 0, right: 0, top: 0.11, height: 0.133 },
    count: { left: 0.165, top: 0.13, width: 0.067, height: 0.089 },
    title: { left: 0.245, top: 0.135, width: 0.16, height: 0.05 },
    meta: { left: 0.245, top: 0.195, width: 0.22, height: 0.018 },
    bandActions: { right: 0.19, top: 0.19, width: 0.2, height: 0.036 },
    triangle: { right: 0, top: 0, width: 0.305, height: 0.24 },
    greeting: { right: 0.014, top: 0.05, width: 0.18, height: 0.03 },
    /** 返回（收回側欄）：資訊條左端那顆墨色的方鈕。 */
    collapse: { left: 0.012, top: 0.15, width: 0.033, square: true },
    side: { right: 0.03, top: 0.29, width: 0.086, bottom: 0.17 },
    slimUpper: { left: 0, right: 0, bottom: 0.07, height: 0.04 },
    slimLower: { left: 0, right: 0, bottom: 0.023, height: 0.04 },
    /** 框選：從第二組卡片左邊的空白處拖到第二張卡片上。 */
    marquee: { left: 0.112, top: 0.585, width: 0.12, height: 0.15 },
    /** 選中第二組前兩張時浮出的板：貼在它們下面。 */
    menu: { left: 0.136, top: 0.75, width: 0.27, height: 0.05 },
} satisfies Record<string, PonderRelativeRect>;

/** 畫布上兩組卡片的張數。 */
export const SCRATCHPAD_CANVAS_GROUP_SIZES = [5, 3] as const;

const CANVAS_GROUP_TOPS = [0.28, 0.54];
const CANVAS_CARDS_LEFT = 0.136;
const CANVAS_CARD_WIDTH = 0.078;
const CANVAS_CARD_GAP = 0.007;

/** 畫布上第 group 組的組頭。 */
export const scratchpadCanvasHeaderRect = (group: number): PonderRelativeRect => (
    { left: 0.13, right: 0.15, top: CANVAS_GROUP_TOPS[group], height: 0.034 }
);

/** 畫布上第 group 組的第 slot 個卡位。卡片吸附在這些位置上。 */
export const scratchpadCanvasSlotRect = (group: number, slot: number): PonderRelativeRect => (
    { left: CANVAS_CARDS_LEFT + slot * (CANVAS_CARD_WIDTH + CANVAS_CARD_GAP), top: CANVAS_GROUP_TOPS[group] + 0.045, width: CANVAS_CARD_WIDTH, height: 0.147 }
);

/** 演示拖動的那一張：第一組的第三張拖到第一個位置。 */
export const SCRATCHPAD_DRAG = { group: 0, from: 2, to: 0 } as const;

/** 框選框住的：第二組的前兩張。 */
export const SCRATCHPAD_SELECTED = { group: 1, slots: [0, 1] } as const;
