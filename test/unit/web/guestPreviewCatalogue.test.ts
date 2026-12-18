import { describe, expect, it, vi } from 'vitest';
import { guestAudioResponse } from '../../../functions/guestAudio';
import { guestPreviewEnv, LICENSED_PREVIEW_ORIGIN } from '../../../functions/guestPreviewCatalogue';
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
