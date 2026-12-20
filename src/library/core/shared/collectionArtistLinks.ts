import type { LibraryCollectionDescriptor } from '../collection/collection.contract';
import type { ProviderArtistSummary } from '../../../types/onlineMusic';

// src/library/core/shared/collectionArtistLinks.ts
// 集合上列的歌手（專輯頁頭的專輯歌手，#1058）能不能點開歌手頁、開啟時用哪個 id：網格的資訊面板和 Bravais 的專輯海報認同一條規則。
// 本地和 Navidrome 的歌手 id 就是能開啟的 id（本地是歌手實體 id）；線上的要問平臺（services/onlineMusic/catalogRefs 的
// resolveCollectionArtistCatalogId，屬於 service，由呼叫方注入）：各平臺拿不到真實 id 時會填佔位 id，原樣開啟是空頁。

/** 線上集合上的一位歌手開啟時用的 id；打不開時為 undefined。 */
export type CollectionArtistResolver = (
    providerId: string,
    artist: Pick<ProviderArtistSummary, 'id' | 'catalogRef'>,
) => number | string | undefined;

/** 集合上的一位歌手：targetId 有值時可以開啟（交給宿主的 onOpenArtist，不帶曲目，按集合的來源開啟）。 */
export type CollectionArtistLink = { artist: ProviderArtistSummary; targetId: number | string | undefined };

/** 集合（描述，可以已經蓋上詳情）上每位有名字的歌手能不能開啟。 */
export const resolveCollectionArtistLinks = (
    collection: Pick<LibraryCollectionDescriptor, 'source' | 'artists'> & { providerId?: string },
    resolveOnline: CollectionArtistResolver,
): CollectionArtistLink[] => (
    (collection.artists ?? []).filter(artist => artist?.name).map(artist => {
        if (collection.source === 'online') {
            return { artist, targetId: collection.providerId ? resolveOnline(collection.providerId, artist) : undefined };
        }
        const targetId = artist.entityId || artist.id;
        return { artist, targetId: targetId === undefined || targetId === '' ? undefined : targetId };
    })
);
