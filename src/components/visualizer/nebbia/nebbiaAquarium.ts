import type { BeatFxEvent } from '../../../services/beatFx/clock';
import { NebbiaBeatCursor } from './nebbiaBeatCursor';
import type { NebbiaAquaUniforms } from './nebbiaGlUtils';
import { NebbiaJellies } from './nebbiaJellies';
import { NEBBIA_MAX_BURSTS, NEBBIA_MAX_JELLIES, type NebbiaTuning } from './types';
import { NebbiaWeedSway } from './nebbiaWeedSway';

// src/components/visualizer/nebbia/nebbiaAquarium.ts
// 窗外是水族箱時執行時每幀調的那一份：水母（nebbiaJellies.ts），和智慧動感模式「舞潮踏拍」的三項——
// 水母跟拍收縮、水草跟拍搖一下（nebbiaWeedSway.ts）、每拍從沙底冒出一排大泡、聚光燈光斑跟拍放大。走過的拍由 nebbiaBeatCursor.ts 給，拖進度不補拍；
// 拍按聽到的時刻走（getBeatFxHeard，扣掉輸出延遲），藍牙耳機上也不搶拍。
// 算好的都寫進同一份 uniform（nebbiaGlUtils.ts 的 NebbiaAquaUniforms），著色器只讀。

type Rgb = [number, number, number];

/** 跟拍時讀的：這首歌的節拍表，聽到的歌裡時刻（秒），三項各自的強度（0 是這一項不跟）。 */
export interface NebbiaAquaBeats { events: readonly BeatFxEvent[]; heard: number; jelly: number; weed: number; bubble: number; spot: number }

/** 一排泡留多久（秒）：這麼久早浮出畫面了，之後那一格可以給新的一排。 */
const BURST_LIFE = 6;
/** 聚光燈跟拍：一下滿力的拍光斑放大多少，60 毫秒放大、再 0.25 秒縮回。 */
const SPOT_GROW = 0.45, SPOT_ATTACK = 0.06, SPOT_DECAY = 0.25;

const rand = (n: number) => {
    const x = Math.sin(n * 91.7 + 47.3) * 43758.5453;
    return x - Math.floor(x);
};

export class NebbiaAquarium {
    private readonly jellies = new NebbiaJellies();
    private readonly cursor = new NebbiaBeatCursor();
    private readonly out: NebbiaAquaUniforms = {
        jelly: new Float32Array(NEBBIA_MAX_JELLIES * 4),
        jellyColor: new Float32Array(NEBBIA_MAX_JELLIES * 4),
        count: 0,
        bubbles: 0,
        sway: new Float32Array(4),
        weedIdle: 1,
        bursts: new Float32Array(NEBBIA_MAX_BURSTS * 4),
        burstCount: 0,
        beatRows: 0,
        spotScale: 1,
    };
    /** 聚光燈跟拍：這一下放大到多少、從多少開始放大、過了幾秒。 */
    private spotKick = 0;
    private spotFrom = 0;
    private spotAge = 10;
    private readonly weed = new NebbiaWeedSway();
    /** 下一排泡寫進哪一格（環形）。 */
    private nextBurst = 0;

    setPalette(la: Rgb, lb: Rgb, lc: Rgb) {
        this.jellies.setPalette(la, lb, lc);
    }

    /**
     * 走一幀：dt 是窗外時鐘走的秒數（暫停時 0），time 是窗外時鐘，aspect 是畫面寬高比；
     * beats 為 null 時不跟拍。返回這一幀給著色器的水族箱 uniform（同一個物件，每幀改寫）。
     */
    step(dt: number, time: number, aspect: number, tuning: NebbiaTuning, beats: NebbiaAquaBeats | null): NebbiaAquaUniforms {
        const { out } = this;
        const hits = this.cursor.step(beats?.events ?? null, beats?.heard ?? 0);
        this.jellies.step(out, dt, time, aspect, tuning, hits, beats?.jelly ?? 0);
        out.bubbles = tuning.bubbles;
        const { sway, bursts } = out;
        for (const hit of hits) {
            const weed = beats?.weed ?? 0, bubble = beats?.bubble ?? 0;
            // 水草：左右交替推一下，小節第一拍推得更大
            if (weed > 0) this.weed.kick(hit.gain * weed * (hit.down ? 1 : 0.7));
            // 聚光燈：光斑放大一下，從還沒縮回的大小接著放大
            const spot = beats?.spot ?? 0;
            if (spot > 0) {
                this.spotFrom = this.spotLevel();
                this.spotKick = Math.max(this.spotFrom, Math.min(1.5, hit.gain * spot * (hit.down ? 1 : 0.7)));
                this.spotAge = 0;
            }
            // 大泡：每拍一排，小節第一拍大一些；位置每拍不同，只由拍的序號決定
            if (bubble > 0) {
                const o = this.nextBurst * 4;
                bursts[o] = 0.17 + rand(hit.index) * Math.max(0, aspect - 0.34);
                bursts[o + 1] = time;
                bursts[o + 2] = Math.min(1, hit.gain * bubble * (hit.down ? 1 : 0.75));
                bursts[o + 3] = rand(hit.index * 3.3 + 1) * 100;
                this.nextBurst = (this.nextBurst + 1) % NEBBIA_MAX_BURSTS;
            }
        }
        out.beatRows = beats && beats.bubble > 0 ? 1 : 0;
        this.spotAge += dt;
        out.spotScale = 1 + SPOT_GROW * this.spotLevel();
        this.weed.step(dt, sway);
        // 舞潮踏拍的水草一項開著：水草自己的擺動按 0.6 秒的時間常數收掉（0.6 秒剩約 1/3，2 秒左右收乾淨），只跟拍走；關掉時同樣慢慢擺回來
        const idle = beats && beats.weed > 0 ? 0 : 1;
        out.weedIdle += (idle - out.weedIdle) * (1 - Math.exp(-dt / 0.6));
        // 著色器只看前 burstCount 排：把早浮出去的排除掉（時鐘迴繞、換歌歸零時冒出時刻在將來的也丟）
        let n = 0;
        for (let i = 0; i < NEBBIA_MAX_BURSTS; i += 1) {
            const age = time - bursts[i * 4 + 1];
            if (bursts[i * 4 + 2] > 0 && age >= 0 && age < BURST_LIFE) n = i + 1;
            else bursts[i * 4 + 2] = 0;
        }
        out.burstCount = n;
        return out;
    }

    private spotLevel() {
        const a = this.spotAge;
        return a < SPOT_ATTACK ? this.spotFrom + (this.spotKick - this.spotFrom) * a / SPOT_ATTACK : this.spotKick * Math.exp(-(a - SPOT_ATTACK) / SPOT_DECAY);
    }
}
