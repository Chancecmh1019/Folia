import { type PonderTargetId } from '../../types/ponder';

// src/utils/ponder/ponderSeenRecord.ts
// 「已看過哪些思索」的序列化。純字串 ↔ Set，localStorage 的呼叫留在 store 裡。
//
// 容錯方向是刻意選的：讀壞了當作「沒看過」而不是「已看過」。過度提示只是囉嗦，
// 而錯誤地認定已看過會讓這個功能對那個使用者徹底消失。

const SEPARATOR = ',';

/** 防止異常寫入把這個鍵撐爆；首批只有 6 個 target，留足餘量。 */
const MAX_ENTRIES = 64;

export const parsePonderSeen = (raw: string | null | undefined): Set<string> => {
    if (!raw) {
        return new Set();
    }
    return new Set(
        raw.split(SEPARATOR)
            .map(entry => entry.trim())
            .filter(Boolean)
            .slice(0, MAX_ENTRIES),
    );
};

export const serializePonderSeen = (seen: ReadonlySet<string>): string =>
    [...seen].slice(0, MAX_ENTRIES).join(SEPARATOR);

/** 加一個並返回新集合；已存在時返回原集合，省掉一次無意義的寫入。 */
export const withPonderSeen = (seen: ReadonlySet<string>, targetId: PonderTargetId): Set<string> | null => {
    if (seen.has(targetId)) {
        return null;
    }
    const next = new Set(seen);
    next.add(targetId);
    return next;
};
