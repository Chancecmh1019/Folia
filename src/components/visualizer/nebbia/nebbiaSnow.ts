import { segDist, type NebbiaSegments } from './nebbiaSegments';
import { packCrystals, packFlakes, packIce, packInkIce, type Flake } from './nebbiaSnowDraw';
import { NebbiaSnowFall, slantOf } from './nebbiaSnowFall';
import { buildFlakeAtlas, buildFlakeKind, FLAKE_FILL, FLAKE_R, FLAKE_SPRITE, type FlakeKind, type FlakeType } from './nebbiaSnowFlakes';
import { NebbiaSnowWater } from './nebbiaSnowWater';
import type { NebbiaTuning } from './types';

// src/components/visualizer/nebbia/nebbiaSnow.ts
// 雪窗（tuning.glass = 'snow'）：窗外一直在下雪（遠、中兩層，nebbiaSnowFall.ts，水族箱裡不下）；貼上玻璃的雪從中層裡出：跟著往下落、被風往後斜，
// 最後一小段被風帶向玻璃，越近越大、越清楚、越慢，輕輕貼上玻璃粘住；粘一會兒開始化，細枝、薄邊先沒，
// 化出來的水從最厚的幾處滲出來，在原地長成幾顆釘住的水珠（nebbiaSnowWater.ts），化完放開，照 raindrop-fx 的物理走。
// 和歌詞的水聯動：寫字的筆尖、抹字的手指、從筆畫往下淌的水珠掃過時，雪當幀化開、連同那裡的水珠一起被吸走（當作並進了歌詞的水，水量不另算）；
// 寫好的筆畫邊上不另積雪水（挨著的雪水被筆畫吸走）。落在水上的雪（雪化的水珠、還掛著水珠的筆畫、往下淌的水珠、筆尖）
// 一沾水就化，QUICK_MELT 秒化完，水並進那裡的水。慢慢顯現的字沒有手指、不帶水珠，雪不受影響。
// 雪花六成是小團、四成是枝晶（nebbiaSnowFlakes.ts），在 WebGL 裡被身後的光照著畫（nebbiaSnowDraw.ts 排例項、nebbiaSnowGl.ts 畫）。

/** 一段線：5 個數 x0、y0、x1、y1、寬（CSS 畫素）。掃過的（sweeps）和寫好的筆畫（wet）都是這個格式，nebbiaInk.ts / nebbiaMask.ts 收。 */
export const PEN_FLOATS = 5;

/** 備幾種貼圖（圖集一行一種）；每片雪先按 TYPE_ODDS 抽型別，再在這類裡隨便挑一種。 */
const KIND_TYPES: FlakeType[] = ['clump', 'clump', 'clump', 'clump', 'clump', 'clump', 'clump', 'star', 'star', 'star', 'star', 'star'];
const TYPE_ODDS: [FlakeType, number][] = [['clump', 0.6], ['star', 1]];
/** 落在水上的雪几秒化完。 */
const QUICK_MELT = 0.25;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
/**
 * 一片雪化完的水（質量）：水珠看得見的半徑和雪花半徑是對數關係，常見大小（2.5–6，畫面高 1000 時）差不多等於雪花半徑，
 * 雪花調大時水只慢慢多（半徑 12 的雪只化出半徑 8 的水珠），不會一下子滿屏大水。size 是精靈邊長，看得見的半徑是它的 1/4。
 */
const waterOf = (r: number, k: number) => (4 * 4.5 * Math.log(1 + r / k / 2.5) * k) ** 2;
const TAU = Math.PI * 2;
export class NebbiaSnow {
    private readonly kinds: FlakeKind[] = KIND_TYPES.map(buildFlakeKind);
    /** 凍住的水珠的冰芯（圖集裡排在雪花後面）。 */
    private readonly beads: FlakeKind[] = [0, 1, 2].map(i => buildFlakeKind('bead', KIND_TYPES.length + i));
    private readonly byType = new Map<FlakeType, FlakeKind[]>(TYPE_ODDS.map(([type]) => [type, this.kinds.filter(k => k.type === type)]));
    private inst: Float32Array = new Float32Array(0);
    private readonly water = new NebbiaSnowWater();
    private readonly fall = new NebbiaSnowFall(KIND_TYPES.length);
    private flakes: Flake[] = [];
    /** 画面底边积着的雪晶：窗外落过窗底的雪有一小部分积在这里，按「积雪融化强度」慢慢化掉（化没就腾出位置）。 */
    private crystals: Flake[] = [];
    private crystalCount = 0;
    /** 上一帧是不是雪夜街道（切到风雪街道先撒一层，切走就清空）。 */
    private crystalOn = false;
    private spawnAcc = 0;
    private W = 0; private H = 0; private k = 1;
    /** 自己的時鐘、上次按寫好的筆畫吸水的時刻（筆畫段多，每 0.05 秒吸一次就夠）。 */
    private clock = 0; private wetAt = -Infinity;
    private readonly sweepBox = [0, 0, 0, 0];

    /** 尺寸真變了才清空玻璃上的雪和水（只換畫素比、渲染倍數時不清）。 */
    resize(W: number, H: number) {
        if (W === this.W && H === this.H) return;
        this.W = W; this.H = H; this.k = H / 1000;
        this.water.resize(W, H);
        this.fall.resize(W, H);
        this.flakes = [];
        this.crystals = [];
        this.crystalCount = 0;
        this.crystalOn = false;
    }

    /** 底边雪晶最多同时几颗。 */
    private static readonly MAX_CRYSTALS = 48;

    /**
     * 全部貼圖拼成的圖集（nebbiaSnowFlakes.ts），和有幾行。只在建執行時調一次：拼完就放掉各階段的貼圖（共約 4 MB），
     * 之後只用圖集裡的行號和水先滲出的幾處（lumps）；WebGL 上下文丟了是整個執行時重建，連這裡一起重新生成。
     */
    atlas(): [HTMLCanvasElement, number] {
        const all = [...this.kinds, ...this.beads];
        const canvas = buildFlakeAtlas(all);
        for (const kind of all) kind.stages = [];
        return [canvas, all.length];
    }

    /**
     * 走 dt 秒（暫停、靜止時 0）：落新雪、化雪、長水；sweeps 是這一幀掃過的幾段（抹雪、吸水），wet 是寫好的筆畫（只吸水），暫停時也照樣算。
     * wind 是車速帶的風（雨夜街景裡是 tuning.busSpeed，水族箱裡 0）；outside 為假（水族箱）時窗外不下雪，只有貼上玻璃的。
     */
    step(
        dt: number, t: NebbiaTuning, sweeps: readonly number[], wet: readonly number[], wind: number,
        opts: { outside?: boolean; glass?: boolean; strength?: number; bottom?: boolean; jolt?: number } = {},
    ) {
        const { outside = true, glass = true, strength = 1, bottom = false, jolt = 0 } = opts;
        const amount = t.snow * strength;
        // 落出窗底的雪有一部分积到窗沿：位置就是那片雪落下去的地方，越大颗越显眼
        this.fall.step(dt, outside ? amount : 0, wind, bottom ? (x, r) => {
            if (amount <= 0 || this.crystals.length >= NebbiaSnow.MAX_CRYSTALS) return;
            if (Math.random() < 0.3 * Math.min(1, amount)) {
                const cx = Math.min(this.W, Math.max(0, x));
                this.crystals.push(this.newCrystal(this.crystals.length, cx, Math.max(2.5 * this.k, Math.min(6 * this.k, r * 2))));
            }
        } : undefined);
        this.spawnAcc += dt * (glass ? amount : 0) * 25 * this.W * this.H / (1280 * 720);
        // 窗底积雪：背底先撒一层，之后靠落出窗底的雪一点点添上来；按「积雪融化强度」化，弱的时候积得多、强的时候积不起来。
        // 颠簸时抖掉一部分（往下掉出画面）；化到最后阶段贴图已经透明，整颗移除，下一颗正好补进它的位置。
        if (bottom) {
            if (!this.crystalOn) {
                const seed = Math.min(NebbiaSnow.MAX_CRYSTALS, Math.round(10 * Math.min(1.5, amount)));
                for (let i = 0; i < seed && this.crystals.length < NebbiaSnow.MAX_CRYSTALS; i += 1) this.crystals.push(this.newCrystal(this.crystals.length));
                this.crystalOn = true;
            }
            for (let i = this.crystals.length - 1; i >= 0; i -= 1) {
                const c = this.crystals[i];
                if (c.drop) {
                    c.x += c.drop.vx * dt; c.y += c.drop.vy * dt; c.rot += c.drop.spin * dt;
                } else if (dt > 0 && jolt > 0 && Math.random() < Math.min(1, jolt * 0.06)) {
                    // 车身一震：这颗雪晶脱离窗沿，带一点横甩往下掉
                    c.drop = { vx: rand(-40, 40) * this.k, vy: rand(140, 320) * this.k, spin: rand(-4, 4) };
                } else {
                    c.age += dt;
                    if (c.age > c.hold) c.melt = Math.min(1, c.melt + dt * t.snowGroundMelt / c.dur);
                }
                if (c.melt >= 1 || c.y > this.H + 80 * this.k) {
                    this.crystals[i] = this.crystals[this.crystals.length - 1];
                    this.crystals.pop();
                }
            }
        } else if (this.crystalOn) {
            this.crystals = []; this.crystalOn = false;
        }
        this.crystalCount = this.crystals.length;
        for (; this.spawnAcc >= 1; this.spawnAcc -= 1) this.flakes.push(this.newFlake(t, wind));
        this.boxOf(sweeps);
        for (let i = this.flakes.length - 1; i >= 0; i -= 1) {
            const f = this.flakes[i];
            const landing = f.age < f.app;
            f.age += dt;
            if (f.age < f.app) { f.rot += f.spin * (1 - f.age / f.app) * dt; continue; }
            if (landing && this.landsInWater(f, sweeps, wet)) f.quick = true;
            if (f.quick) f.melt = Math.min(1, f.melt + dt / QUICK_MELT);
            if (f.quick ? f.melt >= 1 : this.wiped(f, sweeps) || (f.age >= f.app + f.hold && this.melt(f, dt * t.snowMelt))) {
                this.flakes[i] = this.flakes[this.flakes.length - 1];
                this.flakes.pop();
            }
        }
        this.water.step(dt);
        this.clock += dt;
        if (sweeps.length) this.water.absorb(sweeps, 0);
        if (wet.length && this.clock - this.wetAt >= 0.05) { this.wetAt = this.clock; this.water.absorb(wet, 3 * this.k); }
    }

    /**
     * 窗底一颗雪晶：贴着画面下沿，不飘、不被风带；先稳住 hold 秒，再按 dur 秒慢慢化（乘积雪融化强度）。
     * x、r 默认随机（撒底、硬补用），落雪积上来时用那片雪落下去的位置和大小。
     */
    private newCrystal(i: number, x = Math.random() * this.W, r = (2.5 + 3.5 * Math.random()) * this.k): Flake {
        const k = this.k;
        return {
            x,
            y: this.H - (1 + 20 * Math.random() ** 2) * k,
            r,
            rot: Math.random() * TAU, spin: 0,
            kind: this.kinds[i % this.kinds.length],
            // app=1、age 从 1 起：packFlake 走「贴稳」那支，一路按 melt 缩小、下沉、退到化没的阶段
            age: 1, app: 1, hold: 0.3 + 2 * Math.random(), dur: 6 + 6 * Math.random(), melt: 0,
            ox: 0, oy: 0, curl: 0, ff: 1, fa: 0, fp: 0,
            water: 0, drops: null, quick: false,
        };
    }

    // 一片雪：大的三成、半径 4.5–6，小的 2.5–4.5（画面高 1000 时）；多数粘上去很快就化，少数挂很久，大的化得慢
    private newFlake(t: NebbiaTuning, wind: number): Flake {
        const { k } = this;
        const u = Math.random(), type = TYPE_ODDS.find(([, p]) => u < p)![0], pool = this.byType.get(type)!;
        const r = (Math.random() < 0.3 ? rand(4.5, 6) : rand(2.5, 4.5)) * k * t.snowSize;
        // 從遠處飄過來（nebbiaSnowDraw.ts 按透視變大）：一路和窗外遠層的雪一樣速度往下落，出發點在落點上方，按風的斜度往前（車頭方向）偏，越快偏得越遠；越快落得越快、路線越直、晃得越小；
        // 只往一側輕輕彎一點（最後一小段被風帶向玻璃），慢慢轉
        const app = rand(2, 3.2) / (0.75 + 0.25 * wind), fall = rand(45, 75) * k * app, calm = 1 / (0.6 + 0.4 * wind);
        return {
            x: Math.random() * this.W, y: Math.random() * this.H, r, rot: Math.random() * TAU, spin: rand(-1.33, 1.33) * (0.7 + 0.3 * wind),
            kind: pool[Math.floor(Math.random() * pool.length)],
            app, ox: rand(-15, 15) * k - slantOf(wind) * fall, oy: -fall,
            curl: rand(-0.2, 0.2) * calm, ff: rand(1.5, 3.5), fa: rand(1, 4) * k * calm, fp: Math.random() * TAU,
            age: 0, hold: 0.3 + Math.random() ** 2.5 * 7, dur: rand(2.5, 4.5) + r / k * 0.18, melt: 0, water: 0, drops: null, quick: false,
        };
    }

    /** 化 rate × dt / dur：水從疙瘩滲出來、按比例分給還在的那幾顆水珠；化完放開水珠，返回 true。 */
    private melt(f: Flake, amount: number): boolean {
        f.melt = Math.min(1, f.melt + amount / f.dur);
        const total = waterOf(f.r, this.k) * f.melt, delta = total - f.water;
        f.water = total;
        if (!f.drops && f.melt > 0.12) {
            f.drops = f.kind.lumps.map(l => {
                const [x, y] = this.lumpAt(f, l), d = this.water.spawn(x, y, Math.sqrt(Math.max(1, total * l.w)), 1, 0);
                d.pin = { x, y };
                return d;
            });
        } else if (f.drops) {
            const lumps = f.kind.lumps, drops = f.drops;
            let sw = 0;
            for (let j = 0; j < drops.length; j += 1) {
                const d = drops[j];
                if (d?.dead) drops[j] = null; else if (d) sw += lumps[j].w;
            }
            for (let j = 0; j < drops.length; j += 1) {
                const d = drops[j];
                if (d) { d.mass += delta * lumps[j].w / (sw || 1); this.water.grew(d); }
            }
        }
        if (f.melt < 1) return false;
        for (const d of f.drops ?? []) if (d) d.pin = null;
        return true;
    }

    /** 疙瘩的位置轉過雪花的角度，再往下挪一點（水往下墜）。 */
    private lumpAt(f: Flake, l: { x: number; y: number }): [number, number] {
        const s = f.r * 2 / (FLAKE_SPRITE * FLAKE_FILL) * FLAKE_R, c = Math.cos(f.rot), sn = Math.sin(f.rot);
        return [f.x + (l.x * c - l.y * sn) * s, f.y + (l.x * sn + l.y * c) * s + f.r * 0.25];
    }

    /** 剛落下就沾到水：歌詞的水（掃過的、寫好的筆畫）或一顆水珠；沾到水珠的話雪的水並進那顆。 */
    private landsInWater(f: Flake, sweeps: readonly number[], wet: readonly number[]): boolean {
        if (this.touches(f, sweeps) || this.touches(f, wet)) return true;
        const d = this.water.near(f.x, f.y, f.r * 0.6);
        if (d) { d.mass += waterOf(f.r, this.k); this.water.wake(d); }
        return d !== null;
    }

    private touches(f: Flake, segs: readonly number[]) {
        for (let p = 0; p < segs.length; p += PEN_FLOATS) if (segDist(f.x, f.y, segs, p) < segs[p + 4] / 2 + f.r * 0.6) return true;
        return false;
    }

    /** 這一幀掃過的幾段合起來的外框（含線寬的一半）：框外的雪不用一段段算距離。 */
    private boxOf(segs: readonly number[]) {
        const b = this.sweepBox;
        b[0] = b[1] = Infinity; b[2] = b[3] = -Infinity;
        for (let p = 0; p < segs.length; p += PEN_FLOATS) {
            const hw = segs[p + 4] / 2;
            b[0] = Math.min(b[0], segs[p] - hw, segs[p + 2] - hw); b[1] = Math.min(b[1], segs[p + 1] - hw, segs[p + 3] - hw);
            b[2] = Math.max(b[2], segs[p] + hw, segs[p + 2] + hw); b[3] = Math.max(b[3], segs[p + 1] + hw, segs[p + 3] + hw);
        }
    }

    /** 掃到這片雪：雪當幀化開，水（包括底下已經化出的水珠）當作並進了歌詞的水，不在玻璃上留下。 */
    private wiped(f: Flake, sweeps: readonly number[]): boolean {
        const b = this.sweepBox, m = f.r * 0.6;
        if (f.x + m < b[0] || f.x - m > b[2] || f.y + m < b[1] || f.y - m > b[3]) return false;
        for (let p = 0; p < sweeps.length; p += PEN_FLOATS) {
            if (segDist(f.x, f.y, sweeps, p) > sweeps[p + 4] / 2 + f.r * 0.6) continue;
            for (const d of f.drops ?? []) if (d) this.water.kill(d);
            return true;
        }
        return false;
    }

    /** 水珠走過的地方擦開霧（畫進擦痕遮罩），停下後保持 hold 秒、用 refog 秒回霧。 */
    drawFog(ctx: NebbiaSegments, t: NebbiaTuning) { this.water.drawFog(ctx, t.hold, t.refog); }

    /** 水珠例項，畫進水珠紋理（和雨窗的凝結水珠同一個位置）。 */
    instances(out: number[]) { return this.water.instances(out); }
    /** 上一次 instances() 改沒改水珠（沒改時水珠紋理不用重畫）。 */
    get changed() { return this.water.changed; }

    /**
     * 這一幀的雪花例項（nebbiaSnowDraw.ts 排、nebbiaSnowGl.ts 畫）：窗外的雪在前（畫在底下），再是貼玻璃的，最後是結了冰的水珠的冰芯
     * （雪化成的水珠，和寫字留下的水珠：inkIce 是 nebbiaInkIce.ts 收的冰芯資料）；資料和片數。
     */
    flakeInstances(inkIce: readonly number[] = []): [Float32Array, number] {
        const n = this.fall.count;
        this.inst = packFlakes(this.flakes, this.inst, n);
        this.fall.pack(this.inst, this.clock);
        let count = n + this.flakes.length, more: number;
        // 底边雪晶贴在玻璃上：画在窗外飘雪和玻璃上的雪之后，冰芯之前
        [this.inst, more] = packCrystals(this.crystals, this.crystalCount, this.inst, count);
        count += more;
        [this.inst, more] = packIce(this.water.drops, d => this.water.sizeX(d) / 4, this.beads, this.inst, count);
        count += more;
        [this.inst, more] = packInkIce(inkIce, this.beads, this.inst, count);
        return [this.inst, count + more];
    }
}

