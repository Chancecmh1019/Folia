import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { appDatabase } from '@/services/appDatabase';
import { assignImportedSongs, applyManualLibraryDraft } from '@/services/localLibraryCatalogService';
import { applyArtistBatch, previewArtistBatch, undoArtistBatch } from '@/services/localLibraryArtistBatch';
import type { LocalSong } from '@/types';

const track = (id: string): LocalSong => ({
    id, title: id, titleOrigin: 'import', fileName: id + '.mp3', filePath: 'Test/' + id + '.mp3',
    duration: 1000, fileSize: 100, mimeType: 'audio/mpeg', addedAt: 1, trackNumber: 3, discNumber: 2,
    importedMetadata: { title: id, titleSource: 'filename', artistNames: ['Original ' + id], albumName: 'Album ' + id },
});
const assignments = () => appDatabase.local_library_assignments.bulkGet(['a', 'b', 'other']);

describe('reviewed artist batch editing', () => {
    beforeEach(async () => {
        await appDatabase.delete();
        await appDatabase.open();
        await assignImportedSongs(['a', 'b', 'other'].map(track));
    });
    afterEach(() => appDatabase.delete());

    it('preserves ordered credits containing punctuation, album data and unselected tracks; supports undo', async () => {
        const before = await assignments();
        const songs = await appDatabase.local_music.toArray();
        const credits = ['  日本語、合作  ', '한국어, Ensemble'];
        const proposed = await previewArtistBatch(['a', 'b', 'a'], credits);
        expect(proposed.rows.map(row => row.credits)).toEqual([['Original a'], ['Original b']]);
        expect(await assignments()).toEqual(before);
        const receipt = await applyArtistBatch(proposed);
        appDatabase.close();
        await appDatabase.open();
        const after = await assignments();
        for (let i = 0; i < 2; i++) {
            expect(after[i]?.albumEntityId).toBe(before[i]?.albumEntityId);
            const artists = await appDatabase.local_library_entities.bulkGet(after[i]!.artistEntityIds);
            expect(artists.map(artist => artist?.displayName)).toEqual(['日本語、合作', '한국어, Ensemble']);
        }
        expect(after[2]).toEqual(before[2]);
        expect(await appDatabase.local_music.toArray()).toEqual(songs);
        expect((await previewArtistBatch(['a', 'b'], credits)).rows).toEqual([]);
        await undoArtistBatch(receipt);
        expect(await assignments()).toEqual(before);
    });

    it('rejects stale selections without partial writes and refuses undo over subsequent edits', async () => {
        const proposed = await previewArtistBatch(['a', 'b'], ['New Artist']);
        await applyManualLibraryDraft('b', { album: 'New Album' });
        const changed = await assignments();
        await expect(applyArtistBatch(proposed)).rejects.toThrow('changed');
        expect(await assignments()).toEqual(changed);
        const receipt = await applyArtistBatch(await previewArtistBatch(['a', 'b'], ['New Artist']));
        await applyManualLibraryDraft('a', { album: 'Another Album' });
        const newer = await assignments();
        await expect(undoArtistBatch(receipt)).rejects.toThrow('changed');
        expect(await assignments()).toEqual(newer);
    });

    it('rejects empty and duplicate credits before applying anything', () => {
        expect(() => previewArtistBatch(['a'], [])).toThrow('Invalid artist credits');
        expect(() => previewArtistBatch(['a'], ['A', ' A '])).toThrow('Invalid artist credits');
    });
});
