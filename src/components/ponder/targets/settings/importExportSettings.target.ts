import { IMPORT_EXPORT_GEOMETRY as G } from '../../surfaces/settings/importExport.geometry';
import { settingsPanel, settingsRegion } from './settingsSectionShared';
import type { PonderAnchorSource, PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/settings/importExportSettings.target.ts
// 設定 · 儲存與備份裡的「備份與匯入」。
//
// 名字最容易讓人想歪：它導的只有 buildVisualSettingsConfig 那一套 —— 配色主題、
// 歌詞動畫與各渲染器的調參、字幕與字型、背景、曲目卡片（以及 bravais 牆的集合疊頁邊、資訊條材質與牆後畫面的幾個開關）。歌單、本地曲庫、播放設定、
// 快捷鍵、賬號一樣都不在裡面。當成整機備份用，出事時才發現只恢復回來一套配色。
//
// 另一半是匯入：它不照單全收，先彈一個逐項對照框（ImportConfirmDialog），按組列出
// 「原值 → 新值」逐條勾。其中一截是配置里根本沒提、卻會被連帶改掉的衍生改動 ——
// 接受別人的配色會把「偏好自定義主題」頂掉，接受一個系統字型會把您上傳的字型檔案刪掉。

const anchors = {
    panel: settingsPanel('import-export-settings', 'ponder.anchors.importExport.panel', { top: 0.2, width: 0.46, height: 0.5 }),
    copy: settingsRegion(G.copy, 'ponder.anchors.importExport.copy'),
    themeChips: settingsRegion(G.themeChips, 'ponder.anchors.importExport.themeChips'),
    textarea: settingsRegion(G.textarea, 'ponder.anchors.importExport.textarea'),
    exportButtons: settingsRegion(G.exportButtons, 'ponder.anchors.importExport.exportButtons'),
    importButton: settingsRegion(G.importButton, 'ponder.anchors.importExport.importButton'),
    dialog: settingsRegion(G.dialog, 'ponder.anchors.importExport.dialog'),
    dialogGroups: { kind: 'relative', from: 'dialog', rect: G.dialogGroups, role: 'region', labelKey: 'ponder.anchors.importExport.dialogGroups' },
    dialogDerived: { kind: 'relative', from: 'dialog', rect: G.dialogDerived, role: 'region', labelKey: 'ponder.anchors.importExport.dialogDerived' },
} satisfies Record<string, PonderAnchorSource>;

/** 第一章：它到底備份了什麼 —— 以及沒有備份什麼。 */
const whatItCarries: PonderSceneScript = {
    id: 'import-export-scope',
    titleKey: 'ponder.scenes.importExportScope',
    action: {
        kind: 'openSettings',
        anchorId: 'importExportTitle',
        labelKey: 'ponder.actions.openImportExport',
    },
    anchors,
    steps: [
        { kind: 'highlight', id: 'markCopy', anchor: 'copy', intensity: [0, 0.8], durationMs: 460, keyframe: true },
        {
            kind: 'caption', id: 'scope',
            textKey: 'ponder.captions.importExport.scope',
            pointTo: { anchor: 'copy' }, durationMs: 7400, withPrevious: true,
        },
        { kind: 'pause', id: 'readScope' },

        {
            kind: 'caption', id: 'notBackup',
            textKey: 'ponder.captions.importExport.notBackup',
            pointTo: { anchor: 'panel' }, durationMs: 7000, keyframe: true,
        },
        { kind: 'pause', id: 'readNotBackup' },
    ],
};

/** 第二章：匯出的形狀 —— 先選帶哪個主題，按鈕把短碼複製進剪貼簿。 */
const exporting: PonderSceneScript = {
    id: 'import-export-export',
    titleKey: 'ponder.scenes.importExportExport',
    anchors,
    steps: [
        { kind: 'highlight', id: 'dimCopy', anchor: 'copy', intensity: [0.8, 0], durationMs: 300, keyframe: true },
        { kind: 'highlight', id: 'markChips', anchor: 'themeChips', intensity: [0, 0.9], durationMs: 440, withPrevious: true },
        {
            kind: 'caption', id: 'themeChoice',
            textKey: 'ponder.captions.importExport.themeChoice',
            pointTo: { anchor: 'themeChips' }, durationMs: 6800, withPrevious: true,
        },
        { kind: 'pause', id: 'readThemeChoice' },

        { kind: 'highlight', id: 'dimChips', anchor: 'themeChips', intensity: [0.9, 0], durationMs: 380, keyframe: true },
        { kind: 'cursor', id: 'pressExport', to: { anchor: 'exportButtons', x: 0.25 }, press: 'tap', durationMs: 640, withPrevious: true },
        { kind: 'highlight', id: 'markButtons', anchor: 'exportButtons', intensity: [0, 0.9], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'clipboard',
            textKey: 'ponder.captions.importExport.clipboard',
            pointTo: { anchor: 'exportButtons' }, durationMs: 6600, withPrevious: true,
        },
        { kind: 'pause', id: 'readClipboard' },

        { kind: 'highlight', id: 'dimButtons', anchor: 'exportButtons', intensity: [0.9, 0], durationMs: 360, keyframe: true },
        { kind: 'highlight', id: 'markTextarea', anchor: 'textarea', intensity: [0, 0.85], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'paste',
            textKey: 'ponder.captions.importExport.paste',
            pointTo: { anchor: 'textarea' }, durationMs: 5800, withPrevious: true,
        },
        { kind: 'pause', id: 'readPaste' },
    ],
};

/** 第三章：匯入不是照單全收 —— 逐項對照框，以及勾不掉的那幾條。 */
const confirming: PonderSceneScript = {
    id: 'import-export-confirm',
    titleKey: 'ponder.scenes.importExportConfirm',
    anchors,
    steps: [
        { kind: 'cursor', id: 'pressImport', to: { anchor: 'importButton' }, press: 'tap', durationMs: 660, keyframe: true },
        { kind: 'surfaceState', id: 'dialogOpens', anchor: 'panel', state: 'import-plan', transition: 'zoom', durationMs: 560 },
        {
            kind: 'caption', id: 'plan',
            textKey: 'ponder.captions.importExport.plan',
            pointTo: { anchor: 'dialogGroups' }, durationMs: 7200, withPrevious: true,
        },
        { kind: 'pause', id: 'readPlan' },

        { kind: 'highlight', id: 'markDerived', anchor: 'dialogDerived', intensity: [0, 0.95], durationMs: 460, keyframe: true },
        {
            kind: 'caption', id: 'derived',
            textKey: 'ponder.captions.importExport.derived',
            pointTo: { anchor: 'dialogDerived' }, durationMs: 7600, withPrevious: true,
        },
        { kind: 'pause', id: 'readDerived' },
    ],
};

export default {
    id: 'import-export-settings',
    titleKey: 'ponder.targets.importExportSettings',
    category: 'appearance',
    summaryKey: 'ponder.summaries.import_export_settings',
    hoverSelector: '[data-settings-anchor="importExportTitle"]',
    relatedTargetIds: ['theme-settings', 'lyrics-animation-settings'],
    scenes: [whatItCarries, exporting, confirming],
} satisfies PonderTargetDefinition;
