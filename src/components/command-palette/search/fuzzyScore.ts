// src/components/command-palette/search/fuzzyScore.ts
// 子序列打分器（fzf 的簡化版），命令面板模糊檔專用。
//
// 只在四個精確檔全部落空時才會被呼叫，所以它的職責不是"找出最好的匹配"，而是"這條命令值不值得
// 出現在列表末尾"。打分單趟掃描、不分配中間陣列，因為它會對每條未命中的命令各跑一次。

const BOUNDARY_CHARS = new Set([' ', '-', '_', ':', '|', '.', '/']);

const isBoundary = (character: string) => BOUNDARY_CHARS.has(character);

/** 連續命中的權重遠高於零散命中，否則 'ee' 會在任何含兩個 e 的長句裡得高分。 */
const CONSECUTIVE_BONUS = 8;
const BOUNDARY_BONUS = 6;
const PLAIN_BONUS = 1;
const GAP_PENALTY = 0.5;
const LENGTH_PENALTY = 0.05;

/**
 * `needle` 是否是 `haystack` 的子序列，且質量值得展示；是則返回分數，否則返回 null。
 *
 * 兩者都必須是已規範化（小寫、空白摺疊）的文本。needle 裡的空格應由呼叫方先去掉——
 * 模糊檔的語義是"這些字母按順序出現過"，空格在這個語義下沒有意義。
 *
 * **必須逐欄位呼叫，不要傳一個把所有欄位拼起來的長串。** 子序列在長文本上幾乎必然成立：
 * 實測把某條命令的標題、同義詞、拼音拼成一串後，光裡面的拼音就湊出了 12 個 z，於是
 * `zzzzzzzzzzzz` 成了它的合法子序列，空態再也出不來。欄位越長，這個匹配就越沒有意義。
 *
 * 分數扣完若不為正，說明命中是靠大量跳躍拼出來的，返回 null 而不是硬保一個底分——
 * 底分只會讓垃圾結果照樣進列表。
 */
export const scoreSubsequence = (haystack: string, needle: string): number | null => {
    if (!needle || !haystack || needle.length > haystack.length) {
        return null;
    }

    let cursor = 0;
    let score = 0;
    let gaps = 0;
    let previousIndex = -2;

    for (let i = 0; i < needle.length; i += 1) {
        const found = haystack.indexOf(needle[i], cursor);
        if (found < 0) {
            return null;
        }

        if (found === previousIndex + 1) {
            score += CONSECUTIVE_BONUS;
        } else if (found === 0 || isBoundary(haystack[found - 1])) {
            score += BOUNDARY_BONUS;
        } else {
            score += PLAIN_BONUS;
        }

        gaps += found - cursor;
        previousIndex = found;
        cursor = found + 1;
    }

    const raw = score - gaps * GAP_PENALTY - (haystack.length - needle.length) * LENGTH_PENALTY;
    return raw > 0 ? raw : null;
};
