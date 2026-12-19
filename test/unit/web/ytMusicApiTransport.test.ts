import { describe, expect, it, vi } from 'vitest';
import { createYtMusicApiTransport, normalizeYtMusicApiSong, ytMusicApiBase, ytMusicApiIsReady } from '../../../src/services/onlineMusic/web/ytMusicApiTransport';

const base = 'https://example.test';
const sample = { id: 'qZTVU04UOO4', title: 'SWIM', artists: [{ name: 'BTS' }], album: 'ARIRANG', durationText: '2:39' };
const request = vi.fn<typeof fetch>(async () => Response.json({ results: [sample] }));

describe('isolated YT-Music-API transport', () => {
    it('accepts only explicit HTTPS or local HTTP origins', () => {
        expect(ytMusicApiBase(base)).toBe(base);
        expect(ytMusicApiBase('http://localhost:3000')).toBe('http://localhost:3000');
        for (const bad of ['http://remote.example', 'https://user:pass@example.test', 'https://example.test/path',
            'https://example.test?key=secret', 'javascript:alert(1)', '//example.test', 'https://example.test/#a']) {
            expect(ytMusicApiBase(bad)).toBeNull();
        }
    });

    it('requires a verified health response before source registration', async () => {
        expect(await ytMusicApiIsReady(base, vi.fn<typeof fetch>(async () =>
            Response.json({ status: 'online', service: 'YouTube Music REST API' })))).toBe(true);
        expect(await ytMusicApiIsReady(base, vi.fn<typeof fetch>(async () =>
            Response.json({ status: 'ok' })))).toBe(false);
        expect(await ytMusicApiIsReady(base, vi.fn<typeof fetch>(async () => Response.error()))).toBe(false);
        expect(await ytMusicApiIsReady('http://invalid.test')).toBe(false);
    });

    it('normalizes only plausible song metadata without claiming audio is available', () => {
        expect(normalizeYtMusicApiSong(sample)).toMatchObject({
            id: sample.id, title: 'SWIM', artists: [{ name: 'BTS' }], durationMs: 159000, album: { name: 'ARIRANG' },
        });
        expect(normalizeYtMusicApiSong({ ...sample, duration: 159 })).toMatchObject({ durationMs: 159000 });
        for (const invalid of [{ ...sample, id: 'bad' }, { ...sample, durationText: '0:30' },
            { ...sample, preview: true }, { ...sample, title: '' }, { ...sample, artists: [] }]) {
            expect(normalizeYtMusicApiSong(invalid)).toBeNull();
        }
    });

    it('connects search to the existing Folium native audio capability and never sends credentials', async () => {
        request.mockClear();
        const source = createYtMusicApiTransport(base, request);
        const capabilities = source.capabilities;
        const result = await capabilities['search@1']!.searchSongs!('BTS SWIM', 10, 0);
        expect(result.items).toHaveLength(1);
        const song = result.items[0];
        expect(song.id).toBe(sample.id);
        expect(await capabilities['songs@1']!.getSong!(song.id)).toEqual(song);
        expect(await capabilities['playback.audio@1']!.getAudioSource(song, 'standard')).toEqual({
            url: base + '/api/stream/qZTVU04UOO4', quality: 'standard',
        });
        const [url, init] = request.mock.calls[0];
        expect(String(url)).toContain('/api/search?q=BTS+SWIM&filter=songs&limit=10');
        expect(init?.credentials).toBe('omit');
        expect(init?.redirect).toBe('error');
    });

    it('rejects stale metadata, unknown IDs, and swapped tracks', async () => {
        const source = createYtMusicApiTransport(base, request);
        const capabilities = source.capabilities;
        const song = (await capabilities['search@1']!.searchSongs!('BTS SWIM', 10, 0)).items[0];
        expect(await capabilities['playback.audio@1']!.getAudioSource({ ...song, id: 'abcdefghijk' }, 'standard')).toBeNull();
        expect(await capabilities['playback.audio@1']!.getAudioSource({ ...song, durationMs: 30000 }, 'standard')).toBeNull();
        expect(await capabilities['playback.audio@1']!.getAudioSource({ ...song, title: 'SWIM Remix' }, 'standard')).toBeNull();
        expect(await capabilities['playback.audio@1']!.getAudioSource({ ...song, artists: [{ id: 'other', name: 'Other', ref: false }] }, 'standard')).toBeNull();
    });

    it('enforces bounded results and cooldown on 429', async () => {
        const fetcher = vi.fn<typeof fetch>(async () => new Response('', { status: 429, headers: { 'retry-after': '60' } }));
        const search = createYtMusicApiTransport(base, fetcher).capabilities['search@1']!.searchSongs!;
        await expect(search('BTS', 10, 0)).rejects.toThrow(/429/u);
        await expect(search('BTS', 10, 0)).rejects.toThrow(/rate limited/u);
        expect(fetcher).toHaveBeenCalledTimes(1);
    });
});
