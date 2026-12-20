import { removeFromCache } from '../../../../services/db';
import { omni } from '../../../../services/onlineMusic/omni';
import type { CollectionMutationDeps } from './collectionMutations.service';
import { useDailyRecommendationModeStore } from '../useDailyRecommendationModeStore';

// src/library/core/collection/mutations/collectionMutationDeps.service.ts
// 變更動作層的預設裝配：線上變更走 omni，快取走應用快取。單測直接注入假的依賴，不經過這裡，
// 所以不需要 mock 整個 omni（與 createCollectionResource 的做法相同）。

export const collectionMutationDeps: CollectionMutationDeps = {
    omni,
    removeCacheEntry: removeFromCache,
    dailyMode: {
        read: () => {
            const { mode, styleSelection } = useDailyRecommendationModeStore.getState();
            return { prefersStyle: mode === 'style', styleSelection };
        },
        setPrefersStyle: prefersStyle => useDailyRecommendationModeStore.getState().setMode(prefersStyle ? 'style' : 'default'),
        noteStyleSelection: selection => useDailyRecommendationModeStore.getState().noteStyleSelection(selection),
        subscribe: listener => useDailyRecommendationModeStore.subscribe(listener),
    },
};
