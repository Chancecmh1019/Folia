import type { MetaphorMeasure, MetaphorRect } from './metaphorLayout';
import {
    METAPHOR_SHAPE_ARC,
    METAPHOR_SHAPE_BAR,
    METAPHOR_SHAPE_BLOB,
    METAPHOR_SHAPE_WAVE,
    staticMetaphorShape,
    type MetaphorShape,
} from './metaphorShapes';

// src/components/visualizer/metaphor/metaphorFigures.ts
// 隱喻的線稿（純函式）：用細線、弧、波浪線、點和註記小字畫出來的圖，像論文和演算紙上的插圖。兩類：
// 1. 圖（planMetaphorFigures）：行星軌道、星圖、晶格、晶胞、分子、對撞機探測器的截面、費曼圖、路徑積分、演算草稿，
//    和十張高能物理的草稿圖——電磁簇射、衰變鏈、氣泡室照片、不變質量譜、企鵝圖、箱圖、加速器環、希格斯勢、跑動耦合常數、切倫科夫光錐。
//    一個 cue 挑幾張，擺在字的包圍盒外面的四邊（間奏時在舞臺裡排開），一筆一筆隔 0.2 秒冒出來，冒出來以後不動（軌道上的行星除外）。
//    另外有一張大的墊在字後面：只進半調（網點畫出來的粗線），不是墨，不礙著讀字——全景裡字佔滿畫面時，看得見的主要是它。
// 2. 版面（planMetaphorBackdrop）：字後面的一層網點（色帶、方格紙、同心弧、點陣），和貼著字塊的規線、裁切標記、
//    行號與時間碼——版面設計裡的那些零件。
// 註記是公式和標籤，用另一種字型（metaphorGlyphs.ts 的註記字型）畫成細的墨字；這裡只管放在哪，字寬由外面量。

export interface MetaphorNote {
    text: string;
    /** 錨點：align 是 0 時是左端，0.5 是中點，1 是右端；豎直方向是字的中線。 */
    x: number; y: number;
    /** 字高（em 的倍數）。 */
    size: number;
    rot: number;
    align: number;
    /** cue 開始後多久冒出來。 */
    born: number;
}

export interface MetaphorNoteGlyph { char: string; x: number; y: number; size: number; rot: number; born: number; }

export interface MetaphorFigures { shapes: MetaphorShape[]; notes: MetaphorNote[]; }

export const METAPHOR_FIGURE_KINDS = [
    'orbit', 'starmap', 'lattice', 'cell', 'molecule', 'detector', 'feynman', 'paths', 'draft',
    // 高能物理的草稿圖
    'shower', 'decay', 'bubble', 'spectrum', 'penguin', 'box', 'collider', 'potential', 'running', 'cherenkov',
] as const;
export type MetaphorFigureKind = typeof METAPHOR_FIGURE_KINDS[number];

/** 一張圖、一層版面各自最多這麼多個圖形。 */
const FIGURE_LIMIT = 240;
const BACKDROP_LIMIT = 48;

const TAU = Math.PI * 2;
/** 線的半寬（世界單位）。 */
const STROKE = 0.016;
/** 融球閾值以上的那塊是它半軸的多少（metaphorShaders.ts 的融球：k³ × 1.45 過 0.5）。 */
const BLOB_CORE = 0.55;
/** 弧畫在它那一格的多少處（metaphorShaders.ts 的 ARC_AT）。 */
const ARC_AT = 0.9;
/** 波浪線的振幅是它那一格半高的多少（metaphorShaders.ts 的 WAVE_AMP）。 */
const WAVE_AMP = 0.75;

type Rng = () => number;

/** 一支筆：在一張圖自己的座標裡畫（圖大約佔半徑 1），落到世界裡時平移、縮放、轉一個角度。 */
class Pen {
    readonly shapes: MetaphorShape[] = [];
    readonly notes: MetaphorNote[] = [];
    private readonly cos: number;
    private readonly sin: number;
    private stroke = 0;

    constructor(
        private readonly cx: number, private readonly cy: number, private readonly scale: number, private readonly rot: number,
        private readonly delay: number, private readonly mix: Pick<MetaphorShape, 'ink' | 'tone' | 'accent'> = { ink: 1, tone: 0, accent: 0 },
        /** 線寬的倍數。 */
        private readonly heavy = 1,
    ) {
        this.cos = Math.cos(rot);
        this.sin = Math.sin(rot);
    }

    private at(x: number, y: number): [number, number] {
        return [this.cx + (x * this.cos - y * this.sin) * this.scale, this.cy + (x * this.sin + y * this.cos) * this.scale];
    }

    /** 三筆一組，一組比上一組晚 0.2 秒。 */
    private born() {
        const born = this.delay + Math.floor(this.stroke / 3) * 0.2;
        this.stroke += 1;
        return born;
    }

    line(x0: number, y0: number, x1: number, y1: number, dashes = 0, weight = 1) {
        const [ax, ay] = this.at(x0, y0);
        const [bx, by] = this.at(x1, y1);
        this.shapes.push(staticMetaphorShape(METAPHOR_SHAPE_BAR, {
            x: (ax + bx) / 2, y: (ay + by) / 2, sx: Math.hypot(bx - ax, by - ay) / 2, sy: STROKE * weight * this.heavy,
            rot: Math.atan2(by - ay, bx - ax), param: dashes, born: this.born(), ...this.mix,
        }));
    }

    /** 兩點之間的波浪線：halfWaves 個半波（兩頭都落在點上），amp 是振幅。 */
    wave(x0: number, y0: number, x1: number, y1: number, halfWaves: number, amp: number) {
        const [ax, ay] = this.at(x0, y0);
        const [bx, by] = this.at(x1, y1);
        this.shapes.push(staticMetaphorShape(METAPHOR_SHAPE_WAVE, {
            x: (ax + bx) / 2, y: (ay + by) / 2, sx: Math.hypot(bx - ax, by - ay) / 2, sy: (amp * this.scale) / WAVE_AMP + STROKE * 3,
            rot: Math.atan2(by - ay, bx - ax), param: halfWaves, born: this.born(), ...this.mix, tone: this.mix.tone + (this.heavy > 1 ? 0.2 : 0),
        }));
    }

    /** 圓弧：圓心、半徑、弧的中點方向和半張角（預設整圓）。 */
    arc(x: number, y: number, radius: number, mid = 0, half = Math.PI, weight = 1) {
        const [cx, cy] = this.at(x, y);
        const size = (radius * this.scale) / ARC_AT;
        this.shapes.push(staticMetaphorShape(METAPHOR_SHAPE_ARC, {
            x: cx, y: cy, sx: size, sy: weight * this.heavy, rot: mid + this.rot, param: Math.min(1, half / Math.PI), born: this.born(), ...this.mix,
        }));
    }

    dot(x: number, y: number, radius: number) {
        const [cx, cy] = this.at(x, y);
        const size = (radius * this.scale) / BLOB_CORE;
        this.shapes.push(staticMetaphorShape(METAPHOR_SHAPE_BLOB, { x: cx, y: cy, sx: size, sy: size, born: this.born(), ...this.mix }));
    }

    /** 繞著一個點勻速轉的點（行星）。 */
    orbiter(x: number, y: number, orbit: number, radius: number, speed: number, phase: number) {
        const [cx, cy] = this.at(x, y);
        const size = (radius * this.scale) / BLOB_CORE;
        this.shapes.push(staticMetaphorShape(METAPHOR_SHAPE_BLOB, {
            x: cx, y: cy, sx: size, sy: size, orbit: orbit * this.scale, orbitSpeed: speed, p1: phase, steady: true, born: this.born(), ...this.mix,
        }));
    }

    /** 帶箭頭的線：箭頭在線上 at 處，朝終點。 */
    arrow(x0: number, y0: number, x1: number, y1: number, at = 0.55) {
        this.line(x0, y0, x1, y1);
        const angle = Math.atan2(y1 - y0, x1 - x0);
        const hx = x0 + (x1 - x0) * at;
        const hy = y0 + (y1 - y0) * at;
        for (const side of [0.45, -0.45]) {
            this.line(hx, hy, hx - Math.cos(angle + side) * 0.11, hy - Math.sin(angle + side) * 0.11);
        }
    }

    note(text: string, x: number, y: number, size: number, align = 0, rot = 0) {
        const [ax, ay] = this.at(x, y);
        this.notes.push({ text, x: ax, y: ay, size: size * this.scale, rot: rot + this.rot, align, born: this.born() });
    }
}

const span = (rng: Rng, min: number, max: number) => min + rng() * (max - min);
const choose = <T>(rng: Rng, items: readonly T[]): T => items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
const shuffle = <T>(rng: Rng, items: readonly T[]): T[] => {
    const list = [...items];
    for (let index = list.length - 1; index > 0; index -= 1) {
        const other = Math.floor(rng() * (index + 1));
        [list[index], list[other]] = [list[other], list[index]];
    }
    return list;
};

/** 行星軌道：太陽、幾圈軌道和軌道上慢慢走的行星（外圈走得慢），一條量半長軸的虛線。 */
const drawOrbit = (pen: Pen, rng: Rng) => {
    const rings = 3 + Math.floor(rng() * 2);
    pen.dot(0, 0, 0.085);
    for (let index = 0; index < rings; index += 1) {
        const radius = 0.3 + (index * 0.7) / (rings - 1);
        pen.arc(0, 0, radius);
        pen.orbiter(0, 0, radius, span(rng, 0.03, 0.055), ((rng() < 0.85 ? 1 : -1) * 0.1) / radius ** 1.5, rng() * TAU);
    }
    const angle = span(rng, 0.2, 1.2);
    pen.line(0, 0, Math.cos(angle), Math.sin(angle), 9);
    pen.arc(0, 0, 0.16, angle / 2, angle / 2);
    pen.note(choose(rng, ['T² ∝ a³', 'a = 1.52 AU', 'e = 0.0167', 'v² = GM/r']), Math.cos(angle) * 1.08, Math.sin(angle) * 1.08, 0.15);
    // 一段彗星的遠軌道
    pen.arc(span(rng, -0.4, 0.4), span(rng, 0.9, 1.3), 1.5, -Math.PI / 2, 0.55);
};

/** 星圖：幾顆星連成的星座，一顆圈起來標了名，一顆打了十字，一段帶刻度的赤經弧。 */
const drawStarmap = (pen: Pen, rng: Rng) => {
    const stars: Array<[number, number]> = [];
    for (let tries = 0; stars.length < 7 && tries < 60; tries += 1) {
        const angle = rng() * TAU;
        const radius = Math.sqrt(rng()) * 0.85;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        if (stars.every(([sx, sy]) => Math.hypot(sx - x, sy - y) > 0.32)) stars.push([x, y]);
    }
    stars.sort((a, b) => a[0] - b[0]);
    stars.forEach(([x, y], index) => {
        pen.dot(x, y, span(rng, 0.03, 0.07));
        if (index > 0) pen.line(stars[index - 1][0], stars[index - 1][1], x, y);
    });
    const [named, crossed] = [stars[1] ?? stars[0], stars.at(-1) ?? stars[0]];
    pen.arc(named[0], named[1], 0.14);
    pen.note(choose(rng, ['α', 'β', 'γ', 'δ']), named[0] + 0.18, named[1] + 0.14, 0.17);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        pen.line(crossed[0] + dx * 0.1, crossed[1] + dy * 0.1, crossed[0] + dx * 0.24, crossed[1] + dy * 0.24);
    }
    const mid = span(rng, 0.9, 2.2);
    pen.arc(0, 0, 1.08, mid, 0.5);
    for (let tick = -2; tick <= 2; tick += 1) {
        const angle = mid + tick * 0.22;
        pen.line(Math.cos(angle) * 1.08, Math.sin(angle) * 1.08, Math.cos(angle) * 1.16, Math.sin(angle) * 1.16);
    }
    pen.note(choose(rng, ['δ −05° 23′', 'RA 05h 35m', 'z = 0.0073', 'd = 4.2 ly']), -0.95, -1.05, 0.14);
};

/** 晶格：斜的二維點陣和鍵，一個描粗的原胞，兩條基矢的名字，布拉格條件。 */
const drawLattice = (pen: Pen, rng: Rng) => {
    const gamma = choose(rng, [Math.PI / 3, Math.PI / 2, 1.3]);
    const pitch = 0.46;
    const bx = Math.cos(gamma) * pitch;
    const by = Math.sin(gamma) * pitch;
    const at = (column: number, row: number): [number, number] => [(column - 1.5) * pitch + (row - 1) * bx, (row - 1) * by];
    for (let row = 0; row < 3; row += 1) {
        for (let column = 0; column < 4; column += 1) {
            const [x, y] = at(column, row);
            if (column < 3) pen.line(x, y, ...at(column + 1, row));
            if (row < 2) pen.line(x, y, ...at(column, row + 1));
            pen.dot(x, y, 0.045);
        }
    }
    const [ox, oy] = at(1, 0);
    pen.line(ox, oy, ...at(2, 0), 0, 2.2);
    pen.line(ox, oy, ...at(1, 1), 0, 2.2);
    pen.note('a', ox + pitch / 2, oy - 0.14, 0.16, 0.5);
    pen.note('b', ox + bx / 2 - 0.14, oy + by / 2, 0.16, 0.5);
    // 原胞裡的第二種原子：空心圓
    for (let column = 0; column < 3; column += 1) {
        const [x, y] = at(column, 1);
        pen.arc(x + (pitch + bx) / 2, y + by / 2, 0.05);
    }
    pen.note(choose(rng, ['nλ = 2d sinθ', 'a = 5.43 Å', '(1 1 1)', 'G · R = 2πn']), -0.9, -0.82, 0.15);
};

/** 晶胞：斜著看的立方體（後面的稜是虛線），角上的原子，面心或體心。 */
const drawCell = (pen: Pen, rng: Rng) => {
    const half = 0.52;
    const front: Array<[number, number]> = [[-half - 0.2, -half - 0.14], [half - 0.2, -half - 0.14], [half - 0.2, half - 0.14], [-half - 0.2, half - 0.14]];
    const back = front.map(([x, y]): [number, number] => [x + 0.44, y + 0.32]);
    for (let index = 0; index < 4; index += 1) {
        const next = (index + 1) % 4;
        pen.line(...front[index], ...front[next]);
        pen.line(...back[index], ...back[next], index === 0 || index === 3 ? 7 : 0);
        pen.line(...front[index], ...back[index], index === 0 ? 5 : 0);
        pen.dot(...front[index], 0.055);
        pen.dot(...back[index], 0.045);
    }
    const faceCentred = rng() < 0.5;
    if (faceCentred) {
        for (const face of [front, back]) pen.arc((face[0][0] + face[2][0]) / 2, (face[0][1] + face[2][1]) / 2, 0.06);
        for (const index of [0, 1, 2, 3]) {
            const next = (index + 1) % 4;
            pen.arc((front[index][0] + back[next][0]) / 2, (front[index][1] + back[next][1]) / 2, 0.05);
        }
    } else {
        pen.dot(0.02, 0.02, 0.075);
        pen.line(...front[0], ...back[2], 9);
    }
    pen.note(faceCentred ? 'fcc' : 'bcc', -half - 0.2, half + 0.38, 0.18);
    pen.note(choose(rng, ['a = 3.61 Å', 'a = 2.87 Å', '[1 0 0]', 'Z = 4']), -half - 0.2, -half - 0.36, 0.14);
};

/** 分子：苯環的骨架式（帶取代基），或者球棍式的小分子（標著鍵角）。 */
const drawMolecule = (pen: Pen, rng: Rng) => {
    if (rng() < 0.55) {
        const vertex = (index: number, radius: number): [number, number] => [Math.cos(Math.PI / 6 + (index * Math.PI) / 3) * radius, Math.sin(Math.PI / 6 + (index * Math.PI) / 3) * radius];
        for (let index = 0; index < 6; index += 1) {
            pen.line(...vertex(index, 0.5), ...vertex(index + 1, 0.5));
            if (index % 2 === 0) {
                const [ax, ay] = vertex(index, 0.39);
                const [bx, by] = vertex(index + 1, 0.39);
                pen.line(ax + (bx - ax) * 0.12, ay + (by - ay) * 0.12, bx + (ax - bx) * 0.12, by + (ay - by) * 0.12);
            }
        }
        const groups = shuffle(rng, ['OH', 'NH₂', 'CH₃', 'Cl', 'COOH']);
        shuffle(rng, [0, 1, 2, 3, 4, 5]).slice(0, 1 + Math.floor(rng() * 2)).forEach((index, order) => {
            const [x, y] = vertex(index, 0.5);
            const [ex, ey] = vertex(index, 0.86);
            pen.line(x, y, ex, ey);
            pen.note(groups[order], ...vertex(index, 1.02), 0.16, 0.5);
        });
        pen.note(choose(rng, ['C₆H₆', 'sp²', 'π', '1.39 Å']), 0, -1.05, 0.15, 0.5);
        return;
    }
    const [arms, angle, formula] = choose(rng, [[2, 104.5, 'H₂O'], [3, 120, 'BF₃'], [4, 109.5, 'CH₄'], [2, 180, 'CO₂']] as const);
    const spread = arms === 2 ? (angle * Math.PI) / 180 : TAU / arms;
    const start = Math.PI / 2 - (arms === 2 ? spread / 2 : 0);
    pen.dot(0, 0, 0.13);
    for (let index = 0; index < arms; index += 1) {
        const direction = start + index * spread;
        pen.line(Math.cos(direction) * 0.14, Math.sin(direction) * 0.14, Math.cos(direction) * 0.62, Math.sin(direction) * 0.62, 0, 1.6);
        pen.dot(Math.cos(direction) * 0.7, Math.sin(direction) * 0.7, 0.08);
    }
    if (angle < 180) {
        pen.arc(0, 0, 0.3, start + spread / 2, spread / 2);
        pen.note(`${angle}°`, Math.cos(start + spread / 2) * 0.42, Math.sin(start + spread / 2) * 0.42, 0.13, 0.5);
    }
    pen.note(formula, 0, -0.95, 0.18, 0.5);
};

/** 探測器的截面：幾層探測器，從對撞點出來、在磁場裡彎的徑跡，外面一圈量能器的能量柱。 */
const drawDetector = (pen: Pen, rng: Rng) => {
    pen.arc(0, 0, 0.32);
    pen.arc(0, 0, 0.62);
    pen.arc(0, 0, 1, 0, Math.PI, 1.6);
    pen.dot(0, 0, 0.035);
    for (let track = 5 + Math.floor(rng() * 4); track > 0; track -= 1) {
        const bend = span(rng, 0.55, 2.4);
        const direction = rng() * TAU;
        const side = rng() < 0.5 ? 1 : -1;
        const reach = rng() < 0.3 ? 0.62 : 1;
        const centre = direction + (side * Math.PI) / 2;
        const half = Math.asin(Math.min(1, reach / (2 * bend)));
        pen.arc(Math.cos(centre) * bend, Math.sin(centre) * bend, bend, centre + Math.PI + side * half, half);
    }
    const jets = [rng() * TAU, rng() * TAU];
    for (let tower = 7 + Math.floor(rng() * 4); tower > 0; tower -= 1) {
        const angle = choose(rng, jets) + span(rng, -0.35, 0.35);
        const height = span(rng, 0.05, 0.3);
        pen.line(Math.cos(angle) * 1.04, Math.sin(angle) * 1.04, Math.cos(angle) * (1.04 + height), Math.sin(angle) * (1.04 + height), 0, 2.4);
    }
    pen.note(choose(rng, ['√s = 13 TeV', 'pT > 20 GeV', '|η| < 2.5', 'B = 3.8 T']), -1, -1.3, 0.14);
};

/** 費曼圖：s 道湮滅、t 道交換，或者傳播子上的一個圈。 */
const drawFeynman = (pen: Pen, rng: Rng) => {
    const variant = Math.floor(rng() * 3);
    if (variant === 0) {
        const [inA, inB, boson, outA, outB] = choose(rng, [['e⁻', 'e⁺', 'γ', 'μ⁻', 'μ⁺'], ['u', 'd', 'W', 'e', 'ν'], ['q', 'q', 'g', 't', 't']] as const);
        pen.arrow(-1, 0.6, -0.35, 0);
        pen.arrow(-0.35, 0, -1, -0.6);
        pen.wave(-0.35, 0, 0.35, 0, 7, 0.07);
        pen.arrow(0.35, 0, 1, 0.6);
        pen.arrow(1, -0.6, 0.35, 0);
        pen.dot(-0.35, 0, 0.04);
        pen.dot(0.35, 0, 0.04);
        pen.note(inA, -1.02, 0.78, 0.17, 0.5);
        pen.note(inB, -1.02, -0.78, 0.17, 0.5);
        pen.note(boson, 0, 0.22, 0.17, 0.5);
        pen.note(outA, 1.02, 0.78, 0.17, 0.5);
        pen.note(outB, 1.02, -0.78, 0.17, 0.5);
    } else if (variant === 1) {
        for (const y of [0.45, -0.45]) {
            pen.arrow(-1, y, 0, y);
            pen.arrow(0, y, 1, y);
            pen.dot(0, y, 0.04);
        }
        pen.wave(0, 0.45, 0, -0.45, 9, 0.07);
        pen.note('e⁻', -1.02, 0.64, 0.17, 0.5);
        pen.note('p', -1.02, -0.66, 0.17, 0.5);
        pen.note('γ', 0.2, 0, 0.17, 0.5);
        pen.note('−ie γμ', 0.2, 0.68, 0.13);
    } else {
        pen.wave(-1, 0, -0.4, 0, 7, 0.07);
        pen.arc(0, 0, 0.4);
        pen.wave(0.4, 0, 1, 0, 7, 0.07);
        pen.dot(-0.4, 0, 0.04);
        pen.dot(0.4, 0, 0.04);
        pen.line(0, 0.4, -0.1, 0.46);
        pen.line(0, 0.4, -0.1, 0.34);
        pen.line(0, -0.4, 0.1, -0.34);
        pen.line(0, -0.4, 0.1, -0.46);
        pen.note('γ', -0.72, 0.2, 0.17, 0.5);
        pen.note('k', 0, 0.6, 0.15, 0.5);
        pen.note('O(α²)', 0.5, -0.66, 0.14);
    }
    pen.line(-0.9, -1, 0.9, -1, 0, 0.8);
    pen.line(0.9, -1, 0.8, -0.95, 0, 0.8);
    pen.line(0.9, -1, 0.8, -1.05, 0, 0.8);
    pen.note('t', 1, -1, 0.14);
};

/** 路徑積分：兩點之間所有可能的路徑——一條直的經典路徑和一族越繞越遠的。 */
const drawPaths = (pen: Pen, rng: Rng) => {
    pen.dot(-0.9, 0, 0.06);
    pen.dot(0.9, 0, 0.06);
    pen.line(-0.9, 0, 0.9, 0, 0, 1.5);
    for (let halfWaves = 1; halfWaves <= 6; halfWaves += 1) pen.wave(-0.9, 0, 0.9, 0, halfWaves, span(rng, 0.12, 0.6) / Math.sqrt(halfWaves));
    pen.note('A', -1.08, 0, 0.17, 0.5);
    pen.note('B', 1.08, 0, 0.17, 0.5);
    pen.note(choose(rng, ['Z = ∫Dφ exp(iS/ħ)', 'δS = 0', 'S = ∫ L dt', '⟨B|A⟩ = Σ exp(iS/ħ)']), -0.9, -0.85, 0.15);
};

const FORMULAS = [
    'E² = p²c² + m²c⁴', 'S = ∫ L d⁴x', '∇·E = ρ/ε₀', 'Δx Δp ≥ ħ/2', 'r = 2GM/c²', '1/(p² − m² + iε)', '∫ d⁴k/(2π)⁴', 'α ≈ 1/137',
    'Σ 1/n² = π²/6', 'H ψ = E ψ', '∂μ Fμν = Jν', 'T = 2.725 K', 'F = G m₁m₂/r²', 'dS ≥ 0', 'β = −11 + 2n/3',
] as const;

/** 演算草稿：幾行公式，一行劃掉、一行底下劃線、一行框起來；旁邊一張小圖，共振峰上落著資料點。 */
const drawDraft = (pen: Pen, rng: Rng) => {
    const lines = shuffle(rng, FORMULAS).slice(0, 4);
    const struck = Math.floor(rng() * 2);
    const boxed = 3;
    lines.forEach((text, row) => {
        const y = 0.85 - row * 0.3;
        const width = Array.from(text).length * 0.085;
        pen.note(text, -1, y, 0.16);
        if (row === struck) pen.line(-1.04, y - 0.03, -1 + width + 0.04, y + 0.04);
        if (row === 2) pen.line(-1, y - 0.12, -1 + width, y - 0.12);
        if (row === boxed) {
            const [x0, x1, y0, y1] = [-1.08, -1 + width + 0.08, y - 0.14, y + 0.14];
            pen.line(x0, y0, x1, y0);
            pen.line(x1, y0, x1, y1);
            pen.line(x1, y1, x0, y1);
            pen.line(x0, y1, x0, y0);
        }
    });
    const [ox, oy] = [-0.2, -1.1];
    pen.line(ox, oy, ox + 1.2, oy);
    pen.line(ox, oy, ox, oy + 0.62);
    const peak = span(rng, 0.45, 0.8);
    for (let index = 0; index < 11; index += 1) {
        const x = 0.08 + index * 0.1;
        const offset = (x - peak) / 0.11;
        pen.dot(ox + x, oy + 0.06 + 0.5 / (1 + offset * offset) + span(rng, -0.025, 0.025), 0.022);
    }
    pen.line(ox + peak, oy, ox + peak, oy + 0.6, 7);
    pen.note(choose(rng, ['m = 125 GeV', 'Γ', 'm₀', 'σ(E)']), ox + peak + 0.06, oy + 0.64, 0.13);
    pen.note(choose(rng, ['∴', '= 0 ?', '→ ∞', '+ h.c.', 'QED']), 0.55, 0.55, 0.2);
};

/** 電磁簇射：一個電子進來，每過一個輻射長度一分為二（電子輻射出光子，光子變成電子對），四代以後是一把刷子。 */
const drawShower = (pen: Pen, rng: Rng) => {
    pen.arrow(-1.05, 0, -0.6, 0);
    pen.note('e⁻', -1.05, 0.16, 0.16);
    let layer: Array<{ x: number; y: number; photon: boolean }> = [{ x: -0.6, y: 0, photon: false }];
    for (let generation = 0; generation < 4; generation += 1) {
        const spread = 0.42 / 2 ** generation;
        const next: typeof layer = [];
        if (generation > 0) pen.line(layer[0].x, -0.95, layer[0].x, 0.95, 11);
        for (const node of layer) {
            pen.dot(node.x, node.y, 0.022);
            for (const side of [1, -1]) {
                const child = { x: node.x + 0.38, y: node.y + side * spread * span(rng, 0.8, 1.15), photon: node.photon ? false : side > 0 };
                if (child.photon) pen.wave(node.x, node.y, child.x, child.y, 5, 0.028);
                else pen.line(node.x, node.y, child.x, child.y);
                next.push(child);
            }
        }
        layer = next;
    }
    pen.note('X₀', -0.22, -1.08, 0.15, 0.5);
    pen.note(choose(rng, ['N ≈ 2ⁿ', 'E/2ⁿ < Ec', 'tmax ∝ ln E']), 0.2, 1.1, 0.14);
};

/** 衰變鏈：一個重粒子衰變成兩個玻色子，各自再衰變成一對，末態四個粒子。 */
const drawDecay = (pen: Pen, rng: Rng) => {
    const [parent, boson, a, b, c, d, tail] = choose(rng, [
        ['H', 'Z', 'μ⁺', 'μ⁻', 'e⁺', 'e⁻', 'm = 125 GeV'],
        ['H', 'W', 'ℓ', 'ν', 'q', 'q', 'BR ≈ 21%'],
        ['t t', 'W', 'b', 'ℓν', 'b', 'jj', 'm = 173 GeV'],
    ] as const);
    pen.dot(-0.95, 0, 0.07);
    pen.line(-0.95, 0, -0.4, 0, 5);
    pen.dot(-0.4, 0, 0.035);
    pen.note(parent, -0.95, 0.2, 0.18, 0.5);
    const leaves = [[a, b], [c, d]];
    [1, -1].forEach((side, branch) => {
        const y = side * 0.52;
        pen.wave(-0.4, 0, 0.2, y, 7, 0.045);
        pen.dot(0.2, y, 0.035);
        pen.note(boson, -0.16, y * 0.5 + side * 0.2, 0.16, 0.5);
        [1, -1].forEach((fork, leaf) => {
            const end = y + fork * 0.3;
            pen.arrow(0.2, y, 0.9, end);
            pen.note(leaves[branch][leaf], 1.04, end, 0.16, 0.5);
        });
    });
    pen.note(tail, -1, -1, 0.14);
};

/** 一條越卷越緊的螺旋：幾段半圓接起來，圓心在兩個點之間來回換，每換一次半徑小一截。flip 是 -1 時上下反過來卷。 */
const spiral = (pen: Pen, x: number, y: number, radius: number, shrink: number, direction: number, flip: number) => {
    for (let turn = 0; turn < 5 && radius - turn * shrink > 0.03; turn += 1) {
        const centre = x + direction * (radius - (turn % 2 === 0 ? 0 : shrink));
        pen.arc(centre, y, radius - turn * shrink, (turn % 2 === 0 ? 1 : -1) * flip * (Math.PI / 2), Math.PI / 2);
    }
};

/** 氣泡室照片：一條看不見的中性粒子飛進來，在一點上變出一對電荷相反、在磁場裡往兩邊卷的螺旋，再帶幾條直的徑跡和定位十字。 */
const drawBubble = (pen: Pen, rng: Rng) => {
    const [vx, vy] = [span(rng, -0.15, 0.15), span(rng, -0.25, 0.05)];
    pen.line(-1.1, vy - 0.25, vx, vy, 9);
    pen.dot(vx, vy, 0.03);
    spiral(pen, vx, vy, span(rng, 0.3, 0.42), 0.07, -1, 1);
    spiral(pen, vx, vy, span(rng, 0.36, 0.5), 0.085, 1, -1);
    for (let track = 2 + Math.floor(rng() * 2); track > 0; track -= 1) {
        const angle = span(rng, -0.5, 0.5);
        pen.line(vx, vy, vx + Math.cos(angle) * 1.1, vy + Math.sin(angle) * 1.1);
    }
    // 一條慢的徑跡：一串越來越密的氣泡
    for (let bubble = 0; bubble < 7; bubble += 1) pen.dot(-0.95 + bubble * (0.2 - bubble * 0.012), 0.75 + bubble * 0.03, 0.02);
    for (const [cx, cy] of [[-0.85, -0.85], [0.85, 0.8]]) {
        pen.line(cx - 0.1, cy, cx + 0.1, cy);
        pen.line(cx, cy - 0.1, cx, cy + 0.1);
    }
    pen.note('γ → e⁺e⁻', vx - 0.5, vy - 0.62, 0.15);
    pen.note(choose(rng, ['B = 2 T', 'p = 0.3 B r', 'Λ → p π⁻']), 0.3, -1, 0.14);
};

/** 不變質量譜：指數下降的本底上鼓起一個峰；每個 bin 一段臺階、一個帶誤差棒的資料點。 */
const drawSpectrum = (pen: Pen, rng: Rng) => {
    const [ox, oy] = [-0.9, -0.8];
    pen.line(ox, oy, 1, oy);
    pen.line(ox, oy, ox, 0.85);
    const peak = 6 + Math.floor(rng() * 4);
    const bins = 14;
    const width = 1.8 / bins;
    for (let bin = 0; bin < bins; bin += 1) {
        const offset = (bin - peak) / 0.9;
        const height = 1.35 * Math.exp(-bin * 0.2) + 0.3 * Math.exp(-offset * offset) + 0.05;
        const x = ox + 0.05 + bin * width;
        pen.line(x, oy + height, x + width, oy + height);
        const point = oy + height + span(rng, -0.06, 0.06);
        pen.dot(x + width / 2, point, 0.022);
        pen.line(x + width / 2, point - 0.07, x + width / 2, point + 0.07);
    }
    const px = ox + 0.05 + (peak + 0.5) * width;
    pen.line(px, oy, px, oy + 0.95, 7);
    pen.note(choose(rng, ['125', '91.2', '3.1']), px, oy - 0.14, 0.14, 0.5);
    pen.note(choose(rng, ['m(γγ)  GeV', 'm(μμ)  GeV', 'm(4ℓ)  GeV']), 1, oy - 0.14, 0.14, 1);
    pen.note('Events', ox - 0.14, 0.85, 0.14, 1, Math.PI / 2);
    pen.note(choose(rng, ['5σ', 'S/√B', 'χ²/ndf = 1.1']), px + 0.12, oy + 1.02, 0.16);
};

/** 企鵝圖：b 夸克借一個 W 圈變成 s 夸克，圈上掉下來一個膠子，再變成一對夸克。 */
const drawPenguin = (pen: Pen, rng: Rng) => {
    pen.arrow(-1.05, 0.15, -0.45, 0.15);
    pen.arrow(-0.45, 0.15, 0.45, 0.15, 0.3);
    pen.arrow(0.45, 0.15, 1.05, 0.15);
    pen.arc(0, 0.15, 0.45, Math.PI / 2, Math.PI / 2);
    pen.dot(-0.45, 0.15, 0.035);
    pen.dot(0.45, 0.15, 0.035);
    pen.dot(0, 0.15, 0.035);
    pen.wave(0, 0.15, 0, -0.5, 9, 0.05);
    pen.dot(0, -0.5, 0.035);
    pen.arrow(0, -0.5, 0.75, -0.3);
    pen.arrow(0.75, -0.8, 0, -0.5);
    pen.note('b', -1.05, 0.33, 0.17, 0.5);
    pen.note('s', 1.05, 0.33, 0.17, 0.5);
    pen.note('W', 0, 0.76, 0.17, 0.5);
    pen.note(choose(rng, ['t', 'u, c, t']), -0.22, 0.02, 0.14, 0.5);
    pen.note('g', 0.18, -0.2, 0.16, 0.5);
    pen.note('q', 0.88, -0.28, 0.15, 0.5);
    pen.note('q', 0.88, -0.84, 0.15, 0.5);
    pen.note(choose(rng, ['b → s g', 'Vtb V*ts', 'O(GF αs)']), -1, -0.95, 0.14);
};

/** 箱圖：中性介子和自己的反粒子互相變——兩條夸克線、兩條 W，圍成一個方框。 */
const drawBox = (pen: Pen, rng: Rng) => {
    const [meson, upper, lower] = choose(rng, [['K⁰', 's', 'd'], ['B⁰', 'b', 'd'], ['D⁰', 'c', 'u']] as const);
    pen.arrow(-1.05, 0.38, -0.42, 0.38);
    pen.arrow(-0.42, 0.38, 0.42, 0.38);
    pen.arrow(0.42, 0.38, 1.05, 0.38);
    pen.arrow(1.05, -0.38, 0.42, -0.38);
    pen.arrow(0.42, -0.38, -0.42, -0.38);
    pen.arrow(-0.42, -0.38, -1.05, -0.38);
    pen.wave(-0.42, 0.38, -0.42, -0.38, 7, 0.05);
    pen.wave(0.42, 0.38, 0.42, -0.38, 7, 0.05);
    for (const x of [-0.42, 0.42]) {
        pen.dot(x, 0.38, 0.035);
        pen.dot(x, -0.38, 0.035);
    }
    pen.note(upper, -0.75, 0.56, 0.16, 0.5);
    pen.note(lower, -0.75, -0.58, 0.16, 0.5);
    pen.note(lower, 0.75, 0.56, 0.16, 0.5);
    pen.note(upper, 0.75, -0.58, 0.16, 0.5);
    pen.note('u, c, t', 0, 0.56, 0.13, 0.5);
    pen.note('W', -0.62, 0, 0.16, 0.5);
    pen.note('W', 0.62, 0, 0.16, 0.5);
    pen.note(meson, -1.25, 0, 0.18, 0.5);
    pen.note(choose(rng, ['Δm', 'ΔF = 2', 'ε ≈ 2.2×10⁻³']), -0.3, -1, 0.15);
};

/** 加速器：直線加速器、增強器、注入環一級一級送進大環，大環上四個對撞點，兩束粒子相向而行。 */
const drawCollider = (pen: Pen, rng: Rng) => {
    pen.arc(0.15, 0.1, 0.85, 0, Math.PI, 1.4);
    pen.arc(0.15, 0.1, 0.79);
    pen.arc(-0.52, -0.68, 0.27);
    pen.arc(-0.92, -0.9, 0.1);
    pen.line(-1.3, -1.02, -1, -0.96, 0, 2.2);
    pen.line(-0.84, -0.84, -0.72, -0.86);
    pen.line(-0.33, -0.49, -0.42, -0.52);
    const turn = rng() * 0.6;
    for (let point = 0; point < 4; point += 1) {
        const angle = turn + (point * Math.PI) / 2;
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
        pen.dot(0.15 + cos * 0.82, 0.1 + sin * 0.82, 0.05);
        pen.line(0.15 + cos * 0.7, 0.1 + sin * 0.7, 0.15 + cos * 0.95, 0.1 + sin * 0.95, 0, 1.6);
        pen.note(`IP${[1, 2, 5, 8][point]}`, 0.15 + cos * 1.12, 0.1 + sin * 1.12, 0.13, 0.5);
    }
    // 兩束粒子的方向：環上相對的兩處各一個箭頭
    for (const [angle, radius, way] of [[turn + 0.8, 0.85, 1], [turn + 0.8 + Math.PI, 0.79, -1]]) {
        const [x, y] = [0.15 + Math.cos(angle) * radius, 0.1 + Math.sin(angle) * radius];
        const along = angle + (way * Math.PI) / 2;
        for (const side of [0.5, -0.5]) pen.line(x, y, x - Math.cos(along + side) * 0.12, y - Math.sin(along + side) * 0.12);
    }
    pen.note(choose(rng, ['27 km', 'C = 26.7 km', '2808 bunches']), 0.15, 0.1, 0.16, 0.5);
    pen.note(choose(rng, ['√s = 13.6 TeV', 'L = 2×10³⁴', 'B = 8.3 T']), 0.15, -0.14, 0.13, 0.5);
    pen.note('LINAC', -1.3, -1.18, 0.12);
};

/** 希格斯勢：中間鼓、兩邊有谷的那條曲線；小球從頂上滾進一邊的谷底，對稱就破了。 */
const drawPotential = (pen: Pen, rng: Rng) => {
    const curve = (x: number) => 3.2 * (x * x - 0.5) ** 2 - 0.6;
    pen.line(-1.15, -0.78, 1.15, -0.78);
    pen.line(0, -0.9, 0, 0.9);
    const steps = 22;
    for (let step = 0; step < steps; step += 1) {
        const x0 = -1.05 + (step * 2.1) / steps;
        const x1 = -1.05 + ((step + 1) * 2.1) / steps;
        pen.line(x0, curve(x0), x1, curve(x1), 0, 1.3);
    }
    const side = rng() < 0.5 ? 1 : -1;
    const valley = side * Math.SQRT1_2;
    pen.arc(0, curve(0) + 0.07, 0.06);
    pen.dot(valley, curve(valley) + 0.07, 0.065);
    pen.line(side * 0.1, curve(0) + 0.02, valley - side * 0.12, curve(valley) + 0.24, 6);
    pen.line(valley, -0.78, valley, curve(valley), 5);
    pen.note('V(φ)', 0.08, 0.92, 0.16);
    pen.note('φ', 1.2, -0.92, 0.16, 0.5);
    pen.note('v', valley, -0.92, 0.15, 0.5);
    pen.note(choose(rng, ['v = 246 GeV', 'μ² < 0', 'V = μ²φ² + λφ⁴', 'mH² = 2λv²']), -1.1, -1.12, 0.14);
};

/** 跑動耦合常數：三種相互作用強度的倒數隨能量走的三條直線，在很高的能量上差一點交到一起。 */
const drawRunning = (pen: Pen, rng: Rng) => {
    const [ox, oy] = [-0.9, -0.8];
    pen.line(ox, oy, 1.05, oy);
    pen.line(ox, oy, ox, 0.85);
    for (let tick = 1; tick <= 6; tick += 1) pen.line(ox + tick * 0.28, oy, ox + tick * 0.28, oy + (tick % 2 === 0 ? 0.08 : 0.05));
    const meet = span(rng, 0.5, 0.7);
    const gap = rng() < 0.5 ? 0.09 : 0.02;
    const starts = [0.62, 0.05, -0.5];
    starts.forEach((start, index) => {
        const end = -0.02 + (index - 1) * -gap;
        const slope = (end - start) / (meet - ox);
        pen.line(ox, start, 1, start + slope * (1 - ox), 0, index === 2 ? 1.6 : 1);
        pen.note(`α${['₁', '₂', '₃'][index]}⁻¹`, ox + 0.08, start + 0.13, 0.15);
    });
    pen.line(meet, oy, meet, 0.6, 9);
    pen.note(choose(rng, ['10¹⁶ GeV', 'MGUT', 'Λ']), meet, oy - 0.14, 0.14, 0.5);
    pen.note('log Q', 1.05, oy - 0.14, 0.14, 1);
    pen.note(choose(rng, ['β₀ = 11 − 2n/3', 'dα/d ln Q = β(α)', 'SUSY ?']), 0, 0.92, 0.14);
};

/** 切倫科夫光：帶電粒子跑得比介質裡的光快，一路發出的球面波疊成一個錐面。 */
const drawCherenkov = (pen: Pen, rng: Rng) => {
    const sine = span(rng, 0.42, 0.6);
    const angle = Math.asin(sine);
    pen.arrow(-1.1, 0, 1.05, 0, 0.92);
    for (let wave = 0; wave < 6; wave += 1) {
        const x = -0.85 + wave * 0.3;
        pen.arc(x, 0, (0.9 - x) * sine);
        pen.dot(x, 0, 0.02);
    }
    const reach = 1.75 * Math.cos(angle);
    for (const side of [1, -1]) {
        pen.line(0.9, 0, 0.9 - Math.cos(angle) * reach, side * Math.sin(angle) * reach, 0, 1.5);
        // 光是垂直於錐面往外走的
        const [fx, fy] = [0.9 - Math.cos(angle) * reach * 0.55, side * Math.sin(angle) * reach * 0.55];
        pen.wave(fx, fy, fx + Math.sin(angle) * 0.5, fy + side * Math.cos(angle) * 0.5, 6, 0.035);
    }
    pen.arc(0.9, 0, 0.3, Math.PI - angle / 2, angle / 2);
    pen.note('θ', 0.5, 0.1, 0.15, 0.5);
    pen.note('cos θ = 1/nβ', -1.1, -1.12, 0.15);
    pen.note(choose(rng, ['β > 1/n', 'n = 1.33', 'v > c/n']), 0.35, 1.02, 0.14);
};

const DRAW: Record<MetaphorFigureKind, (pen: Pen, rng: Rng) => void> = {
    orbit: drawOrbit, starmap: drawStarmap, lattice: drawLattice, cell: drawCell, molecule: drawMolecule,
    detector: drawDetector, feynman: drawFeynman, paths: drawPaths, draft: drawDraft,
    shower: drawShower, decay: drawDecay, bubble: drawBubble, spectrum: drawSpectrum, penguin: drawPenguin,
    box: drawBox, collider: drawCollider, potential: drawPotential, running: drawRunning, cherenkov: drawCherenkov,
};

/** 墊在字後面的那張：只進半調，線粗到網點畫得出來。 */
const TONE_MIX = { ink: 0, tone: 0.75, accent: 0 };
const TONE_HEAVY = 2.6;

/** 一張圖單獨畫出來：中心在 (x, y)，大小 scale。toned 時畫成墊在字後面的那種（只進半調、粗線、不帶註記）。 */
export const drawMetaphorFigure = (
    kind: MetaphorFigureKind, rng: Rng, x = 0, y = 0, scale = 1, rot = 0, delay = 0, toned = false,
): MetaphorFigures => {
    const pen = toned ? new Pen(x, y, scale, rot, delay, TONE_MIX, TONE_HEAVY) : new Pen(x, y, scale, rot, delay);
    DRAW[kind](pen, rng);
    if (toned) return { shapes: pen.shapes, notes: [] };
    return { shapes: pen.shapes, notes: pen.notes };
};

/** 間奏時圖擺在舞臺的這幾處（半寬、半高的倍數）。 */
const STAGE_SLOTS: ReadonlyArray<[number, number]> = [[-0.72, 0.3], [0.72, -0.3], [0, -0.1]];
/** 一張圖連註記大約佔它 scale 的多少倍。 */
const FIGURE_REACH = 1.35;

/** 全景鏡頭留的邊（metaphorCamera.ts 的 WIDE_MARGIN）；圖往畫面外再多排這麼多，遠一點的鏡頭裡也有東西。 */
const WIDE_MARGIN = 1.1;
const FRAME_SPILL = 1.15;

/**
 * 歌詞的圖擺在哪：把全景鏡頭看得見的那一塊（按畫面的寬高比算）切成幾個大格，去掉碰到字的，剩下的格子裡挑一半左右，
 * 一格一張。字偏在一邊、另一邊空著一大片時，空的那片也分得到圖；但只挑一部分格子，畫面不會四處都勻勻地擺滿。
 * 畫面太窄、字塊外面沒有整格時返回空（呼叫方改成貼著字塊的四邊擺）。
 */
const freeCells = (halfW: number, halfH: number, aspect: number, rng: Rng) => {
    const frameH = Math.max(halfH, 0.6, Math.max(halfW, 0.8) / aspect) * WIDE_MARGIN * FRAME_SPILL;
    const frameW = frameH * aspect;
    const cell = Math.min(5, Math.max(2.4, Math.min(frameW, frameH) / 1.1));
    const columns = Math.max(1, Math.round((frameW * 2) / cell));
    const rows = Math.max(1, Math.round((frameH * 2) / cell));
    const cellW = (frameW * 2) / columns;
    const cellH = (frameH * 2) / rows;
    const cells: Array<{ x: number; y: number; scale: number }> = [];
    for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < columns; column += 1) {
            const x0 = -frameW + column * cellW;
            const y0 = -frameH + row * cellH;
            if (x0 < halfW + 0.15 && x0 + cellW > -halfW - 0.15 && y0 < halfH + 0.15 && y0 + cellH > -halfH - 0.15) continue;
            cells.push({ x: x0 + cellW / 2, y: y0 + cellH / 2, scale: Math.min(2.4, Math.min(cellW, cellH) / (2 * FIGURE_REACH)) });
        }
    }
    return shuffle(rng, cells);
};

/**
 * 一個 cue 的幾張圖。歌詞：擺在字的包圍盒外面、畫面裡空著的地方（aspect 是畫面的寬高比），不壓字。間奏：在舞臺裡排開。
 * amount 是設定裡「融球」的倍數（0 就沒有）。
 */
export const planMetaphorFigures = (bounds: MetaphorRect, rng: Rng, amount: number, interlude: boolean, aspect = 1.6): MetaphorFigures => {
    const figures: MetaphorFigures = { shapes: [], notes: [] };
    if (amount <= 0) return figures;
    const halfW = (bounds.x1 - bounds.x0) / 2;
    const halfH = (bounds.y1 - bounds.y0) / 2;
    const reach = Math.max(halfW, halfH, 2);
    const cells = interlude ? [] : freeCells(halfW, halfH, Math.min(4, Math.max(0.25, aspect)), rng);
    const wanted = cells.length > 0 ? cells.length * 0.5 * Math.min(1.5, amount) + rng() * 0.6 : 1.6 * amount + rng() * 0.9;
    const total = interlude ? Math.min(STAGE_SLOTS.length, 1 + Math.round(amount)) : Math.min(4, Math.max(1, Math.round(wanted)));
    const kinds = shuffle(rng, METAPHOR_FIGURE_KINDS);
    const sides = shuffle(rng, [0, 1, 2, 3]);
    // 墊在字後面的那張：和字塊差不多大，略偏一點
    const under = drawMetaphorFigure(
        kinds[total], rng, span(rng, -0.35, 0.35) * halfW, span(rng, -0.35, 0.35) * halfH,
        reach * (interlude ? 0.6 : 0.85) * span(rng, 0.85, 1.2), span(rng, -0.3, 0.3), 0, true,
    );
    figures.shapes.push(...under.shapes);
    for (let index = 0; index < total; index += 1) {
        let scale = (interlude ? 1.2 : Math.min(2, Math.max(1, reach * 0.36))) * span(rng, 0.85, 1.15);
        let x: number;
        let y: number;
        if (interlude) {
            const [slotX, slotY] = STAGE_SLOTS[index % STAGE_SLOTS.length];
            x = slotX * halfW + span(rng, -0.25, 0.25);
            y = slotY * halfH + span(rng, -0.3, 0.3);
        } else if (index < cells.length) {
            // 格子裡：圖比格子小一圈，在裡面挪一點
            const cell = cells[index];
            const fit = span(rng, 0.7, 0.95);
            scale = Math.max(0.8, cell.scale * fit);
            x = cell.x + span(rng, -1, 1) * cell.scale * (1 - fit) * FIGURE_REACH;
            y = cell.y + span(rng, -1, 1) * cell.scale * (1 - fit) * FIGURE_REACH;
        } else {
            const out = scale * FIGURE_REACH + 0.2;
            const side = sides[index];
            const along = span(rng, -0.7, 0.7);
            // 上、下、左、右
            x = side < 2 ? along * halfW : (side === 2 ? -1 : 1) * (halfW + out);
            y = side < 2 ? (side === 0 ? 1 : -1) * (halfH + out) : along * halfH;
        }
        const figure = drawMetaphorFigure(kinds[index % kinds.length], rng, x, y, scale, span(rng, -0.12, 0.12), 0.3 + index * 0.7);
        figures.shapes.push(...figure.shapes);
        figures.notes.push(...figure.notes);
    }
    figures.shapes.length = Math.min(figures.shapes.length, FIGURE_LIMIT);
    return figures;
};

export interface MetaphorCueInfo {
    /** 第幾句（從 1 數），間奏是 0。 */
    index: number;
    /** 開唱的時刻（秒）。 */
    time: number;
}

const pad2 = (value: number) => String(Math.max(0, Math.floor(value))).padStart(2, '0');
const timecode = (seconds: number) => `${pad2(seconds / 60)}:${pad2(seconds % 60)}`;

/**
 * 一個 cue 的版面：字後面的一層網點，和貼著字塊的規線、裁切標記、行號與時間碼（只有歌詞有）。
 * 網點那層只進半調，不是墨，壓在字後面不礙著讀字。
 */
export const planMetaphorBackdrop = (bounds: MetaphorRect, rng: Rng, amount: number, interlude: boolean, info: MetaphorCueInfo): MetaphorFigures => {
    const halfW = (bounds.x1 - bounds.x0) / 2;
    const halfH = (bounds.y1 - bounds.y0) / 2;
    const reach = Math.max(halfW, halfH, 2);
    const shapes: MetaphorShape[] = [];
    const tone = (shape: number, patch: Partial<MetaphorShape>) => shapes.push(staticMetaphorShape(shape, { ink: 0, accent: 0, ...patch }));

    if (amount > 0) {
        const layer = choose(rng, ['band', 'band', 'grid', 'arcs', 'dots', 'plain'] as const);
        if (layer === 'band') {
            // 一條平的網點色帶，橫著、豎著或者斜著穿過字塊
            const upright = rng() < 0.3;
            const half = (upright ? halfW : halfH) * span(rng, 0.3, 0.75);
            const shift = (upright ? halfW : halfH) * span(rng, -0.7, 0.7);
            tone(METAPHOR_SHAPE_BAR, {
                x: upright ? shift : 0, y: upright ? 0 : shift, sx: reach * 9, sy: half, tone: span(rng, 0.3, 0.5),
                rot: (upright ? Math.PI / 2 : 0) + (rng() < 0.4 ? span(rng, -0.2, 0.2) : 0),
            });
        } else if (layer === 'grid') {
            // 方格紙
            const pitch = Math.max(1, reach / 3.5);
            const columns = Math.min(7, Math.ceil((halfW + pitch * 2) / pitch));
            const rows = Math.min(5, Math.ceil((halfH + pitch * 2) / pitch));
            for (let column = -columns; column <= columns; column += 1) {
                tone(METAPHOR_SHAPE_BAR, { x: column * pitch, sx: rows * pitch, sy: 0.022, rot: Math.PI / 2, tone: column === 0 ? 0.8 : 0.4 });
            }
            for (let row = -rows; row <= rows; row += 1) {
                tone(METAPHOR_SHAPE_BAR, { y: row * pitch, sx: columns * pitch, sy: 0.022, tone: row === 0 ? 0.8 : 0.4 });
            }
        } else if (layer === 'arcs') {
            // 圓心在畫外一角的幾圈同心弧
            const cx = (rng() < 0.5 ? -1 : 1) * (halfW + reach * 0.6);
            const cy = (rng() < 0.5 ? -1 : 1) * (halfH + reach * 0.4);
            for (let ring = 1; ring <= 5; ring += 1) {
                tone(METAPHOR_SHAPE_ARC, { x: cx, y: cy, sx: (reach * 0.7 * ring) / ARC_AT, sy: 2.5, param: 1, tone: 0.55 });
            }
        } else if (layer === 'dots') {
            // 點陣
            const pitch = Math.max(0.9, reach / 3);
            const skew = rng() < 0.5 ? 0.5 : 0;
            for (let row = -2; row <= 2; row += 1) {
                for (let column = -3; column <= 3; column += 1) {
                    tone(METAPHOR_SHAPE_BLOB, { x: (column + (row % 2 === 0 ? 0 : skew)) * pitch, y: row * pitch * 0.87, sx: 0.2, sy: 0.2, tone: 1 });
                }
            }
        }
    }
    shapes.length = Math.min(shapes.length, BACKDROP_LIMIT);
    if (interlude) return { shapes, notes: [] };

    // 版面零件：貼著字塊，畫成墨線，開頭就在
    const pen = new Pen(0, 0, 1, 0, 0);
    const furniture = choose(rng, ['rules', 'rules', 'crop', 'margin', 'none'] as const);
    const left = -halfW - 0.1;
    const right = halfW + 0.1;
    const size = Math.min(0.34, Math.max(0.2, reach * 0.07));
    if (furniture === 'rules') {
        // 上面一道粗線、下面一道細線，行號和時間碼壓線上外
        pen.line(left, halfH + 0.3, right, halfH + 0.3, 0, 2.6);
        pen.line(left, -halfH - 0.3, right, -halfH - 0.3);
        pen.note(pad2(info.index), left, halfH + 0.3 + size * 0.95, size);
        pen.note(timecode(info.time), right, -halfH - 0.3 - size * 0.95, size, 1);
    } else if (furniture === 'crop') {
        // 四角的裁切標記
        for (const sx of [-1, 1]) {
            for (const sy of [-1, 1]) {
                const x = sx * (halfW + 0.3);
                const y = sy * (halfH + 0.3);
                pen.line(x + sx * 0.12, y, x + sx * 0.5, y);
                pen.line(x, y + sy * 0.12, x, y + sy * 0.5);
            }
        }
        pen.note(`${pad2(info.index)} — ${timecode(info.time)}`, 0, -halfH - 0.3 - size * 1.1, size, 0.5);
    } else if (furniture === 'margin') {
        // 左邊一道豎線帶刻度，行號豎著寫線上外
        const x = left - 0.3;
        pen.line(x, -halfH, x, halfH, 0, 1.8);
        for (let tick = 0; tick <= 4; tick += 1) {
            const y = -halfH + (tick * halfH) / 2;
            pen.line(x, y, x + (tick % 2 === 0 ? 0.22 : 0.12), y);
        }
        pen.note(`${pad2(info.index)} / ${timecode(info.time)}`, x - size * 0.9, halfH, size, 1, Math.PI / 2);
    }
    return { shapes: [...shapes, ...pen.shapes], notes: pen.notes };
};

/** 註記排成一個個字：按量出來的字寬沿註記的方向排開。 */
export const layoutMetaphorNotes = (notes: readonly MetaphorNote[], measure: MetaphorMeasure): MetaphorNoteGlyph[] => {
    const glyphs: MetaphorNoteGlyph[] = [];
    for (const note of notes) {
        const chars = Array.from(note.text);
        const advances = chars.map(char => measure(char) * note.size);
        const total = advances.reduce((sum, advance) => sum + advance, 0);
        const cos = Math.cos(note.rot);
        const sin = Math.sin(note.rot);
        let pen = -total * note.align;
        chars.forEach((char, index) => {
            const along = pen + advances[index] / 2;
            pen += advances[index];
            if (char.trim() === '') return;
            glyphs.push({ char, x: note.x + along * cos, y: note.y + along * sin, size: note.size, rot: note.rot, born: note.born });
        });
    }
    return glyphs;
};
