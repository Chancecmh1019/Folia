import { describe, expect, it } from 'vitest';
import { type BeatMark, createMood, type Cue, type MoodFrame } from '../../src/components/visualizer/tune/mood';
import { explore, type FormalAction, type FormalModel } from './explorer';

// test/formal/tuneMood.model.test.ts
// 調諧小角色的姿勢狀態機（src/components/visualizer/tune/mood.ts）的有界窮舉模型。動作是一段幾秒的歌：響、中等、安靜、
// 分析器沒訊號（假的呼吸值）、中等音量裡開唱一句副歌、往回拖進度，按場景幀（30 fps）一幀幀餵給真實的 createMood。
// 每種動作的所有先後順序都走到；三種配置：站著的停留點有節拍表（節拍表的時鐘比歌詞時鐘慢 0.2 s）、站著用低音估拍且是平緩
// 主題、走路途中有節拍表。
// 響度是連續值、藏在閉包裡，狀態空間不封閉，所以觀察值就是走過的動作序列：深度 4 以內的每條序列都從頭重放、逐幀核對。
// 要保證的是：
//   - 每幀：離地高度一幀最多變 2 畫素、蹲坐一幀最多變一級；坐著時手放下；跳起只在空中停 0.45 s 以內；
//   - 有節拍表時，點頭只落在節拍表時鐘的拍頭上（不是歌詞時鐘的）；
//   - 平緩主題不跳不揮手；沒訊號時不停步、不因為響度坐下；走路停步連續不超過 12 s，停著時腳在著地幀；
//   - 除了拖進度之後，坐下或站起之間至少隔 1.3 s（姿勢至少保持 1.5 s，坐下要先蹲 0.16 s，站起當時就離開坐姿）；
//   - 放著不管：之後一直是中等音量的音樂、一句接一句地唱，角色最終站著、在地上、不停步（唱完最後一句後坐著聽尾奏是有意的）。
// 變異檢查：相位改回按歌詞時鐘算、去掉換姿勢的最短保持、坐下時不先蹲、沒訊號時照樣按響度判斷、停步不設上限，模型都要報錯。

const FPS = 30;
const LAG = -0.2;
const beats: BeatMark[] = Array.from({ length: 600 }, (_, i) => ({ t: i * 0.5, kind: i % 4 === 0 ? 'downbeat' : 'beat' }));

type Config = { name: string; act: string; list: boolean; calm: boolean };
type Piece = { label: string; seconds: number; power: number; signal: boolean; hook?: boolean; sing?: boolean; seek?: number };
const PIECES: Piece[] = [
    { label: 'loud', seconds: 3, power: 220, signal: true },
    { label: 'medium', seconds: 3, power: 70, signal: true },
    { label: 'quiet', seconds: 5, power: 2, signal: true },
    { label: 'no signal', seconds: 3, power: 30, signal: false },
    { label: 'hook line', seconds: 3, power: 90, signal: true, hook: true },
    { label: 'seek back', seconds: 2, power: 70, signal: true, seek: -10 },
];

interface System {
    config: Config;
    mood: ReturnType<typeof createMood>;
    cues: Cue[];
    now: number;
    last: MoodFrame | null;
    /** Song time of the last change between sitting and not, and whether a seek came since. */
    sitChange: number;
    seeked: boolean;
    airFor: number;
    holdFor: number;
    trace: string[];
    broken: string | null;
}

function play(system: System, piece: Piece) {
    const { config } = system;
    if (piece.seek) {
        system.now = Math.max(0, system.now + piece.seek);
        system.seeked = true;
    }
    if (piece.sing) {
        // Lines all through: the song goes on, no interlude to sit out.
        const lines = Array.from({ length: Math.ceil(piece.seconds / 2) + 1 }, (_, i) => ({ start: system.now + i * 2, end: system.now + i * 2 + 1.8, hook: false }));
        system.cues = [...system.cues.filter(cue => cue.end < system.now), ...lines];
    }
    if (piece.hook) {
        // A hook line starting now, after a verse line two seconds back.
        system.cues = [...system.cues.filter(cue => cue.end < system.now - 2), { start: system.now - 2, end: system.now - 0.5, hook: false }, { start: system.now, end: system.now + piece.seconds, hook: true }]
            .sort((a, b) => a.start - b.start);
    }
    const frames = piece.seconds * FPS;
    for (let k = 0; k < frames; k++) {
        system.now += 1 / FPS;
        const now = system.now;
        const kick = (now % 0.5) < 0.07;
        const frame = system.mood.step({
            now,
            dt: 1 / FPS,
            power: piece.power,
            bass: piece.signal && kick ? Math.min(255, piece.power + 120) : piece.power * 0.4,
            signal: piece.signal,
            beats: config.list ? beats : null,
            heard: config.list ? now + LAG : now,
            lift: 1,
            calm: config.calm,
        }, system.cues, config.act);
        check(system, frame, piece, k);
        system.last = frame;
        if (system.broken) return;
    }
    // Without a signal, loudness says nothing: by the end of the stretch a sit that came from it is over.
    if (!piece.signal && system.cues.length === 0 && system.last?.pose.low === 2) system.broken ??= `没信号、没歌词，${piece.seconds} s 了还坐着`;
}

function check(system: System, frame: MoodFrame, piece: Piece, k: number) {
    const fail = (why: string) => {
        system.broken ??= `${why}（${system.now.toFixed(2)} s，${piece.label}）`;
    };
    const { pose } = frame;
    const last = system.last?.pose;
    // A seek ends a jump where it is: the time it was on is gone.
    if (last && !(piece.seek && k === 0) && Math.abs(pose.air - last.air) > 2) fail(`离地高度一帧变了 ${Math.abs(pose.air - last.air)}`);
    if (last && Math.abs(pose.low - last.low) > 1) fail(`从 ${last.low} 直接变到 ${pose.low}`);
    if (pose.low === 2 && pose.arms !== 'down') fail('坐着还举着手');
    system.airFor = pose.air > 0 ? system.airFor + 1 / FPS : 0;
    if (system.airFor > 0.45 + 1e-6) fail('在空中停太久');
    if (system.config.calm && (pose.air > 0 || pose.arms === 'wave')) fail('平缓主题下跳或挥手');
    if (system.config.list && pose.dip === 1) {
        const phase = (((system.now + LAG) % 0.5) + 0.5) % 0.5;
        if (phase > 0.3 + 1 / FPS) fail(`点头不在节拍表的拍头上（相位 ${phase.toFixed(2)}）`);
    }
    if (frame.hold !== pose.halt) fail('停步和着地帧不一致');
    if (frame.hold && !piece.signal) fail('没信号时停步');
    system.holdFor = frame.hold ? system.holdFor + 1 / FPS : 0;
    if (system.holdFor > 12 + 1e-6) fail('停步超过 12 s');
    if (last && (pose.low === 2) !== (last.low === 2)) {
        // The pose holds 1.5 s; sitting shows a crouch (0.16 s) after the pose changes, standing at once.
        if (!system.seeked && system.now - system.sitChange < 1.3) fail(`坐下、站起只隔了 ${(system.now - system.sitChange).toFixed(2)} s`);
        system.sitChange = system.now;
        system.seeked = false;
    }
}

const model = (config: Config): FormalModel<System, { trace: string[]; broken: string | null }> => ({
    name: `tuneMood ${config.name}`,
    setup: () => ({
        config, mood: createMood(), cues: [], now: 0, last: null,
        sitChange: -Infinity, seeked: false, airFor: 0, holdFor: 0, trace: [], broken: null,
    }),
    actions: () => PIECES.map((piece): FormalAction<System> => ({
        label: piece.label,
        run: system => {
            system.trace.push(piece.label);
            play(system, piece);
        },
    })),
    observe: system => ({ trace: system.trace, broken: system.broken }),
    invariants: {
        'every frame keeps its promises': observed => observed.broken,
    },
    eventually: {
        'stands on the ground and walks on while the song goes on': {
            drive: system => play(system, { label: 'steady', seconds: 6, power: 70, signal: true, sing: true }),
            holds: (observed, system) => {
                if (observed.broken) return observed.broken;
                const pose = system.last?.pose;
                if (!pose || pose.low !== 0 || pose.air !== 0) return `没站回地上：${JSON.stringify(pose)}`;
                if (system.last?.hold) return '还停着';
                return null;
            },
        },
    },
    maxDepth: 4,
    maxStates: 2000,
});

describe('tuneMood model', () => {
    for (const config of [
        { name: 'listen, beat list', act: 'listen', list: true, calm: false },
        { name: 'look, bass onsets, calm', act: 'look', list: false, calm: true },
        { name: 'walk, beat list', act: 'walk', list: true, calm: false },
    ]) {
        it(`explores every order of loud, quiet, silent, lyric and seek stretches: ${config.name}`, async () => {
            const result = await explore(model(config));
            // 6 + 36 + 216 + 1296 sequences and the start.
            expect(result.states).toBe(1555);
        }, 300_000);
    }
});
