import { SIDE_PANEL_FM_ANCHORS, sidePanelTabRelatedIds, sidePanelTabScene } from './sidePanelShared';
import type { PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/panel/panelQueueTab.target.ts
// 控制面板裡的「佇列」標籤頁。
//
// 一頁一個目標：指標停在哪一格上，講的就是那一頁。四頁各是一整套設定，
// 合成一章只會變成羅列名詞，而讀者手上正好停在其中一頁。
//
// 第二章講這一格的另一副面孔：私人 FM 開啟時，同一格標籤整格換成電臺面板 ——
// 名字從「播放列表」變成「電臺」，而佇列本身就不在了。
// 「我的佇列呢」在這種時候是找不到答案的，因為電臺根本沒有佇列。

/** 第二章：私人 FM 開啟時，這一格是電臺而不是佇列。 */
const radio: PonderSceneScript = {
    id: 'panel-queue-tab-radio',
    titleKey: 'ponder.scenes.sidePanelQueueRadio',
    anchors: SIDE_PANEL_FM_ANCHORS,
    steps: [
        { kind: 'surfaceState', id: 'toRadio', anchor: 'panel', state: 'fm-tab', durationMs: 520, keyframe: true },
        {
            kind: 'caption', id: 'sameCell',
            textKey: 'ponder.captions.sidePanel.queueRadio',
            pointTo: { anchor: 'tabs' }, durationMs: 7000, withPrevious: true,
        },
        { kind: 'pause', id: 'readSameCell' },

        { kind: 'highlight', id: 'markMode', anchor: 'fmMode', intensity: [0, 0.95], durationMs: 440, keyframe: true },
        {
            kind: 'caption', id: 'mode',
            textKey: 'ponder.captions.sidePanel.queueRadioMode',
            pointTo: { anchor: 'fmMode' }, durationMs: 6200, withPrevious: true,
        },
        { kind: 'pause', id: 'readMode' },

        { kind: 'highlight', id: 'dimMode', anchor: 'fmMode', intensity: [0.95, 0], durationMs: 360, keyframe: true },
        { kind: 'highlight', id: 'markDiscard', anchor: 'fmDiscard', intensity: [0, 0.95], durationMs: 440, withPrevious: true },
        { kind: 'highlight', id: 'markLike', anchor: 'fmLike', intensity: [0, 0.95], durationMs: 440, withPrevious: true },
        {
            kind: 'caption', id: 'actions',
            textKey: 'ponder.captions.sidePanel.queueRadioActions',
            pointTo: { anchor: 'fmDiscard' }, durationMs: 6800, withPrevious: true,
        },
        { kind: 'pause', id: 'readActions' },
    ],
};

export default {
    id: 'panel-queue-tab',
    titleKey: 'ponder.targets.panelQueueTab',
    category: 'playback',
    summaryKey: 'ponder.summaries.panel_queue_tab',
    hoverSelector: '[data-ponder-panel-tab-button="queue"]',
    priority: 1,
    relatedTargetIds: sidePanelTabRelatedIds('panel-queue-tab'),
    scenes: [
        sidePanelTabScene('panel-queue-tab', 'ponder.scenes.sidePanelQueueTab', 'queue-tab', 'queue', ['ponder.captions.sidePanel.queueTab', 'ponder.captions.sidePanel.queueTabDetail']),
        radio,
    ],
} satisfies PonderTargetDefinition;
