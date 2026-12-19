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

  it('only exposes an explicitly configured, valid HTTPS lab backend', async () => {
    const tests: Array<{ enabled?: string; base?: string; expected: boolean }> = [
      { enabled: 'true', base: 'https://example.test', expected: true },
      { enabled: 'true', base: 'https://user:pass@example.test', expected: false },
      { enabled: 'true', base: 'http://example.test', expected: false },
      { enabled: 'true', base: 'https://example.test/path', expected: false },
      { enabled: 'true', base: 'https://example.test/?token=secret', expected: false },
      { enabled: 'false', base: 'https://example.test', expected: false },
      { enabled: 'true', expected: false },
    ];
    for (const test of tests) {
      const env = { ASSETS: { fetch: asset() }, FOLIA_YTMUSIC_API_LAB: test.enabled,
        FOLIA_YTMUSIC_API_BASE: test.base };
      const result = await worker.fetch(request('/runtime-config.js'), env);
      const script = await result.text();
      const window = {};
      runInNewContext(script, { window });
      expect(window).toMatchObject({ __FOLIA_RUNTIME_CONFIG__: {
        ytMusicApiLab: test.expected,
      } });
      if (test.expected) expect(window).toMatchObject({ __FOLIA_RUNTIME_CONFIG__: {
        ytMusicApiBase: 'https://example.test',
      } });
      else expect(script).not.toContain('ytMusicApiBase');
      expect(script).not.toContain('user:pass');
      expect(script).not.toContain('token=secret');
    }
  });

  it('does not implicitly disable the isolated preview YT Music backend without a config override', async () => {
    const response = await worker.fetch(request('/runtime-config.js'), { ASSETS: { fetch: asset() } });
    const script = await response.text();
    const window = {};
    runInNewContext(script, { window });
    expect(script).not.toContain('ytMusicApiLab');
    expect(script).not.toContain('ytMusicApiBase');
    expect(window).toMatchObject({ __FOLIA_RUNTIME_CONFIG__: { qqGuestCatalogOnly: true } });
  });

  it('keeps catalog search advertised separately when QQ playback login is not configured', async () => {
    const window = {};
    const result = await worker.fetch(request('/runtime-config.js'), { ASSETS: { fetch: asset() } });
    runInNewContext(await result.text(), { window });
    expect(window).toMatchObject({ __FOLIA_RUNTIME_CONFIG__: {
      qqGuestCatalogOnly: true, qqPlaybackLoginConfigured: false, musicApiBases: { qq: '/api/qq' },
    }});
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
