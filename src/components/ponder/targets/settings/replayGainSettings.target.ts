import { REPLAY_GAIN_GEOMETRY as G } from '../../surfaces/settings/playbackSettings.geometry';
import { settingsPanel, settingsRegion } from './settingsSectionShared';
import type { PonderAnchorSource, PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/settings/replayGainSettings.target.ts
// 設定 · 播放控制 · 聲音與裝置裡的 ReplayGain 那一行（音訊增益）。
//
// 值得單獨講的理由不是這三個選項難懂，而是它在應用裡有兩處入口：這裡，和控制面板
// 來源頁上那一小塊同名控制元件。兩處讀寫的是 usePlaybackStore 上同一個 replayGainMode，
// 改一處兩處都變 —— 而介面上沒有任何地方提過另一處的存在。
//
// 來源頁那一處還多一行這首歌自己的 T / A 分貝：模式選好了卻沒生效，多半是這首歌
// 壓根沒帶增益標籤，而只有那一行看得出來。

const anchors = {
    panel: settingsPanel('replay-gain-settings', 'ponder.anchors.replayGain.panel', { top: 0.3, width: 0.42, height: 0.24 }),
    modeOff: settingsRegion(G.modeOff, 'ponder.anchors.replayGain.modeOff'),
    modeTrack: settingsRegion(G.modeTrack, 'ponder.anchors.replayGain.modeTrack'),
    modeAlbum: settingsRegion(G.modeAlbum, 'ponder.anchors.replayGain.modeAlbum'),
    panelTab: settingsRegion(G.panelTab, 'ponder.anchors.replayGain.panelTab'),
    panelSummary: { kind: 'relative', from: 'panelTab', rect: G.panelSummary, role: 'region', labelKey: 'ponder.anchors.replayGain.panelSummary' },
    panelModes: { kind: 'relative', from: 'panelTab', rect: G.panelModes, role: 'region', labelKey: 'ponder.anchors.replayGain.panelModes' },
} satisfies Record<string, PonderAnchorSource>;

/** 第一章：三個選項各是什麼。 */
const modes: PonderSceneScript = {
    id: 'replay-gain-modes',
    titleKey: 'ponder.scenes.replayGainModes',
    action: {
        kind: 'openSettings',
        anchorId: 'replayGainSettings',
        labelKey: 'ponder.actions.openReplayGain',
    },
    anchors,
    steps: [
        { kind: 'highlight', id: 'markOff', anchor: 'modeOff', intensity: [0, 0.85], durationMs: 440, keyframe: true },
        {
            kind: 'caption', id: 'off',
            textKey: 'ponder.captions.replayGain.off',
            pointTo: { anchor: 'modeOff' }, durationMs: 6200, withPrevious: true,
        },
        { kind: 'pause', id: 'readOff' },

        { kind: 'highlight', id: 'dimOff', anchor: 'modeOff', intensity: [0.85, 0], durationMs: 380, keyframe: true },
        { kind: 'highlight', id: 'markTrack', anchor: 'modeTrack', intensity: [0, 0.85], durationMs: 440, withPrevious: true },
        { kind: 'highlight', id: 'markAlbum', anchor: 'modeAlbum', intensity: [0, 0.85], durationMs: 440, withPrevious: true },
        {
            kind: 'caption', id: 'trackAlbum',
            textKey: 'ponder.captions.replayGain.trackAlbum',
            pointTo: { anchor: 'modeAlbum' }, durationMs: 7000, withPrevious: true,
        },
        { kind: 'pause', id: 'readTrackAlbum' },
    ],
};

/** 第二章：來源頁上那一處是同一個值，而且它還看得出這首歌有沒有增益標籤。 */
const mirrored: PonderSceneScript = {
    id: 'replay-gain-mirrored',
    titleKey: 'ponder.scenes.replayGainMirrored',
    anchors,
    steps: [
        { kind: 'surfaceState', id: 'showPanel', anchor: 'panel', state: 'panel-mirror', transition: 'fade', durationMs: 520, keyframe: true },
        { kind: 'highlight', id: 'markPanelModes', anchor: 'panelModes', intensity: [0, 0.9], durationMs: 440, withPrevious: true },
        {
            kind: 'caption', id: 'sameValue',
            textKey: 'ponder.captions.replayGain.sameValue',
            pointTo: { anchor: 'panelModes' }, durationMs: 7000, withPrevious: true,
        },
        { kind: 'pause', id: 'readSameValue' },

        { kind: 'highlight', id: 'dimPanelModes', anchor: 'panelModes', intensity: [0.9, 0], durationMs: 380, keyframe: true },
        { kind: 'highlight', id: 'markSummary', anchor: 'panelSummary', intensity: [0, 0.95], durationMs: 440, withPrevious: true },
        {
            kind: 'caption', id: 'summary',
            textKey: 'ponder.captions.replayGain.summary',
            pointTo: { anchor: 'panelSummary' }, durationMs: 7000, withPrevious: true,
        },
        { kind: 'pause', id: 'readSummary' },
    ],
};

export default {
    id: 'replay-gain-settings',
    titleKey: 'ponder.targets.replayGainSettings',
    category: 'playback',
    summaryKey: 'ponder.summaries.replay_gain_settings',
    hoverSelector: '[data-settings-row="replayGainSettings"]',
    relatedTargetIds: ['panel-source-tab', 'transition-settings'],
    scenes: [modes, mirrored],
} satisfies PonderTargetDefinition;
