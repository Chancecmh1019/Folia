import { useDeferredValue, useEffect, useState } from 'react';

// src/library/core/shared/useCommittedQuery.ts
// 輸入中的篩選詞先防抖再降級為可打斷的渲染：大歌單逐字重算命中集合時，不堵住輸入和動畫。
// 初值就是當前詞——從會話恢復出來的篩選在第一幀就生效，不必等一次防抖。

export const useCommittedQuery = (query: string, delayMs = 80): string => {
    const [debounced, setDebounced] = useState(query);

    useEffect(() => {
        if (query === debounced) return;
        const timeout = setTimeout(() => setDebounced(query), delayMs);
        return () => clearTimeout(timeout);
    }, [debounced, delayMs, query]);

    return useDeferredValue(debounced);
};
