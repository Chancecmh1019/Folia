import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { buildServiceStubModule, LOCAL_MUSIC_SERVICE_ROUTE } from '../../dev/probes/homeBehavior/serviceStubModule';
import '../../dev/probes/homeBehavior/probeApi';
import { spring } from 'framer-motion';
import { WALL_REFLOW_SPRING } from '../../src/components/wall/wallReflowMotion';

// test/component/wallReflowMotion.spec.ts
// 塊內讓位的運動（設計稿 §7「聚焦卡」、§11.3）：bravais 點開歌曲磁貼展開成 6×6 聚焦卡時，被換位的磁貼與 Lattice 上
// 點海報放大時走同一條彈簧——不過沖、不回彈（2026-10-08 之前 bravais 是帶回彈的 cubic-bezier，每張換位的磁貼都會
// 「彈一下」）。兩邊各逐幀取樣一次塊裡磁貼的位置與尺寸（世界單位，不含相機平移），斷言：
// - 每條變化的量單調趨近目標，從不越過；
// - 走到離目標 0.5 個單位以內的時刻 ≈ 這條彈簧把這段位移走到差 0.5 以內的時刻（springReachMs），兩邊同一個時長。
// bravais 還量收起（同一條過渡回原位）與換到另一塊（舊塊收回、新塊展開同時過渡）。

type Sample = { t: number; rects: Record<string, [number, number, number, number]> };
type SamplerWindow = Window & { __reflowSamples?: Sample[]; __reflowSampling?: boolean };

/**
 * 在頁面裡按 rAF 逐幀記下選中元素的 [x, y, 寬, 高]（世界單位）。bravais 的外框由 useBravaisReflowDriver 逐幀寫，讀計算樣式；Lattice 的
 * 海報由 framer 每幀寫內聯樣式（transform 裡還帶懸停抬起的 scaleX / scaleY，只取平移）。
 */
const startSampling = (page: Page, kind: 'bravais' | 'lattice') => page.evaluate((which) => {
    const samplerWindow = window as SamplerWindow;
    const samples: Sample[] = [];
    samplerWindow.__reflowSamples = samples;
    samplerWindow.__reflowSampling = true;
    const readBravais = () => {
        const rects: Sample['rects'] = {};
        document.querySelectorAll<HTMLElement>('.bravais-tile[data-bravais-slot]').forEach((element) => {
            const style = getComputedStyle(element);
            const matrix = new DOMMatrixReadOnly(style.transform === 'none' ? undefined : style.transform);
            rects[element.dataset.bravaisSlot!] = [matrix.m41, matrix.m42, parseFloat(style.width), parseFloat(style.height)];
        });
        return rects;
    };
    const readLattice = () => {
        const rects: Sample['rects'] = {};
        document.querySelectorAll<HTMLElement>('.lattice-poster[data-instance-id]').forEach((element) => {
            const transform = element.style.transform;
            const x = Number(/translateX\((-?[\d.]+)px\)/.exec(transform)?.[1] ?? 0);
            const y = Number(/translateY\((-?[\d.]+)px\)/.exec(transform)?.[1] ?? 0);
            rects[element.dataset.instanceId!] = [x, y, parseFloat(element.style.width), parseFloat(element.style.height)];
        });
        return rects;
    };
    const read = which === 'bravais' ? readBravais : readLattice;
    /** 兩幀之間有沒有哪個量變了（同一批磁貼裡比）。 */
    const changed = (previous: Sample['rects'], next: Sample['rects']) => Object.keys(next).some((key) => {
        const before = previous[key];
        return before !== undefined && next[key]!.some((value, index) => Math.abs(value - before[index]!) > 0.001);
    });
    // 採到動起來、再連續 20 幀（約 330ms）不動為止（載入重時點選與起步都可能晚），最多 5s。
    const started = performance.now();
    let moved = false;
    let still = 0;
    samples.push({ t: started, rects: read() });
    const tick = (now: number) => {
        const sample = { t: now, rects: read() };
        const moving = changed(samples.at(-1)!.rects, sample.rects);
        samples.push(sample);
        moved ||= moving;
        still = moving ? 0 : still + 1;
        if ((moved && still >= 20) || now - started > 5_000) samplerWindow.__reflowSampling = false;
        else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
}, kind);

const collectSamples = async (page: Page) => {
    await expect.poll(() => page.evaluate(() => (window as SamplerWindow).__reflowSampling), { timeout: 15_000 }).toBe(false);
    return page.evaluate(() => (window as SamplerWindow).__reflowSamples ?? []);
};

/**
 * 一條軌跡。真正的起步落在 (startedAt, startedBy] 裡（起步前最後一幀到第一幀動了），走到目標 0.5 以內落在
 * (reachedAfter, reachedAt] 裡——載入重時幀間隔會拉長，所以時長按區間比，不按單幀。
 */
type Track = {
    key: string; channel: number; from: number; to: number; overshoot: number; reverse: number;
    startedAt: number; startedBy: number; reachedAfter: number; reachedAt: number | null;
};

/** 把取樣拆成每張磁貼每個量的一條軌跡，只留真的動了（≥ 40 單位）的那些。 */
const tracksOf = (samples: Sample[]): Track[] => {
    const first = samples[0]!;
    const last = samples.at(-1)!;
    const tracks: Track[] = [];
    for (const key of Object.keys(first.rects)) {
        const series = samples.map(sample => sample.rects[key]).filter((rect): rect is Sample['rects'][string] => Boolean(rect));
        if (series.length !== samples.length) continue;
        for (let channel = 0; channel < 4; channel += 1) {
            const from = first.rects[key]![channel]!;
            const to = last.rects[key]![channel]!;
            if (Math.abs(to - from) < 40) continue;
            const direction = Math.sign(to - from);
            let overshoot = 0;
            let reverse = 0;
            let startedAt = Number.NaN;
            let startedBy = Number.NaN;
            let reachedAfter = Number.NaN;
            let reachedAt: number | null = null;
            for (let index = 1; index < samples.length; index += 1) {
                const value = series[index]![channel]!;
                const previous = series[index - 1]![channel]!;
                // 越過目標多少、往回走了多少（都按運動方向算）。
                overshoot = Math.max(overshoot, (value - to) * direction);
                reverse = Math.max(reverse, (previous - value) * direction);
                // 起步時刻取上一幀（真正的起點落在兩幀之間）。
                if (Number.isNaN(startedAt) && Math.abs(value - from) > 0.01) {
                    startedAt = samples[index - 1]!.t;
                    startedBy = samples[index]!.t;
                }
                if (reachedAt === null && Math.abs(value - to) <= 0.5) {
                    reachedAfter = samples[index - 1]!.t;
                    reachedAt = samples[index]!.t;
                }
            }
            tracks.push({ key, channel, from, to, overshoot, reverse, startedAt, startedBy, reachedAfter, reachedAt });
        }
    }
    return tracks;
};

/**
 * 不過沖、單調，且走到目標附近的時刻與彈簧對得上。`lateSlack`：允許比彈簧晚多少毫秒——Lattice 的 framer 動畫在主執行緒上
 * 逐幀推進，載入重（並行 worker）時會比牆鍾落後幾幀，對照時放寬這一側；bravais 傾斜著的牆同樣放寬（TILTED_LATE_SLACK_MS）。
 */
const expectLatticeSpring = (tracks: Track[], label: string, lateSlack = 0) => {
    expect(tracks.length, `${label}: something moved`).toBeGreaterThan(2);
    for (const track of tracks) {
        const name = `${label} ${track.key}[${track.channel}] ${track.from}→${track.to}`;
        expect(track.overshoot, `${name} overshoot`).toBeLessThanOrEqual(0.05);
        expect(track.reverse, `${name} reverse`).toBeLessThanOrEqual(0.05);
        expect(track.reachedAt, `${name} reached`).not.toBeNull();
        const expected = springReachMs(Math.abs(track.to - track.from));
        // 按幀量到的時長區間：最短 = 起步最晚、到達最早；最長 = 起步最早、到達最晚。再放 30ms（過渡的起步時間晚一幀定）。
        const shortest = track.reachedAfter - track.startedBy;
        const longest = track.reachedAt! - track.startedAt;
        const span = `${Math.round(shortest)}–${Math.round(longest)}ms vs ${expected}ms`;
        // 不比彈簧快：
        expect(expected, `${name}: ${span}`).toBeLessThanOrEqual(longest + 30);
        // 不比彈簧慢（Lattice 對照放寬 lateSlack）：
        expect(expected + lateSlack, `${name}: ${span}`).toBeGreaterThanOrEqual(shortest - 30);
    }
};

/** 讓位彈簧把位移 distance 走到離目標 0.5 個單位以內的毫秒數（framer 的同一條彈簧，按毫秒取）。 */
const springReachMs = (distance: number) => {
    const generator = spring({ stiffness: WALL_REFLOW_SPRING.stiffness, damping: WALL_REFLOW_SPRING.damping, keyframes: [0, distance] });
    let time = 0;
    while (Math.abs(distance - generator.next(time).value) > 0.5) time += 1;
    return time;
};

/**
 * 歌單頁的牆是傾斜著量的（出廠就是這樣）。讓位由 rAF 逐幀寫、按牆鍾取值，本身不會慢；但無頭瀏覽器是軟體渲染，傾斜的層
 * 逐幀合成慢、幀間隔被拉長，取樣（也是按幀）讀到的總晚一兩幀。與 Lattice 對照同樣放寬「不比彈簧慢」這一側；不過沖、單調、
 * 不比彈簧快照舊不放。
 */
const TILTED_LATE_SLACK_MS = 150;

test.describe('[bravais] focus reflow motion', () => {
    const stage = (page: Page) => page.locator('[data-library-stage="bravais"]');
    const tile = (page: Page, slotKey: string) => page.locator(`[data-bravais-slot="${slotKey}"]`);
    const blockOf = (slotKey: string) => slotKey.split(',').slice(0, 2).join(',');
    const inBlock = (block: string) => (track: Track) => blockOf(track.key) === block;
    /** 中心點在視口裡（避開縫與底部一帶）、最上層就是它自己的歌曲磁貼，可排除一塊。 */
    const topmostTrack = (page: Page, excludeBlock: string | null = null) => page.evaluate((skip) => {
        const seamRect = document.querySelector('[data-bravais-seam]')?.getBoundingClientRect();
        const found = [...document.querySelectorAll<HTMLElement>('.bravais-tile[data-library-entry]')].find((element) => {
            if (skip && element.dataset.bravaisSlot!.startsWith(`${skip},`)) return false;
            const rect = element.getBoundingClientRect();
            const x = rect.left + rect.width / 2;
            const y = rect.top + rect.height / 2;
            if (x < 40 || y < 40 || x > window.innerWidth - 40 || y > window.innerHeight - 160) return false;
            if (seamRect && seamRect.width > 0 && x > seamRect.left - 60 && x < seamRect.right + 60) return false;
            const hit = document.elementFromPoint(x, y);
            return Boolean(hit && element.contains(hit));
        });
        return found?.dataset.bravaisSlot ?? null;
    }, excludeBlock);

    test.beforeEach(async ({ mount, page }) => {
        await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({ contentType: 'text/javascript', body: buildServiceStubModule() }));
        await mount('homeBehavior');
        await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false), { timeout: 30_000 }).toBe(true);
        await page.evaluate(() => window.__homeProbe!.setSuite('bravais'));
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:playlist', { timeout: 15_000 });
        const card = page.locator('.bravais-tile[data-library-card]').first();
        await expect(card).toBeAttached();
        await expect(stage(page)).not.toHaveAttribute('data-bravais-settling', /.*/, { timeout: 10_000 });
        // 進一個集合（歌曲鋪滿牆）。
        const slot = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.bravais-tile[data-library-card]')].find((element) => {
            const rect = element.getBoundingClientRect();
            return rect.left > 8 && rect.top > 8 && rect.right < window.innerWidth - 400 && rect.bottom < window.innerHeight - 140;
        })?.dataset.bravaisSlot ?? null);
        expect(slot).not.toBeNull();
        await tile(page, slot!).locator('article').click();
        await expect(page.locator('.bravais-tile[data-library-entry]').first()).toBeAttached();
        await expect(stage(page)).not.toHaveAttribute('data-bravais-settling', /.*/, { timeout: 10_000 });
        // 歌單頁整層傾斜著（縫張開時 −4°）：等它轉到位再量。
        await page.waitForTimeout(1300);
    });

    test('expanding, folding back and switching blocks all ride the Lattice spring, without overshoot', async ({ page }) => {
        const track = await topmostTrack(page);
        expect(track).not.toBeNull();
        const block = blockOf(track!);
        /** 讓位放完（每段取樣前都等上一段放完）：沒有磁貼還掛著 data-bravais-reflowing。 */
        const reflowSettled = () => expect(page.locator('.bravais-tile[data-bravais-reflowing]')).toHaveCount(0, { timeout: 5_000 });

        // 展開：塊裡換位的磁貼（含展開的那張）。
        await startSampling(page, 'bravais');
        await tile(page, track!).locator('article').click();
        await expect(tile(page, track!)).toHaveAttribute('data-bravais-expanded', 'true');
        const expandTracks = tracksOf(await collectSamples(page)).filter(inBlock(block));
        expectLatticeSpring(expandTracks, 'expand', TILTED_LATE_SLACK_MS);
        // 展開的那張自己的寬高也走同一條彈簧。
        expect(expandTracks.some(item => item.key === track && item.channel >= 2)).toBe(true);

        await reflowSettled();
        // 換到另一塊：舊塊收回、新塊展開，兩塊同時、同一條彈簧。
        const other = await topmostTrack(page, block);
        expect(other).not.toBeNull();
        await startSampling(page, 'bravais');
        await tile(page, other!).locator('article').click();
        await expect(tile(page, other!)).toHaveAttribute('data-bravais-expanded', 'true');
        const switchTracks = tracksOf(await collectSamples(page));
        const returning = switchTracks.filter(inBlock(block));
        const opening = switchTracks.filter(inBlock(blockOf(other!)));
        expectLatticeSpring(returning, 'switch: old block', TILTED_LATE_SLACK_MS);
        expectLatticeSpring(opening, 'switch: new block', TILTED_LATE_SLACK_MS);
        // 同時起步：兩塊的起步時刻相差不到兩幀。
        expect(Math.abs(Math.min(...returning.map(item => item.startedAt)) - Math.min(...opening.map(item => item.startedAt)))).toBeLessThan(40);

        await reflowSettled();
        // 收起（Esc）：這一塊沿同一條彈簧回到原位。
        await startSampling(page, 'bravais');
        await page.keyboard.press('Escape');
        await expect(page.locator('.bravais-tile[data-bravais-expanded]')).toHaveCount(0);
        expectLatticeSpring(tracksOf(await collectSamples(page)).filter(inBlock(blockOf(other!))), 'collapse', TILTED_LATE_SLACK_MS);
    });
});

test.describe('[lattice] poster expansion motion (the reference)', () => {
    test('expanding a poster rides the reflow spring, without overshoot', async ({ mount, page }) => {
        const wall = await mount('lattice');
        // 過了開場的落位波次。
        await page.waitForTimeout(1200);
        await wall.locator('.lattice-field').press('Escape');
        await page.keyboard.press('ArrowRight');
        await expect(wall.locator('.lattice-poster.is-focused')).toBeFocused();
        await page.waitForTimeout(1200);
        await startSampling(page, 'lattice');
        await page.keyboard.press(' ');
        await expect(wall.locator('.lattice-poster.is-expanded')).toHaveCount(1);
        expectLatticeSpring(tracksOf(await collectSamples(page)), 'lattice expand', 150);
    });
});
