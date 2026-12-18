import { expect, test } from '@playwright/test';
import { installBaseState, mockKugouApi, openApp } from './helpers/appFixtures';
import { APP_VERSION, GUIDE_VERSION_STORAGE_KEY, waitForAppMounted } from '../helpers/appState';

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

test('phone search opens repeatedly without a floating Ponder control', async ({ page }) => {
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
});


test('phone search distinguishes a missing Web backend from empty results', async ({ page }) => {
    await installBaseState(page, { kugouMode: 'guest' });
    await page.addInitScript(() => {
        localStorage.setItem('library_suite', 'bravais');
        localStorage.setItem('active_online_provider_id', 'qq');
    });
    await mockKugouApi(page);
    await page.route('**/api/lyric-proxy?*', route => route.fulfill({
        json: { code: 0, request: { code: 0, data: { body: { item_song: [] } } } },
    }));
    await openApp(page);

    await page.locator('[data-bravais-seam-action="search"]:visible').first().tap();
    await page.locator('input[name="bravais-search"]:visible').fill('test song');
    await page.locator('[data-bravais-seam-action="submit-search"]:visible').tap();
    await expect(page.getByTestId('web-search-source-notice')).toContainText('no backend set up');
    await expect(page.locator('.search-field input')).toHaveValue('test song');
    await expect(page.locator('.search-plane .search-void + p')).toHaveCount(0);
});

test('phone settings keeps the page opaque when switching categories', async ({ page }) => {
    // Do not install the desktop IPC stub or the reduced-motion screenshot fixture.
    await page.addInitScript(({ version, guideKey }) => {
        localStorage.setItem('library_suite', 'grid');
        localStorage.setItem('library_suite_prompt_seen', 'true');
        localStorage.setItem('folia_app_language', 'en');
        localStorage.setItem(guideKey, version);
    }, { version: APP_VERSION, guideKey: GUIDE_VERSION_STORAGE_KEY });
    await mockKugouApi(page);
    await page.goto('/');
    await waitForAppMounted(page);
    let navigations = 0;
    page.on('request', request => {
        if (request.isNavigationRequest() && request.frame() === page.mainFrame()) navigations++;
    });

    await page.getByRole('button', { name: /^(Options|Settings)$/ }).first().tap({ timeout: 12_000 });
    const settings = page.getByRole('dialog', { name: 'Settings', exact: true });
    await expect(settings).toBeVisible();
    await expect(settings).toHaveCSS('opacity', '1');
    await settings.getByTestId('settings-nav-toggle').tap();

    const samples = await page.evaluateHandle(() => {
        const selector = '.st-window .st-page-in';
        const originalPage = document.querySelector(selector);
        const observations: number[] = [];
        // Start measuring on the DOM swap, not on a timer that can expire
        // while Playwright is still waiting for the touch target to settle.
        const observer = new MutationObserver(() => {
            const content = document.querySelector(selector);
            if (!content || content === originalPage) return;
            observer.disconnect();
            const sample = () => {
                observations.push(Number(getComputedStyle(content).opacity));
                if (observations.length < 4) requestAnimationFrame(sample);
            };
            sample();
        });
        observer.observe(document.querySelector('.st-window')!, { childList: true, subtree: true });
        return { observations, stop: () => observer.disconnect() };
    });
    try {
        await settings.getByTestId('settings-nav-drawer').getByRole('button', { name: 'Playback', exact: true }).tap();
        await expect.poll(() => samples.evaluate(({ observations }) => observations.length)).toBe(4);
        expect(await samples.evaluate(({ observations }) => observations)).toEqual([1, 1, 1, 1]);
    } finally {
        await samples.evaluate(({ stop }) => stop());
        await samples.dispose();
    }
    expect(navigations).toBe(0);
});
