import { NEBBIA_FIXED } from './nebbiaConstants';
import type { NebbiaAquaUniforms, NebbiaUniforms } from './nebbiaGlUtils';
import type { NebbiaSpot } from './nebbiaSpot';
import type { NebbiaRain, NebbiaSceneryPart, NebbiaTuning } from './types';

// src/components/visualizer/nebbia/nebbiaFrameUniforms.ts
// 主著色器這一幀的 uniform（從 createNebbiaRuntime.ts 拆出）：tuning、車身顛簸的位移、聚光燈，W、H 是 CSS 畫素。
// 聚光燈的光源：街景在遠處樓底，水族箱在水面上方（畫面上沿外），橫向位置都按 spotX；水族箱跟拍時光斑半徑乘 aqua.spotScale。

/** 窗外各樣在 uScenery 裡的位，和 nebbiaSceneGlsl.ts 的 SCN_* 一致；聚光燈不佔位，關掉時強度給 0。 */
const SCENERY_BITS: Partial<Record<NebbiaSceneryPart, number>> = { buildings: 1, lights: 2, cars: 4, road: 8 };
/** 雨：下（16）、斜着落（32）。 */
const RAIN_BITS: Record<NebbiaRain, number> = { slant: 16 | 32, straight: 16, off: 0 };

export const nebbiaFrameUniforms = (
    t: NebbiaTuning, [sx, sy]: [number, number], spot: NebbiaSpot, W: number, H: number, time: number, aqua: NebbiaAquaUniforms | null = null,
): NebbiaUniforms => {
    const asp = W / H;
    const srcY = aqua ? -0.04 : 0.595;
    return {
        time,
        mist: t.mist, edge: NEBBIA_FIXED.edge, refract: NEBBIA_FIXED.refract, bus: t.busSpeed, glint: NEBBIA_FIXED.glint, neon: t.neon,
        glassShift: [-sx * 0.35 / W, -sy * 0.35 / H], sceneShift: [-sx / W, -sy / H],
        spotSrc: [t.spotX * asp, srcY], spotSrc2: [(1 - t.spotX) * asp, srcY],
        spotTgt: [spot.x / W * asp, spot.y / H],
        spotR: Math.max(0.02, spot.r / H * 0.75) * (aqua?.spotScale ?? 1), spotI: t.scenery.includes('spot') ? spot.i * t.spot : 0,
        scenery: t.scenery.reduce((bits, part) => bits | (SCENERY_BITS[part] ?? 0), t.glass === 'snow' && !aqua ? 0 : RAIN_BITS[t.rain]),
        dewGlint: t.dewGlint,
        aqua,
    };
};
