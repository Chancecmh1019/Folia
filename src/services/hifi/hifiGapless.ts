import type { SongResult } from '../../types';
import type { HifiEngineState } from '../../types/hifi';
import { getPlaybackSongKey } from '../../utils/appPlaybackGuards';
import { hifiEngine } from './hifiEngine';
import { isHifiRoute } from './hifiRouteGuard';
import { createSourceKey } from './hifiSourceResponder';
import { loadSourceSpec, retireHifiSourceKey, toSourceRequest, type HifiTrackSource } from './hifiTrackLoad';
import { nextHifiAttempt, showHifiTrack, useHifiTrackStore, type HifiNextTrack } from './hifiTrackStore';

// src/services/hifi/hifiGapless.ts
// 無縫接播：佇列裡的下一首也走 HiFi 時，用 loadfile append 交給 mpv 預載，下一首變了就撤掉；mpv 接上它時把它換成當前曲目
// （promote），播放器那一側隨後由橋經 playSong 換過去，beginHifiTrack 認領它，不重新載入。何時預載、預載哪一首由
// components/hifi/useHifiGaplessPreload 決定。預載和撤掉按發出的順序一個接一個交給主程序：前一個還在路上就發下一個，
// 主程序排著的那一首會和這裡記的對不上。

let operations: Promise<unknown> = Promise.resolve();

const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
    const run = operations.then(operation);
    operations = run.catch(() => undefined);
    return run;
};

// 正在撤的那一首：撤的請求還在路上時 mpv 可能已經接上了它，那就照樣換過去（見 promoteHifiNextIfStarted）。
let clearing: HifiNextTrack | null = null;
// 主程序不肯排的那一對（當前曲目 > 下一首）：同一對不再問，這一首放完時照常載入下一首。
let refusedPair: string | null = null;

const pairOf = (afterTrackKey: string, songKey: string) => `${afterTrackKey}>${songKey}`;

/** 這一首後面還能不能排：還在 HiFi 路線上、仍是同一首、已經載入好、不是剛接上還沒被 playSong 認領的那首。 */
const canQueueAfter = (afterTrackKey: string) => {
    const { current, loadState } = useHifiTrackStore.getState();
    return isHifiRoute() && current?.trackKey === afterTrackKey && loadState === 'ready' && !current.promotedByGapless;
};

/** 用不上了的預載項登記的檔案：mpv 沒接上它（它不是當前曲目）才撤。 */
const forgetSourceOf = (slot: HifiNextTrack) => {
    if (!slot.localSourceKey || useHifiTrackStore.getState().current?.localSourceKey === slot.localSourceKey) return;
    hifiEngine.responder.unregister(slot.localSourceKey);
};

const runClear = async () => {
    const slot = useHifiTrackStore.getState().next;
    if (!slot) return;
    useHifiTrackStore.setState({ next: null });
    clearing = slot;
    try {
        await hifiEngine.clearNext();
    } finally {
        clearing = null;
    }
    // 撤的請求到主程序之前 mpv 已經接上了它：它成了當前曲目，檔案留著。
    if (useHifiTrackStore.getState().current?.trackKey === slot.trackKey) return;
    forgetSourceOf(slot);
    console.info('[HiFi] dropped the queued next song', { trackKey: slot.trackKey });
};

const runPreload = async (song: SongResult, source: HifiTrackSource, afterTrackKey: string | null): Promise<boolean> => {
    if (afterTrackKey === null || !canQueueAfter(afterTrackKey)) return false;
    const songKey = getPlaybackSongKey(song);
    const { current, next } = useHifiTrackStore.getState();
    if (!current || songKey === current.songKey) return false;
    if (next?.songKey === songKey) return true;
    if (refusedPair === pairOf(afterTrackKey, songKey)) return false;
    if (next) await runClear();
    if (!canQueueAfter(afterTrackKey)) return false;

    const trackKey = `${songKey}#${createSourceKey().slice(0, 12)}`;
    const localSourceKey = source.kind === 'local' ? createSourceKey() : null;
    if (source.kind === 'local' && localSourceKey) hifiEngine.responder.register(localSourceKey, source.file);
    // 被認領之前它算當前這一首的那次播放：“還要不要”問的是同一個。
    const slot: HifiNextTrack = { trackKey, songKey, origin: source.kind, song, localSourceKey, stillWanted: current.stillWanted, source };
    // 先記下再問主程序：回話到之前 mpv 就可能已經接上了它。
    useHifiTrackStore.setState({ next: slot });
    const accepted = await hifiEngine.preloadNext({
        trackKey,
        songKey,
        source: toSourceRequest(source, localSourceKey),
        startSec: 0,
        paused: false,
        loopFile: false,
    });
    const after = useHifiTrackStore.getState();
    if (after.current?.trackKey === trackKey) return true;
    if (accepted && after.next?.trackKey === trackKey) {
        console.info('[HiFi] queued the next song for a gapless switch', { trackKey, after: afterTrackKey });
        return true;
    }
    // 回話路上被拿掉了（新的載入、離開了路線）：主程序那邊隨之丟了它，檔案由拿掉它的那一方撤。
    if (after.next?.trackKey !== trackKey) return false;
    useHifiTrackStore.setState({ next: null });
    refusedPair = pairOf(afterTrackKey, songKey);
    forgetSourceOf(slot);
    console.info('[HiFi] mpv did not queue the next song, it loads when this one ends', { trackKey, after: afterTrackKey });
    return false;
};

/**
 * 把下一首交給 mpv 排在當前這首後面（loadfile append），true 表示排上了（或 mpv 已經接上了它）。只排在呼叫這一刻的當前曲目後面：
 * 輪到它時當前曲目換了、沒載入好、離開了 HiFi 路線，或下一首就是這一首，都不排。排著另一首時先撤掉那一首。
 */
export const preloadNextHifiTrack = ({ song, source }: { song: SongResult; source: HifiTrackSource }): Promise<boolean> => {
    const afterTrackKey = useHifiTrackStore.getState().current?.trackKey ?? null;
    return enqueue(() => runPreload(song, source, afterTrackKey));
};

/** 撤掉排著的下一首（主程序 playlist-remove 並撤銷令牌）；沒有就什麼都不做。 */
export const clearNextHifiTrack = (): Promise<void> => enqueue(runClear);

/**
 * 新的載入（loadfile replace）會清掉 mpv 的整個播放列表，排著的下一首跟著沒了，主程序那邊也一併忘掉它：這裡只把它從 store
 * 拿掉，登記的檔案等這次載入落定再撤（mpv 換源那一下可能還在預讀它）。beginHifiTrack 開頭呼叫。
 */
export const dropHifiNext = () => {
    const slot = useHifiTrackStore.getState().next;
    if (!slot) return;
    useHifiTrackStore.setState({ next: null });
    if (slot.localSourceKey) retireHifiSourceKey(slot.localSourceKey);
};

/**
 * 主程序推來的狀態裡當前曲目換成了預載的那一首（mpv 無縫接上了它）：把它換成當前曲目，標上 promotedByGapless，時鐘和 shim
 * 按這份狀態擺好，讀它的源格式，上一首登記的檔案撤掉（mpv 已經放完它了）。這次換曲不算放完：上一首不報 ended，這裡也不派發。
 * 要在把這份狀態交給驅動（applyHifiEngineState）之前呼叫。返回 true 表示換了。
 */
export const promoteHifiNextIfStarted = (state: HifiEngineState): boolean => {
    if (state.trackKey === null || !isHifiRoute()) return false;
    const { current, next } = useHifiTrackStore.getState();
    const slot = next?.trackKey === state.trackKey ? next : clearing?.trackKey === state.trackKey ? clearing : null;
    if (!slot || !current || current.trackKey === slot.trackKey) return false;
    const attempt = nextHifiAttempt();
    const { source, ...track } = slot;
    showHifiTrack(
        { ...track, promotedByGapless: true },
        { positionSec: state.positionSec, paused: state.paused, durationSec: state.durationSec },
        { loadState: 'ready' },
    );
    loadSourceSpec(attempt, source);
    if (current.localSourceKey && current.localSourceKey !== slot.localSourceKey) hifiEngine.responder.unregister(current.localSourceKey);
    console.info('[HiFi] mpv switched to the queued song gaplessly', { from: current.trackKey, to: slot.trackKey });
    return true;
};
