import React from 'react';
import { DEFAULT_CADENZA_TUNING, type CadenzaTuning } from '../../../types';
import { DEFAULT_LYRIC_RENDER_OVERRIDE } from '../../../utils/lyricRenderQuality';
import { Group, type SettingsGroupDef } from '../../modal/settings/kit';
import { type VisualizerSettingsPanelProps } from '../definition';
import LyricRenderQualityRows from '../renderQuality/LyricRenderQualityRows';

// src/components/visualizer/cadenza/CadenzaSettingsPanel.tsx
// 心象的設定面板：只有「渲染」一組（#929），文字畫布是 canvas 2D，只給解析度一行，不給抗鋸齒。
const RENDER_GROUP: SettingsGroupDef = { id: 'vis-cadenza-render', titleKey: 'options.lyricRenderSection' };

const CadenzaSettingsPanel: React.FC<VisualizerSettingsPanelProps<CadenzaTuning>> = ({
    tuning = DEFAULT_CADENZA_TUNING,
    onTuningChange,
}) => {
    const render = tuning.render ?? DEFAULT_LYRIC_RENDER_OVERRIDE;
    return (
        <Group def={RENDER_GROUP}>
            <LyricRenderQualityRows
                value={render}
                onChange={(patch) => onTuningChange?.({ render: { ...render, ...patch } })}
                antialias={false}
            />
        </Group>
    );
};

export default CadenzaSettingsPanel;
