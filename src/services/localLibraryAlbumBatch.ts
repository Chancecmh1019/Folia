import type { LocalLibraryAssignment } from '../types/localLibrary';
import { appDatabase } from './appDatabase';
import { resolveEntityNames } from './localLibraryCatalogInternals';
import { buildLocalLibraryIndex, followEntityRedirect } from '../utils/localLibraryIndex';

export const MAX_ALBUM_BATCH = 100;
type PreviewRow = { title: string; album: string; before: LocalLibraryAssignment };
export type AlbumBatchPreview = { album: string; rows: PreviewRow[] };
export type AlbumBatchReceipt = { before: LocalLibraryAssignment[]; after: LocalLibraryAssignment[] };

export const sameBatchAssignment = (a: LocalLibraryAssignment | undefined, b: LocalLibraryAssignment) => Boolean(a)
  && a!.songId === b.songId && a!.albumEntityId === b.albumEntityId && a!.albumOrigin === b.albumOrigin
  && a!.artistOrigin === b.artistOrigin && a!.updatedAt === b.updatedAt
  && a!.artistEntityIds.length === b.artistEntityIds.length && a!.artistEntityIds.every((id, i) => id === b.artistEntityIds[i]);

export const selectedBatchIds = (ids: readonly string[]) => {
  const unique = Array.from(new Set(ids));
  if (!unique.length || unique.length > MAX_ALBUM_BATCH) throw new Error('Invalid album batch size');
  return unique;
};

export const previewAlbumBatch = (ids: readonly string[], value: string): Promise<AlbumBatchPreview> => {
  const selected = selectedBatchIds(ids);
  const album = value.trim();
  if (!album || Array.from(album).length > 200 || /[\u0000-\u001f]/.test(album)) throw new Error('Invalid album name');
  return appDatabase.transaction('r', [appDatabase.local_music, appDatabase.local_library_entities, appDatabase.local_library_assignments], async () => {
    const [songs, assignments, entities] = await Promise.all([
      appDatabase.local_music.bulkGet(selected),
      appDatabase.local_library_assignments.bulkGet(selected),
      appDatabase.local_library_entities.toArray(),
    ]);
    const index = buildLocalLibraryIndex(entities);
    return { album, rows: selected.flatMap((_, i) => {
      const song = songs[i], before = assignments[i];
      if (!song || !before) throw new Error('A selected track has changed. Review the batch again.');
      const entity = before.albumEntityId ? index.entitiesById.get(followEntityRedirect(before.albumEntityId, index.entitiesById) ?? '') : undefined;
      const display = entity?.displayName ?? '';
      return display === album ? [] : [{ title: song.title, album: display, before }];
    }) };
  });
};

export const applyAlbumBatch = (preview: AlbumBatchPreview): Promise<AlbumBatchReceipt> => {
  const before = preview.rows.map(row => row.before);
  const ids = selectedBatchIds(before.map(row => row.songId));
  if (ids.length !== before.length || !preview.album.trim()) throw new Error('Invalid album batch');
  return appDatabase.transaction('rw', [appDatabase.local_music, appDatabase.local_library_entities, appDatabase.local_library_assignments], async () => {
    const [songs, assignments, entities] = await Promise.all([
      appDatabase.local_music.bulkGet(ids), appDatabase.local_library_assignments.bulkGet(ids),
      appDatabase.local_library_entities.toArray(),
    ]);
    const index = buildLocalLibraryIndex(entities);
    if (before.some((row, i) => {
      const entity = row.albumEntityId ? index.entitiesById.get(followEntityRedirect(row.albumEntityId, index.entitiesById) ?? '') : undefined;
      return songs[i]?.title !== preview.rows[i].title || !sameBatchAssignment(assignments[i], row)
        || (entity?.displayName ?? '') !== preview.rows[i].album;
    })) throw new Error('A selected track has changed. Review the batch again.');
    const count = entities.length;
    const [albumEntityId] = resolveEntityNames(entities, 'album', [preview.album]);
    if (!albumEntityId) throw new Error('Invalid album name');
    const target = entities.find(entity => entity.id === albumEntityId);
    if (target?.displayName !== preview.album) throw new Error('Choose the existing album spelling before applying');
    const after = before.map(row => ({ ...row, albumEntityId, albumOrigin: 'manual' as const, updatedAt: Math.max(Date.now(), row.updatedAt + 1) }));
    if (entities.length > count) await appDatabase.local_library_entities.bulkPut(entities.slice(count));
    await appDatabase.local_library_assignments.bulkPut(after);
    return { before, after };
  });
};

export const undoAlbumBatch = (receipt: AlbumBatchReceipt): Promise<void> => {
  const ids = selectedBatchIds(receipt.after.map(row => row.songId));
  return appDatabase.transaction('rw', [appDatabase.local_library_entities, appDatabase.local_library_assignments], async () => {
    const assignment = await appDatabase.local_library_assignments.bulkGet(ids);
    const priorAlbumIds = Array.from(new Set(receipt.before.flatMap(row => row.albumEntityId || [])));
    const previousAlbums = await appDatabase.local_library_entities.bulkGet(priorAlbumIds);
    if (receipt.after.some((row, i) => !sameBatchAssignment(assignment[i], row))
      || previousAlbums.some(entity => !entity || entity.mergedInto)) throw new Error('The album assignments changed after the batch');
    await appDatabase.local_library_assignments.bulkPut(receipt.before);
  });
};
