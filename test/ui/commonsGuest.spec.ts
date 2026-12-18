import { expect, test, type Page } from '@playwright/test';
import { installBaseState, mockKugouApi, openApp } from './helpers/appFixtures';

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

const apiRoute = /^https:\/\/commons\.wikimedia\.org\/w\/api\.php/;
const audioUrl = 'https://upload.wikimedia.org/wikipedia/commons/2/24/Mozart_-_Eine_kleine_Nachtmusik_-_1._Allegro.ogg';

async function openSearch(page: Page, enabled: boolean) {
    await installBaseState(page, { kugouMode: 'guest' });
    await page.addInitScript(() => localStorage.setItem('library_suite', 'bravais'));
    await page.route('**/runtime-config.js', route => route.fulfill({
        contentType: 'application/javascript',
        body: `window.__FOLIA_RUNTIME_CONFIG__={commonsRecordingsGuest:${enabled}};`,
    }));
    await mockKugouApi(page);
    await openApp(page);
    await page.locator('[data-bravais-seam-action="search"]:visible').first().tap();
    await page.locator('input[name="bravais-search"]:visible').fill('Mozart');
    await page.locator('[data-bravais-seam-action="submit-search"]:visible').tap();
    await expect(page.locator('.search-field input')).toHaveValue('Mozart');
}

async function mockRecording(page: Page, revision: string) {
    await page.route(apiRoute, route => {
        const headers = {
            'access-control-allow-origin': '*',
            'access-control-allow-headers': 'api-user-agent',
            'access-control-allow-methods': 'GET',
        };
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        return route.fulfill({ headers, json: {
            query: { pages: [{ ns: 6, pageid: 3536953, imageinfo: [{
                sha1: revision, mime: 'application/ogg', url: audioUrl,
                extmetadata: {
                    LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/2.0' },
                    AttributionRequired: { value: 'true' }, Restrictions: { value: '' },
                },
            }] }] },
        } });
    });
}

async function openRecording(page: Page) {
    await page.locator('.search-sources').getByRole('button', { name: 'Wikimedia Commons', exact: true }).tap();
    const result = page.locator('.search-row').filter({ hasText: 'Eine kleine Nachtmusik' });
    await expect(result).toContainText('Advent Chamber Orchestra');
    await expect(result.getByRole('button', { name: 'Add to queue' })).toHaveCount(0);
    await result.getByRole('button', { name: 'Open licensed recording' }).tap();
    return page.getByRole('dialog').filter({ hasText: 'Eine kleine Nachtmusik' });
}

test('the Commons source is absent by default in touch search', async ({ page }) => {
    await openSearch(page, false);
    await expect(page.locator('.search-sources').getByRole('button', { name: 'Wikimedia Commons', exact: true })).toHaveCount(0);
});

test('verified audio retains credits and can be closed by keyboard in a touch viewport', async ({ page }) => {
    await mockRecording(page, 'ef24a6787216716226ece3f97c33c36ec484295b');
    let audioRequests = 0;
    await page.route(audioUrl, route => { audioRequests += 1; return route.abort(); });
    await openSearch(page, true);
    const panel = await openRecording(page);
    await expect(panel.getByRole('link', { name: 'CC BY-SA 2.0' })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by-sa/2.0');
    await expect(panel).toContainText('Roxanna Pavel Goldstein');
    await expect(panel.locator('audio')).toHaveAttribute('src', audioUrl);
    await expect(panel.locator('audio')).toHaveAttribute('preload', 'none');
    expect(audioRequests).toBe(0);
    await panel.getByRole('button', { name: 'Close', exact: true }).press('Enter');
    await expect(panel).toHaveCount(0);
    await expect(page.locator('.search-field input')).toBeVisible();
});

test('a changed recording revision cannot acquire a player', async ({ page }) => {
    await mockRecording(page, 'changed-audio');
    await openSearch(page, true);
    const panel = await openRecording(page);
    await expect(panel.getByRole('status')).toContainText('This recording cannot be played here.');
    await expect(panel.locator('audio')).toHaveCount(0);
    await expect(panel.getByRole('link', { name: 'Open the recording and credits' })).toBeVisible();
});
