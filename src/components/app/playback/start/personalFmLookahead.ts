import { omni } from '../../../../services/onlineMusic/omni';
import { wholeQueueWritesSoFar } from '../../../../services/wholeQueueWrites';
import { getPersonalFmSelection, getStationRequestOptions } from '../../../../stores/usePersonalFmModeStore';
import { setPlayQueue, usePlaybackStore } from '../../../../stores/usePlaybackStore';
import type { SongResult } from '../../../../types';
import { getOnlineProviderIdForSong, getPlaybackSongKey, isSamePlaybackSong } from '../../../../utils/appPlaybackGuards';
import { freshFmSongs } from '../../../../utils/fmQueue';
import { fmNeedsTopUpAt, queueIndexOf } from '../../../../utils/playbackNeighbors';
import { personalFmEndingsSoFar } from '../personalFmEndings';
import { queueStartsSoFar } from './queueStarts';

// src/components/app/playback/start/personalFmLookahead.ts
// 私人 FM 的提前續歌：正在播放的歌一落到佇列最後兩首（fmNeedsTopUpAt），就向電臺要一批接在後面，不等「下一首」。
// 「下一首」自己也會在那裡續歌（usePlaybackQueueController 的 handleNextTrack），但直接點一首後面的歌
// （電臺牆上點卡）跳到隊尾附近時不經過它，之前要等下一次切歌才拉，右邊接下來的歌就一直空著。

/** 這一刻該不該為正在播放的歌提前續歌：私人 FM 裡、它在佇列裡、並且落在最後兩首。 */
export const fmLookaheadWanted = (isFmMode: boolean, queue: readonly SongResult[], currentSong: SongResult | null): boolean => {
    if (!isFmMode || !currentSong) return false;
    const index = queueIndexOf(queue as SongResult[], currentSong);
    return index >= 0 && fmNeedsTopUpAt(queue.length, index);
};

/**
 * 為 fromSong 向電臺要一批，把佇列裡還沒有的接到佇列後面；返回接上的首數。等這一批的時候有別的事發生了就丟掉它：
 * 私人 FM 關了或從外面結束了、開始了別的佇列、整個佇列被換掉、換了模式或電臺、正在播放的已經不是 fromSong。
 * 只接歌，不切歌。
 */
export const topUpPersonalFm = async (fromSong: SongResult): Promise<number> => {
    const providerId = getOnlineProviderIdForSong(fromSong) ?? undefined;
    const selection = getPersonalFmSelection(providerId);
    const station = providerId ? getStationRequestOptions(providerId) : undefined;
    const writesAtStart = wholeQueueWritesSoFar();
    const startsAtStart = queueStartsSoFar();
    const endingsAtStart = personalFmEndingsSoFar();
    const songKey = getPlaybackSongKey(fromSong);

    let batch: SongResult[];
    try {
        batch = await omni.getPersonalFm(station);
    } catch (error) {
        console.warn('[FmLookahead] fetch failed, the next track tops up instead', error);
        return 0;
    }

    const live = usePlaybackStore.getState();
    const selectedNow = getPersonalFmSelection(providerId);
    const stationNow = providerId ? getStationRequestOptions(providerId) : undefined;
    if (!live.isFmMode
        || wholeQueueWritesSoFar() !== writesAtStart
        || queueStartsSoFar() !== startsAtStart
        || personalFmEndingsSoFar() !== endingsAtStart
        || !live.currentSong || !isSamePlaybackSong(live.currentSong, fromSong)
        || selection.mode !== selectedNow.mode || selection.scene !== selectedNow.scene
        || station?.station !== stationNow?.station || station?.mode !== stationNow?.mode || station?.submode !== stationNow?.submode) {
        console.info('[FmLookahead] batch dropped: the radio or the queue changed while it came', { songKey });
        return 0;
    }

    // 接在佇列現在的樣子後面（等的時候可能已經有人續過一批了，freshFmSongs 去掉重複的）。
    const fresh = freshFmSongs(live.playQueue, batch);
    if (fresh.length > 0) setPlayQueue([...live.playQueue, ...fresh]);
    console.info('[FmLookahead] topped up', { songKey, fetched: batch.length, appended: fresh.length });
    return fresh.length;
};
