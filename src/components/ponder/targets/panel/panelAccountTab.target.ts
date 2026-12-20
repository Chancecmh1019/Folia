import { sidePanelTabRelatedIds, sidePanelTabScene } from './sidePanelShared';
import type { PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/panel/panelAccountTab.target.ts
// 控制面板裡的「賬號」標籤頁。
//
// 一頁一個目標：指標停在哪一格上，講的就是那一頁。四頁各是一整套設定，
// 合成一章只會變成羅列名詞，而讀者手上正好停在其中一頁。

export default {
    id: 'panel-account-tab',
    titleKey: 'ponder.targets.panelAccountTab',
    category: 'playback',
    summaryKey: 'ponder.summaries.panel_account_tab',
    hoverSelector: '[data-ponder-panel-tab-button="account"]',
    priority: 1,
    relatedTargetIds: [...sidePanelTabRelatedIds('panel-account-tab'), 'sign-in'],
    scenes: [
        sidePanelTabScene('panel-account-tab', 'ponder.scenes.sidePanelAccountTab', 'account-tab', 'account', ['ponder.captions.sidePanel.accountTab', 'ponder.captions.sidePanel.accountTabDetail']),
    ],
} satisfies PonderTargetDefinition;
