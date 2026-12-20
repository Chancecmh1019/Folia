import type { NebbiaGlassMotion } from './nebbiaDrops';
import { NebbiaDrumBumps } from './nebbiaDrumBumps';
import { getDrumHits } from '../../../services/analysis/drumHits';
import { getVocalEnvelope, type VocalEnvelope } from '../../../services/analysis/vocalEnvelope';
import { BEAT_EFFECT_IDS, beatEffectPartId } from '../../../services/beatFx/beatEffects';
import { getBeatEffectStrength, getBeatFxHeard, isBeatEffectPlaying } from '../../../services/beatFx/beatFxLive';

// src/components/visualizer/nebbia/nebbiaDrizzleRide.ts
// 智慧動感模式「疏雨輕車」每幀讀的那一份（從 createNebbiaRuntime.ts 拆出）：開著時車跟底鼓顛、雨跟人聲軌，
// 雨點、顛簸各一條強度；關著時兩樣都按 1，雨走頻段、車隨機顛。

const DRIZZLE_RIDE = BEAT_EFFECT_IDS.nebbiaDrizzleRide;
const DRIZZLE_RIDE_RAIN = beatEffectPartId(DRIZZLE_RIDE, 'rain');
const DRIZZLE_RIDE_BUMP = beatEffectPartId(DRIZZLE_RIDE, 'bump');

export class NebbiaDrizzleRide {
    private readonly drumBumps = new NebbiaDrumBumps();
    /** 雨點正在跟的人聲軌包絡，沒有時 null、退回頻段。 */
    env: VocalEnvelope | null = null;
    /** 雨點強度：乘小雨點密度和大雨點大小。 */
    rain = 1;

    /**
     * 開一幀的玻璃運動並讀這一幀的效果：這首有鼓點就由底鼓顛（沒鼓、沒分析完的照舊隨機顛），強度乘顛簸幅度
     * `bump`；`env`、`rain` 隨後讀。`bumps` 為 false（水族箱裡車不顛）時只讀雨點那份。
     */
    step(motion: NebbiaGlassMotion, now: number, T: number, frozen: boolean, bump: number, bumps = true) {
        const on = isBeatEffectPlaying(DRIZZLE_RIDE);
        const key = on ? getBeatFxHeard().key : null;
        const drums = on && bumps ? getDrumHits(key) : null;
        motion.beginFrame(now, frozen, bumps && !drums);
        if (drums && !frozen) {
            const jolt = this.drumBumps.step(drums, key, T);
            const strength = getBeatEffectStrength(DRIZZLE_RIDE_BUMP);
            if (jolt > 0 && strength > 0 && bump > 0) motion.trigger(now, jolt * strength);
        } else if (!drums) {
            this.drumBumps.reset();
        }
        // 拉到 0 就是沒有雨（還沒分析完、走頻段時也一樣）
        this.rain = on ? getBeatEffectStrength(DRIZZLE_RIDE_RAIN) : 1;
        this.env = on ? getVocalEnvelope(key) : null;
    }
}
