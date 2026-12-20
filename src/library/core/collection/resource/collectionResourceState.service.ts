import type { CollectionResourceKind, CollectionResourceSnapshot, CollectionUpdateHint } from '../../shared/resource.contract';

// src/library/core/collection/resource/collectionResourceState.service.ts
// 資源的不可變快照與通知。每次變化生成新快照物件；欄位都沒變時不通知，避免訂閱者白渲染一遍。

export type CollectionResourcePatch = Partial<Omit<CollectionResourceSnapshot, 'key' | 'kind' | 'hint'>>;

export type CollectionResourceState = {
    get: () => CollectionResourceSnapshot;
    /** 合併補丁並通知；補丁里的欄位與當前值全部相同時什麼都不做。 */
    set: (patch: CollectionResourcePatch, hint: CollectionUpdateHint) => void;
    subscribe: (listener: () => void) => () => void;
    /** 銷燬時清掉全部訂閱。 */
    clear: () => void;
};

export const createCollectionResourceState = (
    key: string,
    kind: CollectionResourceKind,
    initial: CollectionResourcePatch = {},
): CollectionResourceState => {
    let snapshot: CollectionResourceSnapshot = {
        key,
        kind,
        revision: '',
        status: 'idle',
        tracks: [],
        error: null,
        sync: { status: 'none' },
        detail: null,
        hint: 'urgent',
        generation: 0,
        ...initial,
    };
    const listeners = new Set<() => void>();

    return {
        get: () => snapshot,
        set: (patch, hint) => {
            const changed = (Object.keys(patch) as Array<keyof CollectionResourcePatch>)
                .some(field => !Object.is(snapshot[field], patch[field]));
            if (!changed) return;
            snapshot = { ...snapshot, ...patch, hint };
            listeners.forEach(listener => listener());
        },
        subscribe: (listener) => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        clear: () => listeners.clear(),
    };
};
