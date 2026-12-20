import { createVisualizerRng } from '../../../visualizerSeedHash';

// src/components/visualizer/machi/scenes/station/stationSeed.ts
// 加油站停車場按歌變的東西（只依賴 seed，不碰 three）：三個車位停什麼（至少一輛計程車）、車身顏色、計程車公司的配色、
// 加油機旁和空地上有沒有車、哪輛車打雙閃、風向、水窪。

export type StationStall = 'taxi' | 'sedan' | 'empty';

export interface StationVariation {
    stalls: StationStall[];
    /** 轎車、加油機旁的車、輕卡的顏色序號（在場景的車色表裡取）。 */
    carColors: number[];
    pumpColor: number;
    keiColor: number;
    taxiLivery: number;
    pumpCar: boolean;
    keiTruck: boolean;
    /** 打雙閃的車位（-1 是沒有）。 */
    hazardStall: number;
    windYaw: number;
    windSlant: number;
    puddleOffset: [number, number];
    puddleAmount: number;
}

const STALL_PATTERNS: StationStall[][] = [
    ['taxi', 'sedan', 'taxi'],
    ['sedan', 'taxi', 'taxi'],
    ['taxi', 'taxi', 'sedan'],
    ['taxi', 'empty', 'taxi'],
    ['sedan', 'taxi', 'empty'],
    ['empty', 'taxi', 'sedan'],
];

export const resolveStationVariation = (seed: string | number, colorCount: number, liveryCount: number): StationVariation => {
    const random = createVisualizerRng(`station:${seed}`);
    const pick = (min: number, max: number) => min + (max - min) * random();
    const stalls = STALL_PATTERNS[Math.floor(random() * STALL_PATTERNS.length)]!;
    const occupied = stalls.map((kind, index) => (kind === 'sedan' ? index : -1)).filter(index => index >= 0);
    return {
        stalls,
        carColors: stalls.map(() => Math.floor(random() * colorCount)),
        pumpColor: Math.floor(random() * colorCount),
        keiColor: Math.floor(random() * colorCount),
        taxiLivery: Math.floor(random() * liveryCount),
        pumpCar: random() < 0.7,
        keiTruck: random() < 0.6,
        hazardStall: occupied.length && random() < 0.75 ? occupied[Math.floor(random() * occupied.length)]! : -1,
        windYaw: pick(-0.6, 0.6),
        windSlant: pick(0.06, 0.2),
        puddleOffset: [pick(-40, 40), pick(-40, 40)],
        puddleAmount: pick(0.45, 0.75),
    };
};
