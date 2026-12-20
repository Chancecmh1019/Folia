import { useCallback, useEffect, useRef, useState } from 'react';
import {
    getLibraryBrowseSession,
    getLibrarySessionGeneration,
    registerLibrarySessionFlush,
    useLibraryBrowseSessionStore,
} from '../../core/shared/useLibraryBrowseSessionStore';

// src/library/suites/bravais/useBravaisSessionFocus.ts
// 集合頁的焦點寫回瀏覽會話（與 TUI 的 useLibraryTuiFocus 同一套約定）：stage 每次挪鍵盤焦點就經層描述的
// onFocusEntry 告訴 surface（離散、低頻），surface 只記在 ref 裡；壓入巢狀層之前寫一次（persist），換 suite 的沖刷與
// 解除安裝時再寫一次（flush）——後兩者只在使用者在這裡動過焦點時寫，而且掛載以來會話被清過（點了返回按鈕 = 完成）就不寫。

export const useBravaisSessionFocus = (sessionKey: string) => {
    const [initialKey] = useState(() => getLibraryBrowseSession(sessionKey).focusedEntryKey);
    const currentRef = useRef<string | null>(initialKey);
    const touchedRef = useRef(false);
    const mountGenerationRef = useRef(getLibrarySessionGeneration(sessionKey));

    const noteFocus = useCallback((key: string | null) => {
        currentRef.current = key;
        touchedRef.current = true;
    }, []);

    /** 開啟巢狀的專輯 / 歌手、播放之前：把這一項寫回會話（返回時焦點回到它）。 */
    const persistFocus = useCallback((key?: string | null) => {
        if (key !== undefined) currentRef.current = key;
        touchedRef.current = true;
        useLibraryBrowseSessionStore.getState().setFocusedEntry(sessionKey, currentRef.current);
    }, [sessionKey]);

    const flushFocus = useCallback(() => {
        if (!touchedRef.current || !currentRef.current) return;
        if (getLibrarySessionGeneration(sessionKey) !== mountGenerationRef.current) return;
        useLibraryBrowseSessionStore.getState().setFocusedEntry(sessionKey, currentRef.current);
    }, [sessionKey]);

    useEffect(() => registerLibrarySessionFlush(sessionKey, flushFocus), [flushFocus, sessionKey]);
    useEffect(() => flushFocus, [flushFocus]);

    return { initialKey, noteFocus, persistFocus };
};
