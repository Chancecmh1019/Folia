import { DRUM_KICK, DRUM_SNARE, type DrumHits } from '../../../../services/analysis/drumHits';
import { resolveBeatFxAccentGain, type BeatFxEvent } from '../../../../services/beatFx/clock';

// src/components/visualizer/machi/engine/beatFx.ts
// 町景在智慧動感模式裡的三個效果（純函式，不碰 three）：
//   霓虹隨拍 machi.neonPulse   <- beat_this 的整張節拍表：招牌霓虹分成三組，每拍輪到下一組，那組慢慢亮起、再慢慢暗下，
//                                別的組同時暗一點，此起彼伏，整條街的亮度不跟著一跳一跳；近白的燈箱只跟一小份（不然衝成白塊）。
//                                店裡的燈、亮窗（連同地上的光斑）只在小節第一拍慢慢漲落一點；bloom 跟三組的平均走。
//                                偏中高頻的拍多亮霓虹、偏低頻的小節第一拍多亮暖色的燈（按那拍的三段佔比；沒有重音資料時一樣）。
//   鼓點漣漪 machi.drumRipple  <- htdemucs 分出的底鼓：每下底鼓從歌詞屏腳下在溼地面上盪開一圈漣漪（擾動倒影、帶一道亮環），
//                                最多同時四圈；地面乾的時候改成地上的光斑跟著跳一下。
//   大屏閃拍 machi.screenFlash <- htdemucs 分出的軍鼓：每下夠響的軍鼓在歌詞屏的一處慢慢亮起、再慢慢暗下，先後幾下落在不同的
//                                位置；軍鼓再密也只是亮著起伏（疊起來有上限），不頻閃。
// 拍點、鼓點都按聽到的時間取，畫面只由時間決定，拖進度、暫停都對。效果關著、拍點 / 鼓點沒裝好時得到常態值。
// 沒開智慧動感模式時，霓虹隨拍和大屏閃拍改由固定的節拍驅動（MACHI_BEAT.steady，resolveMachiSteadyNeonPulse /
// resolveMachiSteadyScreenFlash）：每拍輪到下一組霓虹，每小節第二、四拍在大屏上亮一處；鼓點漣漪沒有。

/** 霓虹分幾組輪流。 */
export const MACHI_NEON_GROUPS = 3;

/** 一幀裡三個效果交給場景、地面、歌詞屏的量；常態見 createMachiBeatFrame。 */
export interface MachiBeatFrame {
    /** 每組霓虹的亮度倍數（1 是常態）；場景按招牌分組取（machiNeonGroup / machiLightboxGroup）。 */
    neonGroups: Float32Array;
    /** 三組霓虹的平均倍數：照到四周的霓虹光、霧裡的霓虹燈暈這類分不開組的。 */
    neon: number;
    /** 店裡的燈、亮窗（連同它們投在地上的光斑）的亮度倍數（1 是常態）。 */
    warm: number;
    /** bloom 強度的倍數（1 是常態）。 */
    bloom: number;
    /** 地面干時地上的光斑多亮的量（0 是常態；城寨的環境光跟著光斑走，也一起跳）。 */
    thump: number;
    /** 歌詞屏上幾處亮起的位置（0..1，螢幕左到右）與亮度（0 是沒有）。 */
    swellAt: Float32Array;
    swellAmp: Float32Array;
}

/** 調好的樣子（各效果強度 1 時）。 */
export const MACHI_BEAT = {
    /**
     * 霓虹隨拍：每組亮起多久、暗下多久（秒）、亮起時漲多少、別的組跟著暗多少（按與平均的差）；小節第一拍再乘 downbeat。
     */
    neon: { attack: 0.4, fall: 1.5, lift: 0.2, contrast: 0.2, downbeat: 1.2 },
    /** 燈箱跟霓虹那一路的幾成。 */
    lightbox: 0.3,
    /** 店裡的燈：小節第一拍亮起多久、暗下多久、漲多少。 */
    warm: { attack: 0.6, fall: 2.2, lift: 0.08 },
    /** bloom 跟三組平均漲多少。 */
    bloom: 0.1,
    /**
     * 鼓點漣漪：環走多快（米 / 秒）、活多久（秒）、最多幾圈；弱於 floor 的底鼓不算，兩圈至少隔 gap 秒（max 圈正好排滿 life，
     * 底鼓再密也沒有哪圈沒走完就被擠掉）。路面溼度在 wet 兩個值之間時，環漸漸出來、光斑的一跳漸漸退掉（地面著色器用同一對值）。
     */
    ripple: { speed: 6.5, life: 1.3, max: 4, floor: 0.3, gap: 0.33, thump: 0.55, thumpDecay: 0.14, wet: [0.1, 0.6] },
    /**
     * 大屏閃拍：每處亮起多久、暗下多久（秒）；弱於 floor 的軍鼓不算，兩處至少隔 gap 秒（max 處正好排滿 attack + fall）。
     */
    screen: { attack: 0.25, fall: 1.15, max: 4, floor: 0.4, gap: 0.35 },
    /**
     * 沒開智慧動感模式時的固定節拍：一拍多久（秒）、一小節幾拍；霓虹、大屏按多大的強度跟（大屏的每一處相當於這麼響的軍鼓）。
     * 大屏落在每小節的第二、四拍（像軍鼓的反拍）。
     */
    steady: { period: 0.75, beatsPerBar: 4, neon: 0.8, screen: 0.6 },
} as const;

export const createMachiBeatFrame = (): MachiBeatFrame => ({
    neonGroups: new Float32Array(MACHI_NEON_GROUPS).fill(1),
    neon: 1,
    warm: 1,
    bloom: 1,
    thump: 0,
    swellAt: new Float32Array(MACHI_BEAT.screen.max).fill(0.5),
    swellAmp: new Float32Array(MACHI_BEAT.screen.max),
});

/** 改回常態（就地，每幀複用）。 */
export const resetMachiBeatFrame = (out: MachiBeatFrame) => {
    out.neonGroups.fill(1);
    out.neon = 1;
    out.warm = 1;
    out.bloom = 1;
    out.thump = 0;
    out.swellAt.fill(0.5);
    out.swellAmp.fill(0);
    return out;
};

/** 第 group 組招牌霓虹的亮度倍數。 */
export const machiNeonGroup = (beat: MachiBeatFrame, group: number) => beat.neonGroups[group % MACHI_NEON_GROUPS]!;

/** 第 group 組近白的招牌燈箱（店招、價格立柱）：霓虹那一路的一小份。 */
export const machiLightboxGroup = (beat: MachiBeatFrame, group: number) => 1 + MACHI_BEAT.lightbox * (machiNeonGroup(beat, group) - 1);

/** 慢慢亮起、再慢慢暗下的一下（0..1）：前 attack 秒升上去，後 fall 秒落回來，兩頭都是緩的。 */
export const machiSwell = (age: number, attack: number, fall: number) => {
    if (age < 0 || age >= attack + fall) return 0;
    if (age < attack) {
        const u = age / attack;
        return u * u * (3 - 2 * u);
    }
    const u = (age - attack) / fall;
    return 1 - u * u * (3 - 2 * u);
};

/** 路面有多溼就有多少漣漪（0..1，與地面著色器裡的 smoothstep 一樣）；剩下的給光斑的一跳。 */
export const machiRippleWetness = (wetness: number) => {
    const [from, to] = MACHI_BEAT.ripple.wet;
    const t = Math.min(1, Math.max(0, (wetness - from) / (to - from)));
    return t * t * (3 - 2 * t);
};

/** 升序列表裡最後一個 ≤ time 的下標；沒有就 -1。 */
const lastAtOrBefore = (count: number, at: (index: number) => number, time: number) => {
    let low = 0;
    let high = count;
    while (low < high) {
        const middle = (low + high) >> 1;
        if (at(middle) <= time) low = middle + 1;
        else high = middle;
    }
    return low - 1;
};

/** 每組這一刻有多亮（0..），每幀複用。 */
const groupSwells = new Float32Array(MACHI_NEON_GROUPS);

/** 霓虹那一路的壽命：一拍的餘光與小節第一拍的暖光取長的那個。 */
const neonLife = () => Math.max(MACHI_BEAT.neon.attack + MACHI_BEAT.neon.fall, MACHI_BEAT.warm.attack + MACHI_BEAT.warm.fall);

/**
 * 把一拍疊進 groupSwells：第 index 拍輪到 index % 組數 那組，過了 age 秒；返回這拍給店裡暖燈的量（不是小節第一拍為 0）。
 * 一組被同一組前一拍的餘光與這一拍疊著時取亮的那個。
 */
const addNeonBeat = (index: number, age: number, gain: number, tone: BeatFxEvent['tone'], downbeat: boolean) => {
    const { neon, warm } = MACHI_BEAT;
    const neonTone = tone ? Math.max(0, 0.4 + 0.9 * (tone.mid + tone.high)) : 1;
    const group = index % MACHI_NEON_GROUPS;
    const swell = gain * neonTone * (downbeat ? neon.downbeat : 1) * machiSwell(age, neon.attack, neon.fall);
    groupSwells[group] = Math.max(groupSwells[group]!, swell);
    if (!downbeat) return 0;
    const warmTone = tone ? Math.max(0, 0.4 + 1.8 * tone.low) : 1;
    return gain * warmTone * machiSwell(age, warm.attack, warm.fall);
};

/**
 * 按 groupSwells 與暖燈的量寫出這一幀：每組的倍數 = 1 + 強度 ×（lift × 這組 + contrast ×（這組 − 三組平均）），
 * 三組一樣亮時 contrast 那項為零，所以只是輪流，不會整體變暗。
 */
const writeNeonFrame = (strength: number, bar: number, out: MachiBeatFrame) => {
    const { neon, warm } = MACHI_BEAT;
    let mean = 0;
    for (let group = 0; group < MACHI_NEON_GROUPS; group += 1) mean += groupSwells[group]!;
    mean /= MACHI_NEON_GROUPS;
    for (let group = 0; group < MACHI_NEON_GROUPS; group += 1) {
        const swell = groupSwells[group]!;
        out.neonGroups[group] = Math.max(0, 1 + strength * (neon.lift * swell + neon.contrast * (swell - mean)));
    }
    out.neon = 1 + strength * neon.lift * mean;
    out.warm = 1 + strength * warm.lift * bar;
    out.bloom = 1 + strength * MACHI_BEAT.bloom * mean;
    return out;
};

const resetNeon = (out: MachiBeatFrame) => {
    out.neonGroups.fill(1);
    out.neon = 1;
    out.warm = 1;
    out.bloom = 1;
};

/**
 * 霓虹隨拍：events 是整張節拍表（升序），按它在表裡的序號輪到第幾組（拖進度也是同一組）；夠不上拍（沒有節奏的小節）的不亮。
 */
export const resolveMachiNeonPulse = (
    events: readonly BeatFxEvent[],
    time: number,
    strength: number,
    trackScale: number,
    out: MachiBeatFrame,
) => {
    resetNeon(out);
    if (!events.length || strength <= 0) return out;
    const life = neonLife();
    groupSwells.fill(0);
    let bar = 0;
    for (let index = lastAtOrBefore(events.length, at => events[at]!.t, time); index >= 0; index -= 1) {
        const event = events[index]!;
        const age = time - event.t;
        if (age >= life) break;
        const gain = resolveBeatFxAccentGain(event, trackScale);
        if (gain <= 0) continue;
        bar = Math.max(bar, addNeonBeat(index, age, gain, event.tone, event.kind === 'downbeat'));
    }
    return writeNeonFrame(strength, bar, out);
};

/**
 * 沒開智慧動感模式時的霓虹隨拍：第 k 拍在 k × period 秒，每 beatsPerBar 拍一個小節第一拍，別的與 resolveMachiNeonPulse 一樣。
 * time 用氛圍時鐘（連續走、暫停時停），strength 再乘 MACHI_BEAT.steady.neon。
 */
export const resolveMachiSteadyNeonPulse = (time: number, strength: number, out: MachiBeatFrame) => {
    resetNeon(out);
    if (strength <= 0 || time < 0) return out;
    const { period, beatsPerBar, neon: scale } = MACHI_BEAT.steady;
    const life = neonLife();
    groupSwells.fill(0);
    let bar = 0;
    for (let index = Math.floor(time / period); index >= 0; index -= 1) {
        const age = time - index * period;
        if (age >= life) break;
        bar = Math.max(bar, addNeonBeat(index, age, 1, undefined, index % beatsPerBar === 0));
    }
    return writeNeonFrame(strength * scale, bar, out);
};

/** 鼓點在 time 處還有效：分離還沒做完的歌，until 之後的鼓點還不知道。 */
export const machiDrumHitsAt = (hits: DrumHits | null, time: number): DrumHits | null => (
    hits && (hits.until === undefined || time < hits.until) ? hits : null
);

/** 每份鼓點按規則挑好的那幾下（1 是挑中），一份鼓點只挑一次（分離到一半的歌每次交來的是新的一份）。 */
const pickedCache = new WeakMap<DrumHits, Map<string, Uint8Array>>();

/**
 * kind 的鼓點裡挑哪幾下：夠響（≥ floor）、離上一個挑中的夠遠（不到 gap 的那下不算，留早的那下）。從頭往後挑，
 * 與畫哪一幀無關：視窗滑動時不會有一下忽然冒出來或消失（只從窗口裡往後挑的話，鼓點一密，挑中哪幾下會跟著視窗的起點變）。
 */
const pickedDrumHits = (hits: DrumHits, kind: number, floor: number, gap: number) => {
    let byRule = pickedCache.get(hits);
    if (!byRule) {
        byRule = new Map();
        pickedCache.set(hits, byRule);
    }
    const rule = `${kind}:${floor}:${gap}`;
    let picked = byRule.get(rule);
    if (!picked) {
        picked = new Uint8Array(hits.times.length);
        let previous = Number.NEGATIVE_INFINITY;
        for (let index = 0; index < hits.times.length; index += 1) {
            const hitAt = hits.times[index]!;
            if (hits.kinds[index] !== kind || hits.strengths[index]! < floor || hitAt - previous < gap) continue;
            previous = hitAt;
            picked[index] = 1;
        }
        byRule.set(rule, picked);
    }
    return picked;
};

/**
 * 挑中的鼓點裡到 time 還活著（< life）的那幾下：下標環形寫進 kept（只留最新的 kept.length 個），返回一共幾下；
 * kept[(count - 1 - n) % kept.length] 是倒數第 n + 1 下。gap × kept.length ≥ life 時活著的不會超過 kept.length 個，沒有哪下半路被擠掉。
 */
const pickDrumHits = (
    hits: DrumHits,
    time: number,
    kind: number,
    floor: number,
    gap: number,
    life: number,
    kept: Int32Array,
) => {
    const picked = pickedDrumHits(hits, kind, floor, gap);
    const at = (index: number) => hits.times[index]!;
    const last = lastAtOrBefore(hits.times.length, at, time);
    let count = 0;
    for (let index = lastAtOrBefore(hits.times.length, at, time - life) + 1; index <= last; index += 1) {
        if (!picked[index]) continue;
        kept[count % kept.length] = index;
        count += 1;
    }
    return count;
};

/** 漣漪、大屏亮起的那幾下（每幀複用）。 */
const keptKicks = new Int32Array(MACHI_BEAT.ripple.max);
const keptSnares = new Int32Array(MACHI_BEAT.screen.max);

/**
 * 鼓點漣漪：time 之前、還活著的幾圈（最新的在前）。rings 是 [年齡, 幅度] × MACHI_BEAT.ripple.max 的扁平陣列，
 * 空的一圈年齡 -1、幅度 0（地面上幅度按剩餘壽命的平方淡）。返回地面干時光斑的那一跳（0..）。
 */
export const resolveMachiDrumRipples = (hits: DrumHits | null, time: number, strength: number, rings: Float32Array) => {
    const { life, max, floor, gap, thump, thumpDecay } = MACHI_BEAT.ripple;
    for (let slot = 0; slot < max; slot += 1) {
        rings[slot * 2] = -1;
        rings[slot * 2 + 1] = 0;
    }
    if (!hits || strength <= 0) return 0;
    const count = pickDrumHits(hits, time, DRUM_KICK, floor, gap, life, keptKicks);
    let pulse = 0;
    for (let slot = 0; slot < Math.min(count, max); slot += 1) {
        const hit = keptKicks[(count - 1 - slot) % max]!;
        const age = time - hits.times[hit]!;
        const amp = strength * hits.strengths[hit]!;
        rings[slot * 2] = age;
        rings[slot * 2 + 1] = amp;
        pulse = Math.max(pulse, thump * amp * Math.exp(-age / thumpDecay));
    }
    return pulse;
};

/**
 * 大屏閃拍：還亮著的幾下軍鼓各在屏上的哪、多亮（寫進 out.swellAt / out.swellAmp，最新的在前，空的亮度 0）。
 * 位置按那下鼓點在表裡的序號取（黃金分割步進，先後幾下左右錯開；拖進度也落在同一處）。
 */
export const resolveMachiScreenFlash = (hits: DrumHits | null, time: number, strength: number, out: MachiBeatFrame) => {
    out.swellAt.fill(0.5);
    out.swellAmp.fill(0);
    if (!hits || strength <= 0) return out;
    const { attack, fall, max, floor, gap } = MACHI_BEAT.screen;
    const count = pickDrumHits(hits, time, DRUM_SNARE, floor, gap, attack + fall, keptSnares);
    for (let slot = 0; slot < Math.min(count, max); slot += 1) {
        const hit = keptSnares[(count - 1 - slot) % max]!;
        out.swellAt[slot] = machiSwellPlace(hit);
        out.swellAmp[slot] = strength * hits.strengths[hit]! * machiSwell(time - hits.times[hit]!, attack, fall);
    }
    return out;
};

/** 第 index 下在屏上的位置（0..1）：黃金分割步進，先後幾下左右錯開。 */
const machiSwellPlace = (index: number) => 0.15 + 0.7 * ((index * 0.618034) % 1);

/**
 * 沒開智慧動感模式時的大屏閃拍：每小節第二、四拍（第 k 處在 (2k + 1) × period 秒）亮一處，每處相當於
 * MACHI_BEAT.steady.screen 那麼響的軍鼓；位置按 k 取，與 resolveMachiScreenFlash 一樣錯開。
 */
export const resolveMachiSteadyScreenFlash = (time: number, strength: number, out: MachiBeatFrame) => {
    out.swellAt.fill(0.5);
    out.swellAmp.fill(0);
    if (strength <= 0) return out;
    const { attack, fall, max } = MACHI_BEAT.screen;
    const { period, screen: scale } = MACHI_BEAT.steady;
    const every = period * 2;
    let slot = 0;
    for (let index = Math.floor((time - period) / every); index >= 0 && slot < max; index -= 1) {
        const age = time - (index * every + period);
        if (age >= attack + fall) break;
        out.swellAt[slot] = machiSwellPlace(index);
        out.swellAmp[slot] = strength * scale * machiSwell(age, attack, fall);
        slot += 1;
    }
    return out;
};
