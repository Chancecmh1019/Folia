import { useMemo, useRef } from 'react';

// src/library/suites/bravais/useBravaisPopTo.ts
// 把宿主的 onPopTo（麵包屑跳層，B11）變成層描述上身份穩定的回撥：層描述只在資料變化時換身份，執行時讀最新的宿主回撥。
// 宿主沒給（契約裡是可選的）時為 undefined，麵包屑畫成不可點的文字。

export const useBravaisPopTo = (onPopTo: ((depth: number) => void) | undefined) => {
    const latestRef = useRef(onPopTo);
    latestRef.current = onPopTo;
    const available = Boolean(onPopTo);
    return useMemo(() => (available ? (depth: number) => latestRef.current?.(depth) : undefined), [available]);
};
