import type { MetaphorLayout, MetaphorRect } from './metaphorLayout';
import { METAPHOR_TAIL, type MetaphorCue, type MetaphorProgram, type MetaphorShot } from './metaphorProgram';

// src/components/visualizer/metaphor/metaphorCamera.ts
// 隱喻的鏡頭（純函式，不碰 three）：一個鏡頭在某一刻的機位，以及句與句之間轉場在這一刻的量（漫墨）、
// 一句歌詞出現和化開的進度。
// 機位永遠正對畫面：只有平移、遠近、繞視線的滾轉，沒有偏轉和俯仰（不做假 3D）。
// 一個鏡頭裡機位只極慢地蠕動；要走遠的（跟字、拉遠、衝鏡）不滑過去，分成幾檔在詞開唱的時刻上一格一格跳切。

export interface MetaphorPose {
    /** 看向的點（機位在它正前方）。 */
    x: number; y: number;
    /** 離畫面多遠。 */
    distance: number;
    roll: number;
    /** 豎直視角，度。 */
    fov: number;
}

export interface MetaphorTransitionFx {
    /** 加到墨場上的量：到 1 左右整個畫面都是墨。 */
    flood: number;
}

/** 所有鏡頭同一個視角：遠近只靠機位的距離。 */
export const METAPHOR_FOV = 30;

/** 間奏沒有字：留給融球的舞臺。 */
export const METAPHOR_EMPTY_STAGE: MetaphorRect = { x0: -4.5, y0: -2.6, x1: 4.5, y1: 2.6 };

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const lerp = (from: number, to: number, amount: number) => from + (to - from) * amount;
const easeOutCubic = (u: number) => 1 - (1 - u) ** 3;

interface Focus { x: number; y: number; width: number; height: number; }

const rectFocus = (rect: MetaphorRect): Focus => ({
    x: (rect.x0 + rect.x1) / 2,
    y: (rect.y0 + rect.y1) / 2,
    width: Math.max(1.6, rect.x1 - rect.x0),
    height: Math.max(1.2, rect.y1 - rect.y0),
});

/** time 這一刻正在唱（或剛唱過）的詞；還沒開唱是第一個。 */
const wordIndexAt = (layout: MetaphorLayout, time: number) => {
    let found = 0;
    let latest = Number.NEGATIVE_INFINITY;
    layout.words.forEach((word, index) => {
        if (word.t0 <= time && word.t0 >= latest) {
            latest = word.t0;
            found = index;
        }
    });
    return found;
};

/** 沒有字時（間奏）：舞臺裡按鏡頭的隨機數挑的一小塊。 */
const emptyFocus = (bounds: MetaphorRect, seed: number): Focus => {
    const width = bounds.x1 - bounds.x0;
    const height = bounds.y1 - bounds.y0;
    return {
        x: bounds.x0 + width * (0.2 + 0.6 * seed),
        y: bounds.y0 + height * (0.2 + 0.6 * ((seed * 7.31) % 1)),
        width: width * 0.3,
        height: height * 0.3,
    };
};

/** 正在唱的詞：換詞時直接跳過去，不滑。 */
const wordFocus = (layout: MetaphorLayout, time: number, seed: number): Focus => (
    layout.words.length === 0 ? emptyFocus(layout.bounds, seed) : rectFocus(layout.words[wordIndexAt(layout, time)])
);

/** time 這一刻正在唱（或剛唱過）的字；還沒開唱是第一個。 */
const glyphAt = (layout: MetaphorLayout, time: number) => {
    let found = layout.glyphs[0];
    for (const glyph of layout.glyphs) {
        if (glyph.t0 <= time && glyph.t0 >= found.t0) found = glyph;
    }
    return found;
};

const glyphFocus = (layout: MetaphorLayout, time: number, seed: number): Focus => {
    if (layout.glyphs.length === 0) return emptyFocus(layout.bounds, seed);
    const found = glyphAt(layout, time);
    return { x: found.x, y: found.y, width: found.size * 0.9, height: found.size * 0.9 };
};

/** 大特寫對準的字所在的那個詞（鏡頭開頭那一刻的字）；沒有字是 -1。 */
const macroWord = (layout: MetaphorLayout, shot: MetaphorShot) => (layout.glyphs.length === 0 ? -1 : glyphAt(layout, shot.start).word);

/**
 * 大特寫對準的那個詞唱完、後面的詞開唱以後，正在唱的詞（還沒到是 -1）：大特寫的畫面只裝得下約一個字，
 * 後面的詞改用特寫的取景一個詞一個詞地跳，不然它們都在畫外唱。
 */
const macroFollowWord = (layout: MetaphorLayout, shot: MetaphorShot, time: number) => {
    const anchor = macroWord(layout, shot);
    if (anchor < 0) return -1;
    const current = wordIndexAt(layout, time);
    return current !== anchor && layout.words[current].t0 > layout.words[anchor].t0 ? current : -1;
};

const fitDistance = (focus: Focus, margin: number, aspect: number) => (
    (Math.max(focus.height / 2, focus.width / (2 * Math.max(0.2, aspect))) * margin) / Math.tan((METAPHOR_FOV * Math.PI) / 360)
);

/**
 * 一個鏡頭分幾檔跳切時，time 這一刻跳到了第幾檔（0..steps）。跳的時刻取鏡頭裡詞開唱的時刻（卡在詞上）；
 * 鏡頭裡的詞不夠就按時間均分。
 */
const stepAt = (shot: MetaphorShot, layout: MetaphorLayout, time: number, steps: number) => {
    const onsets = [...new Set(layout.words.map(word => word.t0))]
        .filter(onset => onset > shot.start + 0.3 && onset < shot.end - 0.3)
        .sort((a, b) => a - b);
    const times: number[] = [];
    if (onsets.length >= steps) {
        for (let index = 0; index < steps; index += 1) times.push(onsets[Math.floor((index * onsets.length) / steps)]);
    } else {
        for (let index = 1; index <= steps; index += 1) times.push(shot.start + ((shot.end - shot.start) * index) / (steps + 1));
    }
    return times.filter(at => at <= time).length;
};

/** 極慢的漂：十幾秒才晃一個來回。 */
const wobble = (time: number, phase: number) => Math.sin(time * 0.23 + phase) * 0.6 + Math.sin(time * 0.37 + phase * 2.3) * 0.4;

/** 全景裡整句佔畫面的幾分之一的倒數：字儘量大，四周只留一圈邊。 */
const WIDE_MARGIN = 1.1;
const PULLBACK_STEPS = 3;
const PUSHIN_STEPS = 3;
/** 大特寫只框住一個字的一部分（比 1 小）。 */
const MACRO_MARGIN = 0.8;
const CLOSE_MARGIN = 1.3;
/** 大特寫換成特寫跟詞以後，斜度留幾成（大特寫斜 0.25～0.6，特寫在 0.07 以內）。 */
const MACRO_FOLLOW_ROLL = 0.12;
/** 衝鏡的三檔隔這麼久跳一格。 */
const PUSHIN_BEAT = 0.16;

export interface MetaphorPoseInput {
    shot: MetaphorShot;
    layout: MetaphorLayout;
    /** cue 裡的時間（迴圈的 cue 已經摺回）。 */
    time: number;
    aspect: number;
    /** 運鏡幅度，0..2。 */
    motion: number;
}

/** 一個鏡頭按分鏡在 time 這一刻的機位（還沒管正在唱的字在不在畫裡）。 */
const plannedPose = ({ shot, layout, time, aspect, motion }: MetaphorPoseInput): MetaphorPose => {
    const u = clamp01((time - shot.start) / Math.max(0.001, shot.end - shot.start));
    // 一個鏡頭從頭到尾只推近（或拉開）百分之幾，勻速
    const creep = 1 - 0.035 * motion * u;
    const whole = rectFocus(layout.bounds);
    let focus = whole;
    let distance: number;
    let { roll } = shot;
    switch (shot.kind) {
        case 'wide':
            distance = fitDistance(whole, WIDE_MARGIN, aspect) * creep;
            break;
        case 'close':
            focus = wordFocus(layout, shot.start, shot.seed);
            distance = fitDistance(focus, CLOSE_MARGIN, aspect) * creep;
            break;
        case 'follow':
            focus = wordFocus(layout, time, shot.seed);
            distance = fitDistance(focus, 1.45, aspect);
            break;
        case 'macro': {
            const following = macroFollowWord(layout, shot, time);
            if (following >= 0) {
                // 換成特寫跟詞：取景和特寫一樣，斜度收到特寫的範圍
                focus = rectFocus(layout.words[following]);
                distance = fitDistance(focus, CLOSE_MARGIN, aspect) * creep;
                roll *= MACRO_FOLLOW_ROLL;
                break;
            }
            focus = glyphFocus(layout, shot.start, shot.seed);
            distance = fitDistance(focus, MACRO_MARGIN, aspect) * creep;
            roll += 0.03 * motion * (u - 0.5);
            break;
        }
        case 'dutch':
            distance = fitDistance(whole, 1.1, aspect) * creep;
            break;
        case 'void':
            distance = fitDistance(whole, 1.85, aspect) * (2 - creep);
            break;
        case 'pullback': {
            // 從正在唱的詞上一格一格跳開，最後露出整句和周圍的墨
            const near = wordFocus(layout, shot.start, shot.seed);
            const out = stepAt(shot, layout, time, PULLBACK_STEPS) / PULLBACK_STEPS;
            focus = { x: lerp(near.x, whole.x, out), y: lerp(near.y, whole.y, out), width: whole.width, height: whole.height };
            distance = lerp(fitDistance(near, 1.15, aspect), fitDistance(whole, 1.4, aspect), out);
            break;
        }
        case 'pushin': {
            // 衝鏡：從很遠處連跳三格，落到第一個詞上
            const near = wordFocus(layout, shot.start, shot.seed);
            const into = Math.min(PUSHIN_STEPS, Math.floor(Math.max(0, time - shot.start) / PUSHIN_BEAT)) / PUSHIN_STEPS;
            focus = { x: lerp(whole.x, near.x, into), y: lerp(whole.y, near.y, into), width: near.width, height: near.height };
            distance = lerp(fitDistance(whole, 3.2, aspect), fitDistance(near, 1.3, aspect), into) * creep;
            break;
        }
    }
    const visible = 2 * distance * Math.tan((METAPHOR_FOV * Math.PI) / 360);
    const phase = shot.seed * 40;
    const drift = 0.008 * motion * visible;
    return {
        x: focus.x - shot.offsetX * visible + wobble(time, phase) * drift,
        y: focus.y - shot.offsetY * visible + wobble(time, phase + 11) * drift,
        distance,
        roll: roll + wobble(time, phase + 23) * 0.004 * motion,
        fov: METAPHOR_FOV,
    };
};

/** 正在唱的字跑出這一圈（視口半寬半高的幾成）就切；切過去把它擺進更裡面的一圈，機位蠕動一陣也不會馬上又出去。 */
const KEEP_OUT = 0.97;
const KEEP_IN = 0.9;
/** 算出來要挪的比這還小（畫面短邊的幾成）就不切：這麼小的硬切看著像畫面抖了一下，字也只差一點點。 */
const MIN_SHIFT = 0.06;
/** 這幾種鏡頭切過去時連同後面緊接著要唱、還裝得下的詞一起擺進畫裡，不然一個詞一切。 */
const LOOK_AHEAD = new Set<MetaphorShot['kind']>(['close', 'pushin']);
/** 沒有唱的時長（逐句歌詞的字、曲名卡）的字，開唱後這麼久內仍算在唱。 */
const MIN_SUNG = 0.3;

interface SungUnit { x0: number; y0: number; x1: number; y1: number; t0: number; t1: number; }

/** at 這一刻正在唱的那個（和 wordIndexAt 一樣取最近開唱的）；已經唱完或還沒開唱是 null。 */
const sungUnitAt = (units: readonly SungUnit[], at: number): SungUnit | null => {
    let found: SungUnit | null = null;
    for (const unit of units) {
        if (unit.t0 <= at && (!found || unit.t0 >= found.t0)) found = unit;
    }
    return found && at < Math.max(found.t1, found.t0 + MIN_SUNG) ? found : null;
};

/** 視口的半寬半高（乘上 inner），和 rect 在畫面座標（轉過滾轉）裡的範圍。 */
const frame = (pose: MetaphorPose, rect: MetaphorRect, aspect: number, inner: number) => {
    const halfHeight = pose.distance * Math.tan((pose.fov * Math.PI) / 360);
    const half = [halfHeight * aspect * inner, halfHeight * inner];
    const cos = Math.cos(pose.roll);
    const sin = Math.sin(pose.roll);
    const low = [Infinity, Infinity];
    const high = [-Infinity, -Infinity];
    for (const x of [rect.x0, rect.x1]) {
        for (const y of [rect.y0, rect.y1]) {
            const dx = x - pose.x;
            const dy = y - pose.y;
            const along = [dx * cos + dy * sin, -dx * sin + dy * cos];
            for (const axis of [0, 1]) {
                low[axis] = Math.min(low[axis], along[axis]);
                high[axis] = Math.max(high[axis], along[axis]);
            }
        }
    }
    return { half, low, high };
};

/** rect 整個（不論擺在哪）裝不裝得進視口的 inner 那一圈。 */
const fitsWithin = (pose: MetaphorPose, rect: MetaphorRect, aspect: number, inner: number) => {
    const { half, low, high } = frame(pose, rect, aspect, inner);
    return high[0] - low[0] <= 2 * half[0] && high[1] - low[1] <= 2 * half[1];
};

/**
 * 切過去時要擺進畫裡的範圍：正在唱的詞，特寫和衝鏡再連同緊接著要唱（按開唱先後）、在這一段的機位裡還裝得下的幾個詞。
 * 只擺當前這個詞的話它總落在畫邊上，下一個詞一開唱就又出去。
 */
const placeTarget = (shot: MetaphorShot, order: readonly SungUnit[], unit: SungUnit, poses: readonly MetaphorPose[], aspect: number): MetaphorRect => {
    if (!LOOK_AHEAD.has(shot.kind)) return unit;
    let target: MetaphorRect = unit;
    for (let index = order.indexOf(unit) + 1; index < order.length; index += 1) {
        const next = order[index];
        const grown = {
            x0: Math.min(target.x0, next.x0), y0: Math.min(target.y0, next.y0),
            x1: Math.max(target.x1, next.x1), y1: Math.max(target.y1, next.y1),
        };
        if (!poses.every(pose => fitsWithin(pose, grown, aspect, KEEP_IN))) break;
        target = grown;
    }
    return target;
};

/**
 * 機位要挪多少（畫面座標，轉過滾轉的）才能把 unit 擺進視口的 inner 那一圈；本來就在裡面是 0。
 * 比整個視口還大的一邊（豎屏特寫裡的長詞）只要求它的中心落在中間一半里。
 */
const fitShift = (pose: MetaphorPose, unit: MetaphorRect, aspect: number, inner: number, out: { x: number; y: number }) => {
    const { half, low, high } = frame(pose, unit, aspect, inner);
    const shift = [0, 0];
    for (const axis of [0, 1]) {
        const size = high[axis] - low[axis];
        const full = half[axis] / inner;
        if (size > 2 * full) {
            const room = half[axis] * 0.5;
            const center = (low[axis] + high[axis]) / 2;
            shift[axis] = center > room ? center - room : center < -room ? center + room : 0;
        } else {
            // 裝得下整個視口、裝不下那一圈的：擺在正中
            const limit = Math.max(half[axis], size / 2);
            shift[axis] = high[axis] > limit ? high[axis] - limit : low[axis] < -limit ? low[axis] + limit : 0;
        }
    }
    out.x = shift[0];
    out.y = shift[1];
    return out;
};

/** 機位這一刻會變的時刻（升序，第一個是鏡頭開頭）：詞開唱、拉遠跳檔、衝鏡落定。在這些時刻上檢查正在唱的在不在畫裡。 */
const checkpoints = (shot: MetaphorShot, units: readonly SungUnit[]) => {
    const times = units.map(unit => unit.t0);
    if (shot.kind === 'pullback') {
        // 詞不夠時拉遠按時間均分著跳（詞開唱的時刻已經在 units 裡了）
        for (let step = 1; step <= PULLBACK_STEPS; step += 1) {
            times.push(shot.start + ((shot.end - shot.start) * step) / (PULLBACK_STEPS + 1));
        }
    }
    if (shot.kind === 'pushin') times.push(shot.start + PUSHIN_STEPS * PUSHIN_BEAT);
    const after = [...new Set(times)].filter(at => at > shot.start).sort((a, b) => a - b);
    return [shot.start, ...after];
};

/**
 * 一個鏡頭走到哪個檢查點、當時偏了多少。偏移只在檢查點上變，所以每幀只接著處理新跨過的檢查點；
 * 換鏡頭、換畫面比例或運鏡幅度、時間退到已處理的檢查點之前（拖進度）就從鏡頭開頭重來，結果和每幀從頭算一樣。
 */
interface KeepTrack {
    shot: MetaphorShot;
    aspect: number;
    motion: number;
    units: readonly SungUnit[];
    /** 大特寫對準的那個詞：它本來就只框得下一個字，唱它的時候不守（別的鏡頭是 null）。 */
    skip: SungUnit | null;
    /** 詞按開唱先後排（留位置時往後數）。 */
    order: readonly SungUnit[];
    times: number[];
    next: number;
    /** 上一個檢查點上分鏡機位去掉蠕動後的樣子：和它不一樣說明分鏡自己在這一刻跳了。 */
    still: MetaphorPose | null;
    shiftX: number;
    shiftY: number;
}

const tracks = new WeakMap<MetaphorLayout, KeepTrack>();

const trackFor = (input: MetaphorPoseInput): KeepTrack => {
    const { shot, layout, time, aspect, motion } = input;
    const track = tracks.get(layout);
    // 時間往回抖一點（沒退過已處理的檢查點）不用重來
    if (track && track.shot === shot && track.aspect === aspect && track.motion === motion
        && time >= (track.next > 0 ? track.times[track.next - 1] : shot.start)) return track;
    const units = layout.words;
    const anchor = shot.kind === 'macro' ? macroWord(layout, shot) : -1;
    const fresh: KeepTrack = { shot, aspect, motion, units, skip: anchor >= 0 ? units[anchor] : null, order: [...units].sort((a, b) => a.t0 - b.t0), times: checkpoints(shot, units), next: 0, still: null, shiftX: 0, shiftY: 0 };
    tracks.set(layout, fresh);
    return fresh;
};

const shiftPose = (pose: MetaphorPose, shiftX: number, shiftY: number): MetaphorPose => {
    if (shiftX === 0 && shiftY === 0) return pose;
    const cos = Math.cos(pose.roll);
    const sin = Math.sin(pose.roll);
    return { ...pose, x: pose.x + shiftX * cos - shiftY * sin, y: pose.y + shiftX * sin + shiftY * cos };
};

const outside = (pose: MetaphorPose, unit: SungUnit, aspect: number, out: { x: number; y: number }) => {
    fitShift(pose, unit, aspect, KEEP_OUT, out);
    return out.x !== 0 || out.y !== 0;
};

const need = { x: 0, y: 0 };

/** 處理一個檢查點：分鏡自己跳了就清掉偏移；正在唱的在這一刻或到下一個檢查點（或它唱完）之前會出畫，就切。 */
const advance = (track: KeepTrack, input: MetaphorPoseInput) => {
    const { shot, aspect } = input;
    const at = track.times[track.next];
    track.next += 1;
    const still = plannedPose({ ...input, time: at, motion: 0 });
    const previous = track.still;
    track.still = still;
    // 拉遠跳檔、衝鏡落定、跟字換詞：這一刻本來就在切，偏移不帶進新的構圖
    if (previous && (still.x !== previous.x || still.y !== previous.y || still.distance !== previous.distance)) {
        track.shiftX = 0;
        track.shiftY = 0;
    }
    // 正在唱的是大特寫對準的詞就不守；這裡不能把它從 units 裡去掉，不然會挑到它前面那個（短的還算在唱）去守
    const unit = sungUnitAt(track.units, at);
    if (!unit || unit === track.skip) return;
    const planned = plannedPose({ ...input, time: at });
    // 兩個檢查點之間機位還在推近（短鏡頭推得快）：連那一段末尾一起看
    const until = Math.min(track.times[track.next] ?? shot.end, Math.max(unit.t1, unit.t0 + MIN_SUNG), shot.end) - 1e-3;
    const later = until > at ? plannedPose({ ...input, time: until }) : planned;
    if (!outside(shiftPose(planned, track.shiftX, track.shiftY), unit, aspect, need)
        && !outside(shiftPose(later, track.shiftX, track.shiftY), unit, aspect, need)) return;
    // 出畫了：照分鏡的機位還在畫裡就切回去，不然挪到剛好擺進去（特寫、衝鏡連同後面裝得下的詞）；
    // 挪完到那一段末尾還會出去，就按末尾的機位只擺這個詞
    fitShift(planned, placeTarget(shot, track.order, unit, [planned, later], aspect), aspect, KEEP_IN, need);
    if (outside(shiftPose(later, need.x, need.y), unit, aspect, { x: 0, y: 0 })) fitShift(later, unit, aspect, KEEP_IN, need);
    // 要挪的太小就不切（按畫面短的那條邊算：豎屏的窄邊上一點點也可能就是出畫）
    const visible = 2 * planned.distance * Math.tan((planned.fov * Math.PI) / 360) * Math.min(1, aspect);
    if (Math.hypot(need.x - track.shiftX, need.y - track.shiftY) < MIN_SHIFT * visible) return;
    track.shiftX = need.x;
    track.shiftY = need.y;
};

/**
 * 一個鏡頭在 time 這一刻的機位：按分鏡的機位，只在正在唱的詞跑出畫面時硬切過去——
 * 機位平移到剛好把它擺進畫裡，遠近和滾轉不動，之後一直這麼偏著，直到下一個出畫的再切，或者分鏡自己跳檔。
 * 只在開唱、跳檔的時刻上判斷，偏多少完全由時間決定，拖進度也一樣。
 */
export const resolveMetaphorPose = (input: MetaphorPoseInput): MetaphorPose => {
    const pose = plannedPose(input);
    const { shot, layout, time } = input;
    if (time < shot.start || (layout.words.length === 0 && layout.glyphs.length === 0)) return pose;
    const track = trackFor(input);
    while (track.next < track.times.length && track.times[track.next] <= time) advance(track, input);
    return shiftPose(pose, track.shiftX, track.shiftY);
};

/** 靜態模式：每句一個鎖死的全景。 */
export const resolveMetaphorStillPose = (layout: MetaphorLayout, aspect: number): MetaphorPose => {
    const whole = rectFocus(layout.bounds);
    return { x: whole.x, y: whole.y, distance: fitDistance(whole, WIDE_MARGIN, aspect), roll: 0, fov: METAPHOR_FOV };
};

const FLOOD_IN = 0.7;
const FLOOD_OUT = 0.9;

/** 轉場在 time 這一刻的量：進當前 cue 的那一半，和出到下一個 cue 的那一半。 */
export const resolveMetaphorTransitionFx = (program: MetaphorProgram, cueIndex: number, time: number, out: MetaphorTransitionFx): MetaphorTransitionFx => {
    out.flood = 0;
    const cue = program.cues[cueIndex];
    const since = time - cue.start;
    if (since >= 0 && cue.transition === 'flood' && since < FLOOD_OUT) out.flood = 1.15 * (1 - easeOutCubic(since / FLOOD_OUT));
    if (cueIndex + 1 < program.cues.length) {
        const next = program.cues[cueIndex + 1];
        const until = next.start - time;
        if (next.transition === 'flood' && until < FLOOD_IN) out.flood = Math.max(out.flood, 1.15 * (1 - until / FLOOD_IN) ** 2);
    }
    return out;
};

/** 一句歌詞的影子出現到幾成（開唱前的預告）。 */
export const resolveMetaphorReveal = (cue: MetaphorCue, time: number) => clamp01((time - cue.start) / 0.5 + (cue.lineIndex < 0 ? 1 : 0));

/** 一句歌詞化開到幾成：只有唱完後還留著一段尾巴的才化，緊跟下一句的直接硬切。 */
export const resolveMetaphorMelt = (cue: MetaphorCue, time: number) => {
    if (cue.lineIndex < 0 || cue.end - cue.singEnd < METAPHOR_TAIL * 0.6) return 0;
    const from = Math.max(cue.singEnd + 0.3, cue.end - 1.5);
    return clamp01((time - from) / Math.max(0.05, cue.end - from));
};
