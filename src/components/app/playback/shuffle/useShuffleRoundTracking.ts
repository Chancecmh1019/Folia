import { useEffect, useRef } from 'react';
import type { SongResult } from '../../../../types';
import { getPlaybackSongKey } from '../../../../utils/appPlaybackGuards';
import { useAudioSettingsStore } from '../../../../stores/useAudioSettingsStore';
import { isQueueSongPlayable } from '../playableSong';
import { decideRoundStep, queueOrderHash, shuffleForRound } from './shuffleRound';
import { readShuffleRoundState, writeShuffleRoundState } from './shuffleRoundState';

// src/components/app/playback/shuffle/useShuffleRoundTracking.ts
// 「一輪不重複」接到播放上的兩處：按輪洗一隊歌（打亂佇列、隨機播放都經 shuffleQueueInRounds），以及切歌時記下
// 這一輪聽過了哪首。只記按輪洗出來、還保持著洗出來順序的那一隊（使用者選的：只限打亂過的佇列）；列表迴圈時這一輪
// 能播的都聽過了就自動重洗一次，不彈「佇列已打亂」，正在播的這首釘在最前、不打斷。

/**
 * 按輪洗一隊歌並記下這一輪。`currentSong` 在隊裡時釘在最前（打亂佇列、整輪重洗）；不給時整隊都洗（合集的隨機
 * 播放：從隨機的一首開始）。同一批歌接著上一輪；播不了的歌不算進「整輪」。
 */
export const shuffleQueueInRounds = (queue: readonly SongResult[], currentSong: SongResult | null): SongResult[] => {
    const currentKey = currentSong ? getPlaybackSongKey(currentSong) : null;
    const pinnedIndex = currentKey === null ? -1 : queue.findIndex(song => getPlaybackSongKey(song) === currentKey);
    const shuffled = shuffleForRound({
        songs: queue,
        keyOf: getPlaybackSongKey,
        pinnedIndex,
        state: readShuffleRoundState(),
        counts: isQueueSongPlayable,
    });
    writeShuffleRoundState(shuffled.state);
    return shuffled.queue;
};

/**
 * 切歌（或佇列變了）時：開關開著、佇列還是記著的那一輪，就把正在播的這首記成聽過；列表迴圈下這一輪因此聽完了，
 * 交給 `reshuffle` 靜默重洗（它負責寫佇列、重新預取、記進上次播放）。FM 與外部舞臺播放不算。開關和迴圈模式在
 * 執行時現讀，不當依賴：按一下迴圈鍵不會當場改掉下一首，等到切歌時才算。
 */
export const useShuffleRoundTracking = ({
    currentSong,
    playQueue,
    isFmMode,
    isStageActive,
    reshuffle,
}: {
    currentSong: SongResult | null;
    playQueue: SongResult[];
    isFmMode: boolean;
    isStageActive: boolean;
    reshuffle: (nextQueue: SongResult[], currentSong: SongResult) => void;
}) => {
    const reshuffleRef = useRef(reshuffle);
    useEffect(() => {
        reshuffleRef.current = reshuffle;
    });
    // 剛重洗出的那一隊（順序雜湊）和當時釘在最前、正在播的那首。重洗出的新一輪只有這首算聽過，換到下一首之前同一隊
    // 不該又判「整輪聽完」；萬一判了也不再洗，免得 setPlayQueue → 再判 → 再洗停不下來。換了歌就照常判：只有兩首
    // 能播時，聽到另一首就又是整輪聽完，中間沒有寫回。
    const reshuffledRef = useRef<{ orderHash: string; currentKey: string } | null>(null);

    useEffect(() => {
        const { shuffleRoundNoRepeat, loopMode } = useAudioSettingsStore.getState();
        if (!shuffleRoundNoRepeat || !currentSong || isFmMode || isStageActive) return;
        const state = readShuffleRoundState();
        const currentKey = getPlaybackSongKey(currentSong);
        const step = decideRoundStep({
            state,
            keys: playQueue.map(getPlaybackSongKey),
            currentKey,
            countedKeys: playQueue.filter(isQueueSongPlayable).map(getPlaybackSongKey),
            loopMode,
        });
        if (step.kind === 'write') {
            writeShuffleRoundState(step.state);
        } else if (step.kind === 'reshuffle') {
            const last = reshuffledRef.current;
            if (state !== null && last !== null && last.orderHash === state.orderHash && last.currentKey === currentKey) {
                console.warn('[ShuffleRound] Round finished again on the queue just reshuffled; not reshuffling it again');
                return;
            }
            const nextQueue = shuffleQueueInRounds(playQueue, currentSong);
            reshuffledRef.current = { orderHash: queueOrderHash(nextQueue.map(getPlaybackSongKey)), currentKey };
            console.info('[ShuffleRound] Round finished under list loop; reshuffled', playQueue.length, 'songs');
            reshuffleRef.current(nextQueue, currentSong);
        }
    }, [currentSong, isFmMode, isStageActive, playQueue]);
};
