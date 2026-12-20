import type { ProviderMark } from '../../types/onlineMusic';
import { traditionalMusicText } from '../../utils/traditionalMusicDisplay';

// src/components/login/resolvePlatformMark.ts
// 平臺的記號：一個字和一種顏色。平臺自己聲明瞭的照它的；沒有宣告的（mod 加進來的平臺）取它短名的
// 第一個字，配一箇中性的顏色。

// 一個寫死的顏色，不是主題的變數：記號的顏色頂的是平臺自己的顏色（兩種主題裡一樣），畫在它上面的字
// 是深是白要拿它算對比度，視窗帶的那一點顏色也從它來。
const NEUTRAL_MARK_COLOR = '#5d5d66';

export const resolvePlatformMark = (declared: ProviderMark | null, label: string): ProviderMark => {
    const fallbackName = traditionalMusicText(label.trim());
    return {
        letter: declared ? traditionalMusicText(declared.letter) : [...fallbackName][0]?.toUpperCase() ?? '?',
        color: declared?.color ?? NEUTRAL_MARK_COLOR,
    };
};
