// Copyright (c) 2026 chthollyphile
import { createVisualizerRng, createVisualizerRngAt } from '../visualizerSeedHash';

// src/components/visualizer/lumiere/lumiereRandom.ts
// 繪光的確定性隨機數：按 key 播種的 mulberry32 流（key 先經 FNV-1a 雜湊）。場景建置與編譯裡的隨機量
// 全部從這裡取，同一首歌同一個種子永遠得到同一幀——seek、重建、預熱都不會改變畫面。
// 流本身與花火共用 visualizerSeedHash 的 createVisualizerRng。

/** mulberry32：32 位狀態，週期 2^32，對裝飾用的隨機足夠。數字種子直接當狀態，字串種子先雜湊。 */
export const createRng = createVisualizerRng;

/**
 * 與 createRng(seed) 同一條流，但從第 skip 個值之後開始：mulberry32 每取一次狀態加一個常數，跳過是 O(1)。
 * 歌詞視窗按需建置某一行時用它直接跳到這一行的起點，拿到的值與從頭順序取完全一樣。
 */
export const createRngAt = createVisualizerRngAt;
