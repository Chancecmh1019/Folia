import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import type { PerfRequest } from '../../dev/probes/bravais-perf/perfConfig';
import type { PerfResult } from '../../dev/probes/bravais-perf/perfStats';
import '../../dev/probes/bravais-perf/probeApi';

// test/component/bravaisPerf.spec.ts
// bravais 牆的效能**迴歸護欄**（B12a），掛的是真實 BravaisStage（bravaisPerf 探針：合成的集合 / 首頁層，沒有 visualizer）。
// 這些不是絕對效能標準——無頭 Chromium、並行 worker 下的幀間隔說明不了真實機器的流暢度（那要換機實測，見
// dev/probes/bravais-perf/README.md）。這裡釘的是**結構不變數**，它們一旦破了，任何機器上都會變慢：
// - 虛擬化：首屏掛的磁貼數與條目數無關（500 與 5000 首一樣多，上限 400），首屏主執行緒塊不隨條目數漲；
// - 整面翻牌只動「視口 + 外擴」裡的磁貼、不超過 400 張，屏外的只換不翻；
// - 小範圍拖動只寫底板遮罩的位置：遮罩不重建、磁貼不重渲染、stage 不提交；大範圍拖動只渲染新進來的磁貼；
// - 聚焦放大每次只重建常數次遮罩，只動兩個塊；換頁籤的整牆出場 / 入場同樣受 400 張的上限約束。
// B12b：底板改為按塊 SVG（隨世界層平移），「遮罩重建」換成「塊底板重畫」（已掛塊的 <path d> 被改寫）：小範圍拖動
// 與換頁籤一次都不重畫，大範圍拖動只新掛塊、不重畫已掛的塊，聚焦放大隻重畫放大 / 收起的那幾塊。drift 不再先空走一圈
// （縫開口補間會按含開口的可見範圍補裁剪）。
// 計數類斷言是精確的（與機器無關）；時間類只比 500 與 5000 的差、兜一個很寬的天花板，數值按本機實測留了餘量
// （實測與依據見各斷言旁的註釋）。

const BASE: PerfRequest = { looks: ['partial'], windows: [3], visualizer: 'none', repeats: 1, warmupMs: 1500, settleMs: 300 };

const mountProbe = async (mount: (id: string) => Promise<unknown>, page: Page) => {
    await mount('bravaisPerf');
    await expect.poll(() => page.evaluate(() => window.__bravaisPerfProbe?.ready() ?? false), { timeout: 30_000 }).toBe(true);
};

const run = async (page: Page, request: PerfRequest): Promise<PerfResult> => {
    const results = await page.evaluate(async (body) => {
        const before = window.__bravaisPerfProbe!.results().length;
        const all = await window.__bravaisPerfProbe!.run(body);
        return all.slice(before);
    }, { ...BASE, ...request });
    expect(results).toHaveLength(1);
    return results[0]!;
};

/** 先空跑一輪丟掉讀數：第一次掛 stage 要付模組求值、CSS、封面解碼的冷啟動。 */
const warmUp = (page: Page) => run(page, { items: [500], scenarios: ['idle'], seconds: 0.5 });

const mountBlock = (result: PerfResult) => Math.max(result.mount.longTaskMaxMs, result.mount.loafMaxMs);

test.describe('[bravais] wall performance guard rails', () => {
    test.beforeEach(async ({ mount, page }) => {
        test.setTimeout(150_000);
        await mountProbe(mount, page);
        await warmUp(page);
    });

    test('the first screen and a whole-wall flip cost the same for 500 and 5000 tracks', async ({ page }) => {
        const small = await run(page, { items: [500], scenarios: ['flip'], seconds: 3.2 });
        const large = await run(page, { items: [5000], scenarios: ['flip'], seconds: 3.2 });
        console.log('PERF bravais flip', JSON.stringify({ small: { mount: small.mount, animation: small.animation, counts: small.counts, motion: small.motion }, large: { mount: large.mount, animation: large.animation, counts: large.counts, motion: large.motion } }));

        // 首屏：掛的磁貼是「視口附近的 slot」，與條目數無關。
        expect(large.mount.tiles).toBeGreaterThan(0);
        expect(large.mount.tiles).toBeLessThanOrEqual(400);
        expect(large.mount.tiles).toBeLessThan(small.mount.tiles * 1.2 + 10);
        // 首屏主執行緒塊：只比兩檔的差（機器忙時兩邊一起慢），再兜一個寬天花板。
        // 本機實測（1440×1100）：單 worker 兩檔 90–130ms；5 個 worker 並行 0–240ms，同一次裡出現過 500 首 0ms、5000 首 157ms
        // （機器忙時某一邊恰好沒碰上長任務），所以差的餘量給到 250ms。迴歸成整表重算（每次掛載對 5000 項做重活）時
        // 5000 首會遠超 400ms 的天花板。
        expect(mountBlock(large) - mountBlock(small)).toBeLessThan(250);
        expect(mountBlock(large)).toBeLessThan(400);

        for (const result of [small, large]) {
            // 進 / 出過濾各翻一次。
            expect(result.animation.triggers).toBeGreaterThanOrEqual(2);
            expect(result.animation.peakAnimated).toBeGreaterThan(0);
            // 翻牌上限（FLIP_MAX_TILES）與「屏外只換不翻」。
            expect(result.animation.peakAnimated).toBeLessThanOrEqual(400);
            expect(result.animation.maxOffscreen).toBe(0);
            // 每張磁貼每次翻牌最多渲染兩次（換層那次 + 轉到 90° 換內容那次），StrictMode 下各算兩次：
            // 渲染次數超過「觸發次數 × 在場磁貼 × 4」說明翻牌期間在逐幀重渲染。
            expect(result.counts.tileRenders).toBeLessThanOrEqual(result.animation.triggers * result.tiles.peak * 4);
        }
        // 5000 首的翻牌不比 500 首多掉幀（有限牆按全量 5000 規劃，但只翻屏內）。
        expect(large.motion.over33 - small.motion.over33).toBeLessThan(6);
        expect(large.motion.loafMaxMs).toBeLessThan(250);
    });

    test('panning inside the culled range writes nothing but the world transforms', async ({ page }) => {
        const drift = await run(page, { items: [5000], scenarios: ['drift'], seconds: 2.5 });
        console.log('PERF bravais drift', JSON.stringify({ counts: drift.counts, motion: drift.motion }));
        expect(drift.motion.frames).toBeGreaterThan(30);
        // 幀狀態直接寫 DOM：塊底板隨世界層平移（不重畫、不新掛）、磁貼不重渲染、沒有新磁貼、stage 不提交。
        expect(drift.counts.plateRedraws).toBe(0);
        expect(drift.counts.platesAdded).toBe(0);
        expect(drift.counts.tileRenders).toBe(0);
        expect(drift.counts.tilesAdded).toBe(0);
        expect(drift.counts.stageCommits).toBe(0);
    });

    test('a long pan renders only the tiles it brings in', async ({ page }) => {
        const pan = await run(page, { items: [5000], scenarios: ['pan'], seconds: 3 });
        console.log('PERF bravais pan', JSON.stringify({ counts: pan.counts, tiles: pan.tiles, motion: pan.motion }));
        // 跨了塊邊界：重新裁剪、帶進新磁貼與新塊的底板——已掛的塊底板一次都不重畫。
        expect(pan.counts.tilesAdded).toBeGreaterThan(0);
        expect(pan.counts.platesAdded).toBeGreaterThan(0);
        expect(pan.counts.plateRedraws).toBe(0);
        // 新掛的磁貼各渲染一次（StrictMode 下兩次），已在場的不重渲染。
        expect(pan.counts.tileRenders).toBeLessThanOrEqual(pan.counts.tilesAdded * 2);
        expect(pan.tiles.peak).toBeLessThanOrEqual(400);
    });

    test('focus expansion and home tab waves stay within their budgets', async ({ page }) => {
        const expand = await run(page, { items: [5000], scenarios: ['expand'], seconds: 3.2 });
        const tab = await run(page, { items: [5000], scenarios: ['tab'], seconds: 2.8 });
        console.log('PERF bravais expand/tab', JSON.stringify({ expand: { counts: expand.counts, animation: expand.animation }, tab: { counts: tab.counts, animation: tab.animation, tiles: tab.tiles } }));

        expect(expand.animation.triggers).toBeGreaterThanOrEqual(3);
        // 放大隻讓位一個塊（12 張）、收起另一個塊：在動的磁貼不超過兩塊。
        expect(expand.animation.peakAnimated).toBeGreaterThan(0);
        expect(expand.animation.peakAnimated).toBeLessThanOrEqual(24);
        // 只重畫放大的塊與收起歸位的那一塊（讓位期間都逐幀）：重畫過的塊都在「展開過聚焦卡」的塊裡，塊數不超過觸發數 + 1。
        expect(expand.counts.plateRedraws).toBeGreaterThan(0);
        expect(expand.counts.strayPlateRedraws).toBe(0);
        expect(expand.counts.plateRedrawBlocks).toBeLessThanOrEqual(expand.animation.triggers + 1);

        expect(tab.animation.triggers).toBeGreaterThanOrEqual(2);
        expect(tab.animation.peakAnimated).toBeGreaterThan(0);
        expect(tab.animation.peakAnimated).toBeLessThanOrEqual(400);
        expect(tab.animation.maxOffscreen).toBe(0);
        // 窗位是結構位、固定在世界座標上：換頁籤不重畫塊底板。
        expect(tab.counts.plateRedraws).toBe(0);
    });
});
