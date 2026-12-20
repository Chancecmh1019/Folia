// test/formal/explorer.ts
// 有界窮舉檢查器：把一個模組的真實程式碼當成狀態機，按動作表窮舉到給定深度內所有能走到的狀態，逐個核對不變數。
// 和單測的區別：單測走作者想到的幾條順序，這裡走全部順序（含作者沒想到的交錯），出錯時給出最短的那條動作序列。
//
// 被檢查的模組多半把狀態藏在閉包和模組變數裡，克隆不了，所以每條路徑都從頭重放：setup() 建一份新的，再把路徑上的
// 動作依次做一遍。observe() 給出的觀察值相同的兩個狀態當成同一個狀態，只展開一次；按廣度優先走，第一次到達時路徑最短，
// 所以在深度上限內不會漏狀態。觀察值要包含所有影響後續行為的東西（漏了會少查），又不能包含只增不減的計數（多了查不完）。
// 模組把狀態藏起來、觀察值只能靠模型自己記賬時，一次“按說什麼都不該變”的呼叫若改壞了藏著的狀態，會被並回呼叫前的
// 狀態而不展開：這種模型在觀察值裡再記上最近一次呼叫的動作名（見 syncCoordinator 的模型）。
//
// 怎麼寫一個模型、哪些模組必須有模型，見 docs/repository-layout.md 的“形式化檢查”和 dev/dedicatus/formalModels.mjs。

export interface FormalAction<S> {
    /** 動作的名字。同一個狀態下不能重名；重放時按名字找回這個動作。 */
    label: string;
    run: (system: S) => void | Promise<void>;
}

export interface FormalModel<S, O> {
    name: string;
    /** 建一份全新的被檢查物件。每條路徑重放前呼叫一次，模組級狀態要在這裡清掉（vi.resetModules 後重新 import）。 */
    setup: () => S | Promise<S>;
    teardown?: (system: S) => void | Promise<void>;
    /** 當前狀態下能做的動作。順序和名字必須只取決於狀態。 */
    actions: (system: S) => FormalAction<S>[];
    /** 能決定後續行為的觀察值，必須能 JSON.stringify。 */
    observe: (system: S) => O;
    /** 每個到達的狀態都要成立。返回一句話說明哪裡不對，成立時返回 null。 */
    invariants: Record<string, (observed: O, system: S) => string | null>;
    /** 每一步都要成立：做動作之前和之後的觀察值。 */
    transitions?: Record<string, (before: O, label: string, after: O) => string | null>;
    /**
     * 活性：從每個到達的狀態出發，不再有外部動作、只讓它自己跑完（drive：放完計時器、等完掛起的 promise），
     * 最後必須停在 holds 認可的狀態。用來抓“卡住不動”“永遠忙”這一類。
     */
    eventually?: Record<string, { drive: (system: S) => void | Promise<void>; holds: (observed: O, system: S) => string | null }>;
    /** 路徑最長多少步。 */
    maxDepth: number;
    /** 狀態數上限，超過就報錯：多半是觀察值裡混進了只增不減的東西。預設 20000。 */
    maxStates?: number;
}

export interface FormalResult {
    states: number;
    transitions: number;
    /** 深度上限內是不是已經沒有新狀態了（true 時結論對任意長的序列都成立）。 */
    exhausted: boolean;
}

export class FormalViolation extends Error {
    constructor(model: string, property: string, detail: string, public readonly trace: string[], observed: unknown) {
        super(`[formal] ${model}：${property} 不成立：${detail}\n  动作序列：${trace.length ? trace.join(' → ') : '（初始状态）'}\n  观察值：${JSON.stringify(observed)}`);
        this.name = 'FormalViolation';
    }
}

/** 窮舉模型在 maxDepth 步以內能到達的所有狀態；有性質不成立就拋 FormalViolation，帶上最短的動作序列。 */
export const explore = async <S, O>(model: FormalModel<S, O>): Promise<FormalResult> => {
    const maxStates = model.maxStates ?? 20000;
    const seen = new Set<string>();
    let transitions = 0;
    let exhausted = true;
    let frontier: string[][] = [[]];

    /** 重放一條路徑，交回最後一步之前和之後的觀察值，以及停在那裡的物件。 */
    const replay = async (path: string[]) => {
        const system = await model.setup();
        let before = model.observe(system);
        let after = before;
        try {
            for (const label of path) {
                const action = model.actions(system).find(candidate => candidate.label === label);
                if (!action) throw new Error(`[formal] ${model.name}：重放时找不到动作「${label}」，actions() 不是只由状态决定的（路径 ${path.join(' → ')}）`);
                before = after;
                await action.run(system);
                after = model.observe(system);
            }
        } catch (error) {
            await model.teardown?.(system);
            throw error;
        }
        return { system, before, after };
    };

    for (let depth = 0; depth <= model.maxDepth && frontier.length > 0; depth += 1) {
        const next: string[][] = [];
        for (const path of frontier) {
            const { system, before, after } = await replay(path);
            try {
                if (path.length > 0) {
                    transitions += 1;
                    for (const [name, check] of Object.entries(model.transitions ?? {})) {
                        const problem = check(before, path[path.length - 1], after);
                        if (problem) throw new FormalViolation(model.name, name, problem, path, after);
                    }
                }
                const fingerprint = JSON.stringify(after);
                if (seen.has(fingerprint)) continue;
                seen.add(fingerprint);
                if (seen.size > maxStates) {
                    throw new Error(`[formal] ${model.name}：状态数超过 ${maxStates}，检查 observe() 里有没有只增不减的值`);
                }
                for (const [name, check] of Object.entries(model.invariants)) {
                    const problem = check(after, system);
                    if (problem) throw new FormalViolation(model.name, name, problem, path, after);
                }
                const labels = model.actions(system).map(action => action.label);
                if (new Set(labels).size !== labels.length) {
                    throw new Error(`[formal] ${model.name}：同一个状态下动作重名：${labels.join('、')}`);
                }
                if (depth < model.maxDepth) next.push(...labels.map(label => [...path, label]));
                else if (labels.length > 0) exhausted = false;
            } finally {
                await model.teardown?.(system);
            }
            // 活性另起一份重放：drive 會把物件推走，不能和上面展開用的那份混用。
            for (const [name, { drive, holds }] of Object.entries(model.eventually ?? {})) {
                const fresh = await replay(path);
                try {
                    await drive(fresh.system);
                    const settled = model.observe(fresh.system);
                    const problem = holds(settled, fresh.system);
                    if (problem) throw new FormalViolation(model.name, name, problem, [...path, '（自己跑完）'], settled);
                } finally {
                    await model.teardown?.(fresh.system);
                }
            }
        }
        frontier = next;
    }
    // 最後一層出現過還能繼續做動作的新狀態，就是沒走完；最後一層全是見過的狀態（或迴圈提前結束）才算窮盡。
    return { states: seen.size, transitions, exhausted };
};
