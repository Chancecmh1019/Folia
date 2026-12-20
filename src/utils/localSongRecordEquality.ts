import type { LocalSong } from '../types';

// src/utils/localSongRecordEquality.ts
// Compares local-song records by persisted content so a state patch can skip records that did not change.

const isPlainObject = (value: object): boolean => {
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
};

// 結構化比較純物件與陣列；值為 undefined 的鍵視同不存在（記憶體物件常被賦 undefined，庫裡讀回的則沒有這個鍵）。
// 非純物件（Blob、Date、Map 等）只按引用比較，寧可判成不同多回寫一次，也不漏掉變化。
const isDeepEqual = (left: unknown, right: unknown): boolean => {
    if (Object.is(left, right)) return true;
    if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null) return false;

    if (Array.isArray(left) || Array.isArray(right)) {
        if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
        return left.every((item, index) => isDeepEqual(item, right[index]));
    }
    if (!isPlainObject(left) || !isPlainObject(right)) return false;

    const leftRecord = left as Record<string, unknown>;
    const rightRecord = right as Record<string, unknown>;
    const leftKeys = Object.keys(leftRecord).filter(key => leftRecord[key] !== undefined);
    const rightKeys = Object.keys(rightRecord).filter(key => rightRecord[key] !== undefined);
    if (leftKeys.length !== rightKeys.length) return false;
    return leftKeys.every(key => isDeepEqual(leftRecord[key], rightRecord[key]));
};

/** 兩條本地歌曲記錄的持久化內容是否相同；fileHandle 只存在記憶體裡，不參與比較。 */
export const isSameLocalSongRecord = (left: LocalSong, right: LocalSong): boolean => {
    if (left === right) return true;
    const { fileHandle: _leftHandle, ...leftPersisted } = left;
    const { fileHandle: _rightHandle, ...rightPersisted } = right;
    return isDeepEqual(leftPersisted, rightPersisted);
};
