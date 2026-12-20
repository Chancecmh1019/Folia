import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// test/component/playerBottomBar.spec.ts
// 底部基線的定位模式。這裡覆蓋的都是只有真實瀏覽器才暴露的東西：拖動寫 MotionValue 後
// bottom 是否真的生效、定位模式下 pointer-events 有沒有真的擋住 seek、
// 以及可自定義槽位點下去到底調了誰。見 dev/probes/playerBottomBar.probe.tsx。

const ROOT = '[data-probe-positioning]';
const CAPSULE = '.rounded-full.cursor-pointer, .rounded-full.cursor-grab';

const offsetOf = (page: Page) => page.locator(ROOT).getAttribute('data-probe-offset');

async function enterPositioning(page: Page): Promise<void> {
    await page.locator('[data-probe-action="start"]').click();
    await expect(page.locator(ROOT)).toHaveAttribute('data-probe-positioning', 'on');
}

/** 播放入口寫進探針頁用的同一份 store；路徑放變數裡，免得型別檢查去解析瀏覽器裡的模組地址。 */
async function setPlaybackEntryView(page: Page, view: 'player' | 'lattice'): Promise<void> {
    await page.evaluate(async (next) => {
        const modulePath = '/src/stores/usePlaybackEntryViewStore.ts';
        const { usePlaybackEntryViewStore } = await import(modulePath);
        usePlaybackEntryViewStore.getState().setPlaybackEntryView(next);
    }, view);
}

/** 命令面板被請求開啟過幾次（探針裡沒有面板，請求本身就是它會開啟的證據）。 */
async function paletteRequestSeq(page: Page): Promise<number> {
    return page.evaluate(async () => {
        const modulePath = '/src/stores/useAppViewStore.ts';
        const { useAppViewStore } = await import(modulePath);
        return useAppViewStore.getState().commandPaletteRequest.seq as number;
    });
}

/** 等膠囊的 layout spring 停下來，否則量到的是動畫中間幀 */
async function settleCapsule(page: Page): Promise<void> {
    const capsule = page.locator(CAPSULE).first();
    let previous = -1;
    for (let attempt = 0; attempt < 40; attempt += 1) {
        const box = (await capsule.boundingBox())!;
        if (Math.abs(box.y - previous) < 0.5) {
            return;
        }
        previous = box.y;
        await page.waitForTimeout(50);
    }
}

/** 從膠囊中心往上拖 delta 畫素 */
async function dragCapsuleUp(page: Page, delta: number): Promise<void> {
    const box = (await page.locator(CAPSULE).first().boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    // 分幾步移動，framer-motion 的 drag 需要真實的中間 pointermove 才會啟動
    for (let step = 1; step <= 5; step += 1) {
        await page.mouse.move(x, y - (delta * step) / 5);
    }
    await page.mouse.up();
}

test.beforeEach(async ({ mount }) => {
    await mount('playerBottomBar');
});

test.describe('player bottom bar positioning', () => {
    test('starts at the original bottom-8 baseline', async ({ page }) => {
        expect(await offsetOf(page)).toBe('32');
    });

    test('dragging up raises the shared offset by exactly the drag distance', async ({ page }) => {
        await enterPositioning(page);
        await dragCapsuleUp(page, 120);
        expect(Number(await offsetOf(page))).toBe(32 + 120);
    });

    test('the capsule moves once, not twice, for a given drag', async ({ page }) => {
        // 迴歸：膠囊自身的 transform 和外層 lift 如果都在表達同一段位移，螢幕上會走兩倍距離。
        await enterPositioning(page);
        await settleCapsule(page);
        const before = (await page.locator(CAPSULE).first().boundingBox())!;
        await dragCapsuleUp(page, 120);
        await settleCapsule(page);
        const after = (await page.locator(CAPSULE).first().boundingBox())!;
        expect(before.y - after.y).toBeGreaterThan(110);
        expect(before.y - after.y).toBeLessThan(130);
    });

    test('lifting never introduces a transform on the capsule ancestry', async ({ page }) => {
        // 迴歸：一開始位移是用 style.y 做的，非零 transform 會新建 stacking context 並提升
        // 合成層，backdrop-blur 的取樣根和字幕輝光的混合方式隨之改變 —— 表現為「拖完之後
        // 透明度變了」。位置改由 bottom 表達後，拖動不應該讓祖先鏈上多出任何 transform。
        const transformedAncestors = async () => page.evaluate((selector) => {
            let node = document.querySelector(selector)?.parentElement ?? null;
            let count = 0;
            while (node && node !== document.documentElement) {
                if (getComputedStyle(node).transform !== 'none') {
                    count += 1;
                }
                node = node.parentElement;
            }
            return count;
        }, CAPSULE);
        const before = await transformedAncestors();
        await enterPositioning(page);
        await dragCapsuleUp(page, 120);
        await settleCapsule(page);
        expect(await transformedAncestors()).toBe(before);
    });

    test('the capsule stays horizontally centred after lifting', async ({ page }) => {
        // 迴歸：定位層和動畫層一度被合併成一個節點，framer-motion 的 animate 會寫 transform，
        // 整個蓋掉同一節點上 Tailwind 的 -translate-x-1/2，膠囊就丟了居中向右偏出去。
        const centreOffset = async () => {
            const box = (await page.locator(CAPSULE).first().boundingBox())!;
            const viewport = page.viewportSize()!;
            return Math.abs((box.x + box.width / 2) - viewport.width / 2);
        };

        expect(await centreOffset()).toBeLessThan(2);
        await enterPositioning(page);
        await dragCapsuleUp(page, 120);
        await settleCapsule(page);
        expect(await centreOffset()).toBeLessThan(2);
    });

    test('the song card and panel button ride the same baseline', async ({ page }) => {
        await enterPositioning(page);
        await dragCapsuleUp(page, 120);
        // 這些元件共用同一個 MotionValue，偏移量即為共享結果。
        expect(Number(await offsetOf(page))).toBe(152);
    });

    test('other-page bottom actions use the same lift', async ({ page }) => {
        const action = page.getByTestId('grid-list-search-button');
        const providerSwitcher = page.getByTestId('online-provider-switcher');
        await expect(action).toBeVisible();
        await expect(providerSwitcher).toBeVisible();
        await page.waitForTimeout(300);
        const before = (await action.boundingBox())!;
        const providerBefore = (await providerSwitcher.boundingBox())!;
        await enterPositioning(page);
        await dragCapsuleUp(page, 120);
        const after = (await action.boundingBox())!;
        const providerAfter = (await providerSwitcher.boundingBox())!;

        expect(before.y - after.y).toBeCloseTo(120, 0);
        expect(providerBefore.y - providerAfter.y).toBeCloseTo(120, 0);
    });

    test('the offset never drops below the baseline when dragged down', async ({ page }) => {
        await enterPositioning(page);
        const box = (await page.locator(CAPSULE).first().boundingBox())!;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        for (let step = 1; step <= 5; step += 1) {
            await page.mouse.move(x, y + 40 * step);
        }
        await page.mouse.up();
        expect(Number(await offsetOf(page))).toBe(32);
    });

    test('seeking is dead while positioning', async ({ page }) => {
        await enterPositioning(page);
        // 定位模式下整塊內容 pointer-events:none，點在進度條上不應該產生 seek
        await page.locator(CAPSULE).first().click({ position: { x: 200, y: 60 }, force: true });
        expect(await page.locator(ROOT).getAttribute('data-probe-seeks')).toBe('0');
    });

    test('committing writes the dragged offset back', async ({ page }) => {
        await enterPositioning(page);
        await dragCapsuleUp(page, 120);
        const dragged = Number(await offsetOf(page));
        await page.getByRole('button', { name: /save|保存/i }).click();
        await expect(page.locator(ROOT)).toHaveAttribute('data-probe-positioning', 'off');
        expect(Number(await page.locator(ROOT).getAttribute('data-probe-committed'))).toBe(dragged);
    });

    test('escape cancels and rolls the offset back', async ({ page }) => {
        await enterPositioning(page);
        await dragCapsuleUp(page, 120);
        await page.keyboard.press('Escape');
        await expect(page.locator(ROOT)).toHaveAttribute('data-probe-positioning', 'off');
        expect(await offsetOf(page)).toBe('32');
    });
});

test.describe('capsule navigation', () => {
    test('clicking the seek control does not activate capsule navigation', async ({ page }) => {
        await page.locator(CAPSULE).first().hover();
        await page.locator('input[type="range"]').click({ position: { x: 120, y: 3 } });

        expect(Number(await page.locator(ROOT).getAttribute('data-probe-seeks'))).toBeGreaterThan(0);
        await expect(page.locator(ROOT)).toHaveAttribute('data-probe-player-navigations', '0');
    });

    test('clicking the capsule hot area activates its configured destination', async ({ page }) => {
        // 播放入口設成歌曲牆時，播放頁上點膠囊仍然去牆；只有本來是空操作的那一下才改成開命令面板。
        await setPlaybackEntryView(page, 'lattice');
        const capsule = page.locator(CAPSULE).first();
        await expect(capsule).toBeVisible();

        // Hit the capsule padding rather than the transparent range input.
        await capsule.click({ position: { x: 20, y: 2 } });

        await expect(page.locator(ROOT)).toHaveAttribute('data-probe-player-navigations', '1');
        expect(await paletteRequestSeq(page)).toBe(0);
    });

    test('on the player page the capsule hot area opens the command palette instead', async ({ page }) => {
        await setPlaybackEntryView(page, 'player');
        const capsule = page.locator(CAPSULE).first();
        await expect(capsule).toBeVisible();

        await capsule.click({ position: { x: 20, y: 2 } });

        await expect.poll(() => paletteRequestSeq(page)).toBe(1);
        await expect(page.locator(ROOT)).toHaveAttribute('data-probe-player-navigations', '0');
    });

    test('dragging along the capsule, just off the 6px seek track, does not open the palette (#1056)', async ({ page }) => {
        await setPlaybackEntryView(page, 'player');
        const capsule = page.locator(CAPSULE).first();
        await expect(capsule).toBeVisible();
        await capsule.hover();
        await settleCapsule(page);
        // 真實滑鼠：按在進度條正上方几畫素的膠囊空白處，橫著拖開再鬆開，瀏覽器照常在膠囊上補發 click。
        const track = (await page.locator('input[type="range"]').first().boundingBox())!;
        const y = track.y - 12;
        await page.mouse.move(track.x + 10, y);
        await page.mouse.down();
        for (let step = 1; step <= 6; step += 1) {
            await page.mouse.move(track.x + 10 + step * 15, y);
        }
        await page.mouse.up();

        expect(await paletteRequestSeq(page)).toBe(0);
        await expect(page.locator(ROOT)).toHaveAttribute('data-probe-player-navigations', '0');

        // 下一次按在膠囊本身上的點選照常開面板，手抖挪了幾畫素也算點。
        const point = { x: track.x + 10, y };
        await page.mouse.move(point.x, point.y);
        await page.mouse.down();
        await page.mouse.move(point.x + 4, point.y + 2);
        await page.mouse.up();
        await expect.poll(() => paletteRequestSeq(page)).toBe(1);
    });

    test('a click that follows a press on the seek track lands nowhere else (#1056)', async ({ page }) => {
        await setPlaybackEntryView(page, 'player');
        await expect(page.locator(CAPSULE).first()).toBeVisible();
        // 按在進度條上，補發的 click 卻落到了膠囊上（拖動中進度條被換掉時就是這樣）。
        await page.evaluate(() => {
            const range = document.querySelector('input[type="range"]')!;
            range.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', pointerId: 1 }));
            range.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'mouse', pointerId: 1 }));
            range.closest('.rounded-full.cursor-pointer')!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
        });
        expect(await paletteRequestSeq(page)).toBe(0);

        // 鍵盤和讀屏發的 click 沒有按下（detail 為 0），哪怕上一下按在進度條上也照常放行。
        await page.evaluate(() => {
            const range = document.querySelector('input[type="range"]')!;
            range.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', pointerId: 1 }));
            (range.closest('.rounded-full.cursor-pointer') as HTMLElement).click();
        });
        await expect.poll(() => paletteRequestSeq(page)).toBe(1);
    });

    test('a touch tap on the collapsed capsule only unfolds it', async ({ page }) => {
        await setPlaybackEntryView(page, 'player');
        // 觸屏上點收起的膠囊是展開它的手勢：按下時膠囊還收著，這一下不能直接彈出命令面板。
        await page.locator(CAPSULE).first().evaluate(element => {
            element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', pointerId: 7 }));
            element.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', pointerId: 7 }));
            (element as HTMLElement).click();
        });

        expect(await paletteRequestSeq(page)).toBe(0);
    });
});

test.describe('bottom subtitle', () => {
    const SUBTITLE = '[data-probe-subtitle-host] .absolute.left-0.right-0';

    const subtitleBottom = (page: Page) => page.locator(SUBTITLE)
        .evaluate(el => Number.parseFloat(getComputedStyle(el).bottom));

    test('sits one capsule clearance above the baseline by default', async ({ page }) => {
        expect(await subtitleBottom(page)).toBeCloseTo(112, 0);
    });

    test('follows the baseline while dragging, without lagging behind', async ({ page }) => {
        // 抬高量必須跟手：字幕若走 spring 會落後於另外三個元件，看起來不同步
        await enterPositioning(page);
        await dragCapsuleUp(page, 120);
        expect(await subtitleBottom(page)).toBeCloseTo(112 + 120, 0);
    });

    test('eases to the baseline when the control bar leaves, rather than jumping', async ({ page }) => {
        // 迴歸：bottom 從 animate 挪到 style 時丟過 spring，讓位變成瞬間跳變
        await page.locator('[data-probe-action="toggle-chrome"]').click();

        const samples = await page.evaluate(async (selector) => {
            const el = document.querySelector(selector)!;
            const seen: number[] = [];
            const start = performance.now();
            while (performance.now() - start < 800) {
                seen.push(Number.parseFloat(getComputedStyle(el).bottom));
                await new Promise(requestAnimationFrame);
            }
            return seen;
        }, SUBTITLE);

        // 跳變的話中間值恰好是 0 個（同一幀內從 112 直接到 32），所以只要採到中間態就說明有過渡。
        // 閾值取 2 而不是更大，是為了在並行跑、掉幀的機器上也不誤報。
        const intermediate = samples.filter(v => v > 33 && v < 111);
        expect(intermediate.length).toBeGreaterThanOrEqual(2);
        expect(samples[samples.length - 1]).toBeCloseTo(32, 0);
    });
});

test.describe('preview isolation', () => {
    const PREVIEW = '[data-probe-subtitle-preview] .absolute.left-0.right-0';

    test('a subtitle outside the player tree ignores the lifted baseline', async ({ page }) => {
        // 同一個字幕元件也長在 VisPlayground、Theme Park 預覽和 OBS 瀏覽器源裡。
        // 它們沒有底欄，讀播放頁的偏移量只會讓預覽莫名其妙地抬高。
        const previewBottom = () => page.locator(PREVIEW)
            .evaluate(el => Number.parseFloat(getComputedStyle(el).bottom));

        expect(await previewBottom()).toBeCloseTo(112, 0);
        await enterPositioning(page);
        await dragCapsuleUp(page, 120);
        expect(await previewBottom()).toBeCloseTo(112, 0);
    });
});

test.describe('player control slots', () => {
    test('default slots still run loop and the lyrics timeline', async ({ page }) => {
        await page.locator(CAPSULE).first().hover();
        // 迴圈按鈕的名字跟隨當前模式，不再是固定的"迴圈模式"。
        await page.getByRole('button', { name: /^(loop (all|one|off)|列表循环|单曲循环|关闭循环)$/i }).click();
        expect(await page.locator(ROOT).getAttribute('data-probe-slot-hits')).toBe('loop');
    });

    test('a reassigned slot runs the new action', async ({ page }) => {
        await page.locator('[data-probe-action="slot-like"]').click();
        await page.locator(CAPSULE).first().hover();
        await page.getByRole('button', { name: /^(like|喜爱)$/i }).click();
        expect(await page.locator(ROOT).getAttribute('data-probe-slot-hits')).toBe('like');
    });

    test('an interface slot goes grey when its command is unavailable', async ({ page }) => {
        // 首頁、Personal FM 等場景下這些命令跑不起來；按鈕必須置灰，
        // 而不是可點但靜默無響應。
        await page.locator('[data-probe-action="slot-queue"]').click();
        await page.locator('[data-probe-action="block-commands"]').click();
        await page.locator(CAPSULE).first().hover();

        const queueButton = page.getByRole('button', { name: /play queue|播放队列/i });
        await expect(queueButton).toBeDisabled();
        await queueButton.click({ force: true });
        expect(await page.locator(ROOT).getAttribute('data-probe-slot-hits')).toBe('');
    });

    test('an interface slot goes through the command palette, not a panel tab', async ({ page }) => {
        await page.locator('[data-probe-action="slot-queue"]').click();
        await page.locator(CAPSULE).first().hover();
        await page.getByRole('button', { name: /play queue|播放队列/i }).click();
        expect(await page.locator(ROOT).getAttribute('data-probe-slot-hits')).toBe('cmd:queue');
    });
});
