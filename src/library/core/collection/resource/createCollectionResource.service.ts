import type { MediaId } from '../../../../types/onlineMusic';
import type { LibraryCollectionDescriptor } from '../collection.contract';
import type { CollectionResource } from '../../shared/resource.contract';
import { collectionKey, isCloudDriveCollection } from '../collectionIdentity';
import { omni } from '../../../../services/onlineMusic/omni';
import { readOnlineTracksCache, resolveOnlineTracksTargetTime, writeOnlineTracksCache } from './onlineCollectionCache.service';
import { createOnlineCollectionResource, type OnlineCollectionResourceDeps } from './onlineCollectionResource.service';
import { createNavidromeCollectionResource } from './navidromeCollectionResource.service';
import { resolveNavidromeServerScope } from './navidromeCollectionTracks.service';
import { createStaticCollectionResource } from './staticCollectionResource.service';
import { loadPreferredDailySongs } from '../dailyRecommendationLoad.service';

// src/library/core/collection/resource/createCollectionResource.service.ts
// 資源的預設裝配：線上走 omni 與線上快取，Navidrome 走 Subsonic。單測直接構造各資源並注入依賴，
// 不經過這裡，所以不需要 mock 整個 omni。

const onlineDeps: OnlineCollectionResourceDeps = {
    getCollectionTracks: (collection, page) => omni.getCollectionTracks(collection, page),
    getCollectionDetail: collection => omni.getCollectionDetail(collection),
    getPersonalFm: () => omni.getPersonalFm(),
    // 上次看的是風格推薦時直接取風格推薦（dailyRecommendationLoad.service）。
    getDailySongs: loadPreferredDailySongs,
    readCache: readOnlineTracksCache,
    writeCache: writeOnlineTracksCache,
    beginLikedListRead: collection => omni.beginLikedListRead(collection),
    endLikedListRead: (read, songs, whole) => omni.endLikedListRead(read, songs, whole),
};

/**
 * 資源的身份：集合身份之外，再區分資料的作用域。雲盤屬於某個賬號；Navidrome 的同一個 id
 * 換了伺服器或賬號就不是同一份資料。有版本的普通線上集合不加賬號：使用者資訊晚到時不該讓資源重建一次。
 * 無版本的線上集合也按賬號隔離：它們的短時記憶體複用不能把上一賬號的內容交給下一賬號。
 */
export const resolveCollectionResourceKey = (
    descriptor: LibraryCollectionDescriptor,
    currentUserId?: MediaId | null,
): string => {
    const base = collectionKey(descriptor);
    if (descriptor.source === 'online'
        && (isCloudDriveCollection(descriptor) || resolveOnlineTracksTargetTime(descriptor) <= 0)) {
        return `${base}|u:${currentUserId ?? 'anonymous'}`;
    }
    if (descriptor.source === 'navidrome') {
        return `${base}|srv:${resolveNavidromeServerScope()}`;
    }
    return base;
};

/** 按來源建立資源；本地集合的曲目由呼叫方算好，用 createStaticCollectionResource。 */
export const createCollectionResource = (key: string, descriptor: LibraryCollectionDescriptor): CollectionResource => {
    if (descriptor.source === 'online') return createOnlineCollectionResource(key, onlineDeps);
    if (descriptor.source === 'navidrome') return createNavidromeCollectionResource(key);
    return createStaticCollectionResource(key, []);
};
