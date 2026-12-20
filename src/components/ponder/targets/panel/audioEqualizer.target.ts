import { AUDIO_EQUALIZER_GEOMETRY as G } from '../../surfaces/panel/audioEqualizer.geometry';
import { settingsPanel, settingsRegion } from '../settings/settingsSectionShared';
import type { PonderAnchorSource, PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/panel/audioEqualizer.target.ts
// 控制頁「音訊效果器」那一格開啟的視窗：十段均衡加一整條效果鏈。
//
// 單獨成目標的理由只有一條，而且它會改使用者的資料：**拖任何一根推子，都會把當前預設
// 靜默換成自定義槽 1，並把值寫進那個槽**。既沒有確認，也沒有任何提示 —— 想聽聽
// 「電臺」再微調一下的人，微調的第一下就已經把自定義槽 1 裡原來存的東西覆蓋掉了。
//
// 復位那顆只清當前這個自定義槽，內建預設不可編輯，所以停在內建上時它是灰的。

const anchors = {
    panel: settingsPanel('audio-equalizer', 'ponder.anchors.audioEqualizer.panel', { top: 0.08, width: 0.62, height: 0.81 }),
    enable: settingsRegion(G.enable, 'ponder.anchors.audioEqualizer.enable'),
    presets: settingsRegion(G.presets, 'ponder.anchors.audioEqualizer.presets'),
    customSlots: settingsRegion(G.customSlots, 'ponder.anchors.audioEqualizer.customSlots'),
    reset: settingsRegion(G.reset, 'ponder.anchors.audioEqualizer.reset'),
    bands: settingsRegion(G.bands, 'ponder.anchors.audioEqualizer.bands'),
    bandFader: { kind: 'relative', from: 'bands', rect: G.bandFader, role: 'region', labelKey: 'ponder.anchors.audioEqualizer.bandFader' },
    effects: settingsRegion(G.effects, 'ponder.anchors.audioEqualizer.effects'),
    noiseBadge: { kind: 'relative', from: 'effects', rect: G.noiseBadge, role: 'region', labelKey: 'ponder.anchors.audioEqualizer.noiseBadge' },
} satisfies Record<string, PonderAnchorSource>;

/** 第一章：右上角的開關、六個內建預設，和同一排裡那兩個自己的槽。 */
const presets: PonderSceneScript = {
    id: 'audio-equalizer-presets',
    titleKey: 'ponder.scenes.audioEqualizerPresets',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markEnable', anchor: 'enable', intensity: [0, 0.85], durationMs: 440, keyframe: true },
        {
            kind: 'caption', id: 'enable',
            textKey: 'ponder.captions.audioEqualizer.enable',
            pointTo: { anchor: 'enable' }, durationMs: 6000, withPrevious: true,
        },
        { kind: 'pause', id: 'readEnable' },

        { kind: 'highlight', id: 'dimEnable', anchor: 'enable', intensity: [0.85, 0], durationMs: 380, keyframe: true },
        { kind: 'highlight', id: 'markPresets', anchor: 'presets', intensity: [0, 0.85], durationMs: 440, withPrevious: true },
        {
            kind: 'caption', id: 'presets',
            textKey: 'ponder.captions.audioEqualizer.presets',
            pointTo: { anchor: 'presets' }, durationMs: 6400, withPrevious: true,
        },
        { kind: 'pause', id: 'readPresets' },

        { kind: 'highlight', id: 'dimPresets', anchor: 'presets', intensity: [0.85, 0], durationMs: 380, keyframe: true },
        { kind: 'highlight', id: 'markSlots', anchor: 'customSlots', intensity: [0, 0.95], durationMs: 440, withPrevious: true },
        {
            kind: 'caption', id: 'slots',
            textKey: 'ponder.captions.audioEqualizer.slots',
            pointTo: { anchor: 'customSlots' }, durationMs: 6200, withPrevious: true,
        },
        { kind: 'pause', id: 'readSlots' },
    ],
};

/** 第二章：拖一根推子就換槽並覆寫。這一章是整個目標存在的理由。 */
const silentWrite: PonderSceneScript = {
    id: 'audio-equalizer-silent-write',
    titleKey: 'ponder.scenes.audioEqualizerSilentWrite',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markBands', anchor: 'bands', intensity: [0, 0.7], durationMs: 440, keyframe: true },
        {
            kind: 'caption', id: 'bands',
            textKey: 'ponder.captions.audioEqualizer.bands',
            pointTo: { anchor: 'bands' }, durationMs: 5600, withPrevious: true,
        },
        { kind: 'pause', id: 'readBands' },

        // 拖那一根，再讓結果層把「選中的變成了自定義槽 1」換上來。
        // 只說不演的話，讀者沒法把自己拖的那一根和亮起來的那一顆連上。
        { kind: 'highlight', id: 'dimBands', anchor: 'bands', intensity: [0.7, 0], durationMs: 300, keyframe: true },
        {
            kind: 'drag', id: 'dragFader', withPrevious: true,
            from: { anchor: 'bandFader', y: 0.5 },
            to: { anchor: 'bandFader', y: 0.18 },
            durationMs: 900,
        },
        { kind: 'surfaceState', id: 'written', anchor: 'panel', state: 'custom-written', durationMs: 460 },
        {
            kind: 'caption', id: 'silent',
            textKey: 'ponder.captions.audioEqualizer.silent',
            pointTo: { anchor: 'customSlots' }, durationMs: 7600, withPrevious: true,
        },
        { kind: 'pause', id: 'readSilent' },

        { kind: 'highlight', id: 'markReset', anchor: 'reset', intensity: [0, 0.95], durationMs: 440, keyframe: true },
        {
            kind: 'caption', id: 'reset',
            textKey: 'ponder.captions.audioEqualizer.reset',
            pointTo: { anchor: 'reset' }, durationMs: 6800, withPrevious: true,
        },
        { kind: 'pause', id: 'readReset' },
    ],
};

/** 第三章：下半那一片效果推子，以及標題旁邊那枚「會加噪」的徽章。 */
const effects: PonderSceneScript = {
    id: 'audio-equalizer-effects',
    titleKey: 'ponder.scenes.audioEqualizerEffects',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markEffects', anchor: 'effects', intensity: [0, 0.8], durationMs: 460, keyframe: true },
        {
            kind: 'caption', id: 'effects',
            textKey: 'ponder.captions.audioEqualizer.effects',
            pointTo: { anchor: 'effects' }, durationMs: 6400, withPrevious: true,
        },
        { kind: 'pause', id: 'readEffects' },

        { kind: 'highlight', id: 'dimEffects', anchor: 'effects', intensity: [0.8, 0], durationMs: 380, keyframe: true },
        { kind: 'highlight', id: 'markBadge', anchor: 'noiseBadge', intensity: [0, 0.95], durationMs: 440, withPrevious: true },
        {
            kind: 'caption', id: 'noise',
            textKey: 'ponder.captions.audioEqualizer.noise',
            pointTo: { anchor: 'noiseBadge' }, durationMs: 7000, withPrevious: true,
        },
        { kind: 'pause', id: 'readNoise' },
    ],
};

export default {
    id: 'audio-equalizer',
    titleKey: 'ponder.targets.audioEqualizer',
    category: 'playback',
    summaryKey: 'ponder.summaries.audio_equalizer',
    // 入口那顆圖示和展開的對話方塊都算它：使用者可能指著任何一處問「這是什麼」。
    hoverSelector: '[data-ponder="audio-equalizer"]',
    relatedTargetIds: ['panel-controls-tab', 'replay-gain-settings'],
    scenes: [presets, silentWrite, effects],
} satisfies PonderTargetDefinition;
