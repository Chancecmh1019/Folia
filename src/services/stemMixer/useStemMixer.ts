import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { AutomixDeckChain } from '../automix/crossfadeGraph';
import { claimStemTrack, releaseTrackStems, runTrackStems, stemRunUndecodable } from '../analysis/trackStemRun';
import { readTrackBytes, whyNoTrackBytes } from '../beatFx/beatFxSource';
import { getPlaybackAnalysisTarget } from '../playbackRecovery/representationRegistry';
import { usePlaybackStore } from '../../stores/usePlaybackStore';
import { useAutomixSettingsStore } from '../../stores/useAutomixSettingsStore';
import { useStemMixerStore, type StemMixerFailure, type StemMixerStatus } from '../../stores/useStemMixerStore';
import { createStemMixerPlayer, type StemMixerPlayer } from './stemMixerPlayer';
import { stemMixerBlock } from './stemMixerAvailability';
import { STEM_MIXER_MAX_SECONDS, STEM_MIXER_TASK, stemMixerTask } from './stemMixerTask';
import { stemMixerFailureFinal, stemMixerFailureOf } from './stemMixerFailure';

// src/services/stemMixer/useStemMixer.ts
// 分軌調音臺的排程：開關開著、automix 關著、不在 HiFi / 外部播放器上、GPU 分得了時，為正在放的歌
// 宣告 'stemMixer'（analysis/trackStemRun.ts 的 claimStemTrack），在它的分軌執行上掛一個任務
// （stemMixerTask.ts），分出來的塊交給播放端（stemMixerPlayer.ts）。
//
// 只留播放頭附近的一段：往後分到 AHEAD（夠遠了任務就 held，等播放頭走近再接著分），往前留 BEHIND，之外的塊
// 丟掉。記憶體與歌長無關。跳到這段以外（往回跳出 BEHIND、或往前跳出正在分的地方 JUMP_AHEAD 以外）時放下任務、
// 從新的播放頭重開：這首的解碼還在就立刻接著分，分完放下了就重新讀、重新解碼（一秒左右），其間放原曲。
//
// 解碼好的整首（每分鐘約 21 MB）在開著調音臺時留到這首放完：它是往後分的輸入。超過 STEM_MIXER_MAX_SECONDS 的
// 歌不分。同一首歌換了地址（流地址重新整理）只更新播放端認的地址，不重分。
//
// 讀不到（線上歌曲還沒快取好）、某段分不了：隔 RETRY_DELAY_MS 再試，最多 RETRY_ATTEMPTS 次（同智慧動感模式）；
// 跳轉時也再試。只有試聽片段、解碼不了的不自動重試（再讀一遍也一樣，線上歌還要再下載一遍），跳轉時仍再試一次。
// 試完了在音效視窗說明最後一次是哪種原因（StemMixerFailure，歸類在 stemMixerFailure.ts）。
//
// 換歌、關開關、automix 開啟：放下宣告（這首歌的分離在下一段之前停，除非智慧動感模式還要它），worklet
// 交叉回元素的聲音。分軌執行只在 GPU 上，按屏上（onScreen）的緊急度排隊。

const STEM_RATE = 44100;
/** 往後分到播放頭之後多遠。 */
const AHEAD = 30 * STEM_RATE;
/** 往前留多遠。 */
const BEHIND = 15 * STEM_RATE;
/** 往後留到多遠：分到 AHEAD 時最後一段會多出一些，往回跳以後前面那些也先留著。 */
const KEEP_AHEAD = AHEAD + 10 * STEM_RATE;
/** 離播放頭不到這麼遠時排在別人（智慧動感模式的鼓點）前面分。 */
const URGENT_AHEAD = 6 * STEM_RATE;
const RETRY_ATTEMPTS = 4;
const RETRY_DELAY_MS = 3000;
/** 跳到正在分的地方之後多遠就不等它，從新位置重開。 */
const JUMP_AHEAD = 10 * STEM_RATE;
/** 多久看一次播放頭（留哪段、要不要重開、狀態）。 */
const TICK_MS = 500;
/** 等 AudioContext（第一次播放時才建）的間隔。 */
const CONTEXT_POLL_MS = 500;

interface UseStemMixerParams {
    audioRef: RefObject<HTMLAudioElement | null>;
    audioContextRef: RefObject<AudioContext | null>;
    getActiveChain: () => AutomixDeckChain | null;
    hifiBlocked: boolean;
    externalBlocked: boolean;
}

/** 已有塊的區間裡含 `at` 的那段，沒有時為 null。 */
const rangeAt = (covered: ReadonlyArray<readonly [number, number]>, at: number) => covered.find(([a, b]) => a <= at && at < b) ?? null;

export function useStemMixer({ audioRef, audioContextRef, getActiveChain, hifiBlocked, externalBlocked }: UseStemMixerParams): void {
    const enabled = useStemMixerStore(state => state.stemMixerEnabled);
    const automix = useAutomixSettingsStore(state => state.automixEnabled);
    const audioSrc = usePlaybackStore(state => state.audioSrc);
    const song = usePlaybackStore(state => state.currentSong);
    // 每次渲染算：它還取決於音源登記表（轉碼回退後換成轉碼的 key），不只取決於 currentSong。
    const key = song ? getPlaybackAnalysisTarget(song).key : null;
    // 元素的 src 與它是哪首歌：audioSrc 變的那一刻 currentSong 已是這首（usePlaybackAudioBridge.ts），只在這時
    // 記下這一對，換歌后、新地址落定前不把上一首的地址認成這首的。
    const pairRef = useRef<{ key: string | null; src: string | null }>({ key: null, src: null });
    if (pairRef.current.src !== audioSrc) pairRef.current = { key, src: audioSrc };
    const playerRef = useRef<{ context: AudioContext; player: Promise<StemMixerPlayer | null> } | null>(null);
    const getActiveChainRef = useRef(getActiveChain);
    getActiveChainRef.current = getActiveChain;

    const block = enabled ? stemMixerBlock({ automix, hifi: hifiBlocked, external: externalBlocked }) : null;
    const active = enabled && block === null;

    useEffect(() => {
        const { setStemMixerStatus } = useStemMixerStore.getState();
        if (!enabled) setStemMixerStatus({ phase: 'off' });
        else if (block) setStemMixerStatus({ phase: 'blocked', block });
    }, [block, enabled]);

    // 強度不經 React：拖推子時每一步都寫 store，這裡直接訂閱推給播放端，不讓 App 跟著重渲染。
    useEffect(() => useStemMixerStore.subscribe((state, before) => {
        if (state.stemMixerGains !== before.stemMixerGains) void playerRef.current?.player.then(player => player?.setGains(state.stemMixerGains));
    }), []);

    // 同一首歌換了地址：塊照用。
    useEffect(() => {
        void playerRef.current?.player.then((player) => {
            const pair = pairRef.current;
            if (player && pair.src && pair.key !== null && player.loadedKey() === pair.key) player.retarget(pair.src);
        });
    }, [audioSrc]);

    const hasSrc = Boolean(audioSrc);
    useEffect(() => {
        const { setStemMixerStatus } = useStemMixerStore.getState();
        const current = usePlaybackStore.getState().currentSong;
        if (!active || !hasSrc || !current || !key || getPlaybackAnalysisTarget(current).key !== key) {
            claimStemTrack('stemMixer', null);
            void playerRef.current?.player.then((player) => {
                player?.unload();
                player?.follow(null, null);
            });
            if (active) setStemMixerStatus({ phase: 'waiting' });
            return undefined;
        }
        if (current.durationMs > STEM_MIXER_MAX_SECONDS * 1000) {
            claimStemTrack('stemMixer', null);
            void playerRef.current?.player.then((player) => {
                player?.unload();
                player?.follow(null, null);
            });
            setStemMixerStatus({ phase: 'tooLong' });
            return undefined;
        }
        const { representation } = getPlaybackAnalysisTarget(current);
        let cancelled = false;
        let pollTimer: ReturnType<typeof setTimeout> | null = null;
        let tickTimer: ReturnType<typeof setInterval> | null = null;
        let element: HTMLAudioElement | null = null;
        /** 正在跑的任務：分到了哪。 */
        let task: { reached: number } | null = null;
        let total: number | null = null;
        /** 上一個任務讀不到或沒分完：等 retryTimer 或跳轉再試。 */
        let failed = false;
        let failures = 0;
        /** 最後一次失敗的原因：試完了在音效視窗說明。 */
        let failure: StemMixerFailure | null = null;
        let retryTimer: ReturnType<typeof setTimeout> | null = null;
        let tooLong = false;
        setStemMixerStatus({ phase: 'waiting' });
        claimStemTrack('stemMixer', key);

        const playerFor = (context: AudioContext) => {
            if (playerRef.current?.context !== context) {
                const made = createStemMixerPlayer(context).then((player) => {
                    player?.setGains(useStemMixerStore.getState().stemMixerGains);
                    return player;
                });
                playerRef.current = { context, player: made };
            }
            return playerRef.current.player;
        };

        const readBytes = async () => {
            const read = await readTrackBytes(current, key, representation);
            // 讀不到時說清楚原因：「這首無法分離」可以是讀不到、解碼不了，也可以是某段在 GPU 上分不出來。
            if (!read.bytes) console.warn(`[StemMixer] ${key}: no bytes to separate (${read.note ?? 'no reason given'})`);
            return read.bytes;
        };
        /** 這首的地址（換歌后新地址還沒落定時為 null：先不認）。 */
        const srcNow = () => (pairRef.current.key === key ? pairRef.current.src : null);

        const startTask = (player: StemMixerPlayer, from: number) => {
            if (task) releaseTrackStems(key, STEM_MIXER_TASK);
            /** refused：播放端最後一次沒收下塊，用來分辨失敗的原因。 */
            const mine = { reached: from, refused: false };
            task = mine;
            void runTrackStems(key, readBytes, stemMixerTask(from, {
                onTrack: (track) => {
                    if (cancelled || task !== mine) return;
                    total = track.left.length;
                    if (player.loadedKey() !== key) player.load(key, srcNow() ?? '');
                },
                onChunk: (a, b, data) => {
                    if (cancelled || task !== mine) return false;
                    if (!player.addChunk(a, b, data)) {
                        mine.refused = true;
                        return false;
                    }
                    mine.refused = false;
                    mine.reached = b;
                    // 又分得出來了：重試次數從頭算。
                    failures = 0;
                    // 在分離的這一趟裡：別在這裡重開任務、動 worklet，下一個微任務再看。
                    queueMicrotask(() => tick(player));
                    return true;
                },
                held: (reached) => {
                    const head = player.playhead();
                    return head !== null && reached > head + AHEAD;
                },
                urgent: (reached) => {
                    const head = player.playhead();
                    return head === null || reached < head + URGENT_AHEAD;
                },
            })).then((reached) => {
                if (cancelled || task !== mine) return;
                task = null;
                if (reached === 'tooLong') {
                    tooLong = true;
                    claimStemTrack('stemMixer', null);
                    player.unload();
                } else if (reached === null || total === null || reached < total) {
                    // 分到歌尾才是分完；讀不到、解碼不了、某段分不了、GPU 不能用了：放原曲，過一會兒再試。
                    failed = true;
                    failures += 1;
                    failure = stemMixerFailureOf({ reached, missing: whyNoTrackBytes(key), undecodable: stemRunUndecodable(key), refused: mine.refused });
                    const final = stemMixerFailureFinal(failure);
                    if (final) failures = RETRY_ATTEMPTS;
                    const where = reached === null ? 'never started' : `stopped at ${reached} of ${total ?? '?'} samples`;
                    const next = final ? 'not retried' : failures < RETRY_ATTEMPTS ? `attempt ${failures} of ${RETRY_ATTEMPTS}` : `gave up after ${RETRY_ATTEMPTS} attempts`;
                    console.warn(`[StemMixer] ${key}: separation ${where} (${failure}), ${next}; playing the original${failures < RETRY_ATTEMPTS ? '' : ' until a seek'}`);
                    if (failures < RETRY_ATTEMPTS && retryTimer === null) {
                        retryTimer = setTimeout(() => {
                            retryTimer = null;
                            failed = false;
                            tick(player);
                        }, RETRY_DELAY_MS);
                    }
                }
                tick(player);
            });
        };

        /** 看一次播放頭：留哪段、要不要（重）開任務、此刻的狀態。 */
        const tick = (player: StemMixerPlayer) => {
            if (cancelled) return;
            if (tooLong) {
                setStemMixerStatus({ phase: 'tooLong' });
                return;
            }
            bindElement(player);
            player.follow(getActiveChainRef.current(), element);
            const head = player.playhead();
            if (head === null) return;
            // 還沒接到 deck（第一次播放前）、換歌后新地址還沒落定：先不分，分了也送不進去。
            if (!player.attached() || srcNow() === null) {
                setStemMixerStatus({ phase: 'waiting' });
                return;
            }
            if (player.loadedKey() === key) player.keep(head - BEHIND, head + KEEP_AHEAD);
            const covered = player.loadedKey() === key ? player.covered() : [];
            const here = rangeAt(covered, head);
            // 從播放頭起已經連著有的地方到哪。
            const frontier = here ? here[1] : head;
            if (task) {
                // 正在分的地方和播放頭連著（播放頭在它分好的那段裡，或在它分到的地方前面不遠）就等它，否則重開。
                // 播放頭沒有塊、又在它分到的地方之前：塊已丟掉（往回跳出了視窗），它不會再分回來。
                const joined = here ? here[1] >= task.reached : head >= task.reached && head <= task.reached + JUMP_AHEAD;
                if (!joined) startTask(player, frontier);
            } else if (!failed && (total === null || frontier < total) && frontier < head + AHEAD) {
                startTask(player, frontier);
            }
            let status: StemMixerStatus;
            // 還要再試時先說「等待」，試完了才說分不了。
            if (failed && !here) status = retryTimer !== null ? { phase: 'waiting' } : { phase: 'failed', reason: failure ?? 'gpu' };
            else if (!here) status = task ? { phase: 'separating' } : { phase: 'waiting' };
            else if (element && !element.paused && !player.following()) status = { phase: 'notFollowing' };
            else status = { phase: 'ready' };
            setStemMixerStatus(status);
        };

        let seeked: (() => void) | null = null;
        /** 跟著此刻的元素（每次看都對一下），換了就把 seeked 挪過去。 */
        const bindElement = (player: StemMixerPlayer) => {
            const next = audioRef.current;
            if (next === element) return;
            if (seeked) element?.removeEventListener('seeked', seeked);
            element = next;
            seeked = () => {
                // 跳轉了：失敗過的也再試一次。
                failed = false;
                tick(player);
            };
            element?.addEventListener('seeked', seeked);
        };

        const start = () => {
            if (cancelled) return;
            const context = audioContextRef.current;
            if (!context) {
                pollTimer = setTimeout(start, CONTEXT_POLL_MS);
                return;
            }
            void playerFor(context).then((player) => {
                if (cancelled) return;
                if (!player) {
                    setStemMixerStatus({ phase: 'failed', reason: 'player' });
                    return;
                }
                tick(player);
                tickTimer = setInterval(() => tick(player), TICK_MS);
            });
        };
        start();

        return () => {
            cancelled = true;
            if (pollTimer !== null) clearTimeout(pollTimer);
            if (tickTimer !== null) clearInterval(tickTimer);
            if (retryTimer !== null) clearTimeout(retryTimer);
            if (seeked) element?.removeEventListener('seeked', seeked);
            releaseTrackStems(key, STEM_MIXER_TASK);
            claimStemTrack('stemMixer', null);
            void playerRef.current?.player.then(player => player?.unload());
        };
    }, [active, audioContextRef, audioRef, hasSrc, key]);

    // 解除安裝時交回元素。
    useEffect(() => () => {
        claimStemTrack('stemMixer', null);
        void playerRef.current?.player.then(player => player?.dispose());
    }, []);
}
