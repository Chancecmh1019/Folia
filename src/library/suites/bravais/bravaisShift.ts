import type { CollectionNavigationOrigin } from '../../core/collection/collection.contract';
import type { LibraryNavigationContext } from '../../core/suite/suite.contract';
import type { BravaisLayer } from './bravaisLayer';

// src/library/suites/bravais/bravaisShift.ts
// 換層的種類（設計稿 §7 轉場語法，B11 補齊來源）：純規則，useBravaisDisplay 按它選翻牌 / 波次。
// - push / back：深度變深 / 變淺，從起點磁貼 / 縫翻牌；
// - replace：同一深度換了層（首頁換頁籤，整牆出場 → 入場）；
// - enter：從搜尋頁或播放頁開啟集合（origin 為 search / player，下面沒有首頁牆）——整牆入場到集合層，沒有起點磁貼；
// - exit：從這樣開啟的集合回到來源（深度回到 0）——整牆出場（下面的首頁層在搜尋頁 / 淡出的首頁之下落回）。
// 另外判斷「同一個鍵、不同深度」算不算換層：N1 只摺疊緊鄰往返，棧裡可以有重複的集合（A › B › A），麵包屑從第 3 層
// 跳回第 1 層時宿主不換 surface（同一個 collectionKey），層描述可能還是同一個物件，只有深度變了。

export type BravaisShiftKind = 'push' | 'back' | 'replace' | 'enter' | 'exit';

/** 從這裡開啟的集合下面沒有首頁牆（搜尋頁 / 播放頁）。 */
export const isSourceOrigin = (origin: CollectionNavigationOrigin | null | undefined) => origin === 'search' || origin === 'player';

/** 深度變化 → 換層種類。origin 分別是換層前（顯示著的那一層開啟時）與換層後的導航來源。 */
export const resolveShiftKind = ({
    fromDepth,
    toDepth,
    fromOrigin,
    toOrigin,
}: {
    fromDepth: number;
    toDepth: number;
    fromOrigin: CollectionNavigationOrigin | null;
    toOrigin: CollectionNavigationOrigin | null;
}): BravaisShiftKind => {
    if (toDepth > fromDepth) return fromDepth === 0 && isSourceOrigin(toOrigin) ? 'enter' : 'push';
    if (toDepth < fromDepth) return toDepth === 0 && isSourceOrigin(fromOrigin) ? 'exit' : 'back';
    return 'replace';
};

/**
 * store 給的層正是導航此刻的那一層（首頁層在深度 0；集合 / 歌手層的鍵等於導航棧頂的鍵）。只有對得上時，「鍵沒變、
 * 深度變了」才算換層——換層交接的那一拍 store 裡還是上一層的登記（鍵對不上），要等新層到了再換。
 * 沒有 trail（舊呼叫方）時深度大於 0 一律對不上，保持只按鍵換層的舊行為。
 */
export const layerMatchesNavigation = (layer: BravaisLayer, navigation: Pick<LibraryNavigationContext, 'depth' | 'trail'>) => (
    navigation.depth === 0
        ? layer.surface === 'home'
        : layer.surface !== 'home' && navigation.trail?.[navigation.depth - 1]?.key === layer.key
);
