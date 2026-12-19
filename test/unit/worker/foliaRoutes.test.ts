import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import worker from '../../../worker/index.ts';

describe('Cloudflare Folia migration boundary', () => {
  const request = (path: string) => new Request('https://folia.example' + path);
  const asset = () => vi.fn(async () => new Response('<html>Folia</html>', { headers: { 'Content-Type': 'text/html' } }));
  it('serves first-party runtime config without publishing a private URL or key', async () => {
    const fetch = asset();
    const env = { ASSETS: { fetch }, FOLIA_KUGOU_GUEST_CATALOG: 'true',
      FOLIA_KUGOU_CATALOG_ORIGIN: 'https://catalog.private.example',
      FOLIA_MORNYE_PUBLIC: 'true', FOLIA_MORNYE_ORIGIN: 'https://library.private.example',
      FOLIA_MORNYE_API_KEY: 'fixture-private', FOLIA_MORNYE_PUBLIC_TRACK_IDS: 'approved',
      QQ_SESSION_SECRET: 'fixture-qq-secret' };
    const result = await worker.fetch(request('/runtime-config.js'), env);
    const script = await result.text();
    const window = {};
    runInNewContext(script, { window });
    expect(result.headers.get('content-type')).toContain('application/javascript');
    expect(result.headers.get('cache-control')).toBe('no-store');
    expect(window).toMatchObject({ __FOLIA_RUNTIME_CONFIG__: {
      qqGuestCatalogOnly: true, musicApiBases: { qq: '/api/qq' },
      kugouGuestCatalog: true, qqPlaybackLoginConfigured: true,
    }});
    expect(script).not.toMatch(/mornyePublicLibrary|mornyeOnDemand/u);
    expect(script).not.toMatch(/private\.example|fixture-(?:private|qq-secret)/u);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps catalog search advertised separately when QQ playback login is not configured', async () => {
    const window = {};
    const result = await worker.fetch(request('/runtime-config.js'), { ASSETS: { fetch: asset() } });
    runInNewContext(await result.text(), { window });
    expect(window).toMatchObject({ __FOLIA_RUNTIME_CONFIG__: {
      qqGuestCatalogOnly: true, qqPlaybackLoginConfigured: false, musicApiBases: { qq: '/api/qq' },
    }});
  });

  it('keeps search configured while the managed QQ host explicitly reports sign-in unavailable', async () => {
    const fetch = asset();
    const env = { ASSETS: { fetch } };
    const runtime = await worker.fetch(request('/runtime-config.js'), env);
    const window = {};
    runInNewContext(await runtime.text(), { window });
    const capabilities = await worker.fetch(request('/api/qq/login/channels'), env);
    expect(capabilities.status).toBe(200);
    expect(await capabilities.json()).toMatchObject({ code: 200, data: {
      configured: false, sessionMode: 'sealed', channels: expect.arrayContaining(['wechat']),
    } });
    expect(window).toMatchObject({ __FOLIA_RUNTIME_CONFIG__: {
      qqGuestCatalogOnly: true, qqPlaybackLoginConfigured: false, musicApiBases: { qq: '/api/qq' },
    } });
    const login = await worker.fetch(request('/api/qq/login/qr/key?channel=wechat'), env);
    expect(login.status).toBe(501);
    expect(await login.json()).toMatchObject({ code: 501 });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps QQ audio account-scoped after provisioning the playback backend', async () => {
    const fetch = asset();
    const env = { ASSETS: { fetch }, QQ_SESSION_SECRET: 'fixture-session-key' };
    const capabilities = await worker.fetch(request('/api/qq/login/channels'), env);
    expect(await capabilities.json()).toMatchObject({ code: 200, data: {
      configured: true, sessionMode: 'sealed',
    } });

    const trackPath = '/api/qq/getMusicPlay/fixtureTrack?quality=128';
    const unconfigured = await worker.fetch(request(trackPath), { ASSETS: { fetch } });
    expect(unconfigured.status).toBe(501);
    const signedOut = await worker.fetch(request(trackPath), env);
    expect(signedOut.status).toBe(401);
    expect(await signedOut.json()).toMatchObject({ code: 401, message: 'Login required' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not serve a cached receipt or mistake a SPA fallback for a deployed SHA', async () => {
    const receipt = { version: '0.0.1-dev.2', sourceCommit: 'a1'.repeat(20), platform: 'web' };
    const fetch = vi.fn(async () => Response.json(receipt, { headers: { 'Cache-Control': 'max-age=3600' } }));
    const r = await worker.fetch(request('/build-info.json'), { ASSETS: { fetch } });
    expect(await r.json()).toEqual(receipt);
    expect(r.headers.get('cache-control')).toBe('no-store');
    const fallback = await worker.fetch(request('/build-info.json'), { ASSETS: { fetch: asset() } });
    expect(fallback.status).toBe(404);
    expect(await fallback.json()).toEqual({ error: 'Build receipt not found' });
  });

  it('never substitutes SPA HTML for disabled or unknown API paths', async () => {
    const fetch = asset();
    const env = { ASSETS: { fetch } };
    const routes: [string, number][] = [
      ['/api/unknown', 404], ['/api/apple-music/developer-token', 404], ['/api/kugou-catalog/search?keyword=Folia', 503],
      ['/api/public-library/search?q=Folia', 404], ['/api/public-library/audio?id=fixture', 404],
    ];
    for (const [path, status] of routes) {
      const result = await worker.fetch(request(path), env);
      expect(result.status).toBe(status);
      expect(result.headers.get('content-type')).toContain('application/json');
    }
    expect(fetch).not.toHaveBeenCalled();
    expect(await (await worker.fetch(request('/library'), env)).text()).toContain('<html>');
    expect(fetch).toHaveBeenCalledOnce();
  });
});
