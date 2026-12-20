import { SIDE_PANEL_COVER_ANCHORS } from './sidePanelShared';
import type { PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/panel/panelCoverActions.target.ts
// 控制面板封面頁上，歌名下面那一行按鈕。
//
// 這一行一直在，不用懸停，但五件事彼此沒有關係：喜歡、加入歌單、回到這份佇列的來處，
// 以及右端回到首頁、開啟設定。其中兩件時有時無（來源不支援歌單；佇列不來自某張歌單），
// 一句「這首歌的操作」既漏掉了右端那兩條離開面板的路，也講不出它們為什麼有時不在。
//
// 單獨成一個目標而不是並進 side-panel：使用者是指著封面問「這下面是什麼」的，
// 而不是想從頭看一遍面板結構。

const anchors = SIDE_PANEL_COVER_ANCHORS;

/** 第一章：這一行在哪，以及左邊三件 —— 對這首歌做的事。 */
const songActions: PonderSceneScript = {
    id: 'panel-cover-actions-reveal',
    titleKey: 'ponder.scenes.panelCoverActionsReveal',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markRow', anchor: 'coverActions', intensity: [0, 0.6], durationMs: 420, keyframe: true },
        {
            kind: 'caption', id: 'appear',
            textKey: 'ponder.captions.panelCoverActions.appear',
            pointTo: { anchor: 'coverActions' }, durationMs: 5800, withPrevious: true,
        },
        { kind: 'pause', id: 'readAppear' },

        { kind: 'highlight', id: 'dimRow', anchor: 'coverActions', intensity: [0.6, 0], durationMs: 400, keyframe: true },
        { kind: 'highlight', id: 'markLike', anchor: 'coverLike', intensity: [0, 0.9], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'like',
            textKey: 'ponder.captions.panelCoverActions.like',
            pointTo: { anchor: 'coverLike' }, durationMs: 5200, withPrevious: true,
        },
        { kind: 'pause', id: 'readLike' },

        { kind: 'highlight', id: 'dimLike', anchor: 'coverLike', intensity: [0.9, 0], durationMs: 400, keyframe: true },
        { kind: 'highlight', id: 'markPlaylist', anchor: 'coverPlaylist', intensity: [0, 0.9], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'playlist',
            textKey: 'ponder.captions.panelCoverActions.addToPlaylist',
            pointTo: { anchor: 'coverPlaylist' }, durationMs: 5600, withPrevious: true,
        },
        { kind: 'pause', id: 'readPlaylist' },

        { kind: 'highlight', id: 'dimPlaylist', anchor: 'coverPlaylist', intensity: [0.9, 0], durationMs: 400, keyframe: true },
        { kind: 'highlight', id: 'markSource', anchor: 'coverSource', intensity: [0, 0.9], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'playingFrom',
            textKey: 'ponder.captions.panelCoverActions.playingFrom',
            pointTo: { anchor: 'coverSource' }, durationMs: 6000, withPrevious: true,
        },
        { kind: 'pause', id: 'readPlayingFrom' },
    ],
};

/** 第二章：右端那兩顆 —— 離開面板的兩條路。 */
const rightEnd: PonderSceneScript = {
    id: 'panel-cover-actions-right',
    titleKey: 'ponder.scenes.panelCoverActionsRight',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markHome', anchor: 'coverHome', intensity: [0, 0.9], durationMs: 420, keyframe: true },
        {
            kind: 'caption', id: 'home',
            textKey: 'ponder.captions.panelCoverActions.home',
            pointTo: { anchor: 'coverHome' }, durationMs: 5200, withPrevious: true,
        },
        { kind: 'pause', id: 'readHome' },

        { kind: 'highlight', id: 'dimHome', anchor: 'coverHome', intensity: [0.9, 0], durationMs: 400, keyframe: true },
        { kind: 'highlight', id: 'markSettings', anchor: 'coverSettings', intensity: [0, 0.9], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'settings',
            textKey: 'ponder.captions.panelCoverActions.settings',
            pointTo: { anchor: 'coverSettings' }, durationMs: 5400, withPrevious: true,
        },
        { kind: 'pause', id: 'readSettings' },
    ],
};

export default {
    id: 'panel-cover-actions',
    titleKey: 'ponder.targets.panelCoverActions',
    category: 'playback',
    summaryKey: 'ponder.summaries.panel_cover_actions',
    hoverSelector: '[data-ponder-panel-artwork]',
    // 封面整塊都在面板選擇器裡，深度相同的情況不會出現；priority 用來保證巢狀關係穩定。
    priority: 1,
    relatedTargetIds: ['side-panel', 'panel-cover-tab'],
    scenes: [songActions, rightEnd],
} satisfies PonderTargetDefinition;
