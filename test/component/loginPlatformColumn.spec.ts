import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// test/component/loginPlatformColumn.spec.ts
// 登入視窗平臺列的高亮塊（#913）：8 行平分列高、最後一行取整後的底邊比列表多 1px 時，指標移到最後一行，
// 高亮塊不能把列表撐出捲軸。以前它用取整的 offset* 量，撐出的捲軸又讓行變窄，測量來回切換，
// 佈局階段的 setState 停不下來，React 報更新層數超限，整個介面空白。只有真瀏覽器排版才有這些小數，
// 所以走 dev/probes/loginWindow.probe.tsx。

const WIDTH = 1000;

/** 列表的高，和最後一行按小數、按取整算的底邊。 */
const measure = (list: Locator) => list.evaluate((element) => {
    const rows = element.querySelectorAll<HTMLElement>('[data-row]');
    const last = rows[rows.length - 1];
    const listTop = element.getBoundingClientRect().top + element.clientTop;
    const box = last.getBoundingClientRect();
    return {
        rows: rows.length,
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
        realBottom: box.bottom - listTop,
        roundedBottom: last.offsetTop + last.offsetHeight,
    };
});

/** 找一個視窗高，讓列表正好裝滿 8 行，而最後一行取整後的底邊多出來：報告裡會炸的那幾檔。 */
async function findOverflowingHeight(page: Page, list: Locator): Promise<number> {
    for (let height = 440; height <= 600; height += 1) {
        await page.setViewportSize({ width: WIDTH, height });
        const seen = await measure(list);
        if (seen.scrollHeight === seen.clientHeight && Math.abs(seen.realBottom - seen.clientHeight) < 0.01 && seen.roundedBottom > seen.clientHeight) {
            return height;
        }
    }
    throw new Error('no window height in 440–600 makes the last row round past the list');
}

test('hovering the last of 8 platform rows keeps the window and adds no scrollbar', async ({ page, mount }) => {
    await page.setViewportSize({ width: WIDTH, height: 470 });
    await mount('loginWindow', { count: 8, lang: 'en', motion: 'off' });
    // 登入視窗畫在 #root 外面（portal）。
    const list = page.getByRole('dialog').getByRole('listbox');
    await expect(list.locator('[data-row]')).toHaveCount(8);
    await findOverflowingHeight(page, list);

    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const last = list.locator('[data-row]').last();
    await last.hover();
    await expect(list).toHaveAttribute('aria-activedescendant', await last.getAttribute('id') ?? '');

    expect(errors).toEqual([]);
    await expect(list).toBeVisible();
    const after = await measure(list);
    expect(after.scrollHeight).toBe(after.clientHeight);
    // 高亮塊和行一樣大，落在行上。
    const [highlight, row] = await Promise.all([
        list.locator('> [aria-hidden]').first().evaluate(element => ({ height: parseFloat((element as HTMLElement).style.height) })),
        last.evaluate(element => parseFloat(getComputedStyle(element).height)),
    ]);
    expect(highlight.height).toBeCloseTo(row, 2);
});
