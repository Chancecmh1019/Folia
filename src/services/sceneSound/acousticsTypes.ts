// src/services/sceneSound/acousticsTypes.ts
// 房間聲的兩半之間唯一的約定：渲染程序（src/services/sceneSound/）把房間交過去，後臺的聲學程序
// （electron/acoustics/，Steam Audio）算好一枚 IR 交回來。單位：米，Y 朝上，右手系（和 glTF 一樣）。

export type Vec3 = [number, number, number];

/** 一種聲學材質。三個頻段是 Steam Audio 的低、中、高（約 400 Hz、2.5 kHz、15 kHz）。 */
export interface AcousticMaterial {
    /** 吸收的能量，0..1。 */
    absorption: [number, number, number];
    /** 散射，0..1。 */
    scattering: number;
    /** 透過的能量，0..1。 */
    transmission: [number, number, number];
}

export interface RoomRequest {
    /** 快取鍵：渲染程序把下面所有內容和 ROOM_FORMAT 一起算出來；鍵相同，IR 就相同。 */
    key: string;
    meshes: { positions: Float32Array; indices: Uint32Array; triangleMaterials: Uint16Array }[];
    /** 按 triangleMaterials 的值取（渲染程序把場景的材質 id 攤平成這一張表）。 */
    materials: AcousticMaterial[];
    /** 熒幕後的兩隻音箱：[左, 右]。 */
    speakers: [Vec3, Vec3];
    /** 聽者在座位上，面朝 forward；不跟攝像機。 */
    listener: { position: Vec3; forward: Vec3; up: Vec3 };
    /** 使用者自己選的，不猜裝置。耳機按 HRTF 解碼，音箱按普通聲像。 */
    output: 'headphones' | 'speakers';
    sampleRate: number;
}

export interface RoomResult {
    key: string;
    sampleRate: number;
    /**
     * 「真立體聲」IR，正好是 ConvolverNode 吃的 4 聲道順序：左音箱→左耳、左音箱→右耳、右音箱→左耳、右音箱→右耳。
     * 已含直達聲和全部反射；每隻音箱按它自己的延遲放好，Steam Audio 自帶的效果延遲已去掉，兩隻音箱共同的最短延遲也已去掉。
     */
    channels: [Float32Array, Float32Array, Float32Array, Float32Array];
    /** 這次是現算的還是從磁碟快取讀的。 */
    source: 'computed' | 'cache';
    /** 用了多少毫秒。 */
    ms: number;
}

/** 預載指令碼掛在 window.electron.sceneAcoustics 上。 */
export interface SceneAcousticsApi {
    /** 這臺機器上能不能算（Steam Audio 庫在不在、能不能載入）；只查一次。 */
    available(): Promise<{ ok: boolean; reason?: string }>;
    computeRoom(request: RoomRequest): Promise<RoomResult>;
}

/** 換了 IR 的演算法或格式就加一，舊快取隨之作廢。 */
export const ROOM_FORMAT = 1;

/** 網頁版、預覽和測試裡沒有這個介面，返回 null。 */
export const getSceneAcousticsApi = (): SceneAcousticsApi | null =>
    (globalThis as { electron?: { sceneAcoustics?: SceneAcousticsApi } }).electron?.sceneAcoustics ?? null;
