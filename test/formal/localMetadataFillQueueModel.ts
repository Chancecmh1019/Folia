import {
    createLocalMetadataFillQueue,
    type LocalMetadataFillOutcome,
    type LocalMetadataFillQueue,
} from '../../src/services/localMetadataFillQueue';
import type { FormalAction, FormalModel } from './explorer';

// test/formal/localMetadataFillQueueModel.ts
// 本地歌後設資料後臺補缺的佇列（src/services/localMetadataFillQueue.ts）的有界窮舉模型：三首歌各自入隊、插隊（預取下一首時
// prioritize，單獨一遍，見 Variant）、正在跑的那首以 matched / no-match / failed 結束、重試計時器到點、放棄一首（還原那首時）、取消、關掉和開啟
// （對應“開關全關 / 有一項開啟”），這些動作的所有交錯。放棄一首隻動那一首：它在跑的 abort，不在等、沒有重試，別的歌照常。
// 插隊：插隊的歌排在等著的最前面（後插的在前），有名額時先於沒插隊的開跑；只挪位置，失敗次數和「放過一次」不從頭算，正在跑的
// （沒 abort）和等重試的不動，關著時不理；熔斷、退避、計數的賬照舊（插進來的歌和入隊的一樣算進這一輪）。名單就是整個插隊的
// 位置：名單是空的（下一首裡沒有要補的本地歌）時，插隊還在等的回到普通位置；開跑時是插隊的那首被熔斷撤回失敗（或暫停裡失敗）
// 回去排隊時，回到最前面。
// 要保證的是：同一首同時最多一次在跑，同時在跑的不超過併發數；空著名額又有能跑的歌時一定開跑；關著或取消之後不再開跑新的，
// 在跑的都被 abort（替身按約定 abort 之後不寫庫），等著的和重試計時器都清掉；no-match 不自己重試；failed 按次數退避重試，
// 連續三次之後不再重試；被 abort 的那次結果作廢、不算失敗。熔斷（模型裡閾值取 2）：連續失敗的不同的歌到閾值就暫停（同一首再失敗
// 不加長這一串），暫停時不開跑；這一串裡沒被放過的歌的失敗撤回（不算進次數、不排重試，歌回去排隊，撤回的名單如實告知），暫停裡
// 了結的失敗同樣撤回；每首最多被放過一次（從外面重新入隊、放棄、取消後重算）；中間有一次不是失敗的結果就從頭數；佇列報的這一串
// 和規格記的賬一致；這一串只在一輪補全之內累計（佇列空閒時入隊從頭數）；取消、關掉結束暫停（手動解除 lift 和暫停到點走同一個
// resume，由單測查）。暫停按指數退避（模型裡 1000 → 2000 封頂）：成功（matched / no-match）之前退避只增不減，不超過上限，
// 成功、取消、關掉、空閒時入隊、這一輪結束時從頭算。這一輪因為音源連不上結束（全部取消，不再暫停）：熔斷時沒有能撤回的，
// 並且撤回之後無事可做，或上一次暫停已經是上限；或者上限那一檔的暫停滿了兩次（模型裡 1000、2000、2000，然後結束）。暫停時
// 一定還有事可做：無事可做時暫停立刻結束；這一輪在上次熔斷後沒有任何回答就跑完了，也記作音源連不上而不是完成。進度：任何時候
// 0 ≤ completed ≤ total，total − completed 不少於在等的加沒 abort 的在跑的。
// 放著不管：都失敗、暫停照常放行時這一輪在有限步內結束，每首要麼放棄（連續失敗三次）要麼沒失敗；曲庫無限大（每次了結前都把
// 那首當新歌再入隊，次數和「放過一次」都從頭算，結束不靠它們）時也在有限步內以音源連不上結束，最多暫停三次；都成功、計時器
// 都到點時最終停下。
//
// process 換成替身：呼叫時記下來，交回一個由動作來了結的 promise。schedule 換成替身計時器，由動作來觸發（暫停的計時器按時長認）。
// 每個動作之後等到微任務全部跑完再看結果。連續失敗次數、這一串失敗、退避和這一輪怎麼結束是模型自己按規格記的賬。

const SONGS = ['a', 'b', 'c'] as const;
type Song = typeof SONGS[number];

/**
 * 哪些歌能做哪些動作。插隊加進原來那一遍，狀態數超過上限，走不完，所以分兩遍：原來的一遍不插隊；插隊的一遍 a、b 入隊，c 只插隊
 * （也能放棄、開始播放時撤回插隊、名單為空時回到普通位置），看插隊的歌和沒插隊的歌誰先開跑、插隊不重置次數、熔斷和退避照舊、
 * 空閒時上一輪停下或連不上就不插隊、熔斷撤回時插隊開跑的回到最前面。兩遍各在自己的檔案裡，vitest 並行跑。幾首插隊之間後插的在前、
 * 名單換了之後舊的插隊回到普通位置由單測
 * （test/unit/localLibrary/localMetadataFillQueuePriority.test.ts）查。
 * 插隊的只有沒放棄的歌（localMetadataFill.ts 的 selectSongsToFill 先篩過），所以模型裡失敗滿三次的歌不再插隊。
 */
export interface Variant {
    name: string;
    enqueue: readonly Song[];
    prioritize: readonly Song[];
    drop: readonly Song[];
    /** 有沒有關掉和開啟。 */
    toggle: boolean;
    /** 狀態數上限：只是防止觀察值裡混進只增不減的值，按這一遍真實的狀態數留餘量。 */
    maxStates: number;
}
export const PLAIN: Variant = { name: 'localMetadataFillQueue', enqueue: SONGS, prioritize: [], drop: SONGS, toggle: true, maxStates: 150000 };
export const WITH_PRIORITY: Variant = { name: 'localMetadataFillQueue（插队）', enqueue: ['a', 'b'], prioritize: ['c'], drop: ['c'], toggle: true, maxStates: 300000 };
const CONCURRENCY = 2;
const MAX_FAILURES = 3;
const BREAKER_THRESHOLD = 2;
const PAUSE_MS = 1000;
const MAX_PAUSE_MS = 2000;
const pauseLength = (pauses: number) => Math.min(PAUSE_MS * 2 ** pauses, MAX_PAUSE_MS);
/** 上限那一檔暫停滿這麼多次就結束這一輪（佇列的預設值）。 */
const PAUSES_AT_MAX = 2;
const pausesAtMax = (pauses: number) => Array.from({ length: pauses }, (_, index) => pauseLength(index)).filter(length => length >= MAX_PAUSE_MS).length;
/** 這一輪最多暫停幾次：上限之前的每一檔各一次，加上上限那一檔的次數。 */
const MAX_PAUSES = Array.from({ length: 8 }, (_, index) => pauseLength(index)).filter(length => length < MAX_PAUSE_MS).length + PAUSES_AT_MAX;

interface Run {
    song: Song;
    signal: AbortSignal;
    resolve: (outcome: LocalMetadataFillOutcome) => void;
}

interface Timer {
    callback: () => void;
    delayMs: number;
}

interface System {
    queue: LocalMetadataFillQueue;
    runs: Run[];
    timers: Timer[];
    /** 按規格記的連續失敗次數。 */
    failures: Record<Song, number>;
    /** 按規格記的整隊連續失敗：不同的歌，按先後，各記它在這一串裡失敗幾次；是否在暫停；已被放過一次的歌。 */
    streak: Array<[Song, number]>;
    paused: boolean;
    forgivenOnce: Song[];
    /** 按規格記的：這一輪裡上次成功以來暫停了幾次（下一次暫停 pauseLength(pauses)），上一輪怎麼結束的。 */
    pauses: number;
    lastEnd: 'finished' | 'stopped' | 'unreachable';
    /** 這一步裡按規格退避可以從頭算 / 這一輪因為音源連不上結束了。 */
    backoffReset: boolean;
    endedNow: boolean;
    /** 佇列告知撤回的失敗，和按規格該撤回的，對不上就記一筆。 */
    violations: string[];
    /** 這一步裡開跑的歌。 */
    started: Song[];
    /** 按規格記的插隊的歌：還在等著的，後插的在前。這一步開始時（含這一步插的）是哪些。 */
    urgent: Song[];
    urgentBefore: Song[];
    /** 這一步裡插隊的歌還能跑卻在等，沒插隊的倒先開跑了。 */
    outOfTurn: string | null;
    /**
     * 按規格記的：最近一次從插隊的位置開跑、還沒有回答（matched / no-match）的歌。熔斷撤回它的失敗（或暫停裡失敗）時回到最前面；
     * 從普通位置再開跑、開始播放（unprioritize）、不在插隊名單裡了、放棄、取消、關掉、這一輪結束時忘掉。
     */
    startedUrgent: Song[];
    /** 這一步按規格該撤回的失敗。 */
    expectForgiven?: Song[];
    drained?: boolean;
    /** 放著不管時排上併到點的暫停個數，和曲庫無限大時有沒有餵過新歌。 */
    pausesFired?: number;
    fed?: boolean;
}

interface Observed {
    enabled: boolean;
    paused: boolean;
    streak: Song[];
    forgivenOnce: Song[];
    /** 佇列報的下一次暫停時長；按規格記的暫停次數（封頂到能區分是否已到上限）。 */
    backoff: number;
    pauses: number;
    violations: string[];
    pending: string[];
    running: Array<{ song: Song; aborted: boolean }>;
    retry: string[];
    timers: number;
    failures: Record<Song, number>;
    urgent: Song[];
    startedUrgent: Song[];
    /**
     * 上一輪怎麼結束的。插隊那一遍才進指紋：空閒時插不插隊看它；原來那一遍裡它隻影響下一輪記成什麼，不進指紋（不改原來那一遍）。
     */
    lastEnd?: 'finished' | 'stopped' | 'unreachable';
    /** 不可列舉，不算進狀態的指紋。 */
    started?: Song[];
    progress?: { completed: number; total: number };
    backoffReset?: boolean;
    endedNow?: boolean;
    outOfTurn?: string | null;
}

const quiesce = () => new Promise<void>((resolve) => { setImmediate(resolve); });

const setup = (): System => {
    const system = {
        runs: [],
        timers: [],
        failures: { a: 0, b: 0, c: 0 },
        streak: [],
        paused: false,
        forgivenOnce: [],
        pauses: 0,
        lastEnd: 'finished',
        backoffReset: false,
        endedNow: false,
        violations: [],
        started: [],
        urgent: [],
        urgentBefore: [],
        outOfTurn: null,
        startedUrgent: [],
    } as unknown as System;
    system.queue = createLocalMetadataFillQueue({
        process: (songId, signal) => new Promise<LocalMetadataFillOutcome>((resolve) => {
            system.started.push(songId as Song);
            system.runs.push({ song: songId as Song, signal, resolve });
        }),
        schedule: (callback, delayMs) => {
            const timer = { callback, delayMs };
            system.timers.push(timer);
            return () => {
                system.timers = system.timers.filter(candidate => candidate !== timer);
            };
        },
        now: () => 0,
        concurrency: CONCURRENCY,
        maxFailures: MAX_FAILURES,
        retryBaseMs: 1,
        breakerThreshold: BREAKER_THRESHOLD,
        breakerPauseMs: PAUSE_MS,
        breakerMaxPauseMs: MAX_PAUSE_MS,
        onFailuresForgiven: (failed) => {
            const songIds = failed.map(failure => failure.songId);
            const expected = system.expectForgiven ?? [];
            system.expectForgiven = undefined;
            if (songIds.join() !== expected.join()) {
                system.violations.push(`撤回了 ${songIds.join('、') || '无'}，按规格该撤回 ${expected.join('、') || '无'}`);
            }
        },
    });
    return system;
};

const step = async (system: System, act: () => void) => {
    system.started = [];
    system.backoffReset = false;
    system.endedNow = false;
    system.urgentBefore = [...system.urgent];
    act();
    await quiesce();
    // 離開等著的（開跑、放棄、取消）就不再算插隊的歌：之後再回來排隊（重試到點、從外面入隊）排在後面；熔斷撤回的
    // 開跑時插隊的那首例外（finish 裡放回 urgent 的最前面）。
    const state = system.queue.getState();
    system.urgent = system.urgent.filter(song => state.pendingSongIds.includes(song));
    const urgentBefore = new Set([...system.urgentBefore, ...system.urgent]);
    const jumped = system.started.filter(song => !urgentBefore.has(song));
    const waiting = system.urgent.filter(song => !state.runningSongIds.includes(song));
    system.outOfTurn = jumped.length > 0 && waiting.length > 0 ? `${jumped.join('、')} 开跑了，插队的 ${waiting.join('、')} 还在等` : null;
    system.started.forEach((song) => {
        system.startedUrgent = system.startedUrgent.filter(candidate => candidate !== song);
        if (urgentBefore.has(song)) system.startedUrgent.push(song);
    });
    // 無事可做：暫停立刻結束；上次熔斷後沒有回答就跑完的這一輪記作音源連不上。
    if (isIdle(system)) {
        system.paused = false;
        if (system.lastEnd === 'finished' && system.pauses > 0) system.lastEnd = 'unreachable';
    }
};

/** 這一輪因為音源連不上結束：全部取消。 */
const endUnreachable = (system: System) => {
    resetLedger(system);
    system.lastEnd = 'unreachable';
    system.endedNow = true;
};

const firePause = (system: System, timer: Timer) => {
    system.timers = system.timers.filter(candidate => candidate !== timer);
    if (pausesAtMax(system.pauses) >= PAUSES_AT_MAX) endUnreachable(system);
    else system.paused = false;
    timer.callback();
};

const resetLedger = (system: System) => {
    SONGS.forEach(song => { system.failures[song] = 0; });
    system.urgent = [];
    system.startedUrgent = [];
    system.streak = [];
    system.paused = false;
    system.forgivenOnce = [];
    system.pauses = 0;
    system.backoffReset = true;
};

const isIdle = (system: System) => {
    const state = system.queue.getState();
    return state.pendingSongIds.length === 0 && state.runningSongIds.length === 0 && state.retrySongIds.length === 0;
};

/** 撤回了失敗、回去排隊的歌裡開跑時是插隊的：按撤回的先後放回插隊的最前面（還在不在等著由 step 按佇列篩）。 */
const backToFront = (system: System, sentBack: readonly Song[]) => {
    const front = sentBack.filter((song, index) => system.startedUrgent.includes(song) && sentBack.indexOf(song) === index);
    system.urgent = [...front, ...system.urgent.filter(song => !front.includes(song))];
};

const finish = (system: System, run: Run, outcome: LocalMetadataFillOutcome) => {
    system.runs = system.runs.filter(candidate => candidate !== run);
    if (!run.signal.aborted) {
        if (outcome !== 'failed') {
            system.startedUrgent = system.startedUrgent.filter(song => song !== run.song);
            system.failures[run.song] = 0;
            system.streak = [];
            system.pauses = 0;
            system.backoffReset = true;
        } else if (system.paused && !system.forgivenOnce.includes(run.song)) {
            system.expectForgiven = [run.song];
            system.forgivenOnce.push(run.song);
            backToFront(system, [run.song]);
        } else {
            system.failures[run.song] += 1;
            if (!system.paused) {
                const entry = system.streak.find(([song]) => song === run.song);
                if (entry) entry[1] += 1;
                else system.streak.push([run.song, 1]);
                if (system.streak.length >= BREAKER_THRESHOLD) {
                    const forgiven: Song[] = [];
                    system.streak.forEach(([song, times]) => {
                        if (system.forgivenOnce.includes(song)) return;
                        system.forgivenOnce.push(song);
                        system.failures[song] = Math.max(0, system.failures[song] - times);
                        for (let index = 0; index < times; index += 1) forgiven.push(song);
                    });
                    system.streak = [];
                    // 撤回之後還有沒有事可做：別的在跑的（含已 abort 的）、在等的、重試，和這一首自己的重試。
                    const state = system.queue.getState();
                    const ownRetry = system.failures[run.song] < MAX_FAILURES && state.enabled && !state.pendingSongIds.includes(run.song);
                    const busy = system.runs.length > 0 || state.pendingSongIds.length > 0 || state.retrySongIds.length > 0 || ownRetry;
                    if (forgiven.length === 0 && (!busy || (system.pauses > 0 && pauseLength(system.pauses - 1) >= MAX_PAUSE_MS))) {
                        endUnreachable(system);
                    } else {
                        system.expectForgiven = forgiven.length > 0 ? forgiven : undefined;
                        system.paused = true;
                        system.pauses += 1;
                        backToFront(system, forgiven);
                    }
                }
            }
        }
    }
    run.resolve(outcome);
};

const isPauseTimer = (timer: { delayMs: number }) => timer.delayMs >= PAUSE_MS;

const actionsFor = (variant: Variant) => (system: System): FormalAction<System>[] => {
    const list: FormalAction<System>[] = variant.enqueue.map(song => ({
        label: `enqueue ${song}`,
        run: () => step(system, () => {
            if (system.queue.getState().enabled) {
                // 空閒時入隊是新的一輪：這一串和退避從頭算。
                if (isIdle(system)) {
                    system.streak = [];
                    system.pauses = 0;
                    system.backoffReset = true;
                }
                system.lastEnd = 'finished';
                system.failures[song] = 0;
                system.forgivenOnce = system.forgivenOnce.filter(candidate => candidate !== song);
            }
            system.queue.enqueue([song]);
        }),
    }));
    variant.prioritize.filter(song => system.failures[song] < MAX_FAILURES).forEach(song => list.push({
        label: `prioritize ${song}`,
        run: () => step(system, () => {
            // 名單就是整個插隊的位置：之前插隊、這次不在名單裡的回到普通位置，在跑的也不再算插隊開跑的（插隊的只有 c，
            // 這裡不會有）。
            system.urgent = system.urgent.filter(candidate => candidate === song);
            system.startedUrgent = system.startedUrgent.filter(candidate => candidate === song);
            system.urgentBefore = [...system.urgent];
            const state = system.queue.getState();
            const live = system.runs.some(run => run.song === song && !run.signal.aborted);
            // 空閒（abort 了還沒了結的不算在跑）且上一輪是停下或連不上結束的：不插隊，不開新的一輪。
            const underWay = state.pendingSongIds.length > 0 || state.retrySongIds.length > 0
                || system.runs.some(run => !run.signal.aborted);
            if (state.enabled && (underWay || system.lastEnd === 'finished') && !live && !state.retrySongIds.includes(song)) {
                // 加進等著的才算這一輪的一首：空閒時是新的一輪（這一串和退避從頭算）。失敗次數和「放過一次」不動。
                if (!state.pendingSongIds.includes(song)) {
                    if (isIdle(system)) {
                        system.streak = [];
                        system.pauses = 0;
                        system.backoffReset = true;
                    }
                    system.lastEnd = 'finished';
                }
                system.urgent = [song];
                system.urgentBefore = [...system.urgent];
            }
            system.queue.prioritize([song]);
        }),
    }));
    // 插隊的歌開始播了：撤回插隊的位置（排到等著的最後面），只撤位置；它在跑的那次也不再算插隊開跑的。
    variant.prioritize.forEach(song => list.push({
        label: `unprioritize ${song}`,
        run: () => step(system, () => {
            system.urgent = system.urgent.filter(candidate => candidate !== song);
            system.urgentBefore = [...system.urgent];
            system.startedUrgent = system.startedUrgent.filter(candidate => candidate !== song);
            system.queue.unprioritize([song]);
        }),
    }));
    // 下一首裡沒有要補的本地歌：插隊名單是空的，之前插隊還在等的都回到普通位置（排到最後），在跑的那次也不再算插隊開跑的
    // （和開始播放一樣，熔斷撤回時回普通位置）。
    if (variant.prioritize.length > 0) {
        list.push({
            label: 'prioritize none',
            run: () => step(system, () => {
                system.urgent = [];
                system.urgentBefore = [];
                system.startedUrgent = [];
                system.queue.prioritize([]);
            }),
        });
    }
    system.runs.forEach(run => {
        (['matched', 'no-match', 'failed'] as const).forEach(outcome => list.push({
            label: `${run.song} ${outcome}`,
            run: () => step(system, () => finish(system, run, outcome)),
        }));
    });
    system.timers.forEach((timer, index) => list.push({
        label: isPauseTimer(timer) ? 'pause over' : `fire timer ${index}`,
        run: () => step(system, () => {
            if (isPauseTimer(timer)) {
                firePause(system, timer);
                return;
            }
            system.timers = system.timers.filter(candidate => candidate !== timer);
            timer.callback();
        }),
    }));
    const reset = () => {
        if (!isIdle(system)) system.lastEnd = 'stopped';
        resetLedger(system);
    };
    variant.drop.forEach(song => list.push({
        label: `drop ${song}`,
        run: () => step(system, () => {
            system.failures[song] = 0;
            system.streak = system.streak.filter(([candidate]) => candidate !== song);
            system.forgivenOnce = system.forgivenOnce.filter(candidate => candidate !== song);
            system.startedUrgent = system.startedUrgent.filter(candidate => candidate !== song);
            system.queue.drop([song]);
        }),
    }));
    list.push({ label: 'cancel', run: () => step(system, () => { reset(); system.queue.cancel(); }) });
    if (variant.toggle) {
        list.push({
            label: system.queue.getState().enabled ? 'disable' : 'enable',
            run: () => step(system, () => {
                const enabled = system.queue.getState().enabled;
                if (enabled) reset();
                system.queue.setEnabled(!enabled);
            }),
        });
    }
    return list;
};

const observeFor = (variant: Variant) => (system: System): Observed => {
    const state = system.queue.getState();
    const violations = [...system.violations];
    if (system.expectForgiven) violations.push(`按规格该撤回 ${system.expectForgiven.join('、')}，队列没说`);
    if (state.paused !== system.paused) violations.push(`队列${state.paused ? '' : '没'}在暂停，按规格${system.paused ? '' : '不'}该暂停`);
    const ledger = system.streak.map(([song]) => song);
    if (state.streak.join() !== ledger.join()) violations.push(`队列记的这一串是 ${state.streak.join('、') || '无'}，按规格是 ${ledger.join('、') || '无'}`);
    if (state.backoffMs !== pauseLength(system.pauses)) {
        violations.push(`队列的下一次暂停 ${state.backoffMs}，按规格 ${pauseLength(system.pauses)}`);
    }
    const progress = system.queue.getProgress();
    if (progress.lastEnd !== system.lastEnd) violations.push(`队列说上一轮 ${progress.lastEnd}，按规格 ${system.lastEnd}`);
    const observed: Observed = {
        enabled: state.enabled,
        paused: state.paused,
        streak: system.streak.map(([song]) => song),
        forgivenOnce: [...system.forgivenOnce].sort(),
        backoff: state.backoffMs,
        pauses: Math.min(system.pauses, 2),
        violations,
        pending: [...state.pendingSongIds],
        running: system.runs.map(run => ({ song: run.song, aborted: run.signal.aborted })),
        retry: [...state.retrySongIds].sort(),
        timers: system.timers.filter(timer => !isPauseTimer(timer)).length,
        failures: { ...system.failures },
        urgent: [...system.urgent],
        startedUrgent: [...system.startedUrgent],
        ...(variant.prioritize.length > 0 ? { lastEnd: system.lastEnd } : {}),
    };
    Object.defineProperty(observed, 'started', { value: [...system.started], enumerable: false });
    Object.defineProperty(observed, 'progress', { value: { completed: progress.completed, total: progress.total }, enumerable: false });
    Object.defineProperty(observed, 'backoffReset', { value: system.backoffReset, enumerable: false });
    Object.defineProperty(observed, 'endedNow', { value: system.endedNow, enumerable: false });
    Object.defineProperty(observed, 'outOfTurn', { value: system.outOfTurn, enumerable: false });
    return observed;
};

/** 放著不管：在跑的都以 outcome 了結、計時器（暫停的也算）都到點，直到沒有事可做。 */
const drain = (outcome: LocalMetadataFillOutcome, fresh = false) => async (system: System) => {
    system.pausesFired = 0;
    // 開始放著不管之前就排著的暫停不算：它可能早於一次回答（回答之後退避從頭算）。
    const before = new Set(system.timers);
    let feeding = fresh;
    for (let guard = 0; guard < 300; guard += 1) {
        if (system.fed && system.lastEnd === 'unreachable') feeding = false;
        const run = system.runs[0];
        if (run) {
            // 曲庫無限大：每了結一次之前，三首都當新歌再入隊（次數和「放過一次」從頭算，在跑的排進在等的），直到這一輪結束。
            if (feeding && !run.signal.aborted && system.queue.getState().enabled) {
                system.fed = true;
                await step(system, () => {
                    if (isIdle(system)) {
                        system.streak = [];
                        system.pauses = 0;
                        system.backoffReset = true;
                    }
                    SONGS.forEach((song) => {
                        system.failures[song] = 0;
                        system.forgivenOnce = system.forgivenOnce.filter(candidate => candidate !== song);
                    });
                    system.lastEnd = 'finished';
                    system.queue.enqueue(SONGS);
                });
            }
            await step(system, () => finish(system, run, outcome));
            continue;
        }
        const timer = system.timers[0];
        if (timer) {
            await step(system, () => {
                if (isPauseTimer(timer)) {
                    if (!before.has(timer)) system.pausesFired! += 1;
                    firePause(system, timer);
                    return;
                }
                system.timers = system.timers.filter(candidate => candidate !== timer);
                timer.callback();
            });
            continue;
        }
        system.drained = true;
        return;
    }
};

const completedOutcome = (label: string): { song: Song; outcome: string } | null => {
    const match = /^([abc]) (matched|no-match|failed)$/.exec(label);
    return match ? { song: match[1] as Song, outcome: match[2] } : null;
};

/** 一遍模型：交給 explore()，兩遍各在自己的檔案裡跑（localMetadataFillQueue*.model.test.ts），vitest 並行跑這兩個檔案。 */
export const fillQueueModel = (variant: Variant): FormalModel<System, Observed> => ({
    name: variant.name,
    maxDepth: 40,
    maxStates: variant.maxStates,
    setup,
    actions: actionsFor(variant),
    observe: observeFor(variant),
    invariants: {
        '同一首同时最多一次在跑': ({ running }) => {
            const songs = running.map(run => run.song);
            return new Set(songs).size === songs.length ? null : `同时在跑：${songs.join('、')}`;
        },
        '同时在跑的不超过并发数': ({ running }) => (running.length <= CONCURRENCY ? null : `${running.length} 个在跑`),
        '退避不超过上限': ({ backoff }) => (backoff <= MAX_PAUSE_MS ? null : `下一次暂停 ${backoff}，超过上限 ${MAX_PAUSE_MS}`),
        '暂停时一定还有事可做': ({ paused, pending, running, retry }) => (
            paused && pending.length + running.length + retry.length === 0 ? '暂停着，却没有在等、在跑或等重试的' : null
        ),
        '撤回和暂停如规格': ({ violations }) => (violations.length > 0 ? violations.join('；') : null),
        '空着名额又有能跑的歌时一定开跑（暂停时除外）': ({ enabled, paused, pending, running }) => {
            if (!enabled || paused || running.length >= CONCURRENCY) return null;
            const runnable = pending.filter(song => !running.some(run => run.song === song));
            return runnable.length > 0 ? `名额空着，${runnable.join('、')} 却在等` : null;
        },
        '关着时没有在等的、没有重试计时器、在跑的都已 abort': ({ enabled, pending, retry, running }) => {
            if (enabled) return null;
            if (pending.length > 0) return `关着还有在等的：${pending.join('、')}`;
            if (retry.length > 0) return `关着还有重试计时器：${retry.join('、')}`;
            const live = running.filter(run => !run.aborted);
            return live.length > 0 ? `关着还有没 abort 的：${live.map(run => run.song).join('、')}` : null;
        },
        '插队的歌排在等着的最前面，后插的在前；熔断撤回的、开跑时插队的那首回到最前面': ({ pending, urgent }) => (
            pending.slice(0, urgent.length).join() === urgent.join()
                ? null
                : `等着的是 ${pending.join('、') || '无'}，插队的 ${urgent.join('、')} 该排在最前面`
        ),
        '重试计时器只给失败不到三次的歌，且和替身计时器一一对应': ({ retry, timers, failures }) => {
            if (retry.length !== timers) return `队列记着 ${retry.length} 个重试，替身计时器 ${timers} 个`;
            const bad = retry.filter(song => failures[song as Song] < 1 || failures[song as Song] >= MAX_FAILURES);
            return bad.length > 0 ? `${bad.join('、')} 的失败次数不该有重试` : null;
        },
    },
    transitions: {
        // 進度不進指紋（只增不減會撐爆狀態），所以按每一步查，不按每個新狀態查。
        '进度：0 ≤ completed ≤ total，total − completed 不少于在等的加没 abort 的在跑的': (_before, _label, after) => {
            const { completed, total } = after.progress!;
            if (completed < 0 || completed > total) return `completed ${completed}，total ${total}`;
            const outstanding = after.pending.length + after.running.filter(run => !run.aborted).length;
            return total - completed < outstanding ? `total − completed = ${total - completed}，在等和在跑的有 ${outstanding}` : null;
        },
        '成功之前退避只增不减': (before, label, after) => (
            after.backoff < before.backoff && !after.backoffReset ? `${label} 让下一次暂停从 ${before.backoff} 变成 ${after.backoff}` : null
        ),
        '只在开着时开跑': (before, _label, after) => (
            (after.started?.length ?? 0) > 0 && !(before.enabled && after.enabled) ? `关着时开跑了 ${after.started!.join('、')}` : null
        ),
        '插队的歌先开跑：插队的还能跑却在等时，没插队的不开跑': (_before, _label, after) => after.outOfTurn ?? null,
        '撤回插队（开始播放，或插队名单是空的）：插队还在等的排到最后，别的不动；不是插队在等的什么都不动': (before, label, after) => {
            const songs = label === 'prioritize none' ? before.urgent : [/^unprioritize ([abc])$/.exec(label)?.[1] as Song | undefined];
            if (songs.length > 0 && songs[0] === undefined) return null;
            if ((after.started?.length ?? 0) > 0) return `${label} 这一步开跑了 ${after.started!.join('、')}`;
            const moved = (songs as Song[]).filter(song => before.urgent.includes(song) && before.pending.includes(song));
            const expected = [...before.pending.filter(candidate => !moved.includes(candidate as Song)), ...moved];
            return after.pending.join() === expected.join() ? null : `${label} 之后等着的是 ${after.pending.join('、')}，该是 ${expected.join('、')}`;
        },
        '空闲且上一轮停下或连不上时，插队什么都不动': (before, label, after) => {
            if (!/^prioritize /.test(label)) return null;
            const underWay = before.pending.length > 0 || before.retry.length > 0 || before.running.some(run => !run.aborted);
            if (underWay || before.lastEnd === undefined || before.lastEnd === 'finished') return null;
            return after.pending.length > 0 || (after.started?.length ?? 0) > 0 || after.lastEnd !== before.lastEnd
                ? `上一轮以 ${before.lastEnd} 结束，${label} 却排上了或开了新的一轮`
                : null;
        },
        '插队：关着、正在跑（没 abort）、等重试的，或空闲时上一轮停下或连不上，都不动；其余的排到最前面或开跑': (before, label, after) => {
            const song = /^prioritize ([abc])$/.exec(label)?.[1] as Song | undefined;
            if (!song) return null;
            const live = before.running.some(run => run.song === song && !run.aborted);
            const underWay = before.pending.length > 0 || before.retry.length > 0 || before.running.some(run => !run.aborted);
            const ended = !underWay && before.lastEnd !== undefined && before.lastEnd !== 'finished';
            if (!before.enabled || live || before.retry.includes(song) || ended) {
                const moved = after.pending.join() !== before.pending.join() || (after.started?.length ?? 0) > 0;
                return moved ? `${label} 不该动等着的，却动了` : null;
            }
            return after.pending[0] === song || after.started?.includes(song) ? null : `${label} 之后它不在最前面也没开跑`;
        },
        '暂停时不开跑': (_before, _label, after) => (
            (after.started?.length ?? 0) > 0 && after.paused ? `暂停着开跑了 ${after.started!.join('、')}` : null
        ),
        '熔断这一步：撤回的歌都回去排队或还在跑，不排重试': (before, label, after) => {
            if (before.paused || !after.paused || !completedOutcome(label)) return null;
            const forgiven = before.streak.concat(completedOutcome(label)!.song)
                .filter(song => !before.forgivenOnce.includes(song as Song));
            const lost = forgiven.filter(song => !after.pending.includes(song) && !after.running.some(run => run.song === song));
            if (lost.length > 0) return `${lost.join('、')} 被撤回了却没回去排队`;
            const retried = forgiven.filter(song => after.retry.includes(song));
            return retried.length > 0 ? `撤回的 ${retried.join('、')} 还排着重试` : null;
        },
        '取消和关掉：不开跑新的，在跑的都 abort，等着的和计时器清空': (_before, label, after) => {
            if (label !== 'cancel' && label !== 'disable') return null;
            if ((after.started?.length ?? 0) > 0) return `${label} 这一步开跑了 ${after.started!.join('、')}`;
            if (after.running.some(run => !run.aborted)) return `${label} 之后还有没 abort 的`;
            return after.pending.length > 0 || after.retry.length > 0 ? `${label} 之后还有在等的或重试` : null;
        },
        '放弃一首（还原）：它在跑的 abort、不在等、没有重试、这一步不开跑它，别的歌不受影响': (before, label, after) => {
            const dropped = /^drop ([abc])$/.exec(label)?.[1] as Song | undefined;
            if (!dropped) return null;
            if (after.started?.includes(dropped)) return `drop ${dropped} 这一步又开跑了它`;
            if (after.pending.includes(dropped) || after.retry.includes(dropped)) return `drop ${dropped} 之后它还在等或有重试`;
            if (after.running.some(run => run.song === dropped && !run.aborted)) return `drop ${dropped} 之后它在跑的没 abort`;
            const othersAborted = after.running.filter(run => run.song !== dropped && run.aborted
                && !before.running.some(prior => prior.song === run.song && prior.aborted));
            return othersAborted.length > 0 ? `drop ${dropped} 把 ${othersAborted.map(run => run.song).join('、')} 也 abort 了` : null;
        },
        'no-match 不自己重试': (before, label, after) => {
            const completed = completedOutcome(label);
            if (!completed || completed.outcome !== 'no-match') return null;
            if (after.retry.includes(completed.song)) return `${completed.song} no-match 之后有了重试`;
            const wasPending = before.pending.includes(completed.song);
            return !wasPending && (after.pending.includes(completed.song) || after.started?.includes(completed.song))
                ? `${completed.song} no-match 之后又排上了`
                : null;
        },
        '失败按次数退避重试，连续三次后不再重试；abort 的那次结果作废': (before, label, after) => {
            const completed = completedOutcome(label);
            if (!completed) return null;
            const run = before.running.find(candidate => candidate.song === completed.song);
            if (!run) return `${label} 了结的那次不在跑`;
            const gainedRetry = !before.retry.includes(completed.song) && after.retry.includes(completed.song);
            if (run.aborted || completed.outcome !== 'failed') {
                return gainedRetry ? `${label}（${run.aborted ? '已 abort' : '没失败'}）之后有了重试` : null;
            }
            // 這一輪因為音源連不上結束：全部取消，不排重試（取消那條的道理）。
            if (after.endedNow) {
                return after.retry.length > 0 || after.pending.length > 0 ? `${label} 结束了这一轮却还有在等的或重试` : null;
            }
            // 熔斷撤回了這次失敗，或暫停裡失敗、這首還沒被放過：不排重試，回去排隊（上面那條查）。
            if (after.paused && !before.forgivenOnce.includes(completed.song)) {
                return gainedRetry ? `${label} 熔断或暂停时排了重试` : null;
            }
            const count = after.failures[completed.song];
            if (count < MAX_FAILURES && before.enabled && !gainedRetry && !after.pending.includes(completed.song)
                && !after.started?.includes(completed.song)) {
                return `${completed.song} 第 ${count} 次失败，没有排重试`;
            }
            return count >= MAX_FAILURES && gainedRetry ? `${completed.song} 连续失败 ${count} 次还在重试` : null;
        },
    },
    eventually: {
        '放着不管、都失败、暂停照常放行：这一轮在有限步内结束，每首要么放弃要么没失败': {
            drive: drain('failed'),
            holds: (observed, system) => {
                if (!system.drained) return '200 步之内没停下';
                if (observed.running.length > 0 || observed.pending.length > 0 || observed.timers > 0 || observed.paused) {
                    return `停下时还有在跑 ${observed.running.length}、在等 ${observed.pending.length}、计时器 ${observed.timers}、暂停 ${observed.paused}`;
                }
                const halfway = SONGS.filter(song => observed.failures[song] > 0 && observed.failures[song] < MAX_FAILURES);
                if (halfway.length > 0) return `${halfway.join('、')} 失败了却既没放弃也没再试`;
                return system.queue.getProgress().active ? '没事可做了，进度还说 active' : null;
            },
        },
        [`曲库无限大、都失败：这一轮在有限步内结束，最多暂停 ${MAX_PAUSES} 次`]: {
            drive: drain('failed', true),
            holds: (observed, system) => {
                if (!system.drained) return '300 步之内没停下';
                if (observed.running.length > 0 || observed.pending.length > 0 || observed.timers > 0 || observed.paused) {
                    return `停下时还有在跑 ${observed.running.length}、在等 ${observed.pending.length}、计时器 ${observed.timers}、暂停 ${observed.paused}`;
                }
                if (system.pausesFired! > MAX_PAUSES) return `暂停了 ${system.pausesFired} 次，多于 ${MAX_PAUSES}`;
                if (system.fed && system.lastEnd !== 'unreachable') return `这一轮以 ${system.lastEnd} 结束，不是音源连不上`;
                return system.queue.getProgress().active ? '没事可做了，进度还说 active' : null;
            },
        },
        '放着不管、都成功：最终停下': {
            drive: drain('matched'),
            holds: (observed, system) => {
                if (!system.drained) return '200 步之内没停下';
                if (observed.running.length > 0 || observed.pending.length > 0 || observed.timers > 0 || observed.paused) {
                    return `停下时还有在跑 ${observed.running.length}、在等 ${observed.pending.length}、计时器 ${observed.timers}、暂停 ${observed.paused}`;
                }
                return system.queue.getProgress().active ? '没事可做了，进度还说 active' : null;
            },
        },
    },
});
