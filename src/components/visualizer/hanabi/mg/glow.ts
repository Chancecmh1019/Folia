// Copyright (c) 2026 chthollyphile
import { createBloomFilter, type BloomFilter } from '../../pixi/bloomFilter';
import type { PixiModule } from '../types';

// src/components/visualizer/hanabi/mg/glow.ts
// 煙花層的輝光：複用共享的 dual-filter bloom（pixi/bloomFilter.ts：亮部提取 → 逐級降取樣 → 上取樣疊加），引數調成花火的「熱芯 + 寬光暈」。
// 只在 tuning.glow > 0 時由 scene 掛到煙花層上；強度隨 tuning 變化時調 setHanabiGlow，不必重建。
// 濾鏡區域跟著煙花層的包圍盒走，剛升空的一顆火星只有一兩個畫素寬：共享 bloom 在一級都降不了時原樣透傳，不會讓整幀中斷。

const BASE = {
    strength: 1.1,
    threshold: 0.2,
    knee: 0.25,
    levels: 5,
    spread: 0.85,
    tint: [1, 0.96, 0.9] as [number, number, number],
};

export interface HanabiGlowQuality {
    /** filter 解析度：null = 跟渲染解析度（滿畫質）；畫質檔降了時是降過的數值（hanabiTuning.ts）。 */
    resolution: number | null;
    /** 相對滿畫質少降幾級（解析度降了 2^k 倍就少 k 級，輝光寬度不變）。 */
    levelDrop: number;
}

/** amount = tuning.glow（0..2）；padding 讓光暈能暈出煙花層的包圍盒（邏輯畫素）。 */
export const createHanabiGlow = (
    pixi: PixiModule,
    amount: number,
    quality: HanabiGlowQuality = { resolution: null, levelDrop: 0 },
    padding = 48,
): BloomFilter => {
    const filter = createBloomFilter(pixi, {
        ...BASE,
        strength: BASE.strength * Math.max(0, amount),
        levels: Math.max(1, BASE.levels - quality.levelDrop),
        padding,
    });
    // 滿畫質跟渲染解析度：Pixi 的 Filter 預設 resolution 是 1，1.5× / 2× 渲染時煙花層會先畫成 1× 再被拉伸（lumisynth 在
    // 共享 bloom 裡設，folia 的共享 bloom 由各自的執行時設：繪光在 lumiereGroupFilters，花火在這裡）。降檔時按畫質檔的數值。
    filter.resolution = quality.resolution ?? 'inherit';
    return filter;
};

export const setHanabiGlow = (filter: BloomFilter, amount: number) => {
    filter.options.strength = BASE.strength * Math.max(0, amount);
};
