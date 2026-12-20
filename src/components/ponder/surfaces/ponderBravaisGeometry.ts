import type { PonderRelativeRect } from '../../../types/ponder';

// src/components/ponder/surfaces/ponderBravaisGeometry.ts
// bravais 牆（教程 bravais-wall）的合成介面與錨點共用的幾何和內容表。
//
// 和 ponderSurfaceGeometry 同一條規矩：PonderBravaisWallSurface 用這裡的矩形畫磁貼，bravaisWall.target.ts 用同一組數
// 宣告錨點，兩邊不各寫一份百分比。單獨成一個檔案，是為了不和別的教程擠在那張共享幾何表裡。
//
// 座標系一律是 page（合成介面整塊）的 0..1。page 的高寬比鎖成 BRAVAIS_PAGE_ASPECT，所以「單位格」在 x、y 上各有一個
// 換算係數，按單位格寫的方塊在任何視窗下都還是方的。
//
// 牆照真實實現的結構來畫：縫開在塊邊界上，左右各是半面牆；每塊 8×8 個單位格（真實是 12×8，合成介面裡只露得下這麼寬），
// 塊裡按模板擺 8～9 張大小不一的磁貼，牆是無限的 —— 塊按模板迴圈鋪開，內容也迴圈。

/** page 的高寬比（高 ÷ 寬）。target 的 surface 錨點用同一個值鎖形狀。 */
export const BRAVAIS_PAGE_ASPECT = 0.6;

/** 縫（首頁窄縫）：page 正中一道豎條。 */
export const BRAVAIS_SEAM = { left: 0.455, width: 0.09 } as const;

const HALF_COLS = 8;
/** 一個單位格的寬度（page 寬度的比例）。 */
const UNIT_X = BRAVAIS_SEAM.left / HALF_COLS;
/** 一個單位格的高度（page 高度的比例）：單位格在畫素上是正方形。 */
const UNIT_Y = UNIT_X / BRAVAIS_PAGE_ASPECT;
/** 第 0 行塊的頂邊離 page 頂邊多遠：上面露出一截上一塊，牆看起來是無限的。 */
const ROW0_Y = 0.06;
/** 磁貼之間的間距（x 方向，page 寬度比例），y 方向按高寬比換算。 */
const GAP_X = 0.006;
const GAP_Y = GAP_X / BRAVAIS_PAGE_ASPECT;

export type BravaisHalf = 'left' | 'right';

const halfOriginX = (half: BravaisHalf) => (half === 'left' ? 0 : BRAVAIS_SEAM.left + BRAVAIS_SEAM.width);

/** 按單位格算一張磁貼的矩形（已扣掉間距）。col / row 是這一半牆裡的全域性單位格座標。 */
const unitRect = (half: BravaisHalf, col: number, row: number, w: number, h: number): PonderRelativeRect => ({
    left: halfOriginX(half) + col * UNIT_X + GAP_X / 2,
    top: ROW0_Y + row * UNIT_Y + GAP_Y / 2,
    width: w * UNIT_X - GAP_X,
    height: h * UNIT_Y - GAP_Y,
});

type TemplateCell = { col: number; row: number; w: number; h: number };

/** 模板 A：左半面牆第 0 塊用它，聚焦卡的讓位就發生在這一塊裡。順序就是塊內的 rank 順序。 */
const TEMPLATE_A: readonly TemplateCell[] = [
    { col: 0, row: 0, w: 4, h: 4 },
    { col: 4, row: 0, w: 2, h: 2 },
    { col: 6, row: 0, w: 2, h: 2 },
    { col: 4, row: 2, w: 4, h: 4 },
    { col: 0, row: 4, w: 2, h: 2 },
    { col: 2, row: 4, w: 2, h: 2 },
    { col: 0, row: 6, w: 4, h: 2 },
    { col: 4, row: 6, w: 4, h: 2 },
];

/** 模板 B：右半面牆第 0 塊。 */
const TEMPLATE_B: readonly TemplateCell[] = [
    { col: 0, row: 0, w: 2, h: 2 },
    { col: 2, row: 0, w: 2, h: 2 },
    { col: 4, row: 0, w: 4, h: 4 },
    { col: 0, row: 2, w: 4, h: 4 },
    { col: 4, row: 4, w: 2, h: 2 },
    { col: 6, row: 4, w: 2, h: 2 },
    { col: 0, row: 6, w: 2, h: 2 },
    { col: 2, row: 6, w: 2, h: 2 },
    { col: 4, row: 6, w: 4, h: 2 },
];

/**
 * 聚焦卡展開之後模板 A 那一塊的樣子：被點的歌（模板裡的第 3 張）放大成 6×6，其餘七張在剩下的 L 形裡各佔 2×2。
 * 下標與 TEMPLATE_A 一一對應 —— 磁貼身份不變，只換位置與尺寸，塊外什麼都不動。
 */
const TEMPLATE_A_EXPANDED: readonly TemplateCell[] = [
    { col: 0, row: 0, w: 2, h: 2 },
    { col: 2, row: 6, w: 2, h: 2 },
    { col: 4, row: 6, w: 2, h: 2 },
    { col: 2, row: 0, w: 6, h: 6 },
    { col: 0, row: 2, w: 2, h: 2 },
    { col: 0, row: 4, w: 2, h: 2 },
    { col: 0, row: 6, w: 2, h: 2 },
    { col: 6, row: 6, w: 2, h: 2 },
];

/** 模板 A 裡展開成聚焦卡的那一張。 */
const FOCUS_INDEX = 3;

export type BravaisSlot = {
    /** `<half>:<bx>:<by>:<i>`，內容表與錨點都按它找。 */
    key: string;
    half: BravaisHalf;
    bx: number;
    by: number;
    index: number;
    rect: PonderRelativeRect;
    /** 中心點，單位是單位格（左右兩半連成同一個座標系，縫佔 BRAVAIS_SEAM.width / UNIT_X 格）。 */
    center: { x: number; y: number };
};

const SEAM_UNITS = BRAVAIS_SEAM.width / UNIT_X;

const templateFor = (half: BravaisHalf, bx: number, by: number) => (
    (half === 'left' ? bx + by : bx + by + 1) % 2 === 0 ? TEMPLATE_A : TEMPLATE_B
);

const buildSlot = (half: BravaisHalf, bx: number, by: number, index: number, cell: TemplateCell): BravaisSlot => {
    const col = bx * HALF_COLS + cell.col;
    const row = by * HALF_COLS + cell.row;
    const worldX = (half === 'left' ? 0 : HALF_COLS + SEAM_UNITS) + col + cell.w / 2;
    return {
        key: `${half}:${bx}:${by}:${index}`,
        half,
        bx,
        by,
        index,
        rect: unitRect(half, col, row, cell.w, cell.h),
        center: { x: worldX, y: row + cell.h / 2 },
    };
};

const blockSlots = (half: BravaisHalf, bx: number, by: number) => (
    templateFor(half, bx, by).map((cell, index) => buildSlot(half, bx, by, index, cell))
);

/** 屏內那兩塊（左右各一塊）再加上下各露出的一截：不平移時看得見的全部磁貼。 */
const VISIBLE_BLOCKS: readonly [BravaisHalf, number, number][] = [
    ['left', 0, -1], ['left', 0, 0], ['left', 0, 1],
    ['right', 0, -1], ['right', 0, 0], ['right', 0, 1],
];

/** 平移、滾動、縫合上時會進入視口的塊：右邊多一列（牆往左拖），左邊多一列（進 Lattice 時兩半牆往中間靠）。 */
const WORLD_BLOCKS: readonly [BravaisHalf, number, number][] = [
    ['left', -1, -1], ['left', -1, 0], ['left', -1, 1],
    ...VISIBLE_BLOCKS,
    ['right', 1, -1], ['right', 1, 0], ['right', 1, 1],
];

export const BRAVAIS_VISIBLE_SLOTS: readonly BravaisSlot[] = VISIBLE_BLOCKS.flatMap(([half, bx, by]) => blockSlots(half, bx, by));
export const BRAVAIS_WORLD_SLOTS: readonly BravaisSlot[] = WORLD_BLOCKS.flatMap(([half, bx, by]) => blockSlots(half, bx, by));

const slotKey = (half: BravaisHalf, index: number, bx = 0, by = 0) => `${half}:${bx}:${by}:${index}`;

const slotByKey = (key: string): BravaisSlot => {
    const slot = BRAVAIS_WORLD_SLOTS.find(candidate => candidate.key === key);
    if (!slot) throw new Error(`[ponderBravaisGeometry] unknown slot ${key}`);
    return slot;
};

/** 展開聚焦卡之後左半面牆第 0 塊的樣子（下標同 TEMPLATE_A）。 */
export const BRAVAIS_FOCUS_BLOCK_SLOTS: readonly BravaisSlot[] = TEMPLATE_A_EXPANDED.map((cell, index) => buildSlot('left', 0, 0, index, cell));

// ---------------------------------------------------------------------------------------------
// 內容
// ---------------------------------------------------------------------------------------------

export type BravaisTileKind = 'track' | 'album' | 'playlist' | 'artist' | 'folder' | 'feed';
export type BravaisSpecial = 'liked' | 'personal-fm' | 'all-songs';

export type BravaisWallItem = {
    kind: BravaisTileKind;
    /** 封面的色相。 */
    hue: number;
    /** 集合的曲目數（標籤寫「種類 · N」）。 */
    count?: number;
    special?: BravaisSpecial;
    /** 歌曲左上角的序號。 */
    number?: string;
    /** 標題佔位條的長度（0..1）。 */
    titleWidth: number;
};

/** 集合 / 歌手 / 歌曲混排的首頁內容池；屏內那幾張單獨指定，其餘按位置雜湊取。 */
const HOME_POOL: readonly BravaisWallItem[] = [
    { kind: 'playlist', hue: 286, count: 48, titleWidth: 0.62 },
    { kind: 'artist', hue: 18, titleWidth: 0.5 },
    { kind: 'album', hue: 168, count: 11, titleWidth: 0.7 },
    { kind: 'track', hue: 212, number: '07', titleWidth: 0.56 },
    { kind: 'playlist', hue: 32, count: 120, titleWidth: 0.48 },
    { kind: 'album', hue: 330, count: 9, titleWidth: 0.66 },
    { kind: 'artist', hue: 248, titleWidth: 0.44 },
    { kind: 'track', hue: 96, number: '12', titleWidth: 0.6 },
    { kind: 'playlist', hue: 196, count: 36, titleWidth: 0.54 },
    { kind: 'album', hue: 4, count: 14, titleWidth: 0.5 },
];

const hashIndex = (key: string, modulo: number) => {
    let hash = 7;
    for (const character of key) hash = (hash * 31 + character.charCodeAt(0)) % 9973;
    return hash % modulo;
};

/**
 * 屏內那兩塊裡刻意指定的內容：每一種磁貼屏內都有，教程的字幕才指得到。
 * 左塊（模板 A）：專輯大卡、歌曲、歌手、要展開的歌、歌單、歌曲、歌曲、歌單。
 * 右塊（模板 B）：歌手、歌曲、「我喜歡的音樂」、要開啟的歌單、私人 FM、歌曲、專輯、歌手、「全部歌曲」。
 */
const HOME_OVERRIDES: Record<string, BravaisWallItem> = {
    [slotKey('left', 0)]: { kind: 'album', hue: 168, count: 12, titleWidth: 0.66 },
    [slotKey('left', 1)]: { kind: 'track', hue: 212, number: '03', titleWidth: 0.6 },
    [slotKey('left', 2)]: { kind: 'artist', hue: 24, titleWidth: 0.56 },
    [slotKey('left', 3)]: { kind: 'track', hue: 192, number: '21', titleWidth: 0.62 },
    [slotKey('left', 4)]: { kind: 'playlist', hue: 300, count: 24, titleWidth: 0.6 },
    [slotKey('left', 5)]: { kind: 'track', hue: 40, number: '08', titleWidth: 0.54 },
    [slotKey('left', 6)]: { kind: 'track', hue: 128, number: '15', titleWidth: 0.42 },
    [slotKey('left', 7)]: { kind: 'playlist', hue: 260, count: 64, titleWidth: 0.4 },
    [slotKey('right', 0)]: { kind: 'artist', hue: 338, titleWidth: 0.5 },
    [slotKey('right', 1)]: { kind: 'track', hue: 84, number: '05', titleWidth: 0.58 },
    [slotKey('right', 2)]: { kind: 'playlist', hue: 350, count: 30, special: 'liked', titleWidth: 0.7 },
    [slotKey('right', 3)]: { kind: 'playlist', hue: 276, count: 350, titleWidth: 0.6 },
    [slotKey('right', 4)]: { kind: 'feed', hue: 14, special: 'personal-fm', titleWidth: 0.6 },
    [slotKey('right', 5)]: { kind: 'track', hue: 150, number: '11', titleWidth: 0.5 },
    [slotKey('right', 6)]: { kind: 'album', hue: 220, count: 10, titleWidth: 0.6 },
    [slotKey('right', 7)]: { kind: 'artist', hue: 56, titleWidth: 0.48 },
    [slotKey('right', 8)]: { kind: 'folder', hue: 180, count: 128, special: 'all-songs', titleWidth: 0.42 },
};

export const bravaisHomeItem = (slot: BravaisSlot): BravaisWallItem => (
    HOME_OVERRIDES[slot.key] ?? HOME_POOL[hashIndex(slot.key, HOME_POOL.length)]
);

/** 換頁籤之後（電臺頁籤）的內容：歌單與電臺。 */
const RADIO_POOL: readonly BravaisWallItem[] = [
    { kind: 'playlist', hue: 46, count: 30, titleWidth: 0.6 },
    { kind: 'playlist', hue: 206, count: 52, titleWidth: 0.5 },
    { kind: 'playlist', hue: 312, count: 18, titleWidth: 0.66 },
    { kind: 'playlist', hue: 136, count: 40, titleWidth: 0.44 },
    { kind: 'playlist', hue: 268, count: 25, titleWidth: 0.56 },
];

const RADIO_OVERRIDES: Record<string, BravaisWallItem> = {
    [slotKey('left', 0)]: { kind: 'feed', hue: 14, special: 'personal-fm', titleWidth: 0.6 },
    [slotKey('right', 3)]: { kind: 'feed', hue: 352, count: 30, titleWidth: 0.5 },
};

export const bravaisRadioItem = (slot: BravaisSlot): BravaisWallItem => (
    RADIO_OVERRIDES[slot.key] ?? RADIO_POOL[hashIndex(`radio:${slot.key}`, RADIO_POOL.length)]
);

/** 「開啟集合」教程裡被點的那張歌單：它原地成為新層的 01 號。 */
export const BRAVAIS_ORIGIN_SLOT = slotByKey(slotKey('right', 3));
/** 磁貼種類那一章裡的歌手（懸停恢復原色的那張）。 */
export const BRAVAIS_ARTIST_SLOT = slotByKey(slotKey('left', 2));
/** 聚焦卡教程裡被點的那首歌。 */
export const BRAVAIS_FOCUS_SLOT = slotByKey(slotKey('left', FOCUS_INDEX));

const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** 屏內磁貼按離起點磁貼的距離排好：開啟集合時新層的序號就按這個順序往外數。 */
const VISIBLE_BY_ORIGIN = [...BRAVAIS_VISIBLE_SLOTS].sort((a, b) => (
    distance(a.center, BRAVAIS_ORIGIN_SLOT.center) - distance(b.center, BRAVAIS_ORIGIN_SLOT.center)
));

/** 集合層：全是歌曲，起點那張是 01，顏色沿用起點的封面（集合封面一般就是第一首的封面）。 */
export const bravaisCollectionItem = (slot: BravaisSlot): BravaisWallItem => {
    const rank = VISIBLE_BY_ORIGIN.findIndex(candidate => candidate.key === slot.key);
    const hue = slot.key === BRAVAIS_ORIGIN_SLOT.key
        ? bravaisHomeItem(slot).hue
        : 250 + hashIndex(`collection:${slot.key}`, 70);
    return {
        kind: 'track',
        hue,
        number: String(rank + 1).padStart(2, '0'),
        titleWidth: 0.4 + hashIndex(`title:${slot.key}`, 30) / 100,
    };
};

/**
 * 翻牌的「圈」：一次翻牌按到起點的距離錯開，教程裡把它壓成幾圈依次翻（每一圈是一個結果層）。
 * `rings(origin)` 返回每一圈的 slot key 列表，第 0 圈只有起點自己。
 */
const ringsFrom = (
    origin: (slot: BravaisSlot) => number,
    edges: readonly number[],
): string[][] => {
    const rings: string[][] = edges.map(() => []);
    BRAVAIS_VISIBLE_SLOTS.forEach(slot => {
        const d = origin(slot);
        const ring = edges.findIndex(edge => d <= edge);
        rings[ring === -1 ? edges.length - 1 : ring].push(slot.key);
    });
    return rings;
};

/** 開啟集合：從被點的那張往外翻，四圈。 */
export const BRAVAIS_OPEN_RINGS: readonly (readonly string[])[] = ringsFrom(
    slot => distance(slot.center, BRAVAIS_ORIGIN_SLOT.center),
    [0, 5, 9, Infinity],
);

const SEAM_CENTER_X = HALF_COLS + SEAM_UNITS / 2;

/** 返回：從縫開始往兩邊翻回去，三圈。 */
export const BRAVAIS_BACK_RINGS: readonly (readonly string[])[] = ringsFrom(
    slot => Math.abs(slot.center.x - SEAM_CENTER_X),
    [3.5, 6.5, Infinity],
);

/** 整牆入場：從視口左上角開始一波一波落回，三波。 */
export const BRAVAIS_ENTRANCE_WAVES: readonly (readonly string[])[] = ringsFrom(
    slot => slot.center.x + slot.center.y,
    [8, 15, Infinity],
);

/**
 * 部分透明檔裡是窗的那幾格（每塊 2～3 個，固定在牆的位置上）。
 * 真實實現是塊座標雜湊出來的固定亂序取前 k 個；這裡直接寫死，教程裡要指得到其中一扇。
 */
const WINDOW_SLOTS = new Set([
    slotKey('left', 1), slotKey('left', 5), slotKey('left', 6),
    slotKey('right', 1), slotKey('right', 5), slotKey('right', 7),
    slotKey('left', 2, 0, -1), slotKey('left', 4, 0, 1), slotKey('left', 7, 0, 1),
    slotKey('right', 3, 0, -1), slotKey('right', 6, 0, -1), slotKey('right', 0, 0, 1), slotKey('right', 5, 0, 1),
]);

export const isBravaisWindowSlot = (slot: BravaisSlot) => WINDOW_SLOTS.has(slot.key);

/** 部分透明檔：內容跳過窗位往後排 —— 同一塊的內容按塊內順序挪到下一個非窗的格子上，沒有內容被蓋掉。 */
export const bravaisWindowedItem = (slot: BravaisSlot): BravaisWallItem | null => {
    if (isBravaisWindowSlot(slot)) return null;
    const block = BRAVAIS_VISIBLE_SLOTS.filter(candidate => (
        candidate.half === slot.half && candidate.bx === slot.bx && candidate.by === slot.by
    ));
    const contentIndex = block.filter(candidate => candidate.index < slot.index && !isBravaisWindowSlot(candidate)).length;
    return bravaisHomeItem(block[contentIndex] ?? slot);
};

/** 部分透明檔裡字幕指著的那一扇窗（左上那塊，不會被開啟的工具面板擋住）。 */
export const BRAVAIS_WINDOW_SLOT = slotByKey(slotKey('left', 1));

// ---------------------------------------------------------------------------------------------
// 平移、浮層控制元件與錨點
// ---------------------------------------------------------------------------------------------

/** 拖動平移之後整面牆挪了多少（page 比例）：往左上拖，縫跟著牆一起往左走。 */
export const BRAVAIS_PAN = { x: -0.05, y: -0.2 } as const;
/** 滾輪再往下滾一段（純縱向）。 */
export const BRAVAIS_SCROLL = { x: -0.05, y: -0.38 } as const;

/** 進 Lattice 時縫合上：兩半牆各往中間靠半條縫。 */
export const BRAVAIS_SEAM_CLOSE_SHIFT = BRAVAIS_SEAM.width / 2;

const expanded = BRAVAIS_FOCUS_BLOCK_SLOTS[FOCUS_INDEX].rect;
const blockRect: PonderRelativeRect = unitRect('left', 0, 0, 8, 8);
const seamRect: PonderRelativeRect = { left: BRAVAIS_SEAM.left, width: BRAVAIS_SEAM.width, top: 0, height: 1 };

/** 相對 seam：首頁窄縫裡豎排的四個頁籤。換頁籤那一下點的是第二個。 */
export const BRAVAIS_SEAM_TABS: readonly PonderRelativeRect[] = [0, 1, 2, 3].map(index => ({
    left: 0.3, width: 0.4, top: 0.15 + index * 0.105, height: 0.09,
}));

/** 相對 focusCard：卡底部那排按鈕（立即播放、加入佇列；正在播放時多一顆「進入」）。 */
const FOCUS_PLAY: PonderRelativeRect = { left: 0.06, bottom: 0.06, width: 0.1, square: true };
const FOCUS_QUEUE: PonderRelativeRect = { left: 0.18, bottom: 0.06, width: 0.24, aspect: 0.4167 };
const FOCUS_ENTER: PonderRelativeRect = { left: 0.18, bottom: 0.06, width: 0.1, square: true };

const TOOLS_BUTTON: PonderRelativeRect = { right: 0.022, bottom: 0.035, width: 0.042, square: true };
const TOOLS_PANEL: PonderRelativeRect = { right: 0.022, bottom: 0.13, width: 0.26, height: 0.6 };

/** 相對 toolsPanel：頂上那排六格純圖示快捷動作（洗牌、主題、佇列、前往 Lattice、播放頁、設定）。 */
export const BRAVAIS_TOOLS_QUICK: readonly PonderRelativeRect[] = [0, 1, 2, 3, 4, 5].map(index => ({
    left: 0.04 + index * 0.153, width: 0.135, top: 0.07, height: 0.14,
}));
/** 相對 toolsPanel：各行。 */
export const BRAVAIS_TOOLS_ROWS = {
    volume: { left: 0.06, right: 0.06, top: 0.29, height: 0.1 },
    heading: { left: 0.06, right: 0.06, top: 0.42, height: 0.06 },
    look: { left: 0.04, right: 0.04, top: 0.5, height: 0.12 },
    tint: { left: 0.04, right: 0.04, top: 0.63, height: 0.12 },
    lights: { left: 0.06, right: 0.06, top: 0.8, height: 0.13 },
} satisfies Record<string, PonderRelativeRect>;

export const BRAVAIS_WALL_GEOMETRY = {
    /** 相對 page：整面牆（含縫）。 */
    wall: { left: 0, top: 0, width: 1, height: 1 },
    seam: seamRect,
    /** 相對 page：拖動、滾動之後的縫（橫向跟著牆走了 BRAVAIS_SCROLL.x）。 */
    pannedSeam: { ...seamRect, left: BRAVAIS_SEAM.left + BRAVAIS_SCROLL.x },
    /** 相對 seam。 */
    seamTab: BRAVAIS_SEAM_TABS[1],
    song: slotByKey(slotKey('left', 1)).rect,
    collection: slotByKey(slotKey('left', 0)).rect,
    artist: BRAVAIS_ARTIST_SLOT.rect,
    special: slotByKey(slotKey('right', 2)).rect,
    fm: slotByKey(slotKey('right', 4)).rect,
    origin: BRAVAIS_ORIGIN_SLOT.rect,
    focusSong: BRAVAIS_FOCUS_SLOT.rect,
    block: blockRect,
    focusCard: expanded,
    /** 相對 focusCard。 */
    focusPlay: FOCUS_PLAY,
    focusQueue: FOCUS_QUEUE,
    focusEnter: FOCUS_ENTER,
    window: BRAVAIS_WINDOW_SLOT.rect,
    tools: TOOLS_BUTTON,
    toolsPanel: TOOLS_PANEL,
    /** 相對 toolsPanel。 */
    toolsLattice: BRAVAIS_TOOLS_QUICK[3],
    toolsLook: BRAVAIS_TOOLS_ROWS.look,
} satisfies Record<string, PonderRelativeRect>;

export const BRAVAIS_FOCUS_INDEX = FOCUS_INDEX;
