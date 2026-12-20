import { DRUM_KICK, type DrumHits } from '../../../services/analysis/drumHits';

// src/components/visualizer/nebbia/nebbiaDrumBumps.ts
// 疏雨輕車的鼓點顛簸：車壓過底鼓顛一下，代替隨機顛簸。只看底鼓（軍鼓、鑔片一顛就太碎），
// 力度不到 MIN_STRENGTH 的不顛，兩次至少隔 MIN_GAP 秒；幅度隨鼓點力度。
// 只在播放時間往前走一小段時觸發這段裡的鼓點；拖進度、暫停後跳回、換歌都只把游標挪過去，不補顛。

const MIN_STRENGTH = 0.35;
const MIN_GAP = 0.3;
/** 一幀裡時間往前走超過這麼多秒就當作跳了進度。 */
const MAX_STEP = 0.5;

export class NebbiaDrumBumps {
    private list: DrumHits | null = null;
    private key: string | null = null;
    private next = 0;
    private lastT = -Infinity;
    private lastBump = -Infinity;

    /**
     * 走到 `T`（歌裡的秒），返回這一段裡要顛的幅度（0 = 不顛，取這一段裡最響的一下）。
     * `hits` 是這首歌的鼓點（還在分離時帶 `until`）。
     */
    step(hits: DrumHits, key: string | null, T: number): number {
        // 邊分離邊出的鼓點每秒換一份新的表：時間不變，游標按時間重新找
        if (hits !== this.list || key !== this.key) {
            this.list = hits;
            this.key = key;
            this.seek(T);
            return 0;
        }
        if (T < this.lastT || T - this.lastT > MAX_STEP) {
            this.seek(T);
            return 0;
        }
        let amount = 0;
        const { times, strengths, kinds } = hits;
        for (; this.next < times.length && times[this.next] <= T; this.next += 1) {
            const at = times[this.next];
            if (kinds[this.next] !== DRUM_KICK || strengths[this.next] < MIN_STRENGTH || at - this.lastBump < MIN_GAP) continue;
            this.lastBump = at;
            amount = Math.max(amount, 0.3 + 0.7 * strengths[this.next]);
        }
        this.lastT = T;
        return amount;
    }

    /** 不在跟鼓點（沒開、沒鼓點）：下次有了從那時起算。 */
    reset() {
        this.list = null;
        this.key = null;
    }

    private seek(T: number) {
        const times = this.list?.times;
        let lo = 0, hi = times?.length ?? 0;
        while (lo < hi) { const m = (lo + hi) >> 1; if (times![m] <= T) lo = m + 1; else hi = m; }
        this.next = lo;
        this.lastT = T;
        this.lastBump = -Infinity;
    }
}
