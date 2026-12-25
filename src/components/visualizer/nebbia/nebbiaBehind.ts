import type { VisualizerBackgroundConfig } from '../backgrounds/definition';
import type { VisualizerSharedProps } from '../definition';
import type { VisualizerTuningBundle } from '../tuningRegistry';
import { BEAT_EFFECT_IDS } from '../../../services/beatFx/beatEffects';
import nebbiaTuning from './tuning';
import type { NebbiaBehind, NebbiaTuning, NebbiaWindowScene } from './types';

// src/components/visualizer/nebbia/nebbiaBehind.ts
// 霧箋窗外是什麼：自己畫的雨夜街景，或者共用背景。設定裡選了共用背景，或者播放頁透明（共用背景卸掉、透出桌面）時，
// 霧箋不畫窗外，畫布帶透明通道（nebbiaGl.ts 的 seeThrough）。

/**
 * 霧箋這一幀要不要透出後面：tuning 選了共用背景，或者播放頁透明。樣式小圖（preview/LyricStylePicture.tsx）也把背景標成透明
 * 來表示「不畫背景」，預覽裡不算播放頁透明，小圖照樣是街景。
 */
export const nebbiaSeesThrough = (tuning: NebbiaTuning, background: VisualizerBackgroundConfig | undefined, isPreview = false) => (
    tuning.behind === 'backdrop' || (!isPreview && Boolean(background?.transparent))
);

/**
 * 窗外选的那套要按哪套着色器画：雪夜街道和细雨都市一样走街景（楼群、霓虹、车灯都是同一套，只是雨换成雪），
 * 共用背景时水珠里也折射街景；透明时水族箱照旧折射水族箱。外壳和着色器预热都用它，别在两处各写一遍。
 */
export const nebbiaWindowScene = (behind: NebbiaBehind): NebbiaWindowScene => (
    behind === 'aquarium' ? 'aquarium' : behind === 'snowNight' ? 'snowNight' : 'night'
);

/** entry.tsx 的 background：透出后面时照常画共用背景，画街景时不要（标成透明，背景层就什么都不画）。 */
export const nebbiaBackgroundConfig = (props: VisualizerSharedProps): VisualizerBackgroundConfig | undefined => (
    nebbiaSeesThrough(nebbiaTuning.read(props.visualizerTunings), props.background, props.isPreviewMode)
        ? props.background
        : { ...props.background, transparent: true }
);

/** entry.tsx 的 showsBackground：不算播放頁透明（beatClockTargets.ts 自己算），只看窗外選沒選共用背景。 */
export const nebbiaShowsBackground = (tunings: VisualizerTuningBundle) => (
    nebbiaSeesThrough(nebbiaTuning.read(tunings), undefined)
);

/**
 * entry.tsx 的 beatEffectOnScreen：「舞潮踏拍」只在窗外選水族箱時算（選了共用背景時窗外不畫）；
 * 「疏雨輕車」的雨打在雨窗玻璃上、車只在不畫水族箱時顛：畫水族箱又是凝露玻璃時兩樣都沒有，不算（不為它分離音軌）；
 * 播放頁透明時透出後面，水珠裡折射的還是選的窗外（水族箱照樣算），所以不看頁面透不透明。
 */
export const nebbiaBeatEffectOnScreen = (effectId: string, tunings: VisualizerTuningBundle) => {
    const { behind, glass } = nebbiaTuning.read(tunings);
    if (effectId === BEAT_EFFECT_IDS.nebbiaAquaBeat) return behind === 'aquarium';
    if (effectId === BEAT_EFFECT_IDS.nebbiaSnowRide) return behind === 'snowNight';
    if (effectId === BEAT_EFFECT_IDS.nebbiaDrizzleRide) return behind !== 'snowNight' && (behind !== 'aquarium' || glass === 'rain');
    return true;
};
