import { LATTICE_STYLE_GEOMETRY as G } from '../../surfaces/settings/appearanceSettings.geometry';
import type { PonderAnchorSource, PonderRelativeRect, PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/settings/latticeStyleSettings.target.ts
// 設定 · 播放頁 · 視圖裡管拼貼牆外觀的那幾行 —— Lattice 那面海報牆（以及 bravais 資料庫牆）長什麼樣。
//
// 這一組是全設定裡層層巢狀最深的一處：疊色關著時下面什麼都沒有，開了才有強度和
// 「自定義顏色」，再開自定義顏色才有取色器。不演一遍的話，看到的只是兩個開關，
// 而「疊色強度在哪調」這個問題永遠問不出答案。

const panel = {
    kind: 'synthetic',
    rect: { left: 0.5, top: 0.12, width: 0.44, height: 0.54, anchorX: 'center' },
    role: 'surface',
    surfaceKind: 'lattice-style-settings',
    labelKey: 'ponder.anchors.latticeStyle.panel',
} satisfies PonderAnchorSource;

const region = (rect: PonderRelativeRect, labelKey: string): PonderAnchorSource => (
    { kind: 'relative', from: 'panel', rect, role: 'region', labelKey }
);

const anchors = {
    panel,
    vignette: region(G.vignette, 'ponder.anchors.latticeStyle.vignette'),
    tint: region(G.tint, 'ponder.anchors.latticeStyle.tint'),
    customColor: region(G.customColor, 'ponder.anchors.latticeStyle.customColor'),
    picker: region(G.picker, 'ponder.anchors.latticeStyle.picker'),
    intensity: region(G.intensity, 'ponder.anchors.latticeStyle.intensity'),
} satisfies Record<string, PonderAnchorSource>;

/** 第一章：暗角，以及開啟疊色之後長出來的強度。 */
const tintBasics: PonderSceneScript = {
    id: 'lattice-style-tint',
    titleKey: 'ponder.scenes.latticeStyleTint',
    action: {
        kind: 'openSettings',
        anchorId: 'latticeSettings',
        labelKey: 'ponder.actions.openLatticeSettings',
    },
    anchors,
    steps: [
        { kind: 'highlight', id: 'markVignette', anchor: 'vignette', intensity: [0, 0.85], durationMs: 440, keyframe: true },
        {
            kind: 'caption', id: 'vignette',
            textKey: 'ponder.captions.gridStyle.latticeVignette',
            pointTo: { anchor: 'vignette' }, durationMs: 5400, withPrevious: true,
        },
        { kind: 'pause', id: 'readVignette' },

        { kind: 'highlight', id: 'dimVignette', anchor: 'vignette', intensity: [0.85, 0], durationMs: 400, keyframe: true },
        { kind: 'highlight', id: 'markTint', anchor: 'tint', intensity: [0, 0.85], durationMs: 440, withPrevious: true },
        {
            kind: 'caption', id: 'tint',
            textKey: 'ponder.captions.gridStyle.latticeTint',
            pointTo: { anchor: 'tint' }, durationMs: 6000, withPrevious: true,
        },
        { kind: 'pause', id: 'readTint' },

        { kind: 'cursor', id: 'turnOnTint', to: { anchor: 'tint', x: 0.93 }, press: 'tap', durationMs: 620, keyframe: true },
        { kind: 'highlight', id: 'dimTint', anchor: 'tint', intensity: [0.85, 0], durationMs: 400, withPrevious: true },
        { kind: 'surfaceState', id: 'tintOpens', anchor: 'panel', state: 'tint-on', transition: 'slide-up', durationMs: 480 },
        {
            kind: 'caption', id: 'intensity',
            textKey: 'ponder.captions.gridStyle.latticeIntensity',
            pointTo: { anchor: 'intensity' }, durationMs: 6000, withPrevious: true,
        },
        { kind: 'pause', id: 'readIntensity' },
    ],
};

/** 第二章：再往裡一層 —— 固定顏色和取色器。 */
const customColor: PonderSceneScript = {
    id: 'lattice-style-custom-color',
    titleKey: 'ponder.scenes.latticeStyleCustomColor',
    anchors,
    steps: [
        { kind: 'surfaceState', id: 'tintOpens', anchor: 'panel', state: 'tint-on', durationMs: 420, keyframe: true },
        { kind: 'highlight', id: 'markCustom', anchor: 'customColor', intensity: [0, 0.85], durationMs: 440, withPrevious: true },
        {
            kind: 'caption', id: 'custom',
            textKey: 'ponder.captions.gridStyle.latticeCustomColor',
            pointTo: { anchor: 'customColor' }, durationMs: 6200, withPrevious: true,
        },
        { kind: 'pause', id: 'readCustom' },

        { kind: 'cursor', id: 'turnOnCustom', to: { anchor: 'customColor', x: 0.93 }, press: 'tap', durationMs: 620, keyframe: true },
        { kind: 'highlight', id: 'dimCustom', anchor: 'customColor', intensity: [0.85, 0], durationMs: 400, withPrevious: true },
        { kind: 'surfaceState', id: 'pickerOpens', anchor: 'panel', state: 'custom-color-on', transition: 'slide-up', durationMs: 480 },
        {
            kind: 'caption', id: 'picker',
            textKey: 'ponder.captions.gridStyle.latticePicker',
            pointTo: { anchor: 'picker' }, durationMs: 5800, withPrevious: true,
        },
        { kind: 'pause', id: 'readPicker' },
    ],
};

export default {
    id: 'lattice-style-settings',
    titleKey: 'ponder.targets.latticeStyleSettings',
    category: 'appearance',
    summaryKey: 'ponder.summaries.lattice_style_settings',
    hoverSelector: '[data-settings-row="latticeSettings"]',
    relatedTargetIds: ['lattice-page', 'grid3d-card-style', 'grid-view-card-settings'],
    scenes: [tintBasics, customColor],
} satisfies PonderTargetDefinition;
