import type { LocalSong } from '../../../types';
import type { LocalLibraryEntity } from '../../../types/localLibrary';
import { buildLocalLibraryIndex, followEntityRedirect, type LocalLibraryIndex } from '../../../utils/localLibraryIndex';
import type { LibraryLocalCatalog } from '../artist/artist.contract';

// src/library/core/shared/localCatalogLinks.ts
// 本地專輯 / 歌手的 catalog 解析：給一個實體 id（或名字），找到它當前的實體（跟隨合併重定向）與它的歌。
// 原先有三份幾乎一樣的實現：宿主 GridViewOverlayHost 的 handlePushAlbumCollection / handlePushArtistCollection
// （巢狀開啟）、播放器面板的 createPlayerPanelCollectionEntries（開啟正在播放的專輯 / 歌手），以及歌手頁自己的
// 本地分支。成員判定統一為「跟隨重定向之後指向這個實體」：合併實體時 mergeEntities 會把歸屬改寫到目標上，
// 所以與歌手頁原來的 `artistEntityIds.includes(id)` 在實際資料上等價，只是對沒改寫乾淨的舊資料更寬容。

export type LocalCatalogEntityKind = 'album' | 'artist';

type CatalogLike = Pick<LibraryLocalCatalog, 'entities' | 'assignments'>;

/** 要解析的實體：優先按 id（跟隨重定向）；id 解析不到時才按名字找一個同類、未被合併的實體。 */
export type LocalCatalogEntityRef = {
    kind: LocalCatalogEntityKind;
    entityId?: string;
    name?: string;
};

export type LocalCatalogLink = {
    entity: LocalLibraryEntity;
    /** 這個實體的歌，按 songs 引數的順序。 */
    songs: LocalSong[];
};

export const buildLocalCatalogIndex = (catalog: CatalogLike): LocalLibraryIndex => (
    buildLocalLibraryIndex(catalog.entities, catalog.assignments)
);

/** 按 id（跟隨重定向）或名字找到當前的實體；型別不符時為 null（按 id 找到了但型別不對，不再按名字兜底）。 */
export const resolveLocalCatalogEntity = (
    catalog: CatalogLike,
    ref: LocalCatalogEntityRef,
    index: LocalLibraryIndex = buildLocalCatalogIndex(catalog),
): LocalLibraryEntity | null => {
    const activeId = ref.entityId ? followEntityRedirect(ref.entityId, index.entitiesById) : undefined;
    const entity = activeId
        ? index.entitiesById.get(activeId)
        : ref.name !== undefined
            ? catalog.entities.find(candidate => (
                candidate.kind === ref.kind && !candidate.mergedInto && candidate.displayName === ref.name
            ))
            : undefined;
    return entity?.kind === ref.kind ? entity : null;
};

/** 這個實體名下的歌 id（專輯看 albumEntityId，歌手看 artistEntityIds；都跟隨重定向）。 */
export const resolveLocalEntitySongIds = (
    catalog: CatalogLike,
    entity: LocalLibraryEntity,
    index: LocalLibraryIndex = buildLocalCatalogIndex(catalog),
): Set<string> => {
    const owns = entity.kind === 'artist'
        ? (assignment: CatalogLike['assignments'][number]) => assignment.artistEntityIds.some(entityId => (
            followEntityRedirect(entityId, index.entitiesById) === entity.id
        ))
        : (assignment: CatalogLike['assignments'][number]) => Boolean(assignment.albumEntityId && (
            followEntityRedirect(assignment.albumEntityId, index.entitiesById) === entity.id
        ));
    return new Set(catalog.assignments.filter(owns).map(assignment => assignment.songId));
};

/** 解析實體並取出它的歌（按 songs 的順序）；實體不存在時為 null。 */
export const resolveLocalCatalogLink = (
    catalog: CatalogLike,
    songs: readonly LocalSong[],
    ref: LocalCatalogEntityRef,
    index: LocalLibraryIndex = buildLocalCatalogIndex(catalog),
): LocalCatalogLink | null => {
    const entity = resolveLocalCatalogEntity(catalog, ref, index);
    if (!entity) return null;
    const memberIds = resolveLocalEntitySongIds(catalog, entity, index);
    return { entity, songs: songs.filter(song => memberIds.has(song.id)) };
};

/** 一首本地歌在 catalog 裡歸屬的專輯 / 第一位歌手（未跟隨重定向的原始 id，交給 resolveLocalCatalogEntity）。 */
export const resolveLocalSongEntityId = (
    index: LocalLibraryIndex,
    songId: string,
    kind: LocalCatalogEntityKind,
): string | undefined => {
    const assignment = index.assignmentsBySongId.get(songId);
    return kind === 'album' ? assignment?.albumEntityId : assignment?.artistEntityIds[0];
};
