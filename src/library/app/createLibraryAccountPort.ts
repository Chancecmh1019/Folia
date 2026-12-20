import type { RefObject } from 'react';
import { PlayerState, type LyricData, type SongResult } from '../../types';
import type { OnlineProviderId } from '../../types/onlineMusic';
import type { LibraryProviderSwitchCleanupPort } from '../core/account/account.contract';
import { usePlaybackStore } from '../../stores/usePlaybackStore';
import { useCollectionNavigationStore } from '../../stores/useCollectionNavigationStore';
import { useOnlineProviderAccountStore } from '../../stores/useOnlineProviderAccountStore';
import { useAudioSettingsStore } from '../../stores/useAudioSettingsStore';
import { clearPrefetchRuntime, refreshPrefetchAfterQueueEdit } from '../../services/prefetchService';
import { getOnlineProviderIdForSong } from '../../utils/appPlaybackGuards';
import { dropPlaysOfProvider, replaceShownSong } from '../../components/app/playback/currentSong';
import { notePersonalFmEnded } from '../../components/app/playback/personalFmEndings';
import { forgetPlaybackCache, persistPlaybackCache } from '../../components/app/playback/persistPlaybackCache';
import { leaveHifiRoute } from '../../services/hifi/hifiPlayback';

// src/library/app/createLibraryAccountPort.ts
// 線上賬戶 controller 的播放器埠（照 createLibraryHomePort 的做法）。播放、歌詞、上報、紅心都按歌曲自己的平臺走，
// 一個佇列裡可以混著幾個平臺、本地與 Navidrome 的歌：切到別的平臺只放下跟著當前平臺走的私人 FM 與集合導航，
// 退出一個平臺只把它自己的歌移出去（正在放的是它的就停下）。
// 播放器的 DOM 與 automix 控制程式碼只有 App 持有，經 getHost 現讀；播放狀態讀寫都走 usePlaybackStore 的最新值。

/** App 持有、埠按呼叫現讀的播放器控制程式碼。 */
export type LibraryAccountSwitchHost = {
    audioRef: RefObject<HTMLAudioElement | null>;
    automixRef: RefObject<{ abortTransition: () => void } | null>;
    shouldAutoPlay: RefObject<boolean>;
    /** App 的歌詞寫入（帶過濾設定的那一個；停下時只傳 null）。 */
    setLyrics: (lyrics: LyricData | null) => void;
    setIsLyricsLoading: (loading: boolean) => void;
};

const belongsTo = (providerId: OnlineProviderId) => (song: SongResult | null): boolean => (
    getOnlineProviderIdForSong(song) === providerId
);

/** 播放器裡有沒有這個平臺的歌：正在放的那首，或者佇列裡的。 */
export const playerHoldsSongsOf = (providerId: OnlineProviderId): boolean => {
    const { currentSong, playQueue } = usePlaybackStore.getState();
    const ofProvider = belongsTo(providerId);
    return ofProvider(currentSong) || playQueue.some(ofProvider);
};

/**
 * 切到別的平臺之前：私人 FM 是舊平臺的電臺，換了平臺就不再往下補歌，退出 FM 模式，已經排進佇列的歌留著當普通
 * 佇列放；集合導航收起，回到新平臺的首頁。佇列、正在放的歌、搜尋都不動。
 */
export const leaveProviderForSwitch = (previousProviderId: OnlineProviderId, nextProviderId: OnlineProviderId): void => {
    const playback = usePlaybackStore.getState();
    const endedFm = playback.isFmMode;
    // Counted whether FM is on or not: a play started before the switch (the old platform's radio, FM not written
    // yet) must not turn FM on under the new platform (personalFmEndings.ts). The count only grows, so one more costs nothing.
    notePersonalFmEnded();
    if (endedFm) playback.setIsFmMode(false);
    useCollectionNavigationStore.getState().clear();
    console.info(`[ProviderChange] ${previousProviderId} -> ${nextProviderId}: the queue stays${endedFm ? ', Personal FM ended' : ''}`);
};

/** 停掉正在放的那首（shown）：聲音、歌、歌詞、封面都清掉，播放器回到空閒。佇列不在這裡動。 */
const stopCurrentSong = (host: LibraryAccountSwitchHost, shown: SongResult): void => {
    const playback = usePlaybackStore.getState();
    // Stops any deck still fading out in the background: this path clears the active deck
    // only, and a tail left running would have no control pointing at it any more.
    host.automixRef.current?.abortTransition();
    const audio = host.audioRef.current;
    audio?.pause();
    audio?.removeAttribute('src');
    audio?.load();
    // On the HiFi route the sound is not in <audio>: mpv stops, the exclusive device is let go and the
    // route goes back to web (nothing happens off that route).
    leaveHifiRoute('provider sign-out');
    if (playback.audioSrc?.startsWith('blob:')) URL.revokeObjectURL(playback.audioSrc);
    playback.setAudioSrc(null);
    // Only the song shown goes: a play of another platform that asked for its song and is still waiting keeps
    // its ask and lands after this (its own platform's plays were dropped by dropPlaysOfProvider).
    replaceShownSong(shown, null);
    host.setLyrics(null);
    playback.setCachedCoverUrl(null);
    // A load that this cuts short never clears these two itself.
    host.setIsLyricsLoading(false);
    host.shouldAutoPlay.current = false;
    playback.setPlayerState(PlayerState.IDLE);
};

/**
 * 退出一個平臺：它的歌移出佇列，正在放的是它的就停下，別的歌照舊。私人 FM 放的是它的電臺（它是當前平臺）時一起
 * 退出；開啟著它的集合時收起集合導航。存著的會話跟著改，下次啟動不再把它的歌帶回來。還在路上的這個平臺的播放
 * 作廢（dropPlaysOfProvider），別的平臺、本地與 Navidrome 的播放照舊。當前歌還在時按新佇列重新預取。
 */
export const dropProviderSongs = (host: LibraryAccountSwitchHost, providerId: OnlineProviderId): void => {
    const playback = usePlaybackStore.getState();
    const ofProvider = belongsTo(providerId);
    // The song that plays on when it is this platform's, for stopCurrentSong.
    const stopped = ofProvider(playback.currentSong) ? playback.currentSong : null;
    const stopsCurrent = stopped !== null;
    const previousQueue = playback.playQueue;
    const remaining = previousQueue.filter(song => !ofProvider(song));
    const removed = previousQueue.length - remaining.length;
    // A play of this platform still on its way would show its song and write its queue back.
    dropPlaysOfProvider(providerId);
    if (stopped) stopCurrentSong(host, stopped);
    if (removed > 0) playback.setPlayQueue(remaining);
    // Counted also when FM shows off: a play of another platform on its way may have turned it off for now,
    // and would put it back on when it fails, asking the signed-out platform for its radio.
    if (providerId === useOnlineProviderAccountStore.getState().activeProviderId) {
        notePersonalFmEnded();
        if (playback.isFmMode) playback.setIsFmMode(false);
    }
    if (stopsCurrent || removed > 0) {
        const current = usePlaybackStore.getState().currentSong;
        if (current) {
            // The neighbours of the song that plays on changed: prefetch and the automix analysis follow the new queue.
            refreshPrefetchAfterQueueEdit(current, previousQueue, remaining, useAudioSettingsStore.getState().audioQuality);
        } else {
            // Nothing plays: what was prefetched was this song's neighbours, fetched with this platform's sign-in.
            clearPrefetchRuntime();
        }
        // With nothing current the next launch starts from the first song left, or from nothing.
        const savedSong = current ?? remaining[0] ?? null;
        void (savedSong ? persistPlaybackCache(savedSong, remaining) : forgetPlaybackCache());
    }
    const navigation = useCollectionNavigationStore.getState();
    if (navigation.snapshot?.stack.some(collection => collection.source === 'online' && collection.providerId === providerId)) {
        navigation.clear();
    }
    console.info(`[ProviderChange] signed out of ${providerId}: ${removed} queued song(s) removed${stopsCurrent ? ', the current song stopped' : ''}`);
};

export const createLibraryAccountSwitchCleanupPort = (
    getHost: () => LibraryAccountSwitchHost,
): LibraryProviderSwitchCleanupPort => ({
    leaveProvider: leaveProviderForSwitch,
    holdsSongsOf: playerHoldsSongsOf,
    dropSongsOf: (providerId: OnlineProviderId) => dropProviderSongs(getHost(), providerId),
});
