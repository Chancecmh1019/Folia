import { useEffect, useMemo, useRef } from 'react';
import { create } from 'zustand';
import { PlayerState } from '../../types';
import type { SongResult } from '../../types';
import type { HifiMprisArtwork, HifiMprisCommand, HifiMprisState, HifiMprisStatus } from '../../types/hifi';
import type { UseMediaSessionBridgeOptions } from '../../hooks/useMediaSessionBridge';
import { getProviderSongMetadata, getSongAlbumLabel, getSongCoverUrl } from '../../services/onlineMusic/songMetadata';
import { usePlaybackStore } from '../../stores/usePlaybackStore';
import { hifiMediaShim } from '../../services/hifi/hifiMediaShim';
import { useHifiTrackStore } from '../../services/hifi/hifiTrackStore';
import { getPlaybackSongKey } from '../../utils/appPlaybackGuards';

// src/components/hifi/useHifiMpris.ts
// Linux：HiFi 在放時系統媒體控制由主程序登記的 MPRIS 提供（electron/hifi/mpris/），不靠頁面裡的靜音保活：保活是
// Chromium 的一路流，擋住 PipeWire 切換裝置取樣率（#835）。這裡把當前曲目、播放狀態和位置推過去，收它轉來的按鍵，
// 也收它登記成沒成：沒成（沒有會話匯流排、名字拿不到）時頁面退回靜音保活，系統媒體控制總還有一路。

type UseHifiMprisOptions = Pick<UseMediaSessionBridgeOptions,
    | 'currentSong'
    | 'cachedCoverUrl'
    | 'playerState'
    | 'isNowPlayingStageActive'
    | 'unknownArtistLabel'
    | 'mediaSessionPlayRef'
    | 'mediaSessionPauseRef'
    | 'mediaSessionPrevRef'
    | 'mediaSessionNextRef'
    | 'isNowPlayingControlDisabledRef'>;

type HifiMprisApi = {
    setMprisState: (state: HifiMprisState) => Promise<void>;
    setMprisArtwork: (trackKey: string, artwork: HifiMprisArtwork | null) => Promise<void>;
    onMprisCommand: (callback: (command: HifiMprisCommand) => void) => () => void;
    onMprisStatus?: (callback: (status: HifiMprisStatus) => void) => () => void;
};

const ARTWORK_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp']);

/** 主程序登記 MPRIS 的介面；不是 Linux 或 preload 沒有這幾個方法時為 null，那時保活照舊。 */
export const getHifiMprisApi = (): HifiMprisApi | null => {
    if (typeof window === 'undefined' || window.electron?.platform !== 'linux') return null;
    const hifi = window.electron?.hifi;
    if (!hifi?.setMprisState || !hifi.setMprisArtwork || !hifi.onMprisCommand) return null;
    return {
        setMprisState: hifi.setMprisState,
        setMprisArtwork: hifi.setMprisArtwork,
        onMprisCommand: hifi.onMprisCommand,
        onMprisStatus: hifi.onMprisStatus,
    };
};

/** 主程序報來的 MPRIS 登記結果；還沒報過時為 null，那時先當作登記得上（不放會擋住 PipeWire 切取樣率的保活）。 */
export const useHifiMprisStatusStore = create<{ registered: boolean | null }>(() => ({ registered: null }));

/** 系統媒體控制是不是由主程序的 MPRIS 給：是的話頁面不放保活。主程序報了登記不上時為假，保活照舊。 */
export const hasMainProcessMediaControls = (registered = useHifiMprisStatusStore.getState().registered): boolean => (
    getHifiMprisApi() !== null && registered !== false
);

/** hasMainProcessMediaControls 的 hook 版：主程序報來新的登記結果時重新算。 */
export const useMainProcessMediaControls = (): boolean => hasMainProcessMediaControls(useHifiMprisStatusStore(state => state.registered));

export const mprisStatusOf = (playerState: PlayerState, isNowPlayingStageActive: boolean): 'Playing' | 'Paused' | 'Stopped' => {
    if (isNowPlayingStageActive) return 'Stopped';
    return playerState === PlayerState.PLAYING ? 'Playing' : 'Paused';
};

/** 一次推送的狀態：位置取 shim 的，配上取它的時刻。 */
export const buildMprisState = ({ song, trackKey, status, unknownArtistLabel, seeked, nowMs }: {
    song: SongResult;
    trackKey: string;
    status: 'Playing' | 'Paused' | 'Stopped';
    unknownArtistLabel: string;
    seeked: boolean;
    nowMs: number;
}): HifiMprisState => {
    const artists = getProviderSongMetadata(song).artists.map(artist => artist.name).filter(Boolean);
    const duration = hifiMediaShim.duration;
    return {
        active: true,
        trackKey,
        title: song.name,
        artists: artists.length > 0 ? artists : [unknownArtistLabel],
        album: getSongAlbumLabel(song),
        durationSec: Number.isFinite(duration) && duration > 0 ? duration : null,
        status,
        positionSec: hifiMediaShim.currentTime,
        atMs: nowMs,
        seeked,
    };
};

/**
 * 封面：先在頁面裡讀成位元組（blob:、本地封面的自定義協議主程序外面打不開），讀不到時 http(s) 的交原址，
 * 由主程序下載成檔案（原址可能帶憑據，不掛到會話總線上）。
 */
export const readMprisArtwork = async (url: string, fetchImpl: typeof fetch = fetch): Promise<HifiMprisArtwork | null> => {
    try {
        const response = await fetchImpl(url);
        if (!response.ok) throw new Error(`Artwork request failed: ${response.status}`);
        const blob = await response.blob();
        if (blob.size > 0 && ARTWORK_MIME_TYPES.has(blob.type)) {
            return { bytes: new Uint8Array(await blob.arrayBuffer()), mimeType: blob.type };
        }
    } catch (error) {
        // 封面地址可能帶著憑據（Navidrome 的 getCoverArt），不寫進日誌。
        console.info('[MPRIS] could not read the cover in the page', error instanceof Error ? error.name : typeof error);
    }
    return /^https?:\/\//i.test(url) ? { url } : null;
};

// 掛在 App 裡一次，挨著 useMediaSessionBridge，選項也和它的一樣。
export function useHifiMpris({
    currentSong,
    cachedCoverUrl,
    playerState,
    isNowPlayingStageActive,
    unknownArtistLabel,
    mediaSessionPlayRef,
    mediaSessionPauseRef,
    mediaSessionPrevRef,
    mediaSessionNextRef,
    isNowPlayingControlDisabledRef,
}: UseHifiMprisOptions) {
    const route = usePlaybackStore(state => state.playbackRoute);
    const hifiTrack = useHifiTrackStore(state => state.current);
    const trackKey = hifiTrack?.trackKey ?? null;
    // 無縫換曲時 trackKey 先換、顯示的歌后到：那一下用 HiFi 這首自己的歌，曲目 id、曲名和封面總是同一首的。
    const displayIsTrack = currentSong !== null && hifiTrack !== null && getPlaybackSongKey(currentSong) === hifiTrack.songKey;
    const song = displayIsTrack ? currentSong : hifiTrack?.song ?? null;
    const api = useMemo(getHifiMprisApi, []);
    const active = api !== null && route === 'hifi' && song !== null && trackKey !== null;
    const status = mprisStatusOf(playerState, isNowPlayingStageActive);
    const playerStateRef = useRef(playerState);
    playerStateRef.current = playerState;
    // 推過活動狀態之後才需要推一次不活動：Web 路線上換歌、播放暫停時不用每次都告訴主程序。
    const sentActiveRef = useRef(false);

    useEffect(() => {
        if (!api) return;
        if (!active || !song || trackKey === null) {
            if (!sentActiveRef.current) return;
            sentActiveRef.current = false;
            api.setMprisState({ active: false }).catch(error => console.warn('[MPRIS] could not clear the HiFi player', error));
            return;
        }
        sentActiveRef.current = true;
        const push = (seeked: boolean) => {
            const state = buildMprisState({ song, trackKey, status, unknownArtistLabel, seeked, nowMs: Date.now() });
            api.setMprisState(state).catch(error => console.warn('[MPRIS] could not update the HiFi player', error));
        };
        const onChange = () => push(false);
        const onSeeked = () => push(true);
        push(false);
        // 位置和時長只在這幾個時刻重報：在放時主程序自己往後推。
        hifiMediaShim.addEventListener('durationchange', onChange);
        hifiMediaShim.addEventListener('playing', onChange);
        hifiMediaShim.addEventListener('pause', onChange);
        hifiMediaShim.addEventListener('seeked', onSeeked);
        return () => {
            hifiMediaShim.removeEventListener('durationchange', onChange);
            hifiMediaShim.removeEventListener('playing', onChange);
            hifiMediaShim.removeEventListener('pause', onChange);
            hifiMediaShim.removeEventListener('seeked', onSeeked);
        };
    }, [active, api, song, status, trackKey, unknownArtistLabel]);

    const coverUrl = song ? ((displayIsTrack ? cachedCoverUrl : null) || getSongCoverUrl(song) || '') : '';
    useEffect(() => {
        if (!api || !active || trackKey === null) return;
        let disposed = false;
        if (!coverUrl) {
            api.setMprisArtwork(trackKey, null).catch(() => {});
            return;
        }
        void readMprisArtwork(coverUrl).then(artwork => {
            if (disposed) return;
            api.setMprisArtwork(trackKey, artwork).catch(error => console.warn('[MPRIS] could not send the cover', error));
        });
        return () => {
            disposed = true;
        };
    }, [active, api, coverUrl, trackKey]);

    useEffect(() => {
        if (!api) return;
        // 和頁面的 Media Session 處理一樣：被停用（Stage 接管）時不動。
        return api.onMprisCommand(command => {
            if (usePlaybackStore.getState().playbackRoute !== 'hifi' || isNowPlayingControlDisabledRef.current) return;
            console.info('[MPRIS] system media control', { command });
            const play = () => {
                mediaSessionPlayRef.current().catch(error => console.error('[MPRIS] play failed', error));
            };
            switch (command) {
                case 'play': play(); break;
                case 'pause': case 'stop': mediaSessionPauseRef.current(); break;
                case 'playpause':
                    if (playerStateRef.current === PlayerState.PLAYING) mediaSessionPauseRef.current();
                    else play();
                    break;
                case 'next': void mediaSessionNextRef.current(); break;
                case 'previous': mediaSessionPrevRef.current(); break;
                default: break;
            }
        });
    }, [api, isNowPlayingControlDisabledRef, mediaSessionNextRef, mediaSessionPauseRef, mediaSessionPlayRef, mediaSessionPrevRef]);

    useEffect(() => {
        if (!api?.onMprisStatus) return;
        return api.onMprisStatus(status => {
            const registered = status?.registered === true;
            if (useHifiMprisStatusStore.getState().registered === registered) return;
            if (!registered) console.warn('[MPRIS] main could not register MPRIS: falling back to the page keep-alive');
            useHifiMprisStatusStore.setState({ registered });
        });
    }, [api]);

    useEffect(() => () => {
        if (!sentActiveRef.current) return;
        sentActiveRef.current = false;
        getHifiMprisApi()?.setMprisState({ active: false }).catch(() => {});
    }, []);
}
