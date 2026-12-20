import { splitCombinedTimeline } from './timelineSplitter';
import { formatLrcTimestamp } from './lrcTimestamp';

export interface EmbeddedLrcNormalizationResult {
    mainText: string;
    translationText: string;
    romanizationText?: string;
}

export interface EmbeddedUsltLikeTag {
    language?: string;
    descriptor?: string;
    text: string;
}

export interface EmbeddedStructuredLyricLine {
    start?: number;
    value?: string;
}

function isTranslationUsltTag(tag: EmbeddedUsltLikeTag): boolean {
    const language = tag.language?.toLowerCase();
    const descriptor = tag.descriptor?.toLowerCase() || '';

    return language === 'chi'
        || language === 'zho'
        || descriptor.includes('translation')
        || descriptor.includes('trans');
}

export function normalizeEmbeddedLrcText(
    textContent?: string,
    translationContent?: string
): EmbeddedLrcNormalizationResult {
    if (!textContent) {
        return { mainText: '', translationText: '' };
    }

    // 正文自己就可能是「原文/譯文共用同一時間戳」的合併時間軸，這和標籤裡另有沒有翻譯無關。
    // 先無條件拆正文，再決定副軌用誰；否則譯文行會留在主軌裡，被當成一行行獨立歌詞渲染。
    // 保留獨立定時譯文的優先順序，避免正文中不完整的譯文覆蓋整軌；僅純文本標籤使用拆軌結果兜底。
    const { main, trans, romanization } = splitCombinedTimeline(textContent);
    // 同時保留 LRC、增強 LRC 和 AWLRC 標籤的時間戳形式；這裡只區分純文本，不重新校驗歌詞格式。
    const hasTranslationTimestamp = /(?:\[\d+(?::\d+){0,2}[.:]\d+\]|<\d{2}:\d{2}[.:]\d{2,3}>)/.test(translationContent || '');
    return {
        mainText: main,
        translationText: hasTranslationTimestamp ? translationContent! : trans || translationContent || '',
        romanizationText: romanization
    };
}

export function normalizeEmbeddedUsltTags(
    usltTags: EmbeddedUsltLikeTag[] | undefined
): EmbeddedLrcNormalizationResult {
    if (!usltTags?.length) {
        return { mainText: '', translationText: '' };
    }

    if (usltTags.length === 1) {
        return normalizeEmbeddedLrcText(usltTags[0].text);
    }

    const translationTag = usltTags.find(tag => isTranslationUsltTag(tag));
    if (translationTag) {
        return normalizeEmbeddedLrcText(
            usltTags.find(tag => tag !== translationTag)?.text,
            translationTag.text
        );
    }

    return normalizeEmbeddedLrcText(usltTags[0].text, usltTags[1].text);
}

export function normalizeEmbeddedStructuredLyrics(
    structuredLyrics: EmbeddedStructuredLyricLine[] | undefined
): EmbeddedLrcNormalizationResult {
    if (!structuredLyrics?.length) {
        return { mainText: '', translationText: '' };
    }

    const groups = new Map<number, string[]>();

    structuredLyrics.forEach(line => {
        const value = (line.value || '').trim();
        if (!value) {
            return;
        }

        const start = line.start || 0;
        const current = groups.get(start) || [];
        current.push(value);
        groups.set(start, current);
    });

    const mainLines: string[] = [];
    const translationLines: string[] = [];

    [...groups.entries()]
        .sort((a, b) => a[0] - b[0])
        .forEach(([start, values]) => {
            const prefix = formatLrcTimestamp(start);
            if (values[0]) {
                mainLines.push(`${prefix}${values[0]}`);
            }
            if (values[1]) {
                translationLines.push(`${prefix}${values[1]}`);
            }
        });

    return {
        mainText: mainLines.join('\n'),
        translationText: translationLines.join('\n')
    };
}
