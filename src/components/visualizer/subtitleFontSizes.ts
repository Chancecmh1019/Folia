// src/components/visualizer/subtitleFontSizes.ts
// 底部字幕（譯文 / 下一句預覽）那兩組 clamp 字號的**唯一來源**，此前在每個模式裡各抄一份
// （classic / cadenza / diorama / tilt / 模組宿主），改一次字號要動五個檔案。
//
// 兩組都是 `clamp(min, preferred, max)`：下限防止窄屏上字被壓到讀不出，上限防止寬屏上
// 頂到屏沿。`vw` 中間值讓它在常見比例下跟著畫面縮放——寫死 rem 會在大屏上偏小、
// 在小窗口里偏大。

type SubtitleFontSizes = {
    translationFontSize: string;
    upcomingFontSize: string;
};

const clampSize = (min: number, preferred: number, max: number, scale: number): string => (
    `clamp(${(min * scale).toFixed(3)}rem, ${(preferred * scale).toFixed(3)}vw, ${(max * scale).toFixed(3)}rem)`
);

/**
 * 譯文 / 下一句預覽的字號。`lyricsFontScale` 是宿主的歌詞字號倍率，預設 1。
 * 各模式之間這兩個數必須完全一致，否則字幕會在換模式的那一下跳一下大小。
 */
export const resolveSubtitleFontSizes = (lyricsFontScale = 1): SubtitleFontSizes => {
    const scale = Number.isFinite(lyricsFontScale) && lyricsFontScale > 0 ? lyricsFontScale : 1;
    return {
        translationFontSize: clampSize(1.125, 2.6, 1.25, scale),
        upcomingFontSize: clampSize(0.875, 2, 1, scale),
    };
};
