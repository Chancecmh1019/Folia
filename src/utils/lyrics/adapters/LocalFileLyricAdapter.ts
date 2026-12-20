import { LyricData } from '../../../types';
import { LyricAdapter } from '../LyricAdapter';
import { LyricProcessingOptions, RawLocalFileLyric } from '../types';
import { parseLyricsAsync } from '../workerClient';
import { splitCombinedTimeline } from '../timelineSplitter';
import { detectTimedLyricFormat } from '../formatDetection';
import { extractAwlrcContainer } from '../awlrcContainer';
import { parseFoliaLyricDocument } from '../foliaLyricDocument';

export class LocalFileLyricAdapter implements LyricAdapter<RawLocalFileLyric> {
    async parse(source: RawLocalFileLyric, options: LyricProcessingOptions = {}): Promise<LyricData | null> {
        if (!source.lrcContent) return null;

        // Folia 自己匯出的 `.fia` 已經是解析好的 LyricData，直接載入，不再過解析器。
        const foliaLyrics = parseFoliaLyricDocument(source.lrcContent);
        if (foliaLyrics) return foliaLyrics;

        // 酷狗/洛雪匯出的 LRC 把權威資料放在末尾的 `[awlrc:...]` 容器裡，正文的分塊佈局只是冗餘顯示層。
        // 命中容器時直接取容器，跳過 splitCombinedTimeline 與格式嗅探。
        const container = extractAwlrcContainer(source.lrcContent);
        if (container?.awlrc || container?.lrc) {
            const translation = source.tLrcContent || container.tlrc || '';
            const romanization = source.rLrcContent || container.rlrc || '';
            return container.awlrc
                ? await parseLyricsAsync('awlrc', container.awlrc, translation, options, romanization)
                : await parseLyricsAsync('lrc', container.lrc!, translation, options, romanization);
        }

        let mainLrc = source.lrcContent;
        let transLrc = source.tLrcContent || '';
        let romanizationLrc = source.rLrcContent || '';
        let format = source.formatHint || detectTimedLyricFormat(mainLrc);

        if (format !== 'ttml') {
            const { main, trans, romanization } = splitCombinedTimeline(mainLrc);
            mainLrc = main;
            transLrc ||= trans;
            romanizationLrc ||= romanization;
            format = source.formatHint || detectTimedLyricFormat(mainLrc);
        }

        return await parseLyricsAsync(format, mainLrc, transLrc, options, romanizationLrc);
    }
}
