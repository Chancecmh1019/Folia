// Copyright (c) 2026 chthollyphile
import type { EnterFx, ExitFx, SingFx } from '../types';

// src/components/visualizer/hanabi/text/animations.ts
// 逐字動畫曲線（純函式）：17 種入場、9 種強調、7 種退場，外加入場 / 退場的時間表與 stamp 的整組震動。
// 位移以字號為單位（dx = 1 即挪一個字號），旋轉為弧度；幅度統一乘 motion，透明度不乘。

export interface GlyphPose {
    dx: number;
    dy: number;
    scaleX: number;
    scaleY: number;
    rotation: number;
    alpha: number;
    skew: number;
    /** scramble：≥ 0 時顯示亂碼字形表裡的第幾個（取模），-1 = 原字。 */
    scramble: number;
    /** glitch：紅 / 青兩層分色錯開的距離（字號單位）。 */
    rgbSplit: number;
    /** 模糊近似 0..1（zoom / dissolve：用放大的半透明重影表現）。 */
    blur: number;
    /** split：兩半字的分離量 0..1（0 = 拼合）。 */
    split: number;
    /** flip：翻到背面（scaleX < 0）時用強調色著色。 */
    backside: boolean;
    /** wipe：沿行方向顯露的比例 0..1。 */
    reveal: number;
}

/** 被唱到時的強調：在入場 / 退場之上疊加。 */
export interface SingPose {
    dx: number;
    dy: number;
    scale: number;
    scaleX: number;
    scaleY: number;
    rotation: number;
    /** 0..1：字色向閃光色混合（瞬時）。 */
    flash: number;
    /** 0..1：光暈層的強度。 */
    glow: number;
    /** 0..1：字色向強調色混合（唱過後保持）。 */
    color: number;
}

export interface FxContext {
    /** 這個字在行裡的序號與可見字總數。 */
    index: number;
    count: number;
    /** 四個按種子固定的隨機數（0..1）。 */
    rand: readonly [number, number, number, number];
    /** 從字心指向文字組中心的向量（字號單位）。 */
    toCenterX: number;
    toCenterY: number;
    /** 行的前進方向（單位向量）。 */
    dirX: number;
    dirY: number;
    /** 這一段動畫開始後過了多少秒（亂碼翻動、故障抖動按它取幀）。 */
    time: number;
    /** 動作幅度倍率。 */
    motion: number;
    /** slide 退場滑出的距離（字號單位）。 */
    slideDistance?: number;
}

export const ENTER_FX: readonly EnterFx[] = [
    'pop', 'drop', 'rise', 'spin', 'wipe', 'type', 'scramble', 'stretch', 'elastic',
    'split', 'spiral', 'flip', 'glitch', 'stamp', 'wave', 'zoom', 'burst',
];
export const SING_FX: readonly SingFx[] = ['none', 'bounce', 'flash', 'swell', 'shake', 'jump', 'glow', 'underline', 'color'];
export const EXIT_FX: readonly ExitFx[] = ['ascend', 'scatter', 'shrink', 'slide', 'dissolve', 'fall', 'blink'];

/** 每種入場一個字的時長（秒）。 */
export const ENTER_DURATION: Record<EnterFx, number> = {
    pop: 0.45, drop: 0.62, rise: 0.6, spin: 0.62, wipe: 0.42, type: 0.12, scramble: 0.75, stretch: 0.55,
    elastic: 0.85, split: 0.5, spiral: 0.85, flip: 0.55, glitch: 0.6, stamp: 0.5, wave: 0.75, zoom: 0.6, burst: 0.75,
};

/** 字「到位」大致在入場的哪個比例（字底色塊在這時出現，免得空色塊等著字飛來）。 */
export const ENTER_ARRIVAL: Record<EnterFx, number> = {
    pop: 0, drop: 0.4, rise: 0.3, spin: 0.2, wipe: 0, type: 0, scramble: 0, stretch: 0.1, elastic: 0.1,
    split: 0.3, spiral: 0.45, flip: 0.15, glitch: 0, stamp: 0.35, wave: 0.3, zoom: 0.25, burst: 0.3,
};

/** stamp 砸到位的時刻（佔入場時長的比例），整組在這一刻震動。 */
export const STAMP_IMPACT = 0.5;

// ─── 緩動 ──────────────────────────────────────────────────────────────

export const clamp01 = (value: number) => (value <= 0 ? 0 : value >= 1 ? 1 : value);
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const easeInCubic = (t: number) => t * t * t;
const easeInQuad = (t: number) => t * t;
const easeOutQuad = (t: number) => 1 - (1 - t) * (1 - t);
const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));
const easeOutBack = (t: number, s = 1.70158) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;
const easeInBack = (t: number, s = 1.70158) => (s + 1) * t * t * t - s * t * t;
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
/** 衰減餘弦 / 正弦：乘 (1 - q) 保證 q = 1 時正好歸零。 */
const dampedCos = (q: number, freq: number, decay: number) => Math.exp(-decay * q) * Math.cos(freq * q) * (1 - q);
const dampedSin = (q: number, freq: number, decay: number) => Math.exp(-decay * q) * Math.sin(freq * q) * (1 - q);

/** 整數雜湊 → 0..1（亂碼、故障逐幀取值用；純函式）。 */
export const hash01 = (a: number, b = 0) => {
    let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35);
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d);
    h ^= h >>> 12;
    h = Math.imul(h, 0x297a2d39);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
};

// ─── 姿態 ──────────────────────────────────────────────────────────────

export const restPose = (): GlyphPose => ({
    dx: 0, dy: 0, scaleX: 1, scaleY: 1, rotation: 0, alpha: 1, skew: 0,
    scramble: -1, rgbSplit: 0, blur: 0, split: 0, backside: false, reveal: 1,
});

export const restSing = (): SingPose => ({ dx: 0, dy: 0, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, flash: 0, glow: 0, color: 0 });

/** 按 motion 縮放動作幅度（位移、旋轉、縮放偏離 1 的部分、錯切、分色）。 */
const applyMotion = (pose: GlyphPose, motion: number): GlyphPose => {
    if (motion === 1) return pose;
    pose.dx *= motion;
    pose.dy *= motion;
    pose.rotation *= motion;
    pose.skew *= motion;
    pose.rgbSplit *= motion;
    pose.scaleX = 1 + (pose.scaleX - 1) * motion;
    pose.scaleY = 1 + (pose.scaleY - 1) * motion;
    return pose;
};

const scaled = (pose: GlyphPose, scale: number) => {
    pose.scaleX = scale;
    pose.scaleY = scale;
    return pose;
};

/** 入場：p = 這個字的入場進度 0..1；p = 1 時一定回到靜止姿態。 */
export const enterPose = (fx: EnterFx, p: number, ctx: FxContext): GlyphPose => {
    const pose = restPose();
    if (p >= 1) return pose;
    const q = clamp01(p);
    const [r0, r1, r2] = ctx.rand;
    switch (fx) {
        case 'pop': {
            // 從 0 彈到 1.2 左右再回落，壓扁拉伸交替。
            const s = easeOutBack(q, 2.4);
            scaled(pose, s);
            pose.scaleY = s * (1 + 0.14 * dampedSin(q, 14, 3));
            pose.scaleX = s * (1 - 0.1 * dampedSin(q, 14, 3));
            pose.rotation = (r0 - 0.5) * 0.7 * (1 - easeOutCubic(q));
            pose.dy = 0.25 * (1 - easeOutCubic(q));
            pose.alpha = clamp01(q * 6);
            break;
        }
        case 'drop': {
            // 自由落體（下落時縱向拉長），著地壓扁，再彈兩下。
            if (q < 0.48) {
                const f = q / 0.48;
                pose.dy = -2.4 * (1 - f * f);
                pose.scaleY = 1 + 0.3 * f;
                pose.scaleX = 1 - 0.12 * f;
            } else {
                const f = (q - 0.48) / 0.52;
                pose.dy = -0.32 * Math.abs(Math.sin(f * Math.PI * 2)) * Math.exp(-3 * f) * (1 - f);
                pose.scaleY = 1 - 0.3 * dampedCos(f, 16, 4);
                pose.scaleX = 1 + 0.22 * dampedCos(f, 16, 4);
            }
            pose.alpha = clamp01(q * 7);
            break;
        }
        case 'rise': {
            // 從下方升起，途中縱向拉伸，到位時壓扁回彈。
            const f = clamp01(q / 0.58);
            const e = easeOutCubic(f);
            pose.dy = 1.7 * (1 - e);
            if (q < 0.58) {
                pose.scaleY = 1 + 0.55 * (1 - e);
                pose.scaleX = 1 - 0.28 * (1 - e);
            } else {
                const g = (q - 0.58) / 0.42;
                pose.scaleY = 1 - 0.2 * dampedSin(g, 11, 2.5);
                pose.scaleX = 1 + 0.16 * dampedSin(g, 11, 2.5);
                pose.dy += 0.08 * dampedSin(g, 11, 2.5);
            }
            pose.alpha = clamp01(q * 4);
            break;
        }
        case 'spin': {
            const e = easeOutBack(q, 1.9);
            pose.rotation = -2.6 * (1 - e) * (r0 < 0.5 ? 1 : -1);
            scaled(pose, 0.15 + 0.85 * e);
            pose.dx = -0.7 * (1 - easeOutCubic(q)) * ctx.dirX;
            pose.dy = -0.7 * (1 - easeOutCubic(q)) * ctx.dirY - 0.3 * Math.sin(Math.PI * q) * (1 - q);
            pose.alpha = clamp01(q * 4);
            break;
        }
        case 'wipe': {
            // 遮罩擦出（reveal），字本身帶一點順行方向的滑入與錯切。
            const e = easeOutCubic(q);
            pose.reveal = easeOutCubic(clamp01(q / 0.8));
            pose.dx = -0.35 * (1 - e) * ctx.dirX;
            pose.dy = -0.35 * (1 - e) * ctx.dirY;
            pose.skew = -0.3 * (1 - e);
            pose.alpha = clamp01(q * 8);
            break;
        }
        case 'type': {
            // 一下子出現，帶一個很短的放大回落。
            pose.alpha = q > 0 ? 1 : 0;
            scaled(pose, 1 + 0.3 * (1 - clamp01(q / 0.6)) ** 2);
            break;
        }
        case 'scramble': {
            // 前 72% 亂碼翻動（約每秒 22 次），定格那一下輕輕放大。
            pose.alpha = clamp01(q * 8);
            if (q < 0.72) {
                const frame = Math.floor(ctx.time * 22);
                pose.scramble = Math.floor(hash01(frame, Math.floor(r0 * 1e6)) * 1e6);
                pose.dy = (hash01(frame + 7, Math.floor(r1 * 1e6)) - 0.5) * 0.12;
                pose.alpha *= 0.75 + 0.25 * hash01(frame + 13, 1);
            } else {
                scaled(pose, 1 + 0.16 * (1 - (q - 0.72) / 0.28) ** 2);
            }
            break;
        }
        case 'stretch': {
            // 橫向拉長到 3 倍、扁成一條，再收回並來回顫兩下。
            const k = (1 - q) ** 3;
            pose.scaleX = 1 + 2 * k - 0.16 * dampedSin(q, 13, 3);
            pose.scaleY = 1 - 0.72 * k + 0.12 * dampedSin(q, 13, 3);
            pose.dx = -1.4 * k * ctx.dirX;
            pose.dy = -1.4 * k * ctx.dirY;
            pose.alpha = clamp01(q * 5);
            break;
        }
        case 'elastic': {
            // 從隨機方向的偏移處彈簧式回位，沿運動方向輕微拉伸。
            const angle = r0 * Math.PI * 2;
            const spring = Math.exp(-4.2 * q) * Math.cos(q * Math.PI * 4.5) * (1 - q);
            pose.dx = Math.cos(angle) * 1.6 * spring;
            pose.dy = Math.sin(angle) * 1.6 * spring;
            pose.rotation = (r1 - 0.5) * 0.8 * spring;
            pose.scaleX = 1 + 0.18 * Math.abs(spring);
            pose.scaleY = 1 - 0.12 * Math.abs(spring);
            pose.alpha = clamp01(q * 5);
            break;
        }
        case 'split': {
            // 兩半從兩側拼合（split 為分離量，場景裡用兩張半字紋理畫），拼上時輕輕一震。
            pose.split = 1 - easeOutExpo(clamp01(q / 0.8));
            if (q > 0.8) {
                const g = (q - 0.8) / 0.2;
                pose.scaleX = 1 + 0.1 * dampedSin(g, 10, 2);
                pose.scaleY = 1 - 0.08 * dampedSin(g, 10, 2);
            }
            pose.alpha = clamp01(q * 5);
            break;
        }
        case 'spiral': {
            const e = easeOutCubic(q);
            const radius = 3.4 * (1 - e);
            const angle = r0 * Math.PI * 2 + Math.PI * 2.5 * (1 - e);
            pose.dx = Math.cos(angle) * radius;
            pose.dy = Math.sin(angle) * radius * 0.8;
            pose.rotation = -Math.PI * 2 * (1 - e) * (r1 < 0.5 ? 1 : -1);
            scaled(pose, 0.25 + 0.75 * easeOutBack(q, 1.5));
            pose.alpha = clamp01(q * 3);
            break;
        }
        case 'flip': {
            // 繞縱軸翻牌：從側立（scaleX = 0）翻過背面再落到正面，翻起時略微抬高。
            const phi = Math.PI * 2.5 * (1 - easeOutCubic(q));
            pose.scaleX = Math.cos(phi);
            pose.backside = pose.scaleX < 0;
            pose.scaleY = 1 + 0.08 * Math.sin(phi);
            pose.dy = -0.3 * Math.sin(Math.PI * q) * (1 - q);
            pose.alpha = clamp01(q * 6);
            break;
        }
        case 'glitch': {
            // 前 80% 逐幀跳動：橫向錯位、RGB 分色、錯切、偶爾閃沒；之後穩定。
            if (q < 0.8) {
                const frame = Math.floor(ctx.time * 24);
                const seed = Math.floor(r0 * 1e6);
                const intensity = 1 - q / 0.8;
                const h1 = hash01(frame, seed), h2 = hash01(frame, seed + 1), h3 = hash01(frame, seed + 2), h4 = hash01(frame, seed + 3);
                pose.dx = h2 > 0.35 ? (h1 - 0.5) * 0.9 * intensity : 0;
                pose.rgbSplit = (0.05 + 0.13 * h3) * intensity;
                pose.skew = h4 > 0.7 ? (h1 - 0.5) * 0.9 * intensity : 0;
                pose.scaleX = h2 > 0.82 ? 1 + 0.4 * intensity : 1;
                pose.alpha = clamp01(q * 10) * (hash01(frame, seed + 4) > 0.18 ? 1 : 0.25);
            }
            break;
        }
        case 'stamp': {
            // 從 2.6 倍加速砸下，落定瞬間壓扁、回彈（整組震動由 stampShake 給）。
            if (q < STAMP_IMPACT) {
                const f = q / STAMP_IMPACT;
                scaled(pose, 2.6 - 1.6 * easeInQuad(f));
                pose.rotation = (r0 - 0.5) * 0.35 * (1 - f);
                pose.alpha = clamp01(f * 2.2);
            } else {
                const f = (q - STAMP_IMPACT) / (1 - STAMP_IMPACT);
                pose.scaleX = 1 + 0.22 * dampedCos(f, 17, 4);
                pose.scaleY = 1 - 0.22 * dampedCos(f, 17, 4);
            }
            break;
        }
        case 'wave': {
            const k = (1 - q) ** 1.5;
            pose.dy = 1.1 * k * Math.cos(q * Math.PI * 3);
            pose.rotation = 0.4 * k * Math.sin(q * Math.PI * 3);
            pose.scaleY = 1 + 0.18 * k * Math.sin(q * Math.PI * 3 + 0.6);
            pose.alpha = clamp01(q * 4);
            break;
        }
        case 'zoom': {
            // 從鏡頭前（大、糊）拉回原位：離中心越遠的字放大時甩得越遠。
            const e = easeOutExpo(q);
            const k = 1.8 * (1 - e);
            scaled(pose, 1 + k * 1.5);
            pose.dx = -ctx.toCenterX * k;
            pose.dy = -ctx.toCenterY * k;
            pose.blur = (1 - q) ** 1.4;
            pose.alpha = clamp01(q * 3.5);
            break;
        }
        case 'burst': {
            // 從文字組中心炸開：衝過原位再回來，邊飛邊轉。
            const e = easeOutBack(q, 1.8);
            pose.dx = ctx.toCenterX * (1 - e);
            pose.dy = ctx.toCenterY * (1 - e);
            scaled(pose, 0.2 + 0.8 * easeOutBack(clamp01(q * 1.3), 1.6));
            pose.rotation = (r2 - 0.5) * 4 * (1 - easeOutCubic(q));
            pose.alpha = clamp01(q * 6);
            break;
        }
    }
    return applyMotion(pose, ctx.motion);
};

/** 退場：p = 這個字的退場進度 0..1；p = 0 為靜止姿態，p = 1 時 alpha 一定為 0。 */
export const exitPose = (fx: ExitFx, p: number, ctx: FxContext): GlyphPose => {
    const pose = restPose();
    if (p <= 0) return pose;
    const q = clamp01(p);
    const [r0, r1, r2] = ctx.rand;
    switch (fx) {
        case 'ascend': {
            // 先輕輕下沉蓄力，再加速向上飛，縱向拉長。
            const e = easeInCubic(q);
            const dip = q < 0.22 ? Math.sin((q / 0.22) * Math.PI) * 0.12 : 0;
            pose.dy = dip - 2.8 * e;
            pose.dx = (r0 - 0.5) * 0.7 * e;
            pose.rotation = (r1 - 0.5) * 0.5 * e;
            pose.scaleY = 1 + 0.45 * e;
            pose.scaleX = 1 - 0.22 * e;
            pose.alpha = 1 - easeInQuad(q);
            break;
        }
        case 'scatter': {
            // 以文字組中心向外散開，帶隨機偏轉、旋轉、縮小。
            let ox = -ctx.toCenterX + (r0 - 0.5) * 2;
            let oy = -ctx.toCenterY + (r1 - 0.5) * 2;
            const len = Math.hypot(ox, oy) || 1;
            ox /= len;
            oy /= len;
            const e = easeOutCubic(q);
            const dist = 2.4 + r2 * 1.8;
            pose.dx = ox * dist * e;
            pose.dy = oy * dist * e;
            pose.rotation = (r1 - 0.5) * 3.2 * e;
            scaled(pose, 1 - 0.65 * e);
            pose.alpha = 1 - q ** 1.6;
            break;
        }
        case 'shrink': {
            // 先鼓一下，再加速縮成點。
            const s = q < 0.2 ? 1 + 0.16 * Math.sin((q / 0.2) * Math.PI / 2) : 1.16 * (1 - easeInBack((q - 0.2) / 0.8, 1.4));
            scaled(pose, Math.max(0, s));
            pose.rotation = (r0 - 0.5) * 0.9 * q;
            pose.alpha = q > 0.8 ? (1 - q) / 0.2 : 1;
            break;
        }
        case 'slide': {
            // 沿排版方向先回拉再甩出，越快拉得越長、越斜。
            const e = easeInBack(q, 1.6);
            const dist = ctx.slideDistance ?? 7;
            pose.dx = ctx.dirX * dist * e;
            pose.dy = ctx.dirY * dist * e;
            pose.scaleX = 1 + 0.45 * easeInQuad(q) * Math.abs(ctx.dirX);
            pose.scaleY = 1 + 0.45 * easeInQuad(q) * Math.abs(ctx.dirY);
            pose.skew = -0.45 * easeInQuad(q) * Math.sign(ctx.dirX || 1);
            pose.alpha = 1 - clamp01((q - 0.45) / 0.55) ** 1.5;
            break;
        }
        case 'dissolve': {
            // 碎成火花：閃著淡出、略脹大上浮，重影發散（火花由 MG 在字心放）。
            const frame = Math.floor(ctx.time * 20);
            const flicker = hash01(frame, Math.floor(r0 * 1e6));
            pose.alpha = (1 - q) ** 1.3 * (1 - 0.45 * q * flicker);
            scaled(pose, 1 + 0.14 * easeOutQuad(q));
            pose.dy = -0.35 * easeOutQuad(q);
            pose.blur = q;
            break;
        }
        case 'fall': {
            // 像柳火一樣垂落：加速下墜、左右輕擺、拉長、慢慢淡掉。
            const e = easeInQuad(q);
            pose.dy = 3 * e;
            pose.dx = 0.28 * Math.sin(q * Math.PI * 2 + r0 * 6) * q;
            pose.rotation = (r1 - 0.5) * 1.2 * e;
            pose.scaleY = 1 + 0.4 * e;
            pose.scaleX = 1 - 0.25 * e;
            pose.alpha = 1 - q ** 1.6;
            break;
        }
        case 'blink': {
            // 亮—滅—亮—滅，亮的時間越來越短，最後熄滅。
            const on = q < 0.14 || (q >= 0.24 && q < 0.4) || (q >= 0.5 && q < 0.6) || (q >= 0.7 && q < 0.76) || (q >= 0.82 && q < 0.85);
            pose.alpha = on && q < 1 ? 1 : 0;
            scaled(pose, 1 + (on ? 0.05 * q : 0));
            break;
        }
    }
    if (q >= 1) pose.alpha = 0;
    return applyMotion(pose, ctx.motion);
};

/** 強調：u = 被唱到後過了多少秒（< 0 為還沒唱到），duration = 這個字被唱的時長。 */
export const singPose = (fx: SingFx, u: number, duration: number, rand: number, motion: number): SingPose => {
    const pose = restSing();
    if (u < 0 || fx === 'none') return pose;
    const hold = Math.max(duration, 0.12);
    // 唱的時候保持、唱完 0.35 秒內收起的包絡。
    const envelope = clamp01(u / 0.08) * (1 - clamp01((u - hold) / 0.35));
    switch (fx) {
        case 'bounce': {
            const T = 0.3;
            if (u < T) pose.dy = -0.26 * Math.sin((u / T) * Math.PI);
            else if (u < T + 0.16) pose.dy = -0.06 * Math.sin(((u - T) / 0.16) * Math.PI);
            const land = u - T;
            if (land >= 0 && land < 0.3) {
                const f = land / 0.3;
                pose.scaleY = 1 - 0.14 * dampedCos(f, 14, 3);
                pose.scaleX = 1 + 0.1 * dampedCos(f, 14, 3);
            } else if (u < T) {
                pose.scaleY = 1 + 0.08 * Math.sin((u / T) * Math.PI);
            }
            break;
        }
        case 'flash': {
            pose.flash = Math.exp(-u / 0.16);
            pose.scale = 1 + 0.2 * Math.exp(-u / 0.1) * clamp01(u / 0.03);
            break;
        }
        case 'swell': {
            pose.scale = 1 + 0.24 * easeOutBack(clamp01(u / 0.18), 2) * (1 - clamp01((u - hold) / 0.35));
            break;
        }
        case 'shake': {
            const decay = Math.exp(-Math.max(0, u - hold) / 0.08);
            const k = clamp01(u / 0.04) * decay * (u < hold + 0.4 ? 1 : 0);
            pose.dx = 0.06 * Math.sin(u * 61 + rand * 9) * k;
            pose.dy = 0.04 * Math.sin(u * 47 + rand * 5) * k;
            pose.rotation = 0.08 * Math.sin(u * 53 + rand * 7) * k;
            break;
        }
        case 'jump': {
            const T = 0.42;
            if (u < T) {
                const f = u / T;
                pose.dy = -0.5 * Math.sin(f * Math.PI);
                pose.rotation = (rand < 0.5 ? 1 : -1) * 0.22 * Math.sin(f * Math.PI * 2) * (1 - f);
                pose.scaleY = 1 + 0.2 * Math.sin(f * Math.PI) * (1 - f);
                pose.scaleX = 1 - 0.12 * Math.sin(f * Math.PI) * (1 - f);
            } else if (u < T + 0.35) {
                const f = (u - T) / 0.35;
                pose.scaleY = 1 - 0.2 * dampedCos(f, 13, 3);
                pose.scaleX = 1 + 0.16 * dampedCos(f, 13, 3);
            }
            break;
        }
        case 'glow': {
            pose.glow = envelope;
            pose.flash = 0.35 * envelope;
            pose.scale = 1 + 0.07 * envelope;
            break;
        }
        case 'underline': {
            // 下劃線由文字引擎單獨畫；字本身只輕輕抬起。
            pose.dy = -0.05 * envelope;
            break;
        }
        case 'color': {
            pose.color = clamp01(u / 0.1);
            pose.scale = 1 + 0.14 * Math.exp(-u / 0.12) * clamp01(u / 0.03);
            break;
        }
    }
    if (motion !== 1) {
        pose.dx *= motion;
        pose.dy *= motion;
        pose.rotation *= motion;
        pose.scale = 1 + (pose.scale - 1) * motion;
        pose.scaleX = 1 + (pose.scaleX - 1) * motion;
        pose.scaleY = 1 + (pose.scaleY - 1) * motion;
    }
    return pose;
};

/** 疊加：enter ∘ exit（位移相加、縮放相乘、透明度相乘，特殊欄位取非靜止的一方）。結果寫進 out。 */
export const combinePoses = (a: GlyphPose, b: GlyphPose, out: GlyphPose = restPose()): GlyphPose => {
    out.dx = a.dx + b.dx;
    out.dy = a.dy + b.dy;
    out.scaleX = a.scaleX * b.scaleX;
    out.scaleY = a.scaleY * b.scaleY;
    out.rotation = a.rotation + b.rotation;
    out.alpha = a.alpha * b.alpha;
    out.skew = a.skew + b.skew;
    out.scramble = a.scramble >= 0 ? a.scramble : b.scramble;
    out.rgbSplit = a.rgbSplit + b.rgbSplit;
    out.blur = Math.max(a.blur, b.blur);
    out.split = Math.max(a.split, b.split);
    out.backside = a.backside || b.backside;
    out.reveal = Math.min(a.reveal, b.reveal);
    return out;
};

// ─── 時間表 ────────────────────────────────────────────────────────────

export interface EnterSchedule {
    /** 每個字入場開始的時刻（空白字為 NaN）。 */
    start: number[];
    /** 每個字入場的時長（壓縮後）。 */
    duration: number;
    landed: number[];
}

/** 入場的先後次序：閱讀順序；scramble / glitch 打亂；zoom / burst 從中間往兩邊。 */
export const enterOrder = (fx: EnterFx, count: number, rand: () => number): number[] => {
    const order = Array.from({ length: count }, (_, index) => index);
    if (fx === 'scramble' || fx === 'glitch') {
        for (let i = count - 1; i > 0; i -= 1) {
            const j = Math.floor(rand() * (i + 1));
            [order[i], order[j]] = [order[j]!, order[i]!];
        }
        // order[k] = 第 k 個出場的字 → 轉成「第 i 個字排第幾」。
        const rank = new Array<number>(count);
        order.forEach((glyph, k) => { rank[glyph] = k; });
        return rank;
    }
    if (fx === 'zoom' || fx === 'burst') {
        const mid = (count - 1) / 2;
        return order.map(index => Math.round(Math.abs(index - mid) * 2) / 2);
    }
    return order;
};

/** 每種入場的 stagger 倍率：burst 幾乎同時炸開，stamp 一個一個砸得慢一點。 */
const STAGGER_FACTOR: Partial<Record<EnterFx, number>> = { burst: 0.35, zoom: 0.6, stamp: 1.35, type: 1 };

/**
 * 入場時間表。ranks[i] = 第 i 個字的出場名次（空白字為 -1，名次可以並列）。
 * 最後一個字入場完成不晚於 deadline（該行第一個被唱的字）：先壓縮 stagger，還不夠再壓縮單字時長（不短於 0.1 秒）。
 */
export const scheduleEnter = (
    fx: EnterFx,
    ranks: readonly number[],
    enterAt: number,
    stagger: number,
    deadline: number,
): EnterSchedule => {
    const maxRank = ranks.reduce((max, rank) => Math.max(max, rank), 0);
    let step = Math.max(0, stagger) * (STAGGER_FACTOR[fx] ?? 1);
    let duration = ENTER_DURATION[fx];
    const available = deadline - enterAt;
    if (step * maxRank + duration > available) {
        step = maxRank > 0 ? Math.max(0, Math.min(step, (available - duration) / maxRank)) : 0;
        if (step * maxRank + duration > available) {
            // stagger 也壓到能壓的程度：單字時長與間隔按比例一起縮。
            const ratio = Math.max(0, available) / (step * maxRank + duration);
            step *= ratio;
            duration = Math.max(0.1, duration * ratio);
            if (step * maxRank + duration > available) step = maxRank > 0 ? Math.max(0, (available - duration) / maxRank) : 0;
        }
    }
    const start = ranks.map(rank => (rank < 0 ? Number.NaN : enterAt + rank * step));
    return { start, duration, landed: start.map(value => value + duration) };
};

export interface ExitSchedule {
    start: number[];
    end: number[];
}

/** 退場時間表：逐字錯開，全部在 exitAt + exitDuration 前走完。 */
export const scheduleExit = (ranks: readonly number[], exitAt: number, exitDuration: number): ExitSchedule => {
    const maxRank = ranks.reduce((max, rank) => Math.max(max, rank), 0);
    const total = Math.max(0.001, exitDuration);
    const step = maxRank > 0 ? Math.min(0.05, (total * 0.4) / maxRank) : 0;
    const each = total - step * maxRank;
    const start = ranks.map(rank => (rank < 0 ? Number.NaN : exitAt + rank * step));
    return { start, end: start.map(value => value + each) };
};

/** stamp 落定時整組的震動（畫素）。impacts = 各次砸落的時刻；amplitude = 振幅（畫素）。 */
export const stampShake = (time: number, impacts: readonly number[], amplitude: number) => {
    let x = 0;
    let y = 0;
    for (let i = 0; i < impacts.length; i += 1) {
        const tau = time - impacts[i]!;
        if (tau < 0 || tau > 0.45) continue;
        const k = amplitude * Math.exp(-tau / 0.085);
        x += k * Math.sin(tau * 96 + i * 1.7);
        y += k * 0.8 * Math.sin(tau * 77 + i * 2.3 + 1);
    }
    return { x, y };
};
