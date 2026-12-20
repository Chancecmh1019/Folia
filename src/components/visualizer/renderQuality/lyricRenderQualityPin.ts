import { createContext, useContext } from 'react';
import { useVisualizerSettingsStore } from '../../../stores/useVisualizerSettingsStore';
import type { LyricRenderQuality } from '../../../types';

// src/components/visualizer/renderQuality/lyricRenderQualityPin.ts
// 把歌詞畫布的解析度與抗鋸齒釘在一組固定值上：影片匯出（mods/export/modExportPage.tsx）用它按 1×、各樣式預設的抗鋸齒畫，
// 不跟全域性擋位和樣式自己的覆蓋（為流暢調低的設定不該讓匯出的影片發糊）。不在它裡面時什麼也不釘。

export const LyricRenderQualityPinContext = createContext<LyricRenderQuality | null>(null);

/** 釘住的那一組（匯出時），沒釘時是 null。 */
export const useLyricRenderQualityPin = (): LyricRenderQuality | null => useContext(LyricRenderQualityPinContext);

/**
 * 全域性擋位從外面給（OBS 頁面：本機的設定在 OBS 的瀏覽器裡讀不到，經外觀配置碼帶過來）。
 * 和釘住不同，它只替換全域性擋位，樣式自己的覆蓋照常生效。不在它裡面時用「動畫與效能」裡的設定。
 */
export const LyricRenderQualityGlobalContext = createContext<LyricRenderQuality | null>(null);

/** 全域性擋位：釘住時用釘住的值，外面給了就用給的，否則是「動畫與效能」裡的設定。 */
export const useGlobalLyricRenderQuality = (): LyricRenderQuality => {
    const pinned = useLyricRenderQualityPin();
    const provided = useContext(LyricRenderQualityGlobalContext);
    const global = useVisualizerSettingsStore(state => state.lyricRenderQuality);
    return pinned ?? provided ?? global;
};
