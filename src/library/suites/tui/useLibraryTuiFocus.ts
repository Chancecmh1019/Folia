import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CollectionView } from '../../core/collection/useCollectionView';
import { resolveRowAfterRemoval } from '../../core/collection/collectionEntries';
import {
    getLibraryBrowseSession,
    getLibrarySessionGeneration,
    registerLibrarySessionFlush,
    useLibraryBrowseSessionStore,
} from '../../core/shared/useLibraryBrowseSessionStore';

// src/library/suites/tui/useLibraryTuiFocus.ts
// TUI 的焦點按條目鍵記，而不是按行號：篩選變了、分頁追加了，同一首仍是同一首；
// 焦點那首不在當前行裡時落到第一行。初值取自瀏覽會話（例如剛從網格切過來）。
// 例外是刪除：焦點條目被刪掉（或被替換）之後，焦點落在原位置的下一行，刪的是最後一行就落到上一行
// （core/collection/collectionEntries 的 resolveRowAfterRemoval）。
// 寫回會話（P4.4）：播放、壓入巢狀的專輯 / 歌手頁之前寫一次（persistFocus），換 suite 的沖刷與解除安裝時再寫一次
// （flushFocus）——後兩者只在使用者在這裡動過焦點時才寫：沒動過就寫，會把會話裡的焦點（例如網格記下的那首、
// 還沒分頁到的那首）蓋成第一行。

/** 一次刪除發起時的焦點：它從行裡消失時據此換算新焦點。 */
type PendingRemovalFocus = {
    key: string;
    row: number;
    rowKeys: readonly string[];
    /** 發起時的篩選：篩選變了，消失就不是刪除造成的。 */
    query: string;
};

export const useLibraryTuiFocus = (sessionKey: string, view: CollectionView, committedQuery = '') => {
    /** 每一行對應的展示下標（在 view.displayTracks 裡）。 */
    const rowDisplayIndexes = useMemo(
        () => view.matchIndexes ?? view.displayTracks.map((_, index) => index),
        [view.displayTracks, view.matchIndexes],
    );
    const rowKeys = useMemo(
        () => rowDisplayIndexes.map(index => view.entryKeyAt(index) ?? ''),
        [rowDisplayIndexes, view],
    );

    const [focusedKey, setFocusedKey] = useState<string | null>(() => getLibraryBrowseSession(sessionKey).focusedEntryKey);
    const focusedKeyRef = useRef(focusedKey);
    focusedKeyRef.current = focusedKey;

    const [removal, setRemoval] = useState<PendingRemovalFocus | null>(null);

    // 焦點條目在刪除之後消失：換算成原位置的下一行。渲染時就用換算結果（不閃到第一行），隨後寫回狀態。
    let effectiveKey = focusedKey;
    const foundKey = focusedKey ? rowKeys.indexOf(focusedKey) : -1;
    const settlesRemoval = Boolean(removal)
        && removal!.key === focusedKey
        && removal!.query === committedQuery
        && foundKey < 0
        && removal!.rowKeys !== rowKeys;
    if (settlesRemoval) {
        const row = resolveRowAfterRemoval(removal!.rowKeys, removal!.row, rowKeys);
        effectiveKey = row >= 0 ? rowKeys[row] : null;
    }
    useLayoutEffect(() => {
        if (!settlesRemoval) return;
        setFocusedKey(effectiveKey);
        setRemoval(null);
    }, [effectiveKey, settlesRemoval]);

    const found = effectiveKey ? rowKeys.indexOf(effectiveKey) : -1;
    const focusedRow = rowKeys.length === 0 ? -1 : Math.max(found, 0);
    // 此刻真正落在哪一項（焦點那首不在行裡時是第一行）：解除安裝時按它寫回。
    const currentKeyRef = useRef<string | null>(null);
    currentKeyRef.current = focusedRow >= 0 ? rowKeys[focusedRow] || null : null;
    /** 使用者在這裡動過焦點（移動、點選、刪除、播放 / 開啟）。 */
    const touchedRef = useRef(false);
    /** 掛載時會話的代（見 core/shared/useLibraryBrowseSessionStore）。 */
    const mountGenerationRef = useRef(getLibrarySessionGeneration(sessionKey));

    const moveFocus = useCallback((resolve: (current: number) => number) => {
        if (rowKeys.length === 0) return;
        const next = resolve(Math.max(focusedRow, 0));
        touchedRef.current = true;
        setRemoval(null);
        setFocusedKey(rowKeys[Math.max(0, Math.min(next, rowKeys.length - 1))] ?? null);
    }, [focusedRow, rowKeys]);

    /** 刪除焦點行之前呼叫：它消失時焦點落到原位置的下一行。 */
    const markRemoval = useCallback((row: number) => {
        const key = rowKeys[row];
        if (!key) return;
        touchedRef.current = true;
        setFocusedKey(key);
        setRemoval({ key, row, rowKeys, query: committedQuery });
    }, [committedQuery, rowKeys]);

    /** 刪除沒做成時撤掉標記（做成了不撤：行可能還沒換成新的，等它消失時換算）。 */
    const clearRemoval = useCallback((key: string) => {
        setRemoval(current => (current?.key === key ? null : current));
    }, []);

    const focusRow = useCallback((row: number) => moveFocus(() => row), [moveFocus]);

    /** 把焦點寫回會話（播放、壓入巢狀層之前）；給了行號就寫那一行（例如雙擊的行）。 */
    const persistFocus = useCallback((row: number = focusedRow) => {
        const key = row >= 0 ? rowKeys[row] : focusedKeyRef.current;
        touchedRef.current = true;
        useLibraryBrowseSessionStore.getState().setFocusedEntry(sessionKey, key || null);
    }, [focusedRow, rowKeys, sessionKey]);
    /** 沖刷（換 suite 之前）與解除安裝時用：沒動過焦點、或者還沒有任何行（資料沒到）時什麼都不寫；
     *  掛載以來會話被清過（使用者點了返回按鈕 = 完成，宿主先清會話再返回）時也不寫。 */
    const flushFocus = useCallback(() => {
        if (!touchedRef.current || !currentKeyRef.current) return;
        if (getLibrarySessionGeneration(sessionKey) !== mountGenerationRef.current) return;
        useLibraryBrowseSessionStore.getState().setFocusedEntry(sessionKey, currentKeyRef.current);
    }, [sessionKey]);

    useEffect(() => registerLibrarySessionFlush(sessionKey, flushFocus), [flushFocus, sessionKey]);
    // 解除安裝時（壓入下一層、返回、換 suite）也寫一次：回來時焦點還在這一項上。
    useEffect(() => flushFocus, [flushFocus]);

    return { rowDisplayIndexes, rowKeys, focusedRow, moveFocus, focusRow, persistFocus, markRemoval, clearRemoval };
};
