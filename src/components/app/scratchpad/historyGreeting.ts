// src/components/app/scratchpad/historyGreeting.ts
// 速記簿抽屜頂上（頁簽上面）那一句問候：按系統時鐘落在一天裡的哪一段，一段有幾句，每次隨機挑一句。
// 兩種長度：短版幾個字（scratchpad.greetingShort.<段>.v1 … v<GREETING_SHORT_VARIANTS>），窄的抽屜裡用；
// 長版是一整句（scratchpad.greeting.<段>.v1 … v<GREETING_VARIANTS>），展開成畫布時用。幾種語言句數相同。

export type HistoryGreetingSlot = 'lateNight' | 'dawn' | 'morning' | 'noon' | 'afternoon' | 'evening' | 'night';

/** 每一段從幾點開始（本地時間，含這一點）；按時間先後排，零點到第一段之前算深夜。 */
const SLOT_STARTS: readonly [number, HistoryGreetingSlot][] = [
    [0, 'lateNight'],
    [5, 'dawn'],
    [8, 'morning'],
    [11, 'noon'],
    [14, 'afternoon'],
    [18, 'evening'],
    [22, 'night'],
];

/** 這一刻（本地時間）落在哪一段。 */
export const historyGreetingSlot = (at: Date): HistoryGreetingSlot => {
    const hour = at.getHours();
    let slot: HistoryGreetingSlot = 'lateNight';
    for (const [start, name] of SLOT_STARTS) {
        if (hour >= start) slot = name;
    }
    return slot;
};

/** 到下一段開始還有多少毫秒（頁開著跨過一段時換一句）。 */
export const msUntilNextGreetingSlot = (at: Date): number => {
    const hour = at.getHours();
    const nextStart = SLOT_STARTS.find(([start]) => start > hour)?.[0] ?? 24;
    const next = new Date(at);
    next.setHours(nextStart, 0, 0, 0);
    return Math.max(1000, next.getTime() - at.getTime());
};

/** 長版每一段有幾句（文案鍵 v1 … v6）。 */
export const GREETING_VARIANTS = 6;
/** 短版每一段有幾句（文案鍵 v1 … v4）。 */
export const GREETING_SHORT_VARIANTS = 4;

/** 隨機挑一句：返回文案鍵的字尾（v1 … v<count>）。random 給測試換成固定的數。 */
export const pickGreetingVariant = (random: () => number = Math.random, count = GREETING_VARIANTS): string => (
    `v${Math.min(count, Math.floor(random() * count) + 1)}`
);
