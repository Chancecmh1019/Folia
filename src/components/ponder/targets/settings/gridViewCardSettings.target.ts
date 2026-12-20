import { GRID_VIEW_CARD_GEOMETRY as G } from '../../surfaces/settings/appearanceSettings.geometry';
import { isGridLibraryActive } from '../../../../library/app/gridLibraryActive';
import type { PonderAnchorSource, PonderRelativeRect, PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/settings/gridViewCardSettings.target.ts
// 設定 · 主頁與歌單裡的「網格卡片」。
//
// 這一組管的是集合頁那片蜂窩網格上每張卡的樣子。兩處不直觀：
// 「正方形卡片」要先開啟「全畫幅封面」才存在；兩條滑桿調的不是卡片大小本身，
// 而是「離中心越遠衰減到多少」—— 名字裡的「最小」指的是衰減的下限，不是尺寸下限。

const panel = {
    kind: 'synthetic',
    rect: { left: 0.5, top: 0.15, width: 0.44, height: 0.48, anchorX: 'center' },
    role: 'surface',
    surfaceKind: 'grid-view-card-settings',
    labelKey: 'ponder.anchors.gridViewCard.panel',
} satisfies PonderAnchorSource;

const region = (rect: PonderRelativeRect, labelKey: string): PonderAnchorSource => (
    { kind: 'relative', from: 'panel', rect, role: 'region', labelKey }
);

const anchors = {
    panel,
    fullBleed: region(G.fullBleed, 'ponder.anchors.gridViewCard.fullBleed'),
    square: region(G.square, 'ponder.anchors.gridViewCard.square'),
    minScale: region(G.minScale, 'ponder.anchors.gridViewCard.minScale'),
    minOpacity: region(G.minOpacity, 'ponder.anchors.gridViewCard.minOpacity'),
    reset: region(G.reset, 'ponder.anchors.gridViewCard.reset'),
} satisfies Record<string, PonderAnchorSource>;

/** 第一章：一個開關解鎖另一個開關。 */
const coverShape: PonderSceneScript = {
    id: 'grid-view-card-cover',
    titleKey: 'ponder.scenes.gridViewCardCover',
    action: {
        kind: 'openSettings',
        anchorId: 'gridViewCardSettings',
        labelKey: 'ponder.actions.openGridViewCard',
    },
    anchors,
    steps: [
        { kind: 'highlight', id: 'markFullBleed', anchor: 'fullBleed', intensity: [0, 0.85], durationMs: 440, keyframe: true },
        {
            kind: 'caption', id: 'fullBleed',
            textKey: 'ponder.captions.gridStyle.fullBleed',
            pointTo: { anchor: 'fullBleed' }, durationMs: 5800, withPrevious: true,
        },
        { kind: 'pause', id: 'readFullBleed' },

        { kind: 'cursor', id: 'turnOn', to: { anchor: 'fullBleed', x: 0.93 }, press: 'tap', durationMs: 620, keyframe: true },
        { kind: 'highlight', id: 'dimFullBleed', anchor: 'fullBleed', intensity: [0.85, 0], durationMs: 400, withPrevious: true },
        { kind: 'surfaceState', id: 'squareAppears', anchor: 'panel', state: 'full-bleed-on', transition: 'slide-up', durationMs: 480 },
        {
            kind: 'caption', id: 'square',
            textKey: 'ponder.captions.gridStyle.squareCard',
            pointTo: { anchor: 'square' }, durationMs: 6200, withPrevious: true,
        },
        { kind: 'pause', id: 'readSquare' },
    ],
};

/** 第二章：兩條滑桿調的是衰減，不是尺寸。 */
const falloff: PonderSceneScript = {
    id: 'grid-view-card-falloff',
    titleKey: 'ponder.scenes.gridViewCardFalloff',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markScale', anchor: 'minScale', intensity: [0, 0.85], durationMs: 440, keyframe: true },
        {
            kind: 'caption', id: 'scale',
            textKey: 'ponder.captions.gridStyle.minScale',
            pointTo: { anchor: 'minScale' }, durationMs: 6000, withPrevious: true,
        },
        { kind: 'pause', id: 'readScale' },

        { kind: 'highlight', id: 'dimScale', anchor: 'minScale', intensity: [0.85, 0], durationMs: 400, keyframe: true },
        { kind: 'highlight', id: 'markOpacity', anchor: 'minOpacity', intensity: [0, 0.85], durationMs: 440, withPrevious: true },
        {
            kind: 'caption', id: 'opacity',
            textKey: 'ponder.captions.gridStyle.minOpacity',
            pointTo: { anchor: 'minOpacity' }, durationMs: 5800, withPrevious: true,
        },
        { kind: 'pause', id: 'readOpacity' },

        { kind: 'highlight', id: 'dimOpacity', anchor: 'minOpacity', intensity: [0.85, 0], durationMs: 400, keyframe: true },
        { kind: 'highlight', id: 'markReset', anchor: 'reset', intensity: [0, 0.9], durationMs: 440, withPrevious: true },
        {
            kind: 'caption', id: 'reset',
            textKey: 'ponder.captions.gridStyle.falloffReset',
            pointTo: { anchor: 'reset' }, durationMs: 5200, withPrevious: true,
        },
        { kind: 'pause', id: 'readReset' },
    ],
};

export default {
    id: 'grid-view-card-settings',
    titleKey: 'ponder.targets.gridViewCardSettings',
    category: 'appearance',
    summaryKey: 'ponder.summaries.grid_view_card_settings',
    hoverSelector: '[data-settings-anchor="gridViewCardSettings"]',
    // 只有網格介面有這一組（設定頁同一個謂詞），別的資料庫介面下無處可講。
    isAvailable: isGridLibraryActive,
    relatedTargetIds: ['grid3d-card-style', 'lattice-style-settings', 'grid-view-page'],
    scenes: [coverShape, falloff],
} satisfies PonderTargetDefinition;
