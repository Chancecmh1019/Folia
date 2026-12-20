import type { SongResult } from '../../../../types';
import type { CollectionResource } from '../../shared/resource.contract';
import { getPlaybackSongKey } from '../../../../utils/appPlaybackGuards';
import { createCollectionResourceState } from './collectionResourceState.service';

// src/library/core/collection/resource/staticCollectionResource.service.ts
// 曲目已經在手裡的集合（本地曲庫算好的列表、探針裡的固定資料）：沒有請求，也沒有分頁。
// 曲目變了就換一個新資源，所以它不需要「重新載入」。
// status 傳 'loading'：曲目還在讀（Folia 歌單的條目是開啟時才從庫裡讀的），讀到之後宿主換一個就緒的新資源。

export const createStaticCollectionResource = (key: string, tracks: SongResult[], status: 'ready' | 'loading' = 'ready'): CollectionResource => {
    const state = createCollectionResourceState(key, 'static', { status, tracks });
    const commitTracks = (next: SongResult[]) => state.set({ tracks: next }, 'urgent');

    return {
        key,
        kind: 'static',
        getSnapshot: state.get,
        subscribe: state.subscribe,
        ensure: () => {},
        reload: () => {},
        resumeSync: () => {},
        canReuse: () => false,
        pause: () => {},
        dispose: state.clear,
        removeTracks: async (match) => {
            commitTracks(state.get().tracks.filter(track => !match(track)));
        },
        removeAt: (index, expectedKey) => {
            const current = state.get().tracks;
            if (!current[index] || getPlaybackSongKey(current[index]) !== expectedKey) return false;
            commitTracks(current.filter((_, position) => position !== index));
            return true;
        },
        replaceTrackAt: (index, expectedKey, next) => {
            const current = state.get().tracks;
            if (!current[index] || getPlaybackSongKey(current[index]) !== expectedKey) return false;
            commitTracks(current.map((track, position) => (position === index ? next : track)));
            return true;
        },
        replaceAll: async (load) => {
            commitTracks(await load());
            return true;
        },
    };
};
