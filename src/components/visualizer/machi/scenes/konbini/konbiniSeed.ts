import { createVisualizerRng } from '../../../visualizerSeedHash';

// src/components/visualizer/machi/scenes/konbini/konbiniSeed.ts
// 便利店按歌變的小東西：同一首歌每次都一樣，換一首歌街角就換個樣子（車停在哪、有沒有第二輛、傘、海報版式、
// 風向、水窪的位置、開門的節奏）。只依賴 seed，不碰 three。

export interface KonbiniVariation {
    /** 第一輛腳踏車的車位（0 靠左、1 靠門），以及有沒有第二輛。 */
    bikeSlot: 0 | 1;
    secondBike: boolean;
    /** 腳踏車朝向的輕微偏角（弧度）。 */
    bikeYaw: number;
    /** 門口傘架裡有沒有傘、地上有沒有一把撐開晾著的傘。 */
    umbrellaInStand: boolean;
    openUmbrella: boolean;
    /** 玻璃海報版式 0..2。 */
    posterLayout: number;
    /** 雨的風向偏角（弧度，繞 y）與傾斜量（每米下落的水平位移）。 */
    windYaw: number;
    windSlant: number;
    /** 水窪噪聲的平移，讓每首歌的水窪長在不同地方。 */
    puddleOffset: [number, number];
    /** 水窪覆蓋量 0..1。 */
    puddleAmount: number;
    /** 間奏裡偶爾開門的相位與間隔（秒）。 */
    doorPhase: number;
    doorInterval: number;
    /** 空調外機風扇轉速（圈 / 秒）。 */
    fanSpeed: number;
    /** 商品擺放的打亂種子。 */
    shelfSeed: number;
}

/** seed → 這首歌的街角變化。 */
export const resolveKonbiniVariation = (seed: string | number): KonbiniVariation => {
    const random = createVisualizerRng(`machi:${seed}`);
    const pick = (min: number, max: number) => min + (max - min) * random();
    return {
        bikeSlot: random() < 0.5 ? 0 : 1,
        secondBike: random() < 0.45,
        bikeYaw: pick(-0.12, 0.12),
        umbrellaInStand: random() < 0.75,
        openUmbrella: random() < 0.35,
        posterLayout: Math.floor(random() * 3),
        windYaw: pick(-0.6, 0.6),
        windSlant: pick(0.06, 0.2),
        puddleOffset: [pick(-40, 40), pick(-40, 40)],
        puddleAmount: pick(0.45, 0.75),
        doorPhase: pick(0, 1),
        doorInterval: pick(22, 40),
        fanSpeed: pick(1.6, 3.2),
        shelfSeed: Math.floor(random() * 0xffffffff),
    };
};
