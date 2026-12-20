import type { PonderRelativeRect, PonderViewportRect } from '../../../types/ponder';

// src/components/ponder/surfaces/ponderBravaisSeamGeometry.ts
// bravais 資訊條（縫）教程的幾何表：PonderBravaisSeamSurface 和 bravaisSeam.target.ts 共用同一組數，
// 理由同 ponderSurfaceGeometry —— 兩邊各寫一份百分比，高亮就會落在真實元素旁邊。
//
// 單獨成檔案而不併進 ponderSurfaceGeometry：縫這一篇和「牆」那一篇（bravais-wall）是分頭寫的，
// 各管各的幾何表，合併時不在同一個檔案裡搶行。
//
// 座標系與 ponderSurfaceGeometry 相同：「所屬容器的 0..1」。page 是整塊合成介面；縫裡的東西相對各自那一檔的縫。
// 寬度按真實比例取：頁面約 1066px 寬（1440 視口的 74%）時，首頁寬資訊條 272px ≈ 0.255、完整資訊條 300px ≈ 0.28、
// 書脊 64px ≈ 0.06、列表面板 420px ≈ 0.40。首頁畫的是視口 ≥ 1100px 時的寬資訊條（書背 + 目錄頁），
// 更窄的視窗退回 120px 的窄縫，教程不畫那一檔。

/** 合成介面在視口裡的位置。與 Lattice / 網格頁教程同一塊，切教程時畫面不跳。 */
export const BRAVAIS_SEAM_PAGE_RECT: PonderViewportRect = { left: 0.5, top: 0.11, width: 0.74, height: 0.64, anchorX: 'center' };

/** 各檔縫在 page 裡的寬度。 */
export const BRAVAIS_SEAM_WIDTHS = {
    home: 0.255,
    full: 0.28,
    spine: 0.06,
    panel: 0.40,
    hidden: 0,
} as const;

export type BravaisSeamWidthKey = keyof typeof BRAVAIS_SEAM_WIDTHS;

/** 縫與相鄰磁貼之間、磁貼與磁貼之間的空隙（page 寬度的比例）。真實實現裡兩者相等（GAP × scale）。 */
export const BRAVAIS_WALL_GAP_X = 0.007;
export const BRAVAIS_WALL_GAP_Y = 0.011;
/** 牆上一格的寬高（page 比例）。高度按 1066 × 704 的頁面算成畫素意義上的正方形。 */
export const BRAVAIS_WALL_UNIT_X = 0.1;
export const BRAVAIS_WALL_UNIT_Y = 0.152;

/** 一檔縫在 page 裡的矩形：豎著貫穿整頁，以中線為軸。 */
export const bravaisSeamRect = (key: BravaisSeamWidthKey): PonderRelativeRect => {
    const width = BRAVAIS_SEAM_WIDTHS[key];
    return { left: 0.5 - width / 2, width, top: 0, bottom: 0 };
};

/**
 * 半面牆上的磁貼，單位是格：c 是從縫邊往外數第幾列，r 是第幾行，w/h 是佔幾格。
 * 兩半各用一份圖案，左右不對稱，讀起來才像一面牆而不是映象。kind 決定畫成內容磁貼還是牆面留白。
 */
export type BravaisWallTile = { c: number; r: number; w: number; h: number; accent?: boolean };

export const BRAVAIS_WALL_RIGHT: readonly BravaisWallTile[] = [
    { c: 0, r: 0, w: 2, h: 2, accent: true },
    { c: 2, r: 0, w: 1, h: 1 },
    { c: 3, r: 0, w: 1, h: 1 },
    { c: 4, r: 0, w: 1, h: 2 },
    { c: 2, r: 1, w: 2, h: 1 },
    { c: 0, r: 2, w: 1, h: 1 },
    { c: 1, r: 2, w: 1, h: 2 },
    { c: 2, r: 2, w: 2, h: 2, accent: true },
    { c: 4, r: 2, w: 1, h: 1 },
    { c: 0, r: 3, w: 1, h: 1 },
    { c: 4, r: 3, w: 1, h: 2 },
    { c: 0, r: 4, w: 2, h: 2 },
    { c: 2, r: 4, w: 1, h: 1 },
    { c: 3, r: 4, w: 1, h: 1 },
    { c: 2, r: 5, w: 2, h: 2 },
    { c: 4, r: 5, w: 1, h: 2 },
    { c: 0, r: 6, w: 1, h: 1 },
    { c: 1, r: 6, w: 1, h: 1 },
];

export const BRAVAIS_WALL_LEFT: readonly BravaisWallTile[] = [
    { c: 0, r: 0, w: 1, h: 1 },
    { c: 1, r: 0, w: 1, h: 1 },
    { c: 2, r: 0, w: 2, h: 2 },
    { c: 4, r: 0, w: 1, h: 1 },
    { c: 0, r: 1, w: 2, h: 2 },
    { c: 4, r: 1, w: 1, h: 2 },
    { c: 2, r: 2, w: 1, h: 1, accent: true },
    { c: 3, r: 2, w: 1, h: 1 },
    { c: 0, r: 3, w: 1, h: 1 },
    { c: 1, r: 3, w: 2, h: 2 },
    { c: 3, r: 3, w: 2, h: 2 },
    { c: 0, r: 4, w: 1, h: 2, accent: true },
    { c: 1, r: 5, w: 1, h: 1 },
    { c: 2, r: 5, w: 2, h: 2 },
    { c: 4, r: 5, w: 1, h: 1 },
    { c: 1, r: 6, w: 1, h: 1 },
    { c: 4, r: 6, w: 1, h: 1 },
];

/** 第一行往上探出去一點，牆看起來是無限往上下延伸的，而不是從頁面頂邊開始碼。 */
const WALL_TOP_OFFSET = -0.045;

/**
 * 一張磁貼在 page 裡的矩形。side 決定從縫的哪一邊往外排：縫變寬時兩半牆各自往外讓，
 * 磁貼本身的尺寸不變 —— 和真實的「牆兩半各自滑開」一致，而不是把磁貼擠窄。
 */
export const bravaisWallTileRect = (
    tile: BravaisWallTile,
    side: 'left' | 'right',
    seamWidth: number,
): PonderRelativeRect => {
    const edge = side === 'right' ? 0.5 + seamWidth / 2 + BRAVAIS_WALL_GAP_X : 0.5 - seamWidth / 2 - BRAVAIS_WALL_GAP_X;
    const width = tile.w * BRAVAIS_WALL_UNIT_X - BRAVAIS_WALL_GAP_X;
    const height = tile.h * BRAVAIS_WALL_UNIT_Y - BRAVAIS_WALL_GAP_Y;
    const offset = tile.c * BRAVAIS_WALL_UNIT_X;
    return {
        left: side === 'right' ? edge + offset : edge - offset - width,
        top: WALL_TOP_OFFSET + tile.r * BRAVAIS_WALL_UNIT_Y,
        width,
        height,
    };
};

/*
 * 首頁寬資訊條（272px）的排版先按 272 × 704 的縫量畫素（頁面 1066 × 704 時縫的大小），再換成縫的 0..1。
 * 橫向就是真實的畫素：左欄書背 76px，右欄目錄頁左右各留 12 / 14px；縱向比真實介面（視口 900 高、底下還讓著播放條）
 * 壓緊一些，行距和圖示都小一號。
 */
const SEAM_PX_W = 272;
const SEAM_PX_H = 704;
const sx = (px: number) => Math.round((px / SEAM_PX_W) * 10000) / 10000;
const sy = (px: number) => Math.round((px / SEAM_PX_H) * 10000) / 10000;

/** 書背的寬度；目錄頁從這裡起。 */
const SPINE_PX = 76;
/** 書背上的一顆圖示（工具、摺疊）：以書背中線為軸的正方形。 */
const spineIcon = (top: number, size = 34): PonderRelativeRect => (
    { left: sx(SPINE_PX / 2 - size / 2), top: sy(top), width: sx(size), square: true }
);
/** 書背上一段豎著的區域（頁籤、工具列、頭像）：比圖示兩側各寬 5px。 */
const spineBand = (top: number, height: number): PonderRelativeRect => (
    { left: sx(16), width: sx(SPINE_PX - 32), top: sy(top), height: sy(height) }
);
/** 目錄頁裡的一行（章名、目錄行、小節）：左右貼著目錄頁的留白。 */
const pageRow = (top: number, height: number): PonderRelativeRect => (
    { left: sx(SPINE_PX + 12), right: sx(14), top: sy(top), height: sy(height) }
);

/** 豎排頁籤：一格 58px 高、間距 6px，從 90px 起。第五格留給模組的首頁頁面。 */
const homeTab = (index: number): PonderRelativeRect => ({ left: sx(20), width: sx(36), top: sy(90 + index * 64), height: sy(58) });

/** 目錄行：28px 高、間距 2px，從章名下面 62px 起。 */
const TOC_TOP = 62;
const TOC_PITCH = 30;
const tocRow = (index: number): PonderRelativeRect => pageRow(TOC_TOP + index * TOC_PITCH, 28);
/** 一組小節（直達、本頁工具）：一行小節名（16px，含下面的空）加每項一行 28px。合成介面按這個比例分行。 */
export const BRAVAIS_HOME_GROUP_ROWS = { caption: 16, row: 28 } as const;
const groupHeight = (rows: number) => BRAVAIS_HOME_GROUP_ROWS.caption + rows * BRAVAIS_HOME_GROUP_ROWS.row;
/** 直達接在目錄（sections 行）下面，隔 10px。 */
const jumpsRect = (sections: number, rows: number) => pageRow(TOC_TOP + sections * TOC_PITCH + 10, groupHeight(rows));
/** 本頁工具貼著目錄頁底（bottom）往上排。 */
const pageToolsRect = (rows: number, bottom: number) => pageRow(bottom - groupHeight(rows), groupHeight(rows));

/** 本頁工具的行數：線上頁籤（歌單頁）是過濾當前頁、有限牆模式；本地多出目錄、匯入資料夾、重新整理。 */
export const BRAVAIS_HOME_PAGE_TOOL_ROWS = { online: 2, local: 5 } as const;

/** 目錄頁底（也是工具列最下面一顆的底邊）：登入了在 680px，沒登入時讓到腰封上面。 */
const PAGE_BOTTOM_PX = 680;
const PAGE_BOTTOM_GUEST_PX = 606;

/**
 * 書背底部的賬戶入口與 app 工具一列（搜尋、設定、佇列、⋯；舞臺開著時最上面多一顆舞臺），以及目錄頁底
 * （本頁工具貼著它往上排）。三種：登入了（頭像在工具列上面）、舞臺開著、沒登入（頭像換成橫跨兩欄的腰封，
 * 工具列和本頁工具都讓到腰封上面）。account 在沒登入時就是腰封。
 */
const homeDock = (mode: 'signed-in' | 'stage' | 'guest') => {
    const guest = mode === 'guest';
    const size = 34;
    const pitch = 38;
    const bottom = guest ? PAGE_BOTTOM_GUEST_PX : PAGE_BOTTOM_PX;
    const at = (fromBottom: number) => bottom - size - fromBottom * pitch;
    const toolsTop = at(mode === 'stage' ? 4 : 3);
    /** 頭像在工具列上面，隔一道短線。 */
    const avatarTop = toolsTop - 14 - size;
    return {
        stage: spineIcon(at(4), size),
        tools: spineBand(toolsTop - 4, bottom - toolsTop + 8),
        search: spineIcon(at(3), size),
        settings: spineIcon(at(2), size),
        queue: spineIcon(at(1), size),
        more: spineIcon(at(0), size),
        account: guest
            ? { left: 0, right: 0, top: sy(620), height: sy(52) }
            : spineBand(avatarTop, size + 6),
        /** 書背地腳那道細線（工具列下面；沒登入時在腰封上面）。 */
        footRule: { left: sx(14), width: sx(SPINE_PX - 28), top: sy(guest ? 612 : 692), height: sy(1) },
    } satisfies Record<string, PonderRelativeRect>;
};

export const BRAVAIS_HOME_DOCK = homeDock('signed-in');
export const BRAVAIS_HOME_DOCK_STAGE = homeDock('stage');
export const BRAVAIS_HOME_DOCK_GUEST = homeDock('guest');

const { online: ONLINE_TOOL_ROWS, local: LOCAL_TOOL_ROWS } = BRAVAIS_HOME_PAGE_TOOL_ROWS;

export const BRAVAIS_HOME_SEAM_GEOMETRY = {
    /** 左欄書背（略深的一整條）與右欄目錄頁。 */
    spine: { left: 0, top: 0, bottom: 0, width: sx(SPINE_PX) },
    contents: { left: sx(SPINE_PX), right: 0, top: 0, bottom: 0 },
    /** 書背天頭那道細線。 */
    spineHead: { left: sx(14), width: sx(SPINE_PX - 28), top: sy(10), height: sy(1) },
    title: { left: sx(18), width: sx(40), top: sy(22), height: sy(14) },
    fold: spineIcon(44, 28),
    tabs: spineBand(86, 4 * 64 + 58 + 8),
    /** 一級頁籤的位置（首頁兩級頁籤的組：Folia、當前線上音源、本地、Navidrome，示意圖畫前四個；第五個位置留給模組的首頁頁面）。 */
    tab: [homeTab(0), homeTab(1), homeTab(2), homeTab(3), homeTab(4)],
    /** 章名：當前頁籤的全名，下面一道細線。 */
    heading: pageRow(18, 34),
    /** 目錄式的二級切換，一項一行（序號、全名、圖示）：線上頁籤四行，本地三行。 */
    section: [tocRow(0), tocRow(1), tocRow(2), tocRow(3)],
    /** 本地那一頁的目錄（三行），教程高亮的是它。 */
    sections: pageRow(TOC_TOP - 2, 3 * TOC_PITCH + 2),
    /** 「直達」：本地一項（全部歌曲），接在三行目錄下面；線上頁籤兩項，接在四行目錄下面。 */
    shortcuts: jumpsRect(3, 1),
    shortcutsOnline: jumpsRect(4, 2),
    /** 「本頁工具」：本地五行、線上兩行，貼著目錄頁底；沒登入時讓到腰封上面。 */
    pageTools: pageToolsRect(LOCAL_TOOL_ROWS, PAGE_BOTTOM_PX),
    pageToolsOnline: pageToolsRect(ONLINE_TOOL_ROWS, PAGE_BOTTOM_PX),
    pageToolsGuest: pageToolsRect(ONLINE_TOOL_ROWS, PAGE_BOTTOM_GUEST_PX),
    /** 過濾輸入位：只在正在輸入或有過濾詞時出現，在本頁工具上面。 */
    filter: pageRow(PAGE_BOTTOM_PX - groupHeight(ONLINE_TOOL_ROWS) - 8 - 28, 28),
    /** 「⋯」選單：從「⋯」上方彈出，從書背往目錄頁伸，蓋在本頁工具上。 */
    menuPopup: { left: sx(8), width: sx(200), top: sy(558), height: sy(80) },
} satisfies Record<string, PonderRelativeRect | PonderRelativeRect[]>;

/** 首頁的搜尋態：縫展開成完整寬度（300px），相對那一檔的縫。 */
export const BRAVAIS_SEARCH_SEAM_GEOMETRY = {
    crumbs: { left: 0.07, right: 0.07, top: 0.028, height: 0.03 },
    box: { left: 0.07, right: 0.07, top: 0.085, height: 0.058 },
    hint: { left: 0.07, right: 0.07, top: 0.162, height: 0.05 },
    submit: { left: 0.07, top: 0.232, width: 0.38, height: 0.052 },
} satisfies Record<string, PonderRelativeRect>;

/** 集合層的完整資訊條（300px），相對那一檔的縫。 */
export const BRAVAIS_STRIP_GEOMETRY = {
    /** ‹ 與麵包屑那一行。 */
    crumbs: { left: 0.06, right: 0.06, top: 0.02, height: 0.045 },
    filter: { left: 0.06, right: 0.06, top: 0.08, height: 0.045 },
    title: { left: 0.04, right: 0.04, top: 0.142, height: 0.48 },
    meta: { left: 0.06, top: 0.652, width: 0.14, height: 0.022 },
    about: { left: 0.06, right: 0.06, top: 0.69, height: 0.085 },
    actions: { left: 0.06, right: 0.06, top: 0.79, height: 0.052 },
    star: { right: 0.06, top: 0.79, width: 0.1, height: 0.052 },
    list: { left: 0.06, top: 0.862, width: 0.27, height: 0.046 },
    more: { left: 0.36, top: 0.862, width: 0.27, height: 0.046 },
    /** 「⋯ 更多」：懸浮在按鈕行上方，最後一項是「摺疊資訊條」。 */
    menu: { left: 0.06, width: 0.6, top: 0.575, height: 0.275 },
    menuFold: { left: 0.06, width: 0.6, top: 0.795, height: 0.05 },
} satisfies Record<string, PonderRelativeRect>;

/** 書脊（64px），相對那一檔的縫。 */
export const BRAVAIS_SPINE_GEOMETRY = {
    back: { left: 0.2, top: 0.024, width: 0.6, square: true },
    fold: { left: 0.2, top: 0.088, width: 0.6, square: true },
    title: { left: 0.18, right: 0.18, top: 0.16, height: 0.38 },
    count: { left: 0.3, right: 0.3, top: 0.56, height: 0.06 },
    play: { left: 0.2, top: 0.84, width: 0.6, square: true },
    expand: { left: 0.2, top: 0.905, width: 0.6, square: true },
} satisfies Record<string, PonderRelativeRect>;

/** 摺疊之後螢幕側邊那枚豎排標籤，相對 page。 */
export const BRAVAIS_EDGE_TAB: PonderRelativeRect = { left: 0, top: 0.3, width: 0.034, height: 0.34 };

/** 列表面板（420px），相對那一檔的縫。 */
export const BRAVAIS_PANEL_GEOMETRY = {
    crumbs: { left: 0.05, right: 0.05, top: 0.02, height: 0.045 },
    heading: { left: 0.05, top: 0.085, width: 0.5, height: 0.04 },
    toolbar: { left: 0.05, right: 0.05, top: 0.14, height: 0.045 },
    rows: { left: 0.05, right: 0.05, top: 0.2, height: 0.62 },
    hoverRow: { left: 0.05, right: 0.05, top: 0.2 + 0.0775 * 2, height: 0.0775 },
    footer: { left: 0.05, right: 0.05, top: 0.86, height: 0.05 },
} satisfies Record<string, PonderRelativeRect>;

/** 列表裡懸停那一行對應的牆上磁貼（右半面牆第一列第三行），相對 page。 */
export const BRAVAIS_PANEL_LINKED_TILE = { side: 'right' as const, index: 5 };

/** 右下角的牆面工具（與 Lattice 同一顆按鈕），相對 page。面板裡的各塊相對面板。 */
export const BRAVAIS_TOOLS_GEOMETRY = {
    button: { right: 0.016, bottom: 0.03, width: 0.046, square: true },
    panel: { right: 0.016, bottom: 0.12, width: 0.3, height: 0.56 },
    quick: { left: 0.06, right: 0.06, top: 0.05, height: 0.19 },
    volume: { left: 0.06, right: 0.06, top: 0.29, height: 0.1 },
    appearance: { left: 0.06, right: 0.06, top: 0.45, height: 0.43 },
} satisfies Record<string, PonderRelativeRect>;
