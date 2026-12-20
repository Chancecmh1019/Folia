import type { AutomixDeckChain } from '../automix/crossfadeGraph';
import workletUrl from './stemMixer.worklet.ts?worker&url';

// src/services/stemMixer/stemMixerPlayer.ts
// 分軌調音臺的播放端（主執行緒）：把 worklet（stemMixer.worklet.ts）插進正在放的那個 deck，跟著元素走。
//
// 接法：deck 的 MediaElementSource 原本直連 replayGain，這裡改成 source → worklet → replayGain（每個 deck
// 第一次接管時插一次，之後一直在那裡）。worklet 的輸入就是元素的聲音，沒東西可放、或四個強度都是 1.0× 時
// 原樣透傳，所以插進去以後關掉調音臺也和沒插一樣；從沒開過調音臺的人不會插。ReplayGain / 智慧平衡、deck
// 自己的 trim、音色、fade，再往後的均衡器、音效、音量都照常作用在它的輸出上。智慧平衡的電平表接在
// source 上，量的仍是原曲。
//
// 元素照常在放，是時鐘：歌詞、進度條、畫面都跟著它。worklet 跟著它的事件起停——播放、暫停、跳轉、緩衝、
// 換歌——並每半秒對一次位置，差出 60 ms 就重新給位置（worklet 自己經元素的聲音交叉過去，不留空白）。
// 播放速度不是 1.0 時停下、透傳（worklet 不做保持音高的變速）。
//
// 只在放進來的正是元素這首歌時跟著放：載入時記下元素的 src，規範成絕對地址比較，對不上就透傳。
// 塊（原曲與三軌的一段）由主執行緒分配好轉交給 worklet，`keep` 告訴它留播放頭附近的哪一段。

/** 起播提前量：訊息到 worklet 要一個 quantum 左右，留足；晚到了 worklet 自己往前補。 */
const LEAD_SEC = 0.04;
const DRIFT_SEC = 0.06;
const CHECK_MS = 500;
const STEM_RATE = 44100;

const modules = new WeakMap<BaseAudioContext, Promise<void>>();
const nodes = new WeakMap<AutomixDeckChain, AudioWorkletNode>();
/** 出過錯、已拆下的 worklet：不再往裡送，也不算在跟著放。 */
const failed = new WeakSet<AudioWorkletNode>();

/** 這個 deck 的 worklet：第一次時插進 source 與 replayGain 之間（每個 deck 一次，之後一直在那裡）。 */
const nodeFor = (context: AudioContext, chain: AutomixDeckChain): AudioWorkletNode => {
    const existing = nodes.get(chain);
    if (existing) return existing;
    const node = new AudioWorkletNode(context, 'folia-stem-mixer', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        channelCount: 2,
        channelCountMode: 'explicit',
        channelInterpretation: 'speakers',
    });
    // 先接上新路再斷舊路：中間最多疊一個 quantum，不會有一刻沒聲音。
    chain.source.connect(node).connect(chain.replayGain);
    try {
        chain.source.disconnect(chain.replayGain);
    } catch { /* 開發時熱過載過：早已改接 */ }
    // worklet 出錯就不再出聲：接回元素直連，這個 deck 照常放原曲。
    node.onprocessorerror = () => {
        console.warn('[StemMixer] worklet failed; the deck plays the element directly again');
        chain.source.connect(chain.replayGain);
        node.disconnect();
        if (nodes.get(chain) === node) nodes.delete(chain);
        failed.add(node);
    };
    nodes.set(chain, node);
    return node;
};

/** 規範成絕對地址：元素的 currentSrc 是規範過的，store 裡的不一定。 */
const normalise = (src: string | null | undefined): string | null => {
    if (!src) return null;
    try {
        return new URL(src, window.location.href).href;
    } catch {
        return src;
    }
};

export interface StemMixerPlayer {
    /** 一首新歌（key、元素當時的 src）：之前的塊丟掉。 */
    load: (key: string, src: string) => void;
    /** 同一首歌換了地址（流地址重新整理）：塊照用。 */
    retarget: (src: string) => void;
    loadedKey: () => string | null;
    /** [from, to) 的一塊：原曲 L/R、鼓 L/R、貝斯 L/R、人聲 L/R。答 false：沒接到 deck 或沒載入，沒收下。 */
    addChunk: (from: number, to: number, data: Int16Array[]) => boolean;
    /** 已接到一個能用的 deck（塊送得進去）。 */
    attached: () => boolean;
    /** 只留與 [from, to) 有交集的塊。 */
    keep: (from: number, to: number) => void;
    /** 已有塊的區間（44.1 kHz 取樣），按 from 排好、相接的已並起來。 */
    covered: () => ReadonlyArray<readonly [number, number]>;
    setGains: (gains: readonly number[]) => void;
    /** 接到這個 deck、跟著這個元素（換 deck 時再調一次）；null 不再跟。 */
    follow: (chain: AutomixDeckChain | null, element: HTMLMediaElement | null) => void;
    /** 元素此刻的位置（44.1 kHz 取樣），沒有元素時為 null。 */
    playhead: () => number | null;
    /** 元素此刻放的正是載入的這首、速度 1.0（否則 worklet 只透傳）。 */
    following: () => boolean;
    unload: () => void;
    dispose: () => void;
}

/** 在這個 AudioContext 上建調音臺的播放端；worklet 模組載入失敗時答 null（調音臺不可用）。 */
export const createStemMixerPlayer = async (context: AudioContext): Promise<StemMixerPlayer | null> => {
    let ready = modules.get(context);
    if (!ready) {
        ready = context.audioWorklet.addModule(workletUrl);
        modules.set(context, ready);
    }
    try {
        await ready;
    } catch (error) {
        console.warn('[StemMixer] worklet could not load', error);
        return null;
    }
    let node: AudioWorkletNode | null = null;
    let loaded: { key: string; src: string | null } | null = null;
    let spans: Array<[number, number]> = [];
    let ranges: Array<[number, number]> = [];
    let chain: AutomixDeckChain | null = null;
    let element: HTMLMediaElement | null = null;
    let gains: number[] = [1, 1, 1, 1];
    /** 每載入一首（或不再放）加一；worklet 只收這一代的塊。 */
    let gen = 0;
    let sounding = false;
    let lastReport: { position: number; time: number } | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    /** 每次起播加一；worklet 的位置報告帶著它，舊的不算（跳轉後晚到的會被當成走偏）。 */
    let seq = 0;

    const post = (message: unknown, transfer: Transferable[] = []) => node?.port.postMessage(message, transfer);

    const remerge = () => {
        const merged: Array<[number, number]> = [];
        for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
            const last = merged.at(-1);
            if (last && a <= last[1]) last[1] = Math.max(last[1], b);
            else merged.push([a, b]);
        }
        ranges = merged;
    };

    /** 元素這首正是載入的那首，且能由 worklet 跟著放。 */
    const matches = () => Boolean(
        loaded?.src && element && node && !failed.has(node)
        && (normalise(element.getAttribute('src')) === loaded.src || normalise(element.currentSrc) === loaded.src)
        && element.playbackRate === 1,
    );

    const stopSounding = () => {
        if (sounding) post({ type: 'stop' });
        sounding = false;
        lastReport = null;
    };

    /** 從元素此刻的位置起播（提前 LEAD_SEC 算好那時它在哪）。 */
    const startSounding = () => {
        if (!element) return;
        const at = context.currentTime + LEAD_SEC;
        const media = element.currentTime + LEAD_SEC * element.playbackRate;
        const speed = STEM_RATE / context.sampleRate;
        const raw = media * STEM_RATE;
        seq += 1;
        post({ type: 'play', position: speed === 1 ? Math.round(raw) : raw, at, speed, seq });
        sounding = true;
        lastReport = null;
    };

    const running = () => Boolean(element && !element.paused && !element.ended && !element.seeking && element.readyState >= 3);

    /** 按元素現在的狀態：在放這首就跟著起播，否則停下（透傳）。 */
    const sync = () => {
        if (!matches() || !running()) {
            stopSounding();
            return;
        }
        if (!sounding) startSounding();
    };

    /** 半秒一次：worklet 報的位置與元素差出 DRIFT_SEC 就重新給位置。 */
    const check = () => {
        // 沒起播、或元素沒在走（卡住了卻沒發 waiting）：只按狀態起停，不拿它的位置對齊。
        if (!sounding || !lastReport || !element || !matches() || !running()) {
            sync();
            return;
        }
        const ours = lastReport.position / STEM_RATE + (context.currentTime - lastReport.time);
        if (Math.abs(ours - element.currentTime) > DRIFT_SEC) startSounding();
    };

    const onReport = (event: MessageEvent<{ type: string; position: number; time: number; seq: number }>) => {
        if (event.data.type === 'position' && event.data.seq === seq) lastReport = { position: event.data.position, time: event.data.time };
    };

    const events = ['play', 'playing', 'pause', 'waiting', 'stalled', 'seeking', 'seeked', 'ratechange', 'ended', 'emptied', 'loadstart', 'canplay'];
    const onEvent = (event: Event) => {
        // 跳轉、緩衝、換源：先停，等能放了再按新位置起播。
        if (event.type === 'seeking' || event.type === 'waiting' || event.type === 'emptied' || event.type === 'loadstart') stopSounding();
        sync();
    };

    const clearChunks = () => {
        spans = [];
        ranges = [];
        gen += 1;
        post({ type: 'load', gen });
    };

    const follow: StemMixerPlayer['follow'] = (nextChain, nextElement) => {
        if (nextChain !== chain || nextElement !== element) {
            stopSounding();
            if (element) for (const type of events) element.removeEventListener(type, onEvent);
            // 原來那個 deck 的 worklet 留在原處透傳，塊也丟掉；塊要重新送到新的那個。
            if (node) {
                clearChunks();
                node.port.onmessage = null;
            }
            chain = nextChain;
            element = nextElement;
            node = chain ? nodeFor(context, chain) : null;
            if (node) {
                node.port.onmessage = onReport;
                post({ type: 'gains', gains });
                clearChunks();
            }
            if (element) for (const type of events) element.addEventListener(type, onEvent);
        }
        if (chain && element && timer === null) timer = setInterval(check, CHECK_MS);
        if ((!chain || !element) && timer !== null) {
            clearInterval(timer);
            timer = null;
        }
        sync();
    };

    const unload = () => {
        stopSounding();
        loaded = null;
        clearChunks();
    };

    // 開發時在控制台看得到接管狀態（CDP 驗證用）；打包後沒有。
    if (import.meta.env.DEV) {
        (window as unknown as Record<string, unknown>).__foliaStemMixer = {
            node: () => node,
            state: () => ({
                loaded, sounding, lastReport, ranges, following: matches(),
                element: element ? { time: element.currentTime, paused: element.paused } : null,
            }),
        };
    }

    return {
        load: (key, src) => {
            stopSounding();
            loaded = { key, src: normalise(src) };
            clearChunks();
            sync();
        },
        retarget: (src) => {
            if (!loaded) return;
            loaded = { ...loaded, src: normalise(src) };
            sync();
        },
        loadedKey: () => loaded?.key ?? null,
        addChunk: (from, to, data) => {
            if (!loaded || !node || failed.has(node)) return false;
            spans.push([from, to]);
            remerge();
            post({ type: 'chunk', gen, from, to, data }, data.map(channel => channel.buffer));
            return true;
        },
        attached: () => Boolean(node && !failed.has(node)),
        keep: (from, to) => {
            const before = spans.length;
            spans = spans.filter(([a, b]) => b > from && a < to);
            if (spans.length === before) return;
            remerge();
            post({ type: 'keep', from, to });
        },
        covered: () => ranges,
        setGains: (next) => {
            gains = [...next];
            post({ type: 'gains', gains });
        },
        follow,
        playhead: () => (element ? Math.round(element.currentTime * STEM_RATE) : null),
        following: matches,
        unload,
        dispose: () => {
            unload();
            follow(null, null);
        },
    };
};
