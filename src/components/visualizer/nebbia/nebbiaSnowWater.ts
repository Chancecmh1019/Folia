import type { NebbiaSegments } from './nebbiaSegments';
import { NebbiaSnowGrid } from './nebbiaSnowGrid';
import { NebbiaSnowTrails, type FogWipe } from './nebbiaSnowTrails';

// src/components/visualizer/nebbia/nebbiaSnowWater.ts
// 雪窗玻璃上的水（nebbiaSnow.ts 用）：照 raindrop-fx（SardineFish，MIT，見 nebbiaRaindrop.LICENSE.txt）的 raindrop.ts、simulator.ts 改寫，
// 去掉 zogra 的向量，y 朝下。每顆水珠有質量、受重力、隨機的阻力（掛住）和橫偏，走過一段距離分出一顆小水珠留在身後（水痕上的珠串），
// 碰到就合併、按動量算新速度，一直慢慢蒸發。尺寸、距離按庫的單位（size 是精靈邊長，看得見的半徑約 size/4），畫面高 1000 時和庫的預設一樣。
// 釘住的水珠（pin）是還在化的雪底下那顆：不動，外面按化掉的量往上加質量，合併進來的照樣算它的。
// 碰到歌詞的水（筆尖、往下淌的水珠、寫好的筆畫）就被吸走（absorb）：當作並進了歌詞的水，水量不另算。
// 走動的水珠把霧擦薄一條（nebbiaSnowTrails.ts）。省 CPU：網格增量維護；合併只查這一幀動過、變大過的（woken）；
// 水珠紋理只在有水珠在走、被吸走、並掉時每幀重畫，別的時候（釘住的水珠慢慢長）每 FIELD_EVERY 秒一次。
// 結冰（原型，引數在 iceParams）：停著不動夠 freezeAfter 秒、夠大的水珠開始從中間往外凍（ice 0→1，用 freezeDur 秒凍透），
// 凍著的水珠蒸發得慢；凍到 SLIDE_AT 以後變重變慢，靠外面那層水貼著玻璃一點點往下挪（不再掛住，速度每顆略不同、左右輕輕晃），
// 一直滑出畫面底下；一路每隔一段身後留一顆凍住的小冰點（不滑，慢慢昇華掉）。冰芯在 nebbiaSnow.ts 裡排成雪花例項畫（bead 貼圖）。

export interface WaterDrop {
    x: number; y: number; vx: number; vy: number;
    mass: number; density: number;
    /** 橫向、縱向的攤開（剛打上去扁，走得快拉長），慢慢收回。 */
    sx: number; sy: number;
    resist: number; shift: number; nextMotion: number;
    lastTx: number; lastTy: number; nextTrail: number;
    parent: WaterDrop | null;
    dead: boolean;
    /** 釘在這裡（還在化的雪底下）；null = 照物理走。 */
    pin: { x: number; y: number } | null;
    /** 正在擦霧的那一道。 */
    wipe: FogWipe | null;
    /** 這一幀動過、變大過，等著查合併（沒動、沒變大的上次沒碰上，現在也碰不上：合併距離只會變小）。 */
    awake: boolean;
    /** 在網格的哪一格（-1 = 不在）。 */
    cell: number;
    /** 上次查合併時的質量（grew 用）。 */
    wokeMass: number;
    /** 上次查合併時在哪（滑著的冰珠走過 1 畫素再查，wake 記）。 */
    wokeX: number; wokeY: number;
    /** 停著不動了多少秒；凍了多少（0..1）；凍住後往下挪的速度倍數（每顆不同）；冰芯的轉角；是不是滑過留下的小冰點（不滑）。 */
    still: number; ice: number; iceV: number; rot: number; speck: boolean;
    /** 這顆凍透要幾秒（開始凍時按大小定，iceSizeScale）。 */
    iceDur: number;
    /** 往下滑過的路程；大冰珠滑的時候左右來回轉的角度（加在 rot 上）。 */
    slid: number; tilt: number;
}

/**
 * 結冰的引數：停多久開始凍、多久凍透（秒）；往下挪多快（畫面高 1000 時每秒畫素）；多大的水珠才凍（看得見的半徑，畫面高 1000 時）；
 * 凍透時看得見的半徑是原來的幾倍（grow，水的透鏡收成更小更實的冰珠，小於 1）；看得見的半徑大於 spinR（畫面高 1000 時）的冰珠滑的時候左右來回轉，最多轉 spin 弧度。
 */
export const iceParams = { freezeAfter: 1.5, freezeDur: 3, slide: 3, minR: 2.5, grow: 0.75, spinR: 7.5, spin: 0.35, maxIce: 200, off: false };
/** 凍到多少開始往下挪。 */
const SLIDE_AT = 0.3;
/** 開始凍、凍透的時間按水珠大小（取對數）放長：看得見的半徑剛到 minR 的照 freezeAfter、freezeDur 的秒數，大一倍的約 1.7 倍、大三倍的約 2.4 倍（大水珠難凍一些）。r 是看得見的半徑，k 是畫面高 / 1000。 */
export const iceSizeScale = (r: number, k: number) => 1 + Math.log(Math.max(1, r / (Math.max(0.5, iceParams.minR) * k)));
/** 窗上最多留多少顆小冰點（冰珠上限 iceParams.maxIce 的幾倍）：凍住的蒸發得慢，一顆能掛二十來秒，不封頂會攢到幾千顆。到頂了滑的就先不留，舊的化掉再留。 */
const SPECKS_PER_ICE = 1.5;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
/** 沒有水珠在走時，水珠紋理多久重畫一次（秒）。 */
const FIELD_EVERY = 0.05;

export class NebbiaSnowWater {
    readonly drops: WaterDrop[] = [];
    private readonly trails = new NebbiaSnowTrails();
    private woken: WaterDrop[] = [];
    /** 水珠紋理：這回改沒改；有沒有要立刻重畫的（走動、吸走、並掉）；上次重畫的時刻；最大的水珠看得見的半徑（吸水時查多遠）。 */
    changed = true;
    private urgent = true; private fieldAt = -Infinity; private maxR = 40;
    private readonly grid = new NebbiaSnowGrid<WaterDrop>();
    private W = 1; private H = 1;
    /** 畫面高 / 1000：庫的畫素引數按它縮放。 */
    private k = 1;
    private time = 0;
    /** 上一幀窗上的小冰點數（MAX_SPECKS 用）。 */
    private specks = 0;
    /** 上一幀在凍、在滑的冰珠數（不算小冰點）：到 iceParams.maxIce 了新的先不凍。冰珠蒸發得慢、滑得慢，不封頂會攢到上千顆，又礙眼又費 CPU。 */
    private frozen = 0;
    /** 打滑程度（庫的 slipRate，0..1）。雪窗用 0：掛得最牢，化出的水多半留在原地，要並得很大才往下滑。 */
    slip = 0;
    /** 能滑的最小質量（畫面高 1000 時）：庫裡沒有這個門檻，小水珠也會隨機滑一小段，雪窗水珠多，滿屏都是一道道水痕。 */
    stick = 1600;
    /** 按面積蒸發的時間常數（秒）。 */
    evapTau = 150;
    /**
     * 沿邊蒸發（每秒質量，乘 k·√質量，畫面高 1000 時）：水從邊上蒸發，小水珠相對邊長多、幹得快。
     * 一片常見的雪化出的水十來秒幹，雪一直下時玻璃上的水二十來秒就穩住（庫裡每秒固定蒸發一點，小水珠要掛四五十秒，滿屏越攢越多）。
     */
    evapEdge = 2.6;
    /**
     * 一顆水珠最多多大（畫面高 1000 時，看得見的半徑 18；按 size 算，質量上限是 (這個 × 密度)²）：滑下去的水珠一路並掉別的會越滾越大，滑得越寬並得越多，
     * 到這麼大以後多出來的當作攤成一層薄水膜流走，不再長（不然雪大、水多時能滾出半徑近百畫素的水珠、擦出一道道寬痕）。
     */
    maxSize = 72;

    resize(W: number, H: number) {
        if (W === this.W && H === this.H) return;
        this.W = W; this.H = H; this.k = H / 1000;
        this.grid.reset(W, H, 70 * this.k * 0.3);
        this.drops.length = 0; this.trails.clear(); this.woken = []; this.urgent = true; this.maxR = 40 * this.k;
    }

    /** 放一顆水珠：size 是精靈邊長（看得見的半徑約 size/4）。 */
    spawn(x: number, y: number, size: number, density = 1, spread = 0.5): WaterDrop {
        const d: WaterDrop = {
            x, y, vx: 0, vy: 0, mass: (size * density) ** 2, density, sx: spread, sy: spread,
            resist: 0, shift: 0, nextMotion: 0, lastTx: x, lastTy: y, nextTrail: rand(20, 30) * this.k,
            parent: null, dead: false, pin: null, wipe: null, awake: false, cell: -1, wokeMass: 0, wokeX: 0, wokeY: 0,
            still: 0, ice: 0, iceV: 1, iceDur: 1, rot: Math.random() * Math.PI * 2, speck: false, slid: 0, tilt: 0,
        };
        this.drops.push(d);
        this.grid.place(d);
        this.wake(d);
        return d;
    }

    /** 變大了（外面加了水）或剛放下：這一幀查合併。 */
    wake(d: WaterDrop) { if (!d.awake && !d.dead) { d.awake = true; d.wokeMass = d.mass; d.wokeX = d.x; d.wokeY = d.y; this.woken.push(d); } }

    /**
     * 慢慢變大（還在化的雪往底下釘住的水珠裡一點點加水）：比上次查合併時重了 5% 以上才再查。
     * 合併距離和半徑成正比，每幀長那一點點碰不上新的水珠，不用每幀都查。
     */
    grew(d: WaterDrop) { if (d.mass > d.wokeMass * 1.05) this.wake(d); }

    /** 外面直接拿走一顆（雪被抹掉時它底下的水珠）：水珠紋理立刻重畫。 */
    kill(d: WaterDrop) { d.dead = true; this.urgent = true; }

    /** 精靈邊長（橫、豎）。 */
    size(d: WaterDrop): [number, number] { return [this.sizeX(d), (d.sy + 1) * Math.sqrt(Math.max(0, d.mass)) / d.density]; }
    /** 精靈橫向邊長（熱路徑用，不分配陣列）。 */
    sizeX(d: WaterDrop) { return (d.sx + 1) * Math.sqrt(Math.max(0, d.mass)) / d.density; }

    step(dt: number) {
        if (dt <= 0) return;
        this.time += dt;
        // 攤開每秒收回到 1%：這一幀的倍數所有水珠一樣，算一次
        const spread = 0.01 ** dt;
        for (let i = 0; i < this.drops.length; i += 1) if (!this.drops[i].dead) this.move(this.drops[i], dt, spread);
        this.collide();
        let specks = 0, frozen = 0;
        for (const d of this.drops) {
            if (d.speck) specks += 1;
            else if (d.ice > 0) frozen += 1;
        }
        this.specks = specks; this.frozen = frozen;
        for (let i = this.drops.length - 1; i >= 0; i -= 1) {
            const d = this.drops[i];
            if (!d.dead) continue;
            this.endWipe(d);
            this.grid.unplace(d);
            this.drops[i] = this.drops[this.drops.length - 1];
            this.drops.pop();
        }
    }

    // 一顆水珠走 dt 秒（庫的 updateRaindrop）
    private move(d: WaterDrop, dt: number, spread: number) {
        const k = this.k;
        // 庫裡每秒蒸發固定一點；這裡改成沿邊蒸發（小水珠幹得快），再按面積（和質量成正比）多蒸發一點：大水珠也會慢慢縮，雪一直下也不會越積越大、越流越多
        d.mass = Math.min(d.mass, this.massCap(d));
        // 凍著的蒸發得慢（凍透的只剩一點昇華）
        d.mass -= (this.evapEdge * k * Math.sqrt(Math.max(0, d.mass)) + d.mass / this.evapTau) * dt * (1 - 0.85 * d.ice);
        if (d.mass <= 0) { d.dead = true; return; }
        d.sx *= spread; d.sy *= spread;
        if (d.pin) { d.x = d.pin.x; d.y = d.pin.y; d.vx = d.vy = 0; d.still = 0; return; }
        if (this.freeze(d, dt)) return;
        // 停著的輕水珠掛住不動：不用算受力（雪窗玻璃上絕大多數水珠都這樣）
        if (d.vy === 0 && d.mass < this.stick * k * k) { if (d.wipe) this.endWipe(d); return; }
        if (this.time >= d.nextMotion) {
            d.nextMotion = this.time + rand(0.1, 0.4);
            // 庫裡按生成尺寸 spawnSize 插值；雪窗沒有庫自己生成的雨，用 [30, 70]（和 demo 一樣）
            const maxResist = (30 + 40 * (1 - this.slip)) ** 2 * k * k * 4;
            d.resist = Math.random() * 2400 * k * maxResist;
            d.shift = Math.random() * rand(0, 0.1);
            // 不夠重的水珠掛住不動（真玻璃上小水珠靠掛壁力粘著，要並大了才滑）；正在滑的掉到門檻以下也很快停下
            if (d.mass < this.stick * k * k) d.resist = Math.max(d.resist, 2 * 2400 * k * d.mass);
        }
        const acc = (2400 * k * d.mass - d.resist) / d.mass;
        d.vy = Math.max(0, d.vy + acc * dt);
        d.vx = d.vy * d.shift;
        d.x += d.vx * dt; d.y += d.vy * dt;
        d.sy = Math.max(d.sy, 0.3 * 2 * Math.atan(d.vy * 0.005) / Math.PI);
        if (d.y > this.H + 100) { d.dead = true; return; }
        this.grid.place(d);
        if (d.vy > 8 * k) { d.wipe = this.trails.track(d.wipe, d.x, d.y, this.sizeX(d) * 0.3); this.wake(d); this.urgent = true; } else this.endWipe(d);
        if (Math.hypot(d.x - d.lastTx, d.y - d.lastTy) > d.nextTrail) this.split(d);
    }

    /** 結冰：停夠了開始凍、凍著的往下挪；挪動由這裡管了返回 true（不再走庫的受力）。 */
    private freeze(d: WaterDrop, dt: number): boolean {
        const p = iceParams, k = this.k;
        if (d.speck) { d.ice = 1; return true; }
        if (d.ice === 0) {
            if (p.off || d.vy > 0 || this.sizeX(d) / 4 < p.minR * k) { d.still = 0; return false; }
            d.still += dt;
            const scale = iceSizeScale(this.sizeX(d) / 4, k);
            if (d.still < p.freezeAfter * scale || this.frozen >= p.maxIce) return false;
            this.frozen += 1;
            d.ice = 1e-3; d.iceV = rand(0.65, 1.35); d.iceDur = Math.max(1, p.freezeDur * scale);
        }
        // 凍的時候水的透鏡慢慢收成冰珠，凍透時看著是原來的 grow 倍（質量 grow² 倍）
        if (d.ice < 1) d.mass = Math.min(this.massCap(d), d.mass * Math.max(0.25, p.grow) ** (2 * dt / d.iceDur));
        d.ice = Math.min(1, d.ice + dt / d.iceDur);
        if (d.ice < SLIDE_AT) { d.vx = d.vy = 0; return true; }
        // 往下挪：開頭慢慢起步，左右輕輕晃
        const v = p.slide * k * d.iceV * Math.min(1, (d.ice - SLIDE_AT) / 0.15);
        d.vy += (v - d.vy) * Math.min(1, dt * 2);
        d.vx = Math.sin(this.time * 0.7 + d.rot * 5) * d.vy * 0.15;
        d.x += d.vx * dt; d.y += d.vy * dt;
        if (d.y > this.H + 100) { d.dead = true; return true; }
        // 大冰珠滑的時候左右來回轉（冰塊在水膜裡被玻璃蹭著晃）：越大轉得越多，滑一段來回一次；小的慢慢轉回去
        d.slid += d.vy * dt;
        const over = this.sizeX(d) / 4 / k - p.spinR;
        const amp = over > 0 ? p.spin * Math.min(1, over / 6) : 0;
        d.tilt += (amp * Math.sin(d.slid / (14 * k) + d.rot * 3) - d.tilt) * Math.min(1, dt * 3);
        this.grid.place(d);
        // 冰珠滑得慢（每幀零點幾畫素）：走過 1 畫素或者長大 5% 才再查合併；
        // 慢的不催水珠紋理每幀重畫，照常每 FIELD_EVERY 秒一次（落後不到 0.25 畫素），快的才催
        if (Math.abs(d.x - d.wokeX) + Math.abs(d.y - d.wokeY) > k) this.wake(d); else this.grew(d);
        if (d.vy * FIELD_EVERY > 0.25 * k) this.urgent = true;
        // 身後每隔一段留一顆凍住的小冰點
        if (Math.hypot(d.x - d.lastTx, d.y - d.lastTy) > d.nextTrail && d.mass > 300 * k * k && this.specks < p.maxIce * SPECKS_PER_ICE) {
            const t = this.spawn(d.x + rand(-1.5, 1.5) * k, d.y - this.sizeX(d) / 4, this.sizeX(d) * rand(0.18, 0.3), 1, 0);
            t.speck = true; t.ice = 1; t.parent = d;
            d.mass -= t.mass;
            d.lastTx = d.x; d.lastTy = d.y;
            d.nextTrail = rand(10, 18) * k;
            this.specks += 1;
        }
        return true;
    }

    // 走過一段，身後分出一顆小水珠（庫的 split）
    private split(d: WaterDrop) {
        if (d.mass < 1000 * this.k * this.k) return;
        const [w, h] = this.size(d);
        const t = this.spawn(d.x + rand(-5, 5) * this.k, d.y - h / 4, w * rand(0.3, 0.5), 0.2, 0);
        t.sx = 0.1; t.sy = d.vy * 0.01 * 0.6;
        t.parent = d;
        d.mass -= t.mass;
        d.lastTx = d.x; d.lastTy = d.y;
        d.nextTrail = rand(20, 30) * this.k;
    }

    // 停下來了：它擦的那一道記下停的時刻，開始回霧
    private endWipe(d: WaterDrop) {
        if (d.wipe && d.wipe.end === null) d.wipe.end = this.time;
        d.wipe = null;
    }

    // 碰到就合併：大的吃掉小的，動量守恆（庫的 collisionUpdate）。只拿這一幀動過、變大過（或剛放下）的去查
    private collide() {
        const { cells, gw, gh, size: cell } = this.grid, list = this.woken;
        this.woken = [];
        for (const d of list) {
            d.awake = false;
            if (d.dead) continue;
            const cx = Math.floor(d.x / cell), cy = Math.floor(d.y / cell), md = this.mergeDistance(d);
            for (let gy = cy - 1; gy <= cy + 1; gy += 1) for (let gx = cx - 1; gx <= cx + 1; gx += 1) {
                if (gx < 0 || gy < 0 || gx >= gw || gy >= gh) continue;
                for (const o of cells[gx + gy * gw]) {
                    if (o === d || o.dead || o.parent === d || d.parent === o || (d.parent && d.parent === o.parent)) continue;
                    if (Math.hypot(d.x - o.x, d.y - o.y) >= md + this.mergeDistance(o)) continue;
                    const [big, small] = d.mass >= o.mass ? [d, o] : [o, d];
                    const m = big.mass + small.mass;
                    big.vx = (big.vx * big.mass + small.vx * small.mass) / m;
                    big.vy = (big.vy * big.mass + small.vy * small.mass) / m;
                    // 密度按質量平均：拖尾留下的小珠（密度 0.2）並進來一顆比它還輕的水珠時，不會一下子顯得大 5 倍
                    big.density = (big.density * big.mass + small.density * small.mass) / m;
                    big.mass = Math.min(m, this.massCap(big));
                    // 冰按質量平均（大的冰珠吃掉水珠就化掉一些）；沒凍的水珠吃掉冰珠、小冰點，冰就化進水裡，要凍照常停夠了再凍（不繞過上限和時間）。
                    // 小冰點並進別的就不再是小冰點
                    big.ice = big.ice > 0 ? (big.ice * (m - small.mass) + small.ice * small.mass) / m : 0;
                    if (big.ice < 1e-3) big.ice = 0;
                    big.speck = big.speck && small.speck;
                    small.dead = true;
                    this.urgent = true;
                    this.wake(big);
                    if (small === d) break;
                }
                if (d.dead) break;
            }
        }
    }

    /**
     * 吸走挨著這些線段的水珠（每段 5 個數：x0、y0、x1、y1、寬）：水珠邊碰到線段兩邊 pad 以內就算。
     * 只查線段附近幾格；吸走的這一幀不再畫，下一次 step 清掉。
     */
    absorb(segs: readonly number[], pad: number) { this.grid.alongSegments(segs, pad, this.maxR, d => this.sizeX(d) / 4, d => this.kill(d)); }

    /** (x, y) 落在哪顆水珠上：看得見的半徑再加 extra 以內的第一顆，沒有返回 null。 */
    near(x: number, y: number, extra: number): WaterDrop | null { return this.grid.at(x, y, extra, d => this.sizeX(d) / 4); }

    private massCap(d: WaterDrop) { return (this.maxSize * this.k * d.density) ** 2; }

    private mergeDistance(d: WaterDrop) { return this.sizeX(d) * (1 + d.sx) * 0.16; }

    /** 水珠走過的地方把霧擦薄（nebbiaSnowTrails.ts）。 */
    drawFog(ctx: NebbiaSegments, hold: number, refog: number) { this.trails.draw(ctx, this.time, hold, refog); }

    /** 水珠例項（nebbiaDrops.ts 的格式：x、y、寬、高、折射強度、alpha）：看得見的半徑 size/4，四邊形是它的 8 倍。 */
    /** 沒變到要重畫時原樣返回 out、changed 為 false。 */
    instances(out: number[]) {
        this.changed = this.urgent || this.time - this.fieldAt >= FIELD_EVERY;
        if (!this.changed) return out;
        this.urgent = false; this.fieldAt = this.time;
        out.length = 0;
        let maxR = 0;
        for (const d of this.drops) {
            const s = Math.sqrt(Math.max(0, d.mass)) / d.density, w = (d.sx + 1) * s, h = (d.sy + 1) * s;
            if (w < 2 || d.dead) continue;
            out.push(d.x, d.y, w * 2, h * 2, w / 50, 1);
            maxR = Math.max(maxR, w / 4);
        }
        this.maxR = maxR + 2 * this.k;
        return out;
    }
}

