import { describe, expect, it } from 'vitest';
import { normalizeYtifySong, normalizeYtifySongResults } from '../../../src/services/onlineMusic/web/ytifySongAdapter';

const sourceTrack = {
    id: 'Ggaks-34Fuc', type: 'song', title: 'Coward', author: 'PENTAGON - Topic', authorId: 'fixture-artist',
    duration: '03:32', albumTitle: 'Coward', stream: 'https://example.invalid/ignored',
};

describe('ytify catalog to Folia song mapping', () => {
    it('preserves song identity, artist and duration, and excludes raw media fields', () => {
        expect(normalizeYtifySong(sourceTrack)).toEqual({
            id: 'Ggaks-34Fuc', title: 'Coward', artists: [{ id: 'fixture-artist', name: 'PENTAGON', ref: false }],
            album: { id: 'Coward', name: 'Coward', ref: false }, durationMs: 212_000,
        });
    });
    it('removes only a final Topic channel marker, not an artist name or internal words', () => {
        expect(normalizeYtifySong({ ...sourceTrack, author: 'Topic' })?.artists[0]?.name).toBe('Topic');
        expect(normalizeYtifySong({ ...sourceTrack, author: 'Artist - Topic Collective' })?.artists[0]?.name).toBe('Artist - Topic Collective');
        expect(normalizeYtifySong({ ...sourceTrack, author: ' - Topic ' })).toBeNull();
    });
    it('does not invent playback identity for other result kinds or malformed items', () => {
        expect(normalizeYtifySongResults([
            { ...sourceTrack, type: 'video' },
            { ...sourceTrack, type: 'playlist' },
            { ...sourceTrack, duration: '3:99' },
            { ...sourceTrack, author: ' ' },
            { ...sourceTrack, id: 'https://example.invalid' },
            null, sourceTrack, sourceTrack,
        ])).toHaveLength(1);
    });
});
