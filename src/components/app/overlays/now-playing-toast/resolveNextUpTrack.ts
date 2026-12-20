import { fmNextIsUnfetchedAt, nextQueueIndex, queueIndexOf } from '../../../../utils/playbackNeighbors';
import type { SongResult } from '../../../../types';
// src/components/app/overlays/now-playing-toast/resolveNextUpTrack.ts

type ResolveNextUpTrackParams = {
    playQueue: SongResult[];
    /**
     * 以哪一首為基準找後繼：普通倒計時預覽用 currentSong，混合期間用畫面上那一首
     * （即將淡出的），因為 currentSong 在 arm 時就已經非同步推進過去了。
     */
    song: SongResult | null;
    loopMode: 'off' | 'all' | 'one';
    isFmMode: boolean;
    isStageActive: boolean;
    /** 基準曲目不在佇列裡時是否退回隊首，對齊 handleNextTrack 的下標規則 */
    fallbackToQueueHead?: boolean;
};

/**
 * 一次自然結束的切歌會推進到的那一首，推不出來就是 null。
 * 只喂「接下來播放」這類預覽，所以寧可返回 null 也不猜 —— 卡片報錯一首歌
 * 比不報要難看得多。
 */
export const resolveNextUpTrack = ({
    playQueue,
    song,
    loopMode,
    isFmMode,
    isStageActive,
    fallbackToQueueHead = false,
}: ResolveNextUpTrackParams): SongResult | null => {
    // 舞臺播放不推進主佇列，單曲迴圈原地重播，兩種情況都沒有「下一首」
    if (!song || playQueue.length === 0 || isStageActive || loopMode === 'one') {
        return null;
    }

    const currentIndex = queueIndexOf(playQueue, song);
    // FM 只在隊尾那一首上不確定：handleNextTrack 從倒數第二首起就去拉新曲目，但拉完播的是
    // nextQueue[currentIndex + 1] —— 在倒數第二首上那仍然是舊佇列的最後一首，已經在手裡了，
    // 所以那一首照常預覽。真正沒有下一首的是最後一首：它的後繼是剛拉回來的第一首。
    // 這裡也不能落到下面 nextQueueIndex 的列表迴圈那條，FM 到底是拉新歌而不是回到隊首。
    if (isFmMode && fmNextIsUnfetchedAt(playQueue.length, currentIndex)) {
        return null;
    }

    if (currentIndex < 0 && !fallbackToQueueHead) {
        return null;
    }
    const nextIndex = nextQueueIndex(playQueue.length, currentIndex, loopMode);
    return nextIndex >= 0 ? playQueue[nextIndex] ?? null : null;
};
