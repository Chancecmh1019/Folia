import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { buildServiceStubModule, LOCAL_MUSIC_SERVICE_ROUTE } from '../../dev/probes/homeBehavior/serviceStubModule';
import '../../dev/probes/homeBehavior/probeApi';

// test/component/bravaisLook.spec.ts
// bravais 的透光（B6b③，設計稿 §11），掛真實的 Home（homeBehavior 探針）切到 bravais：
// - 預設實色（2026-10-08 起）：沒有窗、沒有底板，stage 報遮擋；其餘用例先把儲存種成部分透明再掛載；
// - 部分透明：每塊 k 個窗，窗不可點、方向鍵跳過，實色底板只在窗位挖洞；
// - 外觀動作換窗數與迴圈三檔：窗數跟著變，全透明時牆上只剩標題（聚焦卡照常有封面），實色檔沒有底板；
// - 聚焦卡讓位期間區域性底板頂上，落定後收起；
// - 拖動只改底板遮罩的位置，不重建遮罩、不重渲染磁貼。
// B12b：底板改為按塊的 SVG（世界層裡、磁貼之下，沒有 CSS 遮罩）——讓位期間只逐幀重畫聚焦那一塊、洞跟著窗磁貼的即時矩形；
// 拖動時底板隨世界層平移，塊底板與磁貼都不重畫。
// 探針裡沒有 visualizer，窗裡露出的是頁面底色；visualizer 的掛載 / 解除安裝在 e2e 的 bravaisVisualizerMount 裡。

const stage = (page: Page) => page.locator('[data-library-stage="bravais"]');
const plates = (page: Page) => page.locator('[data-bravais-plate-block]');
type CountWindow = Window & { __renderCounts?: Record<string, number>; __plateWrites?: string[]; __reflowError?: number[] };
const plateHoleCounts = (page: Page) => page.evaluate(() => [...new Set([...document.querySelectorAll<SVGSVGElement>('[data-bravais-plate-block]')]
    .map(svg => svg.dataset.bravaisPlateHoles))]);
const runChrome = (page: Page, id: string) => page.evaluate(actionId => window.__homeProbe!.runChrome(actionId), id);
const chromeAvailable = (page: Page) => page.evaluate(() => window.__homeProbe!.chrome()?.available ?? []);

/** 掛 bravais 首頁；`look` 非 null 時先把透光檔位種進儲存（store 在 import 時讀儲存），null 表示不種、走預設檔。 */
/**
 * 資訊條始終透明 2026-10-09 起預設開；這裡的用例看的是牆的透光檔，預設把縫種成實色（`seamClear: false`），
 * `seamClear: null` 時不種、走預設。
 */
const mountBravais = async (mount: (id: string) => Promise<unknown>, page: Page, look: 'solid' | 'partial' | 'clear' | null = 'partial',
    { seamClear = false }: { seamClear?: boolean | null } = {}) => {
    if (look) await page.addInitScript(value => localStorage.setItem('library_wall_look', value), look);
    if (seamClear !== null) await page.addInitScript(value => localStorage.setItem('library_wall_seam_clear', value), String(seamClear));
    await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({
        contentType: 'text/javascript',
        body: buildServiceStubModule(),
    }));
    await mount('homeBehavior');
    await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false), { timeout: 30_000 }).toBe(true);
    await page.evaluate(() => window.__homeProbe!.setSuite('bravais'));
    await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:playlist', { timeout: 15_000 });
    await expect(page.locator('[data-library-card]').first()).toBeAttached();
};

/** 渲染完整（12 個 slot 都在 DOM 裡）的塊，各有幾個窗。 */
const windowsPerRenderedBlock = (page: Page) => page.evaluate(() => {
    const blocks = new Map<string, { slots: number; windows: number }>();
    document.querySelectorAll<HTMLElement>('.bravais-tile[data-bravais-slot]').forEach((tile) => {
        const [column, row] = tile.dataset.bravaisSlot!.split(',');
        const block = blocks.get(`${column},${row}`) ?? { slots: 0, windows: 0 };
        block.slots += 1;
        if (tile.dataset.bravaisKind === 'window') block.windows += 1;
        blocks.set(`${column},${row}`, block);
    });
    return [...new Set([...blocks.values()].filter(block => block.slots === 12).map(block => block.windows))];
});

/** 一張完整在視口裡、沒被縫擋住的磁貼（按選擇器挑）。 */
const visibleSlot = (page: Page, selector: string) => page.evaluate((query) => {
    const seamRect = document.querySelector('[data-bravais-seam]')?.getBoundingClientRect();
    const fits = (rect: DOMRect) => rect.left > 8 && rect.top > 8
        && rect.right < window.innerWidth - 8 && rect.bottom < window.innerHeight - 140
        && (!seamRect || seamRect.width < 1 || rect.right < seamRect.left - 4 || rect.left > seamRect.right + 4);
    const tile = [...document.querySelectorAll<HTMLElement>(query)].find(element => fits(element.getBoundingClientRect()));
    return tile?.dataset.bravaisSlot ?? null;
}, selector);

const tile = (page: Page, slotKey: string) => page.locator(`[data-bravais-slot="${slotKey}"]`);

/** 牆面顆粒噪點疊層（.lattice-root::after）的 display。 */
const noiseOverlay = (page: Page) => stage(page).evaluate(element => getComputedStyle(element, '::after').display);

/** 開啟一張首頁卡片，等集合層的曲目鋪滿牆。 */
const openCollection = async (page: Page) => {
    const slot = await visibleSlot(page, '.bravais-tile[data-library-card]');
    expect(slot).not.toBeNull();
    await tile(page, slot!).locator('article').click();
    await expect(stage(page)).not.toHaveAttribute('data-bravais-layer', 'home:playlist');
    await expect(page.locator('.bravais-tile[data-library-card]')).toHaveCount(0);
    await expect(page.locator('.bravais-tile[data-library-entry]').first()).toBeAttached();
};

/**
 * 每次塊底板的路徑被寫（MutationObserver 的微任務，與寫入同一幀）：記下是哪一塊，並把路徑裡的洞對照塊裡窗磁貼
 * 此刻的實際位置（世界層裡的座標；磁貼越出塊外框的部分先裁掉，洞本來就裁到外框裡）。
 */
const watchPlateWrites = (page: Page, blockKey: string) => page.evaluate((key) => {
    const countWindow = window as CountWindow;
    countWindow.__plateWrites = [];
    countWindow.__reflowError = [];
    // 洞與窗磁貼都按世界層裡的座標量（塊底板與磁貼在同一個世界層裡，各自的 translate + 尺寸），再乘世界層的縮放換成螢幕
    // 畫素：集合頁整層傾斜著，getBoundingClientRect 給的是轉過之後的外接框，拿它對不上。
    const translateOf = (element: Element) => {
        const transform = getComputedStyle(element).transform;
        const matrix = new DOMMatrixReadOnly(transform === 'none' ? undefined : transform);
        return { x: matrix.m41, y: matrix.m42, scale: Math.hypot(matrix.a, matrix.b) };
    };
    type Rect = { left: number; top: number; right: number; bottom: number };
    const MISALIGNED = 99;
    const measure = (svg: SVGSVGElement) => {
        const origin = translateOf(svg);
        const box = { left: origin.x, top: origin.y, right: origin.x + svg.viewBox.baseVal.width, bottom: origin.y + svg.viewBox.baseVal.height };
        // 底板與它蓋著的磁貼在同一個世界層（同一半面牆）裡：只跟這一層裡的窗磁貼比。
        const world = svg.closest('.lattice-world')!;
        const scale = translateOf(world).scale;
        const holes = [...svg.querySelector('path')!.getAttribute('d')!.matchAll(/M(-?[\d.]+) (-?[\d.]+)h(-?[\d.]+)v(-?[\d.]+)/g)]
            .slice(1)
            .map(match => ({
                left: box.left + Number(match[1]),
                top: box.top + Number(match[2]),
                right: box.left + Number(match[1]) + Number(match[3]),
                bottom: box.top + Number(match[2]) + Number(match[4]),
            }));
        const windows: Rect[] = [];
        world.querySelectorAll<HTMLElement>(`.bravais-tile[data-bravais-slot^="${key},"][data-bravais-kind="window"]`).forEach((tile) => {
            const at = translateOf(tile);
            const style = getComputedStyle(tile);
            const rect = { left: at.x, top: at.y, right: at.x + parseFloat(style.width), bottom: at.y + parseFloat(style.height) };
            windows.push({
                left: Math.max(box.left, rect.left),
                top: Math.max(box.top, rect.top),
                right: Math.min(box.right, rect.right),
                bottom: Math.min(box.bottom, rect.bottom),
            });
        });
        // 讓位途中兩張窗磁貼會疊在一起，洞是它們的並集（路徑把並集切成幾條矩形），所以不逐張對矩形：窗磁貼往裡收 1.5 螢幕畫素
        // 的四個角與中心都落在某個洞裡，洞往裡收同樣多的四個角與中心也都落在某張窗磁貼裡——兩邊的並集在 1.5 畫素內重合。
        // 對得上記 0，對不上記 MISALIGNED（下面斷言 < 1.5）。
        const tolerance = 1.5 / scale;
        const probes = (rect: Rect) => (rect.right - rect.left <= tolerance * 2 || rect.bottom - rect.top <= tolerance * 2 ? [] : [
            [rect.left + tolerance, rect.top + tolerance], [rect.right - tolerance, rect.top + tolerance],
            [rect.left + tolerance, rect.bottom - tolerance], [rect.right - tolerance, rect.bottom - tolerance],
            [(rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2],
        ]);
        const covered = (rects: Rect[], [x, y]: number[]) => rects.some(rect => x! >= rect.left && x! <= rect.right && y! >= rect.top && y! <= rect.bottom);
        const aligned = windows.flatMap(probes).every(point => covered(holes, point)) && holes.flatMap(probes).every(point => covered(windows, point));
        const worst = aligned ? 0 : MISALIGNED;
        countWindow.__reflowError!.push(worst);
    };
    new MutationObserver((records) => {
        const written = new Set<SVGSVGElement>();
        for (const record of records) {
            const svg = (record.target as Element).closest<SVGSVGElement>('[data-bravais-plate-block]');
            if (!svg) continue;
            countWindow.__plateWrites!.push(svg.dataset.bravaisPlateBlock!);
            written.add(svg);
        }
        written.forEach(svg => { if (svg.dataset.bravaisPlateBlock === key) measure(svg); });
    }).observe(document.querySelector('[data-library-stage="bravais"]')!, { attributes: true, subtree: true, attributeFilter: ['d'] });
}, blockKey);

test.describe('[bravais] default look', () => {
    test('with nothing stored the info strip is see-through over the solid wall, so the backdrop stays open', async ({ mount, page }) => {
        await mountBravais(mount, page, null, { seamClear: null });
        await expect(stage(page)).toHaveAttribute('data-bravais-look', 'solid');
        await expect(stage(page)).toHaveClass(/\bhas-clear-seam\b/);
        await expect(stage(page)).toHaveClass(/\bis-backdrop-open\b/);
        await expect.poll(() => windowsPerRenderedBlock(page)).toEqual([0]);
    });

    test('with nothing stored the wall is solid: no windows, no plates, the root paints the wall', async ({ mount, page }) => {
        await mountBravais(mount, page, null);
        await expect(stage(page)).toHaveAttribute('data-bravais-look', 'solid');
        await expect(stage(page)).not.toHaveClass(/is-see-through/);
        await expect(plates(page)).toHaveCount(0);
        await expect.poll(() => windowsPerRenderedBlock(page)).toEqual([0]);
        await expect(page.locator('.bravais-tile[data-bravais-see-through], .bravais-tile[data-bravais-kind="window"]')).toHaveCount(0);
        expect(await stage(page).evaluate(element => getComputedStyle(element).backgroundImage)).toContain('radial-gradient');
        // 窗數動作只在部分透明時可用；迴圈檔位從實色進到部分透明。
        await expect.poll(() => chromeAvailable(page)).toContain('wall-look');
        expect(await chromeAvailable(page)).not.toContain('more-windows');
        expect(await runChrome(page, 'wall-look')).toBe(true);
        await expect(stage(page)).toHaveAttribute('data-bravais-look', 'partial');
        await expect.poll(() => windowsPerRenderedBlock(page)).toEqual([3]);
    });
});

test.describe('[bravais] see-through wall', () => {
    test.beforeEach(async ({ mount, page }) => {
        await mountBravais(mount, page);
    });

    test('the partial look inserts three windows per block that cannot be focused', async ({ page }) => {
        await expect(stage(page)).toHaveAttribute('data-bravais-look', 'partial');
        await expect(stage(page)).toHaveClass(/is-see-through/);
        expect(await stage(page).evaluate(element => getComputedStyle(element).backgroundImage)).toBe('none');
        // 牆面的顆粒噪點（全屏 ::after）不畫：否則它壓在窗上，等於給下面的 visualizer 蒙一層噪點。
        expect(await noiseOverlay(page)).toBe('none');
        await expect.poll(() => windowsPerRenderedBlock(page)).toEqual([3]);
        // 底板：每個已掛載的塊一張 SVG（evenodd 路徑 = 外框減去 3 個窗洞），在世界層裡、磁貼之前；整個 stage 沒有 CSS 遮罩。
        await expect(plates(page).first()).toBeAttached();
        const plateShape = await page.evaluate(() => {
            const all = [...document.querySelectorAll<SVGSVGElement>('[data-bravais-plate-block]')];
            return {
                holes: [...new Set(all.map(svg => svg.dataset.bravaisPlateHoles))],
                subpaths: [...new Set(all.map(svg => svg.querySelector('path')!.getAttribute('d')!.match(/M/g)!.length))],
                fillRule: getComputedStyle(all[0].querySelector('path')!).fillRule,
                beforeTiles: all.every(svg => svg.parentElement!.classList.contains('lattice-world')
                    && !svg.previousElementSibling?.classList.contains('bravais-tile')),
                masked: [...document.querySelectorAll('[data-library-stage="bravais"], [data-library-stage="bravais"] *')]
                    .filter(element => getComputedStyle(element).maskImage !== 'none').length,
            };
        });
        expect(plateShape).toEqual({ holes: ['3'], subpaths: [4], fillRule: 'evenodd', beforeTiles: true, masked: 0 });
        await expect(page.locator('.bravais-tile[data-bravais-kind="window"][data-library-card]')).toHaveCount(0);

        // 點窗：不聚焦、不展開、不開啟下一層。
        const windowSlot = await visibleSlot(page, '.bravais-tile[data-bravais-kind="window"]');
        expect(windowSlot).not.toBeNull();
        await tile(page, windowSlot!).locator('article').click();
        await expect(page.locator('[data-bravais-focused]')).toHaveCount(0);
        await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:playlist');

        // 方向鍵在牆上走，永遠不落在窗上。
        await page.locator('.bravais-field').focus();
        for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowRight']) {
            await page.keyboard.press(key);
            await expect(page.locator('[data-bravais-focused]')).toHaveCount(1);
            await expect(page.locator('[data-bravais-focused]')).not.toHaveAttribute('data-bravais-kind', 'window');
        }
    });

    test('chrome actions step the windows and cycle solid, partial and clear', async ({ page }) => {
        await expect.poll(() => chromeAvailable(page)).toEqual(expect.arrayContaining(['wall-look', 'more-windows', 'fewer-windows']));
        expect(await runChrome(page, 'more-windows')).toBe(true);
        await expect.poll(() => windowsPerRenderedBlock(page)).toEqual([4]);
        expect(await runChrome(page, 'fewer-windows')).toBe(true);
        expect(await runChrome(page, 'fewer-windows')).toBe(true);
        await expect.poll(() => windowsPerRenderedBlock(page)).toEqual([2]);

        // 全透明：牆上沒有結構窗，內容磁貼只留標題（2026-10-09 起沒有封面底條），底板在它們上面挖洞。
        expect(await runChrome(page, 'wall-look')).toBe(true);
        await expect(stage(page)).toHaveAttribute('data-bravais-look', 'clear');
        await expect.poll(() => windowsPerRenderedBlock(page)).toEqual([0]);
        await expect.poll(() => plateHoleCounts(page)).toEqual(['12']);
        await expect.poll(() => chromeAvailable(page)).not.toContain('more-windows');
        const seeThrough = page.locator('.bravais-tile[data-bravais-see-through] > article').first();
        await expect(seeThrough).toBeAttached();
        expect(await seeThrough.evaluate(element => element.style.backgroundImage)).toBe('');
        await expect(seeThrough.locator('.bravais-tile-strip')).toHaveCount(0);
        await expect(seeThrough.locator('.lattice-poster-copy strong')).toHaveCount(1);
        expect(await noiseOverlay(page)).toBe('none');

        // 聚焦卡照常顯示封面。
        await openCollection(page);
        const track = await visibleSlot(page, '.bravais-tile[data-library-entry]');
        await tile(page, track!).locator('article').click();
        await expect(tile(page, track!)).toHaveAttribute('data-bravais-expanded', 'true');
        await expect(tile(page, track!)).not.toHaveAttribute('data-bravais-see-through', /.*/);
        expect(await tile(page, track!).locator('article').first().evaluate(element => element.style.backgroundImage)).not.toBe('');

        // 實色：沒有底板、沒有窗，根節點畫牆面。
        expect(await runChrome(page, 'wall-look')).toBe(true);
        await expect(stage(page)).toHaveAttribute('data-bravais-look', 'solid');
        await expect(plates(page)).toHaveCount(0);
        await expect(page.locator('.bravais-tile[data-bravais-see-through], .bravais-tile[data-bravais-kind="window"]')).toHaveCount(0);
        expect(await stage(page).evaluate(element => getComputedStyle(element).backgroundImage)).toContain('radial-gradient');
        // 實色檔照舊有顆粒噪點（與 Lattice 一致）。
        expect(await noiseOverlay(page)).toBe('block');
    });

    test('a focus reflow redraws only its own block plate, with the holes riding on the moving windows', async ({ page }) => {
        await openCollection(page);
        await expect(plates(page).first()).toBeAttached();
        const track = await visibleSlot(page, '.bravais-tile[data-library-entry]');
        const blockKey = track!.split(',').slice(0, 2).join(',');
        // 每次塊底板的路徑被寫：記下是哪一塊，並對照洞與窗磁貼此刻的實際位置（watchPlateWrites）。
        await watchPlateWrites(page, blockKey);
        await tile(page, track!).locator('article').click();
        // 讓位期間：只有聚焦的塊掛著 data-bravais-plate-live；落定後摘掉。
        await expect(page.locator('[data-bravais-plate-live]')).toHaveAttribute('data-bravais-plate-block', blockKey);
        await expect(page.locator('[data-bravais-plate-live]')).toHaveCount(0, { timeout: 3_000 });
        await expect(tile(page, track!)).toHaveAttribute('data-bravais-expanded', 'true');
        const result = await page.evaluate(() => ({
            writes: (window as CountWindow).__plateWrites ?? [],
            error: (window as CountWindow).__reflowError ?? [],
        }));
        // 逐幀重畫的只有這一塊（遠多於落定時的一次），別的塊一次都沒重畫。
        expect(new Set(result.writes)).toEqual(new Set([blockKey]));
        expect(result.writes.length).toBeGreaterThan(5);
        // 洞貼著窗磁貼走：每次寫入時的誤差都在 1.5 螢幕畫素以內（磁貼外框與洞在同一幀裡寫，useBravaisReflowDriver）。
        expect(result.error.length).toBeGreaterThan(5);
        expect(Math.max(...result.error)).toBeLessThan(1.5);
    });

    test('dragging moves the block plates with the world, without redrawing them or re-rendering tiles', async ({ page }) => {
        await expect(plates(page).first()).toBeAttached();
        const field = await page.locator('.bravais-field').boundingBox();
        const x = field!.x + field!.width * 0.25;
        const y = field!.y + field!.height * 0.4;
        /** 拖一段再停穩（末尾原地停幾幀，鬆手時沒有慣性）。 */
        const drag = async (fromX: number, fromY: number, dx: number, dy: number) => {
            await page.mouse.move(fromX, fromY);
            await page.mouse.down();
            for (let step = 1; step <= 12; step += 1) await page.mouse.move(fromX + (dx * step) / 12, fromY + (dy * step) / 12);
            for (let rest = 0; rest < 3; rest += 1) {
                await page.waitForTimeout(40);
                await page.mouse.move(fromX + dx, fromY + dy);
            }
            await page.mouse.up();
        };
        // 縫開口的補間按含開口的可見範圍補裁剪（B12b 修了 B12a 發現 3），掛載落定後的小幅拖動就在已裁剪的範圍裡，
        // 不必再先拖一段讓裁剪跟上。滑鼠先停到起點（進入磁貼的懸停不算拖動的開銷）。
        await page.mouse.move(x, y);
        await page.waitForTimeout(500);
        await page.evaluate(() => {
            const countWindow = window as CountWindow;
            countWindow.__renderCounts = {};
            countWindow.__plateWrites = [];
            new MutationObserver((records) => {
                for (const record of records) {
                    if (record.type === 'attributes') countWindow.__plateWrites!.push('d');
                    record.addedNodes.forEach((node) => {
                        if (node instanceof Element && node.matches('[data-bravais-plate-block]')) countWindow.__plateWrites!.push('added');
                        if (node instanceof Element && node.matches('.bravais-tile')) countWindow.__plateWrites!.push('tile added');
                    });
                }
            }).observe(document.querySelector('[data-library-stage="bravais"]')!, { attributes: true, childList: true, subtree: true, attributeFilter: ['d'] });
        });
        const worldBefore = await page.locator('[data-bravais-half="right"]').evaluate(element => element.style.transform);
        const plateKey = await plates(page).first().getAttribute('data-bravais-plate-block');
        const plate = page.locator(`[data-bravais-plate-block="${plateKey}"]`);
        const firstTile = page.locator(`.bravais-tile[data-bravais-slot^="${plateKey},"]`).first();
        const boxBefore = await plate.boundingBox();
        const tileBefore = await firstTile.boundingBox();
        await drag(x, y, 72, 48);
        const worldAfter = await page.locator('[data-bravais-half="right"]').evaluate(element => element.style.transform);
        const boxAfter = await plate.boundingBox();
        const tileAfter = await firstTile.boundingBox();
        // 底板與磁貼一起隨世界層平移（同一個 transform），自己什麼都不寫。
        expect(worldAfter).not.toBe(worldBefore);
        expect(Math.abs(boxAfter!.x - boxBefore!.x) + Math.abs(boxAfter!.y - boxBefore!.y)).toBeGreaterThan(10);
        expect(boxAfter!.x - boxBefore!.x).toBeCloseTo(tileAfter!.x - tileBefore!.x, 1);
        expect(boxAfter!.y - boxBefore!.y).toBeCloseTo(tileAfter!.y - tileBefore!.y, 1);
        const counts = await page.evaluate(() => ({ renders: (window as CountWindow).__renderCounts ?? {}, writes: (window as CountWindow).__plateWrites ?? [] }));
        // 已裁剪的範圍裡拖動：塊底板不重畫、不新掛塊、不新掛磁貼（沒有重新裁剪），也不重渲染。
        expect(counts.writes).toEqual([]);
        expect(counts.renders.BravaisBlockPlate ?? 0).toBe(0);
        expect(counts.renders.BravaisTile ?? 0).toBe(0);
    });
});

// fb2：窗不是牆面。聚焦卡展開時點窗（結構窗、透明檔有限牆的空 slot）沒有任何反應——聚焦卡仍展開、鍵盤焦點不動、
// 不換層不翻牌、相機不動；拖動結束在窗上也一樣。實色空畫框（實色檔 / 無限牆的空畫框）才算空白牆面，點它收起
// 聚焦卡，讓位那一塊沿同一條彈簧回到原位（逐幀驅動，動著的磁貼掛 data-bravais-reflowing）。

/** 中心點在視口裡（避開縫與底部播放條一帶）、中心點上最上層就是它自己的磁貼（按選擇器挑，可排除某個塊）。 */
const topmostSlot = (page: Page, selector: string, excludeBlock: string | null = null) => page.evaluate(([query, skip]) => {
    const seamRect = document.querySelector('[data-bravais-seam]')?.getBoundingClientRect();
    const tile = [...document.querySelectorAll<HTMLElement>(query)].find((element) => {
        if (skip && element.dataset.bravaisSlot!.startsWith(`${skip},`)) return false;
        const rect = element.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        if (x < 40 || y < 40 || x > window.innerWidth - 40 || y > window.innerHeight - 160) return false;
        if (seamRect && seamRect.width > 0 && x > seamRect.left - 60 && x < seamRect.right + 60) return false;
        const hit = document.elementFromPoint(x, y);
        return Boolean(hit && element.contains(hit));
    });
    return tile?.dataset.bravaisSlot ?? null;
}, [selector, excludeBlock] as const);

const blockOf = (slotKey: string) => slotKey.split(',').slice(0, 2).join(',');
const expanded = (page: Page) => page.locator('.bravais-tile[data-bravais-expanded]');
/** 讓位放完：沒有磁貼還掛著 data-bravais-reflowing（useBravaisReflowDriver 逐幀驅動時掛上，放完摘掉）。 */
const reflowSettled = (page: Page) => expect(page.locator('.bravais-tile[data-bravais-reflowing]')).toHaveCount(0, { timeout: 3_000 });

/** 此刻點不動的那些東西：聚焦卡、鍵盤焦點、DOM 焦點、換層序號、兩半世界層的位置、在跑的翻牌（WAAPI）。 */
const wallSnapshot = (page: Page) => page.evaluate(() => ({
    expanded: document.querySelector<HTMLElement>('.bravais-tile[data-bravais-expanded]')?.dataset.bravaisSlot ?? null,
    focused: document.querySelector<HTMLElement>('.bravais-tile[data-bravais-focused]')?.dataset.bravaisSlot ?? null,
    active: document.activeElement?.closest<HTMLElement>('[data-bravais-slot]')?.dataset.bravaisSlot ?? document.activeElement?.className ?? null,
    shiftSeq: document.querySelector('[data-library-stage="bravais"]')?.getAttribute('data-bravais-shift-seq') ?? null,
    worlds: [...document.querySelectorAll<HTMLElement>('[data-bravais-half]')].map(element => element.style.transform),
    flips: document.getAnimations().filter(animation => typeof CSSTransition === 'undefined' || !(animation instanceof CSSTransition)).length,
}));

test.describe('[bravais] clicking a window', () => {
    test.beforeEach(async ({ mount, page }) => {
        await mountBravais(mount, page);
    });

    test('a window click (or a drag that ends on a window) leaves the focus card, the focus and the camera alone', async ({ page }) => {
        await openCollection(page);
        await expect(stage(page)).not.toHaveAttribute('data-bravais-settling', /.*/, { timeout: 10_000 });
        const track = await topmostSlot(page, '.bravais-tile[data-library-entry]');
        expect(track).not.toBeNull();
        await tile(page, track!).locator('article').click();
        await expect(tile(page, track!)).toHaveAttribute('data-bravais-expanded', 'true');
        await reflowSettled(page);
        await page.waitForTimeout(400);
        const before = await wallSnapshot(page);
        expect(before).toMatchObject({ expanded: track, focused: track, flips: 0 });

        const windowSlot = await topmostSlot(page, '.bravais-tile[data-bravais-kind="window"]', blockOf(track!));
        expect(windowSlot).not.toBeNull();
        await tile(page, windowSlot!).locator('article').click();
        await page.waitForTimeout(300);
        expect(await wallSnapshot(page)).toEqual(before);
        // 也沒有收起：外框上沒有起過渡。
        await reflowSettled(page);

        // 在窗上按下、拖一段、鬆手：只是拖動（相機跟手），鬆手後的殘餘點選不收起聚焦卡、不動焦點。
        const box = (await tile(page, windowSlot!).boundingBox())!;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        for (let step = 1; step <= 8; step += 1) await page.mouse.move(x + step * 6, y + step * 4);
        await page.waitForTimeout(60);
        await page.mouse.move(x + 48, y + 32);
        await page.mouse.up();
        await page.waitForTimeout(300);
        const dragged = await wallSnapshot(page);
        expect(dragged.worlds).not.toEqual(before.worlds);
        expect({ ...dragged, worlds: before.worlds }).toEqual(before);

        // 殘餘點選已經吞掉：接下來點別的歌照常展開（拖動標記沒有殘留在窗上）。
        const other = await topmostSlot(page, '.bravais-tile[data-library-entry]:not([data-bravais-expanded])', blockOf(track!));
        expect(other).not.toBeNull();
        await tile(page, other!).locator('article').click();
        await expect(tile(page, other!)).toHaveAttribute('data-bravais-expanded', 'true');
    });

    test('folding the card back redraws only that block plate, with the holes riding on the returning windows', async ({ page }) => {
        await openCollection(page);
        await expect(stage(page)).not.toHaveAttribute('data-bravais-settling', /.*/, { timeout: 10_000 });
        const track = await topmostSlot(page, '.bravais-tile[data-library-entry]');
        expect(track).not.toBeNull();
        await tile(page, track!).locator('article').click();
        await expect(tile(page, track!)).toHaveAttribute('data-bravais-expanded', 'true');
        await reflowSettled(page);
        await expect(page.locator('[data-bravais-plate-live]')).toHaveCount(0, { timeout: 3_000 });
        const blockKey = blockOf(track!);
        await watchPlateWrites(page, blockKey);
        // Esc 的第一級收起聚焦卡：這一塊沿同一條彈簧歸位，期間塊底板與磁貼同一幀逐幀重畫，放完摘掉 live。
        await page.keyboard.press('Escape');
        await expect(expanded(page)).toHaveCount(0);
        await expect(page.locator('[data-bravais-plate-live]')).toHaveAttribute('data-bravais-plate-block', blockKey);
        await expect(page.locator('[data-bravais-plate-live]')).toHaveCount(0, { timeout: 3_000 });
        await reflowSettled(page);
        const result = await page.evaluate(() => ({
            writes: (window as CountWindow).__plateWrites ?? [],
            error: (window as CountWindow).__reflowError ?? [],
        }));
        expect(new Set(result.writes)).toEqual(new Set([blockKey]));
        expect(result.writes.length).toBeGreaterThan(5);
        expect(Math.max(...result.error)).toBeLessThan(1.5);
    });

    test('a solid empty frame folds the focus card back with the reflow transition', async ({ page }) => {
        // 實色檔：partial → clear → solid。
        expect(await runChrome(page, 'wall-look')).toBe(true);
        expect(await runChrome(page, 'wall-look')).toBe(true);
        await expect(stage(page)).toHaveAttribute('data-bravais-look', 'solid');
        await openCollection(page);
        await expect(stage(page)).not.toHaveAttribute('data-bravais-settling', /.*/, { timeout: 10_000 });
        // 過濾成有限拼貼：結果之外的 slot 是實色空畫框。
        const title = await page.locator('.bravais-tile[data-library-entry] .lattice-poster-copy strong').first().textContent();
        await expect.poll(() => page.evaluate(query => window.__homeProbe!.setQuery(query), title!.trim())).toBe(true);
        await expect(page.locator('.bravais-tile[data-bravais-kind="wall"]').first()).toBeAttached();
        await expect(stage(page)).not.toHaveAttribute('data-bravais-settling', /.*/, { timeout: 10_000 });
        await expect(page.locator('.bravais-tile[data-bravais-kind="window"]')).toHaveCount(0);

        const track = await topmostSlot(page, '.bravais-tile[data-library-entry]');
        expect(track).not.toBeNull();
        await tile(page, track!).locator('article').click();
        await expect(tile(page, track!)).toHaveAttribute('data-bravais-expanded', 'true');
        await reflowSettled(page);
        const frame = await topmostSlot(page, '.bravais-tile[data-bravais-kind="wall"]', blockOf(track!));
        expect(frame).not.toBeNull();
        await tile(page, frame!).locator('article').click();
        await expect(expanded(page)).toHaveCount(0);
        // 收起的那一刻：原來展開的那張正在縮回原位（掛著 data-bravais-reflowing，寬度還在 6×6 與原位之間）。
        const returning = await tile(page, track!).evaluate(element => ({
            reflowing: element.hasAttribute('data-bravais-reflowing'),
            width: element.getBoundingClientRect().width,
        }));
        expect(returning.reflowing).toBe(true);
        // 放完後摘掉，寬度落到原位（比收起那一刻窄）。
        await reflowSettled(page);
        const settledWidth = await tile(page, track!).evaluate(element => element.getBoundingClientRect().width);
        expect(settledWidth).toBeLessThan(returning.width);
    });
});
