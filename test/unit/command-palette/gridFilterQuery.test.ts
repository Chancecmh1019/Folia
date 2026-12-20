import { describe, expect, it } from 'vitest';
import { parseGridFilterQuery } from '../../../src/components/command-palette/gridFilterQuery';

// test/unit/command-palette/gridFilterQuery.test.ts
// 過濾框把解析結果一路寫進網格的 searchQuery，所以「flag 有沒有從文本里摘乾淨」不是細節：
// 漏一個 `--play` 進去，網格會在正要播放篩選結果的那一刻把自己篩成空。

describe('grid filter query', () => {
    it('reads a leading flag and keeps the text', () => {
        expect(parseGridFilterQuery('--play midnight')).toEqual({
            action: 'play',
            actionDraft: null,
            text: 'midnight',
        });
    });

    it('reads a trailing flag, so it can be typed after the filter is already written', () => {
        expect(parseGridFilterQuery('midnight --add')).toEqual({
            action: 'add',
            actionDraft: null,
            text: 'midnight',
        });
    });

    it('resolves the short aliases', () => {
        expect(parseGridFilterQuery('--p rain').action).toBe('play');
        expect(parseGridFilterQuery('--queue rain').action).toBe('add');
        expect(parseGridFilterQuery('--a rain').action).toBe('add');
    });

    it('reports a half-typed flag as a draft rather than an action', () => {
        expect(parseGridFilterQuery('--pl')).toEqual({
            action: null,
            actionDraft: 'pl',
            text: '',
        });
    });

    it('offers both flags for a bare --', () => {
        expect(parseGridFilterQuery('--')).toEqual({
            action: null,
            actionDraft: '',
            text: '',
        });
    });

    it('passes ordinary input through untouched', () => {
        expect(parseGridFilterQuery('midnight train')).toEqual({
            action: null,
            actionDraft: null,
            text: 'midnight train',
        });
    });

    // 這條是選 filterInput 而不是 text 的理由：共享解析器在沒有宣告 facet 時仍會剝掉 `@` token。
    it('keeps an @ in the filter text, having declared no facets', () => {
        expect(parseGridFilterQuery('@home').text).toBe('@home');
        expect(parseGridFilterQuery('--play @home').text).toBe('@home');
    });
});
