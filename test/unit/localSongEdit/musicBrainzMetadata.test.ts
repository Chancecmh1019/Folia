import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { attachMusicBrainzReleasePositions, parseMusicBrainzRecordings } from '@/services/musicBrainzMetadataSearch';

const require = createRequire(import.meta.url);
const { createMusicBrainzClient } = require('../../../electron/musicBrainzMetadata.cjs');
const recordingId = 'fedcba98-7654-4321-abcd-123456789abc';
const releaseId = '12345678-1234-4321-abcd-123456789abc';
const japanese = '夜明け';
const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });

describe('MusicBrainz metadata', () => {
    it('keeps editions, multilingual spelling and separate credits; resolves unambiguous disc and track', () => {
        const differentRelease = recordingId;
        const [original, reissue] = parseMusicBrainzRecordings({ recordings: [{
            id: recordingId, title: japanese, length: 182000,
            'artist-credit': [{ name: 'AC/DC' }, { artist: { name: '이름' } }],
            releases: [{ id: releaseId, title: 'Original', date: '2019' },
                { id: differentRelease, title: 'Reissue', date: '2024', disambiguation: 'expanded edition' }],
        }] });
        expect(original.fields).toEqual({ title: japanese, artist: 'AC/DC\n이름', album: 'Original' });
        expect(reissue).toMatchObject({ releaseId: differentRelease, date: '2024', edition: 'expanded edition' });
        expect(attachMusicBrainzReleasePositions(original, { id: differentRelease })).toEqual(original);
        const track = { position: 4, recording: { id: recordingId } };
        expect(attachMusicBrainzReleasePositions(original, { id: releaseId, media: [{ position: 2, tracks: [track] }] }).fields)
            .toMatchObject({ track: '4', disc: '2' });
        expect(attachMusicBrainzReleasePositions(original, { id: releaseId, media: [{ position: 2, tracks: [track, track] }] })).toEqual(original);
    });

    it('paces one shared queue, caches successful lookups and sends its identifiable User-Agent', async () => {
        let time = 0;
        const starts: number[] = [];
        const fetchImpl = vi.fn(async () => { starts.push(time); return json({ recordings: [] }); });
        const lookup = createMusicBrainzClient({ fetchImpl, now: () => time, delay: async (ms: number) => { time += ms; } });
        await Promise.all([lookup({ operation: 'recording-search', query: japanese }), lookup({ operation: 'release', id: releaseId })]);
        await lookup({ operation: 'recording-search', query: japanese });
        expect(starts).toEqual([0, 1100]);
        expect(fetchImpl.mock.calls[0]).toEqual([expect.objectContaining({ hostname: 'musicbrainz.org' }), expect.objectContaining({ headers: expect.objectContaining({ 'User-Agent': expect.stringContaining('Folia/') }) })]);
    });

    it('bounds retries, respects cancellation, and treats missing artwork as independent', async () => {
        let time = 0;
        const fetchImpl = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
            .mockResolvedValueOnce(new Response(null, { status: 429 }))
            .mockResolvedValueOnce(new Response(null, { status: 404 }));
        const lookup = createMusicBrainzClient({ fetchImpl, now: () => time, delay: async (ms: number) => { time += ms; } });
        await expect(lookup({ operation: 'recording-search', query: 'title' })).rejects.toThrow('rate limited');
        expect(fetchImpl).toHaveBeenCalledTimes(2);
        await expect(lookup({ operation: 'release', id: releaseId }, AbortSignal.abort())).rejects.toHaveProperty('name', 'AbortError');
        await expect(lookup({ operation: 'front-thumbnail', id: releaseId })).resolves.toBeNull();
        expect(fetchImpl).toHaveBeenCalledTimes(3);
    });

    it('rejects arbitrary artwork hosts and non-image content without fetching the redirect', async () => {
        const fetchImpl = vi.fn().mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'https://example.org/image' } }))
            .mockResolvedValueOnce(new Response('this is not an image', { headers: { 'content-type': 'image/png' } }));
        const lookup = createMusicBrainzClient({ fetchImpl, delay: async () => {} });
        await expect(lookup({ operation: 'front-thumbnail', id: releaseId })).rejects.toThrow('Unexpected artwork host');
        expect(fetchImpl).toHaveBeenCalledTimes(1);
        await expect(lookup({ operation: 'front-thumbnail', id: releaseId })).rejects.toThrow('Invalid thumbnail');
    });
});
