import { expect, test } from '@playwright/test';
import { installBaseState, mockKugouApi, openApp } from './helpers/appFixtures';

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

test('keeps an explicit official embed isolated from Folia search results', async ({ page }) => {
    test.skip(process.env.VITE_FOLIA_YOUTUBE_EMBED !== 'true', 'Requires the opt-in Web player build');
    await installBaseState(page, { kugouMode: 'guest' });
    await page.addInitScript(() => localStorage.setItem('library_suite', 'bravais'));
    await mockKugouApi(page);
    const externalLoads: string[] = [];
    await page.route('https://www.youtube-nocookie.com/embed/**', route => {
        externalLoads.push(route.request().url());
        // Only verify Folia navigation and iframe ownership here, not media playback.
        return route.fulfill({ contentType: 'text/html', body: '<title>Iframe fixture</title>' });
    });
    await openApp(page);
    await page.locator('[data-bravais-seam-action="search"]:visible').first().tap();
    await page.locator('input[name="bravais-search"]:visible').fill('PENTAGON Coward');
    await page.locator('[data-bravais-seam-action="submit-search"]:visible').tap();
    await page.getByRole('button', { name: 'Official YouTube player', exact: true }).tap();
    const dialog = page.getByRole('dialog', { name: 'Official YouTube player', exact: true });
    const player = dialog.locator('iframe');
    const input = dialog.getByRole('textbox', { name: 'YouTube Music or YouTube link' });
    const load = dialog.getByRole('button', { name: 'Load the official player' });
    await expect(player).toHaveCount(0);
    await input.fill('https://www.youtube.com.evil.test/watch?v=Ggaks-34Fuc');
    await load.tap();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await expect(player).toHaveCount(0);
    await input.fill('https://music.youtube.com/watch?v=Ggaks-34Fuc');
    await load.tap();
    await expect(player).toHaveAttribute('src', /\/embed\/Ggaks-34Fuc\?playsinline=1&controls=1$/);
    await expect.poll(() => externalLoads.length).toBe(1);
    await input.fill('https://www.youtube.com/watch?v=ZEjlls0-4Ag');
    await load.tap();
    await expect(player).toHaveAttribute('src', /\/embed\/ZEjlls0-4Ag\?/);
    await expect.poll(() => externalLoads.length).toBe(2);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('iframe[src*="youtube-nocookie.com"]')).toHaveCount(0);
});
