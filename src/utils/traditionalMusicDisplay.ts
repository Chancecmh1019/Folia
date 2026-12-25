import { Converter } from 'opencc-js/cn2t';
import i18n from 'i18next';
import { useSyncExternalStore } from 'react';
import { getPlaybackSongKey } from './appPlaybackGuards';
import type { SongResult, Line, LyricAlternateText, LyricBackgroundVocal, LyricData, LyricSyllable, Word } from '../types';

// Use character/script conversion, not terminology rewriting: titles and lyrics retain the original wording.
const toTraditional = Converter({ from: 'cn', to: 'tw' });
const hasHan = /\p{Script=Han}/u;
const hasKana = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const cjkRuns = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々]+/gu;

const preserveScript = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const languageOf = (data: unknown) => (data as { language?: string } | null)?.language || '';
const isTraditionalUI = () => (i18n.resolvedLanguage || i18n.language || (typeof document === 'undefined' ? '' : document.documentElement?.lang)) === 'zh-TW';
const ORIGINAL_SCRIPT_KEY = 'folia_original_script_tracks';
const readPreferences = () => {
    try {
        const value: unknown = JSON.parse(localStorage.getItem(ORIGINAL_SCRIPT_KEY) || '[]');
        return new Set<string>(Array.isArray(value) ? value.filter(v => typeof v === 'string') : []);
    } catch { return new Set<string>(); }
};
let originals: Set<string> | undefined;
let revision = 0;
function subscribe(notify: () => void) {
    window.addEventListener('folia-script-change', notify);
    i18n.on?.('languageChanged', notify);
    return () => {
        window.removeEventListener('folia-script-change', notify);
        i18n.off?.('languageChanged', notify);
    };
}
const snapshot = () => String(isTraditionalUI()) + ':' + revision;
export const useMusicDisplayRevision = () => useSyncExternalStore(subscribe, snapshot, snapshot);
export const keepsOriginal = (song: SongResult) => (originals ??= readPreferences()).has(getPlaybackSongKey(song));
export function keepOriginal(song: SongResult, keep: boolean) {
    const next = new Set(originals ?? readPreferences());
    const key = getPlaybackSongKey(song);
    if (keep) next.add(key);
    else next.delete(key);
    localStorage.setItem(ORIGINAL_SCRIPT_KEY, JSON.stringify([...next]));
    originals = next;
    revision++;
    window.dispatchEvent(new Event('folia-script-change'));
}

const languages = new WeakMap<LyricData, boolean>();
function preserve(song?: SongResult | null, lyrics?: LyricData | null) {
    if (song && (keepsOriginal(song) || /^(ja|ko)(-|$)/i.test(languageOf(song))
        || [song.name, song.album?.name, ...(song.artists ?? []).map(a => a.name)].some(value => value && preserveScript.test(value)))) return true;
    if (!lyrics) return false;
    if (!languages.has(lyrics)) {
        languages.set(lyrics, /^(ja|ko)(-|$)/i.test(languageOf(lyrics)) || preserveScript.test(lyrics.title || '')
            || preserveScript.test(lyrics.artist || '') || lyrics.lines.some(line => preserveScript.test(line.fullText)));
    }
    return languages.get(lyrics);
}

export function traditionalMusicText(text: string, song?: SongResult | null, lyrics?: LyricData | null): string {
    if (!isTraditionalUI() || preserve(song, lyrics)) return text;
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

const preserved = new WeakMap<LyricData, LyricData>();
const cached = new WeakMap<LyricData, LyricData>();

/** View-only transformation. Do not use for parsing, exporting or saving source lyrics. */
export function traditionalDisplayLyrics(source: LyricData | null, song?: SongResult | null): LyricData | null {
    if (!source) return null;
    if (!isTraditionalUI() || (song && keepsOriginal(song))) return source;
    const keep = preserve(song, source);
    const cache = keep ? preserved : cached;
    const hit = cache.get(source);
    if (hit) return hit;
    if (keep) {
        const translated = { ...source, lines: source.lines.map(line => ({
            ...line,
            translation: optionalText(line.translation),
            alternateTexts: line.alternateTexts?.map(item => /^zh(-|$)/i.test(item.language ?? '')
                ? { ...item, text: traditionalMusicText(item.text), syllables: displaySyllables(item.syllables) } : item),
        })) };
        cache.set(source, translated);
        return translated;
    }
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
