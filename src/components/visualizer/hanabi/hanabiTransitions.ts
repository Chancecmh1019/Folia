// Copyright (c) 2026 chthollyphile
// src/components/visualizer/hanabi/hanabiTransitions.ts
// 花火的段落轉場（取自 lumisynth 花火包的 transitions）：上升 ascend、閃白 flash、開花 bloom。
// lumisynth 裡這一幀由核心套在單元容器上，folia 沒有核心，由執行時按同樣的規則套（hanabiSceneFrames.ts）：
//   - 出場：transitionOut 窗口裡對舊段落的容器套 resolveFrame('exit', 進度)；
//   - 進場：邊界之後 enterDuration 秒裡對新段落的容器套 resolveFrame('enter', 進度)，同時與還在出場的舊段落交叉漸變
//     （舊段落的出場進度接著走過 1：上升按邊界上的速度繼續滑走、轉走，閃白 / 開花停在終點幀）。
// 上升是這個模式的招牌：攝影機繼續往上走，舊畫面向下滑走並模糊，新畫面從上方落進來，與段內鏡頭之間的上升連成一片。
// 三種轉場都帶一點繞畫面中心的旋轉（舊畫面轉出去、新畫面從反方向轉回正），與段內鏡頭之間的大角度旋轉接上。

import { easeSeptic } from './timeline';

export const HANABI_TRANSITION_KINDS =['ascend', 'flash', 'bloom'] as const;
export type HanabiTransitionKind = typeof HANABI_TRANSITION_KINDS[number];

export interface HanabiTransitionFrame {
    alpha: number;
    scale: number;
    /** 模糊強度（邏輯畫素，Pixi BlurFilter 的 strength）。 */
    blur: number;
    /** 縱向位移（畫面高度的比例，向下為正）。 */
    y: number;
    /** 繞畫面中心的旋轉（弧度；執行時再乘 tuning.spin）。 */
    rotation: number;
}

export interface HanabiTransitionDef {
    kind: HanabiTransitionKind;
    /** 段落邊界處的時長；gap 為兩段之間的空隙（下一段開始 − 這一段最後一行唱完）。 */
    duration: (gap: number) => number;
    /** 邊界之後進入階段時長的鉗制（進入時長 = 上一段轉場視窗的長度鉗在這個區間裡）。 */
    enterClamp: [number, number];
    /** exit：0 → 1 走向邊界；enter：0 → 1 離開邊界。 */
    resolveFrame: (phase: 'enter' | 'exit', progress: number) => HanabiTransitionFrame;
}

/** 兩端速度、加速度都為 0 的緩動（與鏡頭之間慢轉換速度的是同一條）。 */
const ease = easeSeptic;
/**
 * 從靜止起步、越走越快，到 1 時正好變成勻速（速度 2、加速度 0）；超過 1 接著勻速走。
 * 上升轉場的舊畫面過了邊界還按這個速度繼續往下滑、繼續轉著淡掉，不會在邊界上一下停住。
 */
const launch = (p: number) => (p <= 0 ? 0 : p >= 1 ? 1 + 2 * (p - 1) : p * p * p * (2 - p));

const frame = (partial: Partial<HanabiTransitionFrame>): HanabiTransitionFrame => ({ alpha: 1, scale: 1, blur: 0, y: 0, rotation: 0, ...partial });

/** exit 的 progress 可以超過 1（邊界之後還在淡出的舊段落）：上升接著走，閃白 / 開花停在終點。 */
const resolveFrame = (kind: HanabiTransitionKind, phase: 'enter' | 'exit', progress: number): HanabiTransitionFrame => {
    const p = Math.max(0, phase === 'exit' ? progress : Math.min(1, progress));
    if (kind === 'ascend') {
        if (phase === 'exit') {
            const e = launch(p);
            return frame({ y: 0.32 * e, blur: 10 * Math.min(e, 1), alpha: 1 - 0.7 * ease((p - 0.5) / 0.5), rotation: 0.55 * e });
        }
        // 映象的 launch：帶著速度落進來，減速停穩。
        const k = launch(1 - p);
        return frame({ y: -0.26 * k, blur: 10 * k, alpha: 1 - 0.7 * k, rotation: -0.5 * k });
    }
    if (kind === 'flash') {
        const near = phase === 'exit' ? ease(p) : 1 - ease(p);
        return frame({ scale: 1 + 0.05 * near, blur: 9 * near * near, alpha: 1 - 0.55 * near * near, rotation: (phase === 'exit' ? 0.12 : -0.12) * near });
    }
    if (phase === 'exit') {
        const e = ease(p);
        return frame({ scale: 1 + 0.18 * e, blur: 5 * e, alpha: 1 - e, rotation: 0.3 * e });
    }
    const k = 1 - ease(p);
    return frame({ scale: 1 - 0.08 * k, blur: 4 * k, alpha: 1 - k, rotation: -0.25 * k });
};

export const HANABI_TRANSITIONS: Record<HanabiTransitionKind, HanabiTransitionDef> = Object.fromEntries(
    HANABI_TRANSITION_KINDS.map(kind => [kind, {
        kind,
        duration: (gap: number) => (kind === 'flash'
            ? Math.min(0.5, Math.max(0.28, gap > 0 ? gap * 0.4 : 0.35))
            : Math.min(1.1, Math.max(0.5, gap > 0 ? gap * 0.6 : 0.8))),
        enterClamp: kind === 'flash' ? [0.2, 0.45] : [0.4, 0.9],
        resolveFrame: (phase: 'enter' | 'exit', progress: number) => resolveFrame(kind, phase, progress),
    } satisfies HanabiTransitionDef]),
) as Record<HanabiTransitionKind, HanabiTransitionDef>;

/** 進入階段的時長：上一段 transitionOut 視窗（startTime..endTime）的長度鉗在轉場的 enterClamp 裡。 */
export const resolveHanabiEnterDuration = (kind: HanabiTransitionKind, startTime: number, endTime: number) => {
    const [min, max] = HANABI_TRANSITIONS[kind].enterClamp;
    return Math.max(min, Math.min(max, endTime - startTime));
};

/**
 * 選轉場：上升佔一半（連續升空是這個模式的主線），另一半在閃白 / 開花裡挑；不與上一次相同，按 (seed, 段落序號) 雜湊確定。
 */
export const chooseHanabiTransition = (seed: string, paragraphIndex: number, previous: HanabiTransitionKind | null): HanabiTransitionKind => {
    let hash = 0;
    for (const char of `${seed}:${paragraphIndex}:hanabi-transition`) hash = (hash * 31 + char.charCodeAt(0)) | 0;
    const roll = Math.abs(hash);
    if (previous !== 'ascend' && roll % 2 === 0) return 'ascend';
    const choices = HANABI_TRANSITION_KINDS.filter(kind => kind !== previous && kind !== 'ascend');
    return choices[(roll >> 1) % choices.length]!;
};
