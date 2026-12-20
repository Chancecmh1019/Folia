import { create } from 'zustand';
import type { SeamAxis } from '../../../components/wall/seamPlan';
import {
    BRAVAIS_NARROW_VIEWPORT_PX,
    BRAVAIS_SEAM_FULL_WIDTH,
    BRAVAIS_SEAM_HOME_WIDTH,
    BRAVAIS_SEAM_ROW_FULL_HEIGHT,
    BRAVAIS_SEAM_ROW_HOME_HEIGHT,
    BRAVAIS_SEAM_ROW_SPINE_HEIGHT,
    BRAVAIS_SEAM_SPINE_WIDTH,
} from './bravaisConstants';
import type { BravaisLayerSurface } from './bravaisLayer';

// src/library/suites/bravais/bravaisSeamLevel.ts
// 縫的開口等級（設計稿 §5「開口等級」）：全域性一個等級，跨層沿用——使用者收起後進別的歌單，縫仍是收起的。
// full = 完整資訊條（首頁是窄縫），spine = 書脊，hidden = 摺疊到螢幕側邊只剩懸浮按鈕。
// 預設：寬屏 full、窄屏（< 900px）spine；跨過閾值時非 hidden 的等級回到新寬度下的預設值。
// 摺疊時記下摺疊前的等級，懸浮按鈕恢復到它。純規則 + 一個模組級的小 store（stage 解除安裝後等級不丟）。
// 資訊條橫向時（軸 'y'）開口量的是橫條的高度，等級與內容不變（bravaisSeamTarget 決定哪幾套內容走橫向）。

export type BravaisSeamLevel = 'full' | 'spine' | 'hidden';

/** 縫裡渲染哪一套內容：首頁窄縫 / 首頁書脊 / 完整資訊條 / 書脊 / 沒有（摺疊）。 */
export type BravaisSeamVariant = 'home' | 'home-spine' | 'full' | 'spine' | 'none';

export type BravaisSeamLevelState = {
    level: BravaisSeamLevel;
    /** 摺疊前的等級（懸浮按鈕恢復到它）。 */
    restoreLevel: Exclude<BravaisSeamLevel, 'hidden'>;
};

export const isNarrowViewport = (width: number) => width < BRAVAIS_NARROW_VIEWPORT_PX;

export const defaultSeamLevel = (viewportWidth: number): Exclude<BravaisSeamLevel, 'hidden'> => (
    isNarrowViewport(viewportWidth) ? 'spine' : 'full'
);

/** 換等級：摺疊時記下當前等級；其它等級直接換。 */
export const applySeamLevel = (state: BravaisSeamLevelState, next: BravaisSeamLevel): BravaisSeamLevelState => {
    if (next === state.level) return state;
    if (next === 'hidden') return { level: 'hidden', restoreLevel: state.level === 'hidden' ? state.restoreLevel : state.level };
    return { level: next, restoreLevel: next };
};

/** 懸浮按鈕：恢復摺疊前的等級。 */
export const restoreSeamLevel = (state: BravaisSeamLevelState): BravaisSeamLevelState => (
    state.level === 'hidden' ? applySeamLevel(state, state.restoreLevel) : state
);

/** 視口寬度跨過窄屏閾值：非 hidden 的等級回到新寬度的預設值（hidden 的恢復目標也跟著換）。 */
export const resolveSeamLevelOnResize = (
    state: BravaisSeamLevelState,
    previousWidth: number,
    nextWidth: number,
): BravaisSeamLevelState => {
    if (isNarrowViewport(previousWidth) === isNarrowViewport(nextWidth)) return state;
    const fallback = defaultSeamLevel(nextWidth);
    return state.level === 'hidden' ? { level: 'hidden', restoreLevel: fallback } : { level: fallback, restoreLevel: fallback };
};

/** 某一層在某個等級下的開口寬度（螢幕 px；橫向的縫是橫條的高度）。 */
export const resolveSeamOpenWidth = (surface: BravaisLayerSurface, level: BravaisSeamLevel, axis: SeamAxis = 'x'): number => {
    if (level === 'hidden') return 0;
    if (level === 'spine') return axis === 'y' ? BRAVAIS_SEAM_ROW_SPINE_HEIGHT : BRAVAIS_SEAM_SPINE_WIDTH;
    if (axis === 'y') return surface === 'home' ? BRAVAIS_SEAM_ROW_HOME_HEIGHT : BRAVAIS_SEAM_ROW_FULL_HEIGHT;
    return surface === 'home' ? BRAVAIS_SEAM_HOME_WIDTH : BRAVAIS_SEAM_FULL_WIDTH;
};

export const resolveSeamVariant = (surface: BravaisLayerSurface, level: BravaisSeamLevel): BravaisSeamVariant => {
    if (level === 'hidden') return 'none';
    if (surface === 'home') return level === 'spine' ? 'home-spine' : 'home';
    return level === 'spine' ? 'spine' : 'full';
};

/**
 * 一套內容排版用的寬度：翻轉時舊內容保持舊寬度排版，轉到 90° 才換成新寬度（設計稿 §5「切換時的翻轉不能重排」）。
 * 橫向的縫（軸 'y'）給的是橫條的排版高度。
 */
export const seamVariantWidth = (variant: BravaisSeamVariant, axis: SeamAxis = 'x'): number => {
    switch (variant) {
        case 'home': return axis === 'y' ? BRAVAIS_SEAM_ROW_HOME_HEIGHT : BRAVAIS_SEAM_HOME_WIDTH;
        case 'full': return axis === 'y' ? BRAVAIS_SEAM_ROW_FULL_HEIGHT : BRAVAIS_SEAM_FULL_WIDTH;
        case 'home-spine':
        case 'spine': return axis === 'y' ? BRAVAIS_SEAM_ROW_SPINE_HEIGHT : BRAVAIS_SEAM_SPINE_WIDTH;
        default: return 0;
    }
};

type BravaisSeamStore = BravaisSeamLevelState & {
    /** 上一次見到的視口寬度（判斷跨閾值）；0 表示還沒量過。 */
    viewportWidth: number;
    setLevel: (level: BravaisSeamLevel) => void;
    restore: () => void;
    syncViewport: (width: number) => void;
};

const initialWidth = typeof window === 'undefined' ? 1280 : window.innerWidth;

export const useBravaisSeamStore = create<BravaisSeamStore>((set, get) => ({
    level: defaultSeamLevel(initialWidth),
    restoreLevel: defaultSeamLevel(initialWidth),
    viewportWidth: 0,
    setLevel: level => set(state => applySeamLevel(state, level)),
    restore: () => set(state => restoreSeamLevel(state)),
    syncViewport: width => {
        const previous = get().viewportWidth;
        if (previous === width) return;
        // 第一次量到寬度時只記下，不改等級：初值已經按視窗寬度定過。
        if (previous === 0) {
            set({ viewportWidth: width });
            return;
        }
        set(state => ({ ...resolveSeamLevelOnResize(state, previous, width), viewportWidth: width }));
    },
}));
