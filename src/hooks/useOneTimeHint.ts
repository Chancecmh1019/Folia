import { useEffect, useState } from 'react';

// src/hooks/useOneTimeHint.ts
// 一次性引導提示：某個 key 第一次被使用時返回 true，並把"已展示"寫進 localStorage，
// 之後同一個 key 不再提示。localStorage 不可用時（隱私模式、非瀏覽器環境）靜默降級為不提示，
// 避免每次進入檢視都重複打擾。

const hasSeenHint = (key: string): boolean => {
    try {
        return localStorage.getItem(key) === '1';
    } catch {
        return true;
    }
};

export const useOneTimeHint = (key: string): boolean => {
    const [shouldHint] = useState(() => !hasSeenHint(key));

    useEffect(() => {
        if (!shouldHint) return;
        try {
            localStorage.setItem(key, '1');
        } catch {
            // 寫不進去就只在本次會話提示一次，不影響功能
        }
    }, [key, shouldHint]);

    return shouldHint;
};

export default useOneTimeHint;
