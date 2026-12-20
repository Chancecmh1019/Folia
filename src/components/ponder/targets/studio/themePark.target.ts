import { THEME_PARK_GEOMETRY as G } from '../../surfaces/studio/themePark.geometry';
import { settingsPanel, settingsRegion } from '../settings/settingsSectionShared';
import type { PonderAnchorSource, PonderRelativeRect, PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/studio/themePark.target.ts
// Theme Park：設定 · 外觀「主題」那一組裡「開啟 Theme Park」那一行開啟的配色編輯視窗。
//
// 它在 theme-settings 裡只當一個一閃而過的結果層出現，而它本身是一整個視窗、
// 四頁標籤、兩套明暗配色的編輯器，藏著三件說不清就走不通的事：
//
// - 標題旁邊那對切的是「在編輯哪一份主題」（這首歌的 AI 主題 / 您儲存的自定義主題），
//   兩份草稿同時活著，儲存按鈕的字跟著它變，存的也只是選中的那一份；
// - 亮和暗是兩份獨立配色，右欄那對切的是「現在編輯哪一面」，不是預覽開關；
// - 儲存會因為名字沒填而灰著 —— 而名字的輸入框在「資訊」那一頁，不在您正看著的
//   「配色」這一頁上。按不動的原因在另一頁，這是最典型的「螢幕上沒寫」。

const headerPart = (rect: PonderRelativeRect, labelKey: string): PonderAnchorSource => (
    { kind: 'relative', from: 'header', rect, role: 'region', labelKey }
);

const panelPart = (rect: PonderRelativeRect, labelKey: string): PonderAnchorSource => (
    { kind: 'relative', from: 'editorPanel', rect, role: 'region', labelKey }
);

const anchors = {
    panel: settingsPanel('theme-park', 'ponder.anchors.themePark.panel', { top: 0.5, width: 0.92, height: 0.9 }),
    header: settingsRegion(G.header, 'ponder.anchors.themePark.header'),
    targetToggle: headerPart(G.targetToggle, 'ponder.anchors.themePark.targetToggle'),
    reset: headerPart(G.reset, 'ponder.anchors.themePark.reset'),
    save: headerPart(G.save, 'ponder.anchors.themePark.save'),
    preview: settingsRegion(G.preview, 'ponder.anchors.themePark.preview'),
    editorPanel: settingsRegion(G.panel, 'ponder.anchors.themePark.editorPanel'),
    tabs: panelPart(G.tabs, 'ponder.anchors.themePark.tabs'),
    tabDetails: panelPart(G.tabDetails, 'ponder.anchors.themePark.tabDetails'),
    modeToggle: panelPart(G.modeToggle, 'ponder.anchors.themePark.modeToggle'),
    colorWells: panelPart(G.colorWells, 'ponder.anchors.themePark.colorRows'),
    picker: panelPart(G.picker, 'ponder.anchors.themePark.picker'),
    hex: panelPart(G.hex, 'ponder.anchors.themePark.hex'),
    recommended: panelPart(G.recommended, 'ponder.anchors.themePark.recommended'),
} satisfies Record<string, PonderAnchorSource>;

/** 第一章：您正在編輯哪一份主題。 */
const target: PonderSceneScript = {
    id: 'theme-park-target',
    titleKey: 'ponder.scenes.themeParkTarget',
    action: {
        kind: 'openSettings',
        anchorId: 'themePresets',
        labelKey: 'ponder.actions.openThemePresets',
    },
    anchors,
    steps: [
        { kind: 'highlight', id: 'markToggle', anchor: 'targetToggle', intensity: [0, 0.95], durationMs: 460, keyframe: true },
        {
            kind: 'caption', id: 'which',
            textKey: 'ponder.captions.themePark.which',
            pointTo: { anchor: 'targetToggle' }, durationMs: 7400, withPrevious: true,
        },
        { kind: 'pause', id: 'readWhich' },

        { kind: 'highlight', id: 'dimToggle', anchor: 'targetToggle', intensity: [0.95, 0], durationMs: 380, keyframe: true },
        { kind: 'highlight', id: 'markReset', anchor: 'reset', intensity: [0, 0.9], durationMs: 440, withPrevious: true },
        {
            kind: 'caption', id: 'reset',
            textKey: 'ponder.captions.themePark.reset',
            pointTo: { anchor: 'reset' }, durationMs: 6000, withPrevious: true,
        },
        { kind: 'pause', id: 'readReset' },
    ],
};

/** 第二章：亮和暗是兩份配色，以及改顏色的那幾樣工具。 */
const colors: PonderSceneScript = {
    id: 'theme-park-colors',
    titleKey: 'ponder.scenes.themeParkColors',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markMode', anchor: 'modeToggle', intensity: [0, 0.95], durationMs: 460, keyframe: true },
        {
            kind: 'caption', id: 'twoSides',
            textKey: 'ponder.captions.themePark.twoSides',
            pointTo: { anchor: 'modeToggle' }, durationMs: 7000, withPrevious: true,
        },
        { kind: 'pause', id: 'readTwoSides' },

        { kind: 'highlight', id: 'dimMode', anchor: 'modeToggle', intensity: [0.95, 0], durationMs: 360, keyframe: true },
        { kind: 'highlight', id: 'markRows', anchor: 'colorWells', intensity: [0, 0.85], durationMs: 440, withPrevious: true },
        {
            kind: 'caption', id: 'fourColors',
            textKey: 'ponder.captions.themePark.fourColors',
            pointTo: { anchor: 'colorWells' }, durationMs: 6800, withPrevious: true,
        },
        { kind: 'pause', id: 'readFourColors' },

        { kind: 'highlight', id: 'dimRows', anchor: 'colorWells', intensity: [0.85, 0], durationMs: 360, keyframe: true },
        { kind: 'highlight', id: 'markRecommended', anchor: 'recommended', intensity: [0, 0.95], durationMs: 440, withPrevious: true },
        {
            kind: 'caption', id: 'recommended',
            textKey: 'ponder.captions.themePark.recommended',
            pointTo: { anchor: 'recommended' }, durationMs: 6400, withPrevious: true,
        },
        { kind: 'pause', id: 'readRecommended' },
    ],
};

/** 第三章：儲存為什麼按不動 —— 原因在另一頁上。 */
const saving: PonderSceneScript = {
    id: 'theme-park-saving',
    titleKey: 'ponder.scenes.themeParkSaving',
    anchors,
    steps: [
        { kind: 'surfaceState', id: 'greyOut', anchor: 'panel', state: 'save-blocked', durationMs: 480, keyframe: true },
        {
            kind: 'caption', id: 'blocked',
            textKey: 'ponder.captions.themePark.blocked',
            pointTo: { anchor: 'save' }, durationMs: 6800, withPrevious: true,
        },
        { kind: 'pause', id: 'readBlocked' },

        { kind: 'cursor', id: 'goDetails', to: { anchor: 'tabDetails' }, press: 'tap', durationMs: 700, keyframe: true },
        {
            kind: 'caption', id: 'nameLivesHere',
            textKey: 'ponder.captions.themePark.nameLivesHere',
            pointTo: { anchor: 'tabDetails' }, durationMs: 7400, withPrevious: true,
        },
        { kind: 'pause', id: 'readNameLivesHere' },

        {
            kind: 'caption', id: 'applies',
            textKey: 'ponder.captions.themePark.applies',
            pointTo: { anchor: 'save' }, durationMs: 6600, keyframe: true,
        },
        { kind: 'pause', id: 'readApplies' },
    ],
};

export default {
    id: 'theme-park',
    titleKey: 'ponder.targets.themePark',
    category: 'appearance',
    summaryKey: 'ponder.summaries.theme_park',
    hoverSelector: '[data-ponder="theme-park"]',
    relatedTargetIds: ['theme-settings', 'vis-playground', 'import-export-settings'],
    scenes: [target, colors, saving],
} satisfies PonderTargetDefinition;
