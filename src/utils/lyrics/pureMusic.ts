import type { Line } from '../../types';
import { createStaffCreditMatcher, isColonShaped, isFillerLine, isSpacedStaffLine } from './staffCredits';

// src/utils/lyrics/pureMusic.ts
// 純音樂判定的唯一入口：各 provider、快取回放、visualizer 切換都應走 isPureMusicLyricText，
// 不要再各寫一份 includes('純音樂')。判定保守：只認「整行就是純音樂提示語」的文本，
// 歌詞正文裡恰好出現“純音樂”三個字、或者根本沒有歌詞，都不算純音樂。

const LRC_TAG_PATTERN = /\[[^\]]*]/g;
// 逐字時間標籤：KRC `<0,500,0>`、增強 LRC `<00:01.00>`、YRC `(0,500,0)`。
// 不去掉的話，酷狗按字拆開的“純 音 樂”拼不回整句。
const WORD_TIMING_TAG_PATTERN = /<[\d:.,\s]*>|\(\d+,\d+,\d+\)/g;
const JSON_LINE_PATTERN = /^\s*\{.*}\s*$/;
const NOTICE_IGNORED_CHARS_PATTERN = /[\s\p{P}\p{S}]+/gu;

// 去掉空白與標點後整行匹配，覆蓋“純音樂，請欣賞”“純音樂請欣賞”“純音樂,請欣賞”“純音樂 請欣賞”
// 以及“此歌曲為沒有填詞的純音樂，請您欣賞”這類帶字首的寫法（含繁體）。必須整行錨定。
const NOTICE_PREFIX = '(?:[此本](?:首)?(?:歌曲|曲目|作品|乐曲|曲)?[为是]?)?(?:(?:没有|无)(?:填词|歌词)的)?';
const PURE_MUSIC_NOTICE_LINE = new RegExp(`^${NOTICE_PREFIX}[纯純]音[乐樂]敬?[请請][您你]?欣[赏賞]$`);
// QQ also returns this complete notice without the closing greeting. Keep the
// full sentence anchored so a bare title or an ordinary lyric is not removed.
const QQ_INSTRUMENTAL_NOTICE_LINE = /^此歌曲[为為][没沒]有填[词詞]的[纯純]音[乐樂]$/u;
// 標題行常見寫法“歌名 - 歌手”。
const HEADER_LINE_PATTERN = /\s[-–—]\s/;
const isStaffCreditLine = createStaffCreditMatcher();

export const hasNeteasePureMusicFlag = (source?: {
    pureMusic?: boolean;
    lrc?: { pureMusic?: boolean };
    yrc?: { pureMusic?: boolean };
    ytlrc?: { pureMusic?: boolean };
    tlyric?: { pureMusic?: boolean };
} | null): boolean => {
    if (!source) return false;

    return Boolean(
        source.pureMusic
        || source.lrc?.pureMusic
        || source.yrc?.pureMusic
        || source.ytlrc?.pureMusic
        || source.tlyric?.pureMusic
    );
};

// 拆成去掉各類時間標籤的非空行，並丟掉整行 JSON 後設資料。
const splitCleanLyricLines = (text?: string | null): string[] => {
    if (!text) return [];

    return text
        .replace(/\uFEFF/g, '')
        .split(/\r?\n/)
        .map(line => line.replace(LRC_TAG_PATTERN, '').replace(WORD_TIMING_TAG_PATTERN, '').trim())
        .filter(line => line && !JSON_LINE_PATTERN.test(line));
};

const isPureMusicNoticeLine = (line: string): boolean => {
    const normalized = line.replace(NOTICE_IGNORED_CHARS_PATTERN, '');
    return PURE_MUSIC_NOTICE_LINE.test(normalized) || QQ_INSTRUMENTAL_NOTICE_LINE.test(normalized);
};

// 提示語旁邊允許出現的非歌詞行：製作人員署名、“欄位：內容”形狀的後設資料、“歌名 - 歌手”標題、純符號佔位。
const isNoticeCompanionLine = (line: string): boolean => {
    const asLine = { fullText: line } as Line;
    return isStaffCreditLine(asLine)
        || isColonShaped(asLine)
        || isSpacedStaffLine(asLine)
        || isFillerLine(asLine)
        || HEADER_LINE_PATTERN.test(line);
};

/**
 * 歌詞文本是否明確標記為純音樂：至少有一行整行就是純音樂提示語，且除此之外只剩署名、後設資料、
 * 標題或佔位行。出現任何一行像真正的歌詞就返回 false；空文本也返回 false（無歌詞不等於純音樂）。
 */
export const isPureMusicLyricText = (text?: string | null): boolean => {
    let hasNotice = false;
    for (const line of splitCleanLyricLines(text)) {
        if (isPureMusicNoticeLine(line)) {
            hasNotice = true;
            continue;
        }
        if (!isNoticeCompanionLine(line)) {
            return false;
        }
    }
    return hasNotice;
};

// 已經解析成行的歌詞用同一條規則判定，供不經 provider 文本判定的來源（本地、Navidrome、QQ 等）兜底。
export const isPureMusicLyricLines = (lines: ReadonlyArray<{ fullText: string }> | null | undefined): boolean => (
    Boolean(lines?.length) && isPureMusicLyricText(lines!.map(line => line.fullText).join('\n'))
);
