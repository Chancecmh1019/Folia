import { useEffect, useRef } from 'react';
import type { LibrarySuiteChromeHandler, LibrarySuiteChromeHandlers } from './suiteChrome.contract';
import { registerLibrarySuiteChrome } from './useLibrarySuiteChromeStore';

// src/library/core/suite/useLibrarySuiteChromeRegistration.ts
// 把一套 suite 的外觀動作交給命令面板（B2），做法與 useLibraryArtistSurfaceRegistration 相同：只在可互動時註冊，
// isInteractive 變假或元件解除安裝（換 suite 時隨元件解除安裝）就登出；面板拿到的控制程式碼經 latest-ref 讀最近一次渲染的
// handlers，不讀註冊那一刻的閉包，handlers 每次渲染換新物件也不會重新註冊。
// 動作的後設資料（文案、關鍵詞、執行鍵）在 manifest 的 chromeActions 裡，這裡只有實現。

/** 自有屬性才算實現（handlers 是普通物件，`constructor` 之類的原型鍵不是動作）。 */
const handlerOf = (handlers: LibrarySuiteChromeHandlers, actionId: string): LibrarySuiteChromeHandler | null => (
    Object.prototype.hasOwnProperty.call(handlers, actionId) ? handlers[actionId] : null
);

export const useLibrarySuiteChromeRegistration = ({
    suiteId,
    isInteractive,
    handlers,
}: {
    /** 註冊方所屬的 suite（manifest 的 id）：命令面板只讓這套 suite 宣告的外觀動作可用。 */
    suiteId: string;
    /** 只有使用者正看著的那套外觀釋出動作。 */
    isInteractive: boolean;
    /** 動作 id → 實現；可以每次渲染給新物件。 */
    handlers: LibrarySuiteChromeHandlers;
}) => {
    // 渲染時賦值而不是在 effect 裡：effect 之前的窗口裡面板會讀到上一次渲染的閉包。
    const latestRef = useRef(handlers);
    latestRef.current = handlers;

    useEffect(() => {
        if (!isInteractive) return undefined;
        return registerLibrarySuiteChrome({
            suiteId,
            isAvailable: (actionId) => handlerOf(latestRef.current, actionId)?.isAvailable() ?? false,
            run: (actionId) => {
                const handler = handlerOf(latestRef.current, actionId);
                // 執行時再問一次：面板開啟後狀態可能已經變了（執行模式按鍵直達，不經過列表）。
                if (!handler?.isAvailable()) return false;
                handler.run();
                return true;
            },
        });
    }, [isInteractive, suiteId]);
};
