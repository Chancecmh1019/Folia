import {
    SCRATCHPAD_CANVAS as C,
    SCRATCHPAD_CARD as K,
    SCRATCHPAD_DRAG,
    SCRATCHPAD_DRAWER as D,
    SCRATCHPAD_GEOMETRY as G,
    SCRATCHPAD_HOVER_ROW,
    scratchpadCanvasHeaderRect,
    scratchpadCanvasSlotRect,
    scratchpadGroupActionsRect,
    scratchpadGroupHeaderRect,
    scratchpadRowActionsRect,
    scratchpadRowRect,
} from '../../surfaces/library/scratchpad.geometry';
import type { PonderAnchorSource, PonderRelativeRect, PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/library/scratchpad.target.ts
// 速記簿：從左緣滑出來的歌曲暫存區。
//
// 單獨成目標的理由：入口全藏在懸停後面（磁貼、曲目行、搜尋結果右上角的那顆只在指標停著時出現），
// 標籤平時只是左緣一個小而半透明的記號，指標移到左緣上部才展開；放進去的歌不進播放佇列，處理過也不會自己消失；
// 分組按的是來源而不是出處，因為一個歌單隻收一個來源的歌；展開整頁裡的拖動只在組內、鬆手吸附。
// 這些在畫面上都看不出來。
//
// 幾何來自 scratchpad.geometry，和 scratchpad.surface.tsx 畫的是同一組數。

const page = {
    kind: 'synthetic',
    // aspect 是 900 ÷ 1440：畫的是一整頁，抽屜和畫布按它們在頁面裡的真實比例蓋在上面。
    rect: { left: 0.5, top: 0.09, width: 0.6, height: 0.6, aspect: 0.625, anchorX: 'center' },
    role: 'surface',
    surfaceKind: 'scratchpad',
    labelKey: 'ponder.anchors.scratchpad.page',
} satisfies PonderAnchorSource;

const region = (from: string, rect: PonderRelativeRect, labelKey: string): PonderAnchorSource => (
    { kind: 'relative', from, rect, role: 'region', labelKey }
);

const { group: hoverGroup, row: hoverRow } = SCRATCHPAD_HOVER_ROW;

const anchors = {
    page,
    handle: region('page', G.handle, 'ponder.anchors.scratchpad.handle'),
    card: region('page', G.card, 'ponder.anchors.scratchpad.card'),
    collect: region('card', K.collect, 'ponder.anchors.scratchpad.collect'),
    save: region('card', K.save, 'ponder.anchors.scratchpad.save'),
    drawer: region('page', G.drawer, 'ponder.anchors.scratchpad.drawer'),
    group: region('drawer', scratchpadGroupHeaderRect(0), 'ponder.anchors.scratchpad.group'),
    groupActions: region('drawer', scratchpadGroupActionsRect(0), 'ponder.anchors.scratchpad.groupActions'),
    row: region('drawer', scratchpadRowRect(hoverGroup, hoverRow), 'ponder.anchors.scratchpad.row'),
    rowActions: region('drawer', scratchpadRowActionsRect(hoverGroup, hoverRow), 'ponder.anchors.scratchpad.rowActions'),
    footer: region('drawer', D.footer, 'ponder.anchors.scratchpad.footer'),
    historyTab: region('drawer', D.slimUpper, 'ponder.anchors.scratchpad.historyTab'),
    expand: region('drawer', D.expand, 'ponder.anchors.scratchpad.expand'),
    canvas: region('page', G.canvas, 'ponder.anchors.scratchpad.canvas'),
    canvasGroup: region('canvas', scratchpadCanvasHeaderRect(0), 'ponder.anchors.scratchpad.canvasGroup'),
    dragFrom: region('canvas', scratchpadCanvasSlotRect(SCRATCHPAD_DRAG.group, SCRATCHPAD_DRAG.from), 'ponder.anchors.scratchpad.card'),
    dragTo: region('canvas', scratchpadCanvasSlotRect(SCRATCHPAD_DRAG.group, SCRATCHPAD_DRAG.to), 'ponder.anchors.scratchpad.slot'),
    marquee: region('canvas', C.marquee, 'ponder.anchors.scratchpad.marquee'),
    selection: region('canvas', C.menu, 'ponder.anchors.scratchpad.selection'),
} satisfies Record<string, PonderAnchorSource>;

/** 第一章：指標停在一張歌曲磁貼上，右上角出兩顆；點左邊那顆，這首就進了速記簿，把手上多出首數。 */
const collect: PonderSceneScript = {
    id: 'scratchpad-collect',
    titleKey: 'ponder.scenes.scratchpadCollect',
    anchors,
    steps: [
        { kind: 'cursor', id: 'hoverCard', to: { anchor: 'card', x: 0.45, y: 0.55 }, durationMs: 700, keyframe: true },
        { kind: 'surfaceState', id: 'buttonsAppear', anchor: 'page', state: 'card-hover', durationMs: 360 },
        { kind: 'highlight', id: 'markCollect', anchor: 'collect', intensity: [0, 0.9], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'hover',
            textKey: 'ponder.captions.scratchpad.hover',
            pointTo: { anchor: 'collect' }, durationMs: 6600, withPrevious: true,
        },
        { kind: 'pause', id: 'readHover' },

        { kind: 'highlight', id: 'dimCollect', anchor: 'collect', intensity: [0.9, 0], durationMs: 380, keyframe: true },
        { kind: 'highlight', id: 'markSave', anchor: 'save', intensity: [0, 0.9], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'save',
            textKey: 'ponder.captions.scratchpad.save',
            pointTo: { anchor: 'save' }, durationMs: 6000, withPrevious: true,
        },
        { kind: 'pause', id: 'readSave' },

        { kind: 'highlight', id: 'dimSave', anchor: 'save', intensity: [0.9, 0], durationMs: 380, keyframe: true },
        { kind: 'cursor', id: 'pressCollect', to: { anchor: 'collect' }, press: 'tap', durationMs: 620, withPrevious: true },
        { kind: 'surfaceState', id: 'collected', anchor: 'page', state: 'collected', durationMs: 420 },
        { kind: 'highlight', id: 'markHandle', anchor: 'handle', intensity: [0, 0.9], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'notQueue',
            textKey: 'ponder.captions.scratchpad.notQueue',
            pointTo: { anchor: 'handle' }, durationMs: 7000, withPrevious: true,
        },
        { kind: 'pause', id: 'readNotQueue' },

        { kind: 'keypress', id: 'jotCurrent', keys: [':', 'S'], at: { anchor: 'page', y: 1, offset: { y: 18 } }, durationMs: 1200, keyframe: true },
        {
            kind: 'caption', id: 'otherWays',
            textKey: 'ponder.captions.scratchpad.otherWays',
            durationMs: 7400, withPrevious: true,
        },
        { kind: 'pause', id: 'readOtherWays' },
    ],
};

/** 第二章：開啟抽屜。按來源分組；組頭和每一行右端的按鈕；最底下一排；第二頁播放歷史。 */
const drawer: PonderSceneScript = {
    id: 'scratchpad-drawer',
    titleKey: 'ponder.scenes.scratchpadDrawer',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markHandle', anchor: 'handle', intensity: [0, 0.8], durationMs: 420, keyframe: true },
        { kind: 'keypress', id: 'modJ', keys: ['Mod J'], at: { anchor: 'page', y: 1, offset: { y: 18 } }, durationMs: 1000, withPrevious: true },
        { kind: 'surfaceState', id: 'drawerOpens', anchor: 'page', state: 'drawer', transition: 'fade', durationMs: 460 },
        { kind: 'highlight', id: 'dimHandle', anchor: 'handle', intensity: [0.8, 0], durationMs: 300, withPrevious: true },
        {
            kind: 'caption', id: 'open',
            textKey: 'ponder.captions.scratchpad.open',
            pointTo: { anchor: 'drawer' }, durationMs: 6800, withPrevious: true,
        },
        { kind: 'pause', id: 'readOpen' },

        // 標籤本身可以長按拖動上下挪，鬆手存進設定裡的「懸浮標籤高度」。
        { kind: 'highlight', id: 'markHandleDrag', anchor: 'handle', intensity: [0, 0.9], durationMs: 420, keyframe: true },
        {
            kind: 'caption', id: 'handleDrag',
            textKey: 'ponder.captions.scratchpad.handleDrag',
            pointTo: { anchor: 'handle' }, durationMs: 6600, withPrevious: true,
        },
        { kind: 'pause', id: 'readHandleDrag' },
        { kind: 'highlight', id: 'dimHandleDrag', anchor: 'handle', intensity: [0.9, 0], durationMs: 320, keyframe: true },

        { kind: 'highlight', id: 'markGroup', anchor: 'group', intensity: [0, 0.6], durationMs: 420, keyframe: true },
        {
            kind: 'caption', id: 'groups',
            textKey: 'ponder.captions.scratchpad.groups',
            pointTo: { anchor: 'group' }, durationMs: 7400, withPrevious: true,
        },
        { kind: 'pause', id: 'readGroups' },

        { kind: 'highlight', id: 'dimGroup', anchor: 'group', intensity: [0.6, 0], durationMs: 360, keyframe: true },
        { kind: 'highlight', id: 'markGroupActions', anchor: 'groupActions', intensity: [0, 0.9], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'groupActions',
            textKey: 'ponder.captions.scratchpad.groupActions',
            pointTo: { anchor: 'groupActions' }, durationMs: 6600, withPrevious: true,
        },
        { kind: 'pause', id: 'readGroupActions' },

        { kind: 'highlight', id: 'dimGroupActions', anchor: 'groupActions', intensity: [0.9, 0], durationMs: 360, keyframe: true },
        { kind: 'cursor', id: 'hoverRow', to: { anchor: 'row', x: 0.3 }, durationMs: 620, withPrevious: true },
        { kind: 'surfaceState', id: 'rowHover', anchor: 'page', state: 'row-hover', durationMs: 320 },
        { kind: 'highlight', id: 'markRowActions', anchor: 'rowActions', intensity: [0, 0.9], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'rowActions',
            textKey: 'ponder.captions.scratchpad.rowActions',
            pointTo: { anchor: 'rowActions' }, durationMs: 7600, withPrevious: true,
        },
        { kind: 'pause', id: 'readRowActions' },

        { kind: 'highlight', id: 'dimRowActions', anchor: 'rowActions', intensity: [0.9, 0], durationMs: 360, keyframe: true },
        { kind: 'highlight', id: 'markFooter', anchor: 'footer', intensity: [0, 0.8], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'footer',
            textKey: 'ponder.captions.scratchpad.footer',
            pointTo: { anchor: 'footer' }, durationMs: 7000, withPrevious: true,
        },
        { kind: 'pause', id: 'readFooter' },

        { kind: 'highlight', id: 'dimFooter', anchor: 'footer', intensity: [0.8, 0], durationMs: 360, keyframe: true },
        { kind: 'cursor', id: 'pressHistory', to: { anchor: 'historyTab' }, press: 'tap', durationMs: 660, withPrevious: true },
        { kind: 'surfaceState', id: 'toHistory', anchor: 'page', state: 'history', durationMs: 420 },
        { kind: 'highlight', id: 'markHistoryTab', anchor: 'historyTab', intensity: [0, 0.8], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'history',
            textKey: 'ponder.captions.scratchpad.history',
            pointTo: { anchor: 'drawer' }, durationMs: 8000, withPrevious: true,
        },
        { kind: 'pause', id: 'readHistory' },

        // 不點頁籤也能換頁：Tab 往後、Shift + Tab 往前（四頁輪著走）。這裡按 Shift + Tab 從播放歷史回到速記簿。
        { kind: 'highlight', id: 'dimHistoryTab', anchor: 'historyTab', intensity: [0.8, 0], durationMs: 300, keyframe: true },
        { kind: 'keypress', id: 'shiftTabKey', keys: ['Shift Tab'], at: 'bottom', durationMs: 1000, withPrevious: true },
        { kind: 'surfaceState', id: 'backToNotes', anchor: 'page', state: 'drawer', durationMs: 420 },
        {
            kind: 'caption', id: 'tabCycle',
            textKey: 'ponder.captions.scratchpad.tabCycle',
            pointTo: { anchor: 'drawer' }, durationMs: 6400, withPrevious: true,
        },
        { kind: 'pause', id: 'readTabCycle' },
    ],
};

/** 第三章：展開成畫布。組內拖動、鬆手吸附；在空白處拖出框來多選，最底下一排換成對選中的那幾顆。 */
const canvas: PonderSceneScript = {
    id: 'scratchpad-canvas',
    titleKey: 'ponder.scenes.scratchpadCanvas',
    anchors,
    steps: [
        { kind: 'surfaceState', id: 'drawerOpen', anchor: 'page', state: 'drawer', durationMs: 380, keyframe: true },
        { kind: 'highlight', id: 'markExpand', anchor: 'expand', intensity: [0, 0.9], durationMs: 420 },
        {
            kind: 'caption', id: 'expand',
            textKey: 'ponder.captions.scratchpad.expand',
            pointTo: { anchor: 'expand' }, durationMs: 4200, withPrevious: true,
        },
        { kind: 'pause', id: 'readExpand' },

        { kind: 'highlight', id: 'dimExpand', anchor: 'expand', intensity: [0.9, 0], durationMs: 300, keyframe: true },
        { kind: 'cursor', id: 'pressExpand', to: { anchor: 'expand' }, press: 'tap', durationMs: 660, withPrevious: true },
        { kind: 'surfaceState', id: 'canvasOpens', anchor: 'page', state: 'canvas', transition: 'zoom', durationMs: 520 },
        { kind: 'highlight', id: 'markCanvasGroup', anchor: 'canvasGroup', intensity: [0, 0.5], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'canvas',
            textKey: 'ponder.captions.scratchpad.canvas',
            pointTo: { anchor: 'canvasGroup' }, durationMs: 6400, withPrevious: true,
        },
        { kind: 'pause', id: 'readCanvas' },

        { kind: 'highlight', id: 'dimCanvasGroup', anchor: 'canvasGroup', intensity: [0.5, 0], durationMs: 360, keyframe: true },
        { kind: 'drag', id: 'dragCard', from: { anchor: 'dragFrom', y: 0.35 }, to: { anchor: 'dragTo', y: 0.35 }, durationMs: 1100 },
        { kind: 'surfaceState', id: 'reordered', anchor: 'page', state: 'canvas-reordered', durationMs: 360 },
        { kind: 'highlight', id: 'markSlot', anchor: 'dragTo', intensity: [0, 0.8], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'drag',
            textKey: 'ponder.captions.scratchpad.drag',
            pointTo: { anchor: 'dragTo' }, durationMs: 7000, withPrevious: true,
        },
        { kind: 'pause', id: 'readDrag' },

        { kind: 'highlight', id: 'dimSlot', anchor: 'dragTo', intensity: [0.8, 0], durationMs: 360, keyframe: true },
        { kind: 'drag', id: 'drawMarquee', from: { anchor: 'marquee', x: 0, y: 0 }, to: { anchor: 'marquee', x: 1, y: 1 }, durationMs: 1000 },
        { kind: 'surfaceState', id: 'selected', anchor: 'page', state: 'canvas-selected', durationMs: 360 },
        { kind: 'highlight', id: 'markSelection', anchor: 'selection', intensity: [0, 0.6], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'select',
            textKey: 'ponder.captions.scratchpad.select',
            pointTo: { anchor: 'selection' }, durationMs: 7600, withPrevious: true,
        },
        { kind: 'pause', id: 'readSelect' },
    ],
};

export default {
    id: 'scratchpad',
    titleKey: 'ponder.targets.scratchpad',
    category: 'browsing',
    summaryKey: 'ponder.summaries.scratchpad',
    // 左緣的把手和開啟的抽屜（含展開成的畫布）都掛 data-ponder="scratchpad"。
    hoverSelector: '[data-ponder="scratchpad"]',
    relatedTargetIds: ['command-palette'],
    scenes: [collect, drawer, canvas],
} satisfies PonderTargetDefinition;
