import type { ScratchpadTab } from '../../../stores/useScratchpadStore';

// src/components/app/scratchpad/scratchpadLook.ts
// 速記簿 Bravais 樣式的共用定義（設計稿：Claude Design 畫布「速記簿 · Bravais 重設計」的 F 定稿）：
// 平面構成主義的紙與墨、點綴色，以及四頁各自的幾何體——速記簿圓、播放歷史三角（尖朝上）、播放佇列書名號「》」那樣的雙箭頭、
// 評論直角引號「」（設計稿 G 組，使用者定 2026-11-24）。
// 幾何體在邊緣標籤、面板、展開頁的資訊條裝飾、設定頁的小圖裡都用，形狀只在這裡算一次。純函式，不碰 DOM。

/** 構成主義的紙與墨：米白紙、黑墨，固定不隨主題。 */
export const SCRATCHPAD_PAPER = '#f4f0e6';
export const SCRATCHPAD_INK = '#141414';

/**
 * 點綴色跟主題強調色走（使用者定，2026-11-06：設計稿裡的紅只是示意）。強調色可能很亮（預設暗色主題接近白色）也可能很暗，
 * 所以按它畫在什麼上面鉗住亮度（oklch 的 L），色相與彩度照舊：
 * - 畫在米白紙上（資訊條的紅頂邊、計數斜塊、圓形記號）：L 不超過 0.52，紙色的字壓在上面也讀得清（約 4.5 : 1）——--scratchpad-mark；
 * - 畫在暗色牆面上（常駐的小圓點、幾何體）：L 不低於 0.62；日光主題的淺色牆面上：L 不超過 0.5——--scratchpad-mark-wall；
 *   面板隨日光主題換成淺灰，所以「牆上」的點綴色也是面板上的點綴色；
 * - 播放佇列那條膠片不隨主題、一直是黑的：--scratchpad-mark-dark（同暗色牆）。
 * 強調色幾乎沒有彩度時（預設的近白），鉗完是一塊中性灰，仍看得見。
 * 這幾個變數寫在 scratchpad.css（.scratchpad-root 與 .scratchpad-look 上）：網頁版可能跑在不認 oklch(from …) 的瀏覽器裡，
 * 那裡退回下面這兩種固定的構成主義紅（紙上 4.7 : 1、暗牆 4.9 : 1、日光牆 4.6 : 1）。
 */
export const SCRATCHPAD_MARK_FALLBACK = '#c43521';
export const SCRATCHPAD_MARK_WALL_FALLBACK = '#e45a43';

/** 速記簿根節點上寫的變數：紙、墨，以及常駐在牆上的小記號用的顏色（暗色牆用紙色，日光牆用墨色）。點綴色在樣式表裡。 */
export const scratchpadLookVars = (isDaylight: boolean): Record<string, string> => ({
    '--scratchpad-paper': SCRATCHPAD_PAPER,
    '--scratchpad-ink': SCRATCHPAD_INK,
    '--scratchpad-rest-ink': isDaylight ? SCRATCHPAD_INK : SCRATCHPAD_PAPER,
});

/** 四頁的先後：換頁動畫的方向、細紙帶的上下、資訊條上的編號（01–04）都按它。 */
export const SCRATCHPAD_TABS: readonly ScratchpadTab[] = ['notes', 'history', 'queue', 'comments'];

export type ScratchpadShapeKind = 'circle' | 'tri' | 'chev' | 'bracket';

/** 資訊條上一顆裝飾：實心（點綴色）、線框、墨色、鏤空（面板底下的黑）、或一張裁成這一頁幾何體的佇列封面。 */
export type ScratchpadDecoStyle = 'fill' | 'wire' | 'ink' | 'hollow' | 'image';

export type ScratchpadDeco = {
    /** 相對資訊條左上角（px），可以探出條外，被條的邊裁掉。 */
    x: number;
    y: number;
    size: number;
    style: ScratchpadDecoStyle;
    /** 轉多少度。 */
    rotate: number;
};

const deco = (x: number, y: number, size: number, style: ScratchpadDecoStyle, rotate = 0): ScratchpadDeco => ({ x, y, size, style, rotate });

/**
 * 左緣面板頂上那條米白資訊條的裝飾：每頁一組固定的「隨機」位置，撒在標題右邊那段空白裡（設計稿 A 按 F 適配的那一版，原樣搬過來）。
 * 條寬 404px（面板 368px，再探出 36px；原來左邊有一列頁籤時是 340px，2026-11-07 去掉頁籤列後整組右移 64px）。
 */
/** 固定種子的偽隨機數（mulberry32）：裝飾每次生成都一樣。 */
export const mulberry32 = (seed: number) => {
    let state = seed | 0;
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
};

const DECO_SEEDS: Record<ScratchpadTab, number> = { notes: 11, history: 23, queue: 37, comments: 53 };
const SCATTER_STYLES: readonly ScratchpadDecoStyle[] = ['fill', 'wire', 'hollow', 'image', 'ink', 'wire', 'fill', 'image', 'hollow', 'fill', 'ink', 'wire'];
/** 資訊條右端留給按鈕的寬度（按鈕寬度不同，裝飾的右界跟著變；最右 220px 轉出螢幕）。三行總覽那一版右端只有短短一截。 */
const ACTION_ROOM: Record<'full' | 'row', Record<ScratchpadTab, number>> = {
    full: { notes: 538, history: 488, queue: 448, comments: 448 },
    row: { notes: 538, history: 492, queue: 448, comments: 448 },
};
/** 資訊條高度（含上下邊）：展開整頁 120px，三行總覽 72px。 */
export const BAND_HEIGHTS = { full: 120, row: 72 } as const;

/**
 * 展開整頁（120px 高）與三行總覽（72px 高）那條資訊條（width 寬）上的裝飾：同一種幾何體隨機撒在標題與按鈕之間的空白裡，按鈕上方那一截再放幾顆小的；
 * 大小、樣式、角度隨機，按頁固定種子（設計稿 F 的 gen-f 同一套演算法）。線框與鏤空整個落在條內，填充與封面可以探出條的上下沿；
 * 互相之間留一點空，不壓文字和按鈕。
 */
export const scatterBandDecos = (tab: ScratchpadTab, width: number, variant: 'full' | 'row' = 'full'): ScratchpadDeco[] => {
    const full = variant === 'full';
    const random = mulberry32(DECO_SEEDS[tab] * (full ? 7 : 3));
    const inner = BAND_HEIGHTS[variant] - 7;
    const split = width - ACTION_ROOM[variant][tab];
    // 按鈕上方那一截也不早於標題的右邊（742px）：紙窄時（手機）按鈕區的左沿會落到標題前面，裝飾就壓在標題與「‹ 三行總覽」上。
    const zones: [number, number, number][] = full ? [[742, split, 99], [Math.max(split, 742), width - 220, 54]] : [[650, split, 99]];
    const placed: ScratchpadDeco[] = [];
    for (let tries = 0; placed.length < (full ? 15 : 11) && tries < 600; tries += 1) {
        const style = SCATTER_STYLES[Math.floor(random() * SCATTER_STYLES.length)];
        const [x0, x1, yMax] = zones[random() < 0.82 || zones.length === 1 ? 0 : 1];
        const bottom = Math.min(yMax === 99 ? inner : yMax, inner);
        const inside = style === 'wire' || style === 'hollow';
        const maxSize = inside ? bottom - 8 : (full ? 104 : 74);
        const minSize = style === 'image' ? 34 : 12;
        const size = Math.round(minSize + Math.pow(random(), 1.7) * Math.max(0, Math.min(maxSize, full ? 96 : 66) - minSize));
        if (size < minSize || x1 - x0 < size + 4) continue;
        const yLow = inside ? 4 : -Math.round(size * 0.45);
        const yHigh = inside ? bottom - 4 - size : (yMax === 99 ? Math.round(inner - size * 0.55) : bottom - size);
        if (yHigh < yLow) continue;
        const x = Math.round(x0 + random() * (x1 - x0 - size));
        const y = Math.round(yLow + random() * (yHigh - yLow));
        const hit = placed.some(other => x < other.x + other.size + 6 && x + size + 6 > other.x && y < other.y + other.size + 6 && y + size + 6 > other.y);
        if (hit) continue;
        const rotate = tab === 'notes' || tab === 'comments' ? 0 : Math.round((random() - 0.5) * 56);
        // gen-f 在這裡挑一張佇列封面：照樣取一個數，後面的位置才和設計稿一樣。
        random();
        placed.push({ x, y, size, style, rotate });
    }
    return placed;
};

/** 收起的細紙帶（36px 高）上的小裝飾：隨機撒幾顆，大多在左半段（右半段轉出螢幕、被播放膠囊擋住）。 */
export const scatterSlimDecos = (tab: ScratchpadTab): ScratchpadDeco[] => {
    const random = mulberry32(DECO_SEEDS[tab] * 13);
    const styles: ScratchpadDecoStyle[] = ['fill', 'wire', 'ink', 'hollow'];
    const decos: ScratchpadDeco[] = [];
    let x = 500;
    while (x < 1300) {
        x += 30 + Math.round(random() * 70);
        const size = 10 + Math.round(random() * 12);
        const style = styles[Math.floor(random() * styles.length)];
        const y = Math.round(4 + random() * (29 - 8 - size));
        const rotate = tab === 'notes' || tab === 'comments' ? 0 : Math.round((random() - 0.5) * 40);
        decos.push({ x, y, size, style, rotate });
    }
    return decos;
};

export const SCRATCHPAD_PANEL_BAND_DECOS: Record<ScratchpadTab, readonly ScratchpadDeco[]> = {
    notes: [deco(240, -10, 26, 'fill'), deco(270, 14, 30, 'wire'), deco(308, -6, 40, 'image'), deco(356, 22, 20, 'hollow'), deco(376, -12, 30, 'fill'), deco(326, 38, 14, 'ink')],
    history: [deco(246, 8, 28, 'wire', -14), deco(280, -12, 36, 'image', 18), deco(322, 26, 18, 'fill', -22), deco(346, -8, 30, 'fill', 9), deco(382, 18, 22, 'hollow', -6), deco(240, 40, 12, 'ink', 25)],
    queue: [deco(242, 12, 28, 'fill', -8), deco(278, -10, 40, 'image', 12), deco(326, 18, 24, 'wire', -20), deco(356, -6, 22, 'ink', 16), deco(380, 26, 18, 'hollow'), deco(254, -12, 14, 'fill', 24)],
    comments: [deco(244, -8, 30, 'fill'), deco(282, 16, 26, 'wire'), deco(314, -10, 38, 'image'), deco(358, 20, 22, 'hollow'), deco(378, -12, 28, 'ink'), deco(250, 34, 14, 'fill')],
};

/** 每一頁的幾何體。 */
export const SCRATCHPAD_TAB_SHAPES: Record<ScratchpadTab, ScratchpadShapeKind> = {
    notes: 'circle',
    history: 'tri',
    queue: 'chev',
    comments: 'bracket',
};

type Point = readonly [number, number];

/** 幾何體在 size × size 的方框裡的多邊形（圓用 36 邊形近似）；「》」是兩個分開的粗尖角；「」是左上、右下兩個直角。 */
export const scratchpadShapePolygons = (kind: ScratchpadShapeKind, size: number): Point[][] => {
    if (kind === 'circle') {
        const r = size / 2;
        return [Array.from({ length: 36 }, (_, k): Point => {
            const angle = (k / 36) * Math.PI * 2;
            return [r + r * Math.cos(angle), r + r * Math.sin(angle)];
        })];
    }
    if (kind === 'tri') return [[[size / 2, 0], [size, size], [0, size]]];
    if (kind === 'bracket') {
        // 兩筆粗 0.2、長 0.56 / 0.72（設計稿 G 組的 bracket）。
        const stroke = size * 0.2;
        const arm = size * 0.56;
        const leg = size * 0.72;
        return [
            [[0, 0], [arm, 0], [arm, stroke], [stroke, stroke], [stroke, leg], [0, leg]],
            [[size, size], [size - arm, size], [size - arm, size - stroke], [size - stroke, size - stroke], [size - stroke, size - leg], [size, size - leg]],
        ];
    }
    const thickness = size * 0.22;
    const width = size * 0.56;
    const chevron = (dx: number): Point[] => [
        [dx, 0], [dx + thickness, 0], [dx + width, size / 2], [dx + thickness, size], [dx, size], [dx + width - thickness, size / 2],
    ];
    return [chevron(0), chevron(size - width)];
};

const fixed = (value: number) => Number(value.toFixed(2));

/** 同一組多邊形寫成一條 SVG path（M … Z M … Z）。 */
export const scratchpadShapePath = (kind: ScratchpadShapeKind, size: number): string => (
    scratchpadShapePolygons(kind, size)
        .map(polygon => `M${polygon.map(([x, y]) => `${fixed(x)} ${fixed(y)}`).join(' L')} Z`)
        .join(' ')
);

/** 把一張封面裁成這個幾何體的 CSS clip-path（size 是元素的邊長，px）。 */
export const scratchpadShapeClipPath = (kind: ScratchpadShapeKind, size: number): string => (
    kind === 'circle' ? 'circle(50%)' : `path('${scratchpadShapePath(kind, size)}')`
);
