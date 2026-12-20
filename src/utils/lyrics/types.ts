import { LyricData } from '../../types';
import type { LyricParseFormat } from './parserCore';
import type { StructuredLyric, StructuredLyricLine } from '../../types/navidrome';

export type UnifiedLyric = LyricData;

export interface LyricProcessingOptions {
    includeInterludes?: boolean;
    songId?: number;
    fetchChorusRanges?: (songId: number) => Promise<Array<{ startTime: number; endTime: number }>>;
}

// 歌詞開頭製作人員（staff / credits）塊的處理契約，跨 utils / store / 設定面板共用。
export type LyricStaffPolicy = 'keep' | 'smart' | 'hide';
export type LyricStaffVerdict = 'none' | 'keep' | 'retime' | 'hide';

// 是否把前奏塊相鄰的行併入塊：off 不吸收，before 只吸收塊之前的行，both 前後都吸收。
// 判據是單行耗時（低於「每行最少停留」），不是字數。
export type LyricStaffAbsorbMode = 'off' | 'before' | 'both';

export interface LyricStaffPolicyOptions {
    policy?: LyricStaffPolicy;
    minDwellSeconds?: number;
    /** 自定義識別正則；留空使用內建詞表。 */
    pattern?: string | null;
    /** 是否把前奏塊相鄰的行併入塊；預設 'off' 保證舊呼叫行為不變。 */
    absorbMode?: LyricStaffAbsorbMode;
}

export interface LyricStaffDecision {
    verdict: LyricStaffVerdict;
    /** 命中的 staff 行數，不含吸收進來的行。 */
    blockLineCount: number;
    /** 從塊首到第一句歌詞之間的可用秒數。 */
    windowSeconds: number;
    /** 完整展示這些 staff 行所需的秒數，吸收行也算一行。 */
    requiredSeconds: number;
    /** 判定為署名的行下標。 */
    staffIndexes: number[];
    /** 塊佔據的全部行下標，含分隔符行與吸收行；隱藏時整組一起去掉。 */
    memberIndexes: number[];
    /** 吸收進塊的相鄰行數量。 */
    absorbedLineCount: number;
    /** 吸收進塊的行下標，升序；始終是 memberIndexes 的子集。 */
    absorbedIndexes: number[];
}

export interface RawEmbeddedLyric {
    type: 'embedded';
    // Raw USLT tags parsed from music-metadata.
    usltTags?: Array<{ language?: string, descriptor?: string, text: string }>;
    // Fallback simple strings (e.g. from IndexedDB cache).
    textContent?: string;
    translationContent?: string;
}

export interface RawLocalFileLyric {
    type: 'local';
    lrcContent: string;
    tLrcContent?: string;
    // Separate romanization track; wins over one split out of a combined timeline, like tLrcContent.
    rLrcContent?: string;
    formatHint?: LyricParseFormat;
}

export interface RawQrcLyric {
    type: 'qrc';
    qrcContent: string;
    translationContent?: string;
}

export interface RawNeteaseLyric {
    type: 'netease';
    lrc?: {
        lyric?: string;
        pureMusic?: boolean;
        yrc?: { lyric?: string; pureMusic?: boolean };
        ytlrc?: { lyric?: string; pureMusic?: boolean };
        yromalrc?: { lyric?: string; pureMusic?: boolean };
        romalrc?: { lyric?: string; pureMusic?: boolean };
    };
    yrc?: { lyric?: string; pureMusic?: boolean };
    ytlrc?: { lyric?: string; pureMusic?: boolean };
    yromalrc?: { lyric?: string; pureMusic?: boolean };
    tlyric?: { lyric?: string; pureMusic?: boolean };
    romalrc?: { lyric?: string; pureMusic?: boolean };
    pureMusic?: boolean;
}

export interface RawNavidromeLyric {
    type: 'navidrome';
    // OpenSubsonic structured lyrics
    structuredLyrics?: StructuredLyric | StructuredLyric[] | StructuredLyricLine[];
    // Standard Subsonic plain lyrics string
    plainLyrics?: string;
}

export type RawLyricSource = 
    | RawEmbeddedLyric 
    | RawLocalFileLyric 
    | RawQrcLyric
    | RawNeteaseLyric 
    | RawNavidromeLyric;
