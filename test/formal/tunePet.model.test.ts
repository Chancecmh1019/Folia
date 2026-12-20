import { describe, expect, it } from 'vitest';
import { allows, cooldownOf, createPet, type Doing, EDGE, type PetInput, TRICK_IDS, type TrickId, TRICKS, weightOf } from '../../src/components/visualizer/tune/pet';
import { explore, type FormalAction, type FormalModel } from './explorer';

// test/formal/tunePet.model.test.ts
// 調諧小角色的「桌寵」小動作排程（src/components/visualizer/tune/pet.ts）的有界窮舉模型。動作是一段場景時間：在站著的
// 停留點閒著、音樂的動作開始（跳、揮手）、唱一句帶關鍵字「雨」或「雪」的、音樂忙著時唱一句帶「雨」的、唱一句不帶的、走路、喝茶、坐著（腳不能用）、
// 只剩幾秒的停留點、暫停、拖進度、平緩主題、靜態模式、閒一長段，
// 按場景幀一幀幀餵給真實的 createPet，走遍深度 4 以內的所有先後。
// 觀察值是走過的動作序列（冷卻、隨機數藏在閉包裡），每條序列從頭重放、逐幀核對。要保證的是：
//   - 同一時刻最多一個小動作；它要的身體在這個停留點允許，不然就在收尾的那一小段裡（EDGE）；
//   - 平緩主題下只有標了可保留的，不然在收尾；靜態模式下什麼都沒有；
//   - 音樂的動作進行中不開始新的小動作，正在做的在 EDGE 內收掉；
//   - 小動作不超過自己的長度，開始時長度放得進停留點剩下的時間；閒置的小動作不在冷卻裡、不是最近三個之一；
//   - 關鍵字的道具一行最多一次，兩次之間至少 25 s，同一個至少 90 s；
//   - 放著不管：站著的停留點上什麼都沒發生時，20 s 內會做點什麼；平緩主題的飛機上（只有三個小動作可做）150 s 裡至少做五個。
// 深度 4 夠用：每條規則涉及的最多是「上一個小動作 + 這一段」或「兩句關鍵字 + 中間一段」，冷卻和 90 s 間隔另由活性
// 那兩段長時間的驅動走到。
// 變異檢查：去掉最近三個不重複、去掉冷卻、音樂忙時照樣開始、忙時不收尾、關鍵字不設間隔、同一關鍵字不設間隔、
// 關鍵字等過了自己那一行、不檢查停留點、平緩主題不篩、長度不按停留點剩下的時間裁、平緩飛機上只剩最近三個時不放寬、靜態模式不記冷卻，模型都報錯。
// allows 本身是規格（模型拿它判斷），改它不算變異。

const FPS = 30;
type Piece = { label: string; seconds: number; input: Partial<PetInput>; line?: string; seek?: boolean };
const PIECES: Piece[] = [
    { label: 'free', seconds: 3, input: {} },
    { label: 'busy', seconds: 2, input: { busy: true } },
    { label: 'rain line', seconds: 3, input: {}, line: 'rain on the window' },
    { label: 'snow line', seconds: 3, input: {}, line: 'snow in the hills' },
    { label: 'rain line, busy', seconds: 2, input: { busy: true }, line: 'rain again' },
    { label: 'plain line', seconds: 3, input: {}, line: 'la la la' },
    { label: 'walk', seconds: 2, input: { act: 'walk', left: 2 } },
    { label: 'tea', seconds: 3, input: { act: 'tea', left: 6 } },
    { label: 'calm', seconds: 3, input: { calm: true } },
    { label: 'still', seconds: 1, input: { still: true } },
    { label: 'sitting', seconds: 3, input: { standing: false } },
    { label: 'short stop', seconds: 3, input: { left: 4 } },
    { label: 'paused', seconds: 2, input: { dt: 0 } },
    { label: 'seek', seconds: 1, input: {}, seek: true },
    { label: 'long wait', seconds: 14, input: {} },
];

interface System {
    pet: ReturnType<typeof createPet>;
    t: number;
    line: number;
    last: Doing | null;
    started: { id: TrickId; t: number; keyword: boolean }[];
    ended: Map<TrickId, number>;
    trace: string[];
    broken: string | null;
}

function play(system: System, piece: Piece) {
    const lineIndex = piece.line ? ++system.line : -1;
    if (piece.seek) system.pet.seek();
    for (let k = 0; k < piece.seconds * FPS; k++) {
        const input: PetInput = {
            dt: 1 / FPS, act: 'look', left: 1e9, standing: true, busy: false, calm: false, still: false,
            character: 'claude', line: piece.line ? { index: lineIndex, text: piece.line } : null, ...piece.input,
        };
        // A short stop runs down as it is played.
        if (piece.input.left !== undefined) input.left = piece.input.left - k / FPS;
        system.t += input.dt;
        const doing = system.pet.step(input);
        check(system, input, doing, piece);
        if (system.broken) return;
    }
}

function check(system: System, input: PetInput, doing: Doing | null, piece: Piece) {
    const fail = (why: string) => {
        system.broken ??= `${why}（${system.t.toFixed(2)} s，${piece.label}）`;
    };
    const last = system.last;
    if (last && (!doing || doing.age < last.age)) system.ended.set(last.id, system.t);
    const fresh = doing && (!last || doing.age < last.age || doing.id !== last.id);
    system.last = doing;
    if (input.still && doing) fail('静态模式下还在做小动作');
    if (!doing) return;
    const def = TRICKS[doing.id];
    const leaving = doing.length - doing.age <= EDGE + 1e-6;
    if (doing.age > doing.length + 1e-6) fail(`${doing.id} 超过了自己的长度`);
    if (fresh && doing.length > input.left - EDGE + 1e-6) fail(`${doing.id} 放不进这个停留点剩下的时间`);
    if (!allows(def.need, input) && !leaving) fail(`${doing.id} 在 ${input.act} 上不允许却没在收尾`);
    if (input.calm && !def.calm && !leaving) fail(`平缓主题下 ${doing.id} 没在收尾`);
    if (input.busy && !leaving) fail(`音乐的动作进行中 ${doing.id} 没在收尾`);
    if (!fresh) return;
    if (input.busy) fail(`音乐的动作进行中开始了 ${doing.id}`);
    if (doing.keyword) {
        const keywords = system.started.filter(s => s.keyword);
        const previous = keywords[keywords.length - 1];
        if (previous && system.t - previous.t < 25 - 1e-6) fail(`两次关键字道具只隔了 ${(system.t - previous.t).toFixed(1)} s`);
        const same = keywords.filter(s => s.id === doing.id).pop();
        if (same && system.t - same.t < 90 - 1e-6) fail(`同一个关键字道具只隔了 ${(system.t - same.t).toFixed(1)} s`);
        if (!piece.line) fail(`没有唱着的那一行时开始了关键字道具 ${doing.id}`);
    } else {
        // The last three different doings, the latest last.
        const recent = [...new Set(system.started.map(s => s.id).reverse())].slice(0, 3).reverse();
        // Not one of them while anything else would do; never the latest.
        const usable = TRICK_IDS.filter(id => id !== doing.id && !recent.includes(id) && idleFits(system, id, input));
        if (recent.includes(doing.id) && (usable.length > 0 || recent[recent.length - 1] === doing.id)) fail(`${doing.id} 是最近三个之一`);
        const ended = system.ended.get(doing.id);
        if (ended !== undefined && system.t - ended < cooldownOf(doing.id, input.character) - 1e-6) fail(`${doing.id} 还在冷却里`);
    }
    system.started.push({ id: doing.id, t: system.t, keyword: doing.keyword });
}

/** Whether an idle doing could start now, by the table: the stop, the theme, the weight, the cool-down, the time left. */
function idleFits(system: System, id: TrickId, input: PetInput) {
    const def = TRICKS[id];
    const ended = system.ended.get(id);
    return allows(def.need, input) && (!input.calm || def.calm === true) && weightOf(id, input.character) > 0
        && (ended === undefined || system.t - ended >= cooldownOf(id, input.character))
        && input.left > def.seconds[0] * (input.calm ? 1.5 : 1) + EDGE;
}

const model: FormalModel<System, { trace: string[]; broken: string | null }> = {
    name: 'tunePet',
    setup: () => ({ pet: createPet(3), t: 0, line: 0, last: null, started: [], ended: new Map(), trace: [], broken: null }),
    actions: () => PIECES.map((piece): FormalAction<System> => ({
        label: piece.label,
        run: system => {
            system.trace.push(piece.label);
            play(system, piece);
        },
    })),
    observe: system => ({ trace: system.trace, broken: system.broken }),
    invariants: { 'every frame keeps its promises': observed => observed.broken },
    eventually: {
        'does something within 20 s at a free stop with nothing going on': {
            drive: system => {
                const before = system.started.length;
                play(system, { label: 'quiet stop', seconds: 20, input: {} });
                if (system.started.length === before && !system.last) system.broken ??= '20 s 里什么都没做';
            },
            holds: observed => observed.broken,
        },
        'keeps doing things in a calm flight, where only three doings fit': {
            drive: system => {
                const before = system.started.length;
                // In fifth-of-a-second frames, to keep the run short.
                for (let k = 0; k < 150 * 5 && !system.broken; k++) {
                    const input: PetInput = {
                        dt: 0.2, act: 'fly', left: Infinity, standing: true, busy: false, calm: true, still: false, character: 'claude', line: null,
                    };
                    system.t += input.dt;
                    check(system, input, system.pet.step(input), { label: 'calm flight', seconds: 150, input: {} });
                }
                if (system.started.length - before < 5) system.broken ??= `平缓主题的飞机上 150 s 只做了 ${system.started.length - before} 个`;
            },
            holds: observed => observed.broken,
        },
    },
    maxDepth: 4,
    maxStates: 60_000,
};

describe('tunePet model', () => {
    it('explores every order of free, busy, keyword, walking, tea, sitting, short stops, pauses, seeks, calm, still and long stretches', async () => {
        const result = await explore(model);
        // 15 + 15^2 + 15^3 + 15^4 sequences and the start.
        expect(result.states).toBe((15 ** 5 - 1) / 14);
    }, 600_000);
});
