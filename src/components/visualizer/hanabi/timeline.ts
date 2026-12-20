// Copyright (c) 2026 chthollyphile
// src/components/visualizer/hanabi/timeline.ts
// 一個場景單元的時間安排（純資料）：每個鏡頭的文字入場 / 退場、升空尾跡、世界上升 rise(t)、世界旋轉 spin(t) 與鏡頭內運鏡。
// 全部只由 t 決定（docs/HANABI.md「上升」）。

export interface TimelineShot {
    startTime: number;
    endTime: number;
    /** 第一個字被唱到 / 最後一個字唱完的時刻；間奏為 null。 */
    firstSung: number | null;
    lastSungEnd: number | null;
    isBridge: boolean;
    camera: { rise: number; push: number; roll: number; punch: number };
}

export interface ShotTiming {
    start: number;
    end: number;
    /** 鏡頭容器在世界裡的高度偏移（畫素，向上為負）。 */
    worldY: number;
    /** 升空尾跡出發、文字入場（= 尾跡到達、主煙花開花）、文字退場。 */
    launchAt: number;
    enterAt: number;
    exitAt: number;
    exitDuration: number;
    /** 入場震動的時刻。 */
    punchAt: number;
    /** 進入這個鏡頭的上升視窗（第一個鏡頭為 null）。 */
    riseIn: { from: number; to: number } | null;
    /** 鏡頭內勻速上漂的速度（畫素 / 秒）。 */
    drift: number;
    /** 鏡頭中點時世界轉過的角度（弧度，累積）；鏡頭自己反向轉回這個角度，所以鏡頭中點時字是正的。 */
    spin: number;
    /** 鏡頭內世界一直慢慢轉的角速度（弧度 / 秒，帶方向）。 */
    spinDrift: number;
}

export interface CameraOffset {
    scale: number;
    rotation: number;
    dx: number;
    dy: number;
}

export interface Timeline {
    shots: ShotTiming[];
    /** 世界容器的 y（畫素）：鏡頭 i 定格時約等於 -worldY_i，鏡頭內緩慢變大（攝影機上漂）。 */
    rise: (time: number) => number;
    /**
     * 世界繞畫面中心轉過的角度（弧度），貫穿整個單元一直在轉：鏡頭內按 spinDrift 勻速慢轉，鏡頭邊界的上升窗口裡
     * 角速度沿一個圓頂的鼓包加速再減速，跟著上升甩過一個大角度；位置、角速度、角加速度處處連續。
     * 同一方向時角速度處處不為 0；換向時慢轉的方向在窗口裡平滑換過去，只在一瞬間過零，沒有停住的階段。
     */
    spin: (time: number) => number;
    /** time 時刻所在的鏡頭（最後一個已經開始的；開始之前為 0）。 */
    shotAt: (time: number) => number;
    /** 鏡頭內的推近、擺動與入場震動（繞畫面中心）。 */
    camera: (time: number) => CameraOffset;
}

/** 邊界前後上升的時長上限（秒）。 */
export const RISE_BEFORE = 0.6;
export const RISE_AFTER = 0.6;
/** 升空尾跡飛行時長。 */
export const LAUNCH_DURATION = 0.45;
/** 文字入場比第一個字被唱到提前多少秒。 */
export const ENTER_LEAD = 0.4;
/** 鏡頭內上漂：每秒約 3% 畫面高度，整個鏡頭最多 15%。 */
const DRIFT_PER_SECOND = 0.03;
const DRIFT_MAX = 0.15;
/** 鏡頭之間的快轉、上升的緩急：速度曲線是 (1 − u²)^n 的圓頂鼓包，n 越大兩頭越緩、中間甩得越快。 */
const SWING_SHARPNESS = 4;
/** 入場震動起勢的時長（秒）：幾幀之內震起來，不在一幀裡跳。 */
const PUNCH_ATTACK = 0.05;

/** 鏡頭內一直在轉的角速度上限（弧度 / 秒，約 11°/秒）與一個鏡頭裡慢轉最多轉過的角度（約 49°）。 */
const SPIN_CRUISE = 0.2;
const SPIN_CRUISE_TOTAL = 0.85;
/** 邊界快轉在慢轉之外再轉過的角度：0.6–1.4 弧度（約 34°–80°）。 */
const SPIN_SWING_MIN = 0.6;
const SPIN_SWING_RANGE = 0.8;
/** 每個邊界換向的機率。反著轉時每個邊界一半機率轉回來，單元最後一個鏡頭一定轉回起轉的方向。 */
const SPIN_FLIP = 0.2;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const smooth = (value: number) => {
    const t = clamp(value, 0, 1);
    return t * t * (3 - 2 * t);
};
/**
 * 七次 smootherstep：兩端速度、加速度、加加速度都為 0，速度曲線是一個圓頂的鼓包（140·t³(1 − t)³），中間沒有折點。
 * 拿它在兩段運動之間過渡，接縫處位置、速度、加速度都連續；easeInOutCubic 與三次貝塞爾緩動都做不到這一點
 * （前者中點處加速度從 +12 跳到 −12，後者兩端加速度不為 0）。
 */
export const easeSeptic = (value: number) => {
    const t = clamp(value, 0, 1);
    return t ** 4 * (35 + t * (-84 + t * (70 - 20 * t)));
};
/** easeSeptic 從 0 積到 t（t ∈ [0, 1]），積到 1 是 1/2。 */
const easeSepticIntegral = (t: number) => t ** 5 * (7 + t * (-14 + t * (10 - 2.5 * t)));

const binomial = (n: number, k: number) => {
    let result = 1;
    for (let i = 1; i <= k; i += 1) result = (result * (n - k + i)) / i;
    return result;
};
/** (1 − u²)^n 的原函式：Σ C(n, k)(−1)^k u^(2k+1) / (2k + 1)。 */
const SWING_TERMS = Array.from({ length: SWING_SHARPNESS + 1 }, (_, k) => (binomial(SWING_SHARPNESS, k) * (-1) ** k) / (2 * k + 1));
const swingPrimitive = (u: number) => {
    const u2 = u * u;
    let power = u;
    let sum = 0;
    for (const term of SWING_TERMS) {
        sum += term * power;
        power *= u2;
    }
    return sum;
};
const SWING_HALF = swingPrimitive(1);
/**
 * 鏡頭之間的過渡緩動：速度是 (1 − u²)^SWING_SHARPNESS 的圓頂鼓包——起步與落定又緩又穩（兩端速度、加速度都為 0），
 * 中間一下甩過去，像 MG 里拉滿影響度的緩入緩出，但接縫處不會頓一下。
 */
export const easeSwing = (value: number) => 0.5 + swingPrimitive(2 * clamp(value, 0, 1) - 1) / (2 * SWING_HALF);

/**
 * 一個單元的世界旋轉安排：每個鏡頭中點時轉到的角度（第一個為 0）與鏡頭內慢轉的角速度，都乘 amount（tuning.spin）。
 * 鏡頭內一直按 SPIN_CRUISE 慢轉（鏡頭越長越慢，一個鏡頭最多轉 SPIN_CRUISE_TOTAL）；相鄰兩個中點之間的角度差
 * = 兩邊各半個鏡頭的慢轉 + 邊界快轉再甩過去的 SPIN_SWING。從 direction 起轉，偶爾換向，單元結束前一定轉回來，
 * 所以段落之間接上的總是同一個方向。
 */
export const planSpin = (durations: readonly number[], options: { amount: number; direction: number; random: () => number }) => {
    const angles: number[] = [];
    const drift: number[] = [];
    let direction = options.direction;
    durations.forEach((duration, index) => {
        if (index > 0) {
            const last = index === durations.length - 1;
            const roll = options.random();
            const reversed = direction !== options.direction;
            if (reversed ? last || roll < 0.5 : !last && roll < SPIN_FLIP) direction = -direction;
        }
        const cruise = direction * options.amount * Math.min(SPIN_CRUISE, SPIN_CRUISE_TOTAL / Math.max(duration, 0.5));
        drift.push(cruise);
        if (index === 0) {
            angles.push(0);
            return;
        }
        const swing = direction * options.amount * (SPIN_SWING_MIN + SPIN_SWING_RANGE * options.random());
        angles.push(angles[index - 1]! + (drift[index - 1]! * durations[index - 1]! + cruise * duration) / 2 + swing);
    });
    return { angles, drift };
};

export const buildTimeline = (shots: readonly TimelineShot[], options: {
    unitStart: number;
    unitEnd: number;
    height: number;
    /** tuning.riseSpeed。 */
    riseSpeed: number;
    /** 震動 / 擺動幅度倍率（主題的動畫強度）。 */
    motion: number;
    /** 段落出場轉場開始的時刻（最後一個鏡頭的字在這之後退場）；沒有轉場時字留到單元結束。 */
    exitStart?: number | null;
    /** 各鏡頭中點時世界轉過的角度（弧度，累積，第一個為 0）；不給不轉。 */
    spinAngles?: readonly number[];
    /** 各鏡頭內慢轉的角速度（弧度 / 秒，帶方向）；不給為 0。 */
    spinDrift?: readonly number[];
}): Timeline => {
    const { height, riseSpeed, motion } = options;
    const count = shots.length;
    const durationOf = (index: number) => Math.max(shots[index]!.endTime - shots[index]!.startTime, 0.05);
    // 邊界 i（鏡頭 i-1 → i）的上升視窗：前後各不超過 0.6 秒，也不吃掉兩邊鏡頭太多。
    const before = shots.map((_, index) => (index === 0 ? 0 : Math.min(RISE_BEFORE, 0.45 * durationOf(index - 1))));
    const after = shots.map((_, index) => (index === 0 ? 0 : Math.min(RISE_AFTER, 0.35 * durationOf(index))));

    const timings: ShotTiming[] = [];
    let worldY = 0;
    shots.forEach((shot, index) => {
        if (index > 0) worldY -= clamp(shot.camera.rise, 0, 1.2) * riseSpeed * height;
        const boundary = shot.startTime;
        const sung = shot.firstSung ?? boundary;
        let enterAt = shot.isBridge ? boundary : Math.min(boundary, sung) - ENTER_LEAD;
        if (index > 0) enterAt = Math.max(enterAt, boundary - before[index]!, timings[index - 1]!.enterAt + 0.1);
        const duration = durationOf(index);
        timings.push({
            start: shot.startTime,
            end: shot.endTime,
            worldY,
            launchAt: enterAt - LAUNCH_DURATION,
            enterAt,
            exitAt: 0,
            exitDuration: 0,
            punchAt: enterAt + 0.08,
            riseIn: index === 0 ? null : { from: boundary - before[index]!, to: boundary + after[index]! },
            drift: riseSpeed * height * Math.min(DRIFT_PER_SECOND, DRIFT_MAX / duration),
            spin: options.spinAngles?.[index] ?? 0,
            spinDrift: options.spinDrift?.[index] ?? 0,
        });
    });

    // 退場：在下一個邊界的上升裡（最後一個唱完之後、邊界前 0.15 秒之前開始），最後一個鏡頭在單元末尾。
    timings.forEach((timing, index) => {
        const shot = shots[index]!;
        const sungEnd = shot.lastSungEnd ?? timing.end;
        let exitAt: number;
        let exitDuration: number;
        if (index < count - 1) {
            const boundary = timing.end;
            exitAt = clamp(sungEnd, boundary - before[index + 1]!, boundary - 0.15);
            exitDuration = clamp(boundary + after[index + 1]! - exitAt, 0.35, 0.9);
        } else if (options.exitStart != null) {
            exitAt = Math.min(Math.max(sungEnd, options.exitStart), options.unitEnd - 0.2);
            exitDuration = clamp(options.unitEnd - exitAt, 0.25, 0.7);
        } else {
            // 沒有出場轉場（全曲最後一段、段內接別的包的鏡頭、縮圖）：字留到單元結束，交給核心或片尾卡收。
            exitAt = options.unitEnd;
            exitDuration = 0.5;
        }
        timing.exitAt = Math.max(exitAt, timing.enterAt + 0.3);
        timing.exitDuration = exitDuration;
    });

    const shotAt = (time: number) => {
        let found = 0;
        for (let index = 0; index < count; index += 1) if (timings[index]!.start <= time) found = index;
        return found;
    };

    /**
     * 按鏡頭取值：上升窗口裡用 easeSwing 在兩個鏡頭之間過渡，其餘時間取所在鏡頭的值。
     * 兩邊的值在窗口裡都按各自的規律接著走（不在邊界處鉗住），接縫兩端的速度、加速度就都是鏡頭裡的。
     */
    const blended = (time: number, value: (index: number, time: number) => number) => {
        for (let index = 1; index < count; index += 1) {
            const window = timings[index]!.riseIn!;
            if (time >= window.from && time <= window.to) {
                const k = easeSwing((time - window.from) / Math.max(window.to - window.from, 1e-3));
                return value(index - 1, time) + (value(index, time) - value(index - 1, time)) * k;
            }
        }
        return value(shotAt(time), time);
    };

    const target = (index: number, time: number) => {
        const timing = timings[index]!;
        return -timing.worldY + timing.drift * (time - (timing.start + timing.end) / 2);
    };

    const rise = (time: number) => (count === 0 ? 0 : blended(time, target));

    // 旋轉按角速度來設計：鏡頭內按 spinDrift 勻速慢轉；每個邊界的上升窗口裡，慢轉的角速度用 easeSeptic 換成下一個鏡頭的，
    // 同時跟上升一起按 easeSwing 把這一步剩下的角度甩過去（世界邊升邊轉）。兩條曲線兩端速度、加速度都是 0，
    // 所以慢轉與快轉之間沒有「一腳油門、一腳剎車」；甩的角度按兩個鏡頭中點的角度解出來，鏡頭中點時正好轉到它自己的角度。
    const mids = timings.map(timing => (timing.start + timing.end) / 2);
    const spinSteps = timings.map((timing, index) => {
        if (index === 0) return null;
        const previous = timings[index - 1]!;
        const window = timing.riseIn!;
        const ramp = Math.max(window.to - window.from, 1e-3);
        const from = mids[index - 1]!;
        /** 慢轉部分從上一個鏡頭中點積到 time。 */
        const drift = (time: number) => {
            const x = (time - window.from) / ramp;
            const switched = x <= 0 ? 0 : x >= 1 ? ramp / 2 + (time - window.to) : ramp * easeSepticIntegral(x);
            return previous.spinDrift * (time - from) + (timing.spinDrift - previous.spinDrift) * switched;
        };
        const swing = timing.spin - previous.spin - drift(mids[index]!);
        return (time: number) => previous.spin + drift(time) + swing * easeSwing((time - window.from) / ramp);
    });
    const spin = (time: number) => {
        if (count === 0) return 0;
        if (time <= mids[0]!) return timings[0]!.spin + timings[0]!.spinDrift * (time - mids[0]!);
        for (let index = 1; index < count; index += 1) {
            if (time < mids[index]!) return spinSteps[index]!(time);
        }
        const last = timings[count - 1]!;
        return last.spin + last.spinDrift * (time - mids[count - 1]!);
    };

    const pushOf = (index: number, time: number) => {
        const timing = timings[index]!;
        return 1 + shots[index]!.camera.push * smooth((time - timing.start) / Math.max(timing.end - timing.start, 0.05));
    };
    const rollOf = (index: number, time: number) => {
        const timing = timings[index]!;
        return shots[index]!.camera.roll * motion * Math.sin((time - timing.start) * 0.9 + index * 1.3);
    };

    const camera = (time: number): CameraOffset => {
        if (count === 0) return { scale: 1, rotation: 0, dx: 0, dy: 0 };
        let scale = blended(time, pushOf);
        const rotation = blended(time, rollOf);
        let dx = 0;
        let dy = 0;
        for (let index = 0; index < count; index += 1) {
            const age = time - timings[index]!.punchAt;
            const punch = shots[index]!.camera.punch;
            if (age < 0 || age > 0.9 || punch <= 0 || shots[index]!.isBridge) continue;
            const amp = punch * motion * Math.exp(-age / 0.16) * smooth(age / PUNCH_ATTACK);
            dx += amp * 0.012 * height * Math.sin(age * 70 + index);
            dy += amp * 0.016 * height * Math.cos(age * 55 + index * 2);
            scale *= 1 + amp * 0.03;
        }
        return { scale, rotation, dx, dy };
    };

    return { shots: timings, rise, spin, shotAt, camera };
};
