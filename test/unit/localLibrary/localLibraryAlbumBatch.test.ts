import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { appDatabase } from '@/services/appDatabase';
import { assignImportedSongs, applyManualLibraryDraft } from '@/services/localLibraryCatalogService';
import { applyAlbumBatch, previewAlbumBatch, undoAlbumBatch } from '@/services/localLibraryAlbumBatch';
import type { LocalSong } from '@/types';

const track = (id: string, album: string): LocalSong => ({
    id, title: id, titleOrigin: 'import', fileName: `${id}.mp3`, filePath: `Test/${id}.mp3`,
    duration: 1000, fileSize: 100, mimeType: 'audio/mpeg', addedAt: 1, trackNumber: 7, discNumber: 2,
    importedMetadata: { title: id, titleSource: 'filename', artistNames: ['Artist'], albumName: album },
});
const assignments = () => appDatabase.local_library_assignments.bulkGet(['a', 'b', 'other']);
const display = async (name: string) => {
    const assignment = await appDatabase.local_library_assignments.get(name);
    return (await appDatabase.local_library_entities.get(assignment!.albumEntityId!))!.displayName;
};

describe('reviewed album batch editing', () => {
    beforeEach(async () => {
        await appDatabase.delete();
        await appDatabase.open();
        await assignImportedSongs([track('a', 'Before A'), track('b', 'Before B'), track('other', 'Not selected')]);
    });
    afterEach(() => appDatabase.delete());

    it('previews exact changes, saves only selected library assignments and reopens to the saved values', async () => {
        const before = await assignments();
        const songs = await appDatabase.local_music.toArray();
        const proposed = await previewAlbumBatch(['a', 'b', 'a'], '  新しい 앨범  ');
        expect(proposed.rows.map(row => [row.title, row.album])).toEqual([['a', 'Before A'], ['b', 'Before B']]);
        expect(await assignments()).toEqual(before);
        const receipt = await applyAlbumBatch(proposed);
        appDatabase.close();
        await appDatabase.open();
        expect(await display('a')).toBe('新しい 앨범');
        expect(await display('b')).toBe('新しい 앨범');
        expect(await display('other')).toBe('Not selected');
        expect((await assignments())[0]?.artistEntityIds).toEqual(before[0]?.artistEntityIds);
        expect(await appDatabase.local_music.toArray()).toEqual(songs);
        expect((await previewAlbumBatch(['a', 'b'], '新しい 앨범')).rows).toEqual([]);
        await undoAlbumBatch(receipt);
        expect(await assignments()).toEqual(before);
    });

    it('does not partially apply after a selected assignment changes or a song disappears', async () => {
        const proposed = await previewAlbumBatch(['a', 'b'], 'Batch album');
        await applyManualLibraryDraft('b', { album: 'New B' });
        await expect(applyAlbumBatch(proposed)).rejects.toThrow('changed');
        expect(await display('a')).toBe('Before A');
        const retry = await previewAlbumBatch(['a', 'b'], 'Batch album');
        await appDatabase.local_music.delete('b');
        await expect(applyAlbumBatch(retry)).rejects.toThrow('changed');
        expect(await display('a')).toBe('Before A');
    });

    it('does not undo over subsequent edits', async () => {
        const receipt = await applyAlbumBatch(await previewAlbumBatch(['a', 'b'], 'Batch album'));
        await applyManualLibraryDraft('a', { album: 'Newer album' });
        await expect(undoAlbumBatch(receipt)).rejects.toThrow('changed');
        expect(await display('a')).toBe('Newer album');
        expect(await display('b')).toBe('Batch album');
    });
});
