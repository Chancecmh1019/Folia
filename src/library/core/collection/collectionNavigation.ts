import type { CollectionNavigationSnapshot, GridViewCollectionDescriptor } from './collection.contract';
import type { LibraryNavigationCrumb } from '../suite/suite.contract';
import { collectionKey } from './collectionIdentity';

// src/library/core/collection/collectionNavigation.ts
// 集合導航棧的純規則（N1）：進入一個集合時棧怎麼變（只摺疊緊鄰往返），麵包屑跳層之後的棧，以及歷史日誌比較記錄用的
// 「同一個位置 / 同一次瀏覽」。store 的 push、宿主（安排轉場）與導航層（hooks/useAppNavigation）共用同一份判斷。
//
// 為什麼只摺疊緊鄰往返、不無條件去環：在歌手頁和專輯頁之間來回點（X → Y → X）是最常見的「越點越深」，折成一次返回
// 就夠了；而 A → B → C → D → E 再點 B 時退回 B 會丟掉 C、D、E，使用者接著按返回期待回到 E。所以只有要進入的集合正好
// 是上一層（倒數第二層）時當作返回，其餘照常壓棧——棧裡可以有重複的集合，深度不設上限。

/**
 * 進入一個集合的結果：
 * - push：壓一層，snapshot 是壓完之後的棧；
 * - back：它正好是上一層（stack[depth-2]），當作一次返回。to 是返回之後的棧（彈掉棧頂）；導航層走應用內返回的路徑
 *   （有歷史就 history.back()），store 自己不動；
 * - noop：沒有開啟的棧，或它就是棧頂（詳情頁裡指向自己所屬集合的連結）。
 */
export type CollectionPushDecision =
    | { kind: 'push'; snapshot: CollectionNavigationSnapshot }
    | { kind: 'back'; to: CollectionNavigationSnapshot }
    | { kind: 'noop' };

const NOOP: CollectionPushDecision = Object.freeze({ kind: 'noop' });

/** 進入 collection 時導航棧該怎麼變（按 collectionKey 比較）：棧頂相同 → noop，倒數第二層相同 → back，其餘 → push。 */
export const resolveCollectionPush = (
    snapshot: CollectionNavigationSnapshot | null,
    collection: GridViewCollectionDescriptor,
): CollectionPushDecision => {
    if (!snapshot || snapshot.stack.length === 0) return NOOP;
    const key = collectionKey(collection);
    const depth = snapshot.stack.length;
    if (collectionKey(snapshot.stack[depth - 1]) === key) return NOOP;
    if (depth >= 2 && collectionKey(snapshot.stack[depth - 2]) === key) {
        return { kind: 'back', to: { ...snapshot, stack: snapshot.stack.slice(0, -1) } };
    }
    return {
        kind: 'push',
        snapshot: { ...snapshot, stack: [...snapshot.stack, collection] },
    };
};

/**
 * 跳到第 depth 層（麵包屑點選）之後的棧：depth 是保留的層數，0 表示整個關掉（結果為 null）。棧裡有重複的集合時，
 * 按位置算：點哪一項就退到哪一層。depth 不是比當前更淺的整數（等於或深於當前、負數、小數）時返回 undefined，
 * 呼叫方什麼都不做。
 */
export const resolveCollectionPopTo = (
    snapshot: CollectionNavigationSnapshot | null,
    depth: number,
): CollectionNavigationSnapshot | null | undefined => {
    if (!snapshot || !Number.isInteger(depth) || depth < 0 || depth >= snapshot.stack.length) return undefined;
    if (depth === 0) return null;
    return { ...snapshot, stack: snapshot.stack.slice(0, depth) };
};

/**
 * 導航棧投影成麵包屑（B11）：每一層的 collectionKey、名字與型別，自底向上按位置排列（重複的集合各佔一項）。
 * 沒有開啟的棧時是空陣列。純投影，名字取描述裡的 name（缺了就是空串，由 suite 決定怎麼顯示）。
 */
export const projectNavigationTrail = (
    snapshot: CollectionNavigationSnapshot | null | undefined,
): LibraryNavigationCrumb[] => (snapshot?.stack ?? []).map(collection => ({
    key: collectionKey(collection),
    name: typeof collection.name === 'string' ? collection.name : '',
    type: collection.type,
}));

/** 兩份快照是不是同一個位置：都為空，或同 origin、同深度、逐層 collectionKey 一致（描述裡的其它欄位不比）。 */
export const isSameCollectionPath = (
    a: CollectionNavigationSnapshot | null | undefined,
    b: CollectionNavigationSnapshot | null | undefined,
): boolean => {
    const aEmpty = !a || a.stack.length === 0;
    const bEmpty = !b || b.stack.length === 0;
    if (aEmpty || bEmpty) return aEmpty && bEmpty;
    return a.origin === b.origin
        && a.stack.length === b.stack.length
        && a.stack.every((collection, index) => collectionKey(collection) === collectionKey(b.stack[index]));
};

/** 兩份快照是不是同一次集合瀏覽：同 origin、同一個根集合（深度不論）。 */
export const isSameCollectionVisit = (
    a: CollectionNavigationSnapshot | null | undefined,
    b: CollectionNavigationSnapshot | null | undefined,
): boolean => Boolean(
    a && b && a.stack.length > 0 && b.stack.length > 0
    && a.origin === b.origin
    && collectionKey(a.stack[0]) === collectionKey(b.stack[0]),
);
