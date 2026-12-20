import { useEffect, useRef } from 'react';
import { usePlaybackStore } from '../../../../stores/usePlaybackStore';
import { getPlaybackSongKey } from '../../../../utils/appPlaybackGuards';
import { fmLookaheadWanted, topUpPersonalFm } from './personalFmLookahead';

// src/components/app/playback/start/usePersonalFmLookahead.ts
// 私人 FM 里正在播放的歌一落到佇列最後兩首就提前續一批（personalFmLookahead.ts）。每首歌最多試一次：
// 電臺給回來的全是佇列裡已有的歌時，不對同一首反覆請求，留給「下一首」自己再續。舞臺接管播放時不續。

export function usePersonalFmLookahead(isNowPlayingStageActive: boolean) {
    const isFmMode = usePlaybackStore(state => state.isFmMode);
    const currentSong = usePlaybackStore(state => state.currentSong);
    const playQueue = usePlaybackStore(state => state.playQueue);
    const triedKeyRef = useRef<string | null>(null);
    const inFlightRef = useRef(false);

    useEffect(() => {
        if (isNowPlayingStageActive || inFlightRef.current || !currentSong) return;
        if (!fmLookaheadWanted(isFmMode, playQueue, currentSong)) return;
        const songKey = getPlaybackSongKey(currentSong);
        if (triedKeyRef.current === songKey) return;
        triedKeyRef.current = songKey;
        inFlightRef.current = true;
        void topUpPersonalFm(currentSong).finally(() => { inFlightRef.current = false; });
    }, [currentSong, isFmMode, isNowPlayingStageActive, playQueue]);
}
