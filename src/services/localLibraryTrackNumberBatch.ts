import type { LocalSong } from '../types';
import { appDatabase } from './appDatabase';
import { selectedBatchIds } from './localLibraryAlbumBatch';

type TrackSnapshot = Pick<LocalSong, 'id' | 'title' | 'filePath' | 'addedAt' | 'discNumber' | 'trackNumber'>;
type NumberRow = { before: TrackSnapshot; after: number };
export type TrackNumberBatch = { start: number; rows: NumberRow[] };

export const MAX_LOCAL_TRACK_NUMBER = 9999;
export class MixedDiscNumberingError extends Error {
    constructor() { super('Select tracks from the same disc before numbering'); }
}
const failure = 'The selected tracks changed. Review the numbering again.';
const snapshot = (song: LocalSong): TrackSnapshot => ({
    id: song.id, title: song.title, filePath: song.filePath, addedAt: song.addedAt,
    discNumber: song.discNumber, trackNumber: song.trackNumber,
});

const isSameTrack = (current: LocalSong | undefined, before: TrackSnapshot, expectedNumber: number | undefined) =>
    current != null && current.id === before.id && current.filePath === before.filePath && current.addedAt === before.addedAt
    && current.discNumber === before.discNumber && current.trackNumber === expectedNumber;

function verifyRange(start: number, count: number) {
    if (!Number.isInteger(start) || start < 1 || start + count - 1 > MAX_LOCAL_TRACK_NUMBER) throw new Error('Invalid track number range');
}

export async function previewTrackNumberBatch(ids: readonly string[], start: number): Promise<TrackNumberBatch> {
    const selected = selectedBatchIds(ids);
    verifyRange(start, selected.length);
    const tracks = await appDatabase.local_music.bulkGet(selected);
    const rows = tracks.map((song, i) => {
        if (!song) throw new Error(failure);
        return { before: snapshot(song), after: start + i };
    });
    if (rows.some(row => row.before.discNumber !== rows[0].before.discNumber)) {
        throw new MixedDiscNumberingError();
    }
    return { start, rows };
}

function assertPlan(plan: TrackNumberBatch) {
    const ids = selectedBatchIds(plan.rows.map(row => row.before.id));
    verifyRange(plan.start, ids.length);
    if (plan.rows.length !== ids.length || plan.rows.some((row, i) => row.after !== plan.start + i
        || row.before.discNumber !== plan.rows[0].before.discNumber)) throw new Error('Invalid numbering preview');
    return ids;
}

export async function applyTrackNumberBatch(plan: TrackNumberBatch): Promise<TrackNumberBatch> {
    const ids = assertPlan(plan);
    return appDatabase.transaction('rw', appDatabase.local_music, async () => {
        const current = await appDatabase.local_music.bulkGet(ids);
        if (plan.rows.some(({ before }, i) => !isSameTrack(current[i], before, before.trackNumber)
            || current[i]?.title !== before.title)) throw new Error(failure);
        await appDatabase.local_music.bulkPut(plan.rows.flatMap(
            ({ before, after }, i) => before.trackNumber === after ? [] : [{ ...current[i]!, trackNumber: after }],
        ));
        return plan;
    });
}

export async function undoTrackNumberBatch(plan: TrackNumberBatch): Promise<void> {
    const ids = assertPlan(plan);
    return appDatabase.transaction('rw', appDatabase.local_music, async () => {
        const current = await appDatabase.local_music.bulkGet(ids);
        if (plan.rows.some(({ before, after }, i) => !isSameTrack(current[i], before, after))) throw new Error(failure);
        await appDatabase.local_music.bulkPut(plan.rows.flatMap(({ before, after }, i) => {
            if (before.trackNumber === after) return [];
            const next = { ...current[i]! };
            if (before.trackNumber === undefined) delete next.trackNumber;
            else next.trackNumber = before.trackNumber;
            return [next];
        }));
    });
}
