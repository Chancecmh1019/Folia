import type { LocalSong } from '../types';
import type {
  LocalLibraryAssignment,
  LocalLibraryEntity,
  LocalSongMetadataSource,
} from '../types/localLibrary';
import { buildLocalLibraryIndex, followEntityRedirect } from '../utils/localLibraryIndex';
import {
  cleanLocalLibraryName,
  getImportedAlbumName,
  getImportedArtistNames,
  splitLocalLibraryArtistNames,
} from '../utils/localLibraryNames';
import { forgetOnlineMatch, withoutLocalCoverReplacement } from '../utils/localSongFieldPlan';
import { appDatabase } from './appDatabase';
import { createLocalLibraryAssignment, resolveEntityNames } from './localLibraryCatalogInternals';
import { assignImportedSongs } from './localLibraryImportCatalog';
import { sanitizeLocalSongForStorage } from './repositories/localSongRepository';
import { deleteUnreferencedLocalCoverAssets, saveLibraryCoverBlob } from './localCoverAssetService';
import { decodeCoverArtArchiveThumbnail } from './musicBrainzMetadataSearch';
import { validateLocalSongCover, type LibraryCoverSelection } from './localSongCoverSelection';

// src/services/localLibraryCatalogService.ts
// Applies every song/entity/assignment mutation in a single Dexie transaction.

export { assignImportedSongs, ensureLocalLibraryInitialized } from './localLibraryImportCatalog';
export {
  applyAutoMatchedOnlineMetadata,
  patchLocalSongLyricMatch,
  reconcileLocalSongFieldPlans,
  recordLocalSongMetadataMatchState,
  restoreAutoMatchedFieldPlans,
} from './localLibraryFieldPlanWrites';
export type { LocalSongLyricPatch } from './localLibraryFieldPlanWrites';
export {
  mergeEntities,
  moveEntityMembersToExistingEntity,
  setEntityDisplayName,
  splitArtistEntityToTargets,
  splitEntity,
} from './localLibraryEntityMutations';

export interface MatchedLocalMetadata {
  source?: LocalSongMetadataSource;
  title?: string;
  artists?: Array<{ id?: number | string; name: string }>;
  album?: { id?: number | string; name: string };
  songId?: number | string;
  coverUrl?: string;
}

/**
 * Writes a match the user picked in a match dialog: the candidate is stored as a manual match and, unless only its
 * lyrics are taken (`lyricsOnly`), its title, artists and album replace the shown ones as 'manual-match'. Automatic
 * matches never come through here; they fill gaps through the field plan (localLibraryFieldPlanWrites.ts).
 */
export const applyMatchedMetadata = async (
  songId: string,
  metadata: MatchedLocalMetadata,
  options: {
    lyricsOnly?: boolean;
    songPatch?: Partial<LocalSong>;
    /** The cover was left as it is: an online cover the song shows keeps its address in the stored match. */
    keepShownCover?: boolean;
  } = {},
): Promise<LocalSong | undefined> => {
  return await appDatabase.transaction(
    'rw',
    [appDatabase.local_music, appDatabase.local_library_entities, appDatabase.local_library_assignments],
    async () => {
      const song = await appDatabase.local_music.get(songId);
      if (!song) return undefined;
      const patched: LocalSong = { ...song, ...options.songPatch };
      // The file's cover picked here: a match the folder batch let replace it must not switch it back later.
      const updatedSong = options.songPatch?.useOnlineCover === false ? withoutLocalCoverReplacement(patched) : patched;
      if (metadata.source) {
        updatedSong.onlineMetadata = {
          source: metadata.source,
          songId: metadata.songId,
          albumId: metadata.album?.id,
          title: cleanLocalLibraryName(metadata.title),
          artists: metadata.artists?.filter(artist => cleanLocalLibraryName(artist.name)) || [],
          album: cleanLocalLibraryName(metadata.album?.name)
            ? { id: metadata.album?.id, name: cleanLocalLibraryName(metadata.album?.name)! }
            : undefined,
          coverUrl: options.keepShownCover && updatedSong.useOnlineCover ? song.onlineMetadata?.coverUrl : metadata.coverUrl,
          matchMode: 'manual',
          matchedAt: Date.now(),
        };
      }
      if (!options.lyricsOnly) {
        const entities = await appDatabase.local_library_entities.toArray();
        const current = await appDatabase.local_library_assignments.get(songId);
        const hasArtistMetadata = metadata.artists !== undefined;
        const artists = metadata.artists?.filter(artist => cleanLocalLibraryName(artist.name)) || [];
        const artistIds = hasArtistMetadata
          ? resolveEntityNames(entities, 'artist', artists.map(artist => artist.name), current?.artistEntityIds)
          : current?.artistEntityIds || [];
        const albumName = cleanLocalLibraryName(metadata.album?.name);
        const albumId = albumName
          ? resolveEntityNames(entities, 'album', [albumName], current?.albumEntityId ? [current.albumEntityId] : [])[0]
          : current?.albumEntityId;
        if (metadata.title?.trim()) {
          updatedSong.title = metadata.title.trim();
          updatedSong.titleOrigin = 'manual-match';
        }
        await Promise.all([
          appDatabase.local_library_entities.bulkPut(entities),
          appDatabase.local_library_assignments.put({
            songId,
            artistEntityIds: artistIds,
            artistOrigin: hasArtistMetadata ? 'manual-match' : current?.artistOrigin || 'import',
            albumEntityId: albumId,
            albumOrigin: albumName ? 'manual-match' : current?.albumOrigin || 'import',
            updatedAt: Date.now(),
          }),
        ]);
      }
      await appDatabase.local_music.put(sanitizeLocalSongForStorage(updatedSong));
      return updatedSong;
    },
  );
};

export const applyManualMetadata = async (
  songId: string,
  artistNames: string[],
  albumName?: string,
): Promise<LocalSong | undefined> => {
  return await appDatabase.transaction(
    'rw',
    [appDatabase.local_music, appDatabase.local_library_entities, appDatabase.local_library_assignments],
    async () => {
      const song = await appDatabase.local_music.get(songId);
      if (!song) return undefined;
      const entities = await appDatabase.local_library_entities.toArray();
      const current = await appDatabase.local_library_assignments.get(songId);
      const cleanedArtists = artistNames.flatMap(splitLocalLibraryArtistNames);
      const cleanedAlbum = cleanLocalLibraryName(albumName);
      const artistIds = resolveEntityNames(entities, 'artist', cleanedArtists, current?.artistEntityIds);
      const albumId = cleanedAlbum
        ? resolveEntityNames(entities, 'album', [cleanedAlbum], current?.albumEntityId ? [current.albumEntityId] : [])[0]
        : undefined;
      await Promise.all([
        appDatabase.local_library_entities.bulkPut(entities),
        appDatabase.local_library_assignments.put(createLocalLibraryAssignment(songId, artistIds, albumId, 'manual')),
      ]);
      return song;
    },
  );
};

export interface ManualLibraryDraftPatch {
  title?: string;
  /** Already separate credits; punctuation inside an artist name is part of that name. */
  artists?: readonly string[];
  album?: string;
  trackNumber?: number | null;
  discNumber?: number | null;
  libraryCover?: LibraryCoverSelection | null;
}

/** Save approved display fields and optional library-only art without touching file tags or imported snapshots. */
export const applyManualLibraryDraft = async (songId: string, patch: ManualLibraryDraftPatch): Promise<LocalSong> => {
  const title = patch.title?.trim();
  if (patch.title !== undefined && !title) throw new Error('Title is required');
  for (const number of [patch.trackNumber, patch.discNumber]) {
    if (number != null && (!Number.isInteger(number) || number < 1 || number > 9999)) throw new Error('Invalid track or disc number');
  }
  const cover = patch.libraryCover;
  let approvedCover: LocalSong['libraryCover'];
  let previousCoverId: string | undefined;
  if (cover) {
    if (!await appDatabase.local_music.get(songId)) throw new Error('Local track is no longer in the library');
    if ('source' in cover) {
      if (cover.source !== 'local-image') throw new Error('Invalid cover source');
      const assetId = await saveLibraryCoverBlob(await validateLocalSongCover(cover.image));
      approvedCover = { source: 'local-image', assetId };
    } else {
      const assetId = await saveLibraryCoverBlob(decodeCoverArtArchiveThumbnail(cover));
      approvedCover = { source: 'cover-art-archive', releaseId: cover.releaseId, assetId };
    }
  }
  const nextSong = await appDatabase.transaction(
    'rw',
    [appDatabase.local_music, appDatabase.local_library_entities, appDatabase.local_library_assignments],
    async () => {
      const song = await appDatabase.local_music.get(songId);
      if (!song) throw new Error('Local track is no longer in the library');
      const next: LocalSong = { ...song };
      if (cover !== undefined) {
        previousCoverId = song.libraryCover?.assetId;
        if (approvedCover) next.libraryCover = approvedCover;
        else delete next.libraryCover;
      }
      if (title !== undefined) { next.title = title; next.titleOrigin = 'manual-match'; }
      if (patch.trackNumber !== undefined) next.trackNumber = patch.trackNumber ?? undefined;
      if (patch.discNumber !== undefined) next.discNumber = patch.discNumber ?? undefined;
      if (patch.artists !== undefined || patch.album !== undefined) {
        const current = await appDatabase.local_library_assignments.get(songId);
        const entities = await appDatabase.local_library_entities.toArray();
        const assignment = current ?? createLocalLibraryAssignment(
          songId,
          resolveEntityNames(entities, 'artist', getImportedArtistNames(song)),
          resolveEntityNames(entities, 'album', getImportedAlbumName(song) ? [getImportedAlbumName(song)!] : [])[0],
          'import',
        );
        if (patch.artists !== undefined) {
          assignment.artistEntityIds = resolveEntityNames(entities, 'artist', patch.artists.map(name => name.trim()).filter(Boolean), assignment.artistEntityIds);
          assignment.artistOrigin = 'manual';
        }
        if (patch.album !== undefined) {
          const album = patch.album.trim();
          assignment.albumEntityId = album
            ? resolveEntityNames(entities, 'album', [album], assignment.albumEntityId ? [assignment.albumEntityId] : [])[0]
            : undefined;
          assignment.albumOrigin = 'manual';
        }
        await appDatabase.local_library_entities.bulkPut(entities);
        await appDatabase.local_library_assignments.put({ ...assignment, updatedAt: Date.now() });
      }
      await appDatabase.local_music.put(sanitizeLocalSongForStorage(next));
      return next;
    },
  );
  if (previousCoverId && previousCoverId !== approvedCover?.assetId) {
    // The transaction has committed; a cleanup failure must not masquerade as a failed save.
    await deleteUnreferencedLocalCoverAssets([previousCoverId]).catch(error => console.warn('[Library] Cover cleanup failed', error));
  }
  return nextSong;
};

/**
 * Sets every shown name of the song (title, artists, album) back to the file's, manual ones too, with `songPatch`
 * applied. `forgetOnlineMatch`: "don't use online data", which also forgets the stored online match whatever picked
 * it (forgetOnlineMatch in utils/localSongFieldPlan.ts), so no lyric match is made from that identity, and no view
 * falls back to its cover.
 */
export const restoreImportedMetadata = async (
  songId: string,
  songPatch: Partial<LocalSong> = {},
  options: { forgetOnlineMatch?: boolean } = {},
): Promise<LocalSong | undefined> => appDatabase.transaction(
  'rw',
  [appDatabase.local_music, appDatabase.local_library_entities, appDatabase.local_library_assignments],
  async () => {
    const song = await appDatabase.local_music.get(songId);
    if (!song) return undefined;
    const merged: LocalSong = {
      ...song,
      ...songPatch,
      title: song.importedMetadata.title,
      titleOrigin: 'import',
    };
    const patched = songPatch.useOnlineCover === false ? withoutLocalCoverReplacement(merged) : merged;
    const restored = options.forgetOnlineMatch && patched.onlineMetadata ? forgetOnlineMatch(patched, Date.now()) : patched;
    const entities = await appDatabase.local_library_entities.toArray();
    const current = await appDatabase.local_library_assignments.get(songId);
    const artistEntityIds = resolveEntityNames(
      entities,
      'artist',
      getImportedArtistNames(restored),
      current?.artistEntityIds,
    );
    const albumName = getImportedAlbumName(restored);
    const albumEntityId = albumName
      ? resolveEntityNames(entities, 'album', [albumName], current?.albumEntityId ? [current.albumEntityId] : [])[0]
      : undefined;
    await Promise.all([
      appDatabase.local_music.put(sanitizeLocalSongForStorage(restored)),
      appDatabase.local_library_entities.bulkPut(entities),
      appDatabase.local_library_assignments.put(createLocalLibraryAssignment(
        songId,
        artistEntityIds,
        albumEntityId,
        'import',
      )),
    ]);
    return restored;
  },
);

const getAssignmentEntityIds = (assignment: LocalLibraryAssignment): string[] => [
  ...assignment.artistEntityIds,
  ...(assignment.albumEntityId ? [assignment.albumEntityId] : []),
];

const collectOrphanedEntityIds = (
  deletedAssignments: LocalLibraryAssignment[],
  remainingAssignments: LocalLibraryAssignment[],
  entities: LocalLibraryEntity[],
): string[] => {
  const { entitiesById } = buildLocalLibraryIndex(entities);
  const resolveEntityId = (entityId: string) => followEntityRedirect(entityId, entitiesById) || entityId;
  const affectedEntityIds = new Set(
    deletedAssignments.flatMap(getAssignmentEntityIds).map(resolveEntityId),
  );
  const referencedEntityIds = new Set(
    remainingAssignments.flatMap(getAssignmentEntityIds).map(resolveEntityId),
  );

  return entities
    .filter(entity => {
      const resolvedId = resolveEntityId(entity.id);
      return affectedEntityIds.has(resolvedId) && !referencedEntityIds.has(resolvedId);
    })
    .map(entity => entity.id);
};

// Deletes songs and assignments atomically, then removes only entity families with no remaining members.
const deleteSongRecords = async (songIds: string[]): Promise<void> => {
  const uniqueSongIds = Array.from(new Set(songIds));
  if (uniqueSongIds.length === 0) return;
  let deletedCoverAssetIds: string[] = [];

  await appDatabase.transaction(
    'rw',
    [
      appDatabase.local_music,
      appDatabase.local_library_entities,
      appDatabase.local_library_assignments,
    ],
    async () => {
      const deletedSongIdSet = new Set(uniqueSongIds);
      const [deletedSongs, deletedAssignments, assignments, entities] = await Promise.all([
        appDatabase.local_music.bulkGet(uniqueSongIds),
        appDatabase.local_library_assignments.bulkGet(uniqueSongIds),
        appDatabase.local_library_assignments.toArray(),
        appDatabase.local_library_entities.toArray(),
      ]);
      const orphanedEntityIds = collectOrphanedEntityIds(
        deletedAssignments.filter((assignment): assignment is LocalLibraryAssignment => Boolean(assignment)),
        assignments.filter(assignment => !deletedSongIdSet.has(assignment.songId)),
        entities,
      );
      deletedCoverAssetIds = deletedSongs.flatMap(song => [song?.localCoverAssetId, song?.libraryCover?.assetId].filter((id): id is string => Boolean(id)));

      await Promise.all([
        appDatabase.local_music.bulkDelete(uniqueSongIds),
        appDatabase.local_library_assignments.bulkDelete(uniqueSongIds),
        appDatabase.local_library_entities.bulkDelete(orphanedEntityIds),
      ]);
    },
  );
  await deleteUnreferencedLocalCoverAssets(deletedCoverAssetIds);
};

export const deleteSongAssignment = async (songId: string): Promise<void> => deleteSongRecords([songId]);

export const deleteSongAssignments = async (songIds: string[]): Promise<void> => deleteSongRecords(songIds);
