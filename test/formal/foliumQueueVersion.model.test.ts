import { describe, expect, it, vi } from 'vitest';
import type { SongResult } from '@/types';
import type { FoliumQueueSnapshot } from '@/mods/folium/contract';
import type * as QueueVersion from '@/mods/runtime/queue/queueVersion';
import { getPlaybackSongKey } from '@/utils/appPlaybackGuards';
import { explore, type FormalAction } from './explorer';

// test/formal/foliumQueueVersion.model.test.ts
// 播放佇列版本號和“這次變化是哪個模組的 replaceQueue 寫的”這個記號（src/mods/runtime/queue/queueVersion.ts）的有界窮舉模型：
// 讀版本、宿主寫回一份內容相同的新陣列、宿主加歌 / 去歌 / 換順序、切換佇列種類、兩個模組各自 replaceQueue、
// queueChanged 事件到來（takeFoliumQueueChange）、微任務裡丟掉記號（dropFoliumQueueWriter），這些動作的所有交錯。
// 要保證的是：版本號變不變只看歌的順序和種類自上次讀以來變沒變（相同內容的新陣列不變，replace 一定是新的）；
// 一個版本號只屬於一份內容，換過之後不再發出來；事件只在“那個模組的 replace 寫下的正是現在這份內容、中間沒有發過別的版本號”
// 時點它的名，而且一次 replace 最多點一次；記號丟掉之後直到下一次 replace 都不再點名。
//
// “中間沒有別人改過歌”按最嚴的讀法（宿主動過就不算）不成立：replace 之後宿主把歌改走又改回原樣、其間沒有人讀過版本號，
// 事件仍然點那個模組的名（m1 replace same → host remove → host append → event）。模組只認內容，分不出這種情況；
// 事件報的內容和版本號都正是那次 replace 寫下的，所以這裡按“內容相同、中間沒發過別的版本號”來查。
//
// 版本號本身只增不減，不進觀察值：觀察值裡只有“現在的內容”“上次讀到版本時的內容”和記號的賬，
// 每一步拿到的版本號只歸成三類（和上次一樣 / 從沒見過 / 以前發過的舊號）交給“每一步”的性質看，不算進狀態的指紋。

type QueueKind = FoliumQueueSnapshot['kind'];
type QueueVersionModule = typeof QueueVersion;

const song = (id: string): SongResult => ({
    id, name: id, artists: [], album: { id: '', name: '' }, durationMs: 1000,
    sourceRef: { kind: 'online', providerId: 'bodian', mediaId: id },
});
const UNIVERSE = ['a', 'b'].map(song);
const KINDS: QueueKind[] = ['queue', 'fm'];
const MODS = ['m1', 'm2'] as const;
type Mod = typeof MODS[number];

/** 一份內容：種類加上歌的順序。 */
const contentOf = (queue: readonly SongResult[], kind: QueueKind) => `${kind}|${queue.map(getPlaybackSongKey).join(',')}`;

/** 最後一個動作從模組拿到的東西。 */
interface Last {
    /** 拿到的版本號：和上次拿到的一樣、從沒發過、還是以前發過又被換掉的舊號。 */
    version?: 'same' | 'fresh' | 'old';
    /** 這個版本號以前是不是發給過另一份內容。 */
    clash?: boolean;
    /** 事件點了誰的名。 */
    writer?: string | null;
}

interface System {
    module: QueueVersionModule;
    queue: SongResult[];
    kind: QueueKind;
    /** 上一次拿到版本號（讀、事件、replace）時的內容、陣列和版本號。 */
    read: null | { content: string; array: readonly SongResult[]; version: string };
    /** 發過的每個版本號，和它是為哪份內容發的。 */
    handedOut: Map<string, string>;
    /** 最近一次 replace：誰寫的、寫下的內容、之後宿主改沒改過歌或種類，以及它的記號是怎麼了結的。 */
    replace: null | { mod: Mod; content: string; version: string; touched: boolean; closed: null | 'taken' | 'dropped' };
    last: Last | null;
    /** 最近一次呼叫模組的動作（宿主自己改佇列不碰模組，不算）。 */
    trail: string | null;
}

interface Observed {
    content: string;
    /** 現在的陣列是不是上次拿版本號時的那一個。 */
    sameArray: boolean;
    /** 上次拿版本號時的內容。 */
    read: string | null;
    /** current：replace 之後還沒有發過別的版本號。 */
    replace: null | 'taken' | 'dropped' | { mod: Mod; content: string; touched: boolean; current: boolean };
    /**
     * 最近一次呼叫模組的是哪個動作。賬只記規格關心的事，模組裡藏著的狀態卻可能被一次“按規格什麼都不該變”的呼叫改掉；
     * 把它算進指紋，這樣的呼叫之後的狀態也會被展開一遍，而不是和呼叫之前併成同一個。
     */
    trail: string | null;
    /** 不可列舉，JSON.stringify 看不到。 */
    last?: Last | null;
}

/** 記下模組交出的一個版本號，歸類。 */
const note = (system: System, version: string): Pick<Last, 'version' | 'clash'> => {
    const content = contentOf(system.queue, system.kind);
    const known = system.handedOut.get(version);
    const result: Pick<Last, 'version' | 'clash'> = {
        version: system.read?.version === version ? 'same' : known === undefined ? 'fresh' : 'old',
        clash: known !== undefined && known !== content,
    };
    if (known === undefined) system.handedOut.set(version, content);
    system.read = { content, array: system.queue, version };
    return result;
};

/** 宿主自己改了歌或種類：還沒了結的 replace 記一筆“中間有人改過”。 */
const hostWrites = (system: System, queue: SongResult[], kind: QueueKind = system.kind) => {
    system.queue = queue;
    system.kind = kind;
    if (system.replace && !system.replace.closed) system.replace.touched = true;
    system.last = null;
};

const actions = (system: System): FormalAction<System>[] => {
    const { module } = system;
    const list: FormalAction<System>[] = [
        { label: 'read', run: () => { system.last = note(system, module.readFoliumQueueVersion(system.queue, system.kind)); } },
        {
            label: 'host copy',
            run: () => {
                system.queue = system.queue.map(entry => ({ ...entry }));
                system.last = null;
            },
        },
    ];
    const missing = UNIVERSE.find(entry => !system.queue.some(queued => queued.id === entry.id));
    if (missing) list.push({ label: 'host append', run: () => hostWrites(system, [...system.queue, missing]) });
    if (system.queue.length > 0) list.push({ label: 'host remove', run: () => hostWrites(system, system.queue.slice(1)) });
    if (system.queue.length > 1) {
        list.push({ label: 'host reorder', run: () => hostWrites(system, [system.queue[1], system.queue[0], ...system.queue.slice(2)]) });
    }
    list.push({ label: 'switch kind', run: () => hostWrites(system, system.queue, KINDS[(KINDS.indexOf(system.kind) + 1) % KINDS.length]) });

    for (const mod of MODS) {
        // 和 hostQueueReplace.ts 一樣：先記版本，再寫進 store；寫下的佇列總是普通佇列（私人 FM 隨之關掉）。
        const replaceWith = (next: SongResult[]) => {
            const version = module.recordFoliumQueueReplace(next, 'queue', mod);
            system.queue = next;
            system.kind = 'queue';
            system.last = note(system, version);
            system.replace = { mod, content: contentOf(next, 'queue'), version, touched: false, closed: null };
        };
        list.push({ label: `${mod} replace same`, run: () => replaceWith(system.queue.map(entry => ({ ...entry }))) });
        if (system.queue.length > 1) list.push({ label: `${mod} replace reversed`, run: () => replaceWith([...system.queue].reverse()) });
    }

    list.push({
        label: 'event',
        run: () => {
            const { version, writer } = module.takeFoliumQueueChange(system.queue, system.kind);
            system.last = { ...note(system, version), writer };
            if (system.replace && !system.replace.closed) system.replace.closed = 'taken';
        },
    });
    list.push({
        label: 'drop',
        run: () => {
            module.dropFoliumQueueWriter();
            if (system.replace && !system.replace.closed) system.replace.closed = 'dropped';
            system.last = null;
        },
    });
    return list.map(action => (action.label.startsWith('host') || action.label === 'switch kind' ? action : {
        label: action.label,
        run: (target) => {
            void action.run(target);
            target.trail = action.label;
        },
    }));
};

const observe = (system: System): Observed => {
    const { replace, read } = system;
    const observed: Observed = {
        content: contentOf(system.queue, system.kind),
        sameArray: read?.array === system.queue,
        read: read?.content ?? null,
        replace: replace && (replace.closed ?? {
            mod: replace.mod,
            content: replace.content,
            touched: replace.touched,
            current: replace.version === read?.version,
        }),
        trail: system.trail,
    };
    Object.defineProperty(observed, 'last', { value: system.last, enumerable: false });
    return observed;
};

const openReplace = (observed: Observed) => (observed.replace && typeof observed.replace === 'object' ? observed.replace : null);
const isReplace = (label: string) => label.includes(' replace ');

describe('formal: folium queue version', () => {
    it('follows the songs and the kind, never reuses a version, and names a writer only for its own untouched replacement', async () => {
        const result = await explore<System, Observed>({
            name: 'foliumQueueVersion',
            maxDepth: 30,
            maxStates: 60000,
            setup: async () => {
                vi.resetModules();
                const module = await import('@/mods/runtime/queue/queueVersion');
                return { module, queue: [UNIVERSE[0]], kind: 'queue', read: null, handedOut: new Map(), replace: null, last: null, trail: null };
            },
            actions,
            observe,
            invariants: {},
            transitions: {
                '歌和种类没变，版本号就不变；变了就一定换': (before, label, after) => {
                    if ((label !== 'read' && label !== 'event') || !after.last?.version) return null;
                    const unchanged = before.read !== null && before.read === before.content;
                    if (unchanged) return after.last.version === 'same' ? null : `内容还是 ${before.content}，${label} 却拿到另一个版本号`;
                    return after.last.version === 'same' ? `内容从 ${before.read ?? '（没读过）'} 变成 ${before.content}，${label} 拿到的还是原来的版本号` : null;
                },
                'replace 一定发新的版本号': (_before, label, after) => (
                    isReplace(label) && after.last?.version !== 'fresh' ? `${label} 拿到的版本号是${after.last?.version === 'same' ? '上一个' : '以前发过的'}` : null
                ),
                '一个版本号只属于一份内容，换掉之后不再发出来': (_before, label, after) => {
                    if (after.last?.clash) return `${label} 拿到的版本号以前发给过另一份内容`;
                    return after.last?.version === 'old' ? `${label} 拿到一个已经被换掉的旧版本号` : null;
                },
                '事件只给自己的、内容没被换掉的 replace 点名': (before, label, after) => {
                    if (label !== 'event' || !after.last?.writer) return null;
                    const replace = openReplace(before);
                    // 已經點過名、已經丟掉記號的兩種，歸下面兩條性質管。
                    if (!replace) return before.replace ? null : `点了 ${after.last.writer} 的名，可是没有人 replace 过`;
                    if (after.last.writer !== replace.mod) return `点了 ${after.last.writer} 的名，最近 replace 的是 ${replace.mod}`;
                    if (replace.content !== before.content) return `点了 ${replace.mod} 的名，可是它写的是 ${replace.content}，现在是 ${before.content}`;
                    return replace.current ? null : `点了 ${replace.mod} 的名，可是它写完之后已经发过别的版本号（有人读到过别的内容）`;
                },
                '一次 replace 最多点一次名': (before, label, after) => (
                    label === 'event' && after.last?.writer && before.replace === 'taken' ? `已经有事件用掉了记号，又点了 ${after.last.writer} 的名` : null
                ),
                '记号丢掉之后，到下一次 replace 之前不再点名': (before, label, after) => (
                    label === 'event' && after.last?.writer && before.replace === 'dropped' ? `记号已经丢掉，还是点了 ${after.last.writer} 的名` : null
                ),
                'replace 之后没人动过，紧接着的事件一定点它的名': (before, label, after) => {
                    const replace = label === 'event' ? openReplace(before) : null;
                    return replace && !replace.touched && after.last?.writer !== replace.mod ? `${replace.mod} 刚 replace 完，事件点的是 ${after.last?.writer ?? '没有人'}` : null;
                },
            },
        });
        // 狀態空間是有限的：深度內必須走完，否則上面的結論只對短序列成立。
        expect(result.exhausted).toBe(true);
        expect(result.states).toBeGreaterThan(1000);
    }, 60_000);
});
