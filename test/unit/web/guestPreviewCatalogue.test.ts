import { describe, expect, it, vi } from 'vitest';
import { guestAudioResponse } from '../../../functions/guestAudio';
import { guestPreviewEnv, LICENSED_PREVIEW_ORIGIN, LICENSED_PR123_PREVIEW_ORIGIN } from '../../../functions/guestPreviewCatalogue';
import { guestPreviewLyrics } from '../../../src/services/onlineMusic/web/guestPreviewLyrics';
import { createGuestCatalogTransport } from '../../../src/services/onlineMusic/web/guestCatalogTransport';

const track = {
    id: 'discipline-the-slip', title: 'Discipline', durationMs: 259_187,
    artists: [{ id: 'Nine Inch Nails', name: 'Nine Inch Nails', ref: false }],
};
const query = '/api/guest/search?q=Nine+Inch+Nails+Discipline';
const preview = (path: string) => new Request(LICENSED_PREVIEW_ORIGIN + path);
const lyric = { id: 84345, trackName: track.title, artistName: 'Nine Inch Nails',
    albumName: 'The Slip', duration: 259, syncedLyrics: '[00:20.86]Test fixture only' };

describe('licensed guest audio preview', () => {
    it('keeps search, metadata and playable media on the existing path with attribution', async () => {
        const fetcher = vi.fn<typeof fetch>(async (input, init) => {
            const request = new Request(new URL(String(input), LICENSED_PREVIEW_ORIGIN), init);
            return guestAudioResponse(request, guestPreviewEnv(request, {}))!;
        });
        const c = createGuestCatalogTransport(fetcher, (code, message) => Object.assign(new Error(message), { code })).capabilities!;
        const results = await c['search@1']!.searchSongs!('Nine Inch Nails Discipline', 10, 0);
        expect(results.items).toHaveLength(1);
        expect(results.items[0]).toMatchObject({ ...track, album: { name: 'The Slip' } });
        expect(await c['playback.audio@1']!.getAudioSource(results.items[0], 'standard')).toMatchObject({
            url: expect.stringMatching(/^https:\/\/files\.freemusicarchive\.org\//u), quality: 'standard',
        });
        const req = preview(query);
        expect((await guestAudioResponse(req, guestPreviewEnv(req, {}))!.json()).tracks[0].attribution)
            .toMatchObject({ creator: 'Nine Inch Nails', license: 'CC BY-NC-SA 3.0 US' });
    });
    it('finds and resolves every album track without mixing up track IDs', async () => {
        const req = preview('/api/guest/search?q=The+Slip+Nine+Inch+Nails');
        const env = guestPreviewEnv(req, {});
        const { tracks } = await guestAudioResponse(req, env)!.json();
        expect(tracks.map((item: typeof track) => item.title)).toEqual([
            '999,999', '1,000,000', 'Letting You', 'Discipline', 'Echoplex', 'Head Down',
            'Lights in the Sky', 'Corona Radiata', 'The Four of Us are Dying', 'Demon Seed',
        ]);
        const urls = new Set<string>();
        for (const item of tracks) {
            const resolved = await guestAudioResponse(preview('/api/guest/resolve?id=' + item.id), env)!.json();
            expect(resolved).toMatchObject({ id: item.id, durationMs: item.durationMs });
            expect(new URL(resolved.mediaUrl).origin).toBe('https://files.freemusicarchive.org');
            expect(item.attribution.license).toBe('CC BY-NC-SA 3.0 US');
            urls.add(resolved.mediaUrl);
        }
        expect(urls.size).toBe(10);
        const numeric = await guestAudioResponse(preview('/api/guest/search?q=1000000'), env)!.json();
        expect(numeric.tracks.map((item: typeof track) => item.title)).toEqual(['1,000,000']);
    });
    it('serves the PR123 Cloudflare branch alias using the licensed ten-track catalogue', async () => {
        const request = new Request(LICENSED_PR123_PREVIEW_ORIGIN + query);
        const response = guestAudioResponse(request, guestPreviewEnv(request, {}))!;
        expect(response.status).toBe(200);
        const data = await response.json();
        expect(data.tracks).toHaveLength(1);
        expect(data.tracks[0]).toMatchObject({ id: 'discipline-the-slip', title: 'Discipline' });
    });
    it('does not affect production, unrelated previews, or override operator configuration', async () => {
        for (const base of ['https://folia-one.pages.dev', 'https://other.folia-one.pages.dev']) {
            const req = new Request(base + query);
            expect(guestPreviewEnv(req, {})).toEqual({});
            expect(guestAudioResponse(req, {})!.status).toBe(404);
        }
        expect(guestPreviewEnv(preview(query), { FOLIA_GUEST_AUDIO_CATALOG: '[]' })).toEqual({ FOLIA_GUEST_AUDIO_CATALOG: '[]' });
    });
    it('provides existing native LRC format only for the confirmed recording', async () => {
        const fetcher = vi.fn<typeof fetch>(async () => Response.json(lyric));
        expect(await guestPreviewLyrics(fetcher).getLyrics(track)).toEqual({ main: { format: 'lrc', text: lyric.syncedLyrics } });
        expect(await guestPreviewLyrics(fetcher).getLyrics({ ...track, id: 'another-version' })).toBeNull();
        expect(fetcher).toHaveBeenCalledTimes(1);
        expect(await guestPreviewLyrics(async () => Response.json({ ...lyric, albumName: 'Live' })).getLyrics(track)).toBeNull();
    });
});
