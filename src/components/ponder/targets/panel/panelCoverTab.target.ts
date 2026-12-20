import { sidePanelTabRelatedIds, sidePanelTabScene } from './sidePanelShared';
import type { PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/panel/panelCoverTab.target.ts
// 控制面板裡的「封面」標籤頁。
//
// 一頁一個目標：指標停在哪一格上，講的就是那一頁。四頁各是一整套設定，
// 合成一章只會變成羅列名詞，而讀者手上正好停在其中一頁。

export default {
    id: 'panel-cover-tab',
    titleKey: 'ponder.targets.panelCoverTab',
    category: 'playback',
    summaryKey: 'ponder.summaries.panel_cover_tab',
    hoverSelector: '[data-ponder-panel-tab-button="cover"]',
    priority: 1,
    relatedTargetIds: sidePanelTabRelatedIds('panel-cover-tab'),
    scenes: [
        sidePanelTabScene('panel-cover-tab', 'ponder.scenes.sidePanelCoverTab', 'cover-tab', 'cover', ['ponder.captions.sidePanel.coverTab', 'ponder.captions.sidePanel.coverTabDetail'], 'credits'),
    ],
} satisfies PonderTargetDefinition;
