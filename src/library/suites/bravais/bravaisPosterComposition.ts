// src/library/suites/bravais/bravaisPosterComposition.ts
// 歌手海報的構圖（純計算）：和凝彩一樣按種子定死——同一個歌手每次開啟都是同一幅，換一個歌手換一幅。種子是層的 key
// （含歌手 id），渲染層零隨機。隨機的只有構圖：裝定妝照的幾何形（三種斜切塊、圓窗）與它朝哪邊，虛影錯開的
// 方向，兩條貫穿線的高度與角度，碎字的位置、字號與角度，斜線小方塊與「· · ·」的位置。文字、按鈕的位置都不隨機。
// 幾何形只佔海報上部（不低於 76% 高），下面留給名字、熱門歌曲與按鈕。座標都是海報寬高的百分比。

export type BravaisPosterShape =
    | { kind: 'polygon'; points: readonly (readonly [number, number])[] }
    | { kind: 'circle'; cx: number; cy: number };

export type BravaisPosterScrap = { x: number; y: number; size: number; deg: number; opacity: number };

export type BravaisPosterComposition = {
    shape: BravaisPosterShape;
    /** 虛影錯開的方向（px）。 */
    ghost: { x: number; y: number };
    through: readonly { y: number; deg: number }[];
    scraps: readonly BravaisPosterScrap[];
    /** 斜線小方塊在哪一邊（與幾何形相反的那邊）、多高。 */
    hatch: { side: 'left' | 'right'; y: number };
    dots: { x: number; y: number };
};

/** FNV-1a，字符串 → 32 位种子。 */
export const hashPosterSeed = (seed: string) => {
    let hash = 2166136261;
    for (let index = 0; index < seed.length; index += 1) hash = Math.imul(hash ^ seed.charCodeAt(index), 16777619) >>> 0;
    return hash;
};

/** mulberry32：同一個種子永遠同一串數。 */
export const createRandom = (seed: number) => {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let value = state;
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
};

/** 幾何形都畫在右邊，mirror 時左右翻過來。 */
const SHAPES: readonly BravaisPosterShape[] = [
    { kind: 'polygon', points: [[18, 0], [100, 0], [100, 58], [46, 74]] },
    // 原來這裡是倒三角（[6,0] [100,0] [62,70]），尖朝下的大三角太像梗圖模板：換成橫跨整幅、下緣斜切的一塊。
    { kind: 'polygon', points: [[0, 0], [100, 0], [100, 50], [0, 66]] },
    { kind: 'polygon', points: [[44, 0], [100, 0], [100, 66], [58, 76]] },
    { kind: 'circle', cx: 64, cy: 30 },
];

/**
 * 碎字的候選位置：只在上半（名字之上）。下半是熱門歌與按鈕，碎字壓在它們底下顯得亂。任意兩個上下錯開 SCRAP_MIN_GAP
 * 以上就不會疊（寬度隨詞變，只有上下錯開才穩）；20 / 30 / 40 這一列兩兩錯得開，24 那個點只能和 40 搭。
 */
const SCRAP_SPOTS: readonly { x: number; y: number }[] = [
    { x: -2, y: 30 }, { x: 4, y: 20 }, { x: 30, y: 24 }, { x: 16, y: 40 },
];
/** 兩個碎字上下至少錯開這麼多（海報高度的百分比；最大的碎字約 8 × 1.15 高）。 */
const SCRAP_MIN_GAP = 10;
/** 碎字最多幾個（與 BravaisSeamPoster 的 scrapWords 一致）。 */
export const BRAVAIS_POSTER_SCRAP_COUNT = 2;

export const resolvePosterComposition = (seed: string): BravaisPosterComposition => {
    const random = createRandom(hashPosterSeed(seed));
    const between = (min: number, max: number) => min + (max - min) * random();
    const base = SHAPES[Math.floor(random() * SHAPES.length)];
    const mirror = random() < 0.4;
    const flip = (x: number) => (mirror ? 100 - x : x);
    const shape: BravaisPosterShape = base.kind === 'polygon'
        ? { kind: 'polygon', points: base.points.map(([x, y]) => [flip(x), y] as const) }
        : { kind: 'circle', cx: flip(base.cx), cy: base.cy };
    const ghostSign = random() < 0.5 ? -1 : 1;
    const spots = [...SCRAP_SPOTS];
    const scraps: BravaisPosterScrap[] = [];
    for (let rank = 0; rank < BRAVAIS_POSTER_SCRAP_COUNT; rank += 1) {
        const candidates = spots.filter(spot => scraps.every(other => Math.abs(other.y - spot.y) >= SCRAP_MIN_GAP));
        const spot = candidates[Math.floor(random() * candidates.length)];
        spots.splice(spots.indexOf(spot), 1);
        scraps.push({
            x: spot.x,
            y: spot.y,
            size: [8, 5][rank] * between(0.85, 1.15),
            deg: between(-9, 9),
            opacity: [0.8, 0.55][rank],
        });
    }
    return {
        shape,
        ghost: { x: 16 * ghostSign * (mirror ? -1 : 1), y: 16 },
        through: [
            { y: between(8, 18), deg: between(2, 7) * (random() < 0.5 ? -1 : 1) },
            { y: between(78, 88), deg: between(3, 8) * (random() < 0.5 ? -1 : 1) },
        ],
        scraps,
        hatch: { side: mirror ? 'right' : 'left', y: between(11, 16) },
        dots: { x: between(30, 56), y: between(7, 11) },
    };
};

/**
 * 底子往海報上方延伸的高度（海報高度的百分比，即 cqh）：海報跟著牆傾斜時，縫上下各多出一截出血（--bravais-poster-bleed），
 * 轉過來會露進視口；貼著海報上緣的幾何形順著兩條側邊一直延伸上去，出血那一截裡也是同一塊，看不出海報的上邊。
 * 一整個海報高度足夠蓋住出血（縫本身會裁掉多出來的）。
 */
export const BRAVAIS_POSTER_SHAPE_RISE = 100;

type PosterPoints = readonly (readonly [number, number])[];

/** 多邊形貼著上緣（y = 0）的頂點沿它的側邊延長到 y = -rise；側邊是與它相鄰、不在上緣的那條邊。 */
export const risePosterPoints = (points: PosterPoints, rise = BRAVAIS_POSTER_SHAPE_RISE): PosterPoints => points.map(([x, y], index) => {
    if (y !== 0) return [x, y] as const;
    const previous = points[(index - 1 + points.length) % points.length];
    const next = points[(index + 1) % points.length];
    const side = previous[1] !== 0 ? previous : next[1] !== 0 ? next : null;
    if (!side) return [x, -rise] as const;
    // 沿 (x, 0) → side 這條線往上走到 y = -rise。
    return [x + ((x - side[0]) / side[1]) * rise, -rise] as const;
});

/**
 * 幾何形 → CSS clip-path，畫在往上延伸了 BRAVAIS_POSTER_SHAPE_RISE 的框裡（框頂在海報上方一整個海報高度、框底是海報底）：
 * 縱座標用 cqh（海報高度），橫座標仍是百分比。圓窗不貼上緣，不延伸；半徑按海報較短的一邊定（容器單位，保持正圓）。
 */
export const posterShapeClipPath = (shape: BravaisPosterShape) => {
    const top = (y: number) => `${(y + BRAVAIS_POSTER_SHAPE_RISE).toFixed(3)}cqh`;
    if (shape.kind === 'circle') return `circle(min(34cqw, 27cqh) at ${shape.cx}% ${top(shape.cy)})`;
    return `polygon(${risePosterPoints(shape.points).map(([x, y]) => `${x.toFixed(3)}% ${top(y)}`).join(', ')})`;
};

/**
 * 專輯海報的構圖（參考稿 album.png 豎過來）：同樣按種子定死，同一張專輯每次一樣。隨機的只有：封面傾斜的角度與方向、
 * 膠帶貼在哪、紙與色塊之間那道斜線的兩端高度（哪邊高）、強調色下劃線的長短、標題裡放大那個詞的錯位與旋轉、描邊水印字
 * 在哪一邊。文字與按鈕的位置不隨機。座標是海報寬高的百分比。
 */
export type BravaisAlbumComposition = {
    coverDeg: number;
    tape: { x: number; deg: number };
    /** 紙的下緣：左端與右端的高度（%）。 */
    divider: { left: number; right: number };
    underline: number;
    hero: { x: number; y: number; deg: number };
    ghostSide: 'left' | 'right';
};

export const resolveAlbumComposition = (seed: string): BravaisAlbumComposition => {
    const random = createRandom(hashPosterSeed(`album:${seed}`));
    const between = (min: number, max: number) => min + (max - min) * random();
    const sign = () => (random() < 0.5 ? -1 : 1);
    const high = between(44, 50);
    const low = between(56, 62);
    const leftHigh = random() < 0.5;
    return {
        coverDeg: between(2.5, 6) * sign(),
        tape: { x: between(28, 58), deg: between(-5, 5) },
        divider: leftHigh ? { left: high, right: low } : { left: low, right: high },
        underline: between(38, 62),
        hero: { x: between(0.04, 0.12), y: between(0.12, 0.22), deg: between(2, 7) * sign() },
        ghostSide: random() < 0.5 ? 'left' : 'right',
    };
};
