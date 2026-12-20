// Copyright (c) 2026 chthollyphile
import { resolveBeatFxAccentGain, type BeatFxEvent } from '../../../services/beatFx/clock';
import { burstPreset } from './catalog';
import { createRng } from './hanabiRandom';
import type { BurstKind, BurstSpec } from './types';

// src/components/visualizer/hanabi/hanabiBeatFx.ts
// 花火在智慧動感模式裡的兩個效果（純資料與包絡運算，不碰 Pixi）：
//   隨拍開花 hanabi.beatBursts <- beat_this 的節拍表本身：每拍在夜空上半部開一朵小煙花；小節第一拍提前升空、正好在拍上
//                                 開一朵大的。重音強的拍開得更大（resolveBeatFxAccentGain），沒有節奏的小節不開。
//                                 用的是整張節拍表而不是「剛觸發的拍」：哪一拍在哪開、開多大隻由拍的時刻與種子決定，
//                                 畫面仍然只由時間決定，拖進度、暫停補幀都對，升空尾跡也能提前起飛、正好在拍上開花。
//   隨拍推鏡 hanabi.beatPulse  <- beatImpact / downbeatImpact 包絡：整個畫面每拍推近一下、左右交替輕輕一擺，
//                                 小節第一拍推得更深（resolveHanabiBeatPulse）。
// 節拍表沒裝好（isBeatFxReady 為 false）、效果關著時什麼都不做，畫面與關掉智慧動感模式時一模一樣。

/** 一拍的煙花（畫面座標按比例給，場景再換算進那時所在的鏡頭）。 */
export interface HanabiBeatShell {
    t: number;
    downbeat: boolean;
    /** 開花的位置（畫面寬 / 高的比例）。 */
    sx: number;
    sy: number;
    spec: BurstSpec;
    /** 小節第一拍從畫面底邊升空，到達時刻 = t。 */
    launch: boolean;
    seed: string;
}

/** 一拍的煙花從開花到熄滅最多多久（秒）；場景按它取時間窗。 */
export const HANABI_BEAT_SHELL_LIFE = 1.8;

const BEAT_KINDS: BurstKind[] = ['botan', 'senrin', 'strobe', 'star', 'heart', 'ring'];
const DOWNBEAT_KINDS: BurstKind[] = ['kiku', 'ring', 'willow-ring', 'crossette', 'palm'];

/**
 * 一拍的煙花；沒有節奏的小節（accent gain 為 0）返回 null。strength 是效果強度 0..2（1 是調好的樣子）：
 * 粒子數與半徑都跟著它，重音強度只改半徑。
 */
export const resolveHanabiBeatShell = (
    event: BeatFxEvent,
    seed: string,
    strength: number,
    trackScale: number,
): HanabiBeatShell | null => {
    const gain = resolveBeatFxAccentGain(event, trackScale);
    if (gain <= 0 || strength <= 0) return null;
    const key = `${seed}:beat:${Math.round(event.t * 1000)}`;
    const random = createRng(key);
    const downbeat = event.kind === 'downbeat';
    const kinds = downbeat ? DOWNBEAT_KINDS : BEAT_KINDS;
    const kind = kinds[Math.floor(random() * kinds.length)]!;
    const colors = [0, 1, 2].map(k => (k + Math.floor(random() * 5)) % 5);
    const size = (0.55 + 0.45 * gain) * (0.7 + 0.3 * strength);
    const spec: BurstSpec = downbeat
        ? { ...burstPreset(kind, colors), count: Math.round(80 * (0.5 + 0.5 * strength)), radius: 0.2 * size, duration: 1.7 }
        : { ...burstPreset(kind, colors), count: Math.round(28 * (0.5 + 0.5 * strength)), radius: 0.09 * size, duration: 1.1, trail: 0.25 };
    return {
        t: event.t,
        downbeat,
        // 小煙花散在夜空上半部與兩側，大的開在上方中間一帶；都在字底色塊後面。
        sx: downbeat ? 0.2 + random() * 0.6 : 0.06 + random() * 0.88,
        sy: downbeat ? 0.12 + random() * 0.2 : 0.07 + random() * 0.36,
        spec,
        launch: downbeat,
        seed: key,
    };
};

/** events（按時刻排好）裡第一個 t ≥ time 的下標。 */
export const firstBeatAtOrAfter = (events: readonly BeatFxEvent[], time: number) => {
    let low = 0;
    let high = events.length;
    while (low < high) {
        const middle = (low + high) >> 1;
        if (events[middle]!.t < time) low = middle + 1;
        else high = middle;
    }
    return low;
};

// ─── 隨拍推鏡 ───────────────────────────────────────────────────────────

export const HANABI_BEAT_PULSE = {
    /** 每拍推近的比例與重拍額外推近的比例（強度 1 時）。 */
    zoom: 0.035,
    downbeatZoom: 0.045,
    /** 每拍左右交替擺的角度（度，跟 beatFxLive 的 getBeatFxRotationSign 換邊）。 */
    kickDeg: 1.6,
} as const;

/**
 * 一幀的推鏡：k / d 是這個效果自己強度下的拍 / 重拍包絡（0..2）。返回整個場景層的縮放與額外旋轉（弧度）。
 */
export const resolveHanabiBeatPulse = (k: number, d: number, rotationSign: number) => ({
    scale: 1 + HANABI_BEAT_PULSE.zoom * Math.max(0, k) + HANABI_BEAT_PULSE.downbeatZoom * Math.max(0, d),
    rotation: (HANABI_BEAT_PULSE.kickDeg * Math.PI / 180) * Math.max(0, k) * rotationSign,
});

/**
 * 時鐘的包絡已經乘了「這個畫面上第一個讀節拍表的效果」的強度（beatFxLive 的 setBeatFxIntensities）；
 * 花火有兩個讀節拍表的效果，推鏡按自己的強度換算回來：除掉時鐘的強度、乘上自己的。時鐘強度為 0 時沒有包絡可用。
 */
export const rescaleBeatEnvelope = (envelope: number, clockStrength: number, ownStrength: number) => (
    clockStrength > 1e-3 ? (envelope / clockStrength) * ownStrength : 0
);
