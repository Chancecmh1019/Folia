import type { LocalSong } from '../types';
import { applyUploadedLocalLyrics } from '../utils/lyrics/localLyricsUpload';
import { appDatabase } from './appDatabase';
import { sanitizeLocalSongForStorage } from './repositories/localSongRepository';

const MAX_LRC_CHARS = 128 * 1024;
const LABEL_LINE = /^\[(?:ar|al|ti|au|by|re|ve|length|offset|la):[^\]\r\n]*\]$/i;
const TIMESTAMP = /^(?:\[\d{1,4}:[0-5]\d(?:\.\d{1,3})?\])+/;
const WORD_TIMING = /<\d+:\d{2}[.:]\d+>|\[\d+,\d+\]|\(\d+,\d+,\d+\)/;

export const isEditableLineLrc = (value: string): boolean => {
    if (!value || value.length > MAX_LRC_CHARS || value.includes('\u0000') || WORD_TIMING.test(value)) return false;
    let hasText = false;
    for (const raw of value.replace(/^\uFEFF/, '').split(/\r?\n/)) {
        const line = raw.trim();
        if (!line || LABEL_LINE.test(line)) continue;
        const time = TIMESTAMP.exec(line);
        if (!time) return false;
        if (line.slice(time[0].length).trim()) hasText = true;
    }
    return hasText;
};

const keys = ['localLyricsContent', 'hasLocalLyrics', 'localLyricsFormat', 'localLyricsOrigin', 'lyricsSource', 'lyricSearchMisses'] as const;
export type LocalLyricDraftSnapshot = Pick<LocalSong, typeof keys[number]>;
export interface LocalLyricDraftReceipt { id: string; before: LocalLyricDraftSnapshot; after: LocalLyricDraftSnapshot }

export const localLyricDraftSnapshot = (song: LocalSong): LocalLyricDraftSnapshot => ({
    hasLocalLyrics: song.hasLocalLyrics, localLyricsContent: song.localLyricsContent, localLyricsFormat: song.localLyricsFormat,
    localLyricsOrigin: song.localLyricsOrigin, lyricsSource: song.lyricsSource, lyricSearchMisses: song.lyricSearchMisses,
});

const same = (song: LocalSong, expected: LocalLyricDraftSnapshot): boolean =>
    keys.every(key => key === 'lyricSearchMisses'
        ? JSON.stringify(song[key]) === JSON.stringify(expected[key])
        : song[key] === expected[key]);

/** Save deliberately approved line-timed lyrics as a library-side edit. Audio, raw embedded and translations are untouched. */
export const applyLocalLyricDraft = (id: string, content: string, expected: LocalLyricDraftSnapshot): Promise<LocalLyricDraftReceipt> => {
    if (!isEditableLineLrc(content)) throw new Error('Expected standard line-synchronized LRC');
    return appDatabase.transaction('rw', appDatabase.local_music, async () => {
        const song = await appDatabase.local_music.get(id);
        if (!song || !same(song, expected)) throw new Error('The saved lyrics changed; review them again');
        // Never silently convert or overwrite an existing rich word-timed lyric file.
        if (song.localLyricsContent && !isEditableLineLrc(song.localLyricsContent)) throw new Error('Existing lyrics use a different format');
        const result = applyUploadedLocalLyrics(song, { content, isTranslation: false, fileName: 'draft.lrc' });
        await appDatabase.local_music.put(sanitizeLocalSongForStorage(result));
        return { id, before: localLyricDraftSnapshot(song), after: localLyricDraftSnapshot(result) };
    });
};

export const undoLocalLyricDraft = ({ id, before, after }: LocalLyricDraftReceipt): Promise<void> =>
    appDatabase.transaction('rw', appDatabase.local_music, async () => {
        const song = await appDatabase.local_music.get(id);
        if (!song || !same(song, after)) throw new Error('The saved lyrics changed; undo was not applied');
        await appDatabase.local_music.put(sanitizeLocalSongForStorage({ ...song, ...before }));
    });
