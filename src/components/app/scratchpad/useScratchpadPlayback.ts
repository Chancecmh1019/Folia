import { useMemo, useRef } from 'react';
import type { SongResult } from '../../../types';
import type { PlaybackNavigationOptions } from '../../../types/appPlayback';
import { usePlaybackStore } from '../../../stores/usePlaybackStore';
import { createLibraryPlaybackPort } from '../../../library/app/createLibraryPlaybackPort';
import type { HomeSurfaceProps } from '../home/homeSurfaceTypes';
import type { ScratchpadPlayback, ScratchpadQueuePort } from './ScratchpadHost';

// src/components/app/scratchpad/useScratchpadPlayback.ts
// 速記簿的播放動作：入隊、整本入隊、替換佇列走資料庫的同一個播放埠（按來源分流的入隊規則只有一份），
// 單條播放走佇列控制器的「插進佇列並播放」。另有「播放佇列」頁的動作（useScratchpadQueuePort）。

export const useScratchpadPlayback = (
    surfaceProps: HomeSurfaceProps,
    playNow: (song: SongResult) => void,
    seek: (time: number) => void,
): ScratchpadPlayback => useMemo(() => {
    const port = createLibraryPlaybackPort(surfaceProps);
    return {
        playNow,
        enqueue: port.enqueueTrack,
        enqueueAll: songs => {
            port.enqueueAll(songs);
        },
        replaceQueue: port.playAll,
        seek,
    };
}, [playNow, seek, surfaceProps]);

/**
 * 速記簿「播放佇列」頁的動作。身份穩定（setQueueOrder 隨佇列每變一次換一個身份，這裡經 ref 讀最新的）；
 * 點歌播放時交給 playSong 的佇列從 store 現讀：剛提交的拖動草稿還沒等到 App 重渲染。
 */
export const useScratchpadQueuePort = (
    playSong: (song: SongResult, queue: SongResult[], isFmCall: boolean, options: PlaybackNavigationOptions) => unknown,
    setQueueOrder: (order: SongResult[]) => void,
    shuffleQueue: () => void,
): ScratchpadQueuePort => {
    const latest = useRef({ playSong, setQueueOrder, shuffleQueue });
    latest.current = { playSong, setQueueOrder, shuffleQueue };
    return useMemo(() => ({
        playSong: song => {
            // 私人 FM 時按 FM 播：傳 false 會把 FM 關掉，FM 那一批歌變成普通佇列、不再續歌。
            const { playQueue, isFmMode } = usePlaybackStore.getState();
            void latest.current.playSong(song, playQueue, isFmMode, { shouldNavigateToPlayer: false });
        },
        setOrder: order => latest.current.setQueueOrder(order),
        shuffle: () => latest.current.shuffleQueue(),
    }), []);
};
