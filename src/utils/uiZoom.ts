// src/utils/uiZoom.ts
// 介面縮放（#1264）的擋位：主視窗整頁按固定的幾個百分比縮放，關掉就是 100%。

/** 可選的擋位（百分比）。100% 不在裡面：關掉開關就是 100%。 */
export const UI_ZOOM_STEPS = [50, 67, 75, 80, 90, 110, 125, 150] as const;

export type UiZoomStep = typeof UI_ZOOM_STEPS[number];

/** 第一次開啟開關時用的擋位：系統縮放調得大、介面顯得擠，多半是想縮小一點。 */
export const DEFAULT_UI_ZOOM_STEP: UiZoomStep = 80;

/** 存著的值讀成一個擋位；不是擋位（舊值、手改的值）時為 null。 */
export const readUiZoomStep = (value: unknown): UiZoomStep | null => {
    const percent = typeof value === 'number' ? value : Number(value);
    return (UI_ZOOM_STEPS as readonly number[]).includes(percent) ? percent as UiZoomStep : null;
};

/** 開關和擋位合成頁面的縮放倍數。 */
export const resolveUiZoomFactor = (enabled: boolean, step: UiZoomStep): number => (enabled ? step / 100 : 1);

/**
 * 放大或縮小一擋後的開關和擋位。100% 夾在 90% 和 110% 之間，走到它就是關掉開關（擋位留著，
 * 下次開啟還是它）；已經在最大或最小一擋時為 null。
 */
export const stepUiZoom = (
    enabled: boolean,
    step: UiZoomStep,
    direction: 1 | -1,
): { enabled: boolean; step: UiZoomStep } | null => {
    const ladder = [...UI_ZOOM_STEPS, 100].sort((a, b) => a - b);
    const index = ladder.indexOf(enabled ? step : 100) + direction;
    if (index < 0 || index >= ladder.length) return null;
    const next = ladder[index];
    return next === 100 ? { enabled: false, step } : { enabled: true, step: next as UiZoomStep };
};
