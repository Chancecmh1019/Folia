import { resolveBeatFxAccentGain, type BeatFxEvent } from '../../../services/beatFx/clock';
import {
    METAPHOR_COLLISION_APPROACH,
    METAPHOR_COLLISION_LIFE,
    METAPHOR_SHAPE_RING,
    putMetaphorShape,
    type MetaphorCollision,
} from './metaphorShapes';

// src/components/visualizer/metaphor/metaphorBeatFx.ts
// 智慧動感模式的「湮滅對撞」：對撞跟著節拍表走。
// - 對撞的時刻挪到拍上：附近有小節第一拍就挪到那一拍，沒有就挪到最近的一拍，都夠不著的不動。兩顆墨球是提前出發的
//   （METAPHOR_COLLISION_APPROACH），所以是正好在拍上撞，不是聽到拍才動。
// - 平常的每一拍，離它最近的那個對撞點放出一圈小的衝擊環；拍越重環越大，沒有節奏的小節不放。
// 都是純函式：只看節拍表和播放時間，拖進度、暫停、匯出都對。節拍表沒裝好、效果關著時呼叫方不走這裡，畫面和原來逐畫素一樣。

/** 離小節第一拍多近才挪過去（秒）。 */
const SNAP_DOWNBEAT = 0.9;
/** 離普通的一拍多近才挪過去（秒）。 */
const SNAP_BEAT = 0.3;
/** 兩次對撞挪完以後至少隔這麼久，不然後一次不挪。 */
const SNAP_APART = 0.4;
/** 一圈拍上的小環活多久。整體要慢：比一拍長得多，畫面上同時有三四圈。 */
const RING_LIFE = 2.2;
/** 強度拉滿時最多按幾倍算。 */
const STRENGTH_MAX = 2;

/** 第一個時刻不早於 time 的拍在第幾個。 */
const firstAtOrAfter = (events: readonly BeatFxEvent[], time: number): number => {
    let low = 0;
    let high = events.length;
    while (low < high) {
        const mid = (low + high) >> 1;
        if (events[mid].t < time) low = mid + 1;
        else high = mid;
    }
    return low;
};

/** time 附近 reach 秒以內最近的一拍（只要 downbeat 時只看小節第一拍），沒有就是 null。沒有節奏的小節裡的拍不算。 */
const nearestBeat = (events: readonly BeatFxEvent[], time: number, reach: number, downbeat: boolean): number | null => {
    let best: number | null = null;
    for (let index = firstAtOrAfter(events, time - reach); index < events.length && events[index].t <= time + reach; index += 1) {
        const event = events[index];
        if (event.rhythmic === false || (downbeat && event.kind !== 'downbeat')) continue;
        if (best === null || Math.abs(event.t - time) < Math.abs(best - time)) best = event.t;
    }
    return best;
};

/**
 * 把一個 cue 的對撞挪到拍上，返回新的一組（挪不動的原樣）。earliest 是最早能撞的時刻（cue 開始的時刻：不挪到上一句裡去）。
 * 時間都是歌裡的秒：迴圈的 cue（時間會折回去）不要調這個。
 */
export const snapMetaphorCollisions = (
    collisions: readonly MetaphorCollision[], events: readonly BeatFxEvent[], earliest = Number.NEGATIVE_INFINITY,
): MetaphorCollision[] => {
    if (events.length === 0) return [...collisions];
    const taken: number[] = [];
    return collisions.map((hit) => {
        const free = (time: number | null): time is number => time !== null && time >= earliest && taken.every(other => Math.abs(other - time) >= SNAP_APART);
        const bar = nearestBeat(events, hit.time, SNAP_DOWNBEAT, true);
        const beat = nearestBeat(events, hit.time, SNAP_BEAT, false);
        const time = free(bar) ? bar : free(beat) ? beat : hit.time;
        taken.push(time);
        return time === hit.time ? hit : { ...hit, time };
    });
};

/**
 * 接著 offset 把拍上的小環在 time 這一刻的樣子寫進例項資料，返回寫到第幾個。
 * time 是歌裡的秒；shift 是 cue 裡的時間減去歌裡的秒（迴圈的 cue 不是 0）；strength 是這個效果的強度（0..2，1 是調好的樣子）。
 */
export const writeMetaphorBeatRings = (
    collisions: readonly MetaphorCollision[], events: readonly BeatFxEvent[], time: number, shift: number,
    strength: number, trackScale: number, out: Float32Array, offset: number,
): number => {
    let count = offset;
    if (collisions.length === 0 || strength <= 0) return count;
    const scale = Math.min(STRENGTH_MAX, strength);
    for (let index = firstAtOrAfter(events, time - RING_LIFE); index < events.length && events[index].t <= time; index += 1) {
        const event = events[index];
        const gain = resolveBeatFxAccentGain(event, trackScale);
        if (gain <= 0) continue;
        // 這一拍歸哪個對撞點：墨球正飛過去的，或者剛撞完碎片還沒散的，挑時刻最近的
        const at = event.t + shift;
        let site: MetaphorCollision | null = null;
        for (const hit of collisions) {
            const since = at - hit.time;
            if (since < -METAPHOR_COLLISION_APPROACH || since >= METAPHOR_COLLISION_LIFE) continue;
            if (!site || Math.abs(since) < Math.abs(at - site.time)) site = hit;
        }
        // 正好是撞上的那一拍：那一下自己有一圈大的
        if (!site || Math.abs(at - site.time) < 0.05) continue;
        const age = time - event.t;
        const fade = 1 - age / RING_LIFE;
        const reach = (event.kind === 'downbeat' ? 1.5 : 1) * (0.5 + 0.9 * gain) * scale;
        const radius = site.unit * (0.16 + reach * (1 - Math.exp(-age * 1.1)));
        // 剛放出來的一小會兒是墨線，之後只剩越來越淡的網點
        count = putMetaphorShape(out, count, METAPHOR_SHAPE_RING, site.x, site.y, radius, radius, 0, age < 0.25 ? 1 : 0, fade, 0);
    }
    return count;
};
