import type * as THREE from 'three';
import type { Line, Theme } from '../../../../types';
import type { MachiSongContext } from '../createMachiRuntime';
import type { MachiBeatFrame } from '../engine/beatFx';
import type { MachiCameraFraming } from '../engine/camera';
import type { MachiBoardTarget } from '../engine/director';
import type { MachiEnvironmentLook, MachiEnvironmentState } from '../engine/environment';
import type { MachiAtmosphereFrame } from '../engine/fx/post';
import type { MachiWeatherLayout } from '../engine/fx/weather';
import type { MachiGeometryCache } from '../engine/geometry/shapes';
import type { MachiColorBlend, MachiMaterials } from '../engine/materials';
import type { MachiArtResolver, MachiPalette } from '../engine/palette';
import type { MachiFont } from '../engine/signRaster';

// src/components/visualizer/machi/scenes/types.ts
// 場景與引擎之間的約定。引擎（createMachiRuntime.ts）管渲染器、鏡頭、天光、天氣、地面、倒影、後處理、時鐘和編排；
// 場景管自己的幾何、燈、招牌和會動的東西，每幀按 MachiSceneFrame 推一步。換場景時引擎拆掉舊場景、建新場景，
// WebGL 上下文和後處理都留著。

export interface MachiSceneContext {
    /** 場景自己的一份材質（場景拆掉時一起銷燬），與引擎共用 ColorBlend。 */
    materials: MachiMaterials;
    blend: MachiColorBlend;
    /** 場景自己的幾何快取（場景拆掉時一起銷燬）。 */
    geometryCache: MachiGeometryCache;
    song: MachiSongContext;
    previewMode: boolean;
    /** 場景裡的東西動了，下一幀重畫陰影圖（開關門）。 */
    invalidateShadows: () => void;
}

/** 換歌、換主題時重畫招牌要的東西。 */
export interface MachiSceneContent {
    song: MachiSongContext;
    theme: Theme;
    palette: MachiPalette;
    font: MachiFont;
    /** 主題圖示（已載入、已規範化的名字），可能是空的。 */
    icons: string[];
    fallbacks: readonly string[];
}

export interface MachiSceneFrame {
    songTime: number;
    ambientTime: number;
    delta: number;
    staticMode: boolean;
    /** 靜態模式或暫停：換牌面不做動畫。 */
    immediate: boolean;
    showText: boolean;
    seed: string | number;
    lines: readonly Line[];
    /** 此刻的牌面；牌面變了時 targetChanged 為 true。 */
    target: MachiBoardTarget;
    targetChanged: boolean;
    /** 下一行快到了：空閒時先畫好。 */
    preheat: MachiBoardTarget | null;
    /** 副歌權重（平滑後）、音訊包絡、招牌閃爍（亮度倍數）。 */
    chorus: number;
    audio: number;
    flicker: number;
    /** 雨量（0..1 附近，音訊與副歌推它）。 */
    rain: number;
    /** 每個視窗有車開過的機率。 */
    trafficChance: number;
    /** 時間與天氣此刻的狀態（漸變中的），和由它推出的燈游標量（人造光、路燈……）。 */
    environment: MachiEnvironmentState;
    look: MachiEnvironmentLook;
    /** 每個世界單位多少畫素（粒子按它定大小）。 */
    pixelsPerUnit: number;
    /** 後處理的氛圍引數：場景填霧裡的兩處燈（位置與顏色）。 */
    atmosphere: MachiAtmosphereFrame;
    /** 智慧動感模式這一幀的量（engine/beatFx.ts）：霓虹、暖色燈的亮度倍數，光斑的一跳，歌詞屏的閃拍。 */
    beat: MachiBeatFrame;
}

export interface MachiScene {
    /** 場景的整棵樹（已合批的靜態部分 + 燈、招牌、會動的東西）。 */
    readonly root: THREE.Group;
    readonly framing: MachiCameraFraming;
    readonly weather: MachiWeatherLayout;
    /** 倒影的映象平面高度。 */
    readonly reflectionPlaneY: number;
    /** 路面與場地 / 人行道的頂面：引擎給它們裝溼地面材質。 */
    readonly surfaces: { road: THREE.Mesh[]; lot: THREE.Mesh[] };
    /** 水窪噪聲的平移與覆蓋量（按歌變）。 */
    readonly puddles: { offset: [number, number]; amount: number };
    /** 歌詞屏的中心：景深對焦在歌詞上時對著它。 */
    readonly focusPoint: THREE.Vector3;
    setContent(content: MachiSceneContent): void;
    swapSong(song: MachiSongContext, content: MachiSceneContent): void;
    direct(frame: MachiSceneFrame): void;
    /** 插值後的顏色寫回場景的材質、燈、例項色。 */
    syncColors(): void;
    /** 場景裡有動畫在走（換牌面）：暫停時也要繼續出幀。 */
    readonly busy: boolean;
    /** 換了一首 seed 不同的歌時整個場景重建（車位、車色這些建場景時按 seed 定死的東西）。 */
    readonly rebuildsForSeed?: boolean;
    /** 除錯鉤子用：從氛圍時間 from 往後找下一輛開到路中間的車。 */
    nextCar?(from: number, seed: string | number, chance: number): number | null;
    dispose(): void;
}

export interface MachiSceneDefinition {
    /** 場景自己的顏色（牆、貨架……）。 */
    resolveArt: MachiArtResolver;
    create(context: MachiSceneContext): MachiScene;
}
