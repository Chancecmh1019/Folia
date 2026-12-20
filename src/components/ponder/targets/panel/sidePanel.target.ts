import { SIDE_PANEL_ANCHORS } from './sidePanelShared';
import type { PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/panel/sidePanel.target.ts
// 右側展開的控制面板，整塊。
//
// 和 panel-slide 的分工：那個目標講的是「那顆按鈕還能往左滑」，這裡講的是「按鈕按開之後
// 這塊面板是怎麼搭的」。兩件事的入口是同一顆按鈕，但學的是不同的東西。
//
// 這個目標只回答結構問題：面板分幾段、怎麼換頁。封面下面那一行按鈕和幾個標籤頁各有
// 自己的目標 —— 懸停在哪兒就講哪兒，不必先看完整塊面板的六章才輪到您要問的那一頁。
//
// 幾何來自 sidePanel.geometry，和 sidePanel.surface.tsx 畫的是同一組數。

const anchors = SIDE_PANEL_ANCHORS;

/** 第一章：面板從上到下是這首歌、當前這一頁的內容、最底下一排標籤。 */
const structure: PonderSceneScript = {
    id: 'side-panel-structure',
    titleKey: 'ponder.scenes.sidePanelStructure',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markCover', anchor: 'cover', intensity: [0, 0.6], durationMs: 420, keyframe: true },
        {
            kind: 'caption', id: 'cover',
            textKey: 'ponder.captions.sidePanel.cover',
            pointTo: { anchor: 'cover' }, durationMs: 5200, withPrevious: true,
        },
        { kind: 'pause', id: 'readCover' },

        { kind: 'highlight', id: 'dimCover', anchor: 'cover', intensity: [0.6, 0], durationMs: 400, keyframe: true },
        { kind: 'highlight', id: 'markTabs', anchor: 'tabs', intensity: [0, 0.85], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'tabs',
            textKey: 'ponder.captions.sidePanel.tabs',
            pointTo: { anchor: 'tabs' }, durationMs: 5800, withPrevious: true,
        },
        { kind: 'pause', id: 'readTabs' },

        // 換到控制頁：頂上那首歌收成一行，中間才有這一頁的內容。
        { kind: 'highlight', id: 'dimTabs', anchor: 'tabs', intensity: [0.85, 0], durationMs: 400, keyframe: true },
        { kind: 'surfaceState', id: 'toControls', anchor: 'panel', state: 'controls-tab', durationMs: 460, withPrevious: true },
        { kind: 'highlight', id: 'markHeader', anchor: 'header', intensity: [0, 0.7], durationMs: 420 },
        { kind: 'highlight', id: 'markBody', anchor: 'body', intensity: [0, 0.5], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'body',
            textKey: 'ponder.captions.sidePanel.body',
            pointTo: { anchor: 'body' }, durationMs: 6400, withPrevious: true,
        },
        { kind: 'pause', id: 'readBody' },
    ],
};

/** 第二章：Tab 鍵在標籤頁之間迴圈，不必去點那一排小格子。從封面頁往後一格是來源那一頁。 */
const cycleTabs: PonderSceneScript = {
    id: 'side-panel-tabs',
    titleKey: 'ponder.scenes.sidePanelTabs',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markTabs', anchor: 'tabs', intensity: [0, 0.8], durationMs: 420, keyframe: true },
        { kind: 'keypress', id: 'tabKey', keys: ['Tab'], at: { anchor: 'tabs', y: 0, offset: { y: -16 } }, durationMs: 900, withPrevious: true },
        { kind: 'surfaceState', id: 'toSource', anchor: 'panel', state: 'source-tab', durationMs: 460 },
        {
            kind: 'caption', id: 'cycle',
            textKey: 'ponder.captions.sidePanel.cycle',
            pointTo: { anchor: 'tabs' }, durationMs: 5600, withPrevious: true,
        },
        { kind: 'pause', id: 'readCycle' },

        { kind: 'keypress', id: 'shiftTabKey', keys: ['Shift Tab'], at: { anchor: 'tabs', y: 0, offset: { y: -16 } }, durationMs: 1000, keyframe: true },
        { kind: 'surfaceState', id: 'backToCover', anchor: 'panel', state: 'cover-tab', durationMs: 460 },
        {
            kind: 'caption', id: 'reverse',
            textKey: 'ponder.captions.sidePanel.cycleReverse',
            pointTo: { anchor: 'tabs' }, durationMs: 5400, withPrevious: true,
        },
        { kind: 'pause', id: 'readReverse' },
    ],
};

export default {
    id: 'side-panel',
    titleKey: 'ponder.targets.sidePanel',
    category: 'playback',
    summaryKey: 'ponder.summaries.side_panel',
    hoverSelector: '[data-testid="unified-panel-surface"]',
    relatedTargetIds: [
        'panel-cover-actions',
        'panel-cover-tab',
        'panel-source-tab',
        'panel-controls-tab',
        'panel-queue-tab',
        'panel-account-tab',
        'panel-slide',
    ],
    scenes: [structure, cycleTabs],
} satisfies PonderTargetDefinition;
