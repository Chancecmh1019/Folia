import { GRID_VIEW_CARDS_GEOMETRY as G } from '../../surfaces/library/gridView.geometry';
import type { PonderAnchorSource, PonderRelativeRect, PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/library/gridViewEditMode.target.ts
// 集合頁資訊面板裡的「編輯」。
//
// 三件事都會讓人做錯：
// 1. 進去之後卡片上的播放和加入佇列**消失**，只剩一個移除用的叉。不是換圖示，是整排換掉。
// 2. 本地和 Navidrome 歌單在編輯模式裡標題變成輸入框，改名**退出時才提交** ——
//    中途按 Esc 或者直接關掉，改動就沒了。
// 3. 線上的自有歌單走的是另一條路：就地編輯，沒有那個提交步驟。
//
// 移除是立即生效、沒有確認的，所以這一章要先說清楚那個叉是什麼。

const page = {
    kind: 'synthetic',
    rect: { left: 0.5, top: 0.16, width: 0.58, height: 0.52, anchorX: 'center' },
    role: 'surface',
    surfaceKind: 'grid-view-cards',
    labelKey: 'ponder.anchors.gridViewCards.page',
} satisfies PonderAnchorSource;

const cards = {
    kind: 'relative', from: 'page', rect: G.cards, role: 'region',
    labelKey: 'ponder.anchors.gridViewCards.cards',
} satisfies PonderAnchorSource;

const card = {
    kind: 'relative', from: 'cards', rect: G.card, role: 'region',
    labelKey: 'ponder.anchors.gridViewCards.card',
} satisfies PonderAnchorSource;

const onCard = (rect: PonderRelativeRect, labelKey: string): PonderAnchorSource => (
    { kind: 'relative', from: 'card', rect, role: 'region', labelKey }
);

const anchors = {
    page,
    cards,
    card,
    actions: onCard(G.actions, 'ponder.anchors.gridViewCards.actions'),
    removeBadge: onCard(G.removeBadge, 'ponder.anchors.gridViewCards.remove'),
} satisfies Record<string, PonderAnchorSource>;

/** 第一章：進去之後卡片變成什麼樣。 */
const whatChanges: PonderSceneScript = {
    id: 'grid-view-edit-mode-cards',
    titleKey: 'ponder.scenes.gridViewEditModeCards',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markActions', anchor: 'actions', intensity: [0, 0.85], durationMs: 440, keyframe: true },
        {
            kind: 'caption', id: 'normal',
            textKey: 'ponder.captions.gridViewEdit.normalCard',
            pointTo: { anchor: 'actions' }, durationMs: 5600, withPrevious: true,
        },
        { kind: 'pause', id: 'readNormal' },

        { kind: 'highlight', id: 'dimActions', anchor: 'actions', intensity: [0.85, 0], durationMs: 400, keyframe: true },
        { kind: 'surfaceState', id: 'enterEdit', anchor: 'page', state: 'edit-mode', durationMs: 480, withPrevious: true },
        {
            kind: 'caption', id: 'edit',
            textKey: 'ponder.captions.gridViewEdit.editCard',
            pointTo: { anchor: 'removeBadge' }, durationMs: 6400, withPrevious: true,
        },
        { kind: 'pause', id: 'readEdit' },
    ],
};

/** 第二章：同一顆按鈕對不同來源走的是兩條路。 */
const renameCommit: PonderSceneScript = {
    id: 'grid-view-edit-mode-rename',
    titleKey: 'ponder.scenes.gridViewEditModeRename',
    anchors,
    steps: [
        { kind: 'surfaceState', id: 'enterEdit', anchor: 'page', state: 'edit-mode', durationMs: 420, keyframe: true },
        {
            kind: 'caption', id: 'rename',
            textKey: 'ponder.captions.gridViewEdit.rename',
            pointTo: { anchor: 'page' }, durationMs: 6600, withPrevious: true,
        },
        { kind: 'pause', id: 'readRename' },

        {
            kind: 'caption', id: 'online',
            textKey: 'ponder.captions.gridViewEdit.onlinePlaylist',
            pointTo: { anchor: 'cards' }, durationMs: 6000, keyframe: true,
        },
        { kind: 'pause', id: 'readOnline' },
    ],
};

export default {
    id: 'grid-view-edit-mode',
    titleKey: 'ponder.targets.gridViewEditMode',
    category: 'browsing',
    summaryKey: 'ponder.summaries.grid_view_edit_mode',
    hoverSelector: '[data-ponder="grid-view-edit-mode"]',
    relatedTargetIds: ['local-folder-actions', 'grid-view-page'],
    scenes: [whatChanges, renameCommit],
} satisfies PonderTargetDefinition;
