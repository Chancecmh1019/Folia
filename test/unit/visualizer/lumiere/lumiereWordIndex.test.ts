import { describe, expect, it } from 'vitest';
import { mapGlyphsToWords, segmentWords } from '@/components/visualizer/lumiere/text/wordStyle';
import { splitLyricGraphemes } from '@/utils/lyrics/graphemeTiming';

type Span = { start: number; end: number };
const previous = (count: number, spans: readonly Span[]) =>
    Array.from({ length: count }, (_, i) => Math.max(0, spans.findIndex((s) => i >= s.start && i < s.end)));

describe('Lumière glyph word index', () => {
    it.each(['I can see the lights', '雨停了，天空又亮了', '한글 과 かなと漢字', '看👩🏽‍🎤飄著 e\u0301 \u{1F30C}'])(
        'preserves the exact word assignment of every visual glyph: %s',
        (fullText) => {
            const count = splitLyricGraphemes(fullText).length;
            const spans = segmentWords({ fullText });
            expect(mapGlyphsToWords(count, spans)).toEqual(previous(count, spans));
        },
    );

    it('keeps the first-word fallback and clips to actual layouts of any size', () => {
        const spans = [{ start: 0, end: 2 }, { start: 3, end: 5 }, { start: 7, end: 10 }];
        for (let count = 0; count <= 13; count += 1) {
            expect(mapGlyphsToWords(count, spans)).toEqual(previous(count, spans));
            expect(mapGlyphsToWords(count, [])).toEqual(previous(count, []));
        }
    });

    it('matches the old first-hit scan across large lines, gaps, and truncated windows', () => {
        let cursor = 0;
        const spans = Array.from({ length: 120 }, (_, index) => {
            const start = cursor + index % 3;
            cursor = start + 1 + index % 7;
            return { start, end: cursor };
        });
        for (const count of [13, 53, 120, cursor, cursor + 10]) {
            expect(mapGlyphsToWords(count, spans)).toEqual(previous(count, spans));
        }
    });
});
