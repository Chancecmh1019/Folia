import type { PonderAnchorSource, PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/command/commandPalette.target.ts
// 命令視窗本身，作為一個可單獨思索的元件。
//
// 和播放頁那一章的分工：播放頁講「它在哪、怎麼叫出來」，這裡講「叫出來之後它怎麼用」。
// 三章對應它真正的三種用法 —— 挑一條命令執行、給一條命令帶引數、用 `:` 一個鍵跑完。
//
// 視窗畫成整屏居中的一塊，而不是嵌在播放頁裡：這裡講的是窗口裡面怎麼用，哪個頁面都一樣，
// 擺進某個頁面反而暗示它只屬於那一頁。畫的是沒有控制條時那種從上方落下、輸入行在頂的樣子；
// 控制條在螢幕上時它從控制條長出來、輸入行在底、結果倒排，那一種在 player-bar 和 player-page 兩處教程裡講。

const palette = {
    kind: 'synthetic',
    rect: { left: 0.5, top: 0.16, width: 0.52, height: 0.5, anchorX: 'center' },
    role: 'surface',
    surfaceKind: 'palette',
    labelKey: 'ponder.anchors.pages.commandPalette',
} satisfies PonderAnchorSource;

const anchors = {
    palette,
    /** 頂上那條輸入行。命令是搜出來的，不是翻出來的，所以一切都從這裡開始。 */
    input: {
        kind: 'relative', from: 'palette',
        rect: { left: 0.04, right: 0.04, top: 0.03, height: 0.16 },
        role: 'region', labelKey: 'ponder.anchors.commandPalette.input',
    },
    /** 輸入行下面的結果列表。 */
    results: {
        kind: 'relative', from: 'palette',
        rect: { left: 0.04, right: 0.04, top: 0.24, bottom: 0.04 },
        role: 'region', labelKey: 'ponder.anchors.commandPalette.results',
    },
    /** 結果裡的第一條，回車執行的就是它。 */
    firstResult: {
        kind: 'relative', from: 'palette',
        rect: { left: 0.04, right: 0.04, top: 0.26, height: 0.2 },
        role: 'region', labelKey: 'ponder.anchors.commandPalette.firstResult',
    },
} satisfies PonderSceneScript['anchors'];

/** 第一章：搜出來，回車執行。 */
const searchAndRun: PonderSceneScript = {
    id: 'command-palette-search',
    titleKey: 'ponder.scenes.commandPaletteSearch',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markInput', anchor: 'input', intensity: [0, 0.7], durationMs: 420, keyframe: true },
        {
            kind: 'caption', id: 'type',
            textKey: 'ponder.captions.commandPalette.type',
            pointTo: { anchor: 'input' }, durationMs: 5000, withPrevious: true,
        },
        { kind: 'pause', id: 'readType' },

        { kind: 'highlight', id: 'markFirst', anchor: 'firstResult', intensity: [0, 0.85], durationMs: 420, keyframe: true },
        { kind: 'keypress', id: 'enter', keys: ['↑', '↓', 'Enter'], at: { anchor: 'results', y: 1, offset: { y: 16 } }, durationMs: 1200, withPrevious: true },
        {
            kind: 'caption', id: 'run',
            textKey: 'ponder.captions.commandPalette.run',
            pointTo: { anchor: 'firstResult' }, durationMs: 4800, withPrevious: true,
        },
        { kind: 'pause', id: 'readRun' },
    ],
};

/** 第二章：需要引數的命令會變成一枚 pill，視窗留在原地繼續收引數。 */
const argumentMode: PonderSceneScript = {
    id: 'command-palette-argument',
    titleKey: 'ponder.scenes.commandPaletteArgument',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markInput', anchor: 'input', intensity: [0, 0.7], durationMs: 420, keyframe: true },
        { kind: 'keypress', id: 'space', keys: ['命令名', '空格'], at: { anchor: 'input', y: 1, offset: { y: 16 } }, durationMs: 1200, withPrevious: true },
        {
            kind: 'caption', id: 'pill',
            textKey: 'ponder.captions.commandPalette.pill',
            pointTo: { anchor: 'input' }, durationMs: 5600, withPrevious: true,
        },
        { kind: 'pause', id: 'readPill' },

        { kind: 'keypress', id: 'flagKeys', keys: ['--'], at: { anchor: 'results', y: 0, offset: { y: -14 } }, durationMs: 1000, keyframe: true },
        {
            kind: 'caption', id: 'flags',
            textKey: 'ponder.captions.commandPalette.flags',
            pointTo: { anchor: 'results' }, durationMs: 5400, withPrevious: true,
        },
        { kind: 'pause', id: 'readFlags' },
    ],
};

/**
 * 第三章：`:` 進執行模式，一個鍵跑完一條命令。
 *
 * `:` 是**視窗關著時**按的：它在 executeModeCommand 裡宣告成不帶修飾鍵的 openHotkey，
 * 而 useCommandPalette 會把這類裸鍵在焦點落在輸入框時全部讓路（isTextEntryTarget）。
 * 所以 keypress 不能落在輸入行上 —— 畫在那兒讀起來就是「在這個框裡打一個冒號」，
 * 而那樣做只會往查詢裡插一個冒號。
 */
const executeMode: PonderSceneScript = {
    id: 'command-palette-execute-mode',
    titleKey: 'ponder.scenes.commandPaletteExecuteMode',
    anchors,
    steps: [
        { kind: 'keypress', id: 'colon', keys: [':'], at: { anchor: 'palette', y: 0, offset: { y: -28 } }, durationMs: 1000, keyframe: true },
        { kind: 'highlight', id: 'markResults', anchor: 'results', intensity: [0, 0.6], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'enter',
            textKey: 'ponder.captions.commandPalette.executeEnter',
            pointTo: { anchor: 'input' }, durationMs: 5200, withPrevious: true,
        },
        { kind: 'pause', id: 'readEnter' },

        { kind: 'keypress', id: 'shortcutKeys', keys: ['r', 'v', 'o', 'h'], at: { anchor: 'results', y: 1, offset: { y: 16 } }, durationMs: 1400, keyframe: true },
        {
            kind: 'caption', id: 'keys',
            textKey: 'ponder.captions.commandPalette.executeKeys',
            pointTo: { anchor: 'results' }, durationMs: 5600, withPrevious: true,
        },
        { kind: 'pause', id: 'readKeys' },
    ],
};

export default {
    id: 'command-palette',
    titleKey: 'ponder.targets.commandPalette',
    category: 'basics',
    summaryKey: 'ponder.summaries.command_palette',
    // 視窗開著的時候才指得到它；關著時從別處的「本頁可單獨思索的元件」進來。
    hoverSelector: '[data-testid="command-palette-panel"]',
    relatedTargetIds: ['panel-slide'],
    scenes: [searchAndRun, argumentMode, executeMode],
} satisfies PonderTargetDefinition;
