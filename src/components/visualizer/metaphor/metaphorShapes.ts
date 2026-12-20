import type { MetaphorGlyph, MetaphorRect } from './metaphorLayout';

// src/components/visualizer/metaphor/metaphorShapes.ts
// 隱喻的融球和裝飾圖形（純函式）。三樣東西，都按播放時間直接算位置，不積分，拖進度、暫停都對：
// 1. 一個 cue 一份規劃：網點雲、遠處的大墨團和繞著它的小墨滴、貼著字的墨滴、壓在字上的強調色融球、圓環、細線，都只極慢地漂。
// 2. 對撞：兩顆墨球沿一條直線相向加速，撞上的一刻炸開一圈衝擊環，碎片沿螺旋線甩出去、越走越慢越小，
//    身後留一串小點——氣泡室裡帶電粒子在磁場中打轉的軌跡。撞的時刻卡在詞開唱上（間奏裡隔幾秒一次）。
// 3. 剛唱到的字放出一對粒子：朝相反的方向、各自往相反的一邊打轉。
// 寫進一段例項資料（每個 10 個數：位置 2、半軸 2、轉角 1、墨 / 網點 / 強調色三路的量 3、形狀 1、形狀自己的引數 1），交給著色器畫進墨場。
// 線稿（metaphorFigures.ts）也是這裡的圖形：細線（可以是虛線）、圓弧、波浪線，和融球一起寫進同一段例項資料。

export const METAPHOR_SHAPE_STRIDE = 10;
export const METAPHOR_SHAPE_CAPACITY = 1024;
/**
 * 留給每幀現算的那些（字放出的粒子、對撞、拍上的小環）的名額：一個 cue 的規劃（版面、融球、線稿）最多寫到容量減去它，
 * 不然規劃佔滿了，最熱鬧的時候對撞和智慧動感的小環反倒被丟掉。三次對撞同時在飛（碎片拉滿約 86 個一次）、
 * 一句四十來個字剛唱完（每個字兩顆）、兩秒多的拍上小環，加起來不到這麼多。
 */
export const METAPHOR_DYNAMIC_RESERVE = 384;
/** 一個 cue 的規劃最多這麼多個，剩下的留給對撞和字放出的粒子。 */
const PLAN_LIMIT = 80;

export const METAPHOR_SHAPE_BLOB = 0;
export const METAPHOR_SHAPE_RING = 1;
export const METAPHOR_SHAPE_BAR = 2;
/** 圓弧：sx 是那一格的半邊長（弧畫在 0.9 處），sy 是線寬的倍數，param 是半張角佔 π 的多少（1 是整圓）。 */
export const METAPHOR_SHAPE_ARC = 3;
/** 波浪線：sx 是半長，sy 是那一格的半高，param 是半波的個數。 */
export const METAPHOR_SHAPE_WAVE = 4;

export interface MetaphorShape {
    shape: number;
    x: number; y: number;
    /** 半軸：融球和圓環是半徑，細線是半長與半寬。 */
    sx: number; sy: number;
    /** 形狀自己的引數：細線是分成幾段虛線（0 是實線），圓弧和波浪線見上。 */
    param: number;
    /** cue 開始後多久才出現。 */
    born: number;
    rot: number;
    ink: number; tone: number; accent: number;
    /** 漂移：兩個方向的幅度、角速度、相位。 */
    ampX: number; ampY: number;
    w1: number; w2: number;
    p1: number; p2: number;
    /** 繞著 shapes 裡的第幾個轉（小墨滴）；-1 時 orbit 大於 0 就繞著自己的位置轉。 */
    parent: number;
    orbit: number;
    orbitSpeed: number;
    /** 軌道半徑不變（不然時遠時近）。 */
    steady: boolean;
    /** 跟音量鼓起多少。 */
    pulse: number;
}

const TAU = Math.PI * 2;
/** 「流體」能調到的最大倍數（types.ts 的 METAPHOR_LIMITS.flow.max）：擺墨團時按它留白。 */
const MAX_FLOW = 2;

/** 一個不漂、不鼓的圖形（線稿用）。 */
export const staticMetaphorShape = (shape: number, patch: Partial<MetaphorShape>): MetaphorShape => ({
    shape, x: 0, y: 0, sx: 1, sy: 1, param: 0, born: 0, rot: 0, ink: 0, tone: 0, accent: 0,
    ampX: 0, ampY: 0, w1: 0, w2: 0, p1: 0, p2: 0, parent: -1, orbit: 0, orbitSpeed: 0, steady: false, pulse: 0,
    ...patch,
});

const make = (rng: () => number, shape: number, patch: Partial<MetaphorShape>): MetaphorShape => ({
    shape, x: 0, y: 0, sx: 1, sy: 1, param: 0, born: 0, rot: 0, ink: 0, tone: 0, accent: 0,
    // 漂一個來回要四十秒到一百秒
    ampX: 0, ampY: 0, w1: 0.06 + rng() * 0.1, w2: 0.06 + rng() * 0.1, p1: rng() * TAU, p2: rng() * TAU,
    parent: -1, orbit: 0, orbitSpeed: 0, steady: false, pulse: 0,
    ...patch,
});

interface Stage { halfW: number; halfH: number; reach: number; }

const stageOf = (bounds: MetaphorRect): Stage => {
    const halfW = (bounds.x1 - bounds.x0) / 2;
    const halfH = (bounds.y1 - bounds.y0) / 2;
    return { halfW, halfH, reach: Math.max(halfW, halfH, 2) };
};

/** 從中心朝隨機方向走到字的包圍盒外面 pad 這麼遠，再往外 0..far：落點離字至少 pad。 */
const outsidePoint = (stage: Stage, rng: () => number, pad: number, far: number) => {
    const angle = rng() * TAU;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const edge = Math.min((stage.halfW + pad) / Math.max(0.001, Math.abs(cos)), (stage.halfH + pad) / Math.max(0.001, Math.abs(sin)));
    const radius = edge + rng() * far;
    return { x: cos * radius, y: sin * radius };
};

/**
 * 一個 cue 的圖形規劃。墨團都擺在字的包圍盒外面（墨壓墨就看不見字了）；壓在字上的只有強調色融球，
 * 顯影時墨畫在它上面，字照樣讀得出來。amount 是設定裡「融球」的倍數，interlude 時更多、可以進到舞臺中間。
 */
export const planMetaphorShapes = (bounds: MetaphorRect, rng: () => number, amount: number, interlude: boolean): MetaphorShape[] => {
    const shapes: MetaphorShape[] = [];
    const stage = stageOf(bounds);
    const { halfW, halfH, reach } = stage;
    const scale = amount * (interlude ? 1.5 : 1);
    const count = (base: number) => Math.round(base * scale + rng() * 0.6 * Math.min(1, scale));
    const span = (min: number, max: number) => min + rng() * (max - min);
    const around = (min: number, max: number) => {
        const angle = rng() * TAU;
        const radius = span(min, max);
        return { x: Math.cos(angle) * radius * (halfW / reach + 0.6), y: Math.sin(angle) * radius * (halfH / reach + 0.6) };
    };

    for (let index = count(4); index > 0; index -= 1) {
        const radius = span(0.5, 1.4) * reach;
        shapes.push(make(rng, METAPHOR_SHAPE_BLOB, {
            ...around(reach * 0.5, reach * 2.4), sx: radius, sy: radius, tone: span(0.5, 1),
            ampX: span(0.3, 1.2), ampY: span(0.3, 1), pulse: 0.5,
        }));
    }

    // 間奏時舞臺裡擺著線稿：墨團少一些、小一些，不把它們吞掉
    for (let index = interlude ? Math.min(2, count(1.2)) : count(3); index > 0; index -= 1) {
        const radius = (interlude ? span(0.1, 0.24) : span(0.25, 0.7)) * reach;
        const ampX = span(0.2, 0.9);
        const ampY = span(0.2, 0.8);
        // 留白算上繞著它轉的小墨滴（軌道最遠 0.98 倍半徑，自己閾值以上的那塊 0.2 倍）、鼓起的那一成多和漂移（「流體」最大 2 倍）
        const place = interlude ? around(reach * 0.2, reach * 1.6) : outsidePoint(stage, rng, radius * 1.4 + 0.2 + Math.max(ampX, ampY) * MAX_FLOW, reach);
        const parent = shapes.length;
        shapes.push(make(rng, METAPHOR_SHAPE_BLOB, { ...place, sx: radius, sy: radius, ink: 1, tone: 0.6, ampX, ampY, pulse: 1 }));
        for (let drop = 2 + Math.floor(rng() * 2); drop > 0; drop -= 1) {
            const small = radius * span(0.12, 0.3);
            shapes.push(make(rng, METAPHOR_SHAPE_BLOB, {
                sx: small, sy: small, ink: 1, parent, orbit: radius * span(0.55, 0.85),
                orbitSpeed: (rng() < 0.5 ? -1 : 1) * span(0.08, 0.22), pulse: 0.4,
            }));
        }
    }

    if (!interlude) {
        for (let index = count(4); index > 0; index -= 1) {
            const radius = span(0.18, 0.45);
            const side = Math.floor(rng() * 4);
            const along = span(-1, 1);
            const out = span(0.35, 0.9);
            shapes.push(make(rng, METAPHOR_SHAPE_BLOB, {
                x: side < 2 ? along * halfW : (side === 2 ? -1 : 1) * (halfW + out),
                y: side < 2 ? (side === 0 ? -1 : 1) * (halfH + out) : along * halfH,
                sx: radius, sy: radius, ink: 1, ampX: span(0.1, 0.45), ampY: span(0.1, 0.45), pulse: 0.8,
            }));
        }
    }

    for (let index = count(1.6); index > 0; index -= 1) {
        // 蓋住一兩個字的大小，不把整句都吞掉（只有一兩個字的短句，它也跟著小）
        const radius = span(0.9, 1.5) * Math.min(1.6, Math.max(0.45, Math.min(halfW, halfH) * 0.9));
        shapes.push(make(rng, METAPHOR_SHAPE_BLOB, {
            x: span(-0.9, 0.9) * halfW, y: span(-0.9, 0.9) * halfH, sx: radius, sy: radius, accent: 1, tone: 0.4,
            ampX: span(0.3, 0.9) * Math.min(1.5, halfW), ampY: span(0.2, 0.6) * Math.min(1.5, halfH), pulse: 1,
        }));
    }

    for (let index = count(0.8); index > 0; index -= 1) {
        const radius = span(0.5, 1.5) * reach;
        const accent = rng() < 0.35;
        shapes.push(make(rng, METAPHOR_SHAPE_RING, {
            ...around(0, reach * 2), sx: radius, sy: radius,
            ink: accent ? 0 : 1, accent: accent ? 1 : 0, ampX: span(0, 0.4), ampY: span(0, 0.4),
        }));
    }

    return shapes.slice(0, PLAN_LIMIT);
};

/**
 * 幾份規劃拼成一份。小墨滴的 parent 是它在自己那份裡的下標：拼在別的幾份後面時要加上前面的長度，
 * 不然它繞著的是排在前面的別的圖形（版面的網點、方格線），會轉到字上去。
 */
export const joinMetaphorShapes = (...groups: ReadonlyArray<readonly MetaphorShape[]>): MetaphorShape[] => {
    const joined: MetaphorShape[] = [];
    for (const group of groups) {
        const base = joined.length;
        for (const shape of group) joined.push(shape.parent >= 0 && base > 0 ? { ...shape, parent: shape.parent + base } : shape);
    }
    return joined;
};

/** 往例項資料裡寫一個圖形，返回下一個寫在第幾個；滿了就不寫。 */
export const putMetaphorShape = (
    out: Float32Array, count: number, shape: number, x: number, y: number, sx: number, sy: number, rot: number, ink: number, tone: number, accent: number,
    param = 0,
): number => {
    if (count >= METAPHOR_SHAPE_CAPACITY) return count;
    const at = count * METAPHOR_SHAPE_STRIDE;
    out[at] = x;
    out[at + 1] = y;
    out[at + 2] = sx;
    out[at + 3] = sy;
    out[at + 4] = rot;
    out[at + 5] = ink;
    out[at + 6] = tone;
    out[at + 7] = accent;
    out[at + 8] = shape;
    out[at + 9] = param;
    return count + 1;
};

/**
 * 把規劃在 time 這一刻的樣子寫進例項資料，返回寫了幾個。audio 是 0..1 的音量，flow 是「流體」的倍數（漂移的幅度）。
 * 繞著大墨團轉的小墨滴時遠時近：近了和大墨團融在一起，遠了又斷開。since 是 cue 開始了多久：還沒到 born 的圖形不寫。
 * 最多寫 limit 個（預設留出 METAPHOR_DYNAMIC_RESERVE 給後面現算的那些）。
 */
export const writeMetaphorShapes = (
    shapes: readonly MetaphorShape[], time: number, audio: number, flow: number, out: Float32Array, since = Number.POSITIVE_INFINITY,
    limit = METAPHOR_SHAPE_CAPACITY - METAPHOR_DYNAMIC_RESERVE,
): number => {
    let count = 0;
    const xs: number[] = [];
    const ys: number[] = [];
    for (const shape of shapes) {
        if (count >= limit) break;
        let x = shape.x + shape.ampX * flow * Math.sin(time * shape.w1 + shape.p1);
        let y = shape.y + shape.ampY * flow * Math.cos(time * shape.w2 + shape.p2);
        if (shape.orbit > 0) {
            const angle = time * shape.orbitSpeed + shape.p1;
            const radius = shape.steady ? shape.orbit : shape.orbit * (0.8 + 0.35 * Math.sin(time * 0.3 + shape.p2));
            x = (shape.parent >= 0 ? xs[shape.parent] : x) + Math.cos(angle) * radius;
            y = (shape.parent >= 0 ? ys[shape.parent] : y) + Math.sin(angle) * radius;
        }
        xs.push(x);
        ys.push(y);
        if (shape.born > since) continue;
        const swell = 1 + shape.pulse * (0.06 * Math.sin(time * 0.4 + shape.p2) + 0.14 * audio);
        count = putMetaphorShape(out, count, shape.shape, x, y, shape.sx * swell, shape.sy * swell, shape.rot, shape.ink, shape.tone, shape.accent, shape.param);
    }
    return count;
};

/** 沿螺旋線甩出去的一顆碎片。 */
export interface MetaphorFragment {
    /** 出發的方向（弧度）。 */
    dir: number;
    /** 每走一個 unit 轉多少弧度：正負是往哪邊打轉，小的碎片轉得急。 */
    curl: number;
    /** 最遠走多遠。 */
    range: number;
    size: number;
    life: number;
}

export interface MetaphorCollision {
    /** 撞上的時刻（cue 裡的時間）。 */
    time: number;
    x: number; y: number;
    /** 兩顆墨球來的那條直線的方向。 */
    angle: number;
    /** 這一次的尺度：墨球的大小、飛來的距離、碎片走多遠都按它算。 */
    unit: number;
    fragments: MetaphorFragment[];
}

/** 兩顆墨球從出發到撞上用多久：開頭幾乎不動，越來越快。 */
export const METAPHOR_COLLISION_APPROACH = 2.6;
/** 撞完以後碎片最多還活多久。 */
export const METAPHOR_COLLISION_LIFE = 6.5;
const TRAIL_DOTS = 5;
const TRAIL_GAP = 0.3;

/**
 * 一個 cue 裡的幾次對撞：times 是撞上的時刻（呼叫方挑好的詞開唱時刻，或間奏裡隔幾秒一個）。
 * 撞的地方在字的包圍盒外面（interlude 時在舞臺中間），碎片只有小點那麼大，飛過字邊上也不遮字。
 */
export const planMetaphorCollisions = (
    bounds: MetaphorRect, rng: () => number, times: readonly number[], amount: number, interlude: boolean,
): MetaphorCollision[] => {
    if (amount <= 0) return [];
    const stage = stageOf(bounds);
    const span = (min: number, max: number) => min + rng() * (max - min);
    return times.map((time) => {
        const unit = Math.max(1, stage.reach * 0.32) * span(0.8, 1.2);
        const place = interlude
            ? { x: span(-0.5, 0.5) * stage.halfW, y: span(-0.5, 0.5) * stage.halfH }
            : outsidePoint(stage, rng, unit * 0.9, stage.reach * 0.5);
        const total = Math.max(3, Math.round(span(5, 9) * Math.min(1.5, amount)));
        const fragments: MetaphorFragment[] = [];
        for (let index = 0; index < total; index += 1) {
            const size = span(0.05, 0.15);
            fragments.push({
                dir: rng() * TAU,
                curl: (rng() < 0.5 ? -1 : 1) * span(0.5, 1.2) * (0.16 / (size + 0.04)),
                range: unit * span(1.2, 3.2),
                size: unit * size,
                life: span(3.5, METAPHOR_COLLISION_LIFE),
            });
        }
        return { time, ...place, angle: rng() * TAU, unit, fragments };
    });
};

/** 接著 offset 把對撞在 time 這一刻的樣子寫進例項資料，返回寫到第幾個。 */
export const writeMetaphorCollisions = (collisions: readonly MetaphorCollision[], time: number, out: Float32Array, offset: number): number => {
    let count = offset;
    for (const hit of collisions) {
        const since = time - hit.time;
        if (since < -METAPHOR_COLLISION_APPROACH || since >= METAPHOR_COLLISION_LIFE) continue;
        const cos = Math.cos(hit.angle);
        const sin = Math.sin(hit.angle);
        if (since < 0) {
            // 相向加速：剩下的路程按 1 - u³ 縮短，身後拖三個越來越小的點
            for (let dot = 0; dot <= 3; dot += 1) {
                const u = 1 + since / METAPHOR_COLLISION_APPROACH - dot * 0.035;
                if (u < 0) continue;
                const left = hit.unit * 5 * (1 - u * u * u);
                const radius = hit.unit * (dot === 0 ? 0.22 : 0.13 - dot * 0.025);
                count = putMetaphorShape(out, count, METAPHOR_SHAPE_BLOB, hit.x + cos * left, hit.y + sin * left, radius, radius, 0, 1, 0.3, 0);
                count = putMetaphorShape(out, count, METAPHOR_SHAPE_BLOB, hit.x - cos * left, hit.y - sin * left, radius, radius, 0, 1, 0.3, 0);
            }
            continue;
        }
        // 撞上的一下：一團墨炸開又縮回去，一圈衝擊環慢慢擴出去（先是墨線，後來只剩網點）
        const burst = hit.unit * 0.95 * Math.exp(-since * 1.6);
        if (burst > hit.unit * 0.04) count = putMetaphorShape(out, count, METAPHOR_SHAPE_BLOB, hit.x, hit.y, burst, burst, 0, 1, 0.8, 0);
        if (since < 4) {
            const ring = hit.unit * (0.35 + 2.6 * (1 - Math.exp(-since * 0.55)));
            count = putMetaphorShape(out, count, METAPHOR_SHAPE_RING, hit.x, hit.y, ring, ring, 0, since < 2.2 ? 1 : 0, 1, 0);
        }
        for (const fragment of hit.fragments) {
            for (let dot = 0; dot <= TRAIL_DOTS; dot += 1) {
                const age = since - dot * TRAIL_GAP;
                if (age < 0 || age >= fragment.life) continue;
                // 越走越慢；轉過的角度跟走過的路成正比，所以軌跡是往裡卷的螺旋
                const travelled = fragment.range * (1 - Math.exp(-age * 0.6));
                const angle = fragment.dir + (fragment.curl * travelled) / hit.unit;
                const fade = 1 - age / fragment.life;
                const radius = fragment.size * fade * (dot === 0 ? 1 : 0.6 - dot * 0.07);
                count = putMetaphorShape(out, count, METAPHOR_SHAPE_BLOB, hit.x + Math.cos(angle) * travelled, hit.y + Math.sin(angle) * travelled, radius, radius, 0, 1, 0.25, 0);
            }
        }
    }
    return count;
};

const PAIR_LIFE = 3.6;

/**
 * 剛唱到的字放出一對粒子：朝相反的方向出發、各往相反的一邊打轉，越走越慢越小。
 * 接著 offset 寫進例項資料，返回寫到第幾個。
 */
export const writeMetaphorPairs = (glyphs: readonly MetaphorGlyph[], time: number, out: Float32Array, offset: number): number => {
    let count = offset;
    for (const glyph of glyphs) {
        const age = time - glyph.t0;
        if (age < 0 || age >= PAIR_LIFE) continue;
        const life = age / PAIR_LIFE;
        const travelled = glyph.size * (0.4 + 1.5 * (1 - Math.exp(-age * 0.7)));
        const radius = glyph.size * (0.07 + glyph.seed * 0.05) * (1 - life * life);
        const curl = 0.9 + glyph.seed * 1.4;
        const ink = glyph.accent ? 0 : 1;
        const accent = glyph.accent ? 1 : 0;
        for (const side of [1, -1]) {
            const angle = glyph.seed * TAU + (side > 0 ? 0 : Math.PI) + (side * curl * travelled) / glyph.size;
            count = putMetaphorShape(out, count, METAPHOR_SHAPE_BLOB, glyph.x + Math.cos(angle) * travelled, glyph.y + Math.sin(angle) * travelled, radius, radius, 0, ink, 0.3, accent);
        }
    }
    return count;
};
