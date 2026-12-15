import { expect, test } from '@playwright/test';
import { installBaseState, mockKugouApi, openApp } from './helpers/appFixtures';

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

test('phone search opens repeatedly while Ponder stays in Settings Help', async ({ page }) => {
    await installBaseState(page, { kugouMode: 'guest' });
    await page.addInitScript(() => {
        localStorage.setItem('library_suite', 'bravais');
        // Upgraded devices may still have the old toggle turned on.
        localStorage.setItem('ponder_touch_button', 'on');
    });
    await mockKugouApi(page);
    await openApp(page);

    const bulb = page.getByTestId('page-ponder-touch-button');
    const search = page.locator('[data-bravais-seam-action="search"]:visible').first();
    const input = page.locator('input[name="bravais-search"]:visible');
    for (let repeat = 0; repeat < 2; repeat += 1) {
        await search.tap();
        await expect(input).toBeVisible();
        await input.fill('Folia search test');
        await expect(input).toHaveValue('Folia search test');
        await expect(bulb).toHaveCount(0);
        await page.locator('[data-bravais-seam-action="close-search"]:visible').first().tap();
        await expect(input).toHaveCount(0);
    }

    await page.locator('[data-bravais-seam-action="settings"]:visible').first().tap();
    await page.getByTestId('help-page-ponder').tap();
    await expect(page.getByTestId('ponder-navigation')).toBeVisible();
    await expect(bulb).toHaveCount(0);
});
