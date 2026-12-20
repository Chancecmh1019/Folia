import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// test/component/ponderHint.spec.ts
// 思索的進入鏈路。這裡覆蓋的全是只有真實瀏覽器才暴露的東西：600ms/400ms 兩個時間門、
// 膠囊到底能不能被點到、G 在輸入框裡有沒有漏進去，以及游標跟隨有沒有真的繞開 React。
// 見 dev/probes/ponderHint.probe.tsx。

/** mount fixture 的結構型別，照 automixTransitionSwitches.spec.ts。 */
type Mount = (component: string) => Promise<unknown>;

const STATE = '[data-probe-state]';
const CAPSULE = '[data-testid="ponder-hint-capsule"]';
const STAGE = '[data-testid="ponder-stage"]';
const TOGGLE = '[data-testid="panel-toggle"]';

const hoveredOf = (page: Page) => page.locator(STATE).getAttribute('data-probe-hovered');

/** 把指標放到替身開關中心，並留在那裡。 */
async function hoverToggle(page: Page): Promise<{ x: number; y: number }> {
    const box = (await page.locator(TOGGLE).boundingBox())!;
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.move(point.x, point.y);
    return point;
}

test.beforeEach(async ({ mount }) => {
    await (mount as unknown as Mount)('ponderHint');
});

test.describe('悬停提示', () => {
    test('不到 600ms 不出胶囊，满了才出', async ({ page }) => {
        await hoverToggle(page);

        await page.waitForTimeout(350);
        await expect(page.locator(CAPSULE)).toHaveCount(0);
        expect(await hoveredOf(page)).toBe('');

        await expect(page.locator(CAPSULE)).toBeVisible({ timeout: 2000 });
        expect(await hoveredOf(page)).toBe('panel-slide');
    });

    test('指针离开后胶囊消失', async ({ page }) => {
        await hoverToggle(page);
        await expect(page.locator(CAPSULE)).toBeVisible({ timeout: 2000 });

        await page.mouse.move(5, 5);
        await expect(page.locator(CAPSULE)).toHaveCount(0);
        expect(await hoveredOf(page)).toBe('');
    });

    test('胶囊不可点击：点它命中的是底下的开关', async ({ page }) => {
        const point = await hoverToggle(page);
        await expect(page.locator(CAPSULE)).toBeVisible({ timeout: 2000 });

        // 膠囊在游標右下 12px，所以這一點正落在它身上。
        await page.mouse.click(point.x + 20, point.y + 20);

        await expect(page.locator(CAPSULE)).toHaveCSS('pointer-events', 'none');
        // 點選穿透到了替身開關，計數加一。
        await expect(page.locator(STATE)).toHaveAttribute('data-probe-clicks', '1');
    });

    test('可见性设为关闭时连提示都不出', async ({ page }) => {
        await page.locator('[data-probe-visibility="off"]').click();
        await hoverToggle(page);

        await page.waitForTimeout(900);
        await expect(page.locator(CAPSULE)).toHaveCount(0);
        expect(await hoveredOf(page)).toBe('');
    });

    test('帮助导航页内的悬停提示不被页面遮住', async ({ page }) => {
        await page.locator('[data-probe-open-navigation]').click();

        const navigation = page.locator('[data-testid="ponder-navigation"]');
        await expect(navigation).toBeVisible();
        await page.locator('[data-ponder-nav-target="panel-slide"]').hover();
        const capsule = page.locator(CAPSULE);
        await expect(capsule).toBeVisible({ timeout: 2000 });

        const layers = await Promise.all([
            navigation.evaluate(element => Number(getComputedStyle(element).zIndex)),
            capsule.evaluate(element => Number(getComputedStyle(element).zIndex)),
        ]);
        expect(layers[1]).toBeGreaterThan(layers[0]);
    });
});

test.describe('和悬停说明一起', () => {
    test('说明出来时胶囊让开，不叠在说明和它说的东西上；按住 G 说明收起，胶囊回来', async ({ page }) => {
        const anchor = page.locator('[data-probe-tooltip-anchor]');
        const box = (await anchor.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        const tooltip = page.getByRole('tooltip');
        await expect(tooltip).toBeVisible({ timeout: 2000 });
        // 懸停滿 600ms，目標已經認出來了，膠囊仍不出。
        await expect.poll(() => hoveredOf(page), { timeout: 2000 }).toBe('side-panel');
        await page.waitForTimeout(300);
        await expect(page.locator(CAPSULE)).toHaveCount(0);

        await page.keyboard.down('g');
        await expect(tooltip).toHaveCount(0);
        await expect(page.locator(CAPSULE)).toBeVisible();
        await page.keyboard.up('g');
    });

    test('说明还没出来时先按住 G，说明就不再出来，不打断按住 G', async ({ page }) => {
        const anchor = page.locator('[data-probe-tooltip-anchor]');
        const box = (await anchor.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.keyboard.down('g');
        // 說明的懸停延遲是 400ms：過了它還不該出來。
        await page.waitForTimeout(700);
        await expect(page.getByRole('tooltip')).toHaveCount(0);
        await page.keyboard.up('g');
    });
});

test.describe('长按 G', () => {
    test('不到 400ms 松手会取消', async ({ page }) => {
        await hoverToggle(page);
        await expect(page.locator(CAPSULE)).toBeVisible({ timeout: 2000 });

        await page.keyboard.down('g');
        await page.waitForTimeout(150);
        await page.keyboard.up('g');

        await page.waitForTimeout(500);
        await expect(page.locator(STAGE)).toHaveCount(0);
        expect(await page.locator(STATE).getAttribute('data-probe-session')).toBe('');
    });

    test('按满 400ms 打开教程层', async ({ page }) => {
        await hoverToggle(page);
        await expect(page.locator(CAPSULE)).toBeVisible({ timeout: 2000 });

        await page.keyboard.down('g');
        await expect(page.locator(STAGE)).toBeVisible({ timeout: 2000 });
        await page.keyboard.up('g');

        // 教程開著時膠囊必須讓位。
        await expect(page.locator(CAPSULE)).toHaveCount(0);
    });

    test('Esc 退出教程层', async ({ page }) => {
        await hoverToggle(page);
        await expect(page.locator(CAPSULE)).toBeVisible({ timeout: 2000 });
        await page.keyboard.down('g');
        await expect(page.locator(STAGE)).toBeVisible({ timeout: 2000 });
        await page.keyboard.up('g');

        await page.keyboard.press('Escape');
        await expect(page.locator(STAGE)).toHaveCount(0);
    });

    test('屏幕上的下一关键帧会停住时间线，退出按钮关闭教程', async ({ page }) => {
        await hoverToggle(page);
        await expect(page.locator(CAPSULE)).toBeVisible({ timeout: 2000 });
        await page.keyboard.down('g');
        await expect(page.locator(STAGE)).toBeVisible({ timeout: 2000 });
        await page.keyboard.up('g');

        // 觸屏沒有方向鍵：這對按鈕是關鍵幀跳轉唯一按得準的入口，跳完要停在那一拍上。
        await page.locator('[data-testid="ponder-next-keyframe"]').click();
        await page.waitForTimeout(1200);
        const fill = page.locator('[data-testid="ponder-progress-fill"]');
        const settled = await fill.getAttribute('style');
        await page.waitForTimeout(800);
        expect(await fill.getAttribute('style')).toBe(settled);
        await expect(page.locator(`${STAGE} .lucide-play`)).toHaveCount(1);

        await page.locator('[data-testid="ponder-exit"]').click();
        await expect(page.locator(STAGE)).toHaveCount(0);
    });

    test('焦点在输入框时 G 只是打字，不开教程', async ({ page }) => {
        await page.locator('[data-probe-input]').click();
        await page.keyboard.type('g');

        await page.waitForTimeout(600);
        await expect(page.locator(STAGE)).toHaveCount(0);
        await expect(page.locator('[data-probe-input]')).toHaveValue('g');
    });
});

test.describe('guardrails', () => {
    test('移动 100 次指针不产生任何 PonderHost 重渲染', async ({ page }) => {
        await hoverToggle(page);
        await expect(page.locator(CAPSULE)).toBeVisible({ timeout: 2000 });

        await page.evaluate(() => {
            (window as unknown as { __renderCounts?: Record<string, number> }).__renderCounts = {};
        });

        const box = (await page.locator(TOGGLE).boundingBox())!;
        for (let step = 0; step < 100; step += 1) {
            await page.mouse.move(box.x + 2 + (step % 20), box.y + 2 + (step % 10));
        }

        const counts = await page.evaluate(() => (
            (window as unknown as { __renderCounts?: Record<string, number> }).__renderCounts ?? {}
        ));
        expect(counts.PonderHost ?? 0).toBe(0);
    });
});

test.describe('章节', () => {
    /** 開啟教程層並停在第一章。 */
    async function openStage(page: Page): Promise<void> {
        await hoverToggle(page);
        await expect(page.locator(CAPSULE)).toBeVisible({ timeout: 2000 });
        await page.keyboard.down('g');
        await expect(page.locator(STAGE)).toBeVisible({ timeout: 2000 });
        await page.keyboard.up('g');
    }

    test('[ ] 在章节之间循环切换', async ({ page }) => {
        await openStage(page);
        const counter = page.locator(STAGE).getByText('1 / 3').first();
        await expect(counter).toBeVisible();

        await page.keyboard.press(']');
        await expect(page.locator(STAGE).getByText('2 / 3').first()).toBeVisible();

        await page.keyboard.press('[');
        await expect(page.locator(STAGE).getByText('1 / 3').first()).toBeVisible();

        // 往回越界繞到最後一章。
        await page.keyboard.press('[');
        await expect(page.locator(STAGE).getByText('3 / 3').first()).toBeVisible();
    });

    test('一章播完出「下一章」箭头，点它进入下一章', async ({ page }) => {
        await openStage(page);
        // 切到最短的那一章（鍵盤那章）再等它播完，省去第一章的十幾秒。
        await page.keyboard.press(']');
        await page.keyboard.press(']');
        await expect(page.locator(STAGE).getByText('3 / 3').first()).toBeVisible();

        // 末章不該有「下一章」箭頭，只有一行靜默提示。
        await expect(page.locator('[data-testid="ponder-chapters-done"]')).toBeVisible({ timeout: 30000 });
        await expect(page.locator('[data-testid="ponder-next-chapter"]')).toHaveCount(0);

        // 回到第一章，播完應當給出指向第二章的按鈕。
        await page.keyboard.press(']');
        await expect(page.locator(STAGE).getByText('1 / 3').first()).toBeVisible();
        const next = page.locator('[data-testid="ponder-next-chapter"]');
        await expect(next).toBeVisible({ timeout: 40000 });
        await next.click();
        await expect(page.locator(STAGE).getByText('2 / 3').first()).toBeVisible();
    });
});
