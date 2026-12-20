import { GRID3D_CARD_STYLE_GEOMETRY as G } from '../../surfaces/settings/appearanceSettings.geometry';
import { isGridLibraryActive } from '../../../../library/app/gridLibraryActive';
import type { PonderAnchorSource, PonderRelativeRect, PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/settings/grid3dCardStyle.target.ts
// 設定 · 主頁與歌單 · 主頁裡的「歌單卡片樣式」。
//
// 只有兩個選項，但它換掉的是首頁最顯眼的那一整排東西 —— 而選項名（「純圖片封面」
// 「拍立得卡片」）在不切過去看一眼的情況下很難對上具體長什麼樣。這一章就是替人切那一眼。

const panel = {
    kind: 'synthetic',
    rect: { left: 0.5, top: 0.26, width: 0.46, height: 0.28, anchorX: 'center' },
    role: 'surface',
    surfaceKind: 'grid3d-card-style',
    labelKey: 'ponder.anchors.grid3dCardStyle.panel',
} satisfies PonderAnchorSource;

const region = (rect: PonderRelativeRect, labelKey: string): PonderAnchorSource => (
    { kind: 'relative', from: 'panel', rect, role: 'region', labelKey }
);

const anchors = {
    panel,
    optionImage: region(G.optionImage, 'ponder.anchors.grid3dCardStyle.image'),
    optionCard: region(G.optionCard, 'ponder.anchors.grid3dCardStyle.card'),
} satisfies Record<string, PonderAnchorSource>;

const styles: PonderSceneScript = {
    id: 'grid3d-card-style-options',
    titleKey: 'ponder.scenes.grid3dCardStyleOptions',
    action: {
        kind: 'openSettings',
        anchorId: 'grid3dCardStyle',
        labelKey: 'ponder.actions.openGrid3dCardStyle',
    },
    anchors,
    steps: [
        { kind: 'highlight', id: 'markImage', anchor: 'optionImage', intensity: [0, 0.85], durationMs: 440, keyframe: true },
        {
            kind: 'caption', id: 'image',
            textKey: 'ponder.captions.gridStyle.grid3dImage',
            pointTo: { anchor: 'optionImage' }, durationMs: 5600, withPrevious: true,
        },
        { kind: 'pause', id: 'readImage' },

        { kind: 'highlight', id: 'dimImage', anchor: 'optionImage', intensity: [0.85, 0], durationMs: 400, keyframe: true },
        { kind: 'highlight', id: 'markCard', anchor: 'optionCard', intensity: [0, 0.85], durationMs: 440, withPrevious: true },
        {
            kind: 'caption', id: 'card',
            textKey: 'ponder.captions.gridStyle.grid3dCard',
            pointTo: { anchor: 'optionCard' }, durationMs: 5800, withPrevious: true,
        },
        { kind: 'pause', id: 'readCard' },
    ],
};

export default {
    id: 'grid3d-card-style',
    titleKey: 'ponder.targets.grid3dCardStyle',
    category: 'appearance',
    summaryKey: 'ponder.summaries.grid3d_card_style',
    hoverSelector: '[data-settings-row="grid3dCardStyle"]',
    // 只有網格介面有這一行（設定頁同一個謂詞），別的資料庫介面下無處可講。
    isAvailable: isGridLibraryActive,
    relatedTargetIds: ['grid-view-card-settings', 'lattice-style-settings', 'settings-page'],
    scenes: [styles],
} satisfies PonderTargetDefinition;
