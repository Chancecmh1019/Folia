import { LOCAL_FOLDER_ACTIONS_GEOMETRY as G } from '../../surfaces/library/gridView.geometry';
import type { PonderAnchorSource, PonderRelativeRect, PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/library/localFolderActions.target.ts
// 集合頁資訊面板底部那一列來源專屬動作。
//
// 這一列的內容完全取決於開啟的是什麼集合：本地資料夾有重掃和整理 tag，本地歌單有匯出，
// 本地專輯/藝人有編輯實體 —— 判據見 library/core/collection/collectionSurface.ts。
// 線上與 Navidrome 集合由 onlineCollectionActions target 單獨說明，避免混淆來源能力。
//
// 最後那顆紅的會刪東西，而它和上面幾顆只差一個顏色。

const panel = {
    kind: 'synthetic',
    rect: { left: 0.5, top: 0.20, width: 0.20, height: 0.52, anchorX: 'center' },
    role: 'surface',
    surfaceKind: 'local-folder-actions',
    labelKey: 'ponder.anchors.localFolderActions.panel',
} satisfies PonderAnchorSource;

const region = (rect: PonderRelativeRect, labelKey: string): PonderAnchorSource => (
    { kind: 'relative', from: 'panel', rect, role: 'region', labelKey }
);

const anchors = {
    panel,
    playAll: region(G.playAll, 'ponder.anchors.localFolderActions.playAll'),
    reimport: region(G.reimport, 'ponder.anchors.localFolderActions.reimport'),
    organize: region(G.organize, 'ponder.anchors.localFolderActions.organize'),
    remove: region(G.remove, 'ponder.anchors.localFolderActions.remove'),
} satisfies Record<string, PonderAnchorSource>;

/** 第一章：這一列有什麼取決於您開啟的是什麼。 */
const whatIsHere: PonderSceneScript = {
    id: 'local-folder-actions-list',
    titleKey: 'ponder.scenes.localFolderActionsList',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markPanel', anchor: 'panel', intensity: [0, 0.35], durationMs: 480, keyframe: true },
        {
            kind: 'caption', id: 'conditional',
            textKey: 'ponder.captions.localFolderActions.conditional',
            pointTo: { anchor: 'panel' }, durationMs: 6400, withPrevious: true,
        },
        { kind: 'pause', id: 'readConditional' },

        { kind: 'highlight', id: 'dimPanel', anchor: 'panel', intensity: [0.35, 0], durationMs: 400, keyframe: true },
        { kind: 'highlight', id: 'markPlayAll', anchor: 'playAll', intensity: [0, 0.85], durationMs: 440, withPrevious: true },
        {
            kind: 'caption', id: 'playAll',
            textKey: 'ponder.captions.localFolderActions.playAll',
            pointTo: { anchor: 'playAll' }, durationMs: 5600, withPrevious: true,
        },
        { kind: 'pause', id: 'readPlayAll' },
    ],
};

/** 第二章：重掃和整理 tag —— 兩顆名字都不自解釋的。 */
const maintenance: PonderSceneScript = {
    id: 'local-folder-actions-maintenance',
    titleKey: 'ponder.scenes.localFolderActionsMaintenance',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markReimport', anchor: 'reimport', intensity: [0, 0.85], durationMs: 440, keyframe: true },
        {
            kind: 'caption', id: 'reimport',
            textKey: 'ponder.captions.localFolderActions.reimport',
            pointTo: { anchor: 'reimport' }, durationMs: 6200, withPrevious: true,
        },
        { kind: 'pause', id: 'readReimport' },

        { kind: 'highlight', id: 'dimReimport', anchor: 'reimport', intensity: [0.85, 0], durationMs: 400, keyframe: true },
        { kind: 'highlight', id: 'markOrganize', anchor: 'organize', intensity: [0, 0.85], durationMs: 440, withPrevious: true },
        {
            kind: 'caption', id: 'organize',
            textKey: 'ponder.captions.localFolderActions.organize',
            pointTo: { anchor: 'organize' }, durationMs: 6000, withPrevious: true,
        },
        { kind: 'pause', id: 'readOrganize' },
    ],
};

/** 第三章：紅的那顆。會刪東西，所以單獨一章。 */
const deletion: PonderSceneScript = {
    id: 'local-folder-actions-delete',
    titleKey: 'ponder.scenes.localFolderActionsDelete',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markRemove', anchor: 'remove', intensity: [0, 0.9], durationMs: 440, keyframe: true },
        {
            kind: 'caption', id: 'remove',
            textKey: 'ponder.captions.localFolderActions.remove',
            pointTo: { anchor: 'remove' }, durationMs: 6400, withPrevious: true,
        },
        { kind: 'pause', id: 'readRemove' },

        { kind: 'cursor', id: 'press', to: { anchor: 'remove' }, press: 'tap', durationMs: 620, keyframe: true },
        { kind: 'highlight', id: 'dimRemove', anchor: 'remove', intensity: [0.9, 0], durationMs: 400, withPrevious: true },
        { kind: 'surfaceState', id: 'showConfirm', anchor: 'panel', state: 'delete-confirm', transition: 'zoom', durationMs: 480 },
        {
            kind: 'caption', id: 'confirm',
            textKey: 'ponder.captions.localFolderActions.confirm',
            pointTo: { anchor: 'panel' }, durationMs: 6600, withPrevious: true,
        },
        { kind: 'pause', id: 'readConfirm' },
    ],
};

export default {
    id: 'local-folder-actions',
    titleKey: 'ponder.targets.localFolderActions',
    category: 'browsing',
    summaryKey: 'ponder.summaries.local_folder_actions',
    hoverSelector: '[data-ponder="local-folder-actions"]',
    relatedTargetIds: ['grid-view-edit-mode', 'local-metadata-match', 'local-track-sorting'],
    scenes: [whatIsHere, maintenance, deletion],
} satisfies PonderTargetDefinition;
