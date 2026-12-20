import type { LibraryArtistResource } from './artist.contract';
import type { LibraryCollectionDescriptor } from '../collection/collection.contract';
import { createResourceRegistry, type ResourceRegistry, type ResourceRegistryOptions } from '../shared/resourceRegistry.service';

// src/library/core/artist/artistResourceRegistry.service.ts
// 歌手資源的生命週期，與集合資源同一套紀律（resourceRegistry：StrictMode 寬限、孤兒回收、離開即暫停、有界 LRU）。
// 線上與 Navidrome 歌手進 LRU（最多 3 個）：從歌手頁開啟專輯再返回、或者很快重開同一個歌手，資源自己認可
// （詳情已到、沒有失敗）就直接複用，不重新請求；被暫停的專輯分頁在複用時續上。本地歌手是同步派生的，離開即銷燬。

export type ArtistResourceRegistry = ResourceRegistry<LibraryArtistResource, LibraryCollectionDescriptor>;

export const createArtistResourceRegistry = (options: ResourceRegistryOptions = {}): ArtistResourceRegistry => (
    createResourceRegistry<LibraryArtistResource, LibraryCollectionDescriptor>({
        ...options,
        retainable: resource => resource.source !== 'local',
    })
);

/** 應用裡共用的那一個。 */
export const artistResourceRegistry = createArtistResourceRegistry();
