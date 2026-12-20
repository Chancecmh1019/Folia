// src/components/shared/overlayEntranceMotion.ts
// 全屏覆蓋層的進出場：底襯淡入淡出，內容從略低、略小的位置托上來。
//
// 抽成一份是因為它決定的是「一層東西蓋到應用上」這件事本身該有的節奏，而不是某個彈窗自己的
// 性格。設定面板、歌詞偏移、Lab 這幾處各自抄了一份幾乎一樣的數值，新的覆蓋層一律用這裡的，
// 免得同一個動作在不同入口有不同的手感。
//
// @note 覆蓋層的退場必須有東西撐著它多留這 280ms —— 條件為假就直接 return null 的寫法
// 拿不到 exit，要把 AnimatePresence 包在那個條件外面。

export const OVERLAY_TRANSITION = {
    // 和 GlobalLyricOffsetModal 用的是同一組數：這套曲線已經是儲存庫裡覆蓋層的既有手感。
    duration: 0.28,
    ease: [0.22, 1, 0.36, 1] as const,
};

/** 關了微動效時留的那一份：只淡入淡出，不做位移和縮放。 */
export const OVERLAY_CALM_TRANSITION = {
    duration: 0.12,
    ease: 'linear' as const,
};

export const overlayBackdropMotion = {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    exit: { opacity: 0 },
};

export const overlayPanelMotion = {
    initial: { opacity: 0, y: 18, scale: 0.985 },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: { opacity: 0, y: 12, scale: 0.99 },
};

/** 微動效關掉時，內容層退化成純淡入淡出。 */
export const overlayPanelCalmMotion = {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    exit: { opacity: 0 },
};

/** 按當前微動效設定挑一組內容層動畫。 */
export const overlayPanelMotionFor = (calm: boolean) => (
    calm
        ? { ...overlayPanelCalmMotion, transition: OVERLAY_CALM_TRANSITION }
        : { ...overlayPanelMotion, transition: OVERLAY_TRANSITION }
);
