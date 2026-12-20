// src/components/visualizer/nebbia/nebbiaWeedSway.ts
// 舞潮踏拍的水草一項（nebbiaAquarium.ts 每幀調）：水草梢的橫向偏移是一個欠阻尼的彈簧，每拍推一下（左右交替），
// 搖過去再彈回來、慢慢停。每拍直接換成新的擺動速度，不和上一下疊加（反著疊會互相抵掉、那一拍看不出），位置照舊連續，不會跳。著色器從根到梢按高度取彈簧前 0–0.15 秒的位置，
// 梢比根晚到，看起來是一道從根往上傳的波；所以這裡留著最近 0.15 秒每 1/120 秒的位置。

/** 彈簧：約每秒擺 2 下，阻尼比 0.3。 */
const OMEGA = 2 * Math.PI * 2;
const DAMP = 2 * 0.3 * OMEGA;
/** 推一下給的速度：一下滿力的推，最大偏到約 ±1。 */
const KICK_V = OMEGA * 1.25;
const STEP = 1 / 120;
/** 歷史：著色器取現在、0.05、0.1、0.15 秒前（每隔 SPACING 步）。 */
const SPACING = 6;
const HISTORY = SPACING * 3 + 1;

export class NebbiaWeedSway {
    private x = 0;
    private v = 0;
    private side = 1;
    private carry = 0;
    private readonly history = new Float32Array(HISTORY);
    private head = 0;

    /** 推一下：amount 是這一拍的力度乘強度（0..2）。 */
    kick(amount: number) {
        this.side = -this.side;
        this.v = this.side * amount * KICK_V;
    }

    /** 走 dt 秒（暫停時 0），把現在、0.05、0.1、0.15 秒前的位置寫進 out。 */
    step(dt: number, out: Float32Array) {
        this.carry += Math.min(dt, 0.1);
        while (this.carry >= STEP) {
            this.carry -= STEP;
            this.v += (-OMEGA * OMEGA * this.x - DAMP * this.v) * STEP;
            this.x += this.v * STEP;
            this.head = (this.head + 1) % HISTORY;
            this.history[this.head] = this.x;
        }
        for (let k = 0; k < 4; k += 1) out[k] = this.history[(this.head - k * SPACING + HISTORY * 2) % HISTORY];
    }
}
