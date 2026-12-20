import type { LibraryCollectionDescriptor } from '../../core/collection/collection.contract';
import type { CollectionDetail } from '../../core/shared/resource.contract';
import type { BravaisSeamAlbum, BravaisSeamAlbumArtist } from './bravaisSeamModels';
import { formatAlbumDuration } from '../../core/collection/albumDuration';
import { resolveCollectionArtistLinks, type CollectionArtistResolver } from '../../core/shared/collectionArtistLinks';

// src/library/suites/bravais/bravaisAlbumModel.ts
// 專輯頁海報的資訊（純投影）：詳情蓋在集合描述上（與網格資訊面板同一條規則），只有專輯型別的集合有。
// 專輯歌手能開啟的可以點開歌手頁（與網格資訊面板同一條規則：core/shared/collectionArtistLinks，線上的問平臺）；只有一串名字
// （albumArtist）時不能點。
// 總時長的寫法與網格資訊面板相同（core/collection/albumDuration，單位秒）；年份沒有時從發行時間裡取。

export { formatAlbumDuration };

const resolveYear = (info: Partial<CollectionDetail> & { albumPublishTime?: number }) => {
    if (info.albumYear && Number.isFinite(info.albumYear)) return String(info.albumYear);
    const time = info.publishedAt ?? info.albumPublishTime;
    if (!time || !Number.isFinite(time)) return '';
    const year = new Date(time).getFullYear();
    return Number.isFinite(year) ? String(year) : '';
};

export const projectBravaisSeamAlbum = ({
    collection,
    detail,
    trackCount,
    labels,
    resolveOnlineArtist,
}: {
    collection: LibraryCollectionDescriptor;
    detail: CollectionDetail | null | undefined;
    /** 已知的曲目數（詳情的、描述的或已經載入的）。 */
    trackCount: number;
    labels: { kind: string; trackCount: (count: number) => string };
    /** 線上專輯的歌手開啟時用哪個 id（services/onlineMusic/catalogRefs 的 resolveCollectionArtistCatalogId）。 */
    resolveOnlineArtist: CollectionArtistResolver;
}): BravaisSeamAlbum | undefined => {
    if (collection.type !== 'album') return undefined;
    const info = { ...collection, ...(detail ?? {}) } as LibraryCollectionDescriptor;
    const year = resolveYear(info);
    const artists = resolveCollectionArtistLinks(info, resolveOnlineArtist).map(({ artist, targetId }): BravaisSeamAlbumArtist => ({
        name: artist.name,
        ...(targetId !== undefined ? { targetId } : {}),
        ...(artist.catalogRef ? { catalogRef: artist.catalogRef } : {}),
    }));
    return {
        coverUrl: info.coverUrl || undefined,
        artists: artists.length ? artists : (info.albumArtist ? [{ name: info.albumArtist }] : []),
        kicker: year ? `${labels.kind} · ${year}` : labels.kind,
        facts: [
            trackCount > 0 ? labels.trackCount(trackCount) : '',
            formatAlbumDuration(info.albumDuration),
            info.albumGenre ?? '',
        ].filter(Boolean),
    };
};
