import React from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Tooltip } from '../modal/settings/kit';
import { PanelButton } from '../panelTab/shell/PanelButton';
import { openRecommendationPreferences, useRecommendationPreferencesEntry } from './recommendationPreferencesEntry';

// src/components/recommendationPreferences/FmRecommendationPreferencesButton.tsx
// 私人 FM 頁籤頂上那一行的「偏好設定」：平臺聲明瞭私人 FM 的入口才出現，開啟命令面板裡的偏好面板。
// 和模式按鈕同一種樣子；平臺的私人 FM 沒有模式時，這一行就只有它。

export const FmRecommendationPreferencesButton: React.FC = () => {
    const { t } = useTranslation();
    const offered = useRecommendationPreferencesEntry('personal-fm');
    if (!offered) return null;
    const label = t('recommendationPreferences.open');
    return (
        <Tooltip text={label} className="inline-flex max-w-full">
            <PanelButton icon={SlidersHorizontal} onClick={openRecommendationPreferences} data-testid="fm-recommendation-preferences">
                {label}
            </PanelButton>
        </Tooltip>
    );
};
