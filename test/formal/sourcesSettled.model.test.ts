import { describe, expect, it, vi } from 'vitest';
import type * as ReadinessModule from '../../src/services/onlineMusic/sourceReadiness';
import { explore, type FormalAction } from './explorer';

// test/formal/sourcesSettled.model.test.ts
// 音源是否已穩定（src/services/onlineMusic/sourceReadiness.ts 的 builtinSourcesSettled / sourcesSettledNow /
// subscribeSourcesSettled）的有界窮舉模型。等待有兩種：setBuiltinSourcesSettled 交進來的那份（後交的替掉先交的，只看最新的）
// 和 addSourcesSettledWait 加的（每份都要等）。動作是交進最多兩份主等待、加最多兩份附加等待，以及每份還開著的等待以成功或
// 失敗了結，這些動作的所有交錯。
// 要保證的是（檔案頭和幾個匯出函式的承諾）：
//   - sourcesSettledNow 為真，當且僅當最新的主等待已了結、附加等待都已了結；被替掉的舊等待晚到不算數；
//   - 此刻呼叫 builtinSourcesSettled，等微任務跑完後它已 resolve，當且僅當 sourcesSettledNow 為真（同步讀與非同步等待說法一致）；
//   - 訂閱者聽到的最後一個值就是 sourcesSettledNow 的現值，而且每次聽到的都是一次變化（不重複報同一個值）；
//   - 放著不管，所有等待了結後已穩定，訂閱者聽到的也是已穩定。
// 依賴（providerRegistry、sourceStates）換成空的替身：這個模型只看等待。每個動作之後把微任務跑完再觀察。

vi.mock('../../src/services/onlineMusic/providerRegistry', () => ({
    getOnlineMusicProvider: () => null,
    subscribeOnlineMusicProviderRegistry: () => () => {},
}));
vi.mock('../../src/services/onlineMusic/sourceStates', () => ({
    getSourceState: () => 'enabled',
    subscribeSourceStates: () => () => {},
}));

const MAX_MAIN = 2;
const MAX_ADDED = 2;

interface Wait {
    kind: 'main' | 'added';
    open: boolean;
    settle: (ok: boolean) => void;
}

interface System {
    readiness: typeof ReadinessModule;
    waits: Wait[];
    /** 訂閱者依次聽到的值。 */
    heard: boolean[];
    /** 上一個動作之後呼叫 builtinSourcesSettled，微任務跑完時它 resolve 了沒有。 */
    resolvesNow: boolean;
}

const flush = async () => {
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
};

const newWait = (system: System, kind: Wait['kind']) => {
    let settle: (ok: boolean) => void = () => {};
    const promise = new Promise<void>((resolve, reject) => {
        settle = ok => (ok ? resolve() : reject(new Error('gave up')));
    });
    const wait: Wait = { kind, open: true, settle: (ok) => { wait.open = false; settle(ok); } };
    system.waits.push(wait);
    if (kind === 'main') system.readiness.setBuiltinSourcesSettled(promise);
    else system.readiness.addSourcesSettledWait(promise);
};

/** 此刻呼叫 builtinSourcesSettled，微任務跑完後它 resolve 了沒有。 */
const resolvesNow = async (system: System): Promise<boolean> => {
    let done = false;
    void system.readiness.builtinSourcesSettled().then(() => { done = true; });
    await flush();
    return done;
};

/** 跑完微任務，再記下此刻呼叫 builtinSourcesSettled 會不會馬上 resolve。 */
const settleDown = async (system: System) => {
    await flush();
    system.resolvesNow = await resolvesNow(system);
};

const observe = (system: System) => {
    const mains = system.waits.filter(wait => wait.kind === 'main');
    const latest = mains.at(-1);
    return {
        waits: system.waits.map(wait => `${wait.kind}:${wait.open ? 'open' : 'done'}`),
        expected: (!latest || !latest.open) && system.waits.every(wait => wait.kind === 'main' || !wait.open),
        now: system.readiness.sourcesSettledNow(),
        resolvesNow: system.resolvesNow,
        lastHeard: system.heard.at(-1) ?? null,
        repeated: system.heard.some((value, index) => index > 0 && system.heard[index - 1] === value),
    };
};

describe('sourcesSettled model', () => {
    it('explores every order of handing in and settling the waits', async () => {
        const result = await explore<System, ReturnType<typeof observe>>({
            name: 'sourcesSettled',
            setup: async () => {
                vi.resetModules();
                const readiness = await import('../../src/services/onlineMusic/sourceReadiness');
                const system: System = { readiness, waits: [], heard: [], resolvesNow: false };
                readiness.subscribeSourcesSettled(() => { system.heard.push(readiness.sourcesSettledNow()); });
                system.resolvesNow = await resolvesNow(system);
                return system;
            },
            actions: (system) => {
                const actions: FormalAction<System>[] = [];
                if (system.waits.filter(wait => wait.kind === 'main').length < MAX_MAIN) {
                    actions.push({ label: 'set-main', run: async (s) => { newWait(s, 'main'); await settleDown(s); } });
                }
                if (system.waits.filter(wait => wait.kind === 'added').length < MAX_ADDED) {
                    actions.push({ label: 'add-wait', run: async (s) => { newWait(s, 'added'); await settleDown(s); } });
                }
                system.waits.forEach((wait, index) => {
                    if (!wait.open) return;
                    actions.push({ label: `resolve-${index}`, run: async (s) => { s.waits[index].settle(true); await settleDown(s); } });
                    actions.push({ label: `reject-${index}`, run: async (s) => { s.waits[index].settle(false); await settleDown(s); } });
                });
                return actions;
            },
            observe,
            invariants: {
                '只看最新的主等待和全部附加等待': observed => (observed.now === observed.expected ? null : `sourcesSettledNow 答 ${observed.now}，应为 ${observed.expected}`),
                '订阅者听到的是现值': observed => (observed.lastHeard === null
                    ? (observed.now ? null : '变成未稳定了，订阅者却什么都没听到')
                    : observed.lastHeard === observed.now ? null : `订阅者最后听到 ${observed.lastHeard}，现值是 ${observed.now}`),
                '同步读与异步等待说法一致': observed => (observed.resolvesNow === observed.now
                    ? null : `此刻调用 builtinSourcesSettled ${observed.resolvesNow ? '已' : '没'} resolve，sourcesSettledNow 却答 ${observed.now}`),
                '不重复报同一个值': observed => (observed.repeated ? '订阅者连着听到了同一个值' : null),
            },
            eventually: {
                '等待都了结后已稳定': {
                    drive: async (system) => {
                        system.waits.forEach((wait) => { if (wait.open) wait.settle(true); });
                        await settleDown(system);
                    },
                    holds: observed => (observed.now && (observed.lastHeard ?? true) ? null : '等待都了结了，还没稳定'),
                },
            },
            maxDepth: 2 * (MAX_MAIN + MAX_ADDED),
        });
        expect(result.exhausted).toBe(true);
    });

});
