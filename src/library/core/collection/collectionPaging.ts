// src/library/core/collection/collectionPaging.ts
// 分頁追加的去重規則：後續頁裡已出現過的 key 丟棄，先到先得、保持順序。
// 原在 components/folia-grid/progressiveGrid.ts；補頁迴圈要搬進 services，不能反向 import 元件目錄。

export const appendUniqueByKey = <T>(
    current: readonly T[],
    incoming: readonly T[],
    getKey: (item: T, index: number) => string
): T[] => {
    const seen = new Set(current.map((item, index) => getKey(item, index)));
    const next = [...current];
    incoming.forEach((item, index) => {
        const key = getKey(item, current.length + index);
        if (seen.has(key)) return;
        seen.add(key);
        next.push(item);
    });
    return next;
};
