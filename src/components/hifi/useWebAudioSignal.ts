import { useSyncExternalStore } from 'react';
import { usePlaybackStore } from '../../stores/usePlaybackStore';
import { getPlaybackRepresentation, onPlaybackRepresentationRegistered } from '../../services/playbackRecovery/representationRegistry';
import { webAudioSignal } from './webAudioSignal';

// 轉碼登記和播放源切換都能更新面板；只讀當前引擎的源，避免把快取中的轉碼誤報為正在使用。

const subscribe = (notify: () => void) => onPlaybackRepresentationRegistered(notify);

export const useWebAudioSignal = () => {
    const song = usePlaybackStore(state => state.currentSong);
    const source = usePlaybackStore(state => state.audioSrc);
    const representation = useSyncExternalStore(subscribe, () => getPlaybackRepresentation(song), () => null);
    return webAudioSignal(source, representation);
};
