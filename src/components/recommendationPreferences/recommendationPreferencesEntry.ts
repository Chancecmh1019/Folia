import { useSyncExternalStore } from 'react';
import { omni } from '../../services/onlineMusic/omni';
import { openCommandPaletteCommand } from '../../stores/useAppViewStore';
import { useOnlineProviderAccountStore } from '../../stores/useOnlineProviderAccountStore';
import type { RecommendationPreferenceEntry } from '../../types/onlineMusic';
import { RECOMMENDATION_PREFERENCES_COMMAND_ID } from '../command-palette/commands/recommendationPreferencesCommand';
import { offersRecommendationPreferencesAt, selectPreferencesAccountKey } from './useRecommendationPreferencesStore';

// src/components/recommendationPreferences/recommendationPreferencesEntry.ts
// 各處的「偏好設定」入口共用的兩樣：這一處該不該出現（當前平臺聲明瞭這個入口、已經登入），和開啟同一個面板
// （命令面板裡的「偏好設定」）。換平臺、換賬號、平臺列表變了都會重新判斷。

/** 開啟偏好面板。 */
export const openRecommendationPreferences = (): void => {
    openCommandPaletteCommand(RECOMMENDATION_PREFERENCES_COMMAND_ID);
};

/** 這個入口現在出不出現。 */
export const useRecommendationPreferencesEntry = (entry: RecommendationPreferenceEntry): boolean => {
    // 只為了在賬號這一側變化時重新渲染；判斷本身每次現讀。
    useOnlineProviderAccountStore(selectPreferencesAccountKey);
    return useSyncExternalStore(omni.subscribeProviders, () => offersRecommendationPreferencesAt(entry));
};
