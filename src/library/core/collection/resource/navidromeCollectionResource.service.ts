import type { SongResult } from '../../../../types';
import type { NavidromeGridViewCollectionDescriptor } from '../collection.contract';
import type { CollectionDetail, CollectionResource } from '../../shared/resource.contract';
import { getPlaybackSongKey } from '../../../../utils/appPlaybackGuards';
import { collectionRevision } from '../collectionIdentity';
import { createCollectionResourceState } from './collectionResourceState.service';
import { resolveNavidromeGridViewTracks } from './navidromeCollectionTracks.service';

// src/library/core/collection/resource/navidromeCollectionResource.service.ts
// Navidrome 集合資源：一次取完，不分頁、不快取。不復用：隨機歌曲每次開啟都應該重新抽。
// 讀失敗（拋錯，或者服務沒給回答、沒配伺服器）時是錯誤態（status 'error'），帶著讀到的那些歌（歌手可能讀到了
// 一部分專輯）：頁面據此知道列表不完整，空著時說「載入失敗」而不是「這裡沒有歌」。
// 專輯讀到時連同專輯資訊寫進 detail：從歌曲跳過來的集合描述只有 id 和名字，頁頭靠它補全（#1039）。

export type NavidromeTracksLoader = (descriptor: NavidromeGridViewCollectionDescriptor) => Promise<{
    tracks: SongResult[];
    failed: boolean;
    detail?: CollectionDetail;
}>;

const NAVIDROME_READ_FAILED = { kind: 'generic', message: '' } as const;

export const createNavidromeCollectionResource = (
    key: string,
    loadTracks: NavidromeTracksLoader = resolveNavidromeGridViewTracks,
): CollectionResource => {
    const state = createCollectionResourceState(key, 'navidrome');
    let generation = 0;
    let disposed = false;

    // 從頭取一遍；更晚的一次載入或銷燬會讓這一次的結果作廢。
    const load = async (descriptor: NavidromeGridViewCollectionDescriptor) => {
        const current = ++generation;
        state.set({ status: 'loading', tracks: [], generation: current, revision: collectionRevision(descriptor) }, 'urgent');
        let tracks: SongResult[] = [];
        let failed = false;
        let detail: CollectionDetail | undefined;
        try {
            ({ tracks, failed, detail } = await loadTracks(descriptor));
        } catch (error) {
            console.error('[LibraryUi] Failed to load Navidrome collection tracks:', error);
            failed = true;
        }
        if (disposed || current !== generation) return;
        state.set({
            ...(failed ? { status: 'error', tracks, error: NAVIDROME_READ_FAILED } : { status: 'ready', tracks, error: null }),
            ...(detail ? { detail } : {}),
        }, 'urgent');
    };

    let started = false;

    return {
        key,
        kind: 'navidrome',
        getSnapshot: state.get,
        subscribe: state.subscribe,
        ensure: (descriptor) => {
            if (disposed || descriptor.source !== 'navidrome') return;
            if (started && state.get().revision === collectionRevision(descriptor)) return;
            started = true;
            void load(descriptor);
        },
        reload: () => {},
        resumeSync: () => {},
        canReuse: () => false,
        pause: () => {
            generation += 1;
        },
        dispose: () => {
            disposed = true;
            generation += 1;
            state.clear();
        },
        removeTracks: async (match) => {
            state.set({ tracks: state.get().tracks.filter(track => !match(track)) }, 'urgent');
        },
        removeAt: (index, expectedKey) => {
            const current = state.get().tracks;
            if (!current[index] || getPlaybackSongKey(current[index]) !== expectedKey) return false;
            state.set({ tracks: current.filter((_, position) => position !== index) }, 'urgent');
            return true;
        },
        replaceTrackAt: (index, expectedKey, next) => {
            const current = state.get().tracks;
            if (!current[index] || getPlaybackSongKey(current[index]) !== expectedKey) return false;
            state.set({ tracks: current.map((track, position) => (position === index ? next : track)) }, 'urgent');
            return true;
        },
        replaceAll: async (loadAll) => {
            state.set({ tracks: await loadAll() }, 'urgent');
            return true;
        },
    };
};
