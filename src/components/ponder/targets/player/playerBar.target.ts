import { usePlayerBottomBarLayoutStore } from '../../../../stores/usePlayerBottomBarLayoutStore';
import { CAPSULE_QUICK_ACTIONS_GEOMETRY as Q, PLAYER_BAR_GEOMETRY as G } from '../../surfaces/player/playerBar.geometry';
import type { PonderAnchorSource, PonderSceneScript, PonderSurfaceKind, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/player/playerBar.target.ts
// 底部控制條整條，作為一個目標。
//
// 按元件而不是按按鈕劃分：使用者是對著這條膠囊大致比劃著按 G 的，指望他先精確命中
// 右邊某個 20px 的槽位按鈕再按，等於這些教程沒人看得到。
//
// 膠囊本身是合成的完整尺寸，不量真實 DOM：真實那條平時收成一根進度條、指標靠近才展開，
// 還會被整體縮放，進教程那一刻量到的多半不是要講的那個形態。幾何見 playerBar.geometry，
// 合成介面和這裡的錨點共用同一組數。
//
// 章節也不再按「槽位裡此刻放著什麼」篩：隨機和音量是 Folia 和別的播放器差得最遠的兩處，
// 恰恰是沒把它們放進槽位的人更需要知道它們存在。合成介面裡直接把按鈕換成要講的那個。

const bar = {
    kind: 'synthetic',
    rect: { left: 0.5, top: 0.62, width: 0.62, height: 0.13, anchorX: 'center' },
    role: 'surface',
    surfaceKind: 'player-bar',
    // 它是一條膠囊，不是圓角矩形。合成錨點沒有可量的物件，只能自己宣告。
    radius: '9999px',
    labelKey: 'ponder.anchors.playerBar.bar',
} satisfies PonderAnchorSource;

/** 膠囊裡的一塊區域：只提供幾何，框不畫出來 —— 合成介面已經把控制元件畫在同一位置了。 */
const region = (
    rect: (typeof G)[keyof typeof G],
    labelKey: string,
): PonderAnchorSource => ({ kind: 'relative', from: 'bar', rect, role: 'region', labelKey });

export const BAR_ANCHORS = {
    bar,
    play: region(G.play, 'ponder.anchors.playerBar.play'),
    title: region(G.title, 'ponder.anchors.playerBar.title'),
    progress: region(G.progress, 'ponder.anchors.playerBar.progress'),
    slots: region(G.slots, 'ponder.anchors.playerBar.slots'),
    primarySlot: region(G.primarySlot, 'ponder.anchors.playerBar.primarySlot'),
    secondarySlot: region(G.secondarySlot, 'ponder.anchors.playerBar.secondarySlot'),
} satisfies PonderSceneScript['anchors'];

/**
 * 一塊居中的合成面板，各章各自取自己那一塊。
 *
 * 合成面板必須按章節各自宣告 —— 骨架層會把解析得出的每個錨點都畫出來，共用一份的話
 * 「命令面板」「設定選擇器」「播放佇列」「音量面板」會在每一章裡全部畫出來，疊成一團。
 */
const centeredSurface = (
    labelKey: string,
    width: number,
    height: number,
    top: number,
    surfaceKind: PonderSurfaceKind,
) => ({
    kind: 'synthetic' as const,
    rect: { left: 0.5, top, width, height, anchorX: 'center' as const },
    role: 'surface' as const,
    labelKey,
    surfaceKind,
    // 這幾塊面板都是某個動作開啟的結果，等對應的 reveal 步驟才出現。
    startsHidden: true,
});

/**
 * 第一章：這條膠囊上都有什麼，以及為什麼它和別的播放器長得不一樣。
 *
 * 放在最前面是因為後面幾章講的都是「這一處和您預期的不同」，而不同之於什麼，
 * 得先把這條膠囊整個交代一遍才說得清。
 */
const barBasics: PonderSceneScript = {
    id: 'player-bar-basics',
    titleKey: 'ponder.scenes.playerBarBasics',
    anchors: BAR_ANCHORS,
    steps: [
        { kind: 'highlight', id: 'showBar', anchor: 'bar', intensity: [0, 0.35], durationMs: 520, keyframe: true },
        {
            kind: 'caption',
            id: 'intro',
            textKey: 'ponder.captions.playerBar.basicsIntro',
            pointTo: { anchor: 'bar' },
            durationMs: 4600,
            withPrevious: true,
        },
        { kind: 'pause', id: 'readIntro' },

        // 整條的高亮到這裡退場，後面幾處才看得出被單獨點名。
        { kind: 'highlight', id: 'dimBar', anchor: 'bar', intensity: [0.35, 0], durationMs: 420, keyframe: true },
        { kind: 'highlight', id: 'markPlay', anchor: 'play', intensity: [0, 0.9], durationMs: 420, withPrevious: true },
        {
            kind: 'caption',
            id: 'play',
            textKey: 'ponder.captions.playerBar.basicsPlay',
            pointTo: { anchor: 'play' },
            durationMs: 4200,
            withPrevious: true,
        },
        { kind: 'pause', id: 'readPlay' },

        { kind: 'cursor', id: 'hoverTitle', to: { anchor: 'title' }, durationMs: 620, keyframe: true },
        { kind: 'surfaceState', id: 'titleNav', anchor: 'bar', state: 'title-hovered', durationMs: 460 },
        {
            kind: 'caption',
            id: 'title',
            textKey: 'ponder.captions.playerBar.basicsTitle',
            pointTo: { anchor: 'title' },
            durationMs: 5200,
            withPrevious: true,
        },
        { kind: 'pause', id: 'readTitle' },

        {
            kind: 'drag',
            id: 'seek',
            from: { anchor: 'progress', x: 0.42, y: 0.3 },
            to: { anchor: 'progress', x: 0.72, y: 0.3 },
            durationMs: 900,
            keyframe: true,
        },
        {
            kind: 'caption',
            id: 'progress',
            textKey: 'ponder.captions.playerBar.basicsProgress',
            pointTo: { anchor: 'progress' },
            durationMs: 4600,
            withPrevious: true,
        },
        { kind: 'pause', id: 'readProgress' },

        { kind: 'highlight', id: 'markSlots', anchor: 'primarySlot', intensity: [0, 0.9], durationMs: 420, keyframe: true },
        { kind: 'highlight', id: 'markSlots2', anchor: 'secondarySlot', intensity: [0, 0.9], durationMs: 420, withPrevious: true },
        {
            kind: 'caption',
            id: 'slots',
            textKey: 'ponder.captions.playerBar.basicsSlots',
            pointTo: { anchor: 'slots' },
            durationMs: 5000,
            withPrevious: true,
        },
        { kind: 'pause', id: 'readSlots' },

        // 高亮是骨架層畫的，不在合成介面裡 —— 膠囊收起來它們不會跟著走，得顯式熄掉。
        { kind: 'highlight', id: 'dimPlay', anchor: 'play', intensity: [0.9, 0], durationMs: 420, keyframe: true },
        { kind: 'highlight', id: 'dimPrimary', anchor: 'primarySlot', intensity: [0.9, 0], durationMs: 420, withPrevious: true },
        { kind: 'highlight', id: 'dimSecondary', anchor: 'secondarySlot', intensity: [0.9, 0], durationMs: 420, withPrevious: true },
        { kind: 'surfaceState', id: 'collapse', anchor: 'bar', state: 'collapsed', durationMs: 620, withPrevious: true },
        {
            kind: 'caption',
            id: 'collapsed',
            textKey: 'ponder.captions.playerBar.basicsCollapsed',
            pointTo: { anchor: 'bar' },
            durationMs: 4400,
            withPrevious: true,
        },
        { kind: 'pause', id: 'readCollapsed' },

        // 「只有懸停才展開」是錯的：暫停且不在首頁時它自己就展開著。少了這一句，
        // 暫停時看到一條完整膠囊的人會以為是別的什麼把它撐開了。
        {
            kind: 'caption',
            id: 'autoExpand',
            textKey: 'ponder.captions.playerBar.basicsAutoExpand',
            pointTo: { anchor: 'bar' },
            durationMs: 6200,
            keyframe: true,
        },
        { kind: 'pause', id: 'settle' },
    ],
};

/**
 * 第二章：指標停一下，上方浮出一排快捷操作；最右那顆把命令視窗從膠囊原地長出來。
 *
 * 單獨成章，而不是塞進第一章：浮出來的那排和長出來的視窗都只能放出來、收不回去，
 * 放在第一章裡，後面「移開指標收成一根進度條」那一步會被它們蓋著。
 */
const quickActions: PonderSceneScript = {
    id: 'player-bar-quick-actions',
    titleKey: 'ponder.scenes.playerBarQuickActions',
    anchors: {
        ...BAR_ANCHORS,
        /** 膠囊正上方那一排，比膠囊窄得多，也是一條膠囊。 */
        quickActions: {
            kind: 'synthetic',
            rect: { left: 0.5, top: 0.535, width: 0.3, height: 0.065, anchorX: 'center' },
            role: 'surface',
            surfaceKind: 'capsule-quick-actions',
            radius: '9999px',
            labelKey: 'ponder.anchors.playerBar.quickActions',
            startsHidden: true,
        },
        paletteButton: {
            kind: 'relative',
            from: 'quickActions',
            rect: Q.paletteButton,
            role: 'region',
            labelKey: 'ponder.anchors.playerBar.paletteButton',
        },
        /**
         * 從膠囊長出來的視窗：下沿和膠囊齊平，往上長，比膠囊略寬 —— 真實的也是，膠囊這時整條讓開。
         * 宣告在那一排後面，畫在它上面。
         */
        capsulePalette: {
            kind: 'synthetic',
            rect: { left: 0.5, top: 0.27, width: 0.66, height: 0.48, anchorX: 'center' },
            role: 'surface',
            surfaceKind: 'capsule-palette',
            labelKey: 'ponder.anchors.playerBar.capsulePalette',
            startsHidden: true,
        },
    },
    steps: [
        { kind: 'cursor', id: 'rest', to: { anchor: 'title' }, durationMs: 620, keyframe: true },
        { kind: 'reveal', id: 'rowFloats', anchor: 'quickActions', transition: 'slide-up', durationMs: 420 },
        {
            kind: 'caption',
            id: 'intro',
            textKey: 'ponder.captions.playerBar.quickIntro',
            pointTo: { anchor: 'quickActions' },
            durationMs: 6200,
            withPrevious: true,
        },
        { kind: 'pause', id: 'readIntro' },

        { kind: 'cursor', id: 'pressPalette', to: { anchor: 'paletteButton' }, press: 'tap', durationMs: 620, keyframe: true },
        { kind: 'reveal', id: 'paletteGrows', anchor: 'capsulePalette', transition: 'slide-up', durationMs: 520 },
        {
            kind: 'caption',
            id: 'palette',
            textKey: 'ponder.captions.playerBar.quickPalette',
            pointTo: { anchor: 'capsulePalette' },
            durationMs: 5400,
            withPrevious: true,
        },
        { kind: 'pause', id: 'readPalette' },

        {
            kind: 'caption',
            id: 'otherWays',
            textKey: 'ponder.captions.playerBar.quickOther',
            pointTo: { anchor: 'capsulePalette' },
            durationMs: 5000,
            keyframe: true,
        },
        { kind: 'pause', id: 'settle' },
    ],
};

/** 第三章：整條可以拖著改高度，但要先進定位模式。 */
const adjustHeight: PonderSceneScript = {
    id: 'player-bar-height',
    titleKey: 'ponder.scenes.playerBarHeight',
    action: {
        kind: 'openSettings',
        anchorId: 'bottomUiSettings',
        labelKey: 'ponder.actions.openBottomUiSettings',
    },
    anchors: {
        ...BAR_ANCHORS,
        /** 抬高之後它會在的位置，由當前位置向上推導。 */
        raised: {
            kind: 'derived',
            from: 'bar',
            at: { anchor: 'bar', x: 0.5, y: 0.5, offset: { y: -150 } },
            size: { width: 360, height: 56 },
            role: 'rail',
            // 落點是拖上去之後才有的，先擺在那裡等於劇透。
            startsHidden: true,
        },
        // 演的是設定裡那一組，因為章節底下那個快速入口按鈕去的正是這裡。
        settings: centeredSurface('ponder.anchors.playerBar.bottomUiSettings', 0.42, 0.26, 0.10, 'bottom-ui-settings'),
    },
    steps: [
        { kind: 'highlight', id: 'showBar', anchor: 'bar', intensity: [0, 0.6], durationMs: 460 },
        {
            kind: 'caption',
            id: 'intro',
            textKey: 'ponder.captions.playerBar.heightIntro',
            pointTo: { anchor: 'bar' },
            durationMs: 3400,
            withPrevious: true,
        },
        { kind: 'pause', id: 'readIntro' },

        { kind: 'reveal', id: 'settingsOpens', anchor: 'settings', transition: 'zoom', durationMs: 520, keyframe: true },
        {
            kind: 'caption',
            id: 'settings',
            textKey: 'ponder.captions.playerBar.heightSettings',
            pointTo: { anchor: 'settings' },
            durationMs: 6200,
            withPrevious: true,
        },
        { kind: 'pause', id: 'readSettings' },

        { kind: 'cursor', id: 'grab', to: { anchor: 'bar' }, press: 'down', durationMs: 420, keyframe: true },
        { kind: 'drag', id: 'lift', from: { anchor: 'bar' }, to: { anchor: 'raised' }, durationMs: 900, ease: 'outCubic' },
        { kind: 'reveal', id: 'ghost', anchor: 'raised', transition: 'slide-up', durationMs: 900, withPrevious: true },
        {
            kind: 'caption',
            id: 'drag',
            textKey: 'ponder.captions.playerBar.heightDrag',
            pointTo: { anchor: 'raised' },
            durationMs: 3600,
            withPrevious: true,
        },
        { kind: 'pause', id: 'settle' },
    ],
};

/**
 * 第四章：右邊那兩個位置的按鈕可以換，而且就在按鈕上換。
 *
 * 演的是按住：外圈畫滿、正上方彈出浮層。右鍵是同一件事，字幕裡一句帶過；
 * 章節底下的按鈕仍然去設定裡那一組，那裡能一次改兩個。
 */
const swappableSlots: PonderSceneScript = {
    id: 'player-bar-slots',
    titleKey: 'ponder.scenes.playerBarSlots',
    action: {
        kind: 'openSettings',
        anchorId: 'bottomUiSettings',
        labelKey: 'ponder.actions.openSlotPicker',
    },
    anchors: {
        ...BAR_ANCHORS,
        /** 彈在第一個槽位正上方的浮層，和真實的一樣貼著膠囊上沿。 */
        picker: {
            kind: 'synthetic',
            rect: { left: 0.735, top: 0.33, width: 0.25, height: 0.27, anchorX: 'center' },
            role: 'surface',
            surfaceKind: 'slot-picker',
            labelKey: 'ponder.anchors.playerBar.picker',
            startsHidden: true,
        },
    },
    steps: [
        { kind: 'highlight', id: 'markPrimary', anchor: 'primarySlot', intensity: [0, 1], durationMs: 460, keyframe: true },
        { kind: 'highlight', id: 'markSecondary', anchor: 'secondarySlot', intensity: [0, 1], durationMs: 460, withPrevious: true },
        {
            kind: 'caption',
            id: 'intro',
            textKey: 'ponder.captions.playerBar.slotsIntro',
            pointTo: { anchor: 'slots' },
            durationMs: 3400,
            withPrevious: true,
        },
        { kind: 'pause', id: 'readIntro' },

        { kind: 'cursor', id: 'pressDown', to: { anchor: 'primarySlot' }, press: 'down', durationMs: 620, keyframe: true },
        { kind: 'surfaceState', id: 'holding', anchor: 'bar', state: 'slots-holding', durationMs: 500 },
        {
            kind: 'caption',
            id: 'hold',
            textKey: 'ponder.captions.playerBar.slotsHold',
            pointTo: { anchor: 'primarySlot' },
            durationMs: 3600,
            withPrevious: true,
        },
        { kind: 'pause', id: 'readHold' },

        { kind: 'reveal', id: 'openPicker', anchor: 'picker', transition: 'zoom', durationMs: 460, keyframe: true },
        {
            kind: 'caption',
            id: 'pick',
            textKey: 'ponder.captions.playerBar.slotsPick',
            pointTo: { anchor: 'picker' },
            durationMs: 5600,
            withPrevious: true,
        },
        { kind: 'pause', id: 'readPick' },

        {
            kind: 'caption',
            id: 'suggest',
            textKey: 'ponder.captions.playerBar.slotsSuggest',
            pointTo: { anchor: 'slots' },
            durationMs: 4800,
            keyframe: true,
        },
        { kind: 'pause', id: 'settle' },
    ],
};

/**
 * 第五章：隨機不是一個模式。
 *
 * 不按「槽位裡此刻放著隨機嗎」來篩：沒把它放上去的人更需要知道這裡的隨機和別處不一樣，
 * 合成介面直接把第一個槽位換成隨機按鈕。
 */
const shuffleIsOneShot: PonderSceneScript = {
    id: 'player-bar-shuffle',
    titleKey: 'ponder.scenes.playerBarShuffle',
    anchors: {
        ...BAR_ANCHORS,
        queue: centeredSurface('ponder.anchors.playerBar.queue', 0.34, 0.34, 0.11, 'queue'),
    },
    steps: [
        { kind: 'surfaceState', id: 'putShuffle', anchor: 'bar', state: 'slots-shuffle', durationMs: 420, keyframe: true },
        { kind: 'highlight', id: 'showQueue', anchor: 'queue', intensity: [0, 0.5], durationMs: 460, withPrevious: true },
        {
            kind: 'caption',
            id: 'intro',
            textKey: 'ponder.captions.playerBar.shuffleIntro',
            pointTo: { anchor: 'primarySlot' },
            durationMs: 3600,
            withPrevious: true,
        },
        { kind: 'pause', id: 'readIntro' },

        { kind: 'cursor', id: 'press', to: { anchor: 'primarySlot' }, press: 'tap', durationMs: 620, keyframe: true },
        { kind: 'highlight', id: 'queueShuffles', anchor: 'queue', intensity: [0.5, 1], durationMs: 700 },
        {
            kind: 'caption',
            id: 'once',
            textKey: 'ponder.captions.playerBar.shuffleOnce',
            pointTo: { anchor: 'queue' },
            durationMs: 4200,
            withPrevious: true,
        },
        { kind: 'pause', id: 'settle' },
    ],
};

/** 第六章：沒有常駐音量條。同樣不按槽位篩。 */
const volumeInPalette: PonderSceneScript = {
    id: 'player-bar-volume',
    titleKey: 'ponder.scenes.playerBarVolume',
    anchors: {
        ...BAR_ANCHORS,
        volumeSurface: centeredSurface('ponder.anchors.playerBar.volumeSurface', 0.4, 0.22, 0.14, 'volume'),
    },
    steps: [
        { kind: 'surfaceState', id: 'putVolume', anchor: 'bar', state: 'slots-volume', durationMs: 420, keyframe: true },
        {
            kind: 'caption',
            id: 'intro',
            textKey: 'ponder.captions.playerBar.volumeIntro',
            pointTo: { anchor: 'primarySlot' },
            durationMs: 3400,
            withPrevious: true,
        },
        { kind: 'pause', id: 'readIntro' },

        { kind: 'cursor', id: 'press', to: { anchor: 'primarySlot' }, press: 'tap', durationMs: 620, keyframe: true },
        { kind: 'reveal', id: 'surfaceOpens', anchor: 'volumeSurface', transition: 'zoom', durationMs: 520 },
        {
            kind: 'caption',
            id: 'opens',
            textKey: 'ponder.captions.playerBar.volumeOpens',
            pointTo: { anchor: 'volumeSurface' },
            durationMs: 3800,
            withPrevious: true,
        },
        { kind: 'pause', id: 'settle' },
    ],
};

export default {
    id: 'player-bar',
    titleKey: 'ponder.targets.playerBar',
    category: 'playback',
    summaryKey: 'ponder.summaries.player_bar',
    hoverSelector: '[data-ponder="player-bar"]',
    // 已經在定位模式裡了就不必教了，那時整條膠囊本來就是個被拖的物體。
    isAvailable: () => !usePlayerBottomBarLayoutStore.getState().isPositioning,
    scenes: [barBasics, quickActions, adjustHeight, swappableSlots, shuffleIsOneShot, volumeInPalette],
} satisfies PonderTargetDefinition;
