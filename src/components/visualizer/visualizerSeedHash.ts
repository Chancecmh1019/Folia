// Copyright (c) 2026 chthollyphile
// src/components/visualizer/visualizerSeedHash.ts
// 各模式共用的確定性雜湊：FNV-1a 字串雜湊、帶鹽的數字種子混合、按元素下標取 0..1 抖動、按 key 播種的隨機流。
// 不依賴全域性隨機狀態，seek、重建、預熱都得到同一幀。sonnet / tempera / lumiere / hanabi 的 *Random.ts 都從這裡取。

/** FNV-1a 32 位字符串散列。 */
export const hashVisualizerSeed = (value: string): number => {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
        hash ^= value.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
};

/** 把數字種子與鹽混合，讓不同子系統（版式、裝飾、逐字抖動）互不相關。 */
export const mixVisualizerSeed = (seed: number, salt: number) => (
    Math.imul((Math.trunc(seed) ^ salt) >>> 0, 2654435761) >>> 0
);

/** 按元素下標取確定性的 0..1 抖動。 */
export const visualizerHash01 = (seed: number, index: number, salt: number) => (
    mixVisualizerSeed(seed + Math.imul(index + 1, 97), salt) / 4294967296
);

/**
 * 按 key 播種、可連續取值的隨機流：mulberry32，32 位狀態，週期 2^32，對裝飾用的隨機足夠。數字種子直接當狀態，
 * 字串種子先經 FNV-1a 雜湊。繪光、花火的編譯與場景建置裡的隨機量都從這裡取。
 */
export const createVisualizerRng = (seed: string | number) => {
    let state = typeof seed === 'number' ? seed >>> 0 : hashVisualizerSeed(seed);
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

/**
 * 與 createVisualizerRng(seed) 同一條流，但從第 skip 個值之後開始：mulberry32 每取一次狀態加一個常數，跳過是 O(1)。
 */
export const createVisualizerRngAt = (seed: string | number, skip: number) => {
    const state = typeof seed === 'number' ? seed >>> 0 : hashVisualizerSeed(seed);
    return createVisualizerRng((state + Math.imul(skip, 0x6d2b79f5)) >>> 0);
};
