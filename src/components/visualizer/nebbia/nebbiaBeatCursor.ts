import type { BeatFxEvent } from '../../../services/beatFx/clock';

// src/components/visualizer/nebbia/nebbiaBeatCursor.ts
// 舞潮踏拍的節拍游標（nebbiaAquarium.ts 每幀調）：返回這一幀走過的拍。節拍表換了、拖了進度只把游標挪到當前時刻，不補拍；
// 沒有節拍的小節（rhythmic 為 false）不算。

/** 一拍：在節拍表裡的序號（每拍不同的偽隨機用）、力度（按 accent，最低 0.35）、是不是小節第一拍。 */
export interface NebbiaBeatHit { index: number; gain: number; down: boolean }

/** 一幀裡歌的時間往前走超過這麼多秒就當作跳了進度。 */
const MAX_STEP = 0.5;

export class NebbiaBeatCursor {
    private events: readonly BeatFxEvent[] | null = null;
    private cursor = 0;
    private lastT = -Infinity;
    /** 這一幀走過的拍（每幀清空重用）。 */
    private readonly hits: NebbiaBeatHit[] = [];

    /** 走到歌裡的 T 秒；events 為 null（不跟拍）時忘掉游標，返回空。 */
    step(events: readonly BeatFxEvent[] | null, T: number): readonly NebbiaBeatHit[] {
        const { hits } = this;
        hits.length = 0;
        if (!events) {
            this.events = null;
            return hits;
        }
        const jumped = events !== this.events || T < this.lastT || T - this.lastT > MAX_STEP;
        this.lastT = T;
        if (jumped) {
            this.events = events;
            let lo = 0, hi = events.length;
            while (lo < hi) { const m = (lo + hi) >> 1; if (events[m].t <= T) lo = m + 1; else hi = m; }
            this.cursor = lo;
            return hits;
        }
        for (; this.cursor < events.length && events[this.cursor].t <= T; this.cursor += 1) {
            const e = events[this.cursor];
            if (e.rhythmic === false) continue;
            hits.push({ index: this.cursor, gain: Math.max(0.35, e.impact ?? 1), down: e.kind === 'downbeat' });
        }
        return hits;
    }
}
