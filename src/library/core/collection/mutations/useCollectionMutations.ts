import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { MediaId } from '../../../../types/onlineMusic';
import type { LibraryCollectionDescriptor } from '../collection.contract';
import type { CollectionResource } from '../../shared/resource.contract';
import type { LibraryMutationPort } from '../../shared/ports.contract';
import type { CollectionMutationController, CollectionMutationSnapshot } from './mutations.contract';
import { createCollectionMutationController } from './collectionMutations.service';
import { collectionMutationDeps } from './collectionMutationDeps.service';
import { collectionKey } from '../collectionIdentity';
import { EMPTY_COLLECTION_MUTATION_SNAPSHOT } from './collectionMutationCapabilities';

// src/library/core/collection/mutations/useCollectionMutations.ts
// 變更動作控制器的兩端：宿主用 useCollectionMutations 按集合會話建立、更新、釋放控制器（自己不訂閱快照，
// 所以進行中的狀態變化不會讓首頁這棵大樹重渲染）；renderer 用 useCollectionMutationSnapshot 訂閱。

type UseCollectionMutationsParams = {
    descriptor: LibraryCollectionDescriptor | null;
    resource: CollectionResource | null;
    port: LibraryMutationPort;
    currentUserId?: MediaId | null;
};

/**
 * 宿主側：同一個集合（按集合身份）一個控制器；描述、資源、埠、使用者變化只是 update。
 *
 * 釋放晚一拍：StrictMode 會同步地「解除安裝 → 再掛載」effect，先排一個定時器，再掛載時取消，
 * 控制器就不會在還被使用時被銷燬。建立本身沒有副作用（取狀態要等第一個訂閱者），
 * 所以渲染期多算出來、被丟棄的例項不會留下任何請求。
 */
export const useCollectionMutations = ({
    descriptor,
    resource,
    port,
    currentUserId,
}: UseCollectionMutationsParams): CollectionMutationController | null => {
    const sessionKey = descriptor ? collectionKey(descriptor) : null;
    const controller = useMemo(() => (
        descriptor
            ? createCollectionMutationController({ descriptor, resource, port, currentUserId, ...collectionMutationDeps })
            : null
        // 只按會話換例項；同一會話裡的輸入變化由下面的 update 同步。
        // eslint-disable-next-line react-hooks/exhaustive-deps
    ), [sessionKey]);

    // 在 renderer 的被動 effect 之前同步，能力不會晚一幀。
    useLayoutEffect(() => {
        if (controller && descriptor) {
            controller.update({ descriptor, resource, port, currentUserId });
        }
    }, [controller, currentUserId, descriptor, port, resource]);

    const pendingDisposeRef = useRef<{ controller: CollectionMutationController; timer: ReturnType<typeof setTimeout> } | null>(null);
    useEffect(() => {
        if (!controller) return;
        const pending = pendingDisposeRef.current;
        if (pending?.controller === controller) {
            clearTimeout(pending.timer);
            pendingDisposeRef.current = null;
        }
        return () => {
            const timer = setTimeout(() => controller.dispose(), 0);
            pendingDisposeRef.current = { controller, timer };
        };
    }, [controller]);

    return controller;
};

const noopUnsubscribe = () => {};

/** renderer 側：訂閱控制器快照；沒有控制器時是「什麼都不支援」的空快照。 */
export const useCollectionMutationSnapshot = (controller: CollectionMutationController | null): CollectionMutationSnapshot => {
    const subscribe = useCallback(
        (listener: () => void) => (controller ? controller.subscribe(listener) : noopUnsubscribe),
        [controller],
    );
    const getSnapshot = useCallback(
        () => (controller ? controller.getSnapshot() : EMPTY_COLLECTION_MUTATION_SNAPSHOT),
        [controller],
    );
    return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
};
