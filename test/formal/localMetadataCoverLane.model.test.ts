import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
    createLocalMetadataCoverLane,
    type LocalMetadataCoverLane,
    type LocalMetadataCoverResult,
} from '../../src/services/localMetadataCoverLane';
import { explore, type FormalAction } from './explorer';

// test/formal/localMetadataCoverLane.model.test.ts
// 匹配上的封面單獨下載的那一路（src/services/localMetadataCoverLane.ts）的有界窮舉模型：三首歌各自由後臺（bg）或資料夾批次
// （batch，加急）要一張封面（同一首再要就是新的一張，不管誰要的）、在下的那張下完 / 回 false / 拋錯 / 拋 AbortError、放棄一首
// （還原那首時，不分誰要的）、批次放棄一首（只放棄仍是批次要的那張）、全部取消、只取消後臺的，這些動作的所有交錯。
// 要保證的是：同一首同時最多一個在下，同時在下的不超過併發數；名額空著又有能下的歌時一定開下，加急的先開；同一首最多一張在等，
// 而且是最後要的那張；不是最後要的那張、還在下的都已 abort；放棄一首隻動那一首（指定了誰就只動那人要的）；取消（指定了誰就只取消
// 那人的）之後沒有那些在等的、在下的都已 abort、這一步不開下新的；按人數的進度和那一路的狀態對得上；每次要的封面恰好結束一次
// （在等時被替掉、放棄、取消是 dropped；abort 過的不管下載怎麼回都是 dropped；下完是 done，回 false 或拋錯是 failed）；放著不管
// （在下的都下完）最終停下，每次要的都結束了。
//
// download 換成替身：呼叫時記下來，交回一個由動作來了結的 promise。每個動作之後等到微任務全部跑完再看結果。
// 每次要的封面 URL 按次編號（只增），觀察值裡只記“是不是這首最後要的那張”，狀態才走得完。

const SONGS = ['a', 'b', 'c'] as const;
type Song = typeof SONGS[number];
const OWNERS = ['bg', 'batch'] as const;
type Owner = typeof OWNERS[number];
const CONCURRENCY = 2;

interface Download {
    song: Song;
    coverUrl: string;
    signal: AbortSignal;
    resolve: (cached: boolean) => void;
    reject: (error: Error) => void;
}

interface Request {
    song: Song;
    owner: Owner;
    coverUrl: string;
    /** 這次要的封面結束時聽到的結果，按順序記下（應當恰好一個）。 */
    ends: LocalMetadataCoverResult[];
    /** 按規格它該怎麼結束：被替掉、放棄、取消時就定了 dropped；開下之後由下載的結果和有沒有 abort 決定。 */
    expected?: LocalMetadataCoverResult;
}

interface System {
    lane: LocalMetadataCoverLane;
    downloads: Download[];
    requests: Request[];
    /** 每首最後要的那張。 */
    latest: Partial<Record<Song, string>>;
    /** 這一步裡開下的：歌和誰要的。 */
    started: Array<{ song: Song; owner: Owner }>;
    counter: number;
    violations: string[];
    drained?: boolean;
}

interface Observed {
    pending: Array<{ song: Song; owner: Owner }>;
    running: Array<{ song: Song; owner: Owner; latest: boolean; aborted: boolean }>;
    /** 還沒結束的要求：歌、是不是最後要的那張、在下還是在等（沒有它的下載就算在等）。 */
    open: Array<{ song: Song; latest: boolean; downloading: boolean }>;
    /** 那一路按人報的進度和狀態裡數出來的不一致的地方。 */
    progress: string[];
    violations: string[];
    /** 不可列舉，不算進狀態的指紋。 */
    started?: Array<{ song: Song; owner: Owner }>;
}

const quiesce = () => new Promise<void>((resolve) => { setImmediate(resolve); });

const setup = (): System => {
    const system = { downloads: [], requests: [], latest: {}, started: [], counter: 0, violations: [] } as unknown as System;
    system.lane = createLocalMetadataCoverLane({
        download: (songId, coverUrl, signal) => new Promise<boolean>((resolve, reject) => {
            system.started.push({ song: songId as Song, owner: requestOf(system, coverUrl).owner });
            system.downloads.push({ song: songId as Song, coverUrl, signal, resolve, reject });
        }),
        concurrency: CONCURRENCY,
    });
    return system;
};

const step = async (system: System, act: () => void) => {
    system.started = [];
    act();
    await quiesce();
};

const requestOf = (system: System, coverUrl: string) => system.requests.find(request => request.coverUrl === coverUrl)!;

/** 一次下載以 outcome 結束：按規格它那次要求該得到什麼。 */
const finish = (system: System, download: Download, outcome: 'done' | 'false' | 'throws' | 'abort-error') => {
    system.downloads = system.downloads.filter(candidate => candidate !== download);
    const request = requestOf(system, download.coverUrl);
    request.expected = download.signal.aborted || outcome === 'abort-error'
        ? 'dropped'
        : outcome === 'done' ? 'done' : 'failed';
    if (outcome === 'done') download.resolve(true);
    else if (outcome === 'false') download.resolve(false);
    else if (outcome === 'throws') download.reject(new Error('network'));
    else download.reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
};

const submit = (system: System, song: Song, owner: Owner) => {
    // 還在等著的舊要求按規格作廢。
    system.requests
        .filter(request => request.song === song && request.ends.length === 0 && !system.downloads.some(download => download.coverUrl === request.coverUrl))
        .forEach(request => { request.expected = 'dropped'; });
    system.counter += 1;
    const coverUrl = `https://cover.test/${song}/${system.counter}`;
    const request: Request = { song, owner, coverUrl, ends: [] };
    system.requests.push(request);
    system.latest[song] = coverUrl;
    system.lane.submit(song, coverUrl, { owner, urgent: owner === 'batch', onEnd: (result) => {
        request.ends.push(result);
        if (request.ends.length > 1) system.violations.push(`${coverUrl} 结束了 ${request.ends.length} 次`);
        if (request.expected !== undefined && result !== request.expected) {
            system.violations.push(`${coverUrl} 该以 ${request.expected} 结束，却是 ${result}`);
        }
        if (request.expected === undefined && result !== 'dropped') system.violations.push(`${coverUrl} 没下完就以 ${result} 结束`);
        if (request.expected === undefined && result === 'dropped') system.violations.push(`${coverUrl} 没人放弃就以 dropped 结束`);
    } });
};

/** 放棄這些歌（指定了誰就只放棄那人要的）：按規格，它們還在等的要求作廢。 */
const markDropped = (system: System, songs: readonly Song[], owner?: Owner) => {
    system.requests
        .filter(request => songs.includes(request.song) && request.ends.length === 0
            && (owner === undefined || request.owner === owner)
            && !system.downloads.some(download => download.coverUrl === request.coverUrl))
        .forEach(request => { request.expected = 'dropped'; });
};

const actions = (system: System): FormalAction<System>[] => {
    const list: FormalAction<System>[] = SONGS.flatMap(song => OWNERS.map(owner => ({
        label: `submit ${song} ${owner}`,
        run: () => step(system, () => submit(system, song, owner)),
    })));
    system.downloads.forEach((download) => {
        (['done', 'false', 'throws', 'abort-error'] as const).forEach(outcome => list.push({
            label: `${download.song} ${outcome}`,
            run: () => step(system, () => finish(system, download, outcome)),
        }));
    });
    SONGS.forEach(song => list.push({
        label: `drop ${song}`,
        run: () => step(system, () => {
            markDropped(system, [song]);
            system.lane.drop([song]);
        }),
    }, {
        label: `drop ${song} batch`,
        run: () => step(system, () => {
            markDropped(system, [song], 'batch');
            system.lane.drop([song], 'batch');
        }),
    }));
    list.push({
        label: 'cancel',
        run: () => step(system, () => {
            markDropped(system, SONGS);
            system.lane.cancel();
        }),
    }, {
        label: 'cancel bg',
        run: () => step(system, () => {
            markDropped(system, SONGS, 'bg');
            system.lane.cancel('bg');
        }),
    });
    return list;
};

const observe = (system: System): Observed => {
    const state = system.lane.getState();
    const progress = OWNERS.flatMap((owner) => {
        const reported = system.lane.getProgress(owner);
        const pending = state.pending.filter(request => request.owner === owner).length;
        const running = state.running.filter(request => request.owner === owner).length;
        return reported.pending === pending && reported.running === running && reported.active === (pending + running > 0)
            ? []
            : [`${owner} 的进度 ${JSON.stringify(reported)}，状态里是 ${pending} 在等 ${running} 在下`];
    });
    const observed: Observed = {
        pending: state.pending.map(({ songId, owner }) => ({ song: songId as Song, owner: owner as Owner })),
        running: system.downloads.map(download => ({
            song: download.song,
            owner: requestOf(system, download.coverUrl).owner,
            latest: system.latest[download.song] === download.coverUrl,
            aborted: download.signal.aborted,
        })),
        open: system.requests
            .filter(request => request.ends.length === 0)
            .map(request => ({
                song: request.song,
                latest: system.latest[request.song] === request.coverUrl,
                downloading: system.downloads.some(download => download.coverUrl === request.coverUrl),
            })),
        progress,
        violations: [...system.violations],
    };
    Object.defineProperty(observed, 'started', { value: [...system.started], enumerable: false });
    return observed;
};

/** 放著不管：在下的都下完，直到沒有事可做。 */
const drain = async (system: System) => {
    for (let guard = 0; guard < 50; guard += 1) {
        const download = system.downloads[0];
        if (!download) {
            system.drained = true;
            return;
        }
        await step(system, () => finish(system, download, 'done'));
    }
};

describe('formal: local metadata cover lane', () => {
    beforeAll(() => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });
    afterAll(() => {
        vi.restoreAllMocks();
    });

    it('downloads one cover per song at a time within its limit, urgent first, keeps the last one asked, stops on drop or cancel by owner, ends every request once, and settles', async () => {
        const result = await explore<System, Observed>({
            name: 'localMetadataCoverLane',
            maxDepth: 12,
            maxStates: 60000,
            setup,
            actions,
            observe,
            invariants: {
                '每次要的封面至多结束一次，且结束得对': ({ violations }) => (violations.length > 0 ? violations.join('；') : null),
                '同一首同时最多一个在下': ({ running }) => {
                    const songs = running.map(download => download.song);
                    return new Set(songs).size === songs.length ? null : `同时在下：${songs.join('、')}`;
                },
                '同时在下的不超过并发数': ({ running }) => (running.length <= CONCURRENCY ? null : `${running.length} 个在下`),
                '名额空着又有能下的歌时一定开下': ({ pending, running }) => {
                    if (running.length >= CONCURRENCY) return null;
                    const runnable = pending.filter(request => !running.some(download => download.song === request.song));
                    return runnable.length > 0 ? `名额空着，${runnable.map(request => request.song).join('、')} 却在等` : null;
                },
                '按人报的进度和状态对得上': ({ progress }) => (progress.length > 0 ? progress.join('；') : null),
                '同一首最多一张在等，而且是最后要的那张；没结束又没在下的要求都在等': ({ pending, open }) => {
                    const waiting = open.filter(request => !request.downloading);
                    const songs = waiting.map(request => request.song);
                    if (new Set(songs).size !== songs.length) return `同一首有两张在等：${songs.join('、')}`;
                    const stale = waiting.filter(request => !request.latest);
                    if (stale.length > 0) return `${stale.map(request => request.song).join('、')} 在等的不是最后要的那张`;
                    const lane = pending.map(request => request.song).sort().join('、');
                    const expected = [...songs].sort().join('、');
                    return lane === expected ? null : `那一路说在等 ${lane || '无'}，没结束又没在下的要求是 ${expected || '无'}`;
                },
                '不是最后要的那张、还在下的都已 abort': ({ running }) => {
                    const live = running.filter(download => !download.latest && !download.aborted);
                    return live.length > 0 ? `${live.map(download => download.song).join('、')} 的旧封面还在下` : null;
                },
            },
            transitions: {
                '加急的先开：这一步开下了不加急的，就没有能开的加急的还在等': (_before, _label, after) => {
                    if (!after.started?.some(started => started.owner === 'bg')) return null;
                    const urgent = after.pending.filter(request => request.owner === 'batch'
                        && !after.running.some(download => download.song === request.song));
                    return urgent.length > 0 ? `开下了后台的，批量的 ${urgent.map(request => request.song).join('、')} 却还在等` : null;
                },
                '放弃一首只动那一首（指定了谁就只动那人要的）：它在下的 abort、不在等、这一步不开下它，别的不受影响': (before, label, after) => {
                    const match = /^drop ([abc])( batch)?$/.exec(label);
                    if (!match) return null;
                    const dropped = match[1] as Song;
                    const owner = match[2] ? 'batch' : undefined;
                    const mine = (request: { song: Song; owner: Owner }) => request.song === dropped && (owner === undefined || request.owner === owner);
                    if (after.started?.some(mine)) return `${label} 这一步又开下了它`;
                    if (after.pending.some(mine)) return `${label} 之后它还在等`;
                    if (after.running.some(download => mine(download) && !download.aborted)) return `${label} 之后它在下的没 abort`;
                    const keptPending = before.pending.filter(request => !mine(request))
                        .filter(request => !after.pending.some(kept => kept.song === request.song && kept.owner === request.owner)
                            && !after.running.some(download => download.song === request.song));
                    if (keptPending.length > 0) return `${label} 把别人在等的 ${keptPending.map(request => `${request.song}:${request.owner}`).join('、')} 也放弃了`;
                    const othersAborted = after.running.filter(download => !mine(download) && download.aborted
                        && !before.running.some(prior => prior.song === download.song && prior.aborted));
                    return othersAborted.length > 0 ? `${label} 把 ${othersAborted.map(download => download.song).join('、')} 也 abort 了` : null;
                },
                '取消（指定了谁就只取消那人的）：那些没有在等的、在下的都 abort、这一步不开下那些新的，别人的不受影响': (before, label, after) => {
                    if (label !== 'cancel' && label !== 'cancel bg') return null;
                    const owner: Owner | undefined = label === 'cancel bg' ? 'bg' : undefined;
                    const mine = (request: { owner: Owner }) => owner === undefined || request.owner === owner;
                    const started = after.started?.filter(mine) ?? [];
                    if (started.length > 0) return `${label} 这一步开下了 ${started.map(request => request.song).join('、')}`;
                    if (after.pending.some(mine)) return `${label} 之后还有在等的：${after.pending.filter(mine).map(request => request.song).join('、')}`;
                    if (after.running.some(download => mine(download) && !download.aborted)) return `${label} 之后还有没 abort 的`;
                    const othersAborted = after.running.filter(download => !mine(download) && download.aborted
                        && !before.running.some(prior => prior.song === download.song && prior.aborted));
                    if (othersAborted.length > 0) return `${label} 把别人的 ${othersAborted.map(download => download.song).join('、')} 也 abort 了`;
                    const lost = before.pending.filter(request => !mine(request))
                        .filter(request => !after.pending.some(kept => kept.song === request.song) && !after.running.some(download => download.song === request.song));
                    return lost.length > 0 ? `${label} 把别人在等的 ${lost.map(request => request.song).join('、')} 也放弃了` : null;
                },
            },
            eventually: {
                '放着不管最终停下，每次要的都结束了': {
                    drive: drain,
                    holds: (observed, system) => {
                        if (!system.drained) return '50 步之内没停下';
                        if (observed.pending.length > 0) return `停下时还有在等的：${observed.pending.map(request => request.song).join('、')}`;
                        if (observed.open.length > 0) return `停下时还有 ${observed.open.length} 个要求没结束`;
                        if (observed.violations.length > 0) return observed.violations.join('；');
                        return system.lane.getProgress().active ? '没事可做了，进度还说 active' : null;
                    },
                },
            },
        });
        expect(result.exhausted).toBe(true);
    }, 600_000);
});
