import { useAppViewStore } from '../../../../stores/useAppViewStore';
import {
    PANEL_SLIDE_CLAMP_PX,
    PANEL_SLIDE_TRACK_BASE_PX,
    PANEL_SLIDE_TRIGGER_PX,
} from '../../../../utils/panelSlideGesture';
import type { PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/panel/panelSlide.target.ts
// 側邊面板切換按鈕：一個看起來只是普通按鈕、實際上還能向左滑的控制元件。
// 三個場景對應三條真實路徑：滑鼠左滑、觸屏邊緣熱區、鍵盤 S。
//
// 錨點裡只有 toggle 是量真實 DOM 的（連圓角一起量，所以骨架是個圓按鈕而不是方塊）。
// 滑軌雖然在 DOM 裡，但常態 opacity-0、寬度寫死，幾何完全由按鈕決定 ——
// 推導比查詢穩，還不受它顯隱狀態影響。尺寸全部來自 utils/panelSlideGesture 的共享常量。
//
// 字幕時長按中文閱讀速度給：一句十幾個字，2.8~3.4 秒才讀得完還有餘裕，
// 短了會逼著人用 ← 倒回去重看。

const SLIDE_ANCHORS = {
    /** 真實按鈕，48×48 圓形。 */
    toggle: {
        kind: 'dom',
        selector: '[data-testid="panel-toggle"] button',
        role: 'control',
        labelKey: 'ponder.anchors.panelSlide.toggle',
    },
    /** 滑軌：按鈕向左擴一個按鈕寬。 */
    track: {
        kind: 'derived',
        from: 'toggle',
        expand: { left: PANEL_SLIDE_TRACK_BASE_PX },
        role: 'rail',
        labelKey: 'ponder.anchors.panelSlide.track',
        // 滑軌包著按鈕，兩個標籤都放上方會疊字。
        labelPlacement: 'below',
    },
    /** 滑軌左端那枚半透明 Command 圖示。 */
    trackGlyph: {
        kind: 'derived',
        from: 'track',
        at: { anchor: 'track', x: 0, y: 0.5, offset: { x: 14 } },
        size: { width: 14, height: 14 },
        role: 'control',
    },
    /** 觸發判定線：按鈕中心左移一個觸發閾值。 */
    threshold: {
        kind: 'derived',
        from: 'toggle',
        at: { anchor: 'toggle', x: 0.5, y: 0.5, offset: { x: -PANEL_SLIDE_TRIGGER_PX } },
        size: { width: 2, height: 56 },
        role: 'marker',
        // 不標名字：它和按鈕、滑軌擠在同一小塊地方，三個標籤必然疊字。
        // 這根線是什麼，由指著它的那句字幕講。
    },
    /**
     * 命令面板此刻不在場，按視口比例合成。這個手柄在播放頁上，那裡有歌時控制條在，
     * 面板從控制條原地往上長 —— 所以畫在下方、輸入行在底。
     */
    palette: {
        kind: 'synthetic',
        rect: { left: 0.5, top: 0.48, width: 0.44, height: 0.44, anchorX: 'center' },
        role: 'surface',
        surfaceKind: 'capsule-palette',
        labelKey: 'ponder.anchors.panelSlide.palette',
        // 面板是滑動越線或按 S 之後才打開的，一進場就擺著的話字幕在講一件已經發生的事。
        startsHidden: true,
    },
} satisfies PonderSceneScript['anchors'];

const slideToPalette: PonderSceneScript = {
    id: 'panel-slide-to-palette',
    titleKey: 'ponder.scenes.panelSlideToPalette',
    anchors: SLIDE_ANCHORS,
    steps: [
        { kind: 'highlight', id: 'revealTrack', anchor: 'track', intensity: [0, 0.5], durationMs: 460 },
        { kind: 'highlight', id: 'revealGlyph', anchor: 'trackGlyph', durationMs: 460, withPrevious: true },
        {
            kind: 'caption',
            id: 'intro',
            textKey: 'ponder.captions.panelSlide.intro',
            pointTo: { anchor: 'track' },
            durationMs: 3000,
            withPrevious: true,
        },
        { kind: 'pause', id: 'readIntro' },

        { kind: 'cursor', id: 'approach', from: { anchor: 'toggle', y: 3.2 }, to: { anchor: 'toggle' }, durationMs: 560, ease: 'outCubic' },
        { kind: 'cursor', id: 'grab', to: { anchor: 'toggle' }, press: 'down', durationMs: 200, keyframe: true },
        {
            kind: 'caption',
            id: 'grabbed',
            textKey: 'ponder.captions.panelSlide.grabbed',
            pointTo: { anchor: 'toggle' },
            durationMs: 2600,
            withPrevious: true,
        },
        { kind: 'pause', id: 'held' },

        // 拖動本體。軌道填充、判定線、字幕掛在同一段時間上 —— 三者同時發生才是這條手勢的樣子。
        { kind: 'drag', id: 'drag', from: { anchor: 'toggle' }, to: { anchor: 'toggle', offset: { x: -PANEL_SLIDE_CLAMP_PX } }, durationMs: 900, ease: 'outCubic', keyframe: true },
        { kind: 'highlight', id: 'trackFill', anchor: 'track', intensity: [0.5, 1], durationMs: 900, withPrevious: true },
        { kind: 'highlight', id: 'thresholdLine', anchor: 'threshold', intensity: [0, 1], durationMs: 900, withPrevious: true },
        {
            kind: 'caption',
            id: 'threshold',
            textKey: 'ponder.captions.panelSlide.threshold',
            pointTo: { anchor: 'threshold' },
            durationMs: 3400,
            withPrevious: true,
        },

        // 停在觸發點上，讓「36px 就夠了，44px 只是夾緊上限」看得清。
        { kind: 'pause', id: 'atThreshold', dwellMs: 1600 },

        { kind: 'cursor', id: 'release', to: { anchor: 'toggle', offset: { x: -PANEL_SLIDE_CLAMP_PX } }, press: 'up', durationMs: 200 },
        { kind: 'reveal', id: 'paletteOpens', anchor: 'palette', transition: 'slide-up', durationMs: 460, keyframe: true },
        {
            kind: 'caption',
            id: 'outcome',
            textKey: 'ponder.captions.panelSlide.outcome',
            pointTo: { anchor: 'palette' },
            durationMs: 3000,
            withPrevious: true,
        },
        { kind: 'pause', id: 'settle' },
    ],
};

const touchEdgeHotspot: PonderSceneScript = {
    id: 'panel-slide-edge-hotspot',
    titleKey: 'ponder.scenes.panelSlideEdgeHotspot',
    anchors: SLIDE_ANCHORS,
    steps: [
        {
            kind: 'caption',
            id: 'intro',
            textKey: 'ponder.captions.panelSlide.hotspotIntro',
            pointTo: { anchor: 'toggle' },
            durationMs: 3000,
        },
        { kind: 'pause', id: 'readIntro' },
        { kind: 'cursor', id: 'tapEdge', from: { anchor: 'toggle', x: 4 }, to: { anchor: 'toggle', x: 1.2 }, press: 'tap', durationMs: 620, keyframe: true },
        { kind: 'highlight', id: 'trackAppears', anchor: 'track', intensity: [0, 0.8], durationMs: 420 },
        {
            kind: 'caption',
            id: 'revealed',
            textKey: 'ponder.captions.panelSlide.hotspotRevealed',
            pointTo: { anchor: 'track' },
            durationMs: 3200,
            withPrevious: true,
        },
        { kind: 'pause', id: 'settle' },
    ],
};

const keyboardShortcut: PonderSceneScript = {
    id: 'panel-slide-keyboard',
    titleKey: 'ponder.scenes.panelSlideKeyboard',
    anchors: SLIDE_ANCHORS,
    steps: [
        { kind: 'caption', id: 'intro', textKey: 'ponder.captions.panelSlide.keyboardIntro', durationMs: 2400 },
        { kind: 'pause', id: 'readIntro' },
        { kind: 'keypress', id: 'pressS', keys: ['Mod K'], at: 'bottom', durationMs: 1400, keyframe: true },
        { kind: 'reveal', id: 'paletteOpens', anchor: 'palette', transition: 'slide-up', durationMs: 460 },
        {
            kind: 'caption',
            id: 'outcome',
            textKey: 'ponder.captions.panelSlide.keyboardOutcome',
            pointTo: { anchor: 'palette' },
            durationMs: 3000,
            withPrevious: true,
        },
        { kind: 'pause', id: 'settle' },
    ],
};

export default {
    id: 'panel-slide',
    titleKey: 'ponder.targets.panelSlide',
    category: 'playback',
    summaryKey: 'ponder.summaries.panel_slide',
    hoverSelector: '[data-testid="panel-toggle"]',
    // canSlideOpenCommandPalette = !isOpen && ...（UnifiedPanel.tsx:300）。
    // 面板展開時這條手勢本身是關的，此時教它等於教一個按不動的東西。
    isAvailable: () => !useAppViewStore.getState().isPanelOpen,
    scenes: [slideToPalette, touchEdgeHotspot, keyboardShortcut],
} satisfies PonderTargetDefinition;
