// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { PlayerState } from '@/types';
import { useMediaSessionBridge, type UseMediaSessionBridgeOptions } from '@/hooks/useMediaSessionBridge';

vi.mock('@/stores/usePlaybackStore', () => ({ usePlaybackStore: (select: (state: { playbackRoute: 'web' }) => unknown) => select({ playbackRoute: 'web' }) }));
vi.mock('@/services/hifi/hifiPlayback', () => ({ useHifiTrackStore: (select: (state: { current: null }) => unknown) => select({ current: null }) }));
vi.mock('@/services/hifi/hifiMediaShim', () => ({ getObservedMedia: (audio: HTMLAudioElement | null) => audio }));

it('updates system position after a paused seek or speed change without republishing metadata', () => {
    const oldSession = Object.getOwnPropertyDescriptor(navigator, 'mediaSession');
    const oldAct = (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const mediaSession = { setPositionState: vi.fn(), setActionHandler: vi.fn(), metadata: null };
    Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: mediaSession });
    const metadata = vi.fn(function Metadata(this: object, init: MediaMetadataInit) { Object.assign(this, init); });
    vi.stubGlobal('MediaMetadata', metadata);
    const element = document.createElement('audio');
    let currentSrc = 'https://example.test/track.mp3';
    let playbackRate = 1;
    Object.defineProperties(element, {
        currentSrc: { get: () => currentSrc },
        playbackRate: { get: () => playbackRate },
        duration: { value: 90 },
        readyState: { value: 1 },
    });
    const options: UseMediaSessionBridgeOptions = {
        audioRef: { current: element },
        audioSrc: currentSrc,
        currentSong: { id: 1, name: 'Local song', artists: [], album: { id: 0, name: '' }, durationMs: 90000 },
        cachedCoverUrl: null,
        playerState: PlayerState.PAUSED,
        isNowPlayingStageActive: false,
        unknownArtistLabel: 'Unknown artist',
        mediaSessionPlayRef: { current: async () => {} },
        mediaSessionPauseRef: { current: () => {} },
        mediaSessionPrevRef: { current: () => {} },
        mediaSessionNextRef: { current: () => {} },
        isNowPlayingControlDisabledRef: { current: false },
    };
    function Host() { useMediaSessionBridge(options); return null; }
    const root = createRoot(document.createElement('div'));
    try {
        act(() => root.render(React.createElement(Host)));
        expect(mediaSession.setPositionState).toHaveBeenLastCalledWith({ position: 0, duration: 90, playbackRate: 1 });
        element.currentTime = 42;
        element.dispatchEvent(new Event('seeked'));
        expect(mediaSession.setPositionState).toHaveBeenLastCalledWith({ position: 42, duration: 90, playbackRate: 1 });
        playbackRate = 1.5;
        element.dispatchEvent(new Event('ratechange'));
        expect(mediaSession.setPositionState).toHaveBeenLastCalledWith({ position: 42, duration: 90, playbackRate: 1.5 });
        expect(metadata).toHaveBeenCalledTimes(1);
        currentSrc = 'https://example.test/stale.mp3';
        element.dispatchEvent(new Event('seeked'));
        expect(mediaSession.setPositionState).toHaveBeenCalledTimes(3);
    } finally {
        act(() => root.unmount());
        if (oldSession) Object.defineProperty(navigator, 'mediaSession', oldSession);
        else Reflect.deleteProperty(navigator, 'mediaSession');
        vi.unstubAllGlobals();
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = oldAct;
    }
});
