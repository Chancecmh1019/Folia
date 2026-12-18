import { runInNewContext } from 'node:vm';
import { generateKeyPairSync, verify } from 'node:crypto';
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
      qqGuestCatalogOnly: true, musicApiBases: { qq: '/api/qq' }, appleMusicWeb: false,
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

  it('signs an origin-scoped MusicKit token directly on the Worker without a previous host dependency', async () => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const pem = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
    const fetch = asset();
    const env = { ASSETS: { fetch }, FOLIA_APPLE_MUSIC_WEB: 'true',
      FOLIA_APPLE_MUSIC_WEB_ORIGIN: 'https://folia.example',
      FOLIA_APPLE_MUSIC_PRIVATE_KEY: pem,
      FOLIA_APPLE_MUSIC_TEAM_ID: 'FOLIADEMO1', FOLIA_APPLE_MUSIC_KEY_ID: 'FOLIADEMO2' };
    const script = await (await worker.fetch(request('/runtime-config.js'), env)).text();
    const window = {};
    runInNewContext(script, { window });
    expect(window).toMatchObject({ __FOLIA_RUNTIME_CONFIG__: { appleMusicWeb: true } });
    expect(script).not.toMatch(/FOLIADEMO|PRIVATE KEY|folia\.example/u);
    const send = (origin: string, runtime = env) => worker.fetch(new Request(
      'https://folia.example/api/apple-music/developer-token',
      { method: 'POST', headers: { origin, 'sec-fetch-site': 'same-origin' } },
    ), runtime);
    expect((await send('https://external.example')).status).toBe(403);
    expect((await send('https://folia.example', { ...env, FOLIA_APPLE_MUSIC_PRIVATE_KEY: 'bad' })).status).toBe(404);
    const result = await send('https://folia.example');
    expect(result.status).toBe(200);
    expect(result.headers.get('access-control-allow-origin')).toBeNull();
    const payload = await result.json() as { developerToken: string; expiresAt: number };
    const [header, claims, signature] = payload.developerToken.split('.');
    expect(verify('sha256', Buffer.from(header + '.' + claims),
      { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'))).toBe(true);
    expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toMatchObject({
      iss: 'FOLIADEMO1', origin: ['https://folia.example'], exp: payload.expiresAt,
    });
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
