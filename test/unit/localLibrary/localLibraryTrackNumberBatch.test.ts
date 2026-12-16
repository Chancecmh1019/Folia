import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LocalSong } from '@/types';
import { appDatabase } from '@/services/appDatabase';
import { applyTrackNumberBatch, previewTrackNumberBatch, undoTrackNumberBatch } from '@/services/localLibraryTrackNumberBatch';

const make = (id: string, discNumber = 1, trackNumber?: number): LocalSong => ({
    id, title: id, titleOrigin: 'import', fileName: id + '.mp3', filePath: 'Test/' + id + '.mp3',
    duration: 1000, fileSize: 100, mimeType: 'audio/mpeg', addedAt: 1, discNumber, trackNumber,
    importedMetadata: { title: id, titleSource: 'filename', artistNames: ['Artist'], albumName: 'Album' },
});
const read = () => appDatabase.local_music.toArray();

describe('ordered track numbering in the library', () => {
    beforeEach(async () => {
        await appDatabase.delete();
        await appDatabase.open();
        await appDatabase.local_music.bulkAdd([make('a', 1, 8), make('b'), make('c', 2, 5)]);
    });
    afterEach(() => appDatabase.delete());

    it('uses reviewed order, preserves the disc and unselected tracks, persists and restores old numbers', async () => {
        const baseline = await read();
        const view = await previewTrackNumberBatch(['b', 'a', 'b'], 2);
        expect(view.rows.map(row => [row.before.title, row.after])).toEqual([['b', 2], ['a', 3]]);
        expect(await read()).toEqual(baseline);
        await applyTrackNumberBatch(view);
        appDatabase.close();
        await appDatabase.open();
        const changed = await read();
        expect(changed).toEqual([{ ...baseline[0], trackNumber: 3 }, { ...baseline[1], trackNumber: 2 }, baseline[2]]);
        await undoTrackNumberBatch(view);
        expect((await read()).map(song => song.trackNumber)).toEqual([8, undefined, 5]);
    });

    it('rejects mixed disc, overflow and changing the ordered preview', async () => {
        await expect(previewTrackNumberBatch(['a', 'c'], 1)).rejects.toThrow('same disc');
        await expect(previewTrackNumberBatch(['a', 'b'], 9999)).rejects.toThrow('range');
        const view = await previewTrackNumberBatch(['a', 'b'], 1);
        const malformed = { ...view, rows: view.rows.slice().reverse() };
        await expect(applyTrackNumberBatch(malformed)).rejects.toThrow('Invalid numbering preview');
    });

    it('applies and undoes atomically without overwriting a newer track number', async () => {
        const view = await previewTrackNumberBatch(['a', 'b'], 1);
        await appDatabase.local_music.update('b', { trackNumber: 999 });
        const changed = await read();
        await expect(applyTrackNumberBatch(view)).rejects.toThrow('changed');
        expect(await read()).toEqual(changed);
        const recheck = await previewTrackNumberBatch(['a', 'b'], 2);
        await applyTrackNumberBatch(recheck);
        await appDatabase.local_music.update('b', { trackNumber: 99 });
        const newer = await read();
        await expect(undoTrackNumberBatch(recheck)).rejects.toThrow('changed');
        expect(await read()).toEqual(newer);
    });
});
