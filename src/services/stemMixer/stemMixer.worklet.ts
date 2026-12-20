// src/services/stemMixer/stemMixer.worklet.ts
// 分軌調音臺的發聲端：一個 AudioWorklet，插在 deck 的 MediaElementSource 與 replayGain 之間
// （stemMixerPlayer.ts）。它的輸入就是元素的聲音：
//   - 四個強度都是 1.0×、或播放頭這裡還沒有分軌、或沒在跟著播放時，原樣透傳輸入——聽到的就是原曲本身；
//   - 否則放自己按強度混出來的聲音，和輸入之間 5 ms 交叉。
// 所以分離慢了、失敗了、跳到還沒分的地方，聽到的都是原曲，不斷音；預設強度下也不改音質。
//
// 混音用的是播放頭附近的一段「塊」：每塊是一段 [from, to) 的原曲與鼓、貝斯、人聲三軌（44.1 kHz 雙聲道
// Int16，按 ±2 滿幅存），由主執行緒分好、分配好再轉交過來；這裡不做大塊分配。其他 = 原曲 − 三軌，四軌各乘
// 強度相加。主執行緒按播放頭告訴這裡留哪一段（`keep`），之外的塊丟掉。
//
// 位置由主執行緒給（`play`：某個 AudioContext 時刻在第幾個取樣），這裡按 44.1k → 裝置取樣率的比例自己走，
// 三次 Hermite 插值；取樣率正好 44.1k 時走整數位置，不插值。正在放自己的聲音時來了新位置（對齊）：新位置
// 有塊就從舊位置直接交叉過去，不漏出原曲；沒有塊（跳到了還沒分的地方）就先交叉回輸入、換位置。強度高於 1.0× 時過一道和 automix
// 分軌交接同樣的軟限幅。
//
// 不 import 任何東西：這個檔案單獨打包給 audioWorklet.addModule。

declare const sampleRate: number;
declare const currentTime: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor {
    readonly port: MessagePort;
}

export {};

const STEM_RATE = 44100;
/** 原曲與分軌都按 ±2 滿幅存：有損解碼的原曲常有略超滿幅的過沖，不削。 */
const SCALE = 2 / 32767;
/** 輸入與自己的聲音之間的交叉。 */
const BLEND_SEC = 0.005;
/** 強度變化的平滑時間常數。 */
const GAIN_TAU_SEC = 0.015;
/** 多久向主執行緒報一次位置。 */
const REPORT_SEC = 0.25;
const LIMIT_KNEE = 0.95;
/** 一塊的聲道：原曲 L/R、鼓 L/R、貝斯 L/R、人聲 L/R。 */
const CHANNELS = 8;

/** 與 automix/crossfadeGraph.ts 的 softLimit 同一條曲線：0.95 以下原樣，以上 tanh 收住。 */
const softLimit = (x: number): number => {
    const level = x < 0 ? -x : x;
    if (level <= LIMIT_KNEE) return x;
    const room = 1 - LIMIT_KNEE;
    const held = LIMIT_KNEE + room * Math.tanh((level - LIMIT_KNEE) / room);
    return x < 0 ? -held : held;
};

interface Chunk { from: number; to: number; data: Int16Array[]; gen: number }

type Message =
    /** 一首新歌（或不再放）：之前的塊在交叉回輸入之後丟掉。 */
    | { type: 'load'; gen: number }
    | { type: 'chunk'; gen: number; from: number; to: number; data: Int16Array[] }
    /** 只留與 [from, to) 有交集的塊。 */
    | { type: 'keep'; from: number; to: number }
    | { type: 'gains'; gains: number[] }
    /** `seq` 隨位置報回去：主執行緒據此丟掉這次起播之前發出、晚到的位置。 */
    | { type: 'play'; position: number; at: number; speed: number; seq: number }
    | { type: 'stop' };

class StemMixerProcessor extends AudioWorkletProcessor {
    private chunks: Chunk[] = [];
    /** 主執行緒最新的一代（一首歌一代）。 */
    private gen = 0;
    /** 正在放的那一代：換歌后交叉回輸入的 5 ms 裡還讀上一首的塊，回到輸入了才換成最新的。 */
    private playGen = 0;
    /** 上一次找到的塊，下一個取樣多半還在它裡面。 */
    private last: Chunk | null = null;
    /** 目標強度，順序同模型：鼓、貝斯、其他、人聲。 */
    private target = [1, 1, 1, 1];
    private gains = [1, 1, 1, 1];
    private readonly from = [1, 1, 1, 1];
    private position = 0;
    private speed = STEM_RATE / sampleRate;
    private playing = false;
    private pending: { position: number; speed: number; seq: number; at: number } | null = null;
    private seq = 0;
    /** 0 透傳輸入 → 1 自己的聲音。 */
    private blend = 0;
    private sinceReport = 0;
    private readonly values = new Float64Array(CHANNELS);
    /** 放著自己的聲音時重新給了位置（對齊）：從舊位置交叉到新位置，舊位置在這裡接著走。 */
    private jumpFrom: number | null = null;
    private jumpMix = 0;
    private ownL = 0;
    private ownR = 0;
    /** 交叉回輸入的途中來的 `keep`：正在讀的塊先留著，回到輸入了再按它丟。 */
    private keepLater: { from: number; to: number } | null = null;

    constructor() {
        super();
        this.port.onmessage = (event: MessageEvent<Message>) => this.receive(event.data);
    }

    private receive(message: Message) {
        switch (message.type) {
            case 'load':
                this.gen = message.gen;
                this.jumpFrom = null;
                this.playing = false;
                this.pending = null;
                break;
            case 'chunk':
                if (message.gen !== this.gen) return;
                this.chunks.push({ from: message.from, to: message.to, data: message.data, gen: message.gen });
                this.chunks.sort((a, b) => a.from - b.from);
                break;
            case 'keep':
                this.keep(message.from, message.to);
                break;
            case 'gains':
                this.target = message.gains.slice(0, 4);
                break;
            case 'play':
                this.pending = { position: message.position, speed: message.speed, seq: message.seq, at: message.at };
                break;
            case 'stop':
                this.pending = null;
                this.playing = false;
                this.jumpFrom = null;
                break;
            default:
        }
    }

    /**
     * 只留與 [from, to) 有交集的塊。還沒交叉回輸入時（跳轉了，正淡出舊位置）舊位置附近的塊先留著，
     * 否則淡出的那幾毫秒讀到的是 0。
     */
    private keep(from: number, to: number) {
        const span = 2 * BLEND_SEC * sampleRate * this.speed;
        const near = this.blend > 0
            ? [this.position, this.jumpFrom ?? this.position].map(at => [Math.floor(at) - 2, Math.ceil(at + span) + 2])
            : null;
        this.chunks = this.chunks.filter(chunk => (chunk.to > from && chunk.from < to)
            || (near !== null && near.some(([a, b]) => chunk.to > a && chunk.from < b)));
        this.keepLater = near ? { from, to } : null;
        this.last = null;
    }

    /** 含第 `at` 個取樣的塊（正在放的這一代的）。 */
    private chunkAt(at: number): Chunk | null {
        const last = this.last;
        if (last && last.gen === this.playGen && at >= last.from && at < last.to) return last;
        for (const chunk of this.chunks) {
            if (chunk.gen === this.playGen && at >= chunk.from && at < chunk.to) {
                this.last = chunk;
                return chunk;
            }
        }
        return null;
    }

    /** [from, to] 是否整段都有塊（塊之間首尾相接，逐塊走過去）。 */
    private covered(from: number, to: number): boolean {
        let at = Math.max(0, from);
        while (at <= to) {
            const chunk = this.chunkAt(at);
            if (!chunk) return false;
            at = chunk.to;
        }
        return true;
    }

    private sample(k: number, at: number): number {
        const chunk = this.chunkAt(at);
        return chunk ? chunk.data[k][at - chunk.from] : 0;
    }

    /** 八個聲道在 `position` 處的值（未縮放）寫進 `values`。 */
    private read(position: number) {
        const values = this.values;
        const i = Math.floor(position);
        const t = position - i;
        const chunk = this.chunkAt(i);
        if (t === 0) {
            for (let k = 0; k < CHANNELS; k += 1) values[k] = chunk ? chunk.data[k][i - chunk.from] : 0;
            return;
        }
        // 四個點都在同一塊裡時直接讀，跨塊時逐點找。
        const inside = chunk !== null && i - 1 >= chunk.from && i + 2 < chunk.to;
        for (let k = 0; k < CHANNELS; k += 1) {
            let y0: number; let y1: number; let y2: number; let y3: number;
            if (inside) {
                const data = chunk.data[k];
                const o = i - chunk.from;
                y0 = data[o - 1]; y1 = data[o]; y2 = data[o + 1]; y3 = data[o + 2];
            } else {
                y0 = this.sample(k, i - 1); y1 = this.sample(k, i); y2 = this.sample(k, i + 1); y3 = this.sample(k, i + 2);
            }
            const c1 = 0.5 * (y2 - y0);
            const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
            const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
            values[k] = ((c3 * t + c2) * t + c1) * t + y1;
        }
    }

    /** 自己的聲音在 `position` 處（四個強度），寫進 ownL / ownR。 */
    private own(position: number, gd: number, gb: number, go: number, gv: number) {
        this.read(position);
        const v = this.values;
        // 四軌各乘強度之和，其他 = 原曲 − 三軌：原曲 × 其他的強度，加三軌各自與它之差。
        this.ownL = (go * v[0] + (gd - go) * v[2] + (gb - go) * v[4] + (gv - go) * v[6]) * SCALE;
        this.ownR = (go * v[1] + (gd - go) * v[3] + (gb - go) * v[5] + (gv - go) * v[7]) * SCALE;
    }

    process(inputs: Array<Array<Float32Array | undefined>>, outputs: Float32Array[][]): boolean {
        const out = outputs[0];
        const left = out[0];
        const right = out[1] ?? out[0];
        const frames = left.length;
        const input = inputs[0] ?? [];
        const inL: Float32Array | undefined = input[0];
        const inR: Float32Array | undefined = input[1] ?? input[0];

        // 到點的新位置：放著輸入時直接換；放著自己的聲音時，新位置也有塊（對齊、近處跳轉）就從舊位置交叉過去，
        // 沒有就先交叉回輸入、回到輸入了再換。沒到點之前照舊放。
        const pending = this.pending !== null && this.pending.at < currentTime + frames / sampleRate ? this.pending : null;
        const due = pending !== null;
        // 這個 quantum 從 currentTime 起：`at` 在它裡面時往回算，晚到了往前補。
        const raw = pending ? Math.max(0, pending.position + (currentTime - pending.at) * pending.speed * sampleRate) : 0;
        const target = pending?.speed === 1 ? Math.round(raw) : raw;
        const jumpable = pending !== null && this.blend > 0 && this.playing && this.jumpFrom === null && pending.speed === this.speed
            && this.covered(Math.floor(target) - 1, Math.ceil(target + (frames + BLEND_SEC * sampleRate) * this.speed) + 2);
        if (jumpable) {
            this.jumpFrom = this.position;
            this.jumpMix = 0;
        }
        if (pending && (this.blend === 0 || jumpable)) {
            this.position = target;
            this.speed = pending.speed;
            this.seq = pending.seq;
            this.sinceReport = 0;
            this.playing = true;
            this.pending = null;
        }
        if (this.blend === 0 && this.keepLater) this.keep(this.keepLater.from, this.keepLater.to);
        // 上一首的塊：交叉回輸入以後丟掉。
        if (this.blend === 0 && this.playGen !== this.gen) {
            this.playGen = this.gen;
            this.chunks = this.chunks.filter(chunk => chunk.gen === this.gen);
            this.last = null;
        }

        // 強度：每個 quantum 朝目標走一步，quantum 內線性插。
        const k = 1 - Math.exp(-frames / (GAIN_TAU_SEC * sampleRate));
        // 音訊執行緒上不分配：上一個 quantum 的強度抄進預先留好的陣列。
        const from = this.from;
        let unity = true;
        let limit = false;
        for (let s = 0; s < 4; s += 1) {
            from[s] = this.gains[s];
            this.gains[s] += (this.target[s] - this.gains[s]) * k;
            if (Math.abs(this.target[s] - this.gains[s]) < 1e-4) this.gains[s] = this.target[s];
            if (from[s] !== 1 || this.gains[s] !== 1 || this.target[s] !== 1) unity = false;
            if (from[s] > 1 || this.gains[s] > 1) limit = true;
        }
        // 往前多看一個交叉的長度：走出有塊的地方之前就已交叉回輸入。
        const ahead = Math.ceil(this.position + (frames + BLEND_SEC * sampleRate) * this.speed) + 2;
        // 到點了卻還沒換（新位置沒有塊，要先交叉回輸入）：這時不要自己的聲音。換過了就照常。
        const want = this.playing && !(due && this.pending !== null) && this.playGen === this.gen && !unity && this.covered(Math.floor(this.position) - 1, ahead);
        const step = 1 / (BLEND_SEC * sampleRate);

        for (let i = 0; i < frames; i += 1) {
            this.blend = want ? Math.min(1, this.blend + step) : Math.max(0, this.blend - step);
            const xL = inL ? inL[i] : 0;
            const xR = inR ? inR[i] : 0;
            if (this.blend === 0) {
                left[i] = xL;
                right[i] = xR;
                this.jumpFrom = null;
            } else {
                const t = i / frames;
                const gd = from[0] + (this.gains[0] - from[0]) * t;
                const gb = from[1] + (this.gains[1] - from[1]) * t;
                const go = from[2] + (this.gains[2] - from[2]) * t;
                const gv = from[3] + (this.gains[3] - from[3]) * t;
                this.own(this.position, gd, gb, go, gv);
                let l = this.ownL;
                let r = this.ownR;
                if (this.jumpFrom !== null) {
                    this.own(this.jumpFrom, gd, gb, go, gv);
                    l = this.ownL + (l - this.ownL) * this.jumpMix;
                    r = this.ownR + (r - this.ownR) * this.jumpMix;
                    this.jumpFrom += this.speed;
                    this.jumpMix += step;
                    if (this.jumpMix >= 1) this.jumpFrom = null;
                }
                if (limit) {
                    l = softLimit(l);
                    r = softLimit(r);
                }
                left[i] = xL + (l - xL) * this.blend;
                right[i] = xR + (r - xR) * this.blend;
            }
            // 停下以後交叉回輸入的那幾毫秒裡也照常往前走，不在一個取樣上停住。
            if (this.playing || this.blend > 0) this.position += this.speed;
        }
        for (let c = 2; c < out.length; c += 1) out[c].fill(0);
        this.sinceReport += frames / sampleRate;
        if (this.playing && this.sinceReport >= REPORT_SEC) {
            this.sinceReport = 0;
            this.port.postMessage({ type: 'position', position: this.position, time: currentTime + frames / sampleRate, seq: this.seq });
        }
        return true;
    }
}

registerProcessor('folia-stem-mixer', StemMixerProcessor);
