import { expect, test } from '@playwright/test';
import { installBaseState, mockKugouApi, openApp } from './helpers/appFixtures';

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

test('loads only an explicitly selected public SoundCloud track and dismisses its widget', async ({ page }) => {
    test.skip(process.env.VITE_FOLIA_SOUNDCLOUD_WIDGET === 'false', 'Requires the Web Widget to be enabled');
    await installBaseState(page, { kugouMode: 'guest' });
    await page.addInitScript(() => localStorage.setItem('library_suite', 'bravais'));
    await mockKugouApi(page);
    await page.route('https://w.soundcloud.com/player/**', route =>
        route.fulfill({ contentType: 'text/html', body: '<title>Widget routing fixture</title>' }));
    await openApp(page);
    await page.locator('[data-bravais-seam-action="search"]:visible').first().tap();
    await page.locator('input[name="bravais-search"]:visible').fill('Forss Flickermood');
    await page.locator('[data-bravais-seam-action="submit-search"]:visible').tap();
    await page.getByRole('button', { name: 'Official SoundCloud player', exact: true }).tap();
    const dialog = page.getByRole('dialog', { name: 'Official SoundCloud player' });
    const player = dialog.locator('iframe');
    const input = dialog.getByRole('textbox', { name: 'Public SoundCloud track link' });
    const load = dialog.getByRole('button', { name: 'Load the official player' });
    await expect(player).toHaveCount(0);
    await input.fill('https://soundcloud.com/forss/flickermood?secret_token=private');
    await load.tap();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await expect(player).toHaveCount(0);
    await input.fill('https://soundcloud.com/forss/flickermood');
    await load.tap();
    await expect(player).toHaveAttribute('src', 'https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fforss%2Fflickermood&auto_play=false');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('iframe[src*="w.soundcloud.com"]')).toHaveCount(0);
});

// Manual, networked provider acceptance. Unlike the preceding CI-friendly
// routing test, this uses the vendor's real controls and observes only the
// official Widget API's playback clock. No media URLs or samples are read.
test.describe('real SoundCloud controls', () => {
    const proxy = process.env.FOLIA_WIDGET_NETWORK_PROXY;
    if (proxy) test.use({ proxy: { server: proxy, bypass: '127.0.0.1,localhost' } });

    test('plays the labeled public track for over 30 seconds and can pause', async ({ page }) => {
        test.skip(process.env.VITE_FOLIA_SOUNDCLOUD_WIDGET === 'false' || process.env.FOLIA_TRY_REAL_WIDGET !== 'true',
            'Manual real-provider acceptance; requires the Web Widget to be enabled and public SoundCloud network access');
        await installBaseState(page, { kugouMode: 'guest' });
        await page.addInitScript(() => localStorage.setItem('library_suite', 'bravais'));
        await mockKugouApi(page);
        await openApp(page);
        await page.locator('[data-bravais-seam-action="search"]:visible').first().tap();
        await page.locator('input[name="bravais-search"]:visible').fill('Forss Flickermood');
        await page.locator('[data-bravais-seam-action="submit-search"]:visible').tap();
        await page.getByRole('button', { name: 'Official SoundCloud player', exact: true }).tap();
        const dialog = page.getByRole('dialog', { name: 'Official SoundCloud player' });
        await page.addScriptTag({ url: 'https://w.soundcloud.com/player/api.js' });
        type CloudProbe = {
            scPosition?: number;
            SC?: { Widget: ((node: HTMLIFrameElement) => {
                bind(event: string, fn: (event: { currentPosition: number }) => void): void;
            }) & { Events: { PLAY_PROGRESS: string } } };
        };
        await page.evaluate(() => {
            const state = globalThis as typeof globalThis & CloudProbe;
            const sdk = state.SC;
            if (!sdk) throw new Error('The SoundCloud Widget SDK did not initialize');
            const observer = new MutationObserver(() => {
                const element = document.querySelector<HTMLIFrameElement>('iframe[title="Official SoundCloud player"]');
                if (!element) return;
                observer.disconnect();
                sdk.Widget(element).bind(sdk.Widget.Events.PLAY_PROGRESS, event => {
                    state.scPosition = event.currentPosition / 1000;
                });
            });
            observer.observe(document.body, { childList: true, subtree: true });
        });
        await dialog.getByRole('textbox', { name: 'Public SoundCloud track link' }).fill('https://soundcloud.com/forss/flickermood');
        await dialog.getByRole('button', { name: 'Load the official player' }).tap();
        await expect(dialog.locator('iframe')).toBeVisible();
        const frame = dialog.frameLocator('iframe');
        await expect(frame.getByRole('link', { name: 'Flickermood', exact: true })).toHaveAttribute('href', 'https://soundcloud.com/forss/flickermood');
        const play = frame.getByRole('application', { name: 'Play', exact: true });
        const pause = frame.getByRole('application', { name: 'Pause', exact: true });
        await play.tap();
        await expect(pause).toBeVisible();
        const position = () => page.evaluate(() => (globalThis as typeof globalThis & CloudProbe).scPosition ?? -1);
        await expect.poll(position, { timeout: 50_000 }).toBeGreaterThanOrEqual(30);
        await pause.tap();
        await expect(play).toBeVisible();
        const pausedAt = await position();
        await page.waitForTimeout(950);
        expect(Math.abs((await position()) - pausedAt)).toBeLessThan(0.3);
    });
});
