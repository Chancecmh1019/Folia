import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHearthisSource, normalizeHearthisTrack } from '../../../src/services/onlineMusic/web/hearthis';

const sample = {
    title: 'Example', private: '0', is_live: false, fan_exclusive_play: 0, duration: '124',
    user: { username: 'Author' },
    permalink_url: 'https://hearthis.at/artist/example/',
    stream_url: 'https://hearthis.app/artist/example/listen/',
    preview_url: 'https://hearthis.at/artist/example/preview/',
};
const normalize = (patch: Record<string, unknown> = {}) => normalizeHearthisTrack({ ...sample, ...patch });
describe('hearthis.at guest source', () => {
    beforeEach(() => vi.useRealTimers());
    it('recognizes a public stream without confusing previews, live or private entries', () => {
        expect(normalize()?.durationMs).toBe(124000);
        expect(normalize()?.data).toEqual({ publicStream: true });
        expect(normalize({ stream_url: sample.stream_url + '?s=fixture' })?.data).toEqual({ publicStream: true });
        expect(normalize({ private: '1', stream_url: sample.stream_url + '?s=fixture' })).toBeNull();
        expect(normalize({ private: '1' })).toBeNull();
        expect(normalize({ is_live: true })).toBeNull();
        expect(normalize({ fan_exclusive_play: 1 })?.data?.publicStream).toBe(false);
        expect(normalize({ fan_exclusive_play: undefined })?.data?.publicStream).toBe(false);
        expect(normalize({ stream_url: sample.preview_url })?.data?.publicStream).toBe(false);
        expect(normalize({ stream_url: 'https://other.example/artist/example/listen/' })?.data?.publicStream).toBe(false);
        expect(normalize({ stream_url: sample.stream_url + '?secret=fixture' })?.data?.publicStream).toBe(false);
    });
    it('rechecks the selected track and never submits credentials', async () => {
        const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json([sample]))
            .mockResolvedValueOnce(Response.json({ ...sample, fan_exclusive_play: 1 }));
        const caps = createHearthisSource(fetcher).capabilities;
        const search = await caps['search@1']!.searchSongs!('ambient', 10, 0);
        expect(search.items[0]?.title).toBe('Example');
        expect(fetcher.mock.calls[0]).toMatchObject([
            'https://api-v2.hearthis.at/search/?type=tracks&t=ambient&count=10&page=1', { credentials: 'omit', redirect: 'error' },
        ]);
        expect(await caps['playback.audio@1']!.getAudioSource(search.items[0]!, 'standard')).toBeNull();
        expect(fetcher.mock.calls[1]?.[0]).toBe('https://api-v2.hearthis.at/artist/example/?');
    });
    it('returns only the fresh public guest URL at playback time', async () => {
        const url = sample.stream_url + '?s=fixture';
        const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ ...sample, stream_url: url }));
        const track = normalize()!;
        const audio = await createHearthisSource(fetcher).capabilities['playback.audio@1']!.getAudioSource(track, 'standard');
        expect(track.data).toEqual({ publicStream: true });
        expect(audio?.url).toBe(url);
    });
    it('honors Retry-After without immediately querying another endpoint', async () => {
        const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '30' } }));
        const search = createHearthisSource(fetcher).capabilities['search@1']!.searchSongs!;
        await expect(search('ambient', 10, 0)).rejects.toThrow('429');
        await expect(search('another', 10, 0)).rejects.toThrow('rate limit');
        expect(fetcher).toHaveBeenCalledTimes(1);
    });
});
