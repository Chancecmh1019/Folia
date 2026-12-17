import { describe, expect, it, vi } from 'vitest';
import { createHearthisSource, normalizeHearthisTrack } from '../../../src/services/onlineMusic/web/hearthis';
import { getHearthisPlayer } from '../../../src/services/onlineMusic/hearthisEmbed';
import type { SongResult } from '../../../src/types';

const sample = {
    id: '12345', title: 'Example', private: '0', is_live: false, fan_exclusive_play: 0, duration: '124',
    user: { username: 'Author' },
    permalink_url: 'https://hearthis.at/artist/example/',
    stream_url: 'https://hearthis.app/artist/example/listen/?s=provider',
    preview_url: 'https://hearthis.at/artist/example/preview/',
};
const normalize = (patch: Record<string, unknown> = {}) => normalizeHearthisTrack({ ...sample, ...patch });
describe('hearthis.at guest source', () => {
    it('keeps only the public embed identity without private, live, or raw media access', () => {
        expect(normalize()?.durationMs).toBe(124000);
        expect(normalize()?.data).toEqual({ embedId: '12345' });
        expect(normalize({ private: '1' })).toBeNull();
        expect(normalize({ is_live: true })).toBeNull();
        expect(normalize({ fan_exclusive_play: 1 })?.data).toEqual({ embedId: null });
        expect(normalize({ fan_exclusive_play: undefined })?.data).toEqual({ embedId: null });
        expect(normalize({ id: '12345?x=1' })?.data).toEqual({ embedId: null });
        expect(normalize({ permalink_url: 'https://unknown.example/artist/example/' })).toBeNull();
        expect(createHearthisSource().capabilities['playback.audio@1']).toBeUndefined();
    });
    it('constructs the official iframe only, with no tokens, redirects, or bypass fallback', () => {
        const ref = { kind: 'online', providerId: 'hearthis', mediaId: '/artist/example/', providerData: { embedId: '12345' } } as const;
        const song: SongResult = { id: '12345', name: 'Example', artists: [], album: { id: '', name: '' }, durationMs: 124000, sourceRef: ref };
        expect(getHearthisPlayer(song)).toEqual({
            pageUrl: 'https://hearthis.at/artist/example/', iframeUrl: 'https://hearthis.at/embed/12345/transparent/',
        });
        expect(getHearthisPlayer({ ...song, sourceRef: { ...ref, providerData: { embedId: 'https://bad.example' } } })?.iframeUrl).toBeNull();
        expect(getHearthisPlayer({ ...song, sourceRef: { ...ref, providerId: 'qq' } })).toBeNull();
        expect(getHearthisPlayer({ ...song, sourceRef: { ...ref, mediaId: '//bad.example/example/' } })).toBeNull();
    });
    it('uses public search without credentials and exposes no raw media URL', async () => {
        const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json([sample]));
        const caps = createHearthisSource(fetcher).capabilities;
        const search = await caps['search@1']!.searchSongs!('ambient', 10, 0);
        expect(search.items[0]?.title).toBe('Example');
        expect(search.items[0]?.data).toEqual({ embedId: '12345' });
        expect(fetcher.mock.calls[0]).toMatchObject([
            'https://api-v2.hearthis.at/search/?type=tracks&t=ambient&count=10&page=1', { credentials: 'omit', redirect: 'error' },
        ]);
    });
    it('honors Retry-After without immediately querying another endpoint', async () => {
        const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '30' } }));
        const search = createHearthisSource(fetcher).capabilities['search@1']!.searchSongs!;
        await expect(search('ambient', 10, 0)).rejects.toThrow('429');
        await expect(search('another', 10, 0)).rejects.toThrow('rate limit');
        expect(fetcher).toHaveBeenCalledTimes(1);
    });
});
