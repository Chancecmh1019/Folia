import { GRID_HOTKEY_GEOMETRY as G } from '../../surfaces/settings/playbackSettings.geometry';
import { settingsPanel, settingsRegion } from './settingsSectionShared';
import type { PonderAnchorSource, PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/settings/gridPaletteHotkey.target.ts
// 設定 · 快捷操作 · 海報牆裡的「海報牆上用 S 鍵開啟命令視窗」。
//
// 只是一行開關，但它決定的是同一個鍵在網格頁上做哪件事 —— 而這件事螢幕上
// 沒有任何提示。預設關著：網格頁上任何單字元都進篩選框，S 也不例外。

const anchors = {
    panel: settingsPanel('grid-hotkey-settings', 'ponder.anchors.gridHotkey.panel', { top: 0.3, width: 0.44, height: 0.25 }),
    toggle: settingsRegion(G.toggle, 'ponder.anchors.gridHotkey.toggle'),
} satisfies Record<string, PonderAnchorSource>;

const whoOwnsS: PonderSceneScript = {
    id: 'grid-palette-hotkey-owner',
    titleKey: 'ponder.scenes.gridPaletteHotkeyOwner',
    action: {
        kind: 'openSettings',
        anchorId: 'gridPaletteHotkey',
        labelKey: 'ponder.actions.openGridPaletteHotkey',
    },
    anchors,
    steps: [
        { kind: 'keypress', id: 'typeS', keys: ['S'], at: { anchor: 'panel', y: 0, offset: { y: -24 } }, durationMs: 1000, keyframe: true },
        { kind: 'highlight', id: 'markToggle', anchor: 'toggle', intensity: [0, 0.8], durationMs: 460, withPrevious: true },
        {
            kind: 'caption', id: 'off',
            textKey: 'ponder.captions.gridHotkey.off',
            pointTo: { anchor: 'toggle' }, durationMs: 6600, withPrevious: true,
        },
        { kind: 'pause', id: 'readOff' },

        { kind: 'cursor', id: 'turnOn', to: { anchor: 'toggle', x: 0.93 }, press: 'tap', durationMs: 620, keyframe: true },
        { kind: 'surfaceState', id: 'switchOn', anchor: 'panel', state: 'hotkey-on', durationMs: 440 },
        {
            kind: 'caption', id: 'on',
            textKey: 'ponder.captions.gridHotkey.on',
            pointTo: { anchor: 'toggle' }, durationMs: 6400, withPrevious: true,
        },
        { kind: 'pause', id: 'readOn' },
    ],
};

export default {
    id: 'grid-palette-hotkey',
    titleKey: 'ponder.targets.gridPaletteHotkey',
    category: 'browsing',
    summaryKey: 'ponder.summaries.grid_palette_hotkey',
    hoverSelector: '[data-settings-row="gridPaletteHotkey"]',
    relatedTargetIds: ['grid-page', 'command-palette'],
    scenes: [whoOwnsS],
} satisfies PonderTargetDefinition;
