import type { LocalLibraryAssignment } from '../types/localLibrary';
import { buildLocalLibraryIndex, followEntityRedirect } from '../utils/localLibraryIndex';
import { appDatabase } from './appDatabase';
import { sameBatchAssignment, selectedBatchIds } from './localLibraryAlbumBatch';
import { resolveEntityNames } from './localLibraryCatalogInternals';

type ArtistRow = { title: string; credits: string[]; before: LocalLibraryAssignment };
export type ArtistBatchPreview = { credits: string[]; rows: ArtistRow[] };
export type ArtistBatchReceipt = { before: LocalLibraryAssignment[]; after: LocalLibraryAssignment[] };

const sameCredits = (a: readonly string[], b: readonly string[]) =>
    a.length === b.length && a.every((name, index) => name === b[index]);

function validateCredits(names: readonly string[]) {
    const credits = names.map(name => name.trim());
    if (!credits.length || credits.length > 12 || new Set(credits).size !== credits.length
        || credits.some(name => !name || Array.from(name).length > 200 || /[\u0000-\u001f]/.test(name))) {
        throw new Error('Invalid artist credits');
    }
    return credits;
}

function currentCredits(assignment: LocalLibraryAssignment, index: ReturnType<typeof buildLocalLibraryIndex>) {
    return assignment.artistEntityIds.map(id => {
        const resolved = followEntityRedirect(id, index.entitiesById);
        const artist = resolved ? index.entitiesById.get(resolved) : undefined;
        if (!artist || artist.kind !== 'artist') throw new Error('An artist credit changed; review the batch again');
        return artist.displayName;
    });
}

export function previewArtistBatch(ids: readonly string[], names: readonly string[]): Promise<ArtistBatchPreview> {
    const selected = selectedBatchIds(ids);
    const credits = validateCredits(names);
    return appDatabase.transaction('r', [appDatabase.local_music, appDatabase.local_library_entities, appDatabase.local_library_assignments], async () => {
        const [songs, assignments, entities] = await Promise.all([
            appDatabase.local_music.bulkGet(selected),
            appDatabase.local_library_assignments.bulkGet(selected),
            appDatabase.local_library_entities.toArray(),
        ]);
        const index = buildLocalLibraryIndex(entities);
        return { credits, rows: selected.flatMap((_, i) => {
            const song = songs[i], before = assignments[i];
            if (!song || !before) throw new Error('A selected track changed; review the batch again');
            const prior = currentCredits(before, index);
            return sameCredits(prior, credits) ? [] : [{ title: song.title, credits: prior, before }];
        }) };
    });
}

export function applyArtistBatch(preview: ArtistBatchPreview): Promise<ArtistBatchReceipt> {
    const credits = validateCredits(preview.credits);
    const before = preview.rows.map(row => row.before);
    const ids = selectedBatchIds(before.map(row => row.songId));
    if (before.length !== ids.length) throw new Error('Invalid artist batch');
    return appDatabase.transaction('rw', [appDatabase.local_music, appDatabase.local_library_entities, appDatabase.local_library_assignments], async () => {
        const [songs, assignments, entities] = await Promise.all([
            appDatabase.local_music.bulkGet(ids), appDatabase.local_library_assignments.bulkGet(ids),
            appDatabase.local_library_entities.toArray(),
        ]);
        const index = buildLocalLibraryIndex(entities);
        if (before.some((row, i) => songs[i]?.title !== preview.rows[i].title
            || !sameBatchAssignment(assignments[i], row)
            || !sameCredits(currentCredits(row, index), preview.rows[i].credits))) {
            throw new Error('A selected track changed; review the batch again');
        }
        const count = entities.length;
        const artistEntityIds = resolveEntityNames(entities, 'artist', credits);
        const byId = new Map(entities.map(entity => [entity.id, entity]));
        if (artistEntityIds.length !== credits.length || artistEntityIds.some((id, index) => byId.get(id)?.displayName !== credits[index])) {
            throw new Error('Choose the existing artist spelling before applying');
        }
        const after = before.map(row => ({ ...row, artistEntityIds: [...artistEntityIds],
            artistOrigin: 'manual' as const, updatedAt: Math.max(Date.now(), row.updatedAt + 1) }));
        if (entities.length > count) await appDatabase.local_library_entities.bulkPut(entities.slice(count));
        await appDatabase.local_library_assignments.bulkPut(after);
        return { before, after };
    });
}

export function undoArtistBatch(receipt: ArtistBatchReceipt): Promise<void> {
    const ids = selectedBatchIds(receipt.after.map(row => row.songId));
    if (ids.length !== receipt.before.length || ids.some((id, i) => id !== receipt.before[i].songId)) {
        throw new Error('Invalid artist batch receipt');
    }
    return appDatabase.transaction('rw', [appDatabase.local_library_entities, appDatabase.local_library_assignments], async () => {
        const assignment = await appDatabase.local_library_assignments.bulkGet(ids);
        const priorIds = Array.from(new Set(receipt.before.flatMap(row => row.artistEntityIds)));
        const priorArtists = await appDatabase.local_library_entities.bulkGet(priorIds);
        if (receipt.after.some((row, i) => !sameBatchAssignment(assignment[i], row))
            || priorArtists.some(entity => !entity || entity.kind !== 'artist' || entity.mergedInto)) {
            throw new Error('The artist assignments changed after the batch');
        }
        await appDatabase.local_library_assignments.bulkPut(receipt.before);
    });
}
