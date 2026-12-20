import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// test/component/lyricStaffSection.spec.ts
// 覆蓋歌詞過濾面板裡「開頭製作人員資訊」區塊的接線：策略按鈕和滑塊是不是真的驅動了
// 同一份判定，預覽標記是不是跟著走。判定演算法本身有單測，這裡只證明受控輸入接對了地方，
// 走 dev 元件探針，見 dev/probes/lyricStaffSection.probe.tsx。

const sample = (page: Page, id: 'long-intro' | 'short-intro') => page.locator(`[data-probe-sample="${id}"]`);

const clickPolicy = async (page: Page, label: string) => {
    await sample(page, 'long-intro').getByRole('button', { name: label }).click();
};

test.describe('lyric staff section', () => {
    test('reports a different verdict for a long and a short intro', async ({ mount, page }) => {
        await mount('lyricStaffSection');

        await expect(sample(page, 'long-intro')).toContainText('Shown, spread across the intro');
        await expect(sample(page, 'short-intro')).toContainText('Hidden');
    });

    test('hides the verdict readout when credits are always shown', async ({ mount, page }) => {
        await mount('lyricStaffSection');

        await clickPolicy(page, 'Always show');

        await expect(sample(page, 'long-intro')).not.toContainText('Result for this song');
        // keep 策略下不再刪任何行，兩段歌詞的署名都留在預覽裡。
        await expect(sample(page, 'short-intro').locator('.line-through')).toHaveCount(0);
    });

    test('drops the credit block everywhere when credits are always hidden', async ({ mount, page }) => {
        await mount('lyricStaffSection');

        await clickPolicy(page, 'Always hide');

        await expect(sample(page, 'long-intro')).toContainText('Hidden');
        await expect(sample(page, 'long-intro').locator('.line-through')).toHaveCount(4);
        // 4 條署名 + 中間和塊尾的 4 條分隔行一起走。
        await expect(sample(page, 'short-intro').locator('.line-through')).toHaveCount(8);
    });

    test('raises the intro budget when the minimum dwell time grows', async ({ mount, page }) => {
        await mount('lyricStaffSection');

        const slider = sample(page, 'long-intro').locator('input[type="range"]');
        await slider.fill('4');

        // 4 秒/行 × 5 條署名放不進短前奏，長前奏依然攤得開。
        await expect(sample(page, 'long-intro')).toContainText('Shown, spread across the intro');
        await expect(sample(page, 'short-intro')).toContainText('Hidden');
    });
});

test.describe('lyric filter modal', () => {
    test('re-enables saving once the invalid staff pattern is off screen', async ({ mount, page }) => {
        await mount('lyricFilterModal');

        const save = page.getByRole('button', { name: 'Save' });
        await expect(save).toBeEnabled();

        await page.getByPlaceholder('Leave empty to use the built-in dictionary').fill('[');
        await expect(save).toBeDisabled();

        // 切到「始終顯示」後自定義規則輸入框收起，儲存不該再被一個看不見的錯誤卡住。
        await page.getByRole('button', { name: 'Always show' }).click();
        await expect(save).toBeEnabled();
    });

    // 「刪掉這些行」改成一條條規則以後不再有「啟用行過濾」的總開關與單條表示式（規則列表的增刪由單測覆蓋）；
    // 還留著的那一半：署名的自定義表示式在署名改成「始終顯示」、輸入框收起以後仍然存下來。
    test('keeps the custom staff expression when credits are always shown', async ({ mount, page }) => {
        await mount('lyricFilterModal');

        await page.getByPlaceholder('Leave empty to use the built-in dictionary').fill('^作词');
        await page.getByRole('button', { name: 'Always show' }).click();
        await page.getByRole('button', { name: 'Save' }).click();

        const saved = page.locator('[data-probe-saved-draft]');
        await expect(saved).toHaveAttribute('data-probe-saved-draft', /"staffPolicy":"keep"/);
        await expect(saved).toHaveAttribute('data-probe-saved-draft', /"staffPattern":"\^作词"/);
    });
});

test.describe('lyric staff segmented pickers', () => {
    // 選中態由設定的共用控制元件畫在按鈕裡面的元素上（一個框或一塊底），按鈕自己沒有底色。
    // 每個選項讀的是它用到的文字顏色、看得見的底色和陰影各有哪幾種，不數里面有幾個元素：
    // 選中的那個只是多一個元素、卻什麼都沒畫出來時，三個選項讀出來一樣，這條就不過。
    const readGroupPaint = (page: Page, group: 'policy' | 'absorb') =>
        sample(page, 'long-intro')
            .locator(`[data-staff-${group}-group] button[aria-pressed]`)
            .evaluateAll(nodes => nodes.map((node) => {
                const inks = new Set<string>();
                const fills = new Set<string>();
                for (const element of [node, ...node.querySelectorAll('span')]) {
                    const style = getComputedStyle(element);
                    if (style.opacity === '0') continue;
                    inks.add(style.color);
                    if (style.backgroundColor !== 'rgba(0, 0, 0, 0)') fills.add(style.backgroundColor);
                    if (style.boxShadow !== 'none') fills.add(style.boxShadow);
                }
                return `${[...inks].sort().join(' ')} | ${[...fills].sort().join(' ')}`;
            }));

    for (const group of ['policy', 'absorb'] as const) {
        test(`marks the selected ${group} option distinctly in both themes`, async ({ mount, page }) => {
            await mount('lyricStaffSection');

            for (const theme of ['dark', 'daylight']) {
                if (theme === 'daylight') {
                    await page.locator('[data-probe-toggle-daylight]').click();
                    await expect(page.locator('[data-probe-daylight="true"]')).toBeVisible();
                }

                const paints = await readGroupPaint(page, group);
                expect(paints, `${group} / ${theme}`).toHaveLength(3);
                expect(new Set(paints).size, `${group} / ${theme}`).toBe(2);
            }
        });
    }
});

test.describe('playback lyrics settings', () => {
    test('lists the lyric filtering entry next to the global timing offset', async ({ mount, page }) => {
        await mount('playbackLyricsSettings');

        // A row that opens a dialog is a button named by the row's label; it has no text of its own.
        const lyricsCard = page.locator('section', { hasText: 'Global Timing Offset' }).last();
        const entries = lyricsCard.getByRole('button', { name: /Global Timing Offset|Lyric Filtering/ });

        await expect(entries).toHaveCount(2);
        await expect(entries.nth(1)).toHaveAccessibleName('Lyric Filtering');
    });
});
