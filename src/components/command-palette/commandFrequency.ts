// src/components/command-palette/commandFrequency.ts
// 命令使用頻次，用來給「常用但不在最近列表裡」的命令一點排序加成。
//
// 與 recentCommands.ts 完全分開，用獨立的 localStorage 鍵：那份 MRU 列表的形狀和語義一個字
// 都不動，頻次資料缺失或損壞時加成恆為 0，也就是今天的行為。
//
// 加成只加到 `score`，也就是比較器的**第三個**鍵。比較器第二步在任一方出現在最近列表裡且名次
// 不同時就短路返回，而名次是唯一的，所以第三步只在雙方都不在最近列表裡時才會被執行——
// 頻次因此只可能重排兩條都沒最近用過的命令，最近使用的排序規則不受任何影響。
// test/unit/command-palette/commandFrequency.test.ts 用屬性測試把這條釘住。

const STORAGE_KEY = 'command_palette_frequency_v1';

/** 14 天減半。用得再多的命令，幾週不碰也該讓位給新習慣。 */
const HALF_LIFE_MS = 14 * 24 * 60 * 60 * 1000;
/** 衰減是惰性的：只在寫入時跑，且距上次衰減超過一天才跑。不上定時器，不進渲染。 */
const DECAY_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** 計數飽和值，防止某條命令的分數無限膨脹。 */
const MAX_COUNT = 32;
/** 只跟蹤最常用的這些條，其餘在寫入時修剪掉。 */
const MAX_TRACKED_COMMANDS = 64;
/** 衰減後低於這個值就丟棄，免得字典裡堆滿趨近於零的殘留。 */
const MIN_KEPT_COUNT = 0.5;
/** 加成硬上限。它跨不了檔（檔位先比），檔內也只夠翻轉有限的差距。 */
export const FREQUENCY_BONUS_MAX = 12;

export type CommandFrequencyState = {
    v: 1;
    /** 上次執行衰減的時刻（ms epoch）。 */
    anchor: number;
    counts: Record<string, number>;
};

export const createEmptyCommandFrequencyState = (now = Date.now()): CommandFrequencyState => ({
    v: 1,
    anchor: now,
    counts: {},
});

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const parseState = (raw: string | null, now: number): CommandFrequencyState => {
    if (!raw) {
        return createEmptyCommandFrequencyState(now);
    }

    try {
        const parsed = JSON.parse(raw);
        if (!parsed || parsed.v !== 1 || typeof parsed.counts !== 'object' || parsed.counts === null) {
            return createEmptyCommandFrequencyState(now);
        }

        const counts: Record<string, number> = {};
        Object.entries(parsed.counts as Record<string, unknown>).forEach(([commandId, count]) => {
            if (isFiniteNumber(count) && count > 0) {
                counts[commandId] = Math.min(count, MAX_COUNT);
            }
        });

        return {
            v: 1,
            anchor: isFiniteNumber(parsed.anchor) ? parsed.anchor : now,
            counts,
        };
    } catch {
        return createEmptyCommandFrequencyState(now);
    }
};

export const readCommandFrequencyState = (now = Date.now()): CommandFrequencyState => {
    if (typeof window === 'undefined') {
        return createEmptyCommandFrequencyState(now);
    }
    return parseState(window.localStorage.getItem(STORAGE_KEY), now);
};

const writeCommandFrequencyState = (state: CommandFrequencyState) => {
    if (typeof window === 'undefined') {
        return;
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
};

/** 半衰期衰減 + 修剪。匯出是為了讓測試能用假時鐘直接驗它。 */
export const decayCommandFrequencyState = (
    state: CommandFrequencyState,
    now: number,
): CommandFrequencyState => {
    const elapsed = now - state.anchor;
    if (elapsed < DECAY_INTERVAL_MS) {
        return state;
    }

    const factor = 0.5 ** (elapsed / HALF_LIFE_MS);
    const counts: Record<string, number> = {};
    Object.entries(state.counts).forEach(([commandId, count]) => {
        const next = count * factor;
        if (next >= MIN_KEPT_COUNT) {
            counts[commandId] = next;
        }
    });

    return { v: 1, anchor: now, counts };
};

const prune = (counts: Record<string, number>): Record<string, number> => {
    const entries = Object.entries(counts);
    if (entries.length <= MAX_TRACKED_COMMANDS) {
        return counts;
    }
    return Object.fromEntries(
        entries.sort((a, b) => b[1] - a[1]).slice(0, MAX_TRACKED_COMMANDS),
    );
};

/**
 * 記一次使用，返回新狀態。每條已執行的命令寫一次 localStorage —— 不是每擊鍵，不是每渲染。
 */
export const recordCommandUse = (
    commandId: string,
    state: CommandFrequencyState,
    now = Date.now(),
): CommandFrequencyState => {
    const decayed = decayCommandFrequencyState(state, now);
    const counts = { ...decayed.counts };
    counts[commandId] = Math.min((counts[commandId] ?? 0) + 1, MAX_COUNT);

    const next: CommandFrequencyState = { v: 1, anchor: decayed.anchor, counts: prune(counts) };
    writeCommandFrequencyState(next);
    return next;
};

/**
 * 分數加成，log 縮放：第 3 次使用的邊際收益遠大於第 30 次。
 * 恆在 [0, FREQUENCY_BONUS_MAX] 內，任何輸入都不會越界。
 */
export const getCommandFrequencyBonus = (
    counts: Record<string, number>,
    commandId: string,
): number => {
    const count = counts[commandId];
    if (!isFiniteNumber(count) || count <= 0) {
        return 0;
    }
    const saturated = Math.min(count, MAX_COUNT);
    const ratio = Math.log1p(saturated) / Math.log1p(MAX_COUNT);
    return Math.round(FREQUENCY_BONUS_MAX * Math.min(1, ratio));
};
