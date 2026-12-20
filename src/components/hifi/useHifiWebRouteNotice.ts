import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { PlayerState } from '../../types';
import type { SongResult } from '../../types';
import { useHifiSettingsStore } from '../../stores/useHifiSettingsStore';
import { usePlaybackStore } from '../../stores/usePlaybackStore';
import { setStatusMessage } from '../../stores/useStatusMessageStore';
import { useHifiEngineStore } from '../../services/hifi/hifiEngine';
import { playbackKindOfSong } from '../../services/hifi/hifiEligibility';

// src/components/hifi/useHifiWebRouteNotice.ts
// 開著 HiFi 時線上歌曲不歸 mpv：它照舊從 Web 引擎、播放設定裡的輸出裝置出聲，獨佔也管不到它。聽的人多半以為也走獨佔，
// 這裡在本次會話第一首開始放的線上歌曲上提示一次，說清楚聲音從哪裡出來。

let shown = false;

/** 測試用：忘掉本次會話已經提示過。 */
export const resetHifiWebRouteNotice = () => {
    shown = false;
};

/** 開著 HiFi、mpv 可用時開始放一首線上歌曲：提示一次。 */
export const maybeShowHifiWebRouteNotice = (song: SongResult | null, playerState: PlayerState, t: TFunction) => {
    if (shown || !song || playerState !== PlayerState.PLAYING) return;
    if (playbackKindOfSong(song) !== 'online') return;
    const engine = useHifiEngineStore.getState();
    if (!useHifiSettingsStore.getState().enabled || !engine.supported || engine.runtime?.available !== true) return;
    shown = true;
    const exclusive = useHifiSettingsStore.getState().exclusive && typeof window !== 'undefined' && window.electron?.platform !== 'linux';
    setStatusMessage({
        type: 'info',
        text: t('hifi.notice.onlineNotHifi'),
        note: t(exclusive ? 'hifi.notice.onlineNotHifiExclusiveNote' : 'hifi.notice.onlineNotHifiNote'),
    });
};

// 挂在 App 里一次。
export function useHifiWebRouteNotice() {
    const { t } = useTranslation();
    const currentSong = usePlaybackStore(state => state.currentSong);
    const playerState = usePlaybackStore(state => state.playerState);
    useEffect(() => {
        maybeShowHifiWebRouteNotice(currentSong, playerState, t);
    }, [currentSong, playerState, t]);
}
