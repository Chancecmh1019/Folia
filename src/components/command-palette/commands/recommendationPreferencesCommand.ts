import { SlidersHorizontal } from 'lucide-react';
import { defineCommand } from '../commandFactories';
import { recommendationPreferencesSurface } from '../surfaces/recommendationPreferencesSurface';
import type { CommandPaletteCommand } from '../types';

// src/components/command-palette/commands/recommendationPreferencesCommand.ts
// 平臺賬號上的推薦偏好（能力 `recommendationPreferences`）：開啟就是偏好面板。只在當前平臺支援、已經登入時出現；
// 探索頁、私人 FM、每日推薦上的入口開啟的也是這一條。

/** 各處的入口按這個 id 開啟同一個面板。 */
export const RECOMMENDATION_PREFERENCES_COMMAND_ID = 'playback-recommendation-preferences';

export const recommendationPreferencesCommand: CommandPaletteCommand = defineCommand({
    id: RECOMMENDATION_PREFERENCES_COMMAND_ID,
    group: 'playback',
    title: 'Preferences',
    description: 'Adjust the preferences kept on your account that steer what is recommended',
    // 不放「推薦」「fm」這類別的命令也在用的開頭，免得輸入一半就進了這一條；標題和它的拼音由命令面板自己認。
    keywords: ['recommendation preferences', 'music preferences', 'taste', '推荐偏好', '音樂偏好', '口味'],
    icon: SlidersHorizontal,
    requiresInput: true,
    surface: recommendationPreferencesSurface,
    isAvailable: context => context?.playback.isRecommendationPreferencesOffered() ?? false,
    placeholder: context => context.shared.t('commandPalette.recommendationPreferencesPlaceholder', 'Adjust your preferences below'),
    execute: () => false,
});
