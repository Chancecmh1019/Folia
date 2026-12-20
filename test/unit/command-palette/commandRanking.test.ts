import { describe, expect, it } from 'vitest';
import { getCommandPaletteMatches } from '../../../src/components/command-palette/commandRegistry';

// test/unit/command-palette/commandRanking.test.ts
// 新增的模糊檔，以及 input 檔那個切片修復。
//
// 既有的檔位語義由 commandRegistry.test.ts 覆蓋（那份檔案一行沒改，正是它證明了這次重構
// 沒有讓任何原本能匹配的東西倒退）。這裡只補它沒有的兩塊。

const idsOf = (query: string) => getCommandPaletteMatches(query).map(match => match.command.id);

describe('command ranking: fuzzy tier', () => {
    it('finds a command by a subsequence that no exact tier would match', () => {
        // 'vslzr' 既不是任何觸發詞的字首，也不是任何觸發詞的子串——只有子序列匹配能命中。
        const ids = idsOf('vslzr');
        expect(ids.some(id => id.startsWith('visualizer'))).toBe(true);
    });

    it('ranks every fuzzy hit below every tiered hit', () => {
        // 'que' 對 queue 是 prefix 檔；同一批結果裡若還有靠模糊命中的命令，必須全部排在其後。
        const matches = getCommandPaletteMatches('que');
        const queueIndex = matches.findIndex(match => match.command.id === 'queue');

        expect(queueIndex).toBe(0);
        // 模糊檔的分數上限是 50，分檔命中的最低分遠高於它，所以用分數就能區分兩類。
        const tieredCount = matches.filter(match => match.score > 50).length;
        matches.slice(0, tieredCount).forEach(match => expect(match.score).toBeGreaterThan(50));
    });

    it('returns nothing when the query is not even a subsequence', () => {
        expect(idsOf('qqqqzzzzxxxx')).toEqual([]);
    });

    it('does not match a repeated letter that only adds up across fields', () => {
        // 真實迴歸：曾經把某條命令的標題、同義詞、拼音拼成一整串再做子序列匹配，
        // 光拼音裡就湊出了 12 個 z，於是 zzzzzzzzzzzz 成了合法子序列，空態再也出不來。
        // 模糊匹配必須逐欄位進行。
        expect(idsOf('zzzzzzzzzzzz')).toEqual([]);
    });

    it('withholds the fuzzy tier from single-character queries', () => {
        // 單字元子序列幾乎命中一切，只會把列表變成噪聲。一個字元仍可以走 prefix/contains。
        const matches = getCommandPaletteMatches('q');
        expect(matches.every(match => match.score > 50)).toBe(true);
    });

    it('withholds the fuzzy tier from CJK queries', () => {
        // 中文查詢要麼子串命中，要麼結果純屬噪聲——逐字子序列在中文裡沒有意義。
        expect(idsOf('播歌词随便凑几个字')).toEqual([]);
    });
});

describe('command ranking: input tier', () => {
    it('slices the input by words, not by raw keyword length', () => {
        // 原實現是 query.trim().slice(keyword.length)，拿原始查詢按原始關鍵詞的字元長度切。
        // 查詢裡有摺疊空白時偏移就錯了。
        const [match] = getCommandPaletteMatches('search   touhou');

        expect(match.command.id).toBe('search-current');
        expect(match.input).toBe('touhou');
    });

    it('preserves the original casing of what the user typed', () => {
        const [match] = getCommandPaletteMatches('search Bad Apple');

        expect(match.command.id).toBe('search-current');
        expect(match.input).toBe('Bad Apple');
    });

    it('slices on the longest matching trigger of the winning command', () => {
        // search-local 同時聲明瞭 'local' 和 'search local'。兩個都能命中 input 檔，
        // 切片必須按最長的那個來，否則剩下的輸入裡會多帶一個詞。
        const [match] = getCommandPaletteMatches('search local Bad Apple');

        expect(match.command.id).toBe('search-local');
        expect(match.input).toBe('Bad Apple');
    });
});
