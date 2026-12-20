import { create } from 'zustand';
import type { DailyStyleSelection } from '../../../types/onlineMusic';
import { getStoredString, setStoredString } from '../../../stores/storagePrimitives';

// src/library/core/collection/useDailyRecommendationModeStore.ts
// 每日推薦上次看的是預設推薦還是風格推薦（#938）：記在本機，下次開啟每日推薦直接是那一種（平臺沒有風格推薦時
// 照常是預設推薦）。另記最近一次風格推薦的風格（不存檔）：每日推薦由資源載入，控制器從這裡知道那份歌是哪些風格；
// 每次取風格推薦都整個覆蓋（答覆沒說風格就是 null），控制器換成功的也寫回，所以不會留著上一個賬號的。

const DAILY_RECOMMENDATION_MODE_STORAGE_KEY = 'folia.dailyRecommendations.mode';

export type DailyRecommendationMode = 'default' | 'style';

const readStoredMode = (): DailyRecommendationMode => {
    try {
        return getStoredString(DAILY_RECOMMENDATION_MODE_STORAGE_KEY, 'default') === 'style' ? 'style' : 'default';
    } catch {
        return 'default';
    }
};

type DailyRecommendationModeState = {
    mode: DailyRecommendationMode;
    /** 最近一次風格推薦的風格；還沒有、正在取或答覆沒說時為 null。 */
    styleSelection: DailyStyleSelection | null;
    setMode: (mode: DailyRecommendationMode) => void;
    noteStyleSelection: (selection: DailyStyleSelection | null) => void;
};

export const useDailyRecommendationModeStore = create<DailyRecommendationModeState>((set, get) => ({
    mode: readStoredMode(),
    styleSelection: null,
    setMode: (mode) => {
        if (get().mode === mode) return;
        set({ mode });
        try {
            setStoredString(DAILY_RECOMMENDATION_MODE_STORAGE_KEY, mode);
        } catch {
            // Keep the choice for this session when storage is unavailable.
        }
    },
    noteStyleSelection: (selection) => {
        if (get().styleSelection !== selection) set({ styleSelection: selection });
    },
}));
