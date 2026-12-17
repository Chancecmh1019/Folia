import { expect, it, vi } from 'vitest';
import { createSource, normalizeAudiusTrack } from '../../../sources/audius/core';

const track = { id: '8ZozM6O', title: 'Test track', user: { id: 'abc123', name: 'Artist' },
    duration: 48, permalink: '/artist/test-track', is_available: true, is_streamable: true, is_stream_gated: false,
    access: { stream: true }, stream_conditions: null, allowed_api_keys: null };

it('uses official read-only routes for search, details and public streaming', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ data: [track] }))
        .mockResolvedValueOnce(Response.json({ data: track }));
    const provider = createSource(request).capabilities;
    const page = await provider['search@1']!.searchSongs('public track', 10, 0);
    expect(page.items[0]).toMatchObject({ title: 'Test track', durationMs: 48000, data: { publicStream: true } });
    expect(request.mock.calls[0][0]).toBe('https://api.audius.co/v1/tracks/search?query=public+track&limit=10&offset=0&app_name=Folia');
    expect(request.mock.calls[0][1]).toMatchObject({ credentials: 'omit', redirect: 'error' });
    await expect(provider['playback.audio@1']!.getAudioSource(page.items[0], 'standard')).resolves.toEqual({
        url: 'https://api.audius.co/v1/tracks/8ZozM6O/stream?app_name=Folia', quality: 'standard',
    });
});

it('checks fresh permissions before playback and rejects missing rights, gates and restricted keys', async () => {
    const song = normalizeAudiusTrack(track)!;
    for (const change of [{ is_stream_gated: true }, { access: {} }, { stream_conditions: { required: true } },
        { allowed_api_keys: ['key'] }, { is_available: false }, { is_unlisted: true }]) {
        const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ data: { ...track, ...change } }));
        await expect(createSource(request).capabilities['playback.audio@1']!.getAudioSource(song, 'standard')).resolves.toBeNull();
    }
    expect(normalizeAudiusTrack({ ...track, id: 'bad/path', url: 'https://example.invalid' })).toBeNull();
});
