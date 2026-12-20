import type { Line, LyricData, Word } from '../../types';
import { isInterludeLine } from './parserCore';
import { formatLrcTimestamp } from './lrcTimestamp';

// src/utils/lyrics/enhancedLrcSerializer.ts
// 把 LyricData 寫成增強型 LRC（A2 擴充套件）：`[mm:ss.xx]<mm:ss.xxx>詞<mm:ss.xxx>詞…<行尾>`。
//
// 輸出要能被 Folia 自己的 LocalFileLyricAdapter 原樣讀回來：
// - 翻譯、羅馬音寫成與原文同一個 `[mm:ss.xx]` 的後續行，這是 splitCombinedTimeline 認的合併佈局；
// - 解析器自動插入的間奏行（`......`）不寫，否則讀回來會多出一行；
// - 逐行歌詞的 words 是解析器按字數均分出來的假時軸，只寫行首時間，不把它們冒充成逐字；
// - 每一行原文的行首標籤互不相同，否則讀回時同一時間戳的第二行會被當成上一行的翻譯吞掉。
//
// 這是有損格式：背景和聲、agent、ruby、音節、wordSegments 都沒有位置可放，需要無損請用 `.fia`。

export interface EnhancedLrcMetadata {
    title?: string;
    artist?: string;
    album?: string;
    durationMs?: number;
}

export interface EnhancedLrcSerializeOptions {
    metadata?: EnhancedLrcMetadata;
    includeTranslation?: boolean;
    includeRomanization?: boolean;
    /** 'auto' 按 inferLyricWordTiming 判斷；顯式指定時直接採用。 */
    wordTiming?: 'auto' | 'word' | 'line';
}

const MAX_TIMESTAMP_MS = (99 * 60 + 59) * 1000 + 999;

const clampTimestampMs = (seconds: number): number => (
    Math.min(Math.max(Math.round(seconds * 1000), 0), MAX_TIMESTAMP_MS)
);

const splitTimestamp = (seconds: number) => {
    const totalMs = clampTimestampMs(seconds);
    return {
        minutes: Math.floor(totalMs / 60000),
        seconds: Math.floor((totalMs % 60000) / 1000),
        millis: totalMs % 1000,
    };
};

const pad2 = (value: number) => `${value}`.padStart(2, '0');

/** 行首標籤 `[mm:ss.xx]`：兩位小數，相容面最廣。 */
export const formatLrcLineTimestamp = (seconds: number): string => formatLrcTimestamp(clampTimestampMs(seconds));

/** 逐字標籤 `<mm:ss.xxx>`：三位小數，逐字時軸對 10ms 的誤差敏感。 */
export const formatLrcWordTimestamp = (seconds: number): string => {
    const { minutes, seconds: secs, millis } = splitTimestamp(seconds);
    return `<${pad2(minutes)}:${pad2(secs)}.${`${millis}`.padStart(3, '0')}>`;
};

/**
 * 這份歌詞是否真的帶逐字時軸，只看 `isWordByWord`。
 *
 * 逐行歌詞的 words 是解析器按字數均分出來的佔位（estimatedLineTiming 的 buildTimedWords），
 * 從數值上猜不出來：行尾的全形標點、字數多的短行都會讓它的結尾偏離任何固定比例。
 * 所以由各個解析器在產出時寫明；沒有寫的舊資料一律按逐行匯出，寧可丟掉逐字，也不編造逐字。
 */
export const inferLyricWordTiming = (lyrics: LyricData): 'word' | 'line' => (
    lyrics.isWordByWord === true ? 'word' : 'line'
);

/**
 * 把一行的 words 對齊回 fullText，拿到每個詞之後緊跟的空白和標點。
 * 西文歌詞的 words 常常不帶空格（空格只在 fullText 裡），直接拼接會變成 `HelloWorld`。
 * 對齊失敗（words 與 fullText 對不上）時退回 words 自身的文本。
 */
const alignWordSegments = (line: Line): Array<{ word: Word; text: string }> => {
    const segments = line.words.map(word => ({ word, text: word.text }));
    if (segments.map(segment => segment.text).join('') === line.fullText) {
        return segments;
    }

    let cursor = 0;
    const aligned: Array<{ word: Word; text: string }> = [];
    let leading = '';
    for (const word of line.words) {
        const needle = word.text.trim();
        const index = needle ? line.fullText.indexOf(needle, cursor) : -1;
        if (index < 0) return segments;
        const gap = line.fullText.slice(cursor, index);
        if (aligned.length > 0) {
            aligned[aligned.length - 1].text += gap;
        } else {
            leading = gap;
        }
        aligned.push({ word, text: needle });
        cursor = index + needle.length;
    }
    if (aligned.length > 0) {
        aligned[0].text = leading + aligned[0].text;
        aligned[aligned.length - 1].text += line.fullText.slice(cursor);
    }
    return aligned;
};

const serializeWordTimedBody = (line: Line): string => {
    const segments = alignWordSegments(line);
    let body = '';
    let previousEnd: number | null = null;

    for (const { word, text } of segments) {
        // 詞與詞之間有空檔時補一個空段：`<上一詞結束>` 後面緊跟 `<下一詞開始>`，解析器會跳過空段。
        if (previousEnd !== null && word.startTime - previousEnd > 0.0005) {
            body += formatLrcWordTimestamp(previousEnd);
        }
        body += `${formatLrcWordTimestamp(word.startTime)}${text}`;
        previousEnd = word.endTime;
    }

    const lineEnd = Math.max(previousEnd ?? line.endTime, line.startTime);
    return `${body}${formatLrcWordTimestamp(lineEnd)}`;
};

const formatLengthTag = (durationMs: number): string => {
    const totalSeconds = Math.round(durationMs / 1000);
    return `${pad2(Math.floor(totalSeconds / 60))}:${pad2(totalSeconds % 60)}`;
};

// 後設資料值裡的 `]` 會提前閉合標籤。
const sanitizeTagValue = (value: string) => value.replace(/[\]\r\n]/g, ' ').trim();

const oneLine = (text: string) => text.replace(/\s*[\r\n]+\s*/g, ' ').trim();

/** 生成增強型 LRC 全文（以換行結尾）。 */
export const serializeEnhancedLrc = (lyrics: LyricData, options: EnhancedLrcSerializeOptions = {}): string => {
    const {
        metadata = {},
        includeTranslation = true,
        includeRomanization = true,
        wordTiming = 'auto',
    } = options;
    const timing = wordTiming === 'auto' ? inferLyricWordTiming(lyrics) : wordTiming;
    const output: string[] = [];

    const title = metadata.title ?? lyrics.title;
    const artist = metadata.artist ?? lyrics.artist;
    if (title) output.push(`[ti:${sanitizeTagValue(title)}]`);
    if (artist) output.push(`[ar:${sanitizeTagValue(artist)}]`);
    if (metadata.album) output.push(`[al:${sanitizeTagValue(metadata.album)}]`);
    if (metadata.durationMs && metadata.durationMs > 0) output.push(`[length:${formatLengthTag(metadata.durationMs)}]`);
    output.push('[re:Folia]');

    let previousTagMs = Number.NEGATIVE_INFINITY;
    for (const line of lyrics.lines) {
        if (isInterludeLine(line)) continue;
        const text = oneLine(line.fullText);
        if (!text) continue;

        // 行首標籤只有 10ms 精度。和上一行撞上同一個標籤時往後推 10ms：讀回時同一標籤的
        // 連續幾行會被 splitCombinedTimeline 當成「原文 + 翻譯」，第二行就沒了。
        // 超出 99:59.99 的行寫不出合法標籤，直接停止，不把它們夾到同一個時間上連鎖合併。
        const tagMs = Math.max(Math.floor(Math.round(Math.max(line.startTime, 0) * 1000) / 10) * 10, previousTagMs + 10);
        if (tagMs > MAX_TIMESTAMP_MS) break;
        previousTagMs = tagMs;
        const lineTag = formatLrcLineTimestamp(tagMs / 1000);
        const useWordTiming = timing === 'word' && line.words.length > 0 && line.wordTimingEstimated !== true;
        output.push(`${lineTag}${useWordTiming ? serializeWordTimedBody({ ...line, fullText: text }) : text}`);

        const translation = includeTranslation && line.translation ? oneLine(line.translation) : '';
        if (translation) output.push(`${lineTag}${translation}`);
        const romanization = includeRomanization && line.romanization ? oneLine(line.romanization) : '';
        if (romanization) output.push(`${lineTag}${romanization}`);
    }

    return `${output.join('\n')}\n`;
};
