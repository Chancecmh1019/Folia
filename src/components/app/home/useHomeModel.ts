import { useMemo } from 'react';
import { usePlaybackStore } from '../../../stores/usePlaybackStore';
import { useLibraryStore } from '../../../stores/useLibraryStore';
import { useStableCallbacks } from '../../../hooks/useStableCallbacks';
import { buildHomeModel, type HomeModelDeps, type HomeViewModel } from './buildHomeModel';

// src/components/app/home/useHomeModel.ts

/**
 * The Home model with the three ambient values already filled in. All three are store reads that
 * App.tsx used to perform only to hand them back here.
 */
export const useHomeModel = (deps: HomeModelDeps): HomeViewModel => {
    const currentSong = usePlaybackStore(state => state.currentSong);
    const activePlaybackContext = usePlaybackStore(state => state.activePlaybackContext);
    const navidromeEnabled = useLibraryStore(state => state.navidromeEnabled);
    // fb3：應用的 togglePlay 隨播放狀態換身份；不穩定化的話每次暫停 / 繼續都會重建整個首頁模型（與下游所有 surface 的 props）。
    const { togglePlayback } = useStableCallbacks({ togglePlayback: deps.togglePlayback });

    return useMemo(() => buildHomeModel({
        ...deps,
        togglePlayback,
        currentSong,
        activePlaybackContext,
        navidromeEnabled,
        // Spread rather than `deps`: the caller passes an object literal, so depending on the object
        // would rebuild this every render. The key set is fixed by the call site.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }), [...Object.entries(deps).filter(([key]) => key !== 'togglePlayback').map(([, value]) => value), togglePlayback, currentSong, activePlaybackContext, navidromeEnabled]);
};
