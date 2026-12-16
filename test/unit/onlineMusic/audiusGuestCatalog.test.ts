import { describe, expect, it, vi } from 'vitest';
import { audiusTrackStreamUrl, readAudiusGuestCatalog, searchAudiusGuestCatalog } from '@/services/onlineMusic/audiusGuestCatalog';

const permitted = {
    id: 'O6bw9pR', title: '測試・한국어', duration: 76, user: { name: 'Fixture artist' },
    permalink: '/artist/test-song', is_available: true, is_streamable: true, is_unlisted: false,
    is_stream_gated: false, stream_conditions: null, access: { stream: true, download: false },
};

describe('Audius anonymous catalog boundary', () => {
    it('retains provider metadata and constructs playback only on the official route', () => {
        const tracks = readAudiusGuestCatalog({ data: [permitted, permitted] });
        expect(tracks).toEqual([{ id: permitted.id, title: permitted.title, artist: 'Fixture artist', durationMs: 76_000, sourcePage: 'https://audius.co/artist/test-song' }]);
        expect(audiusTrackStreamUrl(tracks[0])).toBe('https://api.audius.co/v1/tracks/O6bw9pR/stream');
        expect(() => audiusTrackStreamUrl({ ...tracks[0], id: '../faked' })).toThrow('identity');
    });

    it('filters gated, unavailable, inaccessible, unlisted and malformed rows', () => {
        const bad = [{ is_available: false }, { is_streamable: false }, { is_unlisted: true }, { stream_conditions: { token: 1 } },
            { is_stream_gated: true }, { access: {} }, { access: { stream: false } }, { duration: Infinity },
            { allowed_api_keys: ['provider-restricted'] }, { allowed_api_keys: 'unexpected' }, { permalink: '//invalid.test/play' }, { id: '../bad' }];
        expect(readAudiusGuestCatalog({ data: bad.map(overrides => ({ ...permitted, ...overrides })) })).toEqual([]);
        expect(() => readAudiusGuestCatalog({})).toThrow('catalog response');
    });

    it('uses only vetted small provider artwork, and preserves a track when cover art is unavailable', () => {
        const path = '/content/bafybeic4lwepstlu44t5lmc65ksqrxe56jlzi/150x150.jpg';
        const official = 'https://v.monophonic.digital' + path;
        const toTrack = (cover: string) => readAudiusGuestCatalog({
            data: [{ ...permitted, artwork: { '150x150': cover, '1000x1000': official } }],
        })[0];
        expect(toTrack(official).coverUrl).toBe(official);
        for (const invalid of [
            'http://v.monophonic.digital' + path, 'https://untrusted.example' + path,
            'https://v.monophonic.digital.untrusted.example' + path,
            'https://user@v.monophonic.digital' + path,
            official + '?tracking=1', official.replace('150x150', '1000x1000'),
        ]) {
            expect(toTrack(invalid)).toMatchObject({ id: permitted.id });
            expect(toTrack(invalid).coverUrl).toBeUndefined();
        }
    });

    it('performs an abortable public search without credentials or following redirects', async () => {
        const request = vi.fn<typeof fetch>(async () => Response.json({ data: [permitted] }));
        const signal = new AbortController().signal;
        expect(await searchAudiusGuestCatalog('  鋼琴 & piano  ', signal, request)).toHaveLength(1);
        const [url, options] = request.mock.calls[0];
        expect(String(url)).toBe('https://api.audius.co/v1/tracks/search?query=%E9%8B%BC%E7%90%B4+%26+piano&limit=20');
        expect(options).toMatchObject({ credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer' });
        expect(options?.signal).toBeInstanceOf(AbortSignal);
        request.mockResolvedValueOnce(new Response(null, { status: 429 }));
        await expect(searchAudiusGuestCatalog('piano', signal, request)).rejects.toThrow('429');
        await expect(searchAudiusGuestCatalog(' ', signal, request)).resolves.toEqual([]);
        expect(request).toHaveBeenCalledTimes(2);
    });
});

import { createAudiusGuestSource } from '@/services/onlineMusic/audiusGuestSource';

it('uses the existing Folium search and audio contracts and rechecks availability at playback', async () => {
    const request = vi.fn<typeof fetch>()
        .mockResolvedValueOnce(Response.json({ data: [permitted] }))
        .mockResolvedValueOnce(Response.json({ data: { ...permitted, is_stream_gated: true } }))
        .mockResolvedValueOnce(Response.json({ data: permitted }))
        .mockResolvedValueOnce(Response.json({ data: { ...permitted, id: 'otherId' } }));
    const source = createAudiusGuestSource(request);
    const search = source.capabilities['search@1']!;
    const player = source.capabilities['playback.audio@1']!;
    expect(search.access).toBe('anonymous');
    expect(player.streamOnly).toBe(true);
    const first = await search.searchSongs('piano', 4, 0);
    const track = first.items[0]!;
    expect(track).toMatchObject({ id: permitted.id, title: permitted.title });
    expect(first.hasMore).toBe(false);
    await expect(player.getAudioSource(track, 'standard')).resolves.toBeNull();
    await expect(player.getAudioSource(track, 'standard')).resolves.toEqual({
        url: 'https://api.audius.co/v1/tracks/O6bw9pR/stream', quality: 'standard',
    });
    await expect(player.getAudioSource(track, 'standard')).resolves.toBeNull();
});
