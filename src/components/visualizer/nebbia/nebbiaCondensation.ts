import { createVisualizerRng } from '../visualizerSeedHash';
import { segDist } from './nebbiaSegments';

// src/components/visualizer/nebbia/nebbiaCondensation.ts
// 凝露玻璃的霧上水珠（玻璃選了凝露時代替 nebbiaDrops.ts 的凝結水珠，水族箱預設配它）：照 raindrop-fx 的 droplets 那一層，
// 一層很密很細的小水珠，沒有大水珠。像水族箱玻璃上滲出來的冷凝水：一顆顆慢慢凝出來、長大，掛一陣再慢慢縮沒，
// 在別處再凝出來；越往下越密、略大。例項格式和 nebbiaDrops.ts 的 fieldInstances 一樣（x、y、寬、高、折射強度、alpha），
// 畫進同一張 uField 紋理。不跟顛簸晃。多少、大小在設定裡調（tuning.dew、dewSize），高光在主著色器裡（NEBBIA_DEW）。
// 和歌詞的水聯動（wipe）：筆尖、抹字的手指、往下淌的水珠掃過的地方，和還掛著水珠的筆畫邊上，小水珠被擦掉、算進歌詞的水裡；
// 筆畫上的水珠沒了以後，過幾秒在原地重新慢慢凝出來（霧回來了）。

/** full：這顆長足了、它那一格例項已經按足尺寸寫好，掛著的這段時間不用再寫。 */
interface Droplet { x: number; y: number; r: number; sy: number; born: number; life: number; full: boolean }

/** 多少為 1 時每這麼多平方 CSS 畫素一顆；滑桿最多拉到 MAX_DEW 倍，先按最多的鋪好。 */
const AREA_PER_DROP = 81;
const MAX_DEW = 1.5;
/** 剛換尺寸時這麼多秒裡陸續凝出來；之後每顆凝出、縮沒各用的秒數。 */
const FIRST_FILL = 10, GROW = 6, FADE = 4;
/** 每顆掛多久（不算凝出、縮沒）。 */
const LIFE_MIN = 12.5, LIFE_SPAN = 25;
/** 例項隔這麼多秒才更新一次：水珠長得很慢（一幀不到 0.02 畫素），每 50 毫秒變一下看不出一頓一頓，水珠紋理也不用每幀重畫。 */
const UPDATE_EVERY = 0.05;
/** 查擦掉的網格邊長（CSS 畫素）；擦掉後過多久在原地重新凝（秒）。 */
const CELL = 24, REGROW_MIN = 2, REGROW_SPAN = 4;

export class NebbiaCondensation {
    private list: Droplet[] = [];
    /** 例項資料：每顆 6 個數，直接寫進去（每幀兩萬多顆，push 進陣列再拷一遍太慢）。 */
    private inst = new Float32Array(0);
    private rng = createVisualizerRng(9191);
    private W = 0;
    private H = 0;
    /** 自己的時鐘：暫停、靜止時不走，水珠就停在那裡。 */
    time = 0;
    /** 離上次更新過了多久；上次的大小、畫幾顆；重鋪過還沒寫。 */
    private sinceUpdate = 0;
    private lastSize = -1;
    private lastCount = -1;
    private dirty = true;
    /** 上一次 instances() 改沒改例項：沒改時水珠紋理不用重畫（nebbiaGl.ts）。 */
    changed = true;
    /** 每格里的水珠下標；cellOf 是每顆在哪一格（重新凝到別處時挪格）。 */
    private cells: number[][] = [];
    private cellOf = new Int32Array(0);
    private gw = 1;
    /** 上一次按寫好的筆畫擦的時刻。 */
    private wetAt = -Infinity;

    /** 換尺寸時重鋪：全部從頭陸續凝出來。 */
    build(W: number, H: number) {
        this.W = W;
        this.H = H;
        this.time = 0;
        this.wetAt = -Infinity;
        const n = Math.round(W * H / AREA_PER_DROP * MAX_DEW);
        this.list = Array.from({ length: n }, () => this.spawn(this.rng() * FIRST_FILL));
        this.inst = new Float32Array(n * 6);
        this.gw = Math.ceil(W / CELL) + 1;
        this.cells = Array.from({ length: this.gw * (Math.ceil(H / CELL) + 1) }, () => []);
        this.cellOf = new Int32Array(n);
        this.list.forEach((d, i) => { this.cellOf[i] = this.cellAt(d.x, d.y); this.cells[this.cellOf[i]].push(i); });
        this.dirty = true;
    }

    private cellAt(x: number, y: number) {
        const gh = this.cells.length / this.gw;
        return Math.min(this.gw - 1, Math.max(0, Math.floor(x / CELL))) + Math.min(gh - 1, Math.max(0, Math.floor(y / CELL))) * this.gw;
    }

    /** 每幀：掃過的幾段（筆尖、手指、往下淌的水珠頭）每幀擦；寫好的筆畫段多，跟例項一樣每 UPDATE_EVERY 秒擦一次。 */
    touchInk(sweeps: readonly number[], wet: readonly number[], size: number) {
        if (sweeps.length) this.wipe(sweeps, 0, size);
        if (!wet.length || this.time - this.wetAt < UPDATE_EVERY) return;
        this.wetAt = this.time;
        this.wipe(wet, 2, size);
    }

    /**
     * 擦掉挨著這些線段（每段 5 個數：x0、y0、x1、y1、寬）的小水珠：水珠邊進到線段兩邊 pad 以內就算。
     * 擦掉的那顆下一次更新時不再顯示，REGROW_MIN–REGROW_MIN+REGROW_SPAN 秒後在原地重新凝出；快到時還被擦著就再往後推。只擦正在畫的（滑桿沒拉滿時後面那些不管）。
     */
    wipe(segs: readonly number[], pad: number, size = 1) {
        const { gw, cells, list, time } = this, gh = cells.length / gw;
        for (let p = 0; p < segs.length; p += 5) {
            const m = segs[p + 4] / 2 + pad + 5 * size;
            const x0 = Math.max(0, Math.floor((Math.min(segs[p], segs[p + 2]) - m) / CELL)), x1 = Math.min(gw - 1, Math.floor((Math.max(segs[p], segs[p + 2]) + m) / CELL));
            const y0 = Math.max(0, Math.floor((Math.min(segs[p + 1], segs[p + 3]) - m) / CELL)), y1 = Math.min(gh - 1, Math.floor((Math.max(segs[p + 1], segs[p + 3]) + m) / CELL));
            for (let gy = y0; gy <= y1; gy += 1) for (let gx = x0; gx <= x1; gx += 1) for (const i of cells[gx + gy * gw]) {
                const d = list[i];
                if (i >= this.lastCount || d.born > time + REGROW_MIN * 0.5 || segDist(d.x, d.y, segs, p) >= segs[p + 4] / 2 + pad + d.r * size) continue;
                // 還看得見的，下一次更新（最多 UPDATE_EVERY 秒後）重寫成 0；不立刻重畫，寫字時水珠紋理也還是每 50 毫秒才畫一次
                if (d.born <= time) d.full = false;
                d.born = time + REGROW_MIN + this.rng() * REGROW_SPAN;
            }
        }
    }

    /** 在隨機位置凝一顆：半徑 1.2–3 畫素為主，少數 3–4.2 畫素，越往下越密、越大。 */
    private spawn(born: number): Droplet {
        const { rng } = this;
        const y = this.H * (1 - rng() ** 1.4), low = y / Math.max(1, this.H);
        const r = rng() < 0.06 + 0.08 * low ? 3 + rng() * (0.55 + 0.7 * low) : 1.2 + rng() ** 1.5 * (1.35 + 0.4 * low);
        return { x: rng() * this.W, y, r, sy: 1 + rng() * 0.2, born, life: LIFE_MIN + rng() * LIFE_SPAN, full: false };
    }

    /**
     * 走 dt 秒（暫停、靜止時 0），返回這一幀的水珠例項：每顆固定一格（還沒凝出來、縮沒了的那格寬高為 0），同一塊記憶體的前 n 格。
     * dew 是多少（× 預設）：只畫鋪好的前面那一部分，拉多時多出來的那些早過了壽命，會從頭慢慢凝出來；size 是大小（× 預設）。
     * 每 UPDATE_EVERY 秒才更新一次，只改正在凝出、縮沒、被歌詞的水擦掉的那些格，長足掛著的不動；沒改時 changed 為 false。
     */
    instances(dt: number, dew = 1, size = 1): Float32Array {
        const out = this.inst;
        this.time += Math.min(dt, 0.1);
        this.sinceUpdate += Math.min(dt, 0.1);
        const now = this.time;
        const n = Math.min(this.list.length, Math.round(this.list.length * dew / MAX_DEW));
        const resized = size !== this.lastSize;
        let changed = this.dirty || resized || n !== this.lastCount;
        if (!changed && this.sinceUpdate < UPDATE_EVERY) {
            this.changed = false;
            return out.subarray(0, n * 6);
        }
        this.sinceUpdate = 0;
        // 大小變了：所有格（包括這回不畫的）都要按新大小重寫
        if (resized) for (const d of this.list) d.full = false;
        for (let i = 0; i < n; i += 1) {
            let d = this.list[i];
            if (now - d.born > GROW + d.life + FADE) {
                d = this.list[i] = this.spawn(now + this.rng() * 3);
                const c = this.cellAt(d.x, d.y), old = this.cells[this.cellOf[i]];
                old.splice(old.indexOf(i), 1);
                this.cells[c].push(i);
                this.cellOf[i] = c;
            }
            const age = now - d.born;
            const full = age >= GROW && age <= GROW + d.life;
            if (full && d.full) continue;
            // 凝出來時慢慢長大，掛夠了慢慢縮沒（蒸發）
            const grow = Math.min(1, Math.max(0, age / GROW)), fade = Math.min(1, Math.max(0, (GROW + d.life + FADE - age) / FADE));
            const r = d.r * size * Math.sqrt(grow) * Math.sqrt(fade);
            const w = r < 0.5 ? 0 : r * 8, o = i * 6;
            out[o] = d.x; out[o + 1] = d.y; out[o + 2] = w; out[o + 3] = w * d.sy; out[o + 4] = w / 100; out[o + 5] = 1;
            d.full = full;
            changed = true;
        }
        this.lastSize = size;
        this.lastCount = n;
        this.dirty = false;
        this.changed = changed;
        return out.subarray(0, n * 6);
    }
}
