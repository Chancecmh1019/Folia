import { hashVisualizerSeed, visualizerHash01 } from '../../../visualizerSeedHash';

// src/components/visualizer/machi/engine/actors/schedules.ts
// 路上偶爾開過的車（純函式，只依賴氛圍時間與 seed）：按時間切成視窗，每個視窗按雜湊決定有沒有一輛車、
// 走哪條車道、什麼顏色；同時最多一輛。車道由場景給，兩端伸出底座，車由裁切面從底座邊緣“開出來”。

export interface MachiLane {
    from: readonly [x: number, z: number];
    to: readonly [x: number, z: number];
}

/** 車速（米/秒，約 23 km/h：住宅區裡的車速）。 */
export const MACHI_CAR_SPEED = 6.5;
const CAR_WINDOW = 9.5;

export interface MachiCarPass {
    lane: number;
    /** 沿車道走過的米數。 */
    distance: number;
    colorIndex: number;
}

const laneLength = (lane: MachiLane) => Math.hypot(lane.to[0] - lane.from[0], lane.to[1] - lane.from[1]);

/** 時刻 time（氛圍時鐘）路上的車：沒有就是 null。chance 是每個視窗有車的機率。 */
export const resolveMachiCar = (time: number, seed: string | number, lanes: readonly MachiLane[], chance = 0.62): MachiCarPass | null => {
    if (lanes.length === 0) return null;
    const key = hashVisualizerSeed(`car:${seed}`);
    const window = Math.floor(time / CAR_WINDOW);
    // 一輛車可能跨進下一個視窗：先看上一個視窗的車有沒有開完。
    for (const index of [window, window - 1]) {
        if (visualizerHash01(key, index, 0x11) > chance) continue;
        const start = index * CAR_WINDOW + visualizerHash01(key, index, 0x22) * (CAR_WINDOW * 0.5);
        const local = time - start;
        const lane = Math.floor(visualizerHash01(key, index, 0x33) * lanes.length);
        if (local < 0 || local > laneLength(lanes[lane]!) / MACHI_CAR_SPEED) continue;
        return {
            lane,
            distance: local * MACHI_CAR_SPEED,
            colorIndex: Math.floor(visualizerHash01(key, index, 0x44) * 1000),
        };
    }
    return null;
};
