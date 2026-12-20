// src/library/suites/bravais/bravaisSeamTabLabels.ts
// 首頁窄縫頁籤的「一個字」短形（fb2）：縱向放不下全名時，頁籤縮成一個字，全名留在 title / aria-label。
// 不加 locale key，從已翻譯的全名推：取第一個字素（Intl.Segmenter），拉丁字母轉大寫——
// 中文「歌單 / 電臺 / 專輯 / 本地」→「歌 / 電 / 專 / 本」，「Navi」→「N」；英文 Playlists / Radio / Albums / Folder / Navi
// → P / R / A / F / N，印尼文 Playlist / Radio / Album / Folder / Navi 同樣。短形撞車時（兩個頁籤同一個首字）撞車的
// 那幾個改取兩個字素：首字，加上它們之間第一個分得開的位置上的那個字——多數時候就是第二個字（Albums / Artists →
// Al / Ar），前幾個字都一樣時往後找（Folia / Folder 的前三個字相同 → Fi / Fd）。仍然很短、但分得開。

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

/** 全名的字素（去掉首尾空白）。 */
const graphemesOf = (label: string): string[] => {
    const text = label.trim();
    return segmenter ? Array.from(segmenter.segment(text), part => part.segment) : Array.from(text);
};

/** 全名的前 n 個字素。 */
const leadingGraphemes = (label: string, count: number): string => graphemesOf(label).slice(0, count).join('');

const upperInitial = (text: string): string => text.charAt(0).toLocaleUpperCase() + text.slice(1);

/** 一個頁籤的短形：第一個字素，字母轉大寫（中日韓字不受影響）。 */
export const abbreviateSeamTabLabel = (label: string, length = 1): string => {
    return upperInitial(leadingGraphemes(label, length));
};

/**
 * 首字相同的一組頁籤各自的兩字短形：首字 + 第 k 個字，k 取讓這一組互不相同的最靠前的位置（比較時不分大小寫）。
 * 找不到這樣的位置（全名本身就相同，或一個是另一個的開頭而別的又撞上）時，退回各取前兩個字。
 */
const disambiguate = (labels: readonly string[]): string[] => {
    const all = labels.map(graphemesOf);
    const longest = Math.max(...all.map(graphemes => graphemes.length));
    for (let position = 1; position < longest; position += 1) {
        const shorts = all.map(graphemes => (graphemes[0] ?? '') + (graphemes[position] ?? ''));
        if (new Set(shorts.map(short => short.toLocaleLowerCase())).size === shorts.length) return shorts.map(upperInitial);
    }
    return labels.map(label => abbreviateSeamTabLabel(label, 2));
};

/** 一組頁籤的短形（與輸入同序）：撞車的改取兩個字素（見 disambiguate）。 */
export const abbreviateSeamTabLabels = (labels: readonly string[]): string[] => {
    const shorts = labels.map(label => abbreviateSeamTabLabel(label));
    const groups = new Map<string, number[]>();
    shorts.forEach((short, index) => groups.set(short, [...(groups.get(short) ?? []), index]));
    for (const indexes of groups.values()) {
        if (indexes.length < 2) continue;
        const resolved = disambiguate(indexes.map(index => labels[index]));
        indexes.forEach((index, order) => { shorts[index] = resolved[order]; });
    }
    return shorts;
};
