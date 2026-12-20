import type { Line, LyricBackgroundVocal, LyricData, Word } from '../../types';
import { ensureLyricDataRenderHints } from './renderHints';
import { isValidWordSegmentation } from './wordSegmentation';

// src/utils/lyrics/foliaLyricDocument.ts
// Folia 自有歌詞格式 `.fia`：把歌詞流水線的產物 LyricData 原樣裝進一個帶版本號的 JSON 信封，
// 匯入時跳過所有解析器直接載入。
//
// 裝進去的是「解析之後、setter 之前」的資料，再加上使用者儲存的分詞（wordSegments）。合唱效果、
// 預設分詞（Intl.Segmenter，以及 icu-folia 烘焙上去的 autoWordSegments）和 renderHints 都不寫：它們是派生資料，匯入時經過 setter 會重新算，
// 寫進檔案反而會把渲染引數的某一版凍結在使用者的檔案裡。

export const FOLIA_LYRIC_DOCUMENT_FORMAT = 'folia-lyricdata';
export const FOLIA_LYRIC_DOCUMENT_VERSION = 1;
export const FOLIA_LYRIC_FILE_EXTENSION = 'fia';

export type FoliaLyricDocumentSource = 'online' | 'imported' | 'local' | 'embedded' | 'navidrome';

export interface FoliaLyricDocumentSong {
    /** `getPlaybackSongKey` 的結果，例如 `online:netease:123`；只作記錄，匯入時不用它定位歌曲。 */
    key?: string;
    title?: string;
    artist?: string;
    album?: string;
    durationMs?: number;
}

export interface FoliaLyricDocument {
    format: typeof FOLIA_LYRIC_DOCUMENT_FORMAT;
    version: typeof FOLIA_LYRIC_DOCUMENT_VERSION;
    exportedAt: string;
    song: FoliaLyricDocumentSong;
    source?: FoliaLyricDocumentSource;
    /** 匯出時這首歌的手動時間軸偏移。只是後設資料：時間軸本身沒有被平移。 */
    offsetMs?: number;
    lyrics: LyricData;
}

export interface FoliaLyricDocumentMeta {
    song?: FoliaLyricDocumentSong;
    source?: FoliaLyricDocumentSource;
    offsetMs?: number;
    exportedAt?: Date;
}

const stripLineRenderHints = (line: Line): Line => {
    if (!line.renderHints && !line.autoWordSegments) return line;
    // autoWordSegments 是 icu-folia 的派生分詞，和 renderHints 一樣不進檔案。
    const { renderHints: _renderHints, autoWordSegments: _autoWordSegments, ...rest } = line;
    return rest;
};

const compactSong = (song: FoliaLyricDocumentSong | undefined): FoliaLyricDocumentSong => {
    const result: FoliaLyricDocumentSong = {};
    if (song?.key) result.key = song.key;
    if (song?.title) result.title = song.title;
    if (song?.artist) result.artist = song.artist;
    if (song?.album) result.album = song.album;
    if (typeof song?.durationMs === 'number' && Number.isFinite(song.durationMs) && song.durationMs > 0) {
        result.durationMs = Math.round(song.durationMs);
    }
    return result;
};

/** 把一份 LyricData 裝進 `.fia` 信封；renderHints 和 autoWordSegments 被剝掉，其餘欄位原樣保留。 */
export const buildFoliaLyricDocument = (lyrics: LyricData, meta: FoliaLyricDocumentMeta = {}): FoliaLyricDocument => {
    const document: FoliaLyricDocument = {
        format: FOLIA_LYRIC_DOCUMENT_FORMAT,
        version: FOLIA_LYRIC_DOCUMENT_VERSION,
        exportedAt: (meta.exportedAt ?? new Date()).toISOString(),
        song: compactSong(meta.song),
        lyrics: {
            ...lyrics,
            lines: lyrics.lines.map(stripLineRenderHints),
        },
    };
    if (meta.source) document.source = meta.source;
    if (typeof meta.offsetMs === 'number' && Number.isFinite(meta.offsetMs) && meta.offsetMs !== 0) {
        document.offsetMs = Math.round(meta.offsetMs);
    }
    return document;
};

export const serializeFoliaLyricDocument = (document: FoliaLyricDocument): string => (
    `${JSON.stringify(document, null, 2)}\n`
);

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object';

const isValidWord = (value: unknown): value is Word => (
    isRecord(value)
    && typeof value.text === 'string'
    && isFiniteNumber(value.startTime)
    && isFiniteNumber(value.endTime)
);

/** 必需欄位：缺了哪個都不是一行歌詞，整份檔案按不認識處理。 */
const isValidLine = (value: unknown): value is Line => (
    isRecord(value)
    && typeof value.fullText === 'string'
    && isFiniteNumber(value.startTime)
    && isFiniteNumber(value.endTime)
    && Array.isArray(value.words)
    && value.words.every(isValidWord)
);

const isValidBackgroundVocal = (value: unknown): value is LyricBackgroundVocal => (
    isRecord(value)
    && typeof value.text === 'string'
    && isFiniteNumber(value.startTime)
    && isFiniteNumber(value.endTime)
    && Array.isArray(value.words)
    && value.words.every(isValidWord)
);

const optionalString = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

/**
 * 可選欄位逐個收窄：型別不對的直接丟掉，而不是整份拒收。
 *
 * `.fia` 可能被手改或由第三方生成，而渲染路徑對這些欄位不設防 —— `translation` 不是字串時
 * `.trim()` 會拋錯，`wordSegments` 不是陣列時分詞會崩。丟掉一個壞欄位只損失那一點資訊。
 */
const sanitizeLine = (line: Line): Line => {
    const {
        translation, romanization, wordSegments, alternateTexts, backgroundVocal, backgroundVocals,
        // 派生欄位，檔案裡本不該有；有也丟掉，由 setter 按當前的 icu-folia 重新烘焙。
        autoWordSegments: _autoWordSegments,
        ...rest
    } = line as Line & Record<string, unknown>;
    const words = rest.words.map(word => (
        word.syllables !== undefined && !(Array.isArray(word.syllables) && word.syllables.every(isValidWord))
            ? { text: word.text, startTime: word.startTime, endTime: word.endTime }
            : word
    ));
    const result: Line = {
        ...rest,
        words,
        endTime: Math.max(rest.endTime, rest.startTime),
    };

    const safeTranslation = optionalString(translation);
    if (safeTranslation !== undefined) result.translation = safeTranslation;
    const safeRomanization = optionalString(romanization);
    if (safeRomanization !== undefined) result.romanization = safeRomanization;
    if (isValidWordSegmentation(result.fullText, wordSegments as string[] | undefined)) {
        result.wordSegments = wordSegments as string[];
    }
    if (Array.isArray(alternateTexts)) {
        const kept = alternateTexts.filter(item => isRecord(item) && typeof item.text === 'string' && typeof item.role === 'string');
        if (kept.length > 0) result.alternateTexts = kept as Line['alternateTexts'];
    }
    if (isValidBackgroundVocal(backgroundVocal)) result.backgroundVocal = backgroundVocal;
    if (Array.isArray(backgroundVocals)) {
        const kept = backgroundVocals.filter(isValidBackgroundVocal);
        if (kept.length > 0) result.backgroundVocals = kept;
    }
    return result;
};

/** 只看信封的前幾個位元組，決定要不要花力氣 JSON.parse；普通 LRC/TTML 走不到 parse。 */
export const looksLikeFoliaLyricDocument = (text: string): boolean => {
    const trimmed = text.replace(/^\uFEFF/, '').trimStart();
    return trimmed.startsWith('{') && trimmed.includes(`"${FOLIA_LYRIC_DOCUMENT_FORMAT}"`);
};

/**
 * 解析 `.fia` 文本。不是這個格式、版本不認識或結構不對時返回 null，由呼叫方回退到普通解析。
 * 返回的 LyricData 已補回 renderHints，可以直接交給 setter。
 */
export const parseFoliaLyricDocument = (text: string): LyricData | null => {
    if (!looksLikeFoliaLyricDocument(text)) return null;

    let parsed: unknown;
    try {
        parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch {
        return null;
    }

    if (!parsed || typeof parsed !== 'object') return null;
    const document = parsed as Partial<FoliaLyricDocument>;
    if (document.format !== FOLIA_LYRIC_DOCUMENT_FORMAT) return null;
    if (document.version !== FOLIA_LYRIC_DOCUMENT_VERSION) {
        console.warn('[foliaLyricDocument] Unsupported .fia version:', document.version);
        return null;
    }

    const lyrics = document.lyrics;
    if (!lyrics || typeof lyrics !== 'object' || !Array.isArray(lyrics.lines) || !lyrics.lines.every(isValidLine)) {
        console.warn('[foliaLyricDocument] Malformed .fia lyric payload');
        return null;
    }

    const lines = lyrics.lines.map(sanitizeLine).sort((left, right) => left.startTime - right.startTime);
    return ensureLyricDataRenderHints({
        ...lyrics,
        title: optionalString(lyrics.title),
        artist: optionalString(lyrics.artist),
        isWordByWord: typeof lyrics.isWordByWord === 'boolean' ? lyrics.isWordByWord : undefined,
        lines,
    });
};
