// src/components/visualizer/machi/scenes/station/layout.ts
// 加油站停車場的尺寸表（米，原點在底座中心，y 向上，+z 是前、+x 是右）。預設鏡頭從正前偏右 25° 看過來，
// 所以高的東西（加油站罩棚、貨車）都放在後排，前排只有車和細高的立牌：仰角 30° 下前排的東西投到畫面裡更低，
// 擋不到後排的貨車螢幕。貨車側面的螢幕、計程車頂燈都朝 +z，離鏡頭方向 25°。

export const DEG = Math.PI / 180;

/** 各層地面的高度：路面與停車場同高，加油區是抬高一點的混凝土。 */
export const LEVEL = {
    road: 0,
    lot: 0.02,
    apron: 0.1,
} as const;

/**
 * 前面一條路（沿 x），一直通到底座邊上；停車場在路後面，中間一道路緣、兩處出入口。路寬按開過的車定：兩條車道各寬約 1.6m
 * （車寬 1.46m），外側車道的車身離底座邊緣還有一點，不會被底座的裁切面切掉一邊。
 */
export const ROAD = {
    z0: 2.35,
    z1: 6,
    curb: 0.16,
    /** 兩條車道的中線（靠左行駛）：近的一條往 +x，遠的一條往 -x。各在兩條邊線與中線之間居中。 */
    lanes: [3.36, 4.99] as const,
    /** 路緣在這兩段斷開，是出入口。 */
    gaps: [[-1.2, 0.8], [1.8, 3.6]] as const,
} as const;

/** 加油站罩棚：後排右邊，四根柱子，前沿與右沿掛品牌條。 */
export const CANOPY = {
    x0: 1.4,
    x1: 5.9,
    z0: -5.6,
    z1: -1.4,
    /** 罩棚底面與頂面。 */
    under: 3.85,
    top: 4.3,
    columns: [[2.05, -2.1], [5.25, -2.1], [2.05, -4.9], [5.25, -4.9]] as const,
} as const;

/** 加油島：兩座，沿 x，各兩臺加油機。 */
export const ISLANDS = {
    x0: 2.45,
    x1: 4.85,
    z: [-4.35, -2.75] as const,
    width: 0.5,
    height: 0.16,
    pumps: [3.05, 4.25] as const,
} as const;

/** 抬高的加油區（混凝土）：罩棚下和罩棚前的一片。 */
export const APRON = {
    x0: 1.2,
    x1: 6,
    z0: -6,
    z1: 0.4,
} as const;

/** 貨車（アドトラック）：後排左邊，沿 x 停著，貨廂側面朝 +z 是一塊 LED 屏；車頭朝 +x。 */
export const TRUCK = {
    rear: -5.85,
    front: 1.1,
    z0: -5.7,
    z1: -3.6,
    deck: 1.0,
    boxTop: 3.4,
    /** 貨廂到這裡為止，往前是車頭。 */
    boxFront: -0.7,
    cabBack: -0.55,
    cabTop: 2.75,
} as const;

/** 貨廂側面的螢幕（螢幕面的中心與尺寸）。 */
export const TRUCK_SCREEN = {
    x: (TRUCK.rear + TRUCK.boxFront) / 2,
    y: (TRUCK.deck + 0.22 + TRUCK.boxTop - 0.16) / 2,
    z: TRUCK.z1 + 0.03,
    width: TRUCK.boxFront - TRUCK.rear - 0.36,
    height: TRUCK.boxTop - 0.16 - (TRUCK.deck + 0.22),
} as const;

/** 前排的停車位：車頭朝 +z（朝路），車身沿 z。 */
export const STALLS = {
    x: [-4.75, -2.85, -0.95] as const,
    z: -0.3,
    width: 1.9,
    depth: 3.6,
} as const;

/** 車的尺寸（沿車長、車寬、高）。 */
export const CAR = { length: 3.2, width: 1.42, height: 1.38 } as const;

/**
 * 加油區裡停著的一輛（沿 x，車頭朝 +x），與罩棚前面、加油區外的空地上一輛輕卡（沿 x，讓開右邊的價格立柱）。
 * 罩棚前排兩根柱子之間只有 2.7m，停不下一輛車（車長 3.2m）：這輛車停在柱子那一排前面，罩棚前沿底下。
 */
export const PUMP_CAR = { x: 3.65, z: -0.95 } as const;
export const KEI_TRUCK = { x: 3.1, z: 1.1 } as const;

/** 加油區的小道具（底面中心）：充氣機與兩格垃圾箱在左前柱外側，輪胎堆在右邊加油島的盡頭，都讓開上面那輛車。 */
export const APRON_PROPS = {
    airPump: { x: 1.6, z: -0.75, width: 0.36, depth: 0.3 },
    bins: { x: 1.6, z: [-1.2, -1.57] as const, size: 0.34 },
    tires: { x: 5.6, z: -2.9, radius: 0.37 },
} as const;

/** 路緣後面一排：價格立柱、汽車旅館的高立牌、場地燈。 */
export const PYLON = { x: 5.35, z: 1.75, height: 4.1, width: 1.0 } as const;
export const MOTEL_SIGN = { x: -5.25, z: 1.85, height: 6.4 } as const;
export const LOT_LAMP = { x: 0.9, z: 1.85, height: 5.0, arm: 1.2 } as const;

/** 預設視角：從正前偏右 25° 斜俯視（方位角按 three 的球座標，從 +z 轉向 +x）。 */
export const STATION_VIEW = {
    azimuth: 25 * DEG,
    elevation: 30 * DEG,
    zoom: 1.48,
} as const;
