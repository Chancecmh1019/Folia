import { clamp, smooth } from './nebbiaConstants';
import type { LaidChar, LaidLine } from './nebbiaScene';

// src/components/visualizer/nebbia/nebbiaSpot.ts
// 聚光燈：遠處樓底下兩盞（左右對稱）打向正在寫的字，強調色；這句寫完（且唱完）0.8 秒後慢慢熄滅。
// 目標點沿著字連續移動（寫第 i 個字的過程中從第 i 個字滑向第 i+1 個字），用臨界阻尼彈簧去追，速度也連續；
// 播放時間是一跳一跳更新的，用自己平滑過的時鐘。每換一個字就瞬移目標、一階指數追，快歌裡會一抽一抽。

// 一個字開始出現的時刻：手指書寫按 c.wt（和 nebbiaInk.ts 的 drawChar 一致，寫位元組奏不跟每個字唱的那一點），慢慢顯現的按 c.t
const startOf = (c: LaidChar) => (c.appearDur > 0 ? c.t : c.wt);
// 一個字出現完的時刻：寫完，或顯現完
const doneOf = (c: LaidChar) => startOf(c) + (c.appearDur > 0 ? c.appearDur : c.wd);
// 一句全部出現完的時刻，不早於唱完；排版定了就不變，按句快取（重排出來的是新物件）
const doneAt = new WeakMap<LaidLine, number>();
const lineDoneOf = (line: LaidLine) => {
    let end = doneAt.get(line);
    if (end === undefined) {
        end = line.end;
        for (const c of line.chars) if (c.glyph) end = Math.max(end, doneOf(c));
        doneAt.set(line, end);
    }
    return end;
};

// 當前正在寫的字，以及同一句裡它後面的下一個字。兩句同時在寫（上一句還沒寫完、下一句已開寫）時只跟後一句，
// 不在兩句之間來回跳；一句裡取最晚開始出現的那個字
const currentWritingChar = (laid: LaidLine[], T: number): { c: LaidChar; next: LaidChar | null } | null => {
    for (let li = laid.length - 1; li >= 0; li -= 1) {
        const line = laid[li];
        // 一句可以一直寫到下一句開唱（片尾歌手還要等曲名寫完），按寫完的時刻熄燈，不按唱完
        if (T < line.t - 0.05 || T > lineDoneOf(line) + 0.8) continue;
        let k = -1;
        line.chars.forEach((c, i) => { if (c.glyph && startOf(c) <= T && (k < 0 || startOf(c) >= startOf(line.chars[k]))) k = i; });
        if (k < 0) continue;
        let next: LaidChar | null = null;
        for (let i = k + 1; i < line.chars.length && !next; i += 1) if (line.chars[i].glyph) next = line.chars[i];
        return { c: line.chars[k], next };
    }
    return null;
};

export class NebbiaSpot {
    x = 0; y = 0; r = 0; i = 0;
    private vx = 0; private vy = 0; private vr = 0;
    private t = 0;
    private init = false;

    /** 一幀：T 是播放時間，dt 是真實流逝的秒數（暫停時 0）。 */
    update(laid: LaidLine[], T: number, dt: number) {
        // 平滑時鐘：離播放時間太遠（拖進度、暫停）就直接對齊，否則慢慢往播放時間靠
        this.t += dt;
        if (Math.abs(T - this.t) > 0.25 || dt === 0) this.t = T;
        else this.t += (T - this.t) * (1 - Math.exp(-dt / 0.3));
        const cur = currentWritingChar(laid, this.t);
        if (cur) {
            const { c, next } = cur;
            const u = next ? smooth(clamp((this.t - startOf(c)) / Math.max(0.05, startOf(next) - startOf(c)))) : 0;
            const gx = next ? c.x + (next.x - c.x) * u : c.x, gy = next ? c.y + (next.y - c.y) * u : c.y, gr = next ? c.s + (next.s - c.s) * u : c.s;
            if (!this.init || dt === 0) {
                this.x = gx; this.y = gy; this.r = gr;
                this.vx = this.vy = this.vr = 0;
                this.init = true;
            }
            // 臨界阻尼彈簧，分幾步積分保證穩定；時間常數約 0.1 秒
            const w = 1 / 0.1, n = Math.ceil(dt / 0.008);
            for (let j = 0; j < n; j += 1) {
                const h = dt / n;
                this.vx += (w * w * (gx - this.x) - 2 * w * this.vx) * h; this.x += this.vx * h;
                this.vy += (w * w * (gy - this.y) - 2 * w * this.vy) * h; this.y += this.vy * h;
                this.vr += (w * w * (gr - this.r) - 2 * w * this.vr) * h; this.r += this.vr * h;
            }
        }
        if (dt === 0) this.i = cur ? 1 : 0;
        else this.i += ((cur ? 1 : 0) - this.i) * (1 - Math.exp(-dt / (cur ? 0.15 : 0.5)));
    }

    reset() {
        this.init = false;
        this.i = 0;
    }
}
