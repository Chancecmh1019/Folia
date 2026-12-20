import { clamp } from './nebbiaConstants';

// src/components/visualizer/nebbia/nebbiaSceneClock.ts
// 窗外的時鐘（從 createNebbiaRuntime.ts 拆出）：播放時按真即時間勻速走，暫停時停。著色器裡是 float32：
// 走過 SCENE_RESET 秒後，換歌時歸零，跳變藏在換歌裡；一首歌連著放滿 SCENE_WRAP 秒才硬迴繞一次，
// 那時窗外雨絲的精度約一畫素（1080p）。

const SCENE_RESET = 1000;
const SCENE_WRAP = 3600;

export class NebbiaSceneClock {
    time = 0;
    private last = 0;

    /** 走一幀，返回這一幀的 dt（暫停時 0，最多 0.1 秒）。`now` 是秒。 */
    tick(now: number, paused: boolean) {
        const dt = paused ? 0 : clamp(now - this.last, 0, 0.1);
        this.time = (this.time + dt) % SCENE_WRAP;
        this.last = now;
        return dt;
    }

    songChanged() {
        if (this.time > SCENE_RESET) this.time = 0;
    }
}
