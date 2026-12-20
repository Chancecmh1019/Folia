import type { CommandPaletteSurface } from './types';

// src/components/command-palette/surfaces/recommendationPreferencesSurface.ts
// 「偏好設定」命令的面板：平臺的推薦偏好（面板本身在 recommendationPreferences/，這裡只宣告怎麼掛進命令面板）。

export const recommendationPreferencesSurface: CommandPaletteSurface = {
    load: () => import('../../recommendationPreferences/RecommendationPreferencesPanel'),
    inputProps: () => ({ readOnly: true }),
    mapProps: ({ isDaylight, theme, close }) => ({ isDaylight, theme, onClose: close }),
};
