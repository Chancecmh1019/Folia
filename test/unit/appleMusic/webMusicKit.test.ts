import { describe, expect, it, vi } from 'vitest';
import { createAppleMusicWebClient } from '@/services/onlineMusic/web/appleMusicKit';

const now = 1_800_000_000_000;
const developerToken = 'example.short.signature';
const tokenReply = () => Response.json({ developerToken, expiresAt: now / 1000 + 3600 });
const row = (attributes: Record<string, unknown>) => ({
    id: '6803792435', type: 'songs', attributes: {
        name: 'Coward', artistName: 'PENTAGON', albumName: 'Coward - Single', durationInMillis: 212000,
        ...attributes,
    },
});

describe('official Apple Music Web transport', () => {
    it('searches for the catalog recording in the explicit storefront without viewer credentials or autoplay', async () => {
        const loadSdk = vi.fn().mockRejectedValue(new Error('not needed for catalog lookup'));
        const fetcher = vi.fn<typeof fetch>().mockImplementation(async url => typeof url === 'string' ? tokenReply() :
            Response.json({ results: { songs: { data: [
                row({ playParams: { id: '6803792435', kind: 'song' }, hasLyrics: true,
                    artwork: { url: 'https://is1-ssl.mzstatic.com/image/thumb/sample/{w}x{h}bb.jpg' },
                    url: 'https://music.apple.com/tw/album/coward/6803792434?i=6803792435',
                    previews: [{ url: 'https://irrelevant.example/preview' }],
                }),
                row({ name: '겁쟁이', playParams: { id: '0', kind: 'song' }, url: 'https://evil.example/' }),
            ] } } }));
        const client = createAppleMusicWebClient({ fetcher, clock: () => now, loadSdk });
        const controller = new AbortController();
        const results = await client.searchSongs('펜타곤 겁쟁이', 'TW', controller.signal);
        expect(results[0]).toMatchObject({ id: '6803792435', title: 'Coward', artist: 'PENTAGON',
            storefront: 'tw', hasAuthorizedPlayback: true, hasLyrics: true, durationMs: 212000 });
        expect(results[0].artworkUrl).toContain('512x512bb.jpg');
        expect(results[0]).not.toHaveProperty('previews');
        expect(results[1]).toMatchObject({ title: '겁쟁이', hasAuthorizedPlayback: false });
        expect(results[1]).not.toHaveProperty('canonicalUrl');
        const [tokenArgs, catalogArgs] = fetcher.mock.calls;
        expect(tokenArgs).toEqual(['/api/apple-music/developer-token', expect.objectContaining({
            method: 'POST', credentials: 'omit', redirect: 'error', signal: controller.signal,
        })]);
        const catalog = new URL(String(catalogArgs[0]));
        expect(catalog.origin + catalog.pathname).toBe('https://api.music.apple.com/v1/catalog/tw/search');
        expect(Object.fromEntries(catalog.searchParams)).toEqual({ term: '펜타곤 겁쟁이', types: 'songs', limit: '20' });
        expect(catalogArgs[1]).toMatchObject({ credentials: 'omit', redirect: 'error', signal: controller.signal });
        expect(new Headers(catalogArgs[1]?.headers).get('music-user-token')).toBeNull();
        await client.searchSongs('PENTAGON Coward', 'tw');
        expect(fetcher).toHaveBeenCalledTimes(3);
        expect(loadSdk).not.toHaveBeenCalled();
    });

    it('separates absent deployment, rate limiting, empty search and malformed catalog data', async () => {
        const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({}, { status: 404 }))
            .mockImplementationOnce(async () => tokenReply())
            .mockResolvedValueOnce(Response.json({}, { status: 429 }))
            .mockResolvedValueOnce(Response.json({ results: {} }))
            .mockResolvedValueOnce(Response.json({ results: { songs: { data: [null] } } }));
        const client = createAppleMusicWebClient({ fetcher, clock: () => now });
        await expect(client.searchSongs('Coward', 'tw')).rejects.toMatchObject({ code: 'not-configured' });
        await expect(client.searchSongs('Coward', 'tw')).rejects.toMatchObject({ code: 'rate-limited' });
        await expect(client.searchSongs('Coward', 'tw')).resolves.toEqual([]);
        await expect(client.searchSongs('Coward', 'tw')).rejects.toMatchObject({ code: 'invalid-response' });
    });

    it('loads MusicKit once and only authorizes on the user gesture, without returning the SDK user token', async () => {
        let authorized = false;
        const instance = {
            get isAuthorized() { return authorized; },
            storefrontId: 'tw',
            authorize: vi.fn(async () => { authorized = true; return 'listener-secret-fixture'; }),
            unauthorize: vi.fn(async () => { authorized = false; }),
        };
        const configure = vi.fn(async () => instance);
        const loadSdk = vi.fn(async () => ({ configure }));
        const client = createAppleMusicWebClient({ fetcher: async () => tokenReply(), clock: () => now, loadSdk, version: '0.0.1-dev.2' });
        await expect(client.authorizeFromUserGesture()).rejects.toMatchObject({ code: 'unavailable' });
        await Promise.all([client.prepareAuthorization(), client.prepareAuthorization()]);
        expect(configure).toHaveBeenCalledExactlyOnceWith({ developerToken, app: { name: 'Folia', build: '0.0.1-dev.2' } });
        expect(instance.authorize).not.toHaveBeenCalled();
        const request = client.authorizeFromUserGesture();
        expect(instance.authorize).toHaveBeenCalledOnce();
        await expect(request).resolves.toBeUndefined();
        expect(client.isAuthorized()).toBe(true);
        expect(client.storefront()).toBe('tw');
        await client.disconnect();
        expect(client.isAuthorized()).toBe(false);
    });
});
