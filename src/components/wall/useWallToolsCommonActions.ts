import { useSyncExternalStore } from 'react';
import { Disc3, ListMusic, Settings, Shuffle, Sparkles, Volume1, Volume2, VolumeX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAudioSettingsStore } from '../../stores/useAudioSettingsStore';
import { useLatticeSettingsStore } from '../../stores/useLatticeSettingsStore';
import { usePlaybackStore } from '../../stores/usePlaybackStore';
import type { WallToolsEntry, WallToolsQuickAction } from './WallToolsRows';
import { useWallToolsHost, type WallToolsHostSnapshot } from './wallToolsHost';

// src/components/wall/useWallToolsCommonActions.ts
// 牆面工具面板裡與牆無關的公共部分（兩面牆一樣）：快捷排的洗牌、主題、佇列、播放器、設定五格，以及音量滑條。
// 動作來自宿主（wallToolsHost，App 經 WallToolsDockHost 提供）；沒有宿主時（元件探針、Ponder 合成介面）洗牌、主題、
// 播放器、設定四格跳過，佇列格照畫但停用，音量照常讀寫音量 store、只是拖動時不預覽。
// 佇列格開合面板上方的佇列浮島（WallToolsQueueIsland）：開合記在 useLatticeSettingsStore.wallToolsQueueIslandOpen，
// 私人 FM 下停用、浮島不顯示（偏好保留，FM 結束後照舊展開）。
// 每面牆只給和場景有關的 locate / destination 兩格與自己的 entries，由 WallToolsSurface 按固定順序拼起來。

const NO_HOST_SNAPSHOT: WallToolsHostSnapshot = { themeGeneration: 'unavailable', canShuffleQueue: false };
const noopSubscribe = () => () => {};
const readNoHostSnapshot = () => NO_HOST_SNAPSHOT;

/** 音量圖示隨顯示的值變（與播放頁面板的音量行同一套：0 / 靜音、小於一半、其餘）。 */
const volumeIcon = (value: number) => (value === 0 ? VolumeX : value < 0.5 ? Volume1 : Volume2);

/** 拖動或按鍵改音量時先解除靜音（拖到一個音量就是想聽見它）。 */
const unmuteForVolumeChange = () => {
    const audio = useAudioSettingsStore.getState();
    if (audio.isMuted) audio.handleToggleMute();
};

export type WallToolsCommonActions = {
    shuffle: WallToolsQuickAction | null;
    theme: WallToolsQuickAction | null;
    queue: WallToolsQuickAction;
    openPlayer: WallToolsQuickAction | null;
    settings: WallToolsQuickAction | null;
    volume: WallToolsEntry;
    /** 佇列浮島此刻該不該顯示（面板開啟時）：有宿主、不在私人 FM、偏好是展開。 */
    queueIslandShown: boolean;
};

/** 組裝公共的五格與音量（每次渲染重算；只在面板開啟時用到）。queueIslandId 是浮島的 id（佇列格的 aria-controls）。 */
export const useWallToolsCommonActions = ({ queueIslandId }: { queueIslandId: string }): WallToolsCommonActions => {
    const { t } = useTranslation();
    const host = useWallToolsHost();
    const snapshot = useSyncExternalStore(host?.subscribe ?? noopSubscribe, host?.getSnapshot ?? readNoHostSnapshot);
    const isFmMode = usePlaybackStore(state => state.isFmMode);
    // 外部 Stage 播放時洗牌不可用（selectQueueShufflable 與 shuffleQueue 本身都拒絕），原因要說清楚，而不是「至少兩首」。
    const isStagePlayback = usePlaybackStore(state => state.activePlaybackContext === 'stage');
    const hasCurrentSong = usePlaybackStore(state => state.currentSong !== null);
    const volume = useAudioSettingsStore(state => state.volume);
    const isMuted = useAudioSettingsStore(state => state.isMuted);
    const queueIslandOpen = useLatticeSettingsStore(state => state.wallToolsQueueIslandOpen);

    const themeBusy = snapshot.themeGeneration === 'busy';
    const shuffle: WallToolsQuickAction | null = host ? {
        id: 'shuffle-queue',
        icon: Shuffle,
        label: t('wallTools.shuffle'),
        kbd: ': + R',
        disabled: !snapshot.canShuffleQueue,
        status: snapshot.canShuffleQueue
            ? undefined
            : t(isStagePlayback ? 'wallTools.shuffleUnavailableInStage' : 'wallTools.shuffleUnavailable'),
        // 不收起：洗完還能再洗一次，提示條報「播放佇列已打亂」。
        keepOpen: true,
        onSelect: host.shuffleQueue,
    } : null;
    const theme: WallToolsQuickAction | null = host ? {
        id: 'generate-theme',
        icon: Sparkles,
        label: t('wallTools.theme'),
        disabled: snapshot.themeGeneration !== 'ready',
        busy: themeBusy,
        status: themeBusy
            ? t('wallTools.themeBusy')
            : snapshot.themeGeneration === 'unavailable' ? t('wallTools.themeUnavailable') : undefined,
        // 不收起：讓人看到「生成中」，生成完按鈕恢復。
        keepOpen: true,
        onSelect: host.generateTheme,
    } : null;
    // 私人 FM 沒有可編輯的佇列：停用並寫原因。其餘時候這一格開合佇列浮島（aria-expanded / aria-controls），狀態寫下一步會怎樣。
    const queueAvailable = host !== null && !isFmMode;
    const queueIslandShown = queueAvailable && queueIslandOpen;
    const queue: WallToolsQuickAction = {
        id: 'queue',
        icon: ListMusic,
        label: t('wallTools.queue'),
        disabled: !queueAvailable,
        status: host && isFmMode
            ? t('wallTools.queueUnavailableInFm')
            : queueAvailable ? t(queueIslandShown ? 'wallTools.queueHide' : 'wallTools.queueShow') : undefined,
        // 不收起：佇列浮島疊在面板上面，和麵板一起開著。
        keepOpen: true,
        expanded: queueAvailable ? queueIslandShown : undefined,
        controls: queueIslandShown ? queueIslandId : undefined,
        onSelect: () => useLatticeSettingsStore.getState().setWallToolsQueueIslandOpen(!queueIslandOpen),
    };
    const openPlayer: WallToolsQuickAction | null = host ? {
        id: 'open-player',
        icon: Disc3,
        label: t('wallTools.openPlayer'),
        disabled: !hasCurrentSong,
        status: hasCurrentSong ? undefined : t('wallTools.openPlayerUnavailable'),
        onSelect: host.openPlayer,
    } : null;
    // 快捷排最右一格：開啟設定（選項頁）。設定彈窗蓋在牆上，面板隨之收起。
    const settings: WallToolsQuickAction | null = host ? {
        id: 'open-settings',
        icon: Settings,
        label: t('wallTools.openSettings'),
        onSelect: host.openSettings,
    } : null;

    const volumeEntry: WallToolsEntry = {
        kind: 'slider',
        id: 'volume',
        label: t('ui.volume'),
        value: isMuted ? 0 : volume,
        icon: Volume2,
        iconFor: volumeIcon,
        iconAction: {
            label: isMuted ? t('wallTools.unmute') : t('wallTools.mute'),
            pressed: isMuted,
            onPress: () => useAudioSettingsStore.getState().handleToggleMute(),
        },
        formatValue: value => (isMuted ? t('wallTools.muted') : `${Math.round(value * 100)}%`),
        onPreview: value => {
            unmuteForVolumeChange();
            host?.previewVolume(value);
        },
        onCommit: value => {
            unmuteForVolumeChange();
            useAudioSettingsStore.getState().handleSetVolume(value);
        },
    };

    return { shuffle, theme, queue, openPlayer, settings, volume: volumeEntry, queueIslandShown };
};
