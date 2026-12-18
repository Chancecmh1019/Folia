import { describe, expect, it, vi } from 'vitest';
import { onRequest } from '../../../functions/_middleware';

const origin = 'https://folia-test.pages.dev';
const html = () => new Response('<html>Folia</html>', { headers: { 'Content-Type': 'text/html' } });

describe('Folia Pages facade', () => {
    it('serves static URLs directly and fails closed on an unbound API', async () => {
        const next = vi.fn(async () => html());
        const a = await onRequest({ request: new Request(origin + '/library'), env: {}, next });
        expect(await a.text()).toContain('<html>');
        for (const path of ['/api', '/api/qq/search', '/runtime-config.js']) {
            const r = await onRequest({ request: new Request(origin + path), env: {}, next });
            expect(r.status).toBe(503);
            expect((await r.json()).error).toBe('Folia API is not configured');
        }
        expect(next).toHaveBeenCalledOnce();
    });
    it('preserves exact same-origin request, session headers, and byte ranges to only Folia Worker', async () => {
        const request = new Request(origin + '/api/public-library/audio?id=fixture', {
            headers: { Origin: origin, Range: 'bytes=0-9', 'X-QQ-Session': 'synthetic' },
        });
        const fetch = vi.fn(async () => new Response('test-bytes', { status: 206, headers: { 'Content-Range': 'bytes 0-9/20' } }));
        const next = vi.fn(async () => html());
        const result = await onRequest({ request, env: { FOLIA_WORKER: { fetch } }, next });
        expect(fetch).toHaveBeenCalledWith(request);
        expect(result.status).toBe(206);
        expect(result.headers.get('content-range')).toBe('bytes 0-9/20');
        expect(await result.text()).toBe('test-bytes');
        expect(next).not.toHaveBeenCalled();
    });
    it('reads the Pages build receipt, never claims an HTML fallback or the Worker revision matches it', async () => {
        const fetch = vi.fn(async () => Response.json({ sourceCommit: 'b2'.repeat(20) }));
        const env = { FOLIA_WORKER: { fetch } };
        const request = new Request(origin + '/build-info.json');
        const local = await onRequest({ request, env, next: async () => Response.json({ sourceCommit: 'a1'.repeat(20) }) });
        expect(local.headers.get('cache-control')).toBe('no-store');
        expect(await local.json()).toEqual({ sourceCommit: 'a1'.repeat(20) });
        expect((await onRequest({ request, env, next: async () => html() })).status).toBe(404);
        expect(fetch).not.toHaveBeenCalled();
    });
});
