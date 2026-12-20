// src/components/command-palette/capsuleFrame.ts
// 面板從進度條膠囊原地長出來時用到的幾何：開啟那一刻量一次膠囊，算出面板貼底的位置、
// body 在膠囊上方還放得下多高，以及從膠囊形狀展開到整塊面板的 clip-path 起點。

/** 面板最寬 42rem（max-w-2xl），兩側各留 1rem（外層 px-4）。 */
const PANEL_MAX_WIDTH_PX = 672;
const PANEL_SIDE_GUTTER_PX = 16;
/**
 * body 以外佔掉的高度：底部輸入行、頂上的置頂命令列，再留一點到螢幕頂的空。
 * body 只在膠囊抬得很高、視窗又矮時才會被這一項壓低，平時仍是 min(496px, 50vh)。
 */
const PANEL_CHROME_PX = 160;
/** 展開後的面板圓角，和 rounded-3xl 一致。 */
const OPEN_RADIUS_PX = 24;

/** 從膠囊展開、收回膠囊各用多久（秒）。 */
export const CAPSULE_MORPH_DURATION_S = 0.28;
/**
 * 收起時多久把外殼交還給膠囊（毫秒）：比收回動畫略早，膠囊在面板最後那點淡出裡接上，
 * 兩者在同一個位置交叉一下，而不是面板先沒了、膠囊再冒出來，或者兩個一起縮放。
 */
export const CAPSULE_HANDBACK_DELAY_MS = 200;

export type CapsuleFrame = {
    left: number;
    width: number;
    height: number;
    /** 膠囊下沿到視口底的距離：面板下沿貼在這裡。 */
    bottomGap: number;
    viewportWidth: number;
    /**
     * 打開面板的那一下點選落在哪（視口座標）；不是剛點出來的（快捷鍵、打字）為 null。
     * 面板裡要接著拖的控制元件（音量條）按它對齊，點完按鈕不用挪滑鼠就在條上。
     */
    openPointer: { x: number; y: number } | null;
};

/** 點選要在開啟前這麼久之內，才算是它把面板點出來的（毫秒）。 */
const OPEN_POINTER_MAX_AGE_MS = 1000;
let lastPointerUp: { x: number; y: number; at: number } | null = null;

/** 記下最近一次鬆開指標的位置。面板常駐掛載，由它在捕獲階段裝一次。 */
export const installOpenPointerTracker = () => {
    const remember = (event: PointerEvent) => {
        lastPointerUp = { x: event.clientX, y: event.clientY, at: performance.now() };
    };
    window.addEventListener('pointerup', remember, true);
    return () => window.removeEventListener('pointerup', remember, true);
};

const readOpenPointer = () => (
    lastPointerUp && performance.now() - lastPointerUp.at <= OPEN_POINTER_MAX_AGE_MS
        ? { x: lastPointerUp.x, y: lastPointerUp.y }
        : null
);

/** 開啟那一刻量一次膠囊。膠囊不在、沒掛上或沒有尺寸時返回 null，面板回到普通的遮罩樣式。 */
export const readCapsuleFrame = (anchor: HTMLElement | null): CapsuleFrame | null => {
    if (!anchor || !anchor.isConnected || typeof window === 'undefined') {
        return null;
    }
    const rect = anchor.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
        return null;
    }
    return {
        left: rect.left,
        width: rect.width,
        height: rect.height,
        bottomGap: Math.max(0, window.innerHeight - rect.bottom),
        viewportWidth: window.innerWidth,
        openPointer: readOpenPointer(),
    };
};

/** 膠囊模式下 body 的高度：原來的 min(496px, 50vh)，再加上「膠囊上方放得下」這一條。仍由 CSS 解出。 */
export const capsuleBodyHeight = (frame: CapsuleFrame) => (
    `min(496px, 50vh, calc(100vh - ${Math.round(frame.bottomGap + PANEL_CHROME_PX)}px))`
);

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/**
 * 面板外框從膠囊形狀開始的 clip-path：只露出底部膠囊那麼高、那麼寬的一段，圓角是膠囊的半高。
 * 和 PANEL_OPEN_CLIP 的數字個數、單位一一對應，framer-motion 才能逐項插值。
 */
export const capsuleClipPath = (frame: CapsuleFrame) => {
    const panelWidth = Math.min(PANEL_MAX_WIDTH_PX, frame.viewportWidth - PANEL_SIDE_GUTTER_PX * 2);
    const panelLeft = (frame.viewportWidth - panelWidth) / 2;
    const insetLeft = clamp(frame.left - panelLeft, 0, panelWidth);
    const insetRight = clamp(panelWidth - insetLeft - frame.width, 0, panelWidth);
    const round = (value: number) => Math.round(value * 10) / 10;
    return `inset(calc(100% - ${round(frame.height)}px) ${round(insetRight)}px 0px ${round(insetLeft)}px round ${round(frame.height / 2)}px)`;
};

export const PANEL_OPEN_CLIP = `inset(calc(0% - 0px) 0px 0px 0px round ${OPEN_RADIUS_PX}px)`;

/**
 * 匹配列表裡一次方向鍵挪幾格。膠囊模式下列表倒著排（第一名貼著底部的輸入框），
 * 向上鍵是離輸入框更遠、也就是往後一名。
 */
export const listArrowStep = (key: string, isReversed: boolean): number => {
    if (key !== 'ArrowDown' && key !== 'ArrowUp') {
        return 0;
    }
    const step = key === 'ArrowDown' ? 1 : -1;
    return isReversed ? -step : step;
};
