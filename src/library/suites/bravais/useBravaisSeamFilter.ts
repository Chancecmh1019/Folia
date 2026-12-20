import { useEffect, useRef } from 'react';
import type { LibraryQueryPort } from '../../core/shared/session.contract';
import { useCommittedQuery } from '../../core/shared/useCommittedQuery';
import { registerCommandFilter } from '../../../stores/useAppViewStore';
import { hasBlockingWindow } from '../../../utils/keyboardTargets';
import { resolveBravaisTypingKey } from './bravaisKeyboardModel';
import { setBravaisFilterEditing, useBravaisUiStore } from './bravaisUiStore';

// src/library/suites/bravais/useBravaisSeamFilter.ts
// 每面牆的「當前頁過濾」（設計稿 §7.6「過濾：縫裡的輸入位」）：過濾詞落在這一層的 core 會話 query 上（集合 / 歌手頁是
// 瀏覽會話 useLibrarySessionQuery，首頁各頁籤是目錄會話 useLibraryDirectoryQuery，換 suite 不丟），輸入位是縫自己的
// （BravaisSeamFilterField）。這裡向命令面板註冊同一個 query（scope.filter：命令面板的 filter-view 與 `--play` / `--add`
// 仍作用於它），並宣告 ownInput：牆上打字時命令面板留下自己的 `:`（與可選的 `s`）之後把按鍵交給縫——
// - 輸入位掛著（縫是完整資訊條 / 首頁窄縫 / 面板）：把焦點挪進去、不 preventDefault，這一下按鍵本身落進輸入框；
// - 還沒掛（書脊、摺疊、翻牌途中）：標記「正在輸入」讓縫臨時展開，字元先追加進 query（輸入法的開頭沒有字，只展開），
//   輸入位掛上時拿焦點、游標在末尾。
// 輸入法組詞期間牆用的過濾詞停在組詞開始前的那一個，組完再提交（filterComposing 由輸入位報告）。

/** 把焦點挪進此刻掛著的輸入位（游標放到末尾）；挪不進去（沒掛、在翻走的那一半里）返回 false。 */
export const focusBravaisFilterInput = (): boolean => {
    const input = useBravaisUiStore.getState().filterInput;
    if (!input || !input.isConnected || input.closest('[inert]')) return false;
    if (document.activeElement !== input) {
        const end = input.value.length;
        try {
            input.setSelectionRange(end, end);
        } catch {
            // 個別輸入型別不支援選區：照樣聚焦。
        }
        input.focus({ preventScroll: true });
    }
    return document.activeElement === input;
};

/** 開啟過濾輸入位（命令面板的 openCommandFilter 請求、首頁「⋯」裡的「過濾當前頁」、書脊上的過濾圖示）。 */
export const openBravaisFilter = () => {
    setBravaisFilterEditing(true);
    focusBravaisFilterInput();
};

/** 牆上的一下打字：交給縫裡的輸入位（見檔案頭）。返回 false 時按鍵原樣放行。 */
const takeBravaisFilterKey = (event: KeyboardEvent, port: LibraryQueryPort, reserved: readonly string[]): boolean => {
    const kind = resolveBravaisTypingKey(event, reserved);
    if (!kind || hasBlockingWindow()) return false;
    setBravaisFilterEditing(true);
    if (focusBravaisFilterInput()) return true;
    if (kind === 'char') {
        event.preventDefault();
        port.setQuery(`${port.getQuery()}${event.key}`);
    }
    return true;
};

/** 組詞期間按住的過濾詞（組詞開始前的值）；不在組詞就是傳入的值。 */
const useCompositionHold = (query: string) => {
    const isComposing = useBravaisUiStore(state => state.filterComposing);
    const heldRef = useRef(query);
    if (!isComposing) heldRef.current = query;
    return isComposing ? heldRef.current : query;
};

/**
 * 註冊這一層的過濾（只在這一層可互動時）並給出牆與範圍實際用的過濾詞（防抖、組詞按住之後）。
 * `reserved`：這一層上不當過濾字元的鍵（首頁非批次模式時的 `/` 是全域性搜尋），按下時現讀。
 */
export const useBravaisSeamFilter = ({
    port,
    query,
    isActive,
    reserved,
}: {
    port: LibraryQueryPort;
    query: string;
    isActive: boolean;
    reserved?: () => readonly string[];
}) => {
    const latest = useRef({ port, reserved });
    latest.current = { port, reserved };

    useEffect(() => {
        if (!isActive) return undefined;
        return registerCommandFilter({
            getQuery: () => latest.current.port.getQuery(),
            setQuery: next => latest.current.port.setQuery(next),
            // 縫自己畫輸入位：命令面板的 filter-view（列表裡選它、Ctrl/Cmd+F）沒有錨點可貼，退回它自己的浮層。
            getAnchor: () => null,
            focusResults: () => useBravaisUiStore.getState().focusFirst?.() ?? false,
            ownInput: {
                takeKey: event => takeBravaisFilterKey(event, latest.current.port, latest.current.reserved?.() ?? []),
                open: openBravaisFilter,
            },
        });
    }, [isActive]);

    return useCommittedQuery(useCompositionHold(query));
};
