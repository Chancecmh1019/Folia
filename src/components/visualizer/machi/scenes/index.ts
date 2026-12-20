import type { MachiSceneId } from '../types';
import { KONBINI_SCENE } from './konbini/konbiniScene';
import { KOWLOON_SCENE } from './kowloon/kowloonScene';
import { STATION_SCENE } from './station/stationScene';
import type { MachiSceneDefinition } from './types';

// src/components/visualizer/machi/scenes/index.ts
// 町景的場景表：場景 id → 場景定義。場景都跟執行時在同一個按需載入的塊裡。

export const MACHI_SCENES: Record<MachiSceneId, MachiSceneDefinition> = {
    konbini: KONBINI_SCENE,
    station: STATION_SCENE,
    kowloon: KOWLOON_SCENE,
};
