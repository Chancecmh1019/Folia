import type { LocalSong } from '../types';
import type { LocalLibraryAssignment, LocalLibraryEntity, LocalLibraryEntityKind } from '../types/localLibrary';
import type { LocalLibraryIndex } from './localLibraryIndex';
import {
    getAlbumImportContextKey,
    getImportedAlbumName,
    getImportedArtistNames,
    normalizeLocalLibraryName,
} from './localLibraryNames';
import { resolveLocalLibraryEntity } from './localLibraryResolver';

// src/utils/localLibraryImportAssignment.ts
// 匯入歸屬的規則（純計算）：給一批匯入或重掃的歌定歌手、專輯實體。用到的庫內資料由
// services/localLibraryImportLookup 按索引預取好交進來，這裡不碰資料庫，也就不隨曲庫大小變慢。

/** 一批歌定歸屬要用到的庫內資料，全部是這一批開始前的狀態。 */
export interface ImportAssignmentLookup {
    /**
     * 這一批用得到的實體：別名與批內某個名字相同的、現有歸屬和推斷出的專輯指向的，以及它們 mergedInto 鏈上的全部實體。
     * entityIdsByAlias 只含批內名字的別名，鍵是 `${kind}:${alias}`，同一個鍵下的 id 按主鍵順序。
     */
    index: LocalLibraryIndex;
    /** 這一批歌現有的歸屬。 */
    currentAssignments: Map<string, LocalLibraryAssignment>;
    /** 每個專輯上下文鍵在批前對應的專輯：同鍵的歌按 songId 順序最後一條有專輯的歸屬。 */
    contextAlbumIds: Map<string, string | undefined>;
    /** 別名與批內某個歌手名相同的實體（不分種類），按規範化的名字。 */
    artistAliasEntityIds: Map<string, string[]>;
    /** 上面這些實體在批前歸屬裡出現過的專輯。沒有歌需要按歌手重疊推專輯時為空。 */
    albumIdsByArtistEntity: Map<string, Set<string>>;
    /** 批前的專輯成員，按 songId 順序。只含需要按專輯推歌手的歌會落到的專輯。 */
    albumMembers: Map<string, LocalLibraryAssignment[]>;
}

interface Resolution {
    index: LocalLibraryIndex;
    created: LocalLibraryEntity[];
    createId: () => string;
}

const cloneIndex = (index: LocalLibraryIndex): LocalLibraryIndex => ({
    entitiesById: new Map(index.entitiesById),
    entityIdsByAlias: new Map(Array.from(index.entityIdsByAlias, ([key, ids]) => [key, [...ids]] as const)),
    assignmentsBySongId: index.assignmentsBySongId,
});

// 逐個名字解析；新建的實體記進索引，同一批後面同名的歌能找到它。
const resolveNames = (
    resolution: Resolution,
    kind: LocalLibraryEntityKind,
    names: string[],
    preferredEntityIds: string[],
): string[] => {
    const ids: string[] = [];
    names.forEach(name => {
        const resolved = resolveLocalLibraryEntity({
            entities: [],
            index: resolution.index,
            kind,
            name,
            preferredEntityIds,
            createId: resolution.createId,
        });
        if (!resolved) return;
        if (resolved.created) {
            const { entity } = resolved;
            resolution.created.push(entity);
            resolution.index.entitiesById.set(entity.id, entity);
            entity.normalizedAliases.forEach(alias => {
                const key = `${entity.kind}:${alias}`;
                resolution.index.entityIdsByAlias.set(key, [...(resolution.index.entityIdsByAlias.get(key) || []), entity.id]);
            });
        }
        ids.push(resolved.entity.id);
    });
    return Array.from(new Set(ids));
};

const getProtection = (song: LocalSong, lookup: ImportAssignmentLookup, preserveNonImportAssignments: boolean) => {
    const current = lookup.currentAssignments.get(song.id);
    return {
        current,
        preserveArtist: Boolean(preserveNonImportAssignments && current && current.artistOrigin !== 'import'),
        preserveAlbum: Boolean(preserveNonImportAssignments && current && current.albumOrigin !== 'import'),
    };
};

/** 同名專輯有歧義時的退路：這首歌的歌手在批前恰好只出現在一張專輯裡，就用那張。 */
const getArtistOverlapAlbumId = (song: LocalSong, lookup: ImportAssignmentLookup): string | undefined => {
    const albumIds = new Set<string>();
    new Set(getImportedArtistNames(song).map(normalizeLocalLibraryName)).forEach(name => {
        lookup.artistAliasEntityIds.get(name)?.forEach(entityId => {
            lookup.albumIdsByArtistEntity.get(entityId)?.forEach(albumId => albumIds.add(albumId));
        });
    });
    return albumIds.size === 1 ? Array.from(albumIds)[0] : undefined;
};

// 專輯：受保護時沿用；否則按 同資料夾上下文 → 現有歸屬 → 歌手重疊 的順序給出偏好，再按名字解析。
const resolveAlbum = (
    song: LocalSong,
    lookup: ImportAssignmentLookup,
    preserveNonImportAssignments: boolean,
    resolution: Resolution,
    batchContext: Map<string, string>,
): string | undefined => {
    const { current, preserveAlbum } = getProtection(song, lookup, preserveNonImportAssignments);
    if (preserveAlbum) return current?.albumEntityId;
    const albumName = getImportedAlbumName(song);
    if (!albumName) return undefined;
    const contextKey = getAlbumImportContextKey(song, albumName);
    const contextAlbumId = batchContext.has(contextKey) ? batchContext.get(contextKey) : lookup.contextAlbumIds.get(contextKey);
    const preferredId = contextAlbumId || current?.albumEntityId || getArtistOverlapAlbumId(song, lookup);
    const albumId = resolveNames(resolution, 'album', [albumName], preferredId ? [preferredId] : [])[0];
    if (albumId) batchContext.set(contextKey, albumId);
    return albumId;
};

/** 這首歌的歌手要不要靠專輯裡其他歌的歌手消歧：沒有受保護，現有歸屬裡也沒有歌手。 */
export const needsAlbumArtistContext = (
    song: LocalSong,
    lookup: ImportAssignmentLookup,
    preserveNonImportAssignments: boolean,
): boolean => {
    const { current, preserveArtist } = getProtection(song, lookup, preserveNonImportAssignments);
    return !preserveArtist && !current?.artistEntityIds.length;
};

/** 批內哪些現有專輯需要取成員：空跑一遍專輯解析（不新建實體），收集需要按專輯推歌手的歌落到的現有專輯。 */
export const planAlbumMemberLookups = (
    songs: LocalSong[],
    lookup: ImportAssignmentLookup,
    preserveNonImportAssignments: boolean,
): string[] => {
    if (!songs.some(song => needsAlbumArtistContext(song, lookup, preserveNonImportAssignments))) return [];
    let placeholder = 0;
    const dryRun: Resolution = { index: cloneIndex(lookup.index), created: [], createId: () => `dry-run-${placeholder++}` };
    const batchContext = new Map<string, string>();
    const albumIds = new Set<string>();
    songs.forEach(song => {
        const albumId = resolveAlbum(song, lookup, preserveNonImportAssignments, dryRun, batchContext);
        if (!albumId || !needsAlbumArtistContext(song, lookup, preserveNonImportAssignments)) return;
        if (!dryRun.created.some(entity => entity.id === albumId)) albumIds.add(albumId);
    });
    return Array.from(albumIds);
};

/** 按批內順序給每首歌定歸屬；返回要寫的歸屬和這一批新建的實體。 */
export const computeImportedAssignments = (
    songs: LocalSong[],
    lookup: ImportAssignmentLookup,
    preserveNonImportAssignments: boolean,
    createId: () => string,
): { assignments: LocalLibraryAssignment[]; created: LocalLibraryEntity[] } => {
    const resolution: Resolution = { index: cloneIndex(lookup.index), created: [], createId };
    const batchContext = new Map<string, string>();
    const assignments: LocalLibraryAssignment[] = [];
    songs.forEach(song => {
        const { current, preserveArtist, preserveAlbum } = getProtection(song, lookup, preserveNonImportAssignments);
        const albumId = resolveAlbum(song, lookup, preserveNonImportAssignments, resolution, batchContext);
        let artistEntityIds: string[];
        if (preserveArtist) {
            artistEntityIds = current?.artistEntityIds || [];
        } else {
            const preferred = current?.artistEntityIds.length
                ? current.artistEntityIds
                : albumId
                    ? [...(lookup.albumMembers.get(albumId) || []), ...assignments]
                        .filter(assignment => assignment.albumEntityId === albumId)
                        .flatMap(assignment => assignment.artistEntityIds)
                    : [];
            artistEntityIds = resolveNames(resolution, 'artist', getImportedArtistNames(song), preferred);
        }
        assignments.push({
            songId: song.id,
            artistEntityIds,
            artistOrigin: preserveArtist ? current?.artistOrigin || 'import' : 'import',
            albumEntityId: albumId,
            albumOrigin: preserveAlbum ? current?.albumOrigin || 'import' : 'import',
            updatedAt: Date.now(),
        });
    });
    return { assignments, created: resolution.created };
};
