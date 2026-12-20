import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { syncNow as SyncNow } from '../../src/services/sync/syncCoordinator';
import { explore, type FormalAction } from './explorer';

// test/formal/syncCoordinator.model.test.ts
// 手動 / 啟動同步的協調器（src/services/sync/syncCoordinator.ts）裡 syncNow 的有界窮舉模型：發起一次同步（只同步主題、
// 只拉取並推送設定、全部都做）、最早那個還在路上的遠端請求成功、它失敗、同步配置被開啟或關掉、
// 本地應用遠端設定這一步變成會拋錯或不拋錯，這些動作的所有交錯。
// 要保證的是：同一時刻最多一次同步在跑，跑著的時候再來的 syncNow 直接交回 null、不碰遠端；“正在同步”的標記一定會放開
// （請求都有了結果之後，新的 syncNow 又能開始，成功和失敗兩條路都是）；狀態只按 syncing → success | error 走，
// 沒有請求在等時不會停在 syncing；失敗的那次不報成功，失敗之後不再發任何遠端請求（包括推送設定）。
//
// 協調器的四個依賴（syncConfig、syncClient、syncRepository、settingsSnapshot）都換成這裡的替身：遠端請求交回一個由動作來
// 了結的 promise。每個動作之後等到微任務全部跑完再看結果。每一步模組做了什麼（last）只給“每一步”的性質看，不算進狀態的指紋。

type RemoteCall = 'state' | 'themes' | 'pull' | 'push';

const remote = vi.hoisted(() => {
    const state = {
        configured: true,
        /** 把拉到的遠端設定應用到本地時拋不拋錯：遠端請求之外的另一個失敗點。 */
        applyFails: false,
        /** 還沒有結果的遠端請求，最早的在前。 */
        pending: [] as Array<{ name: string; resolve: () => void; reject: () => void }>,
        /** 發出過的遠端請求，按先後。 */
        calls: [] as string[],
        /** setSyncStatus 收到過的狀態，按先後。 */
        statuses: [] as string[],
        /** 造一個遠端請求的替身：記下它被呼叫，交回一個等動作來了結的 promise。 */
        deferred: (name: string, value: unknown) => () => new Promise<unknown>((resolve, reject) => {
            state.calls.push(name);
            state.pending.push({ name, resolve: () => resolve(value), reject: () => reject(new Error(`${name} failed`)) });
        }),
    };
    return state;
});

vi.mock('../../src/services/sync/syncConfig', () => ({
    getSyncConfig: () => ({ provider: 'sync-server', baseUrl: 'https://sync.test', token: 'test' }),
    isSyncConfigured: () => remote.configured,
    setSyncStatus: (patch: { state?: string }) => { if (patch.state) remote.statuses.push(patch.state); },
}));
vi.mock('../../src/services/sync/syncClient', () => ({
    getRemoteState: vi.fn(),
    testSyncConnection: vi.fn(),
}));
vi.mock('../../src/services/sync/syncRepository', () => ({
    fetchRemoteSyncState: remote.deferred('state', { settingsUpdatedAt: null }),
    pushMissingLocalThemesToRemote: remote.deferred('themes', {
        uploadedCount: 0, downloadedCount: 0, checkedLocalThemeCount: 0, diffBucketCount: 0, skippedRemoteThemeScan: false,
    }),
    fetchRemoteSettingsIfNewer: remote.deferred('pull', { data: {}, updatedAt: '2026-01-01T00:00:00.000Z' }),
    pushRemoteSettings: remote.deferred('push', true),
    listAllRemoteThemeRecords: vi.fn(),
    mergeLocalThemesIntoRecords: vi.fn(),
    pushSyncLibraryBundleToRemote: vi.fn(),
    saveSyncLibraryBundleToLocalCache: vi.fn(),
}));
vi.mock('../../src/services/sync/settingsSnapshot', () => ({
    applySyncedVisualSettings: () => { if (remote.applyFails) throw new Error('apply failed'); },
    buildSyncedSettingsRecord: () => ({ data: {}, updatedAt: '2026-01-01T00:00:00.000Z' }),
    readSyncableSettingsState: () => ({}),
}));

const VARIANTS = {
    themes: { syncThemes: true, applyRemoteSettings: false, pushSettings: false },
    settings: { syncThemes: false, applyRemoteSettings: true, pushSettings: true },
    all: { syncThemes: true, applyRemoteSettings: true, pushSettings: true },
} as const;
type Variant = keyof typeof VARIANTS;

/** 每種同步允許發的遠端請求。 */
const ALLOWED: Record<Variant, RemoteCall[]> = {
    themes: ['state', 'themes'],
    settings: ['state', 'pull', 'push'],
    all: ['state', 'themes', 'pull', 'push'],
};

type Outcome = 'summary' | 'null' | 'pending';

interface Run {
    variant: Variant;
    outcome: Outcome;
}

/** 最後一個動作裡模組做了什麼。 */
interface Last {
    /** 這一步裡 setSyncStatus 收到的狀態。 */
    emitted: string[];
    /** 這一步裡新發出的遠端請求。 */
    calls: string[];
    /** 在跑的那次同步如果在這一步了結：交回的是結果還是 null。 */
    finished?: Outcome;
    /** 這一步發起的 syncNow 到這一步結束時怎麼樣了。 */
    started?: Outcome;
}

interface System {
    syncNow: typeof SyncNow;
    /** 被接受、還沒交回結果的那次同步。按規格記：空閒且配置好時發起的才算被接受。 */
    run: Run | null;
    last: Last | null;
    /** 最近一次呼叫模組或了結遠端請求的動作（改配置、改本地會不會拋錯不碰模組，不算）。 */
    trail: string | null;
    /** 活性檢查用：請求都了結之後的狀態，和再發起一次有沒有被接受。 */
    settledStatus?: string | null;
    probeAccepted?: boolean;
}

interface Observed {
    configured: boolean;
    applyFails: boolean;
    run: Variant | null;
    /** 還在路上的遠端請求。 */
    pending: string[];
    status: string | null;
    /**
     * 最近一次呼叫模組的是哪個動作。賬只記規格關心的事，模組裡藏著的狀態卻可能被一次“按規格什麼都不該變”的呼叫改掉；
     * 把它算進指紋，這樣的呼叫之後的狀態也會被展開一遍，而不是和呼叫之前併成同一個。
     */
    trail: string | null;
    /** 不可列舉，JSON.stringify 看不到。 */
    last?: Last | null;
}

/** 等到微任務全部跑完：下一個宏任務開始前，微任務佇列一定是空的。 */
const quiesce = () => new Promise<void>((resolve) => { setImmediate(resolve); });

/** 做一個動作，等它引起的事都跑完，記下這一步裡模組發了哪些請求、報了哪些狀態。 */
const step = async (system: System, act: () => Run | undefined) => {
    const calls = remote.calls.length;
    const statuses = remote.statuses.length;
    const started = act();
    await quiesce();
    const last: Last = { emitted: remote.statuses.slice(statuses), calls: remote.calls.slice(calls) };
    if (started && started !== system.run) last.started = started.outcome;
    if (system.run && system.run.outcome !== 'pending') {
        last.finished = system.run.outcome;
        system.run = null;
    }
    system.last = last;
};

const start = (system: System, variant: Variant): Run => {
    const run: Run = { variant, outcome: 'pending' };
    void system.syncNow(VARIANTS[variant]).then((result) => { run.outcome = result ? 'summary' : 'null'; });
    return run;
};

const actions = (system: System): FormalAction<System>[] => {
    const list: FormalAction<System>[] = (Object.keys(VARIANTS) as Variant[]).map(variant => ({
        label: `sync ${variant}`,
        run: () => step(system, () => {
            const run = start(system, variant);
            if (!system.run && remote.configured) system.run = run;
            return run;
        }),
    }));
    if (remote.pending.length > 0) {
        list.push(
            { label: 'resolve', run: () => step(system, () => { remote.pending.shift()?.resolve(); return undefined; }) },
            { label: 'reject', run: () => step(system, () => { remote.pending.shift()?.reject(); return undefined; }) },
        );
    }
    list.push(
        { label: 'toggle configured', run: () => step(system, () => { remote.configured = !remote.configured; return undefined; }) },
        { label: 'toggle apply fails', run: () => step(system, () => { remote.applyFails = !remote.applyFails; return undefined; }) },
    );
    return list.map(action => (action.label.startsWith('toggle') ? action : {
        label: action.label,
        run: async (target) => {
            await action.run(target);
            target.trail = action.label;
        },
    }));
};

const observe = (system: System): Observed => {
    const observed: Observed = {
        configured: remote.configured,
        applyFails: remote.applyFails,
        run: system.run?.variant ?? null,
        pending: remote.pending.map(call => call.name),
        status: remote.statuses.at(-1) ?? null,
        trail: system.trail,
    };
    Object.defineProperty(observed, 'last', { value: system.last, enumerable: false });
    return observed;
};

/** 活性檢查的收尾：把在路上的請求挨個了結，再看狀態，然後在配置好的情況下再發起一次，看它有沒有被接受。 */
const settleThenProbe = (settle: 'resolve' | 'reject') => async (system: System) => {
    while (remote.pending.length > 0) {
        remote.pending.shift()?.[settle]();
        await quiesce();
    }
    system.settledStatus = remote.statuses.at(-1) ?? null;
    remote.configured = true;
    const calls = remote.calls.length;
    start(system, 'themes');
    await quiesce();
    system.probeAccepted = remote.calls.length === calls + 1 && remote.calls.at(-1) === 'state' && remote.statuses.at(-1) === 'syncing';
};

const released = (_observed: Observed, system: System) => {
    if (system.settledStatus === 'syncing') return '请求都有了结果，状态还停在 syncing';
    return system.probeAccepted ? null : '请求都有了结果之后再发起同步，没有被接受';
};

const same = (first: string[], second: string[]) => first.length === second.length && first.every((value, index) => value === second[index]);
const isSync = (label: string) => label.startsWith('sync ');
/** 這一步是不是讓在跑的同步失敗：遠端請求失敗，或者拉到了遠端設定而本地應用時拋錯。 */
const fails = (before: Observed, label: string) => label === 'reject' || (label === 'resolve' && before.pending[0] === 'pull' && before.applyFails);

describe('formal: sync coordinator', () => {
    beforeAll(() => {
        vi.spyOn(console, 'info').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterAll(() => {
        vi.restoreAllMocks();
    });

    it('runs one sync at a time, always releases the in-progress flag, and never reports a failed run as a success', async () => {
        const result = await explore<System, Observed>({
            name: 'syncCoordinator',
            maxDepth: 14,
            setup: async () => {
                remote.configured = true;
                remote.applyFails = false;
                remote.pending.length = 0;
                remote.calls.length = 0;
                remote.statuses.length = 0;
                vi.resetModules();
                const { syncNow } = await import('../../src/services/sync/syncCoordinator');
                return { syncNow, run: null, last: null, trail: null };
            },
            actions,
            observe,
            invariants: {
                '同一时刻最多一个远端请求在路上': ({ pending }) => (pending.length > 1 ? `有 ${pending.length} 个请求在路上：${pending.join('、')}` : null),
                '同步在跑就有请求在等，没在跑就没有': ({ run, pending }) => (
                    (run === null) === (pending.length === 0) ? null : `同步${run ? `在跑（${run}）` : '没在跑'}，在路上的请求 ${pending.length} 个`
                ),
                '没有请求在等时状态不会停在 syncing': ({ status, pending }) => (
                    status === 'syncing' && pending.length === 0 ? '没有请求在等，状态还是 syncing' : null
                ),
            },
            transitions: {
                '已经有一次在跑时，再来的 syncNow 交回 null，不碰远端也不报状态': (before, label, after) => {
                    if (!isSync(label) || !before.run || !after.last) return null;
                    if (after.last.started !== 'null') return `${label} 没有交回 null（${after.last.started}）`;
                    if (after.last.calls.length > 0) return `${label} 发了远端请求：${after.last.calls.join('、')}`;
                    return after.last.emitted.length > 0 ? `${label} 报了状态：${after.last.emitted.join('、')}` : null;
                },
                '没配置好时 syncNow 什么都不做': (before, label, after) => {
                    if (!isSync(label) || before.run || before.configured || !after.last) return null;
                    return after.last.started === 'null' && after.last.calls.length === 0 && after.last.emitted.length === 0
                        ? null
                        : `${label} 交回 ${after.last.started}，请求 ${after.last.calls.length} 个，状态 ${after.last.emitted.length} 条`;
                },
                '空闲且配置好时 syncNow 一定开始': (before, label, after) => {
                    if (!isSync(label) || before.run || !before.configured || !after.last) return null;
                    return same(after.last.emitted, ['syncing']) && same(after.last.calls, ['state']) && after.run !== null
                        ? null
                        : `${label} 没有开始：状态 ${after.last.emitted.join('、') || '无'}，请求 ${after.last.calls.join('、') || '无'}`;
                },
                '状态只按 syncing → success | error 走': (before, label, after) => {
                    let status = before.status;
                    for (const next of after.last?.emitted ?? []) {
                        const ok = next === 'syncing' ? status !== 'syncing' : status === 'syncing' && (next === 'success' || next === 'error');
                        if (!ok) return `${label}：${status ?? '（无）'} 之后报了 ${next}`;
                        status = next;
                    }
                    return null;
                },
                '失败的那次不报成功，失败之后不再发任何远端请求': (before, label, after) => {
                    if (!fails(before, label) || !after.last) return null;
                    if (!same(after.last.emitted, ['error'])) return `失败后报的状态是 ${after.last.emitted.join('、') || '无'}`;
                    if (after.last.calls.length > 0) return `失败后又发了 ${after.last.calls.join('、')}`;
                    return after.last.finished === 'null' ? null : `失败后这次同步交回的是 ${after.last.finished ?? '（还没了结）'}`;
                },
                '请求成功后要么接着发下一个请求，要么报成功并交回结果': (before, label, after) => {
                    if (label !== 'resolve' || fails(before, label) || !after.last) return null;
                    if (after.run) {
                        return after.last.emitted.length === 0 && after.last.calls.length === 1
                            ? null
                            : `同步还在跑，这一步报了状态 ${after.last.emitted.join('、') || '无'}，发了 ${after.last.calls.length} 个请求`;
                    }
                    return same(after.last.emitted, ['success']) && after.last.calls.length === 0 && after.last.finished === 'summary'
                        ? null
                        : `同步了结，状态 ${after.last.emitted.join('、') || '无'}，交回 ${after.last.finished}`;
                },
                '只发这种同步该发的请求': (before, label, after) => {
                    const variant = after.run ?? before.run;
                    const stray = variant ? after.last?.calls.find(call => !ALLOWED[variant].includes(call as RemoteCall)) : after.last?.calls[0];
                    return stray ? `${label}：${variant ?? '没有同步在跑'}，却发了 ${stray}` : null;
                },
                '改配置不发请求也不报状态': (_before, label, after) => (
                    label.startsWith('toggle') && after.last && after.last.calls.length + after.last.emitted.length > 0 ? `${label} 引出了请求或状态` : null
                ),
            },
            eventually: {
                '请求都成功之后，新的 syncNow 又能开始': { drive: settleThenProbe('resolve'), holds: released },
                '请求都失败之后，新的 syncNow 又能开始': { drive: settleThenProbe('reject'), holds: released },
            },
        });
        // 狀態空間是有限的：深度內必須走完，否則上面的結論只對短序列成立。
        expect(result.exhausted).toBe(true);
        expect(result.states).toBeGreaterThan(100);
    });
});
