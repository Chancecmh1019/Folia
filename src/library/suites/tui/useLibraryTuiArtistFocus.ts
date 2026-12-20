import { useCallback, useEffect, useRef, useState } from 'react';
import { artistEntryPane } from '../../core/artist/artistSurface';
import {
    getLibraryBrowseSession,
    getLibrarySessionGeneration,
    registerLibrarySessionFlush,
    useLibraryBrowseSessionStore,
} from '../../core/shared/useLibraryBrowseSessionStore';

// src/library/suites/tui/useLibraryTuiArtistFocus.ts
// TUI 歌手頁的焦點：兩欄（熱門歌曲 / 專輯）各記一個條目鍵（song:… / album:…，與網格認同一個鍵），外加當前在哪一欄。
// 初值取自瀏覽會話（例如剛從網格切過來）；焦點那一項不在當前行裡（篩選變了、專輯還沒分頁到）時落到第一行，
// 等它出現再回到它。播放 / 開啟專輯之前、切換 suite 之前（會話沖刷）和解除安裝時，把當前欄的焦點寫回會話。

export type LibraryTuiArtistPane = 'songs' | 'albums';

export const useLibraryTuiArtistFocus = (sessionKey: string, songKeys: readonly string[], albumKeys: readonly string[]) => {
    const [initialKey] = useState(() => getLibraryBrowseSession(sessionKey).focusedEntryKey);
    const [pane, setPane] = useState<LibraryTuiArtistPane>(() => artistEntryPane(initialKey) ?? 'songs');
    const [songKey, setSongKey] = useState<string | null>(() => (artistEntryPane(initialKey) === 'songs' ? initialKey : null));
    const [albumKey, setAlbumKey] = useState<string | null>(() => (artistEntryPane(initialKey) === 'albums' ? initialKey : null));

    const rowOf = (keys: readonly string[], key: string | null) => (keys.length === 0 ? -1 : Math.max(key ? keys.indexOf(key) : 0, 0));
    const songRow = rowOf(songKeys, songKey);
    const albumRow = rowOf(albumKeys, albumKey);
    const focusedRow = pane === 'songs' ? songRow : albumRow;
    const rowCount = pane === 'songs' ? songKeys.length : albumKeys.length;
    const focusedKey = pane === 'songs' ? songKeys[songRow] ?? null : albumKeys[albumRow] ?? null;
    const focusedKeyRef = useRef(focusedKey);
    focusedKeyRef.current = focusedKey;
    // 使用者在這裡動過焦點（或會話裡本來就有）才寫回：沒動過就寫第一行，會讓網格回來時不再停在介紹卡上。
    const touchedRef = useRef(Boolean(initialKey));
    /** 掛載時會話的代（見 core/shared/useLibraryBrowseSessionStore）。 */
    const mountGenerationRef = useRef(getLibrarySessionGeneration(sessionKey));

    /** 在當前欄裡移動焦點（resolve 拿到當前行號，返回新行號）。 */
    const moveFocus = useCallback((resolve: (current: number) => number) => {
        const keys = pane === 'songs' ? songKeys : albumKeys;
        if (keys.length === 0) return;
        touchedRef.current = true;
        const next = keys[Math.max(0, Math.min(resolve(Math.max(focusedRow, 0)), keys.length - 1))] ?? null;
        if (pane === 'songs') setSongKey(next);
        else setAlbumKey(next);
    }, [albumKeys, focusedRow, pane, songKeys]);

    /** 把焦點放到某一欄的某一行（點選）。 */
    const focusRow = useCallback((target: LibraryTuiArtistPane, row: number) => {
        const keys = target === 'songs' ? songKeys : albumKeys;
        const key = keys[row];
        if (!key) return;
        touchedRef.current = true;
        setPane(target);
        if (target === 'songs') setSongKey(key);
        else setAlbumKey(key);
    }, [albumKeys, songKeys]);

    /** Tab：換到另一欄（那一欄沒有行時不動）。 */
    const togglePane = useCallback(() => {
        const target: LibraryTuiArtistPane = pane === 'songs' ? 'albums' : 'songs';
        if ((target === 'songs' ? songKeys : albumKeys).length === 0) return;
        touchedRef.current = true;
        setPane(target);
    }, [albumKeys, pane, songKeys]);

    /** 把焦點寫回會話；給了鍵就寫那一項（例如雙擊的那一行）。 */
    const persistFocus = useCallback((key?: string | null) => {
        if (key) touchedRef.current = true;
        useLibraryBrowseSessionStore.getState().setFocusedEntry(sessionKey, (key ?? focusedKeyRef.current) || null);
    }, [sessionKey]);
    /** 沖刷與解除安裝時用：沒動過焦點、或者還沒有任何行（資料沒到）時什麼都不寫；掛載以來會話被清過（返回按鈕 =
     *  完成，宿主先清會話再返回）時也不寫，否則解除安裝會把剛清掉的會話又寫出來。 */
    const flushFocus = useCallback(() => {
        if (getLibrarySessionGeneration(sessionKey) !== mountGenerationRef.current) return;
        if (touchedRef.current && focusedKeyRef.current) persistFocus();
    }, [persistFocus, sessionKey]);

    useEffect(() => registerLibrarySessionFlush(sessionKey, flushFocus), [flushFocus, sessionKey]);
    // 解除安裝時（壓入下一層、返回、換 suite）也寫一次：回來時焦點還在這一項上。
    useEffect(() => flushFocus, [flushFocus]);

    return { pane, songRow, albumRow, focusedRow, rowCount, focusedKey, moveFocus, focusRow, togglePane, persistFocus };
};
