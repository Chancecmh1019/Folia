import type { CappellaEmojiImage } from '../../../types';

// src/components/visualizer/cappella/emoImages.ts
// Loads emoji images from the `emo` directory via Vite's import.meta.glob
// and provides a random picker with a reserved emotionHint interface.

const emoModules = import.meta.glob<{ default: string }>(
    './emo/*.{png,jpg,jpeg,gif,webp,svg}',
    { eager: true },
);

const builtinEmoImages: CappellaEmojiImage[] = Object.entries(emoModules).map(
    ([path, mod]) => {
        const filename = path.split('/').pop() ?? '';
        const name = filename.replace(/\.[^.]+$/, '');
        return {
            id: `builtin-${name}`,
            url: mod.default,
            name,
        };
    },
);

/**
 * 從 emo 目錄中隨機挑選一張表情圖片。
 *
 * @param _emotionHint - 預留介面：未來可根據情緒提示（如 "happy"、"sad"）
 *   篩選匹配的表情子集，再從中隨機選取。當前版本忽略此引數，始終隨機選取。
 *
 * TODO: 實現基於 emotionHint 的精細篩選邏輯，例如：
 *   - 用檔名字首/標籤匹配情緒關鍵詞
 *   - 維護一份 emotionHint → 檔名列表的對映表
 */
export const pickRandomEmoImage = (
    _emotionHint?: string,
): CappellaEmojiImage | null => {
    if (builtinEmoImages.length === 0) {
        return null;
    }

    // TODO: 當 _emotionHint 有值時，先過濾出名稱匹配的子集，
    // 如果子集非空則從中隨機選取，否則 fallback 到全集。

    const index = Math.floor(Math.random() * builtinEmoImages.length);
    return builtinEmoImages[index];
};

export { builtinEmoImages };
