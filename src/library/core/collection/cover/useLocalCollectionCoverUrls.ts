import { useSyncExternalStore } from 'react';
import { localCollectionCovers } from './localCollectionCovers.service';

// src/library/core/collection/cover/useLocalCollectionCoverUrls.ts
// 訂閱本地集合的自定義封面（鍵 → URL）。第一次訂閱時讀儲存；設好、換掉、恢復預設都會讓訂閱者拿到新的 Map。

export const useLocalCollectionCoverUrls = (): ReadonlyMap<string, string> => useSyncExternalStore(
    localCollectionCovers.subscribe,
    localCollectionCovers.getSnapshot,
    localCollectionCovers.getSnapshot,
);
