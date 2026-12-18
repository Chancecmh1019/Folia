import { expect, test, type Page } from '@playwright/test';
import { installBaseState, mockKugouApi, openApp } from './helpers/appFixtures';

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

async function openSearch(page: Page, enabled: boolean) {
    await installBaseState(page, { kugouMode: 'guest' });
    await page.addInitScript(() => localStorage.setItem('library_suite', 'bravais'));
    await page.route('**/runtime-config.js', route => route.fulfill({
        contentType: 'application/javascript',
        body: `window.__FOLIA_RUNTIME_CONFIG__={appleMusicWeb:${enabled}};`,
    }));
    await mockKugouApi(page);
    await openApp(page);
    await page.locator('[data-bravais-seam-action="search"]:visible').first().tap();
    await page.locator('input[name="bravais-search"]:visible').fill('PENTAGON Coward');
    await page.locator('[data-bravais-seam-action="submit-search"]:visible').tap();
    await expect(page.locator('.search-field input')).toHaveValue('PENTAGON Coward');
}

test('Apple Music is absent without an explicit configured Web gateway', async ({ page }) => {
    await openSearch(page, false);
    await expect(page.getByRole('button', { name: 'Search Apple Music' })).toHaveCount(0);
});

test('configured Web search requires explicit sign-in and stops a delayed preview', async ({ page }) => {
    await page.addInitScript(() => {
        const events: string[] = [];
        const player = {
            storefrontId: 'us', isAuthorized: false, isPlaying: false, nowPlayingItem: { id: '' },
            currentPlaybackDuration: 0, currentPlaybackTime: 0,
            async authorize() { events.push('authorize'); this.isAuthorized = true; },
            async unauthorize() { this.isAuthorized = false; },
            async setQueue({ song }: { song: string }) { events.push('queue:' + song); this.nowPlayingItem.id = song; },
            async play() { this.isPlaying = true; events.push('play'); },
            async pause() { this.isPlaying = false; events.push('pause'); },
            async stop() { this.isPlaying = false; events.push('stop'); },
            async seekToTime(time: number) { this.currentPlaybackTime = time; events.push('seek:' + time); },
        };
        Object.assign(window, { __musicKitFixtureEvents: events, __musicKitFixturePlayer: player,
            MusicKit: { configure: async () => player } });
    });
    await page.route('**/api/apple-music/developer-token', route => route.fulfill({
        json: { developerToken: 'fixture.token.signature', expiresAt: Math.floor(Date.now() / 1000) + 3600 },
    }));
    let searched = '';
    await page.route('https://api.music.apple.com/v1/catalog/us/search?*', route => {
        const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization',
            'access-control-allow-methods': 'GET' };
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        searched = new URL(route.request().url()).searchParams.get('term') ?? '';
        return route.fulfill({ headers, json: { results: { songs: { data: [{
            id: '6803792435', type: 'songs', attributes: { name: 'Coward', artistName: 'PENTAGON',
                albumName: 'Coward - Single', durationInMillis: 212000,
                playParams: { id: '6803792435', kind: 'song' } },
        }] } } } });
    });
    await openSearch(page, true);
    await page.getByRole('button', { name: 'Search Apple Music' }).tap();
    const dialog = page.getByRole('dialog', { name: 'Apple Music' });
    const events = () => page.evaluate(() => Reflect.get(window, '__musicKitFixtureEvents') as string[]);
    await expect(dialog.getByRole('button', { name: 'Connect Apple Music' })).toBeEnabled();
    expect(await events()).toEqual([]);
    expect(searched).toBe('');
    await dialog.getByRole('button', { name: 'Connect Apple Music' }).tap();
    await expect(dialog.getByText('Coward', { exact: true })).toBeVisible();
    expect(searched).toBe('PENTAGON Coward');
    await dialog.getByRole('button', { name: 'Play', exact: true }).tap();
    await expect.poll(events).toEqual(['authorize', 'queue:6803792435', 'play']);
    await expect(dialog.getByRole('button', { name: 'Forward 10 seconds' })).toBeDisabled();
    await page.evaluate(() => { Reflect.get(window, '__musicKitFixturePlayer').currentPlaybackDuration = 30; });
    await expect(dialog.getByRole('status')).toContainText('No preview will be substituted');
    await expect.poll(events).toContain('stop');
});
