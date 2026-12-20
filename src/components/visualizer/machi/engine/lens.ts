import type { MachiTuning } from '../types';

// src/components/visualizer/machi/engine/lens.ts
// 町景的景深引數：把設定裡的光圈、強度、清晰範圍、移軸，和此刻相對預設構圖的縮放，換成鏡頭 pass（fx/lensPass.ts）
// 要的對焦頻寬度與離焦圓大小（純函式，執行時與單測共用）。

/** f/8、強度 1 時離焦最多處的離焦圓半徑（畫面高度的比例）：原來的微縮感。 */
export const MACHI_BASE_COC = 0.012;
/** 光圈按這一檔換算：f/8 是原來的樣子。 */
export const MACHI_REFERENCE_APERTURE = 8;

/**
 * 清晰的那一層（米，半寬與過渡）按清晰範圍放寬、隨拉近變淺；光圈每大一檔（f 值除以 √2），清晰的那一層薄到 1/√2、
 * 離焦圓大到 √2 倍。從清晰到最虛的過渡只按光圈的平方根收窄：離開清晰的那一層越遠越虛，一路漸漸虛上去（跟著光圈一起
 * 縮的話，大光圈下離開一兩米就虛到頭，畫面兩邊一團糊，對焦面斜著切過牆面、牌子的地方還會出一道生硬的分界；完全不縮
 * 的話，縱深淺的便利店到 f/1.4 也幾乎不虛）。
 * 移軸的離焦圓只跟強度走，不隨光圈變。
 */
export const resolveMachiLens = (tuning: Pick<MachiTuning, 'aperture' | 'dof' | 'dofRange' | 'tiltShift'>, zoom: number) => {
    const open = MACHI_REFERENCE_APERTURE / tuning.aperture;
    const depth = tuning.dofRange / Math.max(1e-3, zoom);
    return {
        focusBand: (3.4 * depth) / open,
        focusFalloff: (7.5 * depth) / Math.sqrt(open),
        coc: MACHI_BASE_COC * tuning.dof * open,
        tilt: MACHI_BASE_COC * Math.max(1, tuning.dof) * tuning.tiltShift,
    };
};
