import type {
    LibraryCollectionDescriptor,
    LibraryCollectionIdentity,
    OnlineGridViewCollectionDescriptor,
} from './collection.contract';

// src/library/core/collection/collectionIdentity.ts
// 集合身份的唯一真源。線上集合的身份必須帶 provider：兩個 provider 下的歌單 id 完全可能相同，
// 只用「來源 + 型別 + id」時它們共用同一個 React key、同一條去重判斷和同一份恢復記錄，
// 後開啟的那個會直接顯示前一個的曲目。

/**
 * 一個集合的穩定身份：來源 + 型別 + id，線上集合再加上 provider
 * （本地/Navidrome 為 `source:type:id`，線上為 `online:providerId:type:id`）。
 *
 * 兩個用途共用它：作 GridView / ArtistGridView 的 React key，以及判斷「這次 push 的目標
 * 是不是已經在看的那一層」。後者是必須的 —— 專輯詳情裡的曲目卡片帶著自己的專輯入口，
 * 點它等於再壓一層同一張專輯，返回要按很多次才能退出去；歌手頁的曲目卡片帶著同一張歌手
 * 的入口，同理。兩處各寫一份 key 遲早會分叉，所以放在這裡。
 */
export const collectionKey = (collection: LibraryCollectionIdentity | null | undefined): string => {
    if (!collection) return '';
    if (collection.source === 'online') {
        return `online:${collection.providerId}:${collection.type}:${String(collection.id)}`;
    }
    return `${collection.source}:${collection.type}:${String(collection.id)}`;
};

/** 寫進瀏覽器位址列的集合路徑；只用於展示與分享，恢復走 history.state。 */
export const collectionHashPath = (collection: LibraryCollectionIdentity): string => {
    const id = encodeURIComponent(String(collection.id));
    if (collection.source === 'online') {
        return `#collection/online/${encodeURIComponent(collection.providerId)}/${collection.type}/${id}`;
    }
    return `#collection/${collection.source}/${collection.type}/${id}`;
};

/**
 * 集合內容的版本標記：曲目更新時間、集合更新時間或曲目數任一變化，已載入的曲目就需要重新校驗。
 * 與 GridView 觸發重新載入的依賴是同一組欄位。
 */
export const collectionRevision = (
    collection: Pick<LibraryCollectionDescriptor, 'tracksUpdatedAt' | 'updatedAt' | 'trackCount'> | null | undefined,
): string => (
    collection
        ? `${collection.tracksUpdatedAt ?? ''}|${collection.updatedAt ?? ''}|${collection.trackCount ?? ''}`
        : ''
);

/** 是不是雲盤集合（型別為 cloud，或 id 為 -100）；快取鍵、變更能力與網格都按它區分雲盤。 */
export const isCloudDriveCollection = (collection: Pick<OnlineGridViewCollectionDescriptor, 'type' | 'id'>): boolean => (
    collection.type === 'cloud' || Number(collection.id) === -100
);

type CollectionDisplayIdentity = { providerId?: string; type?: string; id: string | number };
type YtmCollectionLabelKey = 'home.ytmUploads' | 'home.ytmLikedMusic';

/** Resolve only built-in YouTube Music labels; ordinary playlist names belong to their creators. */
export const ytmCollectionLabel = (
    collection: CollectionDisplayIdentity | null | undefined,
    t: (key: YtmCollectionLabelKey) => string,
): string | undefined => {
    if (collection?.providerId !== 'ytm') return undefined;
    if (collection.type === 'cloud' && typeof collection.id === 'string' && collection.id.startsWith('ytm-uploads:')) {
        return t('home.ytmUploads');
    }
    return collection.type === 'playlist' && collection.id === 'LM' ? t('home.ytmLikedMusic') : undefined;
};

export const collectionDisplayName = (
    collection: CollectionDisplayIdentity & { name: string },
    t: (key: YtmCollectionLabelKey) => string,
): string => ytmCollectionLabel(collection, t) ?? collection.name;
