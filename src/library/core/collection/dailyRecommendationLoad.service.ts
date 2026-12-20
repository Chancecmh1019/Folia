import type { SongResult } from '../../../types';
import { omni } from '../../../services/onlineMusic/omni';
import { useDailyRecommendationModeStore } from './useDailyRecommendationModeStore';

// src/library/core/collection/dailyRecommendationLoad.service.ts
// 每日推薦的資源從頭載入（開啟、重試、暫停後再開）時取哪一份歌：上次看的是風格推薦、當前平臺也有風格推薦，
// 就直接取風格推薦（只發這一個請求，不先出預設推薦再換），答覆帶回來的風格記進 useDailyRecommendationModeStore；
// 否則是預設推薦。

export const loadPreferredDailySongs = async (): Promise<SongResult[]> => {
    const store = useDailyRecommendationModeStore.getState();
    if (store.mode === 'style' && omni.getActiveCapabilities().dailyStyleRecommendations) {
        // 取之前先清掉：答覆回來之前不該顯示上一次（可能是上一個賬號）的風格。
        store.noteStyleSelection(null);
        const answer = await omni.getDailyStyleSongs();
        useDailyRecommendationModeStore.getState().noteStyleSelection(answer.selection);
        return answer.songs;
    }
    return omni.getDailySongs();
};
