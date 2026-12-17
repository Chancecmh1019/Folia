import type { LocalSong } from '../types';

const DURATION_TOLERANCE_MS = 1100;
const identityText = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

export type DuplicateReviewGroup = { id: string; tracks: readonly LocalSong[] };

/**
 * Conservative, read-only metadata candidates, not fingerprints. Keep version qualifiers and
 * credited-artist order. Bound the full span of each group, rather than chaining similar durations.
 */
export function findLocalDuplicateReviewGroups(songs: readonly LocalSong[]): DuplicateReviewGroup[] {
    const search = new Map<string, LocalSong[]>();
    const seen = new Set<string>();
    for (const track of songs) {
        const { title, titleSource, artistNames } = track.importedMetadata;
        if (seen.has(track.id) || titleSource !== 'embedded' || !Number.isFinite(track.duration) || track.duration <= 0) continue;
        const normalizedTitle = identityText(title);
        const artists = artistNames.map(identityText).filter(Boolean);
        if (!normalizedTitle || !artists.length) continue;
        seen.add(track.id);
        const key = JSON.stringify([normalizedTitle, artists]);
        let bucket = search.get(key);
        if (!bucket) { bucket = []; search.set(key, bucket); }
        bucket.push(track);
    }
    const groups: DuplicateReviewGroup[] = [];
    const flush = (tracks: LocalSong[]) => {
        if (tracks.length > 1) groups.push({ id: tracks[0].id, tracks });
    };
    for (const bucket of search.values()) {
        if (bucket.length < 2) continue;
        bucket.sort((a, b) => a.duration - b.duration || a.id.localeCompare(b.id));
        let group: LocalSong[] = [];
        for (const track of bucket) {
            if (group.length && track.duration - group[0].duration > DURATION_TOLERANCE_MS) {
                flush(group);
                group = [];
            }
            group.push(track);
        }
        flush(group);
    }
    return groups.sort((a, b) => b.tracks.length - a.tracks.length || a.id.localeCompare(b.id));
}
