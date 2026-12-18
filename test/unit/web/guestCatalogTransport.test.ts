import { describe, expect, it, vi } from 'vitest';
import { guestAudioResponse } from '../../../functions/guestAudio';
import { createGuestCatalogTransport, guestCatalogIsReady, GUEST_CATALOG_PREVIEW } from '../../../src/services/onlineMusic/web/guestCatalogTransport';

const catalogue = [{ id: 'recording-a', title: 'Example title', artist: 'Example artist', durationMs: 212_000, file: 'catalog/a.m4a' }];
const operator = { FOLIA_GUEST_AUDIO_ORIGIN: 'https://media.example.invalid', FOLIA_GUEST_AUDIO_CATALOG: JSON.stringify(catalogue) };
const createError = (code: string, message: string) => Object.assign(new Error(message), { code });
const backend = (env = {}) => vi.fn<typeof fetch>(async (input, init) =>
    guestAudioResponse(new Request(new URL(String(input), GUEST_CATALOG_PREVIEW), init), env)!);

describe('guest catalogue Folium transport', () => {
    it('connects real Pages route handlers to anonymous Folium search, song and native audio', async () => {
        const fetch = backend(operator);
        expect(await guestCatalogIsReady(fetch)).toBe(true);
        const c = createGuestCatalogTransport(fetch, createError).capabilities!;
        const results = await c['search@1']!.searchSongs!('Example artist', 10, 0);
        expect(results.items).toHaveLength(1);
        const song = results.items[0];
        expect(await c['songs@1']!.getSong!('recording-a')).toEqual(song);
        expect(await c['playback.audio@1']!.getAudioSource(song, 'standard')).toEqual({
            url: 'https://media.example.invalid/catalog/a.m4a', quality: 'standard',
        });
        expect(fetch.mock.calls.map(([path]) => path)).toEqual([
            '/api/guest', '/api/guest/search?q=Example+artist', '/api/guest/song?id=recording-a', '/api/guest/resolve?id=recording-a',
        ]);
        expect(fetch.mock.calls.every(([, init]) => init?.credentials === 'omit')).toBe(true);
    });
    it('does not register an empty catalogue as a ready source', async () => {
        const fetch = backend();
        expect(await guestCatalogIsReady(fetch)).toBe(false);
        await expect(createGuestCatalogTransport(fetch, createError).capabilities!['search@1']!.searchSongs!('Coward', 10, 0))
            .rejects.toMatchObject({ code: 'unavailable' });
    });
    it('rejects a swapped ID, stale duration, preview or non-HTTPS result', async () => {
        const song = { id: 'recording-a', title: 'Example title', artists: [], durationMs: 212_000 };
        const audio = { id: song.id, durationMs: song.durationMs, mediaUrl: 'https://media.example.invalid/a.m4a' };
        for (const invalid of [{ id: 'recording-b' }, { durationMs: 31_000 }, { preview: true }, { mediaUrl: 'http://example.invalid/a.m4a' }]) {
            const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ ...audio, ...invalid }));
            const capabilities = createGuestCatalogTransport(fetch, createError).capabilities!;
            expect(await capabilities['playback.audio@1']!.getAudioSource(song, 'standard')).toBeNull();
        }
    });
});
