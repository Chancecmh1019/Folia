import { GRID_VIEW_CARDS_GEOMETRY as G } from '../../surfaces/library/gridView.geometry';
import type { PonderAnchorSource, PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/library/localMetadataMatch.target.ts
// 卡片上那顆「手動匹配歌曲資訊」的鉛筆。
//
// 三重條件疊在一起才看得到它：卡片得是**當前聚焦**的那張、歌曲得是本地的、
// 指標還得停在歌名那一塊上 —— 而且浮出來也只有 65% 不透明度。
// 靜態畫面上它是零畫素，不演一遍沒人知道有這回事。

const page = {
    kind: 'synthetic',
    rect: { left: 0.5, top: 0.16, width: 0.58, height: 0.52, anchorX: 'center' },
    role: 'surface',
    surfaceKind: 'grid-view-cards',
    labelKey: 'ponder.anchors.gridViewCards.page',
} satisfies PonderAnchorSource;

const anchors = {
    page,
    cards: { kind: 'relative', from: 'page', rect: G.cards, role: 'region', labelKey: 'ponder.anchors.gridViewCards.cards' },
    card: { kind: 'relative', from: 'cards', rect: G.card, role: 'region', labelKey: 'ponder.anchors.gridViewCards.card' },
    title: { kind: 'relative', from: 'card', rect: G.title, role: 'region', labelKey: 'ponder.anchors.gridViewCards.title' },
    pencil: { kind: 'relative', from: 'card', rect: G.pencil, role: 'region', labelKey: 'ponder.anchors.gridViewCards.pencil' },
} satisfies Record<string, PonderAnchorSource>;

const reveal: PonderSceneScript = {
    id: 'local-metadata-match-reveal',
    titleKey: 'ponder.scenes.localMetadataMatchReveal',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markCard', anchor: 'card', intensity: [0, 0.4], durationMs: 460, keyframe: true },
        {
            kind: 'caption', id: 'conditions',
            textKey: 'ponder.captions.localMetadata.conditions',
            pointTo: { anchor: 'card' }, durationMs: 6400, withPrevious: true,
        },
        { kind: 'pause', id: 'readConditions' },

        { kind: 'highlight', id: 'dimCard', anchor: 'card', intensity: [0.4, 0], durationMs: 400, keyframe: true },
        { kind: 'cursor', id: 'hoverTitle', to: { anchor: 'title' }, durationMs: 700, withPrevious: true },
        { kind: 'surfaceState', id: 'showPencil', anchor: 'page', state: 'metadata-pencil', durationMs: 420 },
        {
            kind: 'caption', id: 'pencil',
            textKey: 'ponder.captions.localMetadata.pencil',
            pointTo: { anchor: 'pencil' }, durationMs: 6000, withPrevious: true,
        },
        { kind: 'pause', id: 'readPencil' },
    ],
};

export default {
    id: 'local-metadata-match',
    titleKey: 'ponder.targets.localMetadataMatch',
    category: 'browsing',
    summaryKey: 'ponder.summaries.local_metadata_match',
    hoverSelector: '[data-ponder="local-metadata-match"]',
    relatedTargetIds: ['local-folder-actions', 'grid-view-edit-mode'],
    scenes: [reveal],
} satisfies PonderTargetDefinition;
