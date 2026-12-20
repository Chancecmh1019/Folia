// src/components/app/scratchpad/canvasLayout.ts
// 速記簿畫布的幾何：每組一塊卡片網格，卡片按組內序號排進固定大小的格子（索引位）。拖動時卡片跟著指標走，
// 鬆手的落點按指標下卡片中心最近的格子換算成組內序號；框選按格子的矩形判斷碰沒碰到。全是純函式，單測直接測。
// 格子之間的空隙（Spacing）可以換，還能帶卡片自己的大小（card）：展開整頁（設計稿 F）裡三頁的卡片大小各不相同
// （NOTE / PHOTO / FILM_SPACING）。

export const CARD_WIDTH = 136;
export const CARD_HEIGHT = 176;
export const CARD_GAP = 12;

export type Point = { x: number; y: number };
export type Rect = { left: number; top: number; right: number; bottom: number };
/** 卡片之間橫向、縱向的空隙；edge 是畫布內容左右的留白（預設 CONTENT_EDGE），節點要伸出第一列左邊時得放寬；card 是卡片的寬高（預設 CARD_WIDTH × CARD_HEIGHT）。 */
export type Spacing = { x: number; y: number; edge?: number; card?: { width: number; height: number } };

/** 這種空隙下一張卡片的寬高。 */
export const cardSize = (spacing: Spacing): { width: number; height: number } => (
    spacing.card ?? { width: CARD_WIDTH, height: CARD_HEIGHT }
);

/** 畫布內容左右的留白（與 CSS 的 .scratchpad-canvas-content 一致）。 */
export const CONTENT_EDGE = 16;

export const DEFAULT_SPACING: Spacing = { x: CARD_GAP, y: CARD_GAP };

/**
 * 展開整頁（設計稿 F）的三種卡片：速記簿是筆記本上的一條記錄，播放歷史是一張回憶相片（微微歪著，空隙留出歪出去的角），
 * 播放佇列是連在一起的電影膠片（橫向沒有空隙，一行接著一行；兩頭留出行尾、行首的「》」）。
 * 行與行之間隔得開（使用者定，2026-11-06）：當時框選框是螢幕方向的，紙斜著，橫著一拉就斜著碰到下一行，
 * 原來 10px 的行距一拉就序列，行距放到了 44–48px。後來框選框改成跟著紙斜（2026-11-07），行距留著，看著也鬆快。
 * 速記簿與播放佇列的卡片後來又放大了（使用者要的，2026-11-06）：筆記本 128 × 152、膠片 140 × 128，行距不變。
 * 2026-11-07 使用者嫌展開整頁太密、掛的卡也多：三種卡再放大約 1.45 倍，空隙跟著放寬，一屏的卡少一半左右
 * （畫布只掛看得見的那幾行，卡少了渲染也輕）。總覽一行只放頭幾張，用另一套小尺寸（*_ROW_SPACING）。
 * 卡片裡面的尺寸（封面高、字號）在 scratchpad.css 的「展開整頁的大卡」一節，改這裡的寬高要一起改。
 */
export const NOTE_SPACING: Spacing = { x: 28, y: 56, edge: 10, card: { width: 184, height: 220 } };
export const PHOTO_SPACING: Spacing = { x: 28, y: 60, edge: 10, card: { width: 152, height: 188 } };
/** 評論頁展開整頁的目錄卡（設計稿 G 組 CommentsSheet 的 172 × 214）。 */
export const CATALOG_SPACING: Spacing = { x: 28, y: 40, edge: 10, card: { width: 172, height: 214 } };
/** 膠片寬是 28 的整數倍：齒孔每 28px 一個，一格接一格時間距接得上。 */
export const FILM_SPACING: Spacing = { x: 0, y: 56, edge: 28, card: { width: 196, height: 176 } };

/**
 * 總覽裡一行卡的尺寸。第四頁「評論」加進來以後（2026-11-24，設計稿 G 組的四行總覽）四行要排進一屏，
 * 卡都壓到 102px 高（原來筆記本 152、相片與膠片 128）；評論是一張橫著的目錄卡。卡里面的尺寸在 scratchpad.css 的「總覽裡的小卡」一節。
 * 膠片寬仍是 28 的整數倍（齒孔接得上）。
 */
export const NOTE_ROW_SPACING: Spacing = { x: 14, y: 44, edge: 10, card: { width: 104, height: 102 } };
export const PHOTO_ROW_SPACING: Spacing = { x: 14, y: 48, edge: 10, card: { width: 92, height: 102 } };
export const FILM_ROW_SPACING: Spacing = { x: 0, y: 48, edge: 28, card: { width: 112, height: 102 } };
export const CATALOG_ROW_SPACING: Spacing = { x: 14, y: 44, edge: 10, card: { width: 132, height: 102 } };

/** 這麼寬的網格放得下幾列（至少一列）。 */
export const columnsFor = (width: number, spacing: Spacing = DEFAULT_SPACING): number => (
    Math.max(1, Math.floor((width + spacing.x) / (cardSize(spacing).width + spacing.x)))
);

/** 第 index 個格子的左上角（相對網格原點）。 */
export const slotPosition = (index: number, columns: number, spacing: Spacing = DEFAULT_SPACING): Point => ({
    x: (index % columns) * (cardSize(spacing).width + spacing.x),
    y: Math.floor(index / columns) * (cardSize(spacing).height + spacing.y),
});

/** count 張卡片的網格有多高（沒有卡片時為 0）。 */
export const gridHeight = (count: number, columns: number, spacing: Spacing = DEFAULT_SPACING): number => {
    if (count <= 0) return 0;
    const rows = Math.ceil(count / columns);
    return rows * cardSize(spacing).height + (rows - 1) * spacing.y;
};

/**
 * 卡片左上角落在 topLeft（相對網格原點）時，它該吸附到哪個序號：取卡片中心最近的格子，
 * 再夾進 [0, slotCount]（slotCount 是挪走被拖的卡之後組裡剩下的張數——可以排在最後一張後面）。
 */
export const dropIndexAt = (topLeft: Point, columns: number, slotCount: number, spacing: Spacing = DEFAULT_SPACING): number => {
    const { width, height } = cardSize(spacing);
    const column = Math.min(columns - 1, Math.max(0, Math.round(topLeft.x / (width + spacing.x))));
    const row = Math.max(0, Math.round(topLeft.y / (height + spacing.y)));
    return Math.min(slotCount, Math.max(0, row * columns + column));
};

/**
 * 拖動中組裡每張不動的卡顯示在哪個格子：被拖的卡先拿走，剩下的按原順序排，在 dropIndex 處空出 movingCount 個位置。
 * 返回 key → 序號；被拖的卡不在裡面（它們跟著指標）。
 */
export const previewSlots = (
    keys: readonly string[],
    moving: ReadonlySet<string>,
    dropIndex: number,
): Map<string, number> => {
    const slots = new Map<string, number>();
    let index = 0;
    for (const key of keys) {
        if (moving.has(key)) continue;
        if (index === dropIndex) index += moving.size;
        slots.set(key, index);
        index += 1;
    }
    return slots;
};

/** 總覽裡一行佔的高度：資訊條 72 + 往下 12 + 卡（102）。 */
export const OVERVIEW_ROW_BLOCK = 186;
/** 兩行之間至少隔多少（一行的高度再留 14）。 */
export const OVERVIEW_ROW_MIN_STEP = 200;
/**
 * 視窗矮得連一行一行挨著都放不下時，行距最多再擠到多少：上一行卡片的底邊壓住下一行資訊條頂上 24px（上面的行疊在上面）。
 * 四行比三行多要 186px，不讓它擠，768 高的螢幕最後一行就出了視窗；擠到這裡，716 高還放得下，再矮才出底邊。
 */
export const OVERVIEW_ROW_TUCKED_STEP = OVERVIEW_ROW_BLOCK - 24;
/** 第一行最高到哪（讓開視窗標題欄）、最後一行的卡離視窗底邊至少多少。 */
const OVERVIEW_TOP_MIN = 36;
const OVERVIEW_BOTTOM_GAP = 8;
/** 四行在窗口裡的比例位置（照設計稿 G 組 1440 × 900 時的 63 / 261 / 459 / 657，行距由 OVERVIEW_ROW_MIN_STEP 撐到 200）。 */
const OVERVIEW_ROW_RATIOS = [0.07, 0.29, 0.51, 0.73];

/**
 * 紙繞中心轉 tilt 度時，離中線 offset（往右為正）處在螢幕上比中線低多少（px；往左是負的，比中線高）。
 * 內容安全區都按它算：越靠右的東西轉下去越低，會出視窗底邊。
 */
export const tiltDrop = (offset: number, tilt: number): number => offset * Math.sin((tilt * Math.PI) / 180);

/** 總覽每一行最右端（行尾那塊「還有幾首」，離紙右邊約 200px）比中線低多少：排行時底下多留這一截。 */
export const overviewBottomInset = (sheetWidth: number, tilt: number): number => (
    Math.max(0, Math.ceil(tiltDrop(sheetWidth / 2 - 200, tilt)))
);

/**
 * 總覽每一行資訊條的頂邊（視窗座標，不含紙上下多出來的那一截）：按比例排；行與行至少隔 OVERVIEW_ROW_MIN_STEP；
 * 視窗矮到最後一行的卡出了底邊時，先整體往上挪（不高過標題欄），還不夠就把行距擠到正好一行高，再不夠讓行疊一點（OVERVIEW_ROW_TUCKED_STEP）。
 * bottomInset：底下另外讓出來的高度（紙斜著時行的右端比中間低，見 overviewBottomInset）。
 */
export const overviewRowTops = (viewHeight: number, bottomInset = 0): number[] => {
    const tops = OVERVIEW_ROW_RATIOS.map(ratio => ratio * viewHeight);
    for (let index = 1; index < tops.length; index += 1) tops[index] = Math.max(tops[index], tops[index - 1] + OVERVIEW_ROW_MIN_STEP);
    const room = viewHeight - OVERVIEW_BOTTOM_GAP - bottomInset;
    const last = tops.length - 1;
    const overflow = tops[last] + OVERVIEW_ROW_BLOCK - room;
    if (overflow <= 0) return tops;
    const shift = Math.min(overflow, Math.max(0, tops[0] - OVERVIEW_TOP_MIN));
    const shifted = tops.map(top => top - shift);
    if (shifted[last] + OVERVIEW_ROW_BLOCK <= room) return shifted;
    const step = Math.max(OVERVIEW_ROW_TUCKED_STEP, (room - OVERVIEW_ROW_BLOCK - shifted[0]) / last);
    return shifted.map((_, index) => shifted[0] + index * step);
};

/** 兩點拉出的矩形（不管哪個方向拉的）。 */
export const rectFromPoints = (a: Point, b: Point): Rect => ({
    left: Math.min(a.x, b.x),
    top: Math.min(a.y, b.y),
    right: Math.max(a.x, b.x),
    bottom: Math.max(a.y, b.y),
});

export const rectsIntersect = (a: Rect, b: Rect): boolean => (
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
);

/** 網格原點在 origin 時第 index 張卡的矩形（和框選矩形同一個座標系）。 */
export const cardRect = (origin: Point, index: number, columns: number, spacing: Spacing = DEFAULT_SPACING): Rect => {
    const { x, y } = slotPosition(index, columns, spacing);
    const { width, height } = cardSize(spacing);
    return { left: origin.x + x, top: origin.y + y, right: origin.x + x + width, bottom: origin.y + y + height };
};

