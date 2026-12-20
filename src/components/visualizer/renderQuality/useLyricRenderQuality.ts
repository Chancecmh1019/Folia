import { useMemo } from 'react';
import type { LyricRenderOverride, LyricRenderQuality } from '../../../types';
import { resolveLyricRenderQuality } from '../../../utils/lyricRenderQuality';
import { useGlobalLyricRenderQuality, useLyricRenderQualityPin } from './lyricRenderQualityPin';

// src/components/visualizer/renderQuality/useLyricRenderQuality.ts
// 歌詞樣式的渲染器取自己實際用的解析度倍數與抗鋸齒：全域性擋位（「動畫與效能」）疊上樣式 tuning 裡的覆蓋。
// 全域性擋位改了、覆蓋改了都會換一個新物件，渲染器據此調整畫素密度或重建上下文。影片匯出釘住了值（lyricRenderQualityPin.ts）時
// 只用釘住的，覆蓋也不看。

/** 全域性擋位疊上 override（樣式 tuning 裡的 render 一項；沒有時全跟隨全域性）；匯出時是釘住的那一組。 */
export const useLyricRenderQuality = (override?: LyricRenderOverride | null): LyricRenderQuality => {
    const pinned = useLyricRenderQualityPin();
    const global = useGlobalLyricRenderQuality();
    const scale = pinned ? undefined : override?.scale;
    const antialias = pinned ? undefined : override?.antialias;
    return useMemo(
        () => resolveLyricRenderQuality(global, scale && antialias ? { scale, antialias } : null),
        [global, scale, antialias],
    );
};
