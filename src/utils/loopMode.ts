import type { StageLoopMode } from '../types';

// src/utils/loopMode.ts
// 迴圈按鈕顯示的模式和按一下之後的模式。只依賴型別：設定 store 也引它，不能連帶載入平臺登入檔。

/**
 * 迴圈按鈕顯示、各處讀到的迴圈模式。私人 FM 裡單曲迴圈照常生效，列表迴圈沒有可繞回的隊首，
 * 顯示為不迴圈；存著的偏好不變，退出 FM 後原樣回來（#1225）。
 */
export const shownLoopMode = (loopMode: StageLoopMode, isFmMode: boolean): StageLoopMode => (
    isFmMode && loopMode === 'all' ? 'off' : loopMode
);

/** 按一下迴圈按鈕之後的模式：不迴圈 → 列表迴圈 → 單曲迴圈 → 不迴圈；私人 FM 裡跳過列表迴圈，從顯示的模式往下走。 */
export const nextLoopMode = (loopMode: StageLoopMode, isFmMode: boolean): StageLoopMode => {
    const shown = shownLoopMode(loopMode, isFmMode);
    if (shown === 'off') return isFmMode ? 'one' : 'all';
    return shown === 'all' ? 'one' : 'off';
};
