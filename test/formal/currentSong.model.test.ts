import { describe, expect, it, vi } from 'vitest';
import type * as CurrentSongModule from '../../src/components/app/playback/currentSong';
import type { SongResult } from '../../src/types';
import { explore, type FormalAction, type FormalModel } from './explorer';

// test/formal/currentSong.model.test.ts
// “哪首歌是當前歌”的模組（src/components/app/playback/currentSong.ts）的有界窮舉模型：兩三個同時在路上的播放
// （startPlay → 等 → 問答案 → askForSong → 等 → 問答案 → showSong，或者中途放棄：withdrawAsk、abandon）、一次恢復
// （makeSongCurrent + startRestore，走完時 replaceShownSong）、離開主播放器去舞臺（dropPlaysInFlight +
// makeSongCurrent）、單獨的 dropPlaysInFlight、退出一個平臺（dropPlaysOfProvider）、亮著的歌檔案沒了
// （replaceShownSong(shown, null)），這些動作的所有交錯。播放都守規矩：被答了否就不再寫任何東西。
// 要保證的（都出自那個檔案頭的說明）：答“還要”的只有最新開始、沒被作廢的那一個播放；答過否就一直是否，後來的播放
// 放棄了也不變；dropPlaysInFlight 讓之前開始的播放全部答否，dropPlaysOfProvider 只讓那個平臺的答否；
// onceShown 在更新的播放還在路上或已經亮出時答否，更新的播放全都放棄後再答是；被問的 key 要麼是最近那次還沒亮出、
// 沒撤回的詢問的歌，要麼就是亮著的歌（所以沒有播放停在“問了沒亮”時，key 等於亮著的歌）；replaceShownSong 不從更新的
// 詢問手裡拿走 key；亮著的歌只由最新的播放、舞臺、恢復和檔案沒了這幾條路改；恢復在歌被再問過或播放被作廢後答否，
// 它替換的只會是它自己亮出的那首。
// 模組裡的計數只增不減，觀察值只看關係：哪些播放在路上、各自的答案、key 和亮著的歌。
// 兩個範圍：三個播放加兩個平臺的退出（查答案）；兩個播放加舞臺、作廢、檔案沒了和恢復（查 key 和亮著的歌）。合在一起
// 有三萬多個狀態，要跑二十多秒。同一首歌被播兩次的兩條另跑（這個模型查出過 withdrawAsk、replaceShownSong 只比 key 的問題）。
// 沒有建模的：PLAYS_KEPT = 64（要 65 個同時站著的播放才碰得到，小模型夠不著）、
// providerDropsSoFar / keepSongsOfProvidersStanding（佇列過濾）、playsDroppedSoFar、不守規矩的播放。

// 真的 usePlaybackStore 在 node 下能載入，但它帶著一大串依賴：每條路徑都要 vi.resetModules 後重新載入一遍，實測一次
// 18 毫秒、記憶體只漲不退，幾萬條路徑走不完。currentSong.ts 只用它的兩樣東西（寫 currentSong、讀 currentSong），這裡
// 換成只有這兩樣的一份，亮著的歌記在 shownHolder 裡，setup 時清空。
const shownHolder = vi.hoisted(() => ({ song: null as unknown }));
vi.mock('../../src/stores/usePlaybackStore', () => ({
    setCurrentSong: (next: unknown) => { shownHolder.song = next; },
    usePlaybackStore: { getState: () => ({ currentSong: shownHolder.song }) },
}));

type Api = typeof CurrentSongModule;
type PlayStart = CurrentSongModule.PlayStart;

const song = (kind: 'online' | 'local' | 'stage', mediaId: string, providerId = ''): SongResult => ({
    id: mediaId, name: mediaId, artists: [], album: { id: '', name: '' }, durationMs: 1000,
    sourceRef: kind === 'online' ? { kind, providerId, mediaId } : { kind, mediaId },
} as unknown as SongResult);

const STAGE_SONG = song('stage', 'stage');
const RESTORED_SONG = song('local', 'remembered');
const REBUILT_SONG = song('local', 'rebuilt');

interface PlaySpec { label: string; song: SongResult; provider: string }

interface Universe {
    plays: PlaySpec[];
    providers: string[];
    /** 去舞臺、單獨作廢、檔案沒了這幾條路。 */
    routes: boolean;
    /**
     * 有沒有恢復。恢復只在沒有播放停在“問了沒亮”時開始：這是呼叫方自己保證的（會話恢復在 key 不是 null 時不開始，
     * useSessionRestoreController.ts），模組本身不管。
     */
    restore: boolean;
    /** 播放一個接一個：前一個亮出或放棄之後，下一個才開始。 */
    sequential?: boolean;
}

type Phase = 'idle' | 'started' | 'asked' | 'shown' | 'gone';

interface Play {
    spec: PlaySpec;
    handle: PlayStart | null;
    phase: Phase;
    /** 第幾個開始的。 */
    seq: number;
    /** 開始之後被 dropPlaysInFlight 或它那個平臺的 dropPlaysOfProvider 作廢過。 */
    dropped: boolean;
    /** 問完歌馬上讀到的 startOfAskedSong：撤回詢問時交回去。 */
    askedStart: number;
}

interface System {
    universe: Universe;
    api: Api;
    plays: Play[];
    started: number;
    /** 最近一次詢問還沒亮出、也沒撤回的那個播放：key 該是它的歌。沒有時 key 該是亮著的歌。 */
    askInFlight: string | null;
    restore: { phase: 'idle' | 'running' | 'done'; check: (() => boolean) | null; overtaken: boolean };
}

interface ObservedPlay {
    phase: Exclude<Phase, 'idle'>;
    /** 在開始過的播放裡排第幾（0 最早）。 */
    order: number;
    dropped: boolean;
    wanted: boolean;
    onceShown: boolean;
}

interface Observed {
    plays: Record<string, ObservedPlay | null>;
    key: string | null;
    shown: string | null;
    askInFlight: string | null;
    restore: { phase: 'idle' | 'running' | 'done'; overtaken: boolean; wanted: boolean | null };
}

const playbackKey = (shown: SongResult) => {
    const ref = shown.sourceRef!;
    return ref.kind === 'online' ? `online:${ref.providerId}:${ref.mediaId}` : `${ref.kind}:${ref.mediaId}`;
};
const shownSong = () => shownHolder.song as SongResult | null;
const startedPlays = (system: System) => system.plays.filter(play => play.phase !== 'idle').sort((a, b) => a.seq - b.seq);

/** 一個播放放棄：問過就撤回詢問，然後 abandon。 */
const giveUp = (system: System, play: Play) => {
    if (play.phase === 'asked') {
        system.api.withdrawAsk(play.spec.song, play.askedStart);
        if (system.askInFlight === play.spec.label) system.askInFlight = null;
    }
    play.handle!.abandon();
    play.phase = 'gone';
};

/** 一個播放等完一次，問答案，照答案往下走。 */
const step = (system: System, play: Play) => {
    if (!play.handle!()) {
        giveUp(system, play);
    } else if (play.phase === 'started') {
        system.api.askForSong(play.spec.song);
        play.askedStart = system.api.startOfAskedSong();
        system.askInFlight = play.spec.label;
        system.restore.overtaken = true;
        play.phase = 'asked';
    } else {
        system.api.showSong(play.spec.song);
        if (system.askInFlight === play.spec.label) system.askInFlight = null;
        play.phase = 'shown';
    }
};

const dropAll = (system: System) => {
    system.api.dropPlaysInFlight();
    for (const play of system.plays) if (play.phase !== 'idle') play.dropped = true;
    system.restore.overtaken = true;
};

const actions = (system: System): FormalAction<System>[] => {
    const { api, universe, restore } = system;
    const list: FormalAction<System>[] = [];
    for (const play of system.plays) {
        const { label } = play.spec;
        if (play.phase === 'idle') {
            if (universe.sequential && system.plays.some(other => other.phase === 'started' || other.phase === 'asked')) continue;
            list.push({
                label: `${label} 开始`,
                run: () => {
                    play.handle = api.startPlay(play.spec.provider);
                    play.seq = (system.started += 1);
                    play.phase = 'started';
                },
            });
        } else if (play.phase === 'started' || play.phase === 'asked') {
            list.push(
                { label: `${label} 等完往下走`, run: () => step(system, play) },
                { label: `${label} 放弃`, run: () => giveUp(system, play) },
            );
        }
    }
    for (const provider of universe.providers) {
        list.push({
            label: `退出平台 ${provider}`,
            run: () => {
                api.dropPlaysOfProvider(provider);
                for (const play of system.plays) if (play.phase !== 'idle' && play.spec.provider === provider) play.dropped = true;
            },
        });
    }
    if (universe.routes) {
        list.push(
            { label: '作废在路上的播放', run: () => dropAll(system) },
            {
                label: '去舞台',
                run: () => {
                    dropAll(system);
                    api.makeSongCurrent(STAGE_SONG);
                    system.askInFlight = null;
                },
            },
        );
        const shown = shownSong();
        if (shown) list.push({ label: '亮着的歌文件没了', run: () => api.replaceShownSong(shown, null) });
    }
    if (restore.phase === 'idle' && universe.restore && system.plays.every(play => play.phase !== 'asked')) {
        list.push({
            label: '恢复开始',
            run: () => {
                api.makeSongCurrent(RESTORED_SONG);
                system.askInFlight = null;
                system.restore = { phase: 'running', check: api.startRestore(), overtaken: false };
            },
        });
    }
    if (restore.phase === 'running') {
        list.push({
            label: '恢复走完',
            run: () => {
                // 和 restorePlaybackSource.ts 的 overtaken() 一樣：答案是否，或 key 已經不是它的歌，就什麼都不寫。
                if (restore.check!() && api.askedSongKeyRef.current === playbackKey(RESTORED_SONG)) api.replaceShownSong(RESTORED_SONG, REBUILT_SONG);
                restore.phase = 'done';
            },
        });
    }
    return list;
};

const observe = (system: System): Observed => {
    const order = startedPlays(system);
    const plays: Observed['plays'] = {};
    for (const play of system.plays) {
        plays[play.spec.label] = play.phase === 'idle' ? null : {
            phase: play.phase,
            order: order.indexOf(play),
            dropped: play.dropped,
            wanted: play.handle!(),
            onceShown: play.handle!.onceShown(),
        };
    }
    const shown = shownSong();
    return {
        plays,
        key: system.api.askedSongKeyRef.current,
        shown: shown ? playbackKey(shown) : null,
        askInFlight: system.askInFlight,
        restore: { phase: system.restore.phase, overtaken: system.restore.overtaken, wanted: system.restore.check ? system.restore.check() : null },
    };
};

const started = (observed: Observed) => Object.entries(observed.plays).flatMap(([label, play]) => (play ? [{ label, ...play }] : []));
const isPlayStep = (label: string) => label.endsWith('等完往下走');

const model = (name: string, universe: Universe, maxDepth: number): FormalModel<System, Observed> => {
    const songKeyOf = Object.fromEntries(universe.plays.map(spec => [spec.label, playbackKey(spec.song)]));
    const providerOf = Object.fromEntries(universe.plays.map(spec => [spec.label, spec.provider]));
    return {
        name,
        maxDepth,
        maxStates: 60000,
        setup: async () => {
            vi.resetModules();
            shownHolder.song = null;
            const api = await import('../../src/components/app/playback/currentSong');
            return {
                universe, api, started: 0, askInFlight: null,
                plays: universe.plays.map(spec => ({ spec, handle: null, phase: 'idle' as const, seq: 0, dropped: false, askedStart: 0 })),
                restore: { phase: 'idle' as const, check: null, overtaken: false },
            };
        },
        actions,
        observe,
        invariants: {
            '答“还要”的只有最新开始、没被作废的那个播放': (observed) => {
                const plays = started(observed);
                for (const play of plays) {
                    const expected = play.order === plays.length - 1 && !play.dropped;
                    if (play.wanted !== expected) return `${play.label} 答 ${play.wanted}，应该是 ${expected}`;
                }
                return null;
            },
            'onceShown：没被作废，而且比它新的播放全都放弃了，才答是': (observed) => {
                const plays = started(observed);
                for (const play of plays) {
                    const expected = !play.dropped && plays.every(other => other.order <= play.order || other.phase === 'gone');
                    if (play.onceShown !== expected) return `${play.label} 的 onceShown 答 ${play.onceShown}，应该是 ${expected}`;
                }
                return null;
            },
            'key 是最近那次还没亮出、没撤回的询问的歌，没有这样的询问时就是亮着的歌': ({ key, shown, askInFlight }) => {
                const expected = askInFlight ? songKeyOf[askInFlight] : shown;
                return key === expected ? null : `key 是 ${key}，应该是 ${expected}（亮着的是 ${shown}）`;
            },
            '恢复：歌被再问过或播放被作废之后答否，之前答是': ({ restore }) => (
                restore.wanted === null || restore.wanted === !restore.overtaken ? null : `恢复答 ${restore.wanted}，应该是 ${!restore.overtaken}`
            ),
        },
        transitions: {
            '答过否就一直是否': (before, _, after) => {
                for (const play of started(before)) {
                    if (!play.wanted && after.plays[play.label]?.wanted) return `${play.label} 从否变回了是`;
                }
                return null;
            },
            'dropPlaysInFlight 让之前开始的播放全部答否': (_, label, after) => {
                if (label !== '作废在路上的播放' && label !== '去舞台') return null;
                const still = started(after).find(play => play.wanted || play.onceShown);
                return still ? `${still.label} 还答是` : null;
            },
            'dropPlaysOfProvider 只让那个平台的播放答否，别的照旧': (before, label, after) => {
                if (!label.startsWith('退出平台 ')) return null;
                const provider = label.slice('退出平台 '.length);
                for (const play of started(after)) {
                    const was = before.plays[play.label]!;
                    if (providerOf[play.label] === provider) {
                        if (play.wanted || play.onceShown) return `${play.label} 是这个平台的，还答是`;
                    } else if (play.wanted !== was.wanted || play.onceShown !== was.onceShown) {
                        return `${play.label} 不是这个平台的，答案变了`;
                    }
                }
                return null;
            },
            '亮着的歌只由最新的播放、去舞台、恢复、文件没了这几条路改': (before, label, after) => {
                if (before.shown === after.shown) return null;
                if (label === '去舞台' || label === '恢复开始' || label === '亮着的歌文件没了') return null;
                if (label === '恢复走完') return before.shown === playbackKey(RESTORED_SONG) ? null : `恢复把别人亮出的 ${before.shown} 换掉了`;
                if (!isPlayStep(label)) return `${label} 改了亮着的歌`;
                const play = started(after).find(candidate => label.startsWith(`${candidate.label} `))!;
                return play.order === started(after).length - 1 && !play.dropped ? null : `${play.label} 不是最新的播放，却亮出了它的歌`;
            },
            'replaceShownSong 不从更新的询问手里拿走 key': (before, label, after) => (
                (label === '亮着的歌文件没了' || label === '恢复走完') && before.askInFlight && after.key !== before.key
                    ? `${before.askInFlight} 的询问还在，key 从 ${before.key} 变成了 ${after.key}`
                    : null
            ),
            '撤回询问不动更新的询问': (before, label, after) => {
                if (!isPlayStep(label) && !label.endsWith(' 放弃')) return null;
                const mover = label.split(' ')[0];
                return before.askInFlight && before.askInFlight !== mover && after.plays[mover]?.phase === 'gone' && after.key !== before.key
                    ? `${mover} 放弃时把 ${before.askInFlight} 的询问撤掉了，key 从 ${before.key} 变成了 ${after.key}`
                    : null;
            },
        },
    };
};

const X = 'x';
const Y = 'y';

describe('formal: current song', () => {
    it('answers only the newest play and brings onceShown back once every newer play gave up (three plays, two platforms)', async () => {
        const result = await explore(model('currentSong（三个播放、两个平台）', {
            plays: [
                { label: 'P1', song: song('online', 'a', X), provider: X },
                { label: 'P2', song: song('online', 'b', Y), provider: Y },
                { label: 'P3', song: song('online', 'c', X), provider: X },
            ],
            providers: [X, Y],
            routes: false,
            restore: false,
        }, 16));
        // 每個播放只開始一次，狀態空間是有限的：深度內必須走完。
        expect(result.exhausted).toBe(true);
        expect(result.states).toBeGreaterThan(1000);
    }, 60_000);

    it('keeps the key on the latest standing ask through the stage, a drop, a sign-out, a lost file and a restore (two plays)', async () => {
        const result = await explore(model('currentSong（两个播放、舞台、恢复、文件没了）', {
            plays: [
                { label: 'P1', song: song('online', 'a', X), provider: X },
                { label: 'P2', song: song('online', 'b', Y), provider: Y },
            ],
            providers: [X, Y],
            routes: true,
            restore: true,
        }, 16));
        expect(result.exhausted).toBe(true);
        expect(result.states).toBeGreaterThan(1000);
    }, 60_000);

    const SAME_SONG: PlaySpec[] = [
        { label: 'P1', song: song('online', 'a', X), provider: X },
        { label: 'P2', song: song('online', 'a', X), provider: X },
    ];

    // 同一首歌連播兩次，兩次詢問的 key 一樣，靠 startOfAskedSong 分開：被頂掉的那次撤回詢問，不動後一次的。
    it('withdrawAsk of an overtaken play leaves a newer ask for the same song standing', async () => {
        const result = await explore(model('currentSong（同一首歌播两次）', { plays: SAME_SONG, providers: [], routes: false, restore: false }, 10));
        expect(result.exhausted).toBe(true);
    }, 60_000);

    // 亮著的歌又被播一次：亮著的那首檔案沒了，key 留給後一次詢問。
    it('replaceShownSong leaves the key with a newer ask for the same song', async () => {
        const result = await explore(model('currentSong（亮着的歌又被播一次）', { plays: SAME_SONG, providers: [], routes: true, restore: false, sequential: true }, 10));
        expect(result.exhausted).toBe(true);
    }, 60_000);
});
