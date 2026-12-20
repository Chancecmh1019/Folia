import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import { explore, type FormalAction } from './explorer';

// test/formal/windowPlaybackHandoff.model.test.ts
// 主視窗重建 / 整個程序重啟時暫存播放現場的小儲存庫（electron/windowPlaybackHandoff.cjs）的有界窮舉模型：存 A、存 B、
// 存一份不合法的、兩個視窗和“沒有視窗”來讀、peek、詢問視窗、carryForward、時鐘走一格、重啟（同一份磁碟上新建儲存庫），
// 這些動作的所有交錯。要保證的是：過期的讀不到也帶不走；一次授予（一次 save 或一次成功的 carryForward）最多交出一次；
// 新的 save 之後舊的那份不再出現；carryForward 只對最近讀到的那個視窗、在它被詢問之後讀的、且沒有東西在等時成功；
// 還活著的交接過得了重啟，過期和讀走的不會在重啟後回來；peek 不改變後面任何結果。
//
// 模組把狀態藏在閉包裡，所以性質對著測試臺自己記的賬（ghost）來核對：授予了什麼、到什麼時候、誰最後讀到、什麼時候讀的。
// 賬裡的時刻在觀察值裡都換成相對現在的格數，過了再也用不上的時候就截斷，狀態空間因此有限。每一步模組交回來的東西
// （last）只給“每一步”的性質看，不算進狀態的指紋：它是這一步的輸出，不影響後面。
// peek 沒有副作用這一條用影子儲存庫核對：影子收到同樣的動作，只是從不 peek，兩邊 consume / carryForward 的結果必須一樣。

const require = createRequire(import.meta.url);

interface HandoffStorage {
    get: (key: string) => unknown;
    set: (key: string, value: unknown) => void;
    delete: (key: string) => void;
}

interface HandoffStore {
    consume: (consumer?: unknown) => unknown;
    carryForward: (consumer: unknown, readSince?: number) => boolean;
    peek: () => unknown;
    save: (handoff: unknown) => boolean;
}

const { createWindowPlaybackHandoffStore } = require('../../electron/windowPlaybackHandoff.cjs') as {
    createWindowPlaybackHandoffStore: (options: { ttlMs: number; now: () => number; storage: HandoffStorage; storageKey: string }) => HandoffStore;
};

/** 交接的壽命，單位是時鐘的格。到期那一格還讀得到，再走一格才算過期。 */
const TTL = 2;
const STORAGE_KEY = 'handoff';
const WINDOWS = ['w1', 'w2'] as const;

type Item = 'A' | 'B';
type Win = typeof WINDOWS[number];
/** 最近一次成功讀取之後發生過的事，只記種類。 */
type SinceEvent = 'save' | 'miss' | 'carry' | 'relaunch';

interface Disk {
    data: Map<string, unknown>;
    storage: HandoffStorage;
}

interface Side {
    disk: Disk;
    store: HandoffStore;
}

/** 最後一個動作從模組拿到的東西。 */
interface Last {
    /** consume / peek 交出來的：哪一份、什麼都沒有，或者一份誰也沒存過的（'?'）。 */
    got?: Item | '?' | null;
    /** save / carryForward 的返回值。 */
    ok?: boolean;
    /** 從不 peek 的影子儲存庫，這一步的結果和主儲存庫一樣不一樣。 */
    twin?: boolean;
    /** 重啟前後各 peek 一次的結果。 */
    peeks?: [Item | '?' | null, Item | '?' | null];
}

interface System {
    clock: { now: number };
    handoffs: Record<Item, object>;
    windows: Record<Win, object>;
    main: Side;
    /** 和 main 收到同樣的動作，只是從不 peek。 */
    shadow: Side;
    /** 最近一次授予：一次合法的 save，或一次成功的 carryForward。不合法的 save 把它撤掉。 */
    grant: null | { item: Item; until: number; delivered: boolean };
    /** 最近一次成功的 consume：誰讀的、讀到哪一份、什麼時候、那一份當時還能活到什麼時候。 */
    read: null | { by: Win | null; item: Item; at: number; until: number; since: Set<SinceEvent> };
    askedAt: Record<Win, number | null>;
    last: Last | null;
    /** 最近一次呼叫模組的動作（時鐘走一格和詢問視窗不碰模組，不算）。 */
    trail: string | null;
}

interface Observed {
    /** 交出去的和過期的不再分是哪一份：之後它們都不該再出現。 */
    grant: null | 'expired' | 'delivered' | { item: Item; left: number };
    /**
     * 'expired'：讀到的那一份已經過了它當時的壽命，再也帶不走。'superseded'：之後又有過新的 save，也帶不走了。
     * since 是讀到之後有沒有過別的事（沒讀到東西的 consume、成功的 carryForward、重啟）：模組在這些之後不再認這次讀取。
     */
    read: null | 'expired' | 'superseded' | { by: Win | null; item: Item; left: number; since: boolean };
    /**
     * 各視窗被詢問的情況。時刻只在和“這個視窗最近那次還帶得走的讀取”比先後時有用，所以只留三種：
     * 沒問過、'late'（那次讀取之後才問的）、'early'（其餘：在那次讀取當時或之前問的，或者它沒有這樣的讀取）。
     */
    asked: Record<Win, null | 'early' | 'late'>;
    disks: Array<null | 'expired' | { item: Item | '?'; left: number }>;
    /**
     * 最近一次呼叫模組的是哪個動作。賬只記規格關心的事，模組裡藏著的狀態卻可能被一次“按規格什麼都不該變”的呼叫改掉；
     * 把它算進指紋，這樣的呼叫之後的狀態也會被展開一遍，而不是和呼叫之前併成同一個。
     */
    trail: string | null;
    /** 不可列舉，JSON.stringify 看不到。 */
    last?: Last | null;
}

const createDisk = (): Disk => {
    const data = new Map<string, unknown>();
    return {
        data,
        storage: {
            get: key => data.get(key),
            set: (key, value) => { data.set(key, value); },
            delete: (key) => { data.delete(key); },
        },
    };
};

const openStore = (system: Pick<System, 'clock'>, disk: Disk) => createWindowPlaybackHandoffStore({
    ttlMs: TTL,
    now: () => system.clock.now,
    storage: disk.storage,
    storageKey: STORAGE_KEY,
});

const nameOf = (system: System, value: unknown): Item | '?' | null => {
    if (value === null || value === undefined) return null;
    if (value === system.handoffs.A) return 'A';
    if (value === system.handoffs.B) return 'B';
    return '?';
};

const sides = (system: System) => [system.main, system.shadow];

const actions = (system: System): FormalAction<System>[] => {
    const list: FormalAction<System>[] = [];
    const now = () => system.clock.now;

    for (const item of ['A', 'B'] as const) {
        list.push({
            label: `save ${item}`,
            run: () => {
                const [ok, shadowOk] = sides(system).map(side => side.store.save(system.handoffs[item]));
                system.grant = { item, until: now() + TTL, delivered: false };
                system.read?.since.add('save');
                system.last = { ok, twin: ok === shadowOk };
            },
        });
    }
    list.push({
        label: 'save invalid',
        run: () => {
            const [ok, shadowOk] = sides(system).map(side => side.store.save('not a handoff'));
            system.grant = null;
            system.last = { ok, twin: ok === shadowOk };
        },
    });

    for (const by of [...WINDOWS, null]) {
        list.push({
            label: `consume ${by ?? 'nobody'}`,
            run: () => {
                const [got, shadowGot] = sides(system).map(side => nameOf(system, side.store.consume(by ? system.windows[by] : undefined)));
                if (got === 'A' || got === 'B') {
                    system.read = { by, item: got, at: now(), until: system.grant?.until ?? now(), since: new Set() };
                    if (system.grant) system.grant.delivered = true;
                } else {
                    system.read?.since.add('miss');
                }
                system.last = { got, twin: got === shadowGot };
            },
        });
    }

    list.push({
        label: 'peek',
        run: () => { system.last = { got: nameOf(system, system.main.store.peek()) }; },
    });

    for (const win of WINDOWS) {
        list.push({
            label: `ask ${win}`,
            run: () => {
                system.askedAt[win] = now();
                system.last = null;
            },
        });
        list.push({
            label: `carry ${win}`,
            run: () => {
                const [ok, shadowOk] = sides(system).map(side => side.store.carryForward(system.windows[win], system.askedAt[win] ?? undefined));
                if (ok && system.read) {
                    system.grant = { item: system.read.item, until: now() + TTL, delivered: false };
                    system.read.since.add('carry');
                }
                system.last = { ok, twin: ok === shadowOk };
            },
        });
    }

    list.push({
        label: 'tick',
        run: () => {
            system.clock.now += 1;
            system.last = null;
        },
    });
    list.push({
        label: 'relaunch',
        run: () => {
            const before = nameOf(system, system.main.store.peek());
            for (const side of sides(system)) side.store = openStore(system, side.disk);
            system.read?.since.add('relaunch');
            system.last = { peeks: [before, nameOf(system, system.main.store.peek())] };
        },
    });
    return list.map(action => (action.label === 'tick' || action.label.startsWith('ask') ? action : {
        label: action.label,
        run: (target) => {
            void action.run(target);
            target.trail = action.label;
        },
    }));
};

const observe = (system: System): Observed => {
    const { now } = system.clock;
    const { grant, read } = system;
    const carriable = read !== null && now <= read.until && !read.since.has('save');
    const asked = (win: Win) => {
        const at = system.askedAt[win];
        if (at === null) return null;
        return carriable && read.by === win && at > read.at ? 'late' : 'early';
    };
    const observed: Observed = {
        grant: grant && (grant.delivered ? 'delivered' : now > grant.until ? 'expired' : { item: grant.item, left: grant.until - now }),
        read: read && (now > read.until ? 'expired' : read.since.has('save') ? 'superseded' : {
            by: read.by,
            item: read.item,
            left: read.until - now,
            since: read.since.size > 0,
        }),
        asked: { w1: asked('w1'), w2: asked('w2') },
        disks: sides(system).map((side) => {
            const saved = side.disk.data.get(STORAGE_KEY) as { handoff: unknown; expiresAt: number } | undefined;
            if (!saved) return null;
            return now > saved.expiresAt ? 'expired' : { item: nameOf(system, saved.handoff) ?? '?', left: saved.expiresAt - now };
        }),
        trail: system.trail,
    };
    Object.defineProperty(observed, 'last', { value: system.last, enumerable: false });
    return observed;
};

const isRead = (label: string) => label.startsWith('consume') || label === 'peek';
const carrier = (label: string) => (label.startsWith('carry ') ? label.slice('carry '.length) as Win : null);
const liveGrant = (observed: Observed) => (observed.grant && typeof observed.grant === 'object' ? observed.grant : null);
const carriableRead = (observed: Observed) => (observed.read && typeof observed.read === 'object' ? observed.read : null);

describe('formal: window playback handoff', () => {
    it('hands each grant out at most once, never past its lifetime, and only carries forward what the asking window read', async () => {
        const result = await explore<System, Observed>({
            name: 'windowPlaybackHandoff',
            maxDepth: 40,
            maxStates: 60000,
            setup: () => {
                const clock = { now: 100 };
                const main = createDisk();
                const shadow = createDisk();
                return {
                    clock,
                    handoffs: { A: { song: 'a' }, B: { song: 'b' } },
                    windows: { w1: { id: 1 }, w2: { id: 2 } },
                    main: { disk: main, store: openStore({ clock }, main) },
                    shadow: { disk: shadow, store: openStore({ clock }, shadow) },
                    grant: null,
                    read: null,
                    askedAt: { w1: null, w2: null },
                    last: null,
                    trail: null,
                };
            },
            actions,
            observe,
            invariants: {},
            transitions: {
                '过期的交接读不到，也不会被 carryForward 救活': (before, label, after) => {
                    if (isRead(label) && after.last?.got && before.grant === 'expired') return `${label} 交出了过期的 ${after.last.got}`;
                    if (carrier(label) && after.last?.ok && before.read === 'expired') return `${label} 把读到时的寿命已经过了的那一份又存了回去`;
                    return null;
                },
                '一次授予最多被 consume 交出一次': (before, label, after) => {
                    if (!label.startsWith('consume') || !after.last?.got) return null;
                    if (!before.grant) return `${label} 交出了 ${after.last.got}，可是没有东西存着`;
                    return before.grant === 'delivered' ? `${label} 把已经交出去的那一份又交了一次（${after.last.got}）` : null;
                },
                '读到的只会是最近授予的那一份；新的 save 之后旧的不再被带走': (before, label, after) => {
                    const grant = liveGrant(before);
                    if (isRead(label) && after.last?.got && grant && after.last.got !== grant.item) {
                        return `${label} 交出了 ${after.last.got}，最近存的是 ${grant.item}`;
                    }
                    if (carrier(label) && after.last?.ok && before.read === 'superseded') return `${label} 带走了更新的 save 之前读到的那一份`;
                    return null;
                },
                'carryForward 只对最近读到的窗口、在被询问之后读的、且没有东西在等时成功': (before, label, after) => {
                    const win = carrier(label);
                    if (!win || !after.last?.ok) return null;
                    if (!before.read) return `${label} 成功了，可是没有窗口读到过东西`;
                    const read = carriableRead(before);
                    // 過期和被新的 save 蓋過的兩種，歸上面兩條性質管。
                    if (!read) return null;
                    if (read.by !== win) return `${label} 成功了，最近读到的是 ${read.by ?? '没有窗口'}`;
                    if (before.asked[win] !== 'early') return `${label} 成功了，可是这个窗口${before.asked[win] ? '是在读到之后才被询问的' : '没被询问过'}`;
                    const waiting = liveGrant(before);
                    return waiting ? `${label} 成功了，可是 ${waiting.item} 还在等着被读` : null;
                },
                '还活着的交接过得了重启，别的不会在重启后回来': (_before, label, after) => {
                    const peeks = label === 'relaunch' ? after.last?.peeks : undefined;
                    return peeks && peeks[0] !== peeks[1] ? `重启前 peek 到 ${peeks[0] ?? '空'}，重启后 peek 到 ${peeks[1] ?? '空'}` : null;
                },
                'peek 不改变后面的结果': (_before, label, after) => (
                    after.last?.twin === false ? `${label} 的结果和从不 peek 的那一份不一样` : null
                ),
                '还活着、没交出去的交接一定读得到': (before, label, after) => (
                    isRead(label) && liveGrant(before) && after.last?.got !== liveGrant(before)?.item
                        ? `${liveGrant(before)?.item} 还剩 ${liveGrant(before)?.left} 格，${label} 却得到 ${after.last?.got ?? '空'}`
                        : null
                ),
                'save 认得合不合法': (_before, label, after) => {
                    if (!label.startsWith('save')) return null;
                    return after.last?.ok === (label !== 'save invalid') ? null : `${label} 返回 ${after.last?.ok}`;
                },
                'peek 和询问不动账': (before, label, after) => {
                    if (label !== 'peek' && !label.startsWith('ask')) return null;
                    return JSON.stringify(before.grant) === JSON.stringify(after.grant) && JSON.stringify(before.read) === JSON.stringify(after.read)
                        ? null
                        : `${label} 之后账变了`;
                },
            },
        });
        // 狀態空間是有限的：深度內必須走完，否則上面的結論只對短序列成立。
        expect(result.exhausted).toBe(true);
        expect(result.states).toBeGreaterThan(1000);
    });
});
