import React from 'react';
import { BEAT_EFFECT_IDS } from '../../../services/beatFx/beatEffects';
import { cycleValue, QuickControlChip } from '../../shared/QuickControlChip';
import { defineVisualizer, type VisualizerQuickControlsProps } from '../definition';
import { getShownScene } from './shownScene';
import tuning, { characters, nextScene, type TuneTuning } from './tuning';

// One Pixi stage survives track changes so the old scenery can dissolve into the new one.
const Tune = React.lazy(() => import('./VisualizerTune'));

const SettingsPanel = React.lazy(() => import('./TuneSettingsPanel'));

export default defineVisualizer({
    mode: 'tune',
    // 排在所有樣式最前面（商籟是 10）；只是展示順序，預設樣式仍是 DEFAULT_VISUALIZER_MODE（classic）
    order: 5,
    labelKey: 'ui.visualizerTune',
    labelFallback: 'Tune',
    previewSeed: 'tune',
    previewStartOffset: 0,
    background: false,
    // 調諧：上面一行飄過的歌詞，下面一個小角色站在地平線上
    glyph: (
        <>
            <path d="M4 6h9" />
            <path d="M15.5 6h4.5" opacity="0.5" />
            <path d="M9.5 11.5h5v4h-5z" />
            <path d="M10.5 15.5v3M13.5 15.5v3" />
            <path d="M3 18.5h4M17 18.5h4" opacity="0.5" />
        </>
    ),
    command: {
        title: 'Visualizer: Tune',
        description: 'Switch to Tune: pixel lyrics drifting over ASCII scenes, with a little character listening along',
        keywords: ['tune', '調諧', 'ascii', 'pixel', 'lofi', '畫素', '字元畫'],
    },
    // 角色隨拍：點頭、踏步、跳都踩在 beat_this 的拍點上；沒有節拍表時按低音起音估拍子（mood.ts）
    beatEffects: [
        {
            id: BEAT_EFFECT_IDS.tuneActorBeat,
            nameKey: 'options.beatEffect_tuneActorBeat',
            descKey: 'options.beatEffect_tuneActorBeatDesc',
            source: 'beats',
        },
    ],
    render: props => <Tune {...props} {...tuning.read(props.visualizerTunings)} />,
    renderSettingsPanel: props => (
        <React.Suspense fallback={null}>
            <SettingsPanel {...props} />
        </React.Suspense>
    ),
    renderQuickControls: ({ tuning: current, t, onTuningChange }: VisualizerQuickControlsProps<TuneTuning>) => (
        <>
            <QuickControlChip
                title={t('options.tuneCharacter')}
                label={t(`options.tuneName_${current.character}`)}
                onClick={() => onTuningChange({ character: cycleValue(characters, current.character) })}
            />
            {/* 點一下換下一個場景：從「自動」出發換到正在畫的那個的下一個，最後一個之後回到「自動」 */}
            <QuickControlChip
                title={`${t('options.tuneSceneNext')}: ${t(`options.tuneScene_${current.scene}`)}`}
                label={t(`options.tuneScene_${current.scene}`)}
                onClick={() => onTuningChange({ scene: nextScene(current.scene, getShownScene()) })}
            />
        </>
    ),
});
