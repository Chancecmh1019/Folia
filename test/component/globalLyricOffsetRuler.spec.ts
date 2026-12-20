import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// test/component/globalLyricOffsetRuler.spec.ts
// 全域性時間偏移的刻度尺：中線固定、刻度帶跟手。這些都是只有真實瀏覽器才成立的性質
// （pointer capture 拖動、mask 之後中線仍要可見、刻度帶的 transform 不能吃掉命中區），
// 所以走 dev 元件探針，見 dev/probes/globalLyricOffsetRuler.probe.tsx。

const RULER = '[role="slider"]';
const TAPE = '[role="slider"] .absolute.inset-0 > div';

const readOffset = async (page: Page): Promise<number> => Number(
    await page.locator('[data-probe-offset]').getAttribute('data-probe-offset'),
);

/** 從刻度尺中心水平拖動 dx 畫素 */
async function dragBy(page: Page, dx: number): Promise<void> {
    const box = (await page.locator(RULER).boundingBox())!;
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + dx, y, { steps: 8 });
    await page.mouse.up();
}

test.beforeEach(async ({ mount }) => {
    await mount('globalLyricOffsetRuler');
});

test('刻度带跟手：向右拖动让更小的值落到中线上', async ({ page }) => {
    await dragBy(page, 120);
    const afterRight = await readOffset(page);
    expect(afterRight).toBeLessThan(0);

    await dragBy(page, -240);
    expect(await readOffset(page)).toBeGreaterThan(afterRight);
});

test('中线不被刻度带盖住，也不被边缘遮罩吃掉', async ({ page }) => {
    const box = (await page.locator(RULER).boundingBox())!;

    // 曾經的風險：刻度帶是後插入的定位元素，會蓋在中線之上；邊緣 mask 也可能連中線一起裁掉
    const centerOpacity = await page
        .locator(RULER)
        .locator('div.pointer-events-none.absolute.left-1\\/2.top-0.h-10 > div.flex-1')
        .evaluate(el => Number(getComputedStyle(el).opacity));
    expect(centerOpacity).toBe(1);

    // 中線所在的位置必須仍然由刻度尺自身接收指標事件，拖動才可能從中心起手
    const owner = await page.evaluate(
        ([x, y]) => document.elementFromPoint(x, y)?.closest('[role="slider"]') !== null,
        [box.x + box.width / 2, box.y + box.height / 2],
    );
    expect(owner).toBe(true);
});

test('键盘可细调：方向键 1ms，Shift 加速，Home 归零', async ({ page }) => {
    await page.locator(RULER).focus();

    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    expect(await readOffset(page)).toBe(2);

    await page.keyboard.press('Shift+ArrowLeft');
    expect(await readOffset(page)).toBe(-8);

    await page.keyboard.press('Home');
    expect(await readOffset(page)).toBe(0);
});

test('滚轮调整刻度尺时不连带滚动外层面板', async ({ page }) => {
    const box = (await page.locator(RULER).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 120);

    await expect.poll(() => readOffset(page)).not.toBe(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
