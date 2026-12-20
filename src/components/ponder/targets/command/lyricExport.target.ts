import { LYRIC_EXPORT_GEOMETRY as E } from '../../surfaces/command/lyricExport.geometry';
import type { PonderAnchorSource, PonderRelativeRect, PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/command/lyricExport.target.ts
// 命令面板裡「匯出歌詞快取」那一頁。
//
// 這一頁值得講的不是開關本身，而是三件介面上看不出來的事：
// 1. 匯出的是「播放時實際顯示的那一份」—— 自己匯入或手動匹配的歌詞優先，純音樂直接跳過；
// 2. 兩種格式不是同一份東西換個副檔名：.fia 連分詞和背景和聲一起留下，LRC 會丟；
// 3. 線上歌詞快取本身不帶歌名：播放時順手記下的歌名最先用，其次是本機快取過的歌單，最後才聯網去問。
// 另外，這一頁關掉就等於取消，匯出不在後臺繼續跑。

const panel = {
    kind: 'synthetic',
    rect: { left: 0.5, top: 0.12, width: 0.44, height: 0.66, anchorX: 'center' },
    role: 'surface',
    surfaceKind: 'lyric-export',
    labelKey: 'ponder.anchors.lyricExport.panel',
} satisfies PonderAnchorSource;

const region = (rect: PonderRelativeRect, labelKey: string): PonderAnchorSource => (
    { kind: 'relative', from: 'panel', rect, role: 'region', labelKey }
);

const anchors = {
    panel,
    card: region(E.card, 'ponder.anchors.lyricExport.card'),
    scope: region(E.scope, 'ponder.anchors.lyricExport.scope'),
    formats: region(E.formats, 'ponder.anchors.lyricExport.formats'),
    names: region(E.names, 'ponder.anchors.lyricExport.names'),
    run: region(E.run, 'ponder.anchors.lyricExport.run'),
} satisfies Record<string, PonderAnchorSource>;

/** 第一章：匯出的是哪些歌、哪一份歌詞。 */
const scope: PonderSceneScript = {
    id: 'lyric-export-scope',
    titleKey: 'ponder.scenes.lyricExportScope',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markCard', anchor: 'card', intensity: [0, 0.5], durationMs: 460, keyframe: true },
        {
            kind: 'caption', id: 'whatItIs',
            textKey: 'ponder.captions.lyricExport.whatItIs',
            pointTo: { anchor: 'card' }, durationMs: 6000, withPrevious: true,
        },
        { kind: 'pause', id: 'readWhatItIs' },

        { kind: 'highlight', id: 'dimCard', anchor: 'card', intensity: [0.5, 0], durationMs: 400, keyframe: true },
        { kind: 'highlight', id: 'markScope', anchor: 'scope', intensity: [0, 0.85], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'effective',
            textKey: 'ponder.captions.lyricExport.effective',
            pointTo: { anchor: 'scope' }, durationMs: 7000, withPrevious: true,
        },
        { kind: 'pause', id: 'readEffective' },
    ],
};

/** 第二章：兩種格式的取捨、檔名從哪來，以及關掉就是取消。 */
const formats: PonderSceneScript = {
    id: 'lyric-export-formats',
    titleKey: 'ponder.scenes.lyricExportFormats',
    anchors,
    steps: [
        { kind: 'highlight', id: 'markFormats', anchor: 'formats', intensity: [0, 0.85], durationMs: 420, keyframe: true },
        {
            kind: 'caption', id: 'formats',
            textKey: 'ponder.captions.lyricExport.formats',
            pointTo: { anchor: 'formats' }, durationMs: 7200, withPrevious: true,
        },
        { kind: 'pause', id: 'readFormats' },

        { kind: 'highlight', id: 'dimFormats', anchor: 'formats', intensity: [0.85, 0], durationMs: 400, keyframe: true },
        { kind: 'highlight', id: 'markNames', anchor: 'names', intensity: [0, 0.85], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'names',
            textKey: 'ponder.captions.lyricExport.names',
            pointTo: { anchor: 'names' }, durationMs: 6800, withPrevious: true,
        },
        { kind: 'pause', id: 'readNames' },

        { kind: 'highlight', id: 'dimNames', anchor: 'names', intensity: [0.85, 0], durationMs: 400, keyframe: true },
        { kind: 'cursor', id: 'pressRun', to: { anchor: 'run', x: 0.9 }, press: 'tap', durationMs: 620, withPrevious: true },
        { kind: 'surfaceState', id: 'startRun', anchor: 'panel', state: 'running', durationMs: 460 },
        { kind: 'highlight', id: 'markRun', anchor: 'run', intensity: [0, 0.85], durationMs: 420, withPrevious: true },
        {
            kind: 'caption', id: 'running',
            textKey: 'ponder.captions.lyricExport.running',
            pointTo: { anchor: 'run' }, durationMs: 6400, withPrevious: true,
        },
        { kind: 'pause', id: 'readRunning' },
    ],
};

export default {
    id: 'lyric-export',
    titleKey: 'ponder.targets.lyricExport',
    category: 'playback',
    summaryKey: 'ponder.summaries.lyric_export',
    hoverSelector: '[data-ponder="lyric-export-surface"], [data-ponder-lyric-export-settings-entry]',
    relatedTargetIds: ['panel-source-tab', 'command-palette'],
    scenes: [scope, formats],
} satisfies PonderTargetDefinition;
