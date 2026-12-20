import { LYRICS_ANIMATION_SETTINGS_GEOMETRY as G } from '../../surfaces/settings/settingsSections.geometry';
import type { PonderAnchorSource, PonderRelativeRect, PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/settings/lyricsAnimationSettings.target.ts
// 設定 · 外觀裡的「歌詞動畫」那一組。
//
// 單獨成一個目標而不是並進 settings-page：那一章講的是「設定怎麼分組、怎麼搜」，
// 而這裡要回答的是一個具體問題 —— 換歌詞動畫到底在哪兒換。這兩件事的讀者不是同一批人。
//
// 這一組只有一行：通往歌詞樣式視窗的入口。幾何來自 settingsSections.geometry，
// 和 settingsSections.surface.tsx 畫的是同一組數。

const panel = {
    kind: 'synthetic',
    rect: { left: 0.5, top: 0.28, width: 0.46, height: 0.30, anchorX: 'center' },
    role: 'surface',
    surfaceKind: 'lyrics-animation-settings',
    labelKey: 'ponder.anchors.lyricsAnimation.panel',
} satisfies PonderAnchorSource;

const region = (rect: PonderRelativeRect, labelKey: string): PonderAnchorSource => (
    { kind: 'relative', from: 'panel', rect, role: 'region', labelKey }
);

const anchors = {
    panel,
    entry: region(G.entry, 'ponder.anchors.lyricsAnimation.entry'),
} satisfies Record<string, PonderAnchorSource>;

/** 換歌詞動畫的入口在哪，點開是什麼。 */
const entryPoint: PonderSceneScript = {
    id: 'lyrics-animation-entry',
    titleKey: 'ponder.scenes.lyricsAnimationEntry',
    action: {
        kind: 'openSettings',
        anchorId: 'lyricsRenderer',
        labelKey: 'ponder.actions.openLyricsAnimation',
    },
    anchors,
    steps: [
        { kind: 'highlight', id: 'markEntry', anchor: 'entry', intensity: [0, 0.8], durationMs: 460, keyframe: true },
        {
            kind: 'caption', id: 'where',
            textKey: 'ponder.captions.lyricsAnimation.where',
            pointTo: { anchor: 'entry' }, durationMs: 5200, withPrevious: true,
        },
        { kind: 'pause', id: 'readWhere' },

        { kind: 'cursor', id: 'openPlayground', to: { anchor: 'entry' }, press: 'tap', durationMs: 660, keyframe: true },
        // 高亮是骨架層畫的，歌詞樣式視窗蓋上來它不會跟著走，得顯式熄掉。
        { kind: 'highlight', id: 'dimEntry', anchor: 'entry', intensity: [0.8, 0], durationMs: 420, withPrevious: true },
        { kind: 'surfaceState', id: 'playgroundOpens', anchor: 'panel', state: 'playground-open', transition: 'zoom', durationMs: 560 },
        {
            kind: 'caption', id: 'playground',
            textKey: 'ponder.captions.lyricsAnimation.playground',
            pointTo: { anchor: 'panel' }, durationMs: 5800, withPrevious: true,
        },
        { kind: 'pause', id: 'readPlayground' },

        {
            kind: 'caption', id: 'sections',
            textKey: 'ponder.captions.lyricsAnimation.playgroundSections',
            pointTo: { anchor: 'panel' }, durationMs: 6000, keyframe: true,
        },
        { kind: 'pause', id: 'readSections' },
    ],
};

export default {
    id: 'lyrics-animation-settings',
    titleKey: 'ponder.targets.lyricsAnimationSettings',
    category: 'appearance',
    summaryKey: 'ponder.summaries.lyrics_animation_settings',
    hoverSelector: '[data-settings-anchor="lyricsRenderer"]',
    relatedTargetIds: ['settings-page', 'theme-settings'],
    scenes: [entryPoint],
} satisfies PonderTargetDefinition;
