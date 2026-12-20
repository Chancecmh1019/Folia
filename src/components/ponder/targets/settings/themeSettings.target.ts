import { THEME_SETTINGS_GEOMETRY as G } from '../../surfaces/settings/settingsSections.geometry';
import type { PonderAnchorSource, PonderRelativeRect, PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/settings/themeSettings.target.ts
// 設定 · 外觀裡的「主題」和「歌曲主題」兩組。
//
// 容易被當成「只有兩個預設可選」就翻過去了，其實有四層：預設、自定義、決定歌曲主題從哪來的
// 生成來源，再加幾個決定「配色什麼時候自己變」的開關。
// Theme Park 又是另一件事 —— 它不是配色庫，是一個配色編輯視窗。
//
// 幾何來自 settingsSections.geometry，和 settingsSections.surface.tsx 畫的是同一組數。

const panel = {
    kind: 'synthetic',
    rect: { left: 0.5, top: 0.08, width: 0.46, height: 0.66, anchorX: 'center' },
    role: 'surface',
    surfaceKind: 'theme-settings',
    labelKey: 'ponder.anchors.themeSettings.panel',
} satisfies PonderAnchorSource;

const region = (rect: PonderRelativeRect, labelKey: string): PonderAnchorSource => (
    { kind: 'relative', from: 'panel', rect, role: 'region', labelKey }
);

const anchors = {
    panel,
    themePark: region(G.themePark, 'ponder.anchors.themeSettings.themePark'),
    presetDefault: region(G.presetDefault, 'ponder.anchors.themeSettings.presetDefault'),
    presetCustom: region(G.presetCustom, 'ponder.anchors.themeSettings.presetCustom'),
    source: region(G.source, 'ponder.anchors.themeSettings.source'),
    brightness: region(G.brightness, 'ponder.anchors.themeSettings.followSystem'),
    preferCustom: region(G.preferCustom, 'ponder.anchors.themeSettings.preferCustom'),
    autoSwitch: region(G.autoSwitch, 'ponder.anchors.themeSettings.autoSwitch'),
} satisfies Record<string, PonderAnchorSource>;

/** 第一章：預設那兩段分別是什麼。 */
const presets: PonderSceneScript = {
    id: 'theme-settings-presets',
    titleKey: 'ponder.scenes.themeSettingsPresets',
    action: {
        kind: 'openSettings',
        anchorId: 'themePresets',
        labelKey: 'ponder.actions.openThemePresets',
    },
    anchors,
    steps: [
        { kind: 'highlight', id: 'markDefault', anchor: 'presetDefault', intensity: [0, 0.8], durationMs: 440, keyframe: true },
        {
            kind: 'caption', id: 'default',
            textKey: 'ponder.captions.themeSettings.presetDefault',
            pointTo: { anchor: 'presetDefault' }, durationMs: 5000, withPrevious: true,
        },
        { kind: 'pause', id: 'readDefault' },

        { kind: 'highlight', id: 'markCustom', anchor: 'presetCustom', intensity: [0, 0.8], durationMs: 440, keyframe: true },
        {
            kind: 'caption', id: 'custom',
            textKey: 'ponder.captions.themeSettings.presetCustom',
            pointTo: { anchor: 'presetCustom' }, durationMs: 5400, withPrevious: true,
        },
        { kind: 'pause', id: 'readCustom' },
    ],
};

/** 第二章：歌曲主題從哪來，以及「開啟 Theme Park」那一行開啟的編輯視窗。 */
const sourceAndPark: PonderSceneScript = {
    id: 'theme-settings-source',
    titleKey: 'ponder.scenes.themeSettingsSource',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markSource', anchor: 'source', intensity: [0, 0.8], durationMs: 440, keyframe: true },
        {
            kind: 'caption', id: 'source',
            textKey: 'ponder.captions.themeSettings.source',
            pointTo: { anchor: 'source' }, durationMs: 5800, withPrevious: true,
        },
        { kind: 'pause', id: 'readSource' },

        { kind: 'cursor', id: 'openPark', to: { anchor: 'themePark' }, press: 'tap', durationMs: 660, keyframe: true },
        // 同上：Theme Park 鋪上來之後，留在底下的高亮要熄掉。
        { kind: 'highlight', id: 'dimSource', anchor: 'source', intensity: [0.8, 0], durationMs: 420, withPrevious: true },
        { kind: 'surfaceState', id: 'parkOpens', anchor: 'panel', state: 'theme-park-open', transition: 'zoom', durationMs: 560 },
        {
            kind: 'caption', id: 'park',
            textKey: 'ponder.captions.themeSettings.themePark',
            pointTo: { anchor: 'panel' }, durationMs: 5800, withPrevious: true,
        },
        { kind: 'pause', id: 'readPark' },

        {
            kind: 'caption', id: 'parkTabs',
            textKey: 'ponder.captions.themeSettings.themeParkTabs',
            pointTo: { anchor: 'panel' }, durationMs: 5800, keyframe: true,
        },
        { kind: 'pause', id: 'readParkTabs' },
    ],
};

/**
 * 第三章：明暗模式，和「歌曲主題」裡那兩個開關。
 *
 * 它們是「配色什麼時候自己變」的全部答案，卻最容易被漏掉 —— 前兩章講完預設和來源，
 * 螢幕已經翻過去了，而真正讓人困惑的「為什麼換首歌顏色就變了」在這裡。
 */
const autoSwitching: PonderSceneScript = {
    id: 'theme-settings-auto',
    titleKey: 'ponder.scenes.themeSettingsAuto',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markFollow', anchor: 'brightness', intensity: [0, 0.85], durationMs: 420, keyframe: true },
        {
            kind: 'caption', id: 'follow',
            textKey: 'ponder.captions.themeSettings.followSystem',
            pointTo: { anchor: 'brightness' }, durationMs: 5200, withPrevious: true,
        },
        { kind: 'pause', id: 'readFollow' },

        // 照畫面從上到下的次序：先講「主題自動切換」，再講會把它關掉的「優先使用自定義主題」。
        { kind: 'highlight', id: 'dimFollow', anchor: 'brightness', intensity: [0.85, 0], durationMs: 400, keyframe: true },
        { kind: 'highlight', id: 'markAuto', anchor: 'autoSwitch', intensity: [0, 0.85], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'auto',
            textKey: 'ponder.captions.themeSettings.autoSwitch',
            pointTo: { anchor: 'autoSwitch' }, durationMs: 5800, withPrevious: true,
        },
        { kind: 'pause', id: 'readAuto' },

        { kind: 'highlight', id: 'dimAuto', anchor: 'autoSwitch', intensity: [0.85, 0], durationMs: 400, keyframe: true },
        { kind: 'highlight', id: 'markPrefer', anchor: 'preferCustom', intensity: [0, 0.85], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'prefer',
            textKey: 'ponder.captions.themeSettings.preferCustom',
            pointTo: { anchor: 'preferCustom' }, durationMs: 5400, withPrevious: true,
        },
        { kind: 'pause', id: 'readPrefer' },
    ],
};

export default {
    id: 'theme-settings',
    titleKey: 'ponder.targets.themeSettings',
    category: 'appearance',
    summaryKey: 'ponder.summaries.theme_settings',
    hoverSelector: '[data-settings-anchor="themePresets"]',
    relatedTargetIds: ['settings-page', 'lyrics-animation-settings'],
    scenes: [presets, sourceAndPark, autoSwitching],
} satisfies PonderTargetDefinition;
