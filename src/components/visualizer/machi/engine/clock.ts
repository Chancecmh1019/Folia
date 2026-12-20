// src/components/visualizer/machi/engine/clock.ts
// 町景的統一時鐘：雨、漣漪、滴水、招牌閃爍、門這些氛圍動效都只讀它。暫停（播放暫停、視窗最小化、靜態模式）時
// 它停住，場景就定格成一張畫；一幀最多走 0.1 秒，切回前臺不會一下子跳一大截。歌詞相關的東西讀歌曲時間，不讀它。

const MAX_STEP_SECONDS = 0.1;

export class MachiClock {
    /** 氛圍時間（秒），只在沒暫停時前進。 */
    elapsed = 0;
    /** 這一幀氛圍時間走了多少（暫停時是 0）。 */
    delta = 0;
    /** 這一幀的真即時間（鏡頭回正這類介面動畫用，不隨暫停停住）。 */
    realDelta = 0;
    paused = false;
    /** 動效強度（主題的 animationIntensity）乘在速度上。 */
    timeScale = 1;
    private last = -1;

    /** 每幀調一次，now 是 requestAnimationFrame 給的毫秒時間戳。 */
    tick(now: number) {
        const real = this.last < 0 ? 0 : Math.min(MAX_STEP_SECONDS, Math.max(0, (now - this.last) / 1000));
        this.last = now;
        this.realDelta = real;
        this.delta = this.paused ? 0 : real * this.timeScale;
        this.elapsed += this.delta;
    }

    /** 迴圈停過一陣後重新開始：不把停著的這段算進下一幀。 */
    resync() {
        this.last = -1;
    }
}
