import { useEffect, useMemo, useState } from 'react';
import type { SongResult } from '../../../../types';
import type { MediaId } from '../../../../types/onlineMusic';
import type { LibraryCollectionDescriptor } from '../collection.contract';
import type { CollectionResource } from '../../shared/resource.contract';
import { collectionResourceRegistry } from './collectionResourceRegistry.service';
import { createCollectionResource, resolveCollectionResourceKey } from './createCollectionResource.service';
import { createStaticCollectionResource } from './staticCollectionResource.service';

// src/library/core/collection/resource/useCollectionResource.ts
// 宿主用：為當前開啟的集合拿到資源並持有它。renderer 只接收資源物件並自己訂閱，
// 所以切換 renderer 不會釋放資源、不會重新請求；宿主本身也不訂閱快照，不會因為分頁重渲染。

type UseCollectionResourceParams = {
    descriptor: LibraryCollectionDescriptor | null;
    currentUserId?: MediaId | null;
    /** 本地集合的曲目由宿主在渲染期算好，直接包成靜態資源。 */
    localTracks?: SongResult[];
    /** 本地集合的曲目還在讀（Folia 歌單的條目）：資源先是載入中，不是「就緒的空集合」。 */
    localTracksLoading?: boolean;
};

export const useCollectionResource = ({
    descriptor,
    currentUserId,
    localTracks,
    localTracksLoading = false,
}: UseCollectionResourceParams): CollectionResource | null => {
    const key = descriptor ? resolveCollectionResourceKey(descriptor, currentUserId) : null;
    const isLocal = descriptor?.source === 'local';
    // 資源被 registry 回收時（例如長時間只 peek 未 retain），換一代重新拿。
    const [peekEpoch, setPeekEpoch] = useState(0);

    const resource = useMemo(() => {
        if (!descriptor || !key) return null;
        if (isLocal) return createStaticCollectionResource(key, localTracks ?? [], localTracksLoading ? 'loading' : 'ready');
        return collectionResourceRegistry.peekOrCreate(key, descriptor, () => createCollectionResource(key, descriptor));
        // descriptor 本身不進依賴：同一個 key 下的描述變化由 ensure 處理（按版本決定是否重新載入）。
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, isLocal, localTracks, localTracksLoading, peekEpoch]);

    useEffect(() => {
        if (!resource || resource.kind === 'static') return;
        const release = collectionResourceRegistry.retain(resource);
        if (!release) {
            setPeekEpoch(epoch => epoch + 1);
            return;
        }
        return release;
    }, [resource]);

    useEffect(() => {
        if (resource && descriptor) {
            resource.ensure(descriptor, { currentUserId });
        }
    }, [currentUserId, descriptor, resource]);

    return resource;
};
