import { useMemo } from 'react';
import { usePlaybackStore } from '../../../stores/usePlaybackStore';
import { getPlaybackSongKey } from '../../../utils/appPlaybackGuards';

// src/library/suites/bravais/useBravaisPlaybackMarks.ts
// 正在播放的那首、已在佇列裡的歌（按播放鍵）：surface 據此給層描述標 nowPlayingKey / queuedKeys（正在播放的磁貼
// 畫 is-current，聚焦卡顯示「✓ 已在佇列」）。只訂閱歌曲身份與佇列引用，播放進度不會讓它重算。

const NO_KEYS: ReadonlySet<string> = new Set();

export const useBravaisPlaybackMarks = () => {
    const currentSong = usePlaybackStore(state => state.currentSong);
    const playQueue = usePlaybackStore(state => state.playQueue);
    const playbackKey = useMemo(() => (currentSong ? getPlaybackSongKey(currentSong) : null), [currentSong]);
    const queuedPlaybackKeys = useMemo<ReadonlySet<string>>(
        () => (playQueue.length ? new Set(playQueue.map(getPlaybackSongKey)) : NO_KEYS),
        [playQueue],
    );
    return { playbackKey, queuedPlaybackKeys };
};
