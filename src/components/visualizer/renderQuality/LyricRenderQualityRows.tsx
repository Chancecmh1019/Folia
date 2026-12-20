import React from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useVisualizerSettingsStore } from '../../../stores/useVisualizerSettingsStore';
import type { LyricAntialias, LyricRenderOverride, LyricRenderScale } from '../../../types';
import { formatLyricRenderScale, LYRIC_ANTIALIAS_OVERRIDES, LYRIC_RENDER_SCALES } from '../../../utils/lyricRenderQuality';
import { Row, Segmented, Select } from '../../modal/settings/kit';

// src/components/visualizer/renderQuality/LyricRenderQualityRows.tsx
// 用 canvas / WebGL 畫的歌詞樣式在自己設定面板裡的「解析度」「抗鋸齒」兩行（#929）：預設「跟隨全域性」，說明裡寫著全域性擋位
// 現在是什麼；選了具體值就只改這個樣式。全域性擋位的那兩行在「動畫與效能」頁（GraphicsPage）。

export const LYRIC_ANTIALIAS_LABEL_KEYS: Record<LyricAntialias, string> = {
    auto: 'options.lyricAntialiasAuto',
    on: 'options.lyricAntialiasOn',
    off: 'options.lyricAntialiasOff',
};

/** 解析度倍數的選項（全域性擋位用；樣式面板在最前面多一個「跟隨全域性」）。 */
export const lyricRenderScaleChoices = () => LYRIC_RENDER_SCALES.map(scale => ({ value: String(scale), label: formatLyricRenderScale(scale) }));

/** 全域性擋位抗鋸齒的選項。 */
export const lyricAntialiasChoices = (t: TFunction) => (['auto', 'on', 'off'] as const).map(mode => ({ value: mode, label: t(LYRIC_ANTIALIAS_LABEL_KEYS[mode]) }));

type LyricRenderQualityRowsProps = {
    value: LyricRenderOverride;
    onChange: (patch: Partial<LyricRenderOverride>) => void;
    /** 抗鋸齒那一行（全屏著色器、2D canvas 的樣式沒有，只給解析度）。 */
    antialias?: boolean;
};

const LyricRenderQualityRows: React.FC<LyricRenderQualityRowsProps> = ({ value, onChange, antialias = true }) => {
    const { t } = useTranslation();
    const global = useVisualizerSettingsStore(state => state.lyricRenderQuality);
    const follow = t('options.lyricRenderFollowGlobal');
    return (
        <>
            <Row
                label={t('options.lyricRenderScale')}
                note={t('options.lyricRenderScaleStyleHint', { value: formatLyricRenderScale(global.scale) })}
            >
                <Select<string>
                    value={String(value.scale)}
                    options={[{ value: 'global', label: follow }, ...lyricRenderScaleChoices()]}
                    onChange={next => onChange({ scale: next === 'global' ? 'global' : (LYRIC_RENDER_SCALES.find(scale => String(scale) === next) ?? 'global') as LyricRenderScale | 'global' })}
                />
            </Row>
            {antialias && (
                <Row
                    label={t('options.lyricAntialias')}
                    note={t('options.lyricAntialiasStyleHint', { value: t(LYRIC_ANTIALIAS_LABEL_KEYS[global.antialias]) })}
                >
                    <Segmented<LyricRenderOverride['antialias']>
                        value={value.antialias}
                        options={LYRIC_ANTIALIAS_OVERRIDES.map(mode => ({ value: mode, label: mode === 'global' ? follow : t(LYRIC_ANTIALIAS_LABEL_KEYS[mode]) }))}
                        onChange={next => onChange({ antialias: next })}
                    />
                </Row>
            )}
        </>
    );
};

export default LyricRenderQualityRows;
