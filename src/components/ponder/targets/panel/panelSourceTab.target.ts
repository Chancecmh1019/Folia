import { SIDE_PANEL_SOURCE_ANCHORS, sidePanelTabCenterX, sidePanelTabRelatedIds } from './sidePanelShared';
import type { PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/panel/panelSourceTab.target.ts
// 控制面板裡跟著來源走的那一格：本地 / Navidrome / 線上歌詞。
//
// 三者共用一個目標，因為在真實介面裡它們**就是同一格** —— 同一個位置、同一套內容骨架
// （歌詞、時間軸偏移、兩顆按鈕、音訊增益、來歷），只是當前這首歌來自哪兒決定了顯示哪一個。
// 拆成三個目標的話，使用者永遠只會遇到其中一個，另外兩個是死的。
//
// 這一格最不直觀的地方是它時有時無：當前這首來自 Stage 或者沒有來源資訊時，
// 標籤排就只有四格，於是「我記得這裡有一頁」會變成找不到。
//
// 「匯入 / 匯出歌詞」那顆按鈕也在這裡講：它和「匹配歌詞」挨在一起，拆成單獨的目標，
// 懸停在它上面的人得到的會是一個只講一顆按鈕、卻看不見左右鄰居的教程。

const anchors = SIDE_PANEL_SOURCE_ANCHORS;

const pickSourceTab = (id: string) => ([
    { kind: 'cursor' as const, id, to: { anchor: 'tabs', x: sidePanelTabCenterX('source') }, press: 'tap' as const, durationMs: 660, keyframe: true },
    { kind: 'surfaceState' as const, id: `${id}Open`, anchor: 'panel', state: 'source-tab', durationMs: 500 },
]);

/** 第一章：這一格什麼時候在，以及它最上面那塊。 */
const whenItExists: PonderSceneScript = {
    id: 'panel-source-tab-where',
    titleKey: 'ponder.scenes.panelSourceTabWhere',
    anchors,
    steps: [
        ...pickSourceTab('pickTab'),
        {
            kind: 'caption', id: 'conditional',
            textKey: 'ponder.captions.sidePanel.sourceTab',
            pointTo: { anchor: 'tabs' }, durationMs: 5800, withPrevious: true,
        },
        { kind: 'pause', id: 'readConditional' },

        { kind: 'highlight', id: 'markInfo', anchor: 'sourceInfo', intensity: [0, 0.8], durationMs: 420, keyframe: true },
        {
            kind: 'caption', id: 'info',
            textKey: 'ponder.captions.sidePanel.sourceInfo',
            pointTo: { anchor: 'sourceInfo' }, durationMs: 5600, withPrevious: true,
        },
        { kind: 'pause', id: 'readInfo' },
    ],
};

/** 第二章：歌詞從哪來、時間軸偏移、音訊增益，按它們在頁面上的次序。 */
const contents: PonderSceneScript = {
    id: 'panel-source-tab-contents',
    titleKey: 'ponder.scenes.panelSourceTabContents',
    anchors,
    steps: [
        { kind: 'surfaceState', id: 'openTab', anchor: 'panel', state: 'source-tab', durationMs: 420, keyframe: true },
        { kind: 'highlight', id: 'markLyrics', anchor: 'sourceLyrics', intensity: [0, 0.85], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'lyrics',
            textKey: 'ponder.captions.sidePanel.sourceLyrics',
            pointTo: { anchor: 'sourceLyrics' }, durationMs: 6000, withPrevious: true,
        },
        { kind: 'pause', id: 'readLyrics' },

        // 幾塊捱得近，上一塊不熄掉就會連成一片，看不出此刻在講哪一塊。
        { kind: 'highlight', id: 'dimLyrics', anchor: 'sourceLyrics', intensity: [0.85, 0], durationMs: 400, keyframe: true },
        { kind: 'highlight', id: 'markOffset', anchor: 'sourceOffset', intensity: [0, 0.9], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'offset',
            textKey: 'ponder.captions.sidePanel.sourceOffset',
            pointTo: { anchor: 'sourceOffset' }, durationMs: 6000, withPrevious: true,
        },
        { kind: 'pause', id: 'readOffset' },

        { kind: 'highlight', id: 'dimOffset', anchor: 'sourceOffset', intensity: [0.9, 0], durationMs: 400, keyframe: true },
        { kind: 'highlight', id: 'markGain', anchor: 'sourceGain', intensity: [0, 0.85], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'gain',
            textKey: 'ponder.captions.sidePanel.sourceGain',
            pointTo: { anchor: 'sourceGain' }, durationMs: 6000, withPrevious: true,
        },
        { kind: 'pause', id: 'readGain' },
    ],
};

/**
 * 第三章：「匯入 / 匯出歌詞」那顆按鈕。
 *
 * 匯入和匯出合在一顆按鈕、一扇窗口裡，所以這一章要講清按下去之後窗口裡有什麼：
 * 匯入接受哪些檔案（包括 Folia 自己匯出的 .fia），匯出這一首的兩種格式怎麼取捨，
 * 以及批次匯出不在這裡做完，而是交給命令面板裡那一頁。
 */
const lyricFile: PonderSceneScript = {
    id: 'panel-source-tab-export',
    titleKey: 'ponder.scenes.panelSourceTabExport',
    anchors,
    steps: [
        { kind: 'surfaceState', id: 'openTab', anchor: 'panel', state: 'source-tab', durationMs: 420, keyframe: true },
        { kind: 'highlight', id: 'markFile', anchor: 'sourceLyricsFile', intensity: [0, 0.9], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'fileIcon',
            textKey: 'ponder.captions.sidePanel.sourceLyricsFile',
            pointTo: { anchor: 'sourceLyricsFile' }, durationMs: 5200, withPrevious: true,
        },
        { kind: 'pause', id: 'readFileIcon' },

        { kind: 'cursor', id: 'pressFile', to: { anchor: 'sourceLyricsFile' }, press: 'tap', durationMs: 620, keyframe: true },
        { kind: 'highlight', id: 'dimFile', anchor: 'sourceLyricsFile', intensity: [0.9, 0], durationMs: 360, withPrevious: true },
        { kind: 'surfaceState', id: 'openDialog', anchor: 'panel', state: 'source-tab-file-dialog', transition: 'slide-up', durationMs: 460 },
        { kind: 'highlight', id: 'markDialog', anchor: 'sourceFileDialog', intensity: [0, 0.8], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'formats',
            textKey: 'ponder.captions.sidePanel.sourceExportFormats',
            pointTo: { anchor: 'sourceFileDialog' }, durationMs: 7600, withPrevious: true,
        },
        { kind: 'pause', id: 'readFormats' },

        {
            kind: 'caption', id: 'batch',
            textKey: 'ponder.captions.sidePanel.sourceExportBatch',
            pointTo: { anchor: 'sourceFileDialog' }, durationMs: 6400, keyframe: true,
        },
        { kind: 'pause', id: 'readBatch' },
    ],
};

export default {
    id: 'panel-source-tab',
    titleKey: 'ponder.targets.panelSourceTab',
    category: 'playback',
    summaryKey: 'ponder.summaries.panel_source_tab',
    // 三種來源佔的是同一格，選擇器也就寫成一組：誰在場就命中誰。
    // The lyric file button and its dialog belong here too: the dialog is portalled to <body>, so
    // without its own selector hovering inside it would resolve to no target at all.
    hoverSelector: '[data-ponder-panel-tab-button="local"], [data-ponder-panel-tab-button="navi"], [data-ponder-panel-tab-button="onlineLyrics"], [data-ponder-panel-source-lyrics-file], [data-ponder="lyric-file-dialog"]',
    priority: 1,
    relatedTargetIds: [...sidePanelTabRelatedIds('panel-source-tab'), 'lyric-match', 'lyric-export'],
    scenes: [whenItExists, contents, lyricFile],
} satisfies PonderTargetDefinition;
