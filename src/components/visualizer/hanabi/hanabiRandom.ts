// Copyright (c) 2026 chthollyphile
import { createVisualizerRng } from '../visualizerSeedHash';

// src/components/visualizer/hanabi/hanabiRandom.ts
// 花火的確定性隨機數：按 key 播種的流（visualizerSeedHash 的 mulberry32）。編譯、煙花事件、裝飾件、逐字動畫的
// 隨機量全部從這裡取，每幀畫面只由時間決定——seek、重建、預熱都不會改變畫面。

export const createRng = createVisualizerRng;
