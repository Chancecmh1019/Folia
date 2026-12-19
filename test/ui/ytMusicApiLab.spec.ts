import { expect, test } from '@playwright/test';
import { installBaseState, mockKugouApi } from './helpers/appFixtures';
import { waitForAppMounted } from '../helpers/appState';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const qaOrigin = 'https://folia-native-audio-qa.folia-one.pages.dev';
const apiOrigin = 'https://ytmusic-lab.example.invalid';
const local = 'http://127.0.0.1:' + (process.env.CI ? '4174' : '4173');
const ids = Array.from({ length: 10 }, (_, index) => 'FOLIAQA' + String(index + 1).padStart(4, '0'));

/** Original, synthesized 159-second WAV fixture. No commercial audio is requested or bundled. */
function fixtureWav() {
    const rate = 8000;
    const duration = 159;
    const dataSize = rate * duration;
    const buffer = Buffer.alloc(44 + dataSize);
    buffer.write('RIFF', 0);
    buffer.writeUInt32LE(buffer.length - 8, 4);
    buffer.write('WAVEfmt ', 8);
    buffer.writeUInt32LE(16, 16);
    buffer.writeUInt16LE(1, 20);
    buffer.writeUInt16LE(1, 22);
    buffer.writeUInt32LE(rate, 24);
    buffer.writeUInt32LE(rate, 28);
    buffer.writeUInt16LE(1, 32);
    buffer.writeUInt16LE(8, 34);
    buffer.write('data', 36);
    buffer.writeUInt32LE(dataSize, 40);
    for (let i = 0; i < dataSize; i++) {
        buffer[44 + i] = Math.round(128 + 90 * Math.sin(2 * Math.PI * 440 * i / rate));
    }
    return buffer;
}
const audio = fixtureWav();

test('the actual Folia guest search reaches native audio, supports Range/seek and repeated track switches', async ({ page }) => {
    await installBaseState(page, { kugouMode: 'guest' });
    await page.addInitScript(() => localStorage.setItem('library_suite', 'bravais'));
    const mediaRequests: Array<{ id: string; status: number; range: string | null }> = [];
    const externalRequests: string[] = [];

    // This app is served by the local Vite server but retains the QA hostname in Chromium.
    // Its hard production origin gate remains untouched and real Pages/YouTube are never contacted.
    await page.route('**/*', route => {
        const url = route.request().url();
        externalRequests.push(url);
        return route.abort();
    });
    await page.route(qaOrigin + '/**', async route => {
        const url = new URL(route.request().url());
        if (url.pathname === '/runtime-config.js') {
            return route.fulfill({
                contentType: 'application/javascript',
                body: 'window.__FOLIA_RUNTIME_CONFIG__={ytMusicApiLab:true,ytMusicApiBase:"' + apiOrigin + '"};',
            });
        }
        const target = local + url.pathname + url.search;
        const response = await route.fetch({ url: target });
        return route.fulfill({ response });
    });
    await page.route(apiOrigin + '/**', async route => {
        const url = new URL(route.request().url());
        const cors = {
            'access-control-allow-origin': '*',
            'access-control-allow-methods': 'GET, OPTIONS',
            'access-control-allow-headers': 'range,content-type',
            'access-control-expose-headers': 'content-range,content-length,accept-ranges',
        };
        if (route.request().method() === 'OPTIONS') {
            return route.fulfill({ status: 204, headers: cors });
        }
        if (url.pathname === '/health') {
            return route.fulfill({ headers: cors, json: { status: 'online', service: 'YouTube Music REST API' } });
        }
        if (url.pathname === '/api/search') {
            return route.fulfill({ headers: cors, json: {
                results: ids.map((id, i) => ({
                    id, title: 'Folia Lab Tone ' + (i + 1), artists: [{ name: 'Folia QA' }],
                    album: 'Synthetic audio tests', durationText: '2:39',
                })),
            } });
        }
        const match = url.pathname.match(/^\/api\/stream\/(FOLIAQA\d{4})$/u);
        if (!match || !ids.includes(match[1])) {
            return route.fulfill({ status: 404, headers: cors });
        }
        const range = route.request().headers()['range'] ?? null;
        let start = 0;
        let end = audio.length - 1;
        const found = range?.match(/^bytes=(\d+)-(\d*)$/u);
        if (found) {
            start = Number(found[1]);
            end = found[2] ? Math.min(Number(found[2]), end) : end;
        }
        if (start > end || start >= audio.length) {
            return route.fulfill({ status: 416, headers: { ...cors, 'content-range': 'bytes */' + audio.length } });
        }
        const status = found ? 206 : 200;
        const chunk = audio.subarray(start, end + 1);
        mediaRequests.push({ id: match[1], status, range });
        return route.fulfill({
            status,
            body: chunk,
            headers: {
                ...cors, 'content-type': 'audio/wav', 'accept-ranges': 'bytes',
                'content-length': String(chunk.length),
                ...(found ? { 'content-range': 'bytes ' + start + '-' + end + '/' + audio.length } : {}),
            },
        });
    });
    await mockKugouApi(page);
    await page.goto(qaOrigin + '/', { waitUntil: 'domcontentloaded' });
    await waitForAppMounted(page);

    await page.locator('[data-bravais-seam-action="search"]:visible').first().tap();
    await page.locator('input[name="bravais-search"]:visible').fill('Folia Lab Tone');
    await page.locator('[data-bravais-seam-action="submit-search"]:visible').tap();
    const source = page.locator('.search-sources').getByRole('button', { name: /YT-Music-API/u });
    await expect(source).toBeVisible({ timeout: 20_000 });
    await source.tap();
    const first = page.locator('.search-row').filter({ hasText: 'Folia Lab Tone 1' }).first();
    await expect(first).toBeVisible();
    await first.getByRole('button', { name: /play/i }).first().tap();

    await expect.poll(async () => page.locator('audio').evaluateAll(nodes =>
        nodes.some(n => n instanceof HTMLAudioElement && n.currentSrc.includes('/api/stream/FOLIAQA0001'))),
    { timeout: 20_000 }).toBe(true);

    await expect.poll(async () => page.locator('audio').evaluateAll(nodes =>
        nodes.some(n => n instanceof HTMLAudioElement && n.currentSrc.includes('FOLIAQA0001') &&
            n.duration > 158 && n.duration < 160 && n.readyState >= 2)),
    { timeout: 20_000 }).toBe(true);

    await page.locator('audio').evaluateAll(nodes => {
        const a = nodes.find((n): n is HTMLAudioElement =>
            n instanceof HTMLAudioElement && n.currentSrc.includes('FOLIAQA0001'));
        if (a) a.currentTime = 120;
    });
    await expect.poll(async () => page.locator('audio').evaluateAll(nodes =>
        nodes.some(n => n instanceof HTMLAudioElement && n.currentSrc.includes('FOLIAQA0001') &&
            n.currentTime >= 119)), { timeout: 10_000 }).toBe(true);

    for (let i = 2; i <= 10; i++) {
        // Starting playback replaces the Bravais search surface with the native stage.
        // Return through the real Folia search seam; do not assume search rows remain mounted.
        await page.locator('[data-bravais-seam-action="search"]:visible').first().tap();
        await page.locator('input[name="bravais-search"]:visible').fill('Folia Lab Tone');
        await page.locator('[data-bravais-seam-action="submit-search"]:visible').tap();
        await page.locator('.search-sources').getByRole('button', { name: /YT-Music-API/u }).tap();
        const row = page.locator('.search-row').filter({ hasText: 'Folia Lab Tone ' + i }).first();
        await expect(row).toBeVisible();
        await row.getByRole('button', { name: /play/i }).first().tap();
        const selected = ids[i - 1];
        await expect.poll(async () => page.locator('audio').evaluateAll(nodes =>
            nodes.some(n => n instanceof HTMLAudioElement && n.currentSrc.includes('/api/stream/' + selected))),
        { timeout: 10_000 }).toBe(true);
    }
    expect(mediaRequests.some(request => request.status === 206)).toBe(true);
    expect(new Set(mediaRequests.map(request => request.id)).size).toBe(10);
    expect(externalRequests.some(request => request.includes('youtube.com') || request.includes('googlevideo.com'))).toBe(false);
});
