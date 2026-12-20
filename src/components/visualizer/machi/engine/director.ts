import type { Line } from '../../../../types';
import { isInterludeLine } from '../../../../utils/lyrics/parserCore';
import { getLineRenderEndTime } from '../../../../utils/lyrics/renderHints';
import { hashVisualizerSeed, visualizerHash01 } from '../../visualizerSeedHash';

// src/components/visualizer/machi/engine/director.ts
// 町景的編排（純函式，三個場景共用）：歌詞屏此刻該亮哪一行還是曲名卡、跑馬燈寫什麼、副歌權重、副歌開頭的閃電、
// 招牌的閃爍日程、音訊包絡。牌面、副歌、閃電跟歌曲時間走（拖進度也對得上），閃爍跟氛圍時鐘走。

export type MachiBoardTarget = { kind: 'line'; index: number } | { kind: 'card' };

/** 一行唱完後，下一行還沒來時牌面再留多久才換成曲名卡。 */
const BOARD_HOLD_SECONDS = 2.6;
/** 牌面比歌詞略早一點亮出來，翻牌動畫落在唱起的那一刻。 */
const BOARD_LEAD_SECONDS = 0.12;

/** 時刻 time 的牌面：在唱或剛唱完的那一行；間奏、開唱前、長空隙裡是曲名卡。 */
export const resolveMachiBoardTarget = (lines: readonly Line[], time: number): MachiBoardTarget => {
    let index = -1;
    for (let i = 0; i < lines.length; i += 1) {
        if (lines[i]!.startTime <= time + BOARD_LEAD_SECONDS) index = i;
        else break;
    }
    if (index < 0) return { kind: 'card' };
    const line = lines[index]!;
    if (isInterludeLine(line) || !line.fullText.trim()) return { kind: 'card' };
    const next = lines[index + 1];
    const hold = getLineRenderEndTime(line) + BOARD_HOLD_SECONDS;
    if (time > hold && (!next || next.startTime - BOARD_LEAD_SECONDS > time)) return { kind: 'card' };
    return { kind: 'line', index };
};

export const sameBoardTarget = (a: MachiBoardTarget | null, b: MachiBoardTarget) => (
    !!a && a.kind === b.kind && (a.kind === 'card' || (b.kind === 'line' && a.index === b.index))
);

export const isChorusLine = (line: Line | undefined) => !!line && (line.isChorus === true || /chorus|副歌/i.test(line.songPart ?? ''));

/** 副歌權重：正在唱副歌行（或剛唱完、下一行還是副歌）時為 1。執行時再做平滑。 */
export const resolveMachiChorus = (lines: readonly Line[], target: MachiBoardTarget): number => {
    if (target.kind !== 'line') return 0;
    return isChorusLine(lines[target.index]) ? 1 : 0;
};

/** 招牌閃爍：每 6.5 秒一個視窗，按雜湊決定這個窗口裡有沒有一陣快速的明暗（三下），返回亮度倍數 0.5..1。 */
export const resolveMachiFlicker = (time: number, seed: string | number, rate = 1): number => {
    const window = 6.5 / Math.max(0.3, rate);
    const index = Math.floor(time / window);
    const key = hashVisualizerSeed(`flicker:${seed}`);
    if (visualizerHash01(key, index, 0x51) > 0.42) return 1;
    const offset = visualizerHash01(key, index, 0x7a) * (window - 0.6);
    const local = time - index * window - offset;
    if (local < 0 || local > 0.46) return 1;
    // 三下：越來越短的暗。
    const dips = [[0, 0.07, 0.5], [0.15, 0.2, 0.68], [0.32, 0.36, 0.8]] as const;
    for (const [from, to, depth] of dips) {
        if (local >= from && local <= to) return depth;
    }
    return 1;
};

/** 音訊包絡：一見到大於 1 的值就按 0..255 歸一化（主播放器），否則當 0..1（預覽、OBS）；起音快、釋放慢。 */
export class MachiAudioFollower {
    value = 0;
    private byteScale = false;

    step(raw: number, deltaSeconds: number, attack = 0.06, release = 0.25) {
        if (raw > 1.0001) this.byteScale = true;
        const target = Math.max(0, Math.min(1, this.byteScale ? raw / 255 : raw));
        const tau = target > this.value ? attack : release;
        const k = deltaSeconds <= 0 ? 0 : 1 - Math.exp(-deltaSeconds / tau);
        this.value += (target - this.value) * k;
        return this.value;
    }
}

// —— 閃電 ————————————————————————————————————————————————————————————

/** 每段副歌的開頭（相鄰副歌行算一段）。 */
export const buildMachiLightningTimes = (lines: readonly Line[]) => lines
    .filter((line, index) => isChorusLine(line) && !isChorusLine(lines[index - 1]))
    .map(line => line.startTime);

/** 閃電亮度 0..1：兩下閃，第二下略弱，一秒內收盡。 */
export const resolveMachiLightning = (times: readonly number[], time: number) => {
    let since = Infinity;
    for (let index = times.length - 1; index >= 0; index -= 1) {
        if (times[index]! <= time) {
            since = time - times[index]!;
            break;
        }
    }
    if (since > 1.2) return 0;
    const flash = (at: number, width: number, height: number) => height * Math.exp(-((since - at) ** 2) / (width * width));
    return Math.min(1, flash(0.04, 0.05, 1) + flash(0.24, 0.06, 0.7) + 0.25 * Math.exp(-since * 3.5));
};

/** 跑馬燈（LED 字條、計程車頂燈）寫什麼：下一句；沒有下一句時用這一句的譯文；曲名卡時是曲名與歌手。 */
export const resolveMachiTickerText = (target: MachiBoardTarget, lines: readonly Line[], song: { title: string; artist: string }, fallbackTitle: string) => {
    const title = song.title || fallbackTitle;
    if (target.kind === 'card') return `♪ ${title}${song.artist ? ` — ${song.artist}` : ''}   ◆   OPEN 24H   ◆`;
    const next = lines.slice(target.index + 1).find(line => line.fullText.trim());
    const current = lines[target.index];
    const parts = [
        next ? `NEXT ▸ ${next.fullText}` : '',
        current?.translation ? `◆ ${current.translation}` : '',
    ].filter(Boolean);
    return parts.length ? `${parts.join('   ')}   ` : `♪ ${title}   ◆   `;
};
