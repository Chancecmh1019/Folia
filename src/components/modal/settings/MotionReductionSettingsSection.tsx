import React from 'react';
import { useTranslation } from 'react-i18next';
import type { Theme } from '../../../types';
import {
    MOTION_SURFACE_IDS,
    useMotionSettingsStore,
    type MotionSurfaceId,
} from '../../../stores/useMotionSettingsStore';

// src/components/modal/settings/MotionReductionSettingsSection.tsx
// 「降低動態效果」的控制面：一個跟隨系統的總開關，加每個受影響介面各自的降級開關。
//
// 讀 store 而不是接一串 props，和 GridViewSettingsSection 同一個路子，
// 這樣命令面板的 surface 能直接複用這一個元件，不必再維護一份會漂移的 UI 副本。

type MotionReductionSettingsSectionProps = {
    settingsCardClass: string;
    settingsDividerClass: string;
    toggleOffBackgroundClass: string;
    theme?: Theme;
};

/** 每個面對應的文案 key，順序即面板裡的展示順序。 */
const SURFACE_LABEL_KEYS: Record<MotionSurfaceId, { label: string; desc: string }> = {
    lattice: { label: 'options.reduceMotionLattice', desc: 'options.reduceMotionLatticeDesc' },
    transitionOverlay: { label: 'options.reduceMotionTransitionOverlay', desc: 'options.reduceMotionTransitionOverlayDesc' },
    collectionMorph: { label: 'options.reduceMotionCollectionMorph', desc: 'options.reduceMotionCollectionMorphDesc' },
    monetBackground: { label: 'options.reduceMotionMonetBackground', desc: 'options.reduceMotionMonetBackgroundDesc' },
    uiMicroMotion: { label: 'options.reduceMotionUiMicroMotion', desc: 'options.reduceMotionUiMicroMotionDesc' },
    settingsScroll: { label: 'options.reduceMotionSettingsScroll', desc: 'options.reduceMotionSettingsScrollDesc' },
};

const MotionReductionSettingsSection: React.FC<MotionReductionSettingsSectionProps> = ({
    settingsCardClass,
    settingsDividerClass,
    toggleOffBackgroundClass,
    theme,
}) => {
    const { t } = useTranslation();
    const surfaces = useMotionSettingsStore(state => state.reducedMotionSurfaces);
    const followSystem = useMotionSettingsStore(state => state.followSystemReducedMotion);
    const systemPrefers = useMotionSettingsStore(state => state.systemPrefersReducedMotion);
    const toggleSurface = useMotionSettingsStore(state => state.handleToggleReducedMotionSurface);
    const toggleFollowSystem = useMotionSettingsStore(state => state.handleToggleFollowSystemReducedMotion);

    const renderToggleRow = (
        label: string,
        description: string,
        active: boolean,
        onChange: (next: boolean) => void,
        forcedBySystem = false,
    ) => (
        <div className="flex items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
                <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{label}</div>
                <div className="text-xs opacity-50 max-w-[360px]" style={{ color: 'var(--text-secondary)' }}>
                    {description}
                </div>
                {forcedBySystem && (
                    <div className="text-[11px] opacity-40 max-w-[360px]" style={{ color: 'var(--text-secondary)' }}>
                        {t('options.reduceMotionForcedBySystem')}
                    </div>
                )}
            </div>
            <button
                type="button"
                onClick={() => onChange(!active)}
                className={`w-12 h-6 rounded-full p-1 transition-colors shrink-0 ${!active ? toggleOffBackgroundClass : ''}`}
                style={{ backgroundColor: active ? theme?.secondaryColor || 'rgba(114, 119, 134, 1)' : undefined }}
                aria-pressed={active}
                aria-label={label}
            >
                <div className={`w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${active ? 'translate-x-6' : 'translate-x-0'}`} />
            </button>
        </div>
    );

    // 跟隨系統開啟且系統確實要求降級時，每一面都已經被壓住了，此時再顯示自己的開關為「關」
    // 會讓人以為動效還在。所以那種情況下逐項開關照常可點，但補一行說明是誰在壓它。
    const forcedBySystem = followSystem && systemPrefers;

    return (
        <div className={`p-4 rounded-xl border space-y-4 ${settingsCardClass}`}>
            {/* 標題交給外面：實驗室面板有自己的分割槽標題，命令面板的輸入行會顯示命令名。
                這裡只留那句解釋，因為「預設不再跟隨系統」這件事必須說一次。 */}
            <div className="text-xs opacity-50 max-w-[420px]" style={{ color: 'var(--text-secondary)' }}>
                {t('options.reduceMotionSectionDesc')}
            </div>

            <div className={`border-t pt-4 ${settingsDividerClass}`}>
                {renderToggleRow(
                    t('options.reduceMotionFollowSystem'),
                    t('options.reduceMotionFollowSystemDesc'),
                    followSystem,
                    toggleFollowSystem,
                )}
            </div>

            <div className={`border-t pt-4 space-y-4 ${settingsDividerClass}`}>
                {MOTION_SURFACE_IDS.map(surface => (
                    <React.Fragment key={surface}>
                        {renderToggleRow(
                            t(SURFACE_LABEL_KEYS[surface].label),
                            t(SURFACE_LABEL_KEYS[surface].desc),
                            surfaces[surface],
                            next => toggleSurface(surface, next),
                            forcedBySystem && !surfaces[surface],
                        )}
                    </React.Fragment>
                ))}
            </div>
        </div>
    );
};

export default MotionReductionSettingsSection;
