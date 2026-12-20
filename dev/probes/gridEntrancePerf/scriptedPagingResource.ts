import type { SongResult } from '../../../src/types';
import type { CollectionResource } from '../../../src/library/core/shared/resource.contract';
import { createCollectionResourceState } from '../../../src/library/core/collection/resource/collectionResourceState.service';

// dev/probes/gridEntrancePerf/scriptedPagingResource.ts
// 按真實線上集合的節奏「分頁到達」的資源：先給 150 首首頁，之後每 100ms 一頁 1000 首，全部作為
// 後臺更新（與線上資源一致），用來量網格在分頁過程中付出的主執行緒成本。不發任何請求。

export const createScriptedPagingResource = (key: string, tracks: SongResult[]): CollectionResource => {
    const state = createCollectionResourceState(key, 'online', { status: 'loading' });
    let loaded = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;

    const step = () => {
        if (disposed) return;
        loaded = loaded === 0 ? Math.min(150, tracks.length) : Math.min(tracks.length, loaded + 1000);
        state.set({
            status: 'ready',
            tracks: tracks.slice(0, loaded),
            sync: loaded < tracks.length ? { status: 'syncing' } : { status: 'none' },
        }, 'background');
        if (loaded < tracks.length) {
            timer = setTimeout(step, 100);
        }
    };
    timer = setTimeout(step, 0);

    return {
        key,
        kind: 'online',
        getSnapshot: state.get,
        subscribe: state.subscribe,
        ensure: () => {},
        reload: () => {},
        resumeSync: () => {},
        canReuse: () => false,
        pause: () => {},
        dispose: () => {
            disposed = true;
            if (timer) clearTimeout(timer);
            state.clear();
        },
        removeTracks: async () => {},
        removeAt: () => false,
        replaceTrackAt: () => false,
        replaceAll: async () => false,
    };
};
