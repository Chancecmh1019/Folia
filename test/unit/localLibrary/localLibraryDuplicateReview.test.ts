import { expect, it } from 'vitest';
import type { LocalSong } from '@/types';
import { findLocalDuplicateReviewGroups } from '@/utils/localLibraryDuplicateReview';

const track = (id: string, duration: number, title = '夜明け', artists = ['Artist'], titleSource: 'embedded' | 'filename' = 'embedded'): LocalSong => ({
    id, title, titleOrigin: 'import', importedMetadata: { title, artistNames: artists, titleSource },
    fileName: `${id}.mp3`, filePath: `Music/${id}.mp3`, duration, fileSize: 1, mimeType: 'audio/mpeg', addedAt: 1,
});
const ids = (songs: LocalSong[]) => findLocalDuplicateReviewGroups(songs).map(group => group.tracks.map(t => t.id));

it('normalizes multilingual metadata conservatively but ignores unknown durations, filename guesses and live versions', () => {
    const exact = track('a', 181_000, 'Ｓｏｎｇ', ['아티스트']);
    const near = track('b', 181_800, 'Song', ['아티스트']);
    expect(ids([exact, near, track('live', 181_001, 'Song (Live)', ['아티스트']),
        track('different-credit', 181_001, 'Song', ['Guest', '아티스트']),
        track('unknown', 0, 'Song', ['아티스트']), track('filename', 181_000, 'Song', ['아티스트'], 'filename'),
        track('untagged', 181_000, 'Song', []), exact])).toEqual([['a', 'b']]);
});

it('uses the full duration span, so intermediate near matches cannot join different edits', () => {
    expect(ids([track('a', 180_000), track('b', 181_000), track('c', 182_000), track('d', 182_900)]))
        .toEqual([['a', 'b'], ['c', 'd']]);
});
