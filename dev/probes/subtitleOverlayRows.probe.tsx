import React from 'react';
import VisualizerSubtitleOverlay from '../../src/components/visualizer/VisualizerSubtitleOverlay';
import { resolveSubtitleFontSizes } from '../../src/components/visualizer/subtitleFontSizes';
import { DEFAULT_THEME } from '../../src/services/baseThemes';
import type { Line, SubtitleOverlayLayout } from '../../src/types';
import type { ProbeDefinition } from './definition';
// dev/probes/subtitleOverlayRows.probe.tsx

/**
 * 共用底部字幕的單行 / 雙行 / 三行佈局（SubtitleOverlayLayout）。
 *
 * 掛的是真實的 VisualizerSubtitleOverlay，只把歌詞行和行佈局交給按鈕切換。
 * 要看的是：行按佈局從上到下排、第一行之後的行小一檔；這一句缺哪種資料就少哪一行、不留空行；
 * 「下一句」依次取接下來的兩句；單行佈局這一句什麼都沒有時，照舊改為預覽接下來的歌詞，
 * 佈局以 |only 結尾時不預覽、什麼都不顯示；
 * 第一行不是當前句的多行佈局（羅馬音 + 翻譯）不顯示歌詞原文。
 */

const LINES: Record<string, Line> = {
    both: { startTime: 1, endTime: 2, fullText: 'おはよう', romanization: 'ohayou', translation: '早安', words: [] },
    romanizationOnly: { startTime: 1, endTime: 2, fullText: 'おはよう', romanization: 'ohayou', words: [] },
    translationOnly: { startTime: 1, endTime: 2, fullText: 'おはよう', translation: '早安', words: [] },
    neither: { startTime: 1, endTime: 2, fullText: 'おはよう', words: [] },
};

const NEXT_LINES: Line[] = [
    { startTime: 2, endTime: 3, fullText: 'こんにちは', translation: '午安', words: [] },
    { startTime: 3, endTime: 4, fullText: 'こんばんは', translation: '晚上好', words: [] },
];

const LAYOUTS: SubtitleOverlayLayout[] = [
    'translation',
    'translation|only',
    'romanization',
    'current',
    'current+next',
    'current+translation',
    'current+romanization+translation',
    'current+next+next',
    'romanization+translation',
    'romanization+translation|only',
];

const SubtitleOverlayRowsProbe: React.FC = () => {
    const [layout, setLayout] = React.useState<SubtitleOverlayLayout>('current+romanization+translation');
    const [lineKey, setLineKey] = React.useState<keyof typeof LINES>('both');

    return (
        <div className="min-h-screen p-8 text-zinc-200" style={{ background: DEFAULT_THEME.backgroundColor }}>
            <div className="flex flex-wrap gap-2 text-xs">
                {LAYOUTS.map(value => (
                    <button
                        key={value}
                        type="button"
                        data-probe-layout={value}
                        className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5"
                        onClick={() => setLayout(value)}
                    >
                        {value}
                    </button>
                ))}
                {Object.keys(LINES).map(value => (
                    <button
                        key={value}
                        type="button"
                        data-probe-line={value}
                        className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5"
                        onClick={() => setLineKey(value)}
                    >
                        {value}
                    </button>
                ))}
            </div>
            <div className="relative mt-6 h-96 w-full overflow-hidden rounded-xl border border-white/10">
                <VisualizerSubtitleOverlay
                    showText
                    activeLine={LINES[lineKey]}
                    recentCompletedLine={null}
                    nextLines={NEXT_LINES}
                    theme={DEFAULT_THEME}
                    {...resolveSubtitleFontSizes(1)}
                    subtitleOverlayLayout={layout}
                />
            </div>
        </div>
    );
};

const definition: ProbeDefinition = {
    id: 'subtitleOverlayRows',
    title: '底部字幕單行 / 雙行 / 三行',
    description: '各種行佈局從上到下排、第一行之後小一檔；缺資料的行省略不留空；「下一句」依次取接下來的兩句。',
    Component: SubtitleOverlayRowsProbe,
};

export default definition;
