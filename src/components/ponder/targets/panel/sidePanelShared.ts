import {
    SIDE_PANEL_CONTROLS_PAGE as C,
    SIDE_PANEL_COVER_ACTIONS as A,
    SIDE_PANEL_FM_PAGE as F,
    SIDE_PANEL_GEOMETRY as G,
    SIDE_PANEL_SOURCE_PAGE as S,
    SIDE_PANEL_TAB_CELLS as T,
} from '../../surfaces/panel/sidePanel.geometry';
import type { PonderAnchorSource, PonderRelativeRect, PonderSceneScript, PonderTargetId } from '../../../../types/ponder';

// src/components/ponder/targets/panel/sidePanelShared.ts
// 右側控制面板那一族目標共用的錨點和場景形狀。
//
// 檔名刻意不是 *.target.ts：登入檔用 import.meta.glob('./targets/**/*.target.ts') 收目標，
// 共用件混進去會被當成一個缺 default export 的目標而直接拋錯。
//
// 為什麼是一族而不是一個目標：面板裡真正需要解釋的東西彼此沒有關係 —— 封面下面那一行是
// 幾個不相干的動作，幾個標籤頁各是一整套設定。全部塞進一個目標，使用者懸停在佇列標籤上
// 得到的是從封面講起的六章；拆開之後，指哪兒講哪兒。

/** 面板本身。幾何和 sidePanel.surface.tsx 畫的那塊是同一組數。 */
export const sidePanelAnchor = {
    kind: 'synthetic',
    // aspect 是這張圖的 540 ÷ 360：真實面板寬 360，高度跟著內容走，封面頁 512、控制頁 535。
    // 不鎖比例的話，寬屏上按寬度定尺寸的正方形封面會長到壓住按高度定位的那一行動作。
    rect: { left: 0.5, top: 0.10, width: 0.32, height: 0.62, aspect: 1.5, anchorX: 'center' },
    role: 'surface',
    surfaceKind: 'side-panel',
    labelKey: 'ponder.anchors.sidePanel.panel',
} satisfies PonderAnchorSource;

const region = (from: string, rect: PonderRelativeRect, labelKey: string): PonderAnchorSource => (
    { kind: 'relative', from, rect, role: 'region', labelKey }
);

/**
 * 面板結構：封面頁上的大封面和它下面的歌名歌手專輯；別的頁頂上那一行、當前這一頁的內容；
 * 以及最底下那排標籤。
 */
export const SIDE_PANEL_ANCHORS = {
    panel: sidePanelAnchor,
    cover: region('panel', G.cover, 'ponder.anchors.sidePanel.cover'),
    credits: region('panel', G.credits, 'ponder.anchors.sidePanel.credits'),
    header: region('panel', G.header, 'ponder.anchors.sidePanel.header'),
    body: region('panel', G.body, 'ponder.anchors.sidePanel.body'),
    tabs: region('panel', G.tabs, 'ponder.anchors.sidePanel.tabs'),
} satisfies Record<string, PonderAnchorSource>;

/** 結構錨點加封面頁那一行動作。五件各自一個錨點，才指得到「星形那顆」。 */
export const SIDE_PANEL_COVER_ANCHORS = {
    ...SIDE_PANEL_ANCHORS,
    coverActions: region('panel', G.actions, 'ponder.anchors.sidePanel.coverActions'),
    coverLike: region('coverActions', A.like, 'ponder.anchors.sidePanel.coverLike'),
    coverPlaylist: region('coverActions', A.addToPlaylist, 'ponder.anchors.sidePanel.coverPlaylist'),
    coverSource: region('coverActions', A.playingFrom, 'ponder.anchors.sidePanel.coverSource'),
    coverHome: region('coverActions', A.home, 'ponder.anchors.sidePanel.coverHome'),
    coverSettings: region('coverActions', A.settings, 'ponder.anchors.sidePanel.coverSettings'),
} satisfies Record<string, PonderAnchorSource>;

/** 標籤排裡的哪一格：封面、來源、控制、播放列表、賬戶。 */
export type SidePanelTab = keyof typeof T;

/** 那一格的中心在整排的哪裡（0..1）。游標點一格標籤時落在這裡。 */
export const sidePanelTabCenterX = (tab: SidePanelTab): number => T[tab].left + T[tab].width / 2;

/** 來源頁裡的幾塊，座標系是 body。 */
export const SIDE_PANEL_SOURCE_ANCHORS = {
    ...SIDE_PANEL_ANCHORS,
    sourceLyrics: region('body', S.lyrics, 'ponder.anchors.sidePanel.sourceLyrics'),
    sourceOffset: region('body', S.offset, 'ponder.anchors.sidePanel.sourceOffset'),
    sourceLyricsFile: region('body', S.fileButton, 'ponder.anchors.sidePanel.sourceLyricsFile'),
    sourceGain: region('body', S.gain, 'ponder.anchors.sidePanel.sourceGain'),
    sourceInfo: region('body', S.info, 'ponder.anchors.sidePanel.sourceInfo'),
    sourceFileDialog: region('body', S.fileDialog, 'ponder.anchors.sidePanel.sourceFileDialog'),
} satisfies Record<string, PonderAnchorSource>;

/** 控制頁裡歌詞樣式那一行、它中間那顆按鈕，以及點開之後彈出來的那一格圖。 */
export const SIDE_PANEL_CONTROLS_ANCHORS = {
    ...SIDE_PANEL_ANCHORS,
    modeRow: region('body', C.modeRowVisualizer, 'ponder.anchors.sidePanel.modeRow'),
    modeName: region('body', C.modeName, 'ponder.anchors.sidePanel.modeName'),
    modeList: region('body', C.modeList, 'ponder.anchors.sidePanel.modeList'),
    modeListFooter: region('body', C.modeListFooter, 'ponder.anchors.sidePanel.modeListFooter'),
} satisfies Record<string, PonderAnchorSource>;

/** 電臺頁裡那幾塊。私人 FM 開啟時，佇列那一格整格換成它。 */
export const SIDE_PANEL_FM_ANCHORS = {
    ...SIDE_PANEL_ANCHORS,
    fmMode: region('body', F.modeChip, 'ponder.anchors.sidePanel.fmMode'),
    fmTransport: region('body', F.transport, 'ponder.anchors.sidePanel.fmTransport'),
    fmDiscard: region('body', F.discard, 'ponder.anchors.sidePanel.fmDiscard'),
    fmLike: region('body', F.like, 'ponder.anchors.sidePanel.fmLike'),
} satisfies Record<string, PonderAnchorSource>;

/**
 * 一個標籤頁的教程：點到那一格、換過去，然後講這一頁是什麼、裡面有什麼。
 *
 * 每個標籤頁各自一個目標，所以這裡只產出一章 —— 使用者是懸停在那一格上問「這頁是什麼」，
 * 不是來看四頁連播的。detailAnchor 是第二句指著的那一塊：一般是這一頁的內容，
 * 封面頁沒有內容區，指的是封面下面那幾行字。
 */
export const sidePanelTabScene = (
    id: string,
    titleKey: string,
    state: string,
    tab: SidePanelTab,
    captionKeys: readonly [string, string],
    detailAnchor: keyof typeof SIDE_PANEL_ANCHORS = 'body',
): PonderSceneScript => ({
    id,
    titleKey,
    anchors: SIDE_PANEL_ANCHORS,
    steps: [
        { kind: 'cursor', id: 'pickTab', to: { anchor: 'tabs', x: sidePanelTabCenterX(tab) }, press: 'tap', durationMs: 660, keyframe: true },
        { kind: 'surfaceState', id: 'openTab', anchor: 'panel', state, durationMs: 500 },
        {
            kind: 'caption', id: 'what',
            textKey: captionKeys[0],
            pointTo: { anchor: 'tabs' }, durationMs: 5200, withPrevious: true,
        },
        { kind: 'pause', id: 'readWhat' },

        { kind: 'highlight', id: 'markBody', anchor: detailAnchor, intensity: [0, 0.55], durationMs: 420, keyframe: true },
        {
            kind: 'caption', id: 'detail',
            textKey: captionKeys[1],
            pointTo: { anchor: detailAnchor }, durationMs: 6200, withPrevious: true,
        },
        { kind: 'pause', id: 'readDetail' },
    ],
});

/** 每個標籤頁目標都指回整塊面板和相鄰的那幾頁。 */
export const sidePanelTabRelatedIds = (self: PonderTargetId): PonderTargetId[] => (
    ([
        'side-panel',
        'panel-cover-tab',
        'panel-source-tab',
        'panel-controls-tab',
        'panel-queue-tab',
        'panel-account-tab',
    ] as PonderTargetId[]).filter(id => id !== self)
);
