import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import LyricSegmentationSurfaceView from '../../src/components/command-palette/surfaces/LyricSegmentationSurfaceView';
import { parseLyricsByFormat } from '../../src/utils/lyrics/parserCore';
import { createLyricSegmentationRecord, getLyricLineSegmentationKey } from '../../src/utils/lyrics/lyricSegmentationRecord';
import { DEFAULT_THEME } from '../../src/services/baseThemes';
import type { ProbeDefinition } from './definition';
import type { LyricData } from '../../src/types';
import { lyricSegmentationSurface } from '../../src/components/command-palette/surfaces/lyricSegmentationSurface';
import type { CommandSurfaceRenderArgs } from '../../src/components/command-palette/surfaces/types';
// dev/probes/lyricSegmentationSurface.probe.tsx

/**
 * 歌詞分詞面板，裝在一個和命令面板 body 一樣的固定高度盒子裡。
 *
 * 盯的是「內容再多也不能把盒子撐開」：預覽行數跟著歌詞走、沒有上限，靠 min-h-0 flex-1 從固定
 * 父級分高度。這條只有在真實瀏覽器裡量得出來，整應用的 UI 測試又拿不到已載入的歌詞
 * （測試夾具只塞了歌曲，沒有歌詞），所以放在探針裡。
 */
const LINE_COUNT = 60;

const SAMPLE = Array.from({ length: LINE_COUNT }, (_, index) => {
    const minutes = String(Math.floor(index * 3 / 60)).padStart(2, '0');
    const seconds = String(index * 3 % 60).padStart(2, '0');
    return `[${minutes}:${seconds}.00]我想要说的话，你听见了吗`;
}).join('\n');

/** 與命令面板 body 的 h-[min(496px,50vh)] 同形：高度由 CSS 給死，不隨內容變。 */
const BODY_HEIGHT_CLASS = 'h-[min(496px,50vh)] overflow-y-auto p-2';

const LyricSegmentationSurfaceProbe: React.FC<{ lyricDelayMs?: number }> = ({ lyricDelayMs = 250 }) => {
    const { t } = useTranslation();
    const parsedLyrics = useMemo(() => parseLyricsByFormat('lrc', SAMPLE), []);
    const [lyrics, setLyrics] = useState<LyricData | null>(null);
    const [query, setQuery] = useState('');
    const [savedCount, setSavedCount] = useState(0);
    const initialRecord = useMemo(() => {
        if (!parsedLyrics) return null;
        const lines: Record<string, string[]> = {};
        parsedLyrics.lines.forEach(line => {
            if (line.fullText) {
                lines[getLyricLineSegmentationKey(line)] = ['我', '想要', '说', '的话', '，', '你', '听见', '了吗'];
            }
        });
        return createLyricSegmentationRecord('local:probe', 'ai', lines);
    }, [parsedLyrics]);
    const [record, setRecord] = useState(initialRecord);
    // Match real lyric loading: the surface first mounts empty, then receives its lyrics later.
    useEffect(() => {
        const timer = window.setTimeout(() => setLyrics(parsedLyrics), lyricDelayMs);
        return () => window.clearTimeout(timer);
    }, [parsedLyrics, lyricDelayMs]);
    // The paste handler only needs setQuery; use the actual surface contract without app setup.
    const inputProps = lyricSegmentationSurface.inputProps?.({ setQuery } as CommandSurfaceRenderArgs);

    return (
        <div className="min-h-screen bg-zinc-950 p-6 text-white">
            <input
                {...inputProps}
                aria-label="Segmentation input"
                value={query}
                onChange={event => setQuery(event.target.value)}
                className="mb-2 w-[42rem] rounded bg-zinc-900 p-2"
            />
            <div data-probe-saved-count={savedCount} data-probe-record={JSON.stringify(record)} />
            <div data-probe-body className={`w-[42rem] rounded-xl bg-zinc-900 ${BODY_HEIGHT_CLASS}`}>
                <LyricSegmentationSurfaceView
                    isDaylight={false}
                    theme={DEFAULT_THEME}
                    t={(key, fallback) => t(key, { defaultValue: fallback ?? key })}
                    lyrics={lyrics}
                    setStatusMsg={() => {}}
                    record={record}
                    isAiAvailable
                    onSave={async (lines, source) => {
                        setRecord(createLyricSegmentationRecord('local:probe', source, lines));
                        setSavedCount(count => count + 1);
                    }}
                    onReset={async () => { setRecord(null); }}
                />
            </div>
        </div>
    );
};

const probe: ProbeDefinition = {
    id: 'lyricSegmentationSurface',
    title: '歌词分词面板',
    description: '固定高度的命令面板 body 里，逐行分词预览不能把盒子撑开',
    Component: LyricSegmentationSurfaceProbe,
};

export default probe;
