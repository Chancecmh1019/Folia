import { useEffect, useRef, useState } from 'react';
import type { PlaybackRoute } from '../../types/hifi';
import { useHifiSettingsStore } from '../../stores/useHifiSettingsStore';
import { usePlaybackStore } from '../../stores/usePlaybackStore';
import { hifiMediaShim } from '../../services/hifi/hifiMediaShim';
import { useHifiTrackStore } from '../../services/hifi/hifiTrackStore';
import { useMainProcessMediaControls } from './useHifiMpris';
import { useNativeSmtcActive } from '../systemMediaControls/useNativeSmtc';

// src/components/hifi/useHifiMediaSessionKeepAlive.ts
// mpv 發聲時頁面裡沒有在放的媒體元素，Chromium 就不向系統登記媒體會話（Linux 的 MPRIS、Windows 的 SMTC、macOS 的正在播放）。
// HiFi 在放時這裡迴圈放一段音量為 0 的靜音 WAV，讓會話一直在；後設資料和按鍵動作照舊由 useMediaSessionBridge 給。
// 獨佔輸出時不放：Chromium 在同一臺裝置上開一路流會擋住 mpv 的獨佔，那時系統媒體控制是已知的限制。
// Linux 上不放：系統媒體控制由主程序登記的 MPRIS 給（useHifiMpris），保活那路流會擋住 PipeWire 切換取樣率（#835）；
// 主程序報登記不上時（沒有會話匯流排等）照舊放，系統媒體控制總還有一路。

/** 寫在保活元素上的屬性，和 deck 的 data-playback-deck 區分開。 */
export const KEEP_ALIVE_ATTRIBUTE = 'data-hifi-media-session-keep-alive';

const SILENCE_SAMPLE_RATE = 44100;
// 比 5 秒長一點：Chromium 的媒體程式碼有把 5 秒以內的媒體當作短促提示音（transient）的規則。Linux 上實測 1 秒的迴圈
// 也登記成了可控制的會話（MPRIS 的 CanControl 為真，PlayPause 送到頁面的 pause 處理），Windows 和 macOS 沒測；多留這點餘量只多佔約半兆記憶體。
const SILENCE_SECONDS = 6;

/** 一段 44.1 kHz、16 bit、單聲道的靜音 WAV：44 位元組的頭，後面的樣本全是 0。 */
export const buildSilentWav = (seconds = SILENCE_SECONDS, sampleRate = SILENCE_SAMPLE_RATE): ArrayBuffer => {
    const dataBytes = Math.round(seconds * sampleRate) * 2;
    const buffer = new ArrayBuffer(44 + dataBytes);
    const view = new DataView(buffer);
    const ascii = (offset: number, text: string) => {
        for (let index = 0; index < text.length; index += 1) view.setUint8(offset + index, text.charCodeAt(index));
    };
    ascii(0, 'RIFF');
    view.setUint32(4, 36 + dataBytes, true);
    ascii(8, 'WAVE');
    ascii(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    ascii(36, 'data');
    view.setUint32(40, dataBytes, true);
    return buffer;
};

/**
 * 輸出是不是獨佔的：Windows 和 macOS 看獨佔開關（WASAPI 獨佔、Core Audio 的 hog 模式），Linux 上 ALSA 的 hw: 直連
 * 不論開關都獨佔裝置。這時頁面裡再開一路 Chromium 的流會和 mpv 搶裝置。
 */
export const isExclusiveHifiOutput = ({ platform, exclusive, audioDevice }: {
    platform: string | null;
    exclusive: boolean;
    audioDevice: string;
}): boolean => (
    ((platform === 'win32' || platform === 'darwin') && exclusive) || /^alsa\/hw:/i.test(audioDevice)
);

export type KeepAliveAction = 'play' | 'pause' | 'remove';

/**
 * 保活元素該做什麼：不在 HiFi 路線上、輸出獨佔或系統媒體控制由主程序給時拿掉，HiFi 在放時放，暫停、放完、載入中時停著。
 */
export const keepAliveAction = ({ route, enginePlaying, exclusiveOutput, mainProcessMediaControls = false }: {
    route: PlaybackRoute;
    enginePlaying: boolean;
    exclusiveOutput: boolean;
    mainProcessMediaControls?: boolean;
}): KeepAliveAction => {
    if (route !== 'hifi' || exclusiveOutput || mainProcessMediaControls) return 'remove';
    return enginePlaying ? 'play' : 'pause';
};

type KeepAlivePorts = {
    document: Document;
    createObjectURL: (blob: Blob) => string;
    revokeObjectURL: (url: string) => void;
};

const defaultPorts = (): KeepAlivePorts => ({
    document,
    createObjectURL: blob => URL.createObjectURL(blob),
    revokeObjectURL: url => URL.revokeObjectURL(url),
});

/**
 * 保活用的 <audio>：不是 deck，也不接進 Web Audio（AudioContext 在 HiFi 路線上是掛起的），第一次要放時才建。
 * 音量為 0 而不是靜音：Chromium 不為靜音的元素登記媒體會話，音量 0 的會登記（finding #9 的實測）。
 */
export const createMediaSessionKeepAlive = (ports: KeepAlivePorts = defaultPorts()) => {
    let element: HTMLAudioElement | null = null;
    let url: string | null = null;

    const ensure = () => {
        if (element) return element;
        url = ports.createObjectURL(new Blob([buildSilentWav()], { type: 'audio/wav' }));
        const audio = ports.document.createElement('audio');
        audio.setAttribute(KEEP_ALIVE_ATTRIBUTE, '');
        audio.hidden = true;
        audio.loop = true;
        audio.preload = 'auto';
        audio.volume = 0;
        audio.src = url;
        ports.document.body.appendChild(audio);
        element = audio;
        return audio;
    };

    return {
        play: () => {
            const audio = ensure();
            if (!audio.paused) return;
            Promise.resolve(audio.play()).catch((error: unknown) => {
                // 緊接著的 pause() 打斷了這次 play()：本來就該停著。
                if (error instanceof DOMException && error.name === 'AbortError') return;
                console.warn('[HiFi] the media session keep-alive could not start', error);
            });
        },
        pause: () => {
            if (element && !element.paused) element.pause();
        },
        /** 停下、卸空、移出頁面，撤掉 Blob URL。 */
        remove: () => {
            if (!element) return;
            element.pause();
            element.removeAttribute('src');
            element.load();
            element.remove();
            element = null;
            if (url) ports.revokeObjectURL(url);
            url = null;
        },
        element: () => element,
    };
};

export type MediaSessionKeepAlive = ReturnType<typeof createMediaSessionKeepAlive>;

// shim 的這幾個事件說的是 mpv 放著還是停著；beginTrack / reset 不派發事件，換曲目和離開路線另外看。
const ENGINE_PLAYBACK_EVENTS = ['play', 'playing', 'pause', 'ended'] as const;

const currentPlatform = (): string | null => (typeof window !== 'undefined' ? window.electron?.platform ?? null : null);

// 挂在 App 里一次，挨着 useMediaSessionBridge。
export function useHifiMediaSessionKeepAlive() {
    const route = usePlaybackStore(state => state.playbackRoute);
    const trackKey = useHifiTrackStore(state => state.current?.trackKey ?? null);
    const exclusive = useHifiSettingsStore(state => state.exclusive);
    const audioDevice = useHifiSettingsStore(state => state.audioDevice);
    const [enginePlaying, setEnginePlaying] = useState(() => !hifiMediaShim.paused);

    useEffect(() => {
        const sync = () => setEnginePlaying(!hifiMediaShim.paused);
        sync();
        ENGINE_PLAYBACK_EVENTS.forEach(type => hifiMediaShim.addEventListener(type, sync));
        return () => ENGINE_PLAYBACK_EVENTS.forEach(type => hifiMediaShim.removeEventListener(type, sync));
    }, []);
    // 換曲目、離開路線時 shim 不派發事件：在這兩處再讀一次。
    useEffect(() => {
        setEnginePlaying(!hifiMediaShim.paused);
    }, [route, trackKey]);

    const exclusiveOutput = isExclusiveHifiOutput({ platform: currentPlatform(), exclusive, audioDevice });
    const nativeSmtc = useNativeSmtcActive();
    const mainProcessMediaControls = useMainProcessMediaControls() || nativeSmtc;
    const action = keepAliveAction({ route, enginePlaying, exclusiveOutput, mainProcessMediaControls });

    useEffect(() => {
        if (route !== 'hifi' || !exclusiveOutput || mainProcessMediaControls) return;
        console.info('[HiFi] no media session keep-alive on an exclusive output: system media controls are unavailable', {
            platform: currentPlatform(),
            audioDevice,
        });
    }, [audioDevice, exclusiveOutput, mainProcessMediaControls, route]);

    const keepAliveRef = useRef<MediaSessionKeepAlive | null>(null);
    useEffect(() => {
        if (action === 'remove') {
            keepAliveRef.current?.remove();
            return;
        }
        keepAliveRef.current ??= createMediaSessionKeepAlive();
        if (action === 'play') keepAliveRef.current.play();
        else keepAliveRef.current.pause();
    }, [action]);
    useEffect(() => () => keepAliveRef.current?.remove(), []);
}
