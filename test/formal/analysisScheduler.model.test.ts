import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createScheduler, DEADLINE_HORIZON_MS, DEADLINE_MARGIN_MS, type FrameWatch, type Scheduler, type Urgency } from '../../src/services/analysis/scheduler';
import { explore, type FormalAction, type FormalModel } from './explorer';

// test/formal/analysisScheduler.model.test.ts
// 模型推理的排程器（src/services/analysis/scheduler.ts 的 createScheduler）的有界窮舉模型：交單元、跑完（有值、空、
// 失敗、run() 當場拋錯）、不要了、暫停與恢復、提高緊急程度、時間過去一秒、單元底下掉不掉幀、等幀的結果，這些動作的
// 所有交錯。時鐘、幀觀察和每個單元的 promise 都由模型掌握；每個動作做完都把計時器和微任務放乾淨，狀態停穩了才看。
// 要保證的是：同一時刻最多一個單元在跑；每個單元恰好交一次回答（它的值、它的錯，被丟掉時是 null），沒跑完不會先交；
// 暫停的不跑也不丟，不要了的不會被跑；交出去的單元沒有被排在它前面的壓著（順序照檔案頭的說明：期限近的按餘量，再按
// 緊急程度，後臺的等滿一秒算作螢幕上的，最後按先來後到）；讓幀檔位在 0..8，不為趕期限的單元起等幀；放著不管，
// 佇列一定清空、排程器不再忙（“一直忙”“一直在等幀”這類錯會破壞這一條）。
// 兩個範圍：第一個帶幀觀察，查讓幀、暫停、丟棄、失敗；第二個不帶幀觀察，查期限、變老和提高緊急程度的排序。
// 不變數只在第一次到達一個狀態時核對，所以它們看的東西都在觀察值裡（動作途中核對出的問題也記在裡面）。
// 沒有建模的：耗時的移動平均與 estimateFinish 的數值（只拿它讀讓幀檔位）、noteLoad、期限由遠變近的那一刻
// （期限只有“近”和“遠到不算”兩種）、watchFrames 自己。

/** scheduler.ts 裡沒有匯出的兩個常數，照抄；改了那邊這裡的性質會跟著報錯。 */
const BACKGROUND_AGE_MS = 1000;
const MAX_YIELD_FRAMES = 8;
const KIND = 'unit';
const URGENCY_RANK: Record<Urgency, number> = { transition: 0, onScreen: 1, background: 2 };
/** 遠到不算的期限：每步只走一秒，任何走得到的深度內都到不了 DEADLINE_HORIZON_MS 以內。 */
const FAR_MS = 1e12;

interface TaskSpec {
    label: string;
    urgency: Urgency;
    /** 交的時候期限在多少毫秒以後；不寫就是沒有期限。 */
    deadlineIn?: number;
    pausable?: boolean;
    droppable?: boolean;
    /** 可以交一個 run() 當場拋錯的單元。 */
    mayThrow?: boolean;
    raisable?: boolean;
}

type FramesSeen = 'dropped' | 'kept' | 'none';
interface Finish { label: string; how: 'value' | 'null' | 'reject'; frames: FramesSeen }

interface Universe {
    tasks: TaskSpec[];
    frames: boolean;
    finishes: Finish[];
}

type Outcome = { how: 'value'; value: unknown } | { how: 'error'; error: unknown };

interface Unit {
    spec: TaskSpec;
    urgency: Urgency;
    deadline?: number;
    queuedAt: number;
    arrival: number;
    wanted: boolean;
    paused: boolean;
    throws: boolean;
    phase: 'queued' | 'running' | 'finished';
    /** run() 以什麼結束。 */
    outcome: Outcome | null;
    /** submit 的 promise 交回了什麼。 */
    settled: Outcome | null;
    /** 排著隊的時候，為下一次交付等過幀。 */
    sawWait: boolean;
    finish: { resolve: (value: unknown) => void; reject: (error: unknown) => void } | null;
}

type Property = '互斥' | '回答' | '暂停与丢弃' | '顺序' | '让帧' | '期限近的等了帧';

interface System {
    universe: Universe;
    /** 連“期限近的單元陪著等了幀”也算問題（單獨的一條用例）。 */
    strictDeadline: boolean;
    scheduler: Scheduler;
    clock: { t: number };
    units: Unit[];
    /** 每個任務還沒交回答的那個單元。 */
    open: Map<string, Unit>;
    /** onUnit 報的：有單元在跑。 */
    active: boolean;
    /** frames.begin() 到 end() 之間。 */
    watching: boolean;
    /** 下一次 frames.end() 的回答，用一次就回到 kept。 */
    endResult: FramesSeen;
    wait: { count: number; resolve: (result: { drawn: boolean; over: number }) => void } | null;
    waitUnused: boolean;
    problems: Array<{ property: Property; detail: string }>;
}

interface ObservedTask {
    /** finished：run() 結束了，回答還沒交回來（停穩之後不該看到）。 */
    phase: Unit['phase'];
    wanted: boolean;
    paused: boolean;
    throws: boolean;
    urgency: Urgency;
    /** 等滿一秒沒有；只在它影響排序時才看。 */
    aged: boolean | null;
    /** 在排著隊的單元裡第幾個到的。 */
    arrival: number;
    /** 照檔案頭的順序排第幾（不看暫停和不要）。 */
    rank: number;
}

interface Observed {
    tasks: Record<string, ObservedTask | null>;
    active: boolean;
    /** frames.begin() 到 end() 之間。 */
    watching: boolean;
    /** 排程器自己說排著幾個。 */
    queued: number;
    yieldFrames: number;
    /** 正在等的幀數，沒在等是 null。 */
    wait: number | null;
    /**
     * 上一次等幀結束後還沒有單元交出去（等的那個被丟掉或暫停了）。排程器裡對應的記號從外面讀不到，由模型記著：
     * 少了它，這個狀態會和“沒等過”的狀態算成同一個，之後交進來的單元是不是自己再等一次就沒人查了。
     */
    waitUnused: boolean;
    /**
     * 動作途中（run()、frames.wait()、回答交回來的那一刻）核對出的問題。放進觀察值裡，是為了出了問題的狀態不會被
     * 當成一個見過的狀態跳過去；沒出問題時是空的。
     */
    problems: string[];
}

const aged = (unit: Unit, system: System) => system.clock.t - unit.queuedAt >= BACKGROUND_AGE_MS;
const slackOf = (unit: Unit, system: System) => (
    unit.deadline === undefined ? Infinity : unit.deadline - (system.clock.t + system.scheduler.unitMs(KIND))
);
const pressing = (unit: Unit, system: System) => slackOf(unit, system) < DEADLINE_HORIZON_MS;
const near = (unit: Unit, system: System) => slackOf(unit, system) < DEADLINE_MARGIN_MS;
const rankOf = (unit: Unit, system: System) => (
    unit.urgency === 'background' && aged(unit, system) ? URGENCY_RANK.onScreen : URGENCY_RANK[unit.urgency]
);
/** 檔案頭說的順序：負數是 a 先。期限近的在前、按餘量；再按緊急程度（後臺等滿一秒算螢幕上的）；最後先來後到。 */
const byPriority = (system: System) => (a: Unit, b: Unit) => {
    const pressingA = pressing(a, system);
    const pressingB = pressing(b, system);
    if (pressingA !== pressingB) return pressingA ? -1 : 1;
    if (pressingA && slackOf(a, system) !== slackOf(b, system)) return slackOf(a, system) - slackOf(b, system);
    return rankOf(a, system) - rankOf(b, system) || a.arrival - b.arrival;
};

const queuedUnits = (system: System) => system.units.filter(unit => unit.phase === 'queued' && unit.settled === null);
const runningUnit = (system: System) => system.units.find(unit => unit.phase === 'running');
const candidates = (system: System) => queuedUnits(system).filter(unit => unit.wanted && !unit.paused).sort(byPriority(system));
/** 讓幀檔位：estimateFinish 裡每個單元多算的那幾幀（幀長在這裡是 1 毫秒）。 */
const yieldOf = (system: System) => Math.round(
    system.scheduler.estimateFinish('probe', 2, 'background') - system.scheduler.estimateFinish('probe', 1, 'background') - system.scheduler.unitMs('probe'),
);

const SEEN: Record<FramesSeen, { worst: number; refresh: number; over: number } | null> = {
    dropped: { worst: 40, refresh: 16, over: 2 },
    kept: { worst: 16, refresh: 16, over: 0 },
    none: null,
};

const createSystem = (universe: Universe, strictDeadline: boolean): System => {
    const system: System = {
        universe, strictDeadline, scheduler: null as unknown as Scheduler, clock: { t: 0 }, units: [], open: new Map(),
        active: false, watching: false, endResult: 'kept', wait: null, waitUnused: false, problems: [],
    };
    const report = (property: Property, detail: string) => { system.problems.push({ property, detail }); };
    const frames: FrameWatch = {
        begin() {
            if (system.watching) report('互斥', 'frames.begin() 连着叫了两次');
            system.watching = true;
        },
        end() {
            if (!system.watching) report('互斥', 'frames.end() 没有对应的 begin()');
            system.watching = false;
            const seen = SEEN[system.endResult];
            system.endResult = 'kept';
            return seen;
        },
        wait(count) {
            if (runningUnit(system) || system.wait) report('互斥', '有单元在跑或已经在等帧时又起了一次等帧');
            const level = yieldOf(system);
            if (count !== level || count < 1 || count > MAX_YIELD_FRAMES) report('让帧', `等 ${count} 帧，档位是 ${level}`);
            const [best] = candidates(system);
            if (!best) report('让帧', '没有可交的单元却在等帧');
            else if (near(best, system)) report('让帧', `为期限近的 ${best.spec.label} 起了等帧`);
            for (const unit of queuedUnits(system)) unit.sawWait = true;
            return new Promise((resolve) => {
                system.wait = { count, resolve: (result) => { system.wait = null; system.waitUnused = true; resolve(result); } };
            });
        },
        frameMs: () => 1,
    };
    system.scheduler = createScheduler({
        now: () => system.clock.t,
        frames: universe.frames ? frames : null,
        log: () => {},
        onUnit: (active) => {
            if (active === system.active) report('互斥', `onUnit(${active}) 连着报了两次`);
            system.active = active;
        },
    });
    return system;
};

const submit = (system: System, spec: TaskSpec, throws: boolean) => {
    const report = (property: Property, detail: string) => { system.problems.push({ property, detail }); };
    const unit: Unit = {
        spec, urgency: spec.urgency, deadline: spec.deadlineIn === undefined ? undefined : system.clock.t + spec.deadlineIn,
        queuedAt: system.clock.t, arrival: system.units.length, wanted: true, paused: false, throws,
        phase: 'queued', outcome: null, settled: null, sawWait: system.wait !== null, finish: null,
    };
    system.units.push(unit);
    system.open.set(spec.label, unit);
    const settle = (answer: Outcome) => {
        if (unit.settled) report('回答', `${spec.label} 交了两次回答`);
        if (unit.phase === 'queued') {
            if (answer.how !== 'value' || answer.value !== null) report('回答', `${spec.label} 没跑就交了不是 null 的回答`);
            else if (unit.wanted) report('回答', `${spec.label} 还要着就被丢掉了`);
        } else if (unit.phase === 'running') {
            report('回答', `${spec.label} 没跑完就交了回答`);
        } else if (unit.outcome?.how !== answer.how
            || (answer.how === 'value' ? answer.value !== (unit.outcome as { value: unknown }).value : answer.error !== (unit.outcome as { error: unknown }).error)) {
            report('回答', `${spec.label} 交回的不是它 run() 的结果`);
        }
        unit.settled = answer;
        if (system.open.get(spec.label) === unit) system.open.delete(spec.label);
    };
    void system.scheduler.submit({
        kind: KIND,
        key: spec.label,
        urgency: spec.urgency,
        deadline: unit.deadline,
        stillWanted: () => unit.wanted,
        paused: () => unit.paused,
        run: () => {
            if (unit.phase !== 'queued' || unit.settled) report('回答', `${spec.label} 的 run() 被多叫了一次`);
            if (runningUnit(system)) report('互斥', `${runningUnit(system)!.spec.label} 还在跑就交出了 ${spec.label}`);
            if (system.wait) report('互斥', `还在等帧就交出了 ${spec.label}`);
            if (unit.paused) report('暂停与丢弃', `${spec.label} 暂停着被跑了`);
            if (!unit.wanted) report('暂停与丢弃', `${spec.label} 不要了还被跑了`);
            const [best] = candidates(system);
            if (best && best !== unit && byPriority(system)(best, unit) < 0) report('顺序', `交出了 ${spec.label}，${best.spec.label} 排在它前面`);
            if (yieldOf(system) > 0 && !near(unit, system) && !unit.sawWait) report('让帧', `档位 ${yieldOf(system)}，${spec.label} 没等帧就交出去了`);
            if (near(unit, system) && unit.sawWait) report('期限近的等了帧', `${spec.label} 的期限不到 ${DEADLINE_MARGIN_MS} 毫秒，交出去之前陪着等了帧`);
            // 等過的幀只算給這一次交付：剩下的單元輪到時要自己再等。
            for (const other of queuedUnits(system)) other.sawWait = false;
            system.waitUnused = false;
            unit.phase = 'running';
            if (unit.throws) {
                const error = new Error(`${spec.label} throws`);
                unit.phase = 'finished';
                unit.outcome = { how: 'error', error };
                throw error;
            }
            return new Promise<unknown>((resolve, reject) => { unit.finish = { resolve, reject }; });
        },
    }).then(value => settle({ how: 'value', value }), error => settle({ how: 'error', error }));
};

const finishRunning = (system: System, { how, frames }: Pick<Finish, 'how' | 'frames'>) => {
    const unit = runningUnit(system);
    if (!unit?.finish) return;
    system.endResult = frames;
    unit.phase = 'finished';
    if (how === 'reject') {
        const error = new Error(`${unit.spec.label} failed`);
        unit.outcome = { how: 'error', error };
        unit.finish.reject(error);
    } else {
        const value = how === 'value' ? { from: unit.spec.label } : null;
        unit.outcome = { how: 'value', value };
        unit.finish.resolve(value);
    }
};

/** 把計時器和微任務放乾淨：排程器跑完一個單元后用 setTimeout(…, 0) 找下一個。 */
const quiesce = async () => {
    for (;;) {
        for (let tick = 0; tick < 12; tick += 1) await Promise.resolve();
        if (vi.getTimerCount() === 0) return;
        vi.runAllTimers();
    }
};

const actions = (system: System): FormalAction<System>[] => {
    const list: Array<{ label: string; run: () => void }> = [];
    for (const spec of system.universe.tasks) {
        const unit = system.open.get(spec.label);
        if (!unit) {
            list.push({ label: `交 ${spec.label}`, run: () => submit(system, spec, false) });
            if (spec.mayThrow) list.push({ label: `交 ${spec.label}（run 当场抛错）`, run: () => submit(system, spec, true) });
        } else if (unit.phase === 'queued') {
            if (spec.droppable && unit.wanted) list.push({ label: `不要 ${spec.label} 了`, run: () => { unit.wanted = false; } });
            if (spec.pausable) {
                list.push(unit.paused
                    ? { label: `恢复 ${spec.label}`, run: () => { unit.paused = false; system.scheduler.wake(); } }
                    : { label: `暂停 ${spec.label}`, run: () => { unit.paused = true; } });
            }
            if (spec.raisable && unit.urgency === 'background') {
                list.push({ label: `把 ${spec.label} 提到屏幕上的`, run: () => { system.scheduler.raise(spec.label, 'onScreen'); unit.urgency = 'onScreen'; } });
            }
        } else if (unit.phase === 'running') {
            for (const finish of system.universe.finishes) list.push({ label: `${spec.label} ${finish.label}`, run: () => finishRunning(system, finish) });
        }
    }
    const { wait } = system;
    if (wait) {
        list.push(
            { label: '等的帧来了', run: () => wait.resolve({ drawn: true, over: 0 }) },
            { label: '等的帧来了，其间也掉帧', run: () => wait.resolve({ drawn: true, over: 1 }) },
            { label: '等的帧没有来', run: () => wait.resolve({ drawn: false, over: 0 }) },
        );
    }
    list.push({ label: '过一秒', run: () => { system.clock.t += BACKGROUND_AGE_MS; } });
    return list.map(({ label, run }) => ({ label, run: async () => { run(); await quiesce(); } }));
};

const observe = (system: System): Observed => {
    const queued = queuedUnits(system);
    const byArrival = [...queued].sort((a, b) => a.arrival - b.arrival);
    const byRank = [...queued].sort(byPriority(system));
    const deadlines = system.universe.tasks.filter(spec => spec.deadlineIn !== undefined).length;
    const tasks: Observed['tasks'] = {};
    for (const spec of system.universe.tasks) {
        const unit = system.open.get(spec.label);
        tasks[spec.label] = unit ? {
            phase: unit.phase,
            wanted: unit.wanted,
            paused: unit.paused,
            throws: unit.throws,
            urgency: unit.urgency,
            aged: unit.phase === 'queued' && (unit.urgency === 'background' || (unit.deadline !== undefined && deadlines > 1)) ? aged(unit, system) : null,
            arrival: byArrival.indexOf(unit),
            rank: byRank.indexOf(unit),
        } : null;
    }
    const yieldFrames = yieldOf(system);
    reached.yields.add(yieldFrames);
    if (system.wait) reached.waits.add(system.wait.count);
    const problems = system.problems.filter(problem => system.strictDeadline || problem.property !== '期限近的等了帧').map(problem => problem.detail);
    return {
        tasks, active: system.active, watching: system.watching, queued: system.scheduler.queued(), yieldFrames,
        wait: system.wait?.count ?? null, waitUnused: system.waitUnused, problems,
    };
};

/** 走到過的讓幀檔位和等幀幀數，用來確認模型沒有空轉。 */
const reached = { yields: new Set<number>(), waits: new Set<number>() };

const reported = (system: System, property: Property) => system.problems.find(problem => problem.property === property)?.detail ?? null;

const model = (name: string, universe: Universe, maxDepth: number, strictDeadline = false): FormalModel<System, Observed> => ({
    name,
    maxDepth,
    setup: () => createSystem(universe, strictDeadline),
    teardown: () => { vi.clearAllTimers(); },
    actions,
    observe,
    invariants: {
        '同一时刻最多一个单元在跑': ({ active, watching }, system) => {
            const running = system.units.filter(unit => unit.phase === 'running').length;
            if (running > 1) return `${running} 个单元同时在跑`;
            if (active !== (running === 1) || watching !== (running === 1 && universe.frames)) return `在跑 ${running} 个，onUnit 报 ${active}，帧观察 ${watching}`;
            if (running === 1 && system.wait) return '有单元在跑，同时还在等帧';
            return reported(system, '互斥');
        },
        '每个单元恰好交一次回答：它的值、它的错，丢掉时是 null；没跑完不先交': (_, system) => {
            const silent = system.units.find(unit => unit.phase === 'finished' && !unit.settled);
            return silent ? `${silent.spec.label} 跑完了，回答没有交回来` : reported(system, '回答');
        },
        '暂停的不跑也不丢，不要了的不会被跑': ({ queued }, system) => (
            queued !== queuedUnits(system).length
                ? `调度器说排着 ${queued} 个，交进去还没动的有 ${queuedUnits(system).length} 个`
                : reported(system, '暂停与丢弃')
        ),
        '交出去的单元没有被排在它前面的压着': (_, system) => reported(system, '顺序'),
        '让帧档位在 0..8，不为期限近的单元起等帧，有档位时不赶的单元等过帧才交出去': ({ yieldFrames, wait }, system) => {
            if (!Number.isInteger(yieldFrames) || yieldFrames < 0 || yieldFrames > MAX_YIELD_FRAMES) return `档位 ${yieldFrames}`;
            if (!universe.frames && (yieldFrames !== 0 || wait !== null)) return '没有帧观察却在让帧';
            return reported(system, '让帧');
        },
        '没在跑也没在等帧时，队列里只剩暂停的': ({ wait }, system) => {
            if (runningUnit(system) || wait !== null) return null;
            const left = queuedUnits(system).find(unit => !unit.paused);
            return left ? `${left.spec.label} 没暂停，却没人来取` : null;
        },
        ...(strictDeadline ? { '期限近的单元不陪着等帧': (_: Observed, system: System) => reported(system, '期限近的等了帧') } : {}),
    },
    eventually: {
        '跑着的都跑完、帧都等到、暂停的都恢复之后，队列清空、不再忙': {
            drive: async (system) => {
                for (let step = 0; step < 50; step += 1) {
                    const paused = queuedUnits(system).filter(unit => unit.paused);
                    if (runningUnit(system)) finishRunning(system, { how: 'value', frames: 'kept' });
                    else if (system.wait) system.wait.resolve({ drawn: true, over: 0 });
                    else if (paused.length > 0) {
                        for (const unit of paused) unit.paused = false;
                        system.scheduler.wake();
                    } else return;
                    await quiesce();
                }
            },
            holds: ({ active, wait }, system) => {
                const unanswered = system.units.find(unit => !unit.settled);
                if (unanswered) return `${unanswered.spec.label} 一直没有回答`;
                return system.scheduler.queued() || active || wait !== null || runningUnit(system) ? `排着 ${system.scheduler.queued()} 个，忙 ${active}，等帧 ${wait}` : null;
            },
        },
    },
});

/** 帶幀觀察：一個趕期限的、一個螢幕上的（可以當場拋錯）、一個後臺的（可以暫停、不要、變老）。 */
const YIELDING: Universe = {
    frames: true,
    tasks: [
        { label: 'D', urgency: 'transition', deadlineIn: 1000 },
        { label: 'S', urgency: 'onScreen', mayThrow: true },
        { label: 'B', urgency: 'background', pausable: true, droppable: true },
    ],
    finishes: [
        { label: '跑完，底下掉了帧', how: 'value', frames: 'dropped' },
        { label: '跑完，没掉帧', how: 'value', frames: 'kept' },
        { label: '答空，底下没画帧', how: 'null', frames: 'none' },
        { label: '失败，底下掉了帧', how: 'reject', frames: 'dropped' },
    ],
};

/** 不帶幀觀察，只看排序：兩個期限近的（餘量誰小看交的先後）、一個期限遠到不算的後臺、一個螢幕上的。 */
const ORDERING: Universe = {
    frames: false,
    tasks: [
        { label: 'A', urgency: 'transition', deadlineIn: 1000 },
        { label: 'C', urgency: 'background', deadlineIn: 500 },
        { label: 'F', urgency: 'background', deadlineIn: FAR_MS, raisable: true },
        { label: 'S', urgency: 'onScreen' },
    ],
    finishes: [{ label: '跑完', how: 'value', frames: 'kept' }],
};

describe('formal: analysis scheduler', () => {
    beforeAll(() => { vi.useFakeTimers(); });
    afterAll(() => { vi.useRealTimers(); });

    it('runs one unit at a time, answers each once, keeps paused units, yields within bounds and never stays busy', async () => {
        const result = await explore(model('analysisScheduler（让帧、暂停、丢弃、失败）', YIELDING, 40));
        // 狀態空間是有限的（檔位只有 0、1、2、4、8，每個任務最多一個單元在裡面）：深度內必須走完。
        expect(result.exhausted).toBe(true);
        expect(result.states).toBeGreaterThan(500);
        // 每個檔位都走到過，每種幀數都等過。
        expect([...reached.yields].sort((a, b) => a - b)).toEqual([0, 1, 2, 4, 8]);
        expect([...reached.waits].sort((a, b) => a - b)).toEqual([1, 2, 4, 8]);
    });

    it('hands out units in the documented order: pressing deadlines by slack, then urgency with aged background, then arrival', async () => {
        const result = await explore(model('analysisScheduler（排序）', ORDERING, 40));
        expect(result.exhausted).toBe(true);
        expect(result.states).toBeGreaterThan(100);
    });

    // 期限近的單元不會為它自己開始一次等幀，但等幀已經開始之後才交進來的要等完這一次（scheduler.test.ts 的
    // 'takes a unit submitted during a wait after it' 定的）：這條性質成立的範圍就到這裡，更嚴的那條不成立。
    it('a unit whose deadline is under the margin can still sit through a wait that started before it came', async () => {
        const error = await explore(model('analysisScheduler（期限近的不等帧）', YIELDING, 8, true)).then(() => null, (thrown: unknown) => thrown);
        expect(String(error)).toContain('期限近的单元不陪着等帧');
    });
});
