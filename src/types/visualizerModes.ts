import type { VisualizerBackgroundMode, VisualizerMode } from '../types';

// src/types/visualizerModes.ts
// 內建模式 id 的權威清單，以及只需要「這個字串是不是合法模式」時該用的判定。
//
// 執行時真正的登入檔是 components/visualizer/registry.tsx，它用 import.meta.glob 從各模式的
// entry.tsx 發現成員——那是唯一能包含 mod 投稿模式的來源，但也會 eager 拉進全部 renderer
// （183 個模組，含 three.js）。store、同步 schema、OBS 短碼解析都只是在校驗一個字串，
// 不該為此扛整個 visualizer 層，也不該讓葉子層反向依賴 UI。
//
// 清單靜態寫在這裡，但**不靠人去同步**：registry 初始化時斷言 glob 發現的集合與這裡逐字相等，
// 對不上就拋錯（assertBuiltinVisualizerModes）。漏加一個模式會當場炸，不會像舊文件那樣
// 悄悄少兩個。

export const BUILTIN_VISUALIZER_MODES = [
    'cadenza',
    'cappella',
    'claddagh',
    'classic',
    'diorama',
    'director',
    'nebbia',
    'fume',
    'hanabi',
    'lumiere',
    'machi',
    'metaphor',
    'monet',
    'partita',
    'pendolo',
    'sonnet',
    'still',
    'tempera',
    'tilt',
    'tune',
] as const;

export const BUILTIN_VISUALIZER_BACKGROUND_MODES = [
    'common',
    'latent',
    'monet',
    'nomand',
    'sora',
    'url',
] as const;

export const DEFAULT_VISUALIZER_MODE: VisualizerMode = 'classic';
export const DEFAULT_VISUALIZER_BACKGROUND_MODE: VisualizerBackgroundMode = 'latent';

const VISUALIZER_MODE_SET: ReadonlySet<string> = new Set(BUILTIN_VISUALIZER_MODES);
const VISUALIZER_BACKGROUND_MODE_SET: ReadonlySet<string> = new Set(BUILTIN_VISUALIZER_BACKGROUND_MODES);

// mod 投稿的模式 id 一律帶 `mod:` 字首（由載入器加上），所以內建判定不會誤判它們為合法，
// 也不會把它們當成未知值——兩者結構上可區分。需要認 mod 模式的地方用 registry 的
// hasVisualizerMode，它查的是活登入檔。
export const isBuiltinVisualizerMode = (mode: unknown): mode is VisualizerMode =>
    typeof mode === 'string' && VISUALIZER_MODE_SET.has(mode);

// 背景模式的 mod 投稿（Folium registries.backgrounds）同樣帶 `mod:` 字首，所以這個判定只認內建模式；
// 需要認 mod 背景的地方用 background registry 的 hasVisualizerBackgroundMode，它查的是活登入檔。
export const isBuiltinVisualizerBackgroundMode = (mode: unknown): mode is VisualizerBackgroundMode =>
    typeof mode === 'string' && VISUALIZER_BACKGROUND_MODE_SET.has(mode);

// 供兩個 registry 在初始化時自檢。discovered 是 glob 實際發現的模式 id。
export const assertBuiltinModeList = (
    label: string,
    discovered: readonly string[],
    declared: readonly string[],
): void => {
    const missing = discovered.filter(mode => !declared.includes(mode));
    const stale = declared.filter(mode => !discovered.includes(mode));
    if (missing.length === 0 && stale.length === 0) return;
    throw new Error(
        `[${label}] src/types/visualizerModes.ts 的清單與 entry 目錄不一致：`
        + `${missing.length > 0 ? ` 缺少 ${missing.join(', ')}；` : ''}`
        + `${stale.length > 0 ? ` 多出 ${stale.join(', ')}；` : ''}`
        + ' 改完模式目錄請同步這份清單。',
    );
};
