// src/components/visualizer/machi/scenes/konbini/layout.ts
// 便利店街角的尺寸表（米，原點在底座中心，y 向上，+z 是前、+x 是右）。幾何、燈、天氣、招牌、鏡頭都按這裡擺，
// 改一處尺寸不用到處找。人體尺度按真實（門 2.1m、貨架 1.5m、冰櫃 2m、販賣機 1.8m），店面按微縮壓縮。

export const DEG = Math.PI / 180;

/** 底座：12m 見方、0.6m 厚，頂面就是路面。 */
export const BASE = { half: 6, depth: 0.6, radius: 0.12 } as const;

/** 各層地面的高度。 */
export const LEVEL = {
    road: 0,
    lot: 0.12,
    floor: 0.16,
} as const;

/** 兩條路：前面（+z）一條沿 x，右面（+x）一條沿 z，在前右角相交；路外側各有一條窄人行道到底座邊。 */
export const ROAD = {
    inner: 2.2,
    outer: 5.5,
    curbWidth: 0.16,
    edgeLineInset: 0.24,
} as const;

/** 便利店：佔後左象限；前面、右面前段是落地玻璃，右面後段和後牆、左牆是實牆。 */
export const STORE = {
    x0: -5.4,
    x1: 0.8,
    z0: -5.4,
    z1: 0.4,
    wall: 0.18,
    wallHeight: 3.2,
    roofTop: 3.42,
    parapetTop: 3.62,
    overhang: 0.12,
    /** 右面玻璃到這裡為止，往後是實牆（後場、販賣機靠著它）。 */
    rightGlassEnd: -2.6,
    /** 前面左端的實牆垛。 */
    frontPillarEnd: -4.6,
    glassBottom: 0.24,
    glassTop: 2.5,
} as const;

/** 自動門（前面靠右，兩扇對開）。 */
export const DOOR = {
    x0: -1.3,
    x1: 0.5,
    height: 2.2,
    panelWidth: 0.92,
    slide: 0.86,
} as const;

/** 店招帶：繞前面與右面一圈，掛在玻璃上沿與屋頂之間。 */
export const FASCIA = {
    y0: 2.6,
    y1: 3.28,
    depth: 0.16,
} as const;

/** 屋頂的三面廣告塔：三角柱，一面正對預設視線，另兩面在 ±120°；轉到限角邊上時側面接手。 */
export const BOARD = {
    cx: -2.2,
    cz: -2.65,
    faceWidth: 5.6,
    faceHeight: 2.3,
    y0: 4.0,
    /** 正面法線的方位角（與預設鏡頭一致）。 */
    azimuth: 45 * DEG,
} as const;

/** 預設視角：從前右斜俯視（方位角按 three 的球座標，從 +z 轉向 +x）；整座底座框進去是縮放 1，預設再拉近一些。 */
export const KONBINI_VIEW = {
    azimuth: 45 * DEG,
    elevation: 31 * DEG,
    zoom: 1.58,
} as const;

/** 道具的位置。 */
export const PROPS = {
    utilityPole: { x: -5.3, z: 1.96, height: 7.6 },
    streetLamp: { x: 5.74, z: -1.2, height: 5.2, arm: 1.3 },
    pylon: { x: 1.62, z: -5.4, height: 4.6 },
    curveMirror: { x: -1.2, z: 5.74, height: 2.7 },
    stopSign: { x: 1.95, z: 5.74, height: 2.4 },
    vending: { x: 0.82, z: [-3.25, -4.3] as const, width: 1.0, depth: 0.74, height: 1.83 },
    bikeSlots: [{ x: -4.5, z: 1.32 }, { x: -2.85, z: 1.36 }] as const,
    trash: { x: -3.55, z: 0.68 },
    umbrellaStand: { x: -1.62, z: 0.68 },
    aFrame: { x: 0.95, z: 1.15 },
    groundAc: { x: -5.7, z: [-2.0, -3.1] as const },
    roofAc: [{ x: -0.1, z: -4.75 }, { x: -4.85, z: -0.35 }] as const,
} as const;

/** 底座頂面上，雨能落到的高度：店頂上是屋頂，店外是地面（路面或人行道）。 */
export const groundHeightAt = (x: number, z: number) => {
    if (x >= STORE.x0 - STORE.overhang && x <= STORE.x1 + STORE.overhang && z >= STORE.z0 - STORE.overhang && z <= STORE.z1 + STORE.overhang) {
        return STORE.roofTop;
    }
    const onRoad = (x > ROAD.inner && x < ROAD.outer) || (z > ROAD.inner && z < ROAD.outer);
    return onRoad ? LEVEL.road : LEVEL.lot;
};
