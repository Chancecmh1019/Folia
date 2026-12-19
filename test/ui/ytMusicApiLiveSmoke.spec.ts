import { expect, test } from '@playwright/test';

const QA_PREVIEW = 'https://engineering-ytmusic-api-isol.folia-one.pages.dev/';
const QA_BACKEND = 'https://folia-ytmusic-node-qa.onrender.com';

/**
 * Online acceptance through real Chromium and the deployed QA preview origin.
 * This test intentionally never requests YouTube audio or labels search metadata playable.
 * Do not use these results as proof of full-track playback.
 */
test('live Folia QA origin can query Render catalog while blocked audio remains unavailable', async ({ page }) => {
    test.setTimeout(150_000);
    const doc = await page.goto(QA_PREVIEW, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    expect(doc?.status(), 'The QA Pages preview must really be deployed').toBe(200);

    const result = await page.evaluate(async backend => {
        const headers = { credentials: 'omit' as const, redirect: 'error' as const, cache: 'no-store' as const };
        const health = await fetch(backend + '/health', { ...headers, signal: AbortSignal.timeout(45_000) });
        if (!health.ok) throw new Error('Live Render health returned HTTP ' + health.status);
        const data = await health.json() as {
            status?: string; service?: string; audioEnabled?: boolean;
            authorizedVideoCount?: number;
        };
        const search = await fetch(backend + '/api/search?q=BTS%20SWIM&filter=songs&limit=5', {
            ...headers, signal: AbortSignal.timeout(20_000),
        });
        const catalog = await search.json() as { results?: Array<{
            id: string; title: string; playableInFolia?: boolean;
        }> };
        const first = catalog.results?.[0];
        const stream = first && /^[A-Za-z0-9_-]{11}$/u.test(first.id)
            ? await fetch(backend + '/api/stream/' + first.id, {
                ...headers, headers: { Range: 'bytes=0-1' }, signal: AbortSignal.timeout(15_000),
            })
            : null;
        const status = stream?.status ?? null;
        await stream?.body?.cancel();
        return {
            healthStatus: health.status, serviceStatus: data.status,
            service: data.service, audioEnabled: data.audioEnabled,
            authorizedVideoCount: data.authorizedVideoCount,
            searchStatus: search.status,
            count: catalog.results?.length ?? 0,
            firstId: first?.id ?? null,
            nonPlayable: catalog.results?.every(item => item.playableInFolia === false) ?? false,
            streamStatus: status,
        };
    }, QA_BACKEND);
    console.log('FOLIA_LIVE_BROWSER_API_SMOKE=' + JSON.stringify(result));
    expect(result).toMatchObject({
        healthStatus: 200, serviceStatus: 'online', service: 'YouTube Music REST API',
        audioEnabled: false, searchStatus: 200, nonPlayable: true, streamStatus: 503,
    });
    expect(result.count).toBeGreaterThan(0);
});
