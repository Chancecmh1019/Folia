import { useVisualizerSettingsStore } from '../../stores/useVisualizerSettingsStore';
import { VISUALIZER_REGISTRY, getVisualizerRegistryEntry, type VisualizerRegistryEntry } from './registry';

// src/components/visualizer/prewarmVisualizers.ts
// 讓啟動慢的歌詞樣式提前準備（entry 的 `prewarm`，definition.ts；比如霧箋在後臺先編著色器），分兩檔：
// - 儲存的樣式：應用一啟動就調（首屏載入遮罩還在），它馬上要掛上；
// - 聲明瞭 `prewarmWhenIdle` 的其他樣式：首屏出來後再等一會兒，頁面空閒時調，第一次切過去時就不用現準備。
// 都在主窗口裡，各調一次。

/** 首屏出來後先等這麼久再找空閒：啟動時的載入、首屏的佈局和圖片解碼先做完。 */
const IDLE_DELAY_MS = 2500;
/** 一直不空閒時最多再等這麼久，到點照樣調。 */
const IDLE_TIMEOUT_MS = 10_000;

const run = (entry: VisualizerRegistryEntry) => {
    try {
        entry.prewarm?.();
    } catch (error) {
        console.warn(`[Visualizer] prewarm of ${entry.mode} failed`, error);
    }
};

/** 儲存的那個樣式：主視窗啟動時調一次（bootstrap.tsx）。 */
export const prewarmSavedVisualizer = (): void => {
    const { visualizerMode } = useVisualizerSettingsStore.getState();
    const entry = getVisualizerRegistryEntry(visualizerMode);
    // 存著的模式沒註冊時登入檔退回預設樣式：那不是儲存的樣式，不替它準備
    if (entry.mode !== visualizerMode) return;
    run(entry);
};

let idleScheduled = false;

/** 其他聲明瞭 `prewarmWhenIdle` 的樣式：首屏掛好時調（bootstrap.tsx），過一會兒等頁面空閒再準備；再調（StrictMode 下 effect 跑兩遍）不再排。 */
export const prewarmVisualizersWhenIdle = (): void => {
    if (idleScheduled) return;
    idleScheduled = true;
    setTimeout(() => {
        const start = () => {
            const saved = useVisualizerSettingsStore.getState().visualizerMode;
            // 儲存的樣式啟動時已經準備過
            for (const entry of VISUALIZER_REGISTRY) if (entry.prewarmWhenIdle && entry.mode !== saved) run(entry);
        };
        if (typeof globalThis.requestIdleCallback === 'function') globalThis.requestIdleCallback(start, { timeout: IDLE_TIMEOUT_MS });
        else start();
    }, IDLE_DELAY_MS);
};
