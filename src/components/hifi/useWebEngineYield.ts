import { useEffect, useRef } from 'react';
import type { MutableRefObject, RefObject } from 'react';
import { usePlaybackStore } from '../../stores/usePlaybackStore';
import type { PlaybackRoute } from '../../types/hifi';

// src/components/hifi/useWebEngineYield.ts
// 路線切到 HiFi 的那一下讓 Web 引擎讓位：停掉 automix 的過渡，暫停並卸下兩個 deck，掛起 AudioContext（Windows 上 Chromium
// 的共享流會擋住 WASAPI 獨佔）；切回 Web 時把 AudioContext 恢復過來，下一首 Web 歌才有聲音。

/** App 渲染 deck 時寫在 <audio> 上的屬性，值是 deck 的 id；這裡按它找到兩個 deck。 */
export const PLAYBACK_DECK_ATTRIBUTE = 'data-playback-deck';

type UseWebEngineYieldParams = {
    audioRef: RefObject<HTMLAudioElement | null>;
    audioContextRef: MutableRefObject<AudioContext | null>;
    /** 只用它停掉進行中的過渡；App 每次渲染給的物件都不同，這裡讀最新的那個。 */
    automix: { abortTransition: () => void };
};

type WebEngineYieldPorts = {
    decks: () => HTMLAudioElement[];
    audioContext: () => AudioContext | null;
    abortTransition: () => void;
};

/** 頁面上的兩個 deck，再加上 audioRef 指著的那個（屬性還沒寫上時也不漏）。 */
export const findPlaybackDecks = (activeDeck: HTMLAudioElement | null): HTMLAudioElement[] => {
    const decks = new Set<HTMLAudioElement>();
    if (typeof document !== 'undefined') {
        document.querySelectorAll<HTMLAudioElement>(`audio[${PLAYBACK_DECK_ATTRIBUTE}]`).forEach(deck => decks.add(deck));
    }
    if (activeDeck) decks.add(activeDeck);
    return [...decks];
};

/**
 * 暫停並卸下一個 deck。只去掉 src 屬性停不住 <audio>：它會接著放已經載入的 currentSrc，所以要 load() 一次讓它真的空下來。
 * 之後 React 渲染時 src 為空，不會再給它源。
 */
const unloadDeck = (deck: HTMLAudioElement) => {
    deck.pause();
    deck.removeAttribute('src');
    deck.load();
};

/** 切到 HiFi：過渡先停（它會再動 deck），再把兩個 deck 都停下卸空，最後掛起 AudioContext。 */
export const yieldWebEngine = ({ decks, audioContext, abortTransition }: WebEngineYieldPorts) => {
    try {
        abortTransition();
    } catch (error) {
        console.warn('[HiFi] could not stop the automix transition before handing over to mpv', error);
    }
    const unloaded = decks();
    unloaded.forEach(unloadDeck);
    const context = audioContext();
    const suspends = context !== null && context.state === 'running';
    if (suspends) {
        context.suspend().catch(error => console.warn('[HiFi] could not suspend the AudioContext', error));
    }
    console.info('[HiFi] the Web engine yielded to mpv', { decks: unloaded.length, suspendedAudioContext: suspends });
};

/** 切回 Web：AudioContext 掛起著時恢復。Web 的自動播放直接 play() 元素、不碰 AudioContext，不恢復就是靜音。 */
export const resumeWebEngine = (audioContext: AudioContext | null) => {
    if (!audioContext || audioContext.state !== 'suspended') return;
    audioContext.resume().catch(error => console.warn('[HiFi] could not resume the AudioContext for the Web engine', error));
};

/**
 * 訂閱播放 store 的路線。zustand 的訂閱在 setState 裡同步執行，早於 React 渲染：beginHifiTrack 切路線的那一下 deck 已經
 * 停了，mpv 開啟裝置時 Web 引擎不再出聲，deck 的事件也不會再驅動 HiFi 那首歌。返回退訂函式。
 */
export const installWebEngineYield = (ports: WebEngineYieldPorts) => {
    // 自己記上一次的路線，不用訂閱回撥傳來的 previous：巢狀的 setState（路由守衛在訂閱裡改路線）會讓後面的訂閱者拿到舊的那對。
    let lastRoute: PlaybackRoute = 'web';
    const check = () => {
        const route = usePlaybackStore.getState().playbackRoute;
        if (route === lastRoute) return;
        lastRoute = route;
        if (route === 'hifi') yieldWebEngine(ports);
        else resumeWebEngine(ports.audioContext());
    };
    check();
    return usePlaybackStore.subscribe(check);
};

// 挂在 App 里一次。
export function useWebEngineYield({ audioRef, audioContextRef, automix }: UseWebEngineYieldParams) {
    const automixRef = useRef(automix);
    useEffect(() => {
        automixRef.current = automix;
    });

    useEffect(() => installWebEngineYield({
        decks: () => findPlaybackDecks(audioRef.current),
        audioContext: () => audioContextRef.current,
        abortTransition: () => automixRef.current.abortTransition(),
    }), [audioContextRef, audioRef]);
}
