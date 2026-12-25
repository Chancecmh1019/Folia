import { describe, expect, it, vi } from 'vitest';
import type { LyricData } from '../../../src/types';
import { traditionalDisplayLyrics, traditionalMusicText } from '../../../src/utils/traditionalMusicDisplay';

describe('Traditional Chinese music presentation', () => {
    it('converts title, album and artist text without changing non-Chinese text', () => {
        expect(traditionalMusicText('周杰伦 · 叶惠美 / 晴天')).toBe('周杰倫 · 葉惠美 / 晴天');
        expect(traditionalMusicText('風吹けば恋 / IU 아이유 / Live')).toBe('風吹けば恋 / IU 아이유 / Live');
        expect(traditionalMusicText('爱在东京 / 東京の歌')).toBe('愛在東京 / 東京の歌');
    });

    it('retains exact line and word timing for an LRC-compatible display copy', () => {
        const original: LyricData = { title: '时光', artist: '周杰伦', lines: [{
            startTime: 1.25, endTime: 4.125, fullText: '心里有梦', translation: '还会再见',
            words: [{ text: '心', startTime: 1.25, endTime: 1.5 }, { text: '里有梦', startTime: 1.5, endTime: 4.125 }],
            wordSegments: ['心', '里有梦'],
            alternateTexts: [{ role: 'translation', language: 'ja-JP', text: '夢の中' }],
        }] };
        const before = JSON.stringify(original);
        const view = traditionalDisplayLyrics(original)!;
        expect(view).not.toBe(original);
        expect(view.lines[0]).toMatchObject({ startTime: 1.25, endTime: 4.125, fullText: '心裡有夢', translation: '還會再見' });
        expect(view.lines[0].words.map(({ startTime, endTime }) => [startTime, endTime])).toEqual([[1.25, 1.5], [1.5, 4.125]]);
        expect(view.lines[0].words.map(word => word.text).join('')).toBe(view.lines[0].fullText);
        expect(view.lines[0].wordSegments?.join('')).toBe(view.lines[0].fullText);
        expect(view.lines[0].alternateTexts?.[0].text).toBe('夢の中');
        expect(JSON.stringify(original)).toBe(before);
        expect(traditionalDisplayLyrics(original)).toBe(view);
        expect(traditionalDisplayLyrics(null)).toBeNull();
    });

    it('keeps background vocals, syllables, translations and timing aligned', () => {
        const source: LyricData = {
            lines: [{
                startTime: 0, endTime: 8, fullText: '这叶', words: [{
                    text: '这叶', startTime: 1, endTime: 2,
                    syllables: [{ text: '这', startTime: 1, endTime: 1.3 }, { text: '叶', startTime: 1.3, endTime: 2 }],
                }],
                backgroundVocal: { text: '这里', startTime: 2, endTime: 4, words: [{ text: '这里', startTime: 2, endTime: 4 }] },
                alternateTexts: [{ role: 'romanization', text: 'zhe ye' }, { role: 'translation', language: 'zh-CN', text: '叶子' }],
            }],
        };
        const line = traditionalDisplayLyrics(source)!.lines[0];
        expect(line.words[0].syllables).toEqual([{ text: '這', startTime: 1, endTime: 1.3 }, { text: '葉', startTime: 1.3, endTime: 2 }]);
        expect(line.backgroundVocal).toMatchObject({ text: '這裡', startTime: 2, endTime: 4 });
        expect(line.alternateTexts?.map(item => item.text)).toEqual(['zhe ye', '葉子']);
    });
});

it.each(['残響散歌', '学校', '恋', '声'])('preserves %s across a Japanese song', title => {
    const source = { title, artist: 'あいみょん', lines: [{ fullText: title, words: [], startTime: 0, endTime: 2, translation: '发如雪' }] } as LyricData;
    const view = traditionalDisplayLyrics(source)!;
    expect(view.title).toBe(title);
    expect(view.lines[0].fullText).toBe(title);
    expect(view.lines[0].translation).toBe('發如雪');
});

vi.mock('i18next', async original => ({ ...await original<typeof import('i18next')>(), default: { ...(await original<typeof import('i18next')>()).default, resolvedLanguage: 'zh-TW' } }));
