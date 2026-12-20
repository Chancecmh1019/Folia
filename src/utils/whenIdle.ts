// src/utils/whenIdle.ts
// 等頁面空下來再做一件事：有 requestIdleCallback 用它（最多等 timeout），沒有（WebKit）就用一個短定時器。

/** 頁面空下來時跑 run，最晚 timeout 毫秒後。返回的函式把它撤掉。 */
export const whenIdle = (run: () => void, timeout = 500): (() => void) => {
    if (typeof window.requestIdleCallback !== 'function') {
        const timer = window.setTimeout(run, 50);
        return () => window.clearTimeout(timer);
    }
    const idle = window.requestIdleCallback(run, { timeout });
    return () => window.cancelIdleCallback(idle);
};
