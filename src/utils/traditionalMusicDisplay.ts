import { Converter } from 'opencc-js/cn2t';
import type { Line, LyricAlternateText, LyricBackgroundVocal, LyricData, LyricSyllable, Word } from '../types';

// Use character/script conversion, not terminology rewriting: titles and lyrics retain the original wording.
const toTraditional = Converter({ from: 'cn', to: 'tw' });
const hasHan = /\p{Script=Han}/u;
const hasKana = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const cjkRuns = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々]+/gu;

export function traditionalMusicText(text: string): string {
    if (!hasHan.test(text)) return text;
    return text.replace(cjkRuns, run => hasKana.test(run) ? run : toTraditional(run));
}

function alignedParts<T>(parts: T[], read: (part: T) => string, write: (part: T, value: string) => T): T[] {
    const old = parts.map(read);
    const source = old.join('');
    const display = traditionalMusicText(source);
    if (source === display) return parts;
    // For equal-length conversions, keep the surrounding phrase context without moving timing boundaries.
    const points = Array.from(display);
    if (points.length !== Array.from(source).length) {
        return parts.map((part, i) => write(part, traditionalMusicText(old[i])));
    }
    let offset = 0;
    return parts.map((part, i) => {
        const next = offset + Array.from(old[i]).length;
        const value = points.slice(offset, next).join('');
        offset = next;
        return write(part, value);
    });
}

const optionalText = (text?: string): string | undefined => text === undefined ? undefined : traditionalMusicText(text);
const displaySyllables = (items?: LyricSyllable[]) => items && alignedParts(
    items, item => item.text, (item, text) => text === item.text ? item : { ...item, text },
);
const displayWords = (words: Word[]) => alignedParts(words, word => word.text, (word, text) => {
    const syllables = displaySyllables(word.syllables);
    return text === word.text && syllables === word.syllables ? word : { ...word, text, syllables };
});
const displayAlternates = (items?: LyricAlternateText[]) => items?.map(item =>
    item.role === 'romanization' || /^(ja|ko)(-|$)/i.test(item.language ?? '') ? item
        : { ...item, text: traditionalMusicText(item.text), syllables: displaySyllables(item.syllables) },
);
const displayBackground = (vocal: LyricBackgroundVocal): LyricBackgroundVocal => ({
    ...vocal,
    text: traditionalMusicText(vocal.text),
    words: displayWords(vocal.words),
    translation: optionalText(vocal.translation),
    alternateTexts: displayAlternates(vocal.alternateTexts),
});
const displaySegments = (segments?: string[]) => segments && alignedParts(segments, value => value, (_, value) => value);

const cached = new WeakMap<LyricData, LyricData>();

/** View-only transformation. Do not use for parsing, exporting or saving source lyrics. */
export function traditionalDisplayLyrics(source: LyricData | null): LyricData | null {
    if (!source) return null;
    const hit = cached.get(source);
    if (hit) return hit;
    const lines: Line[] = source.lines.map(line => ({
        ...line,
        fullText: traditionalMusicText(line.fullText),
        words: displayWords(line.words),
        translation: optionalText(line.translation),
        alternateTexts: displayAlternates(line.alternateTexts),
        backgroundVocal: line.backgroundVocal && displayBackground(line.backgroundVocal),
        backgroundVocals: line.backgroundVocals?.map(displayBackground),
        wordSegments: displaySegments(line.wordSegments),
        autoWordSegments: displaySegments(line.autoWordSegments),
    }));
    const result = { ...source, title: optionalText(source.title), artist: optionalText(source.artist), lines };
    cached.set(source, result);
    return result;
}
