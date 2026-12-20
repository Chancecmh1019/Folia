import React, { useEffect, useRef, type FormEvent, type KeyboardEvent } from 'react';
import { Search, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import type { BravaisLayer } from './bravaisLayer';
import { setBravaisSearchOpen } from './bravaisHomeUiStore';
import BravaisSeamCrumbs from './BravaisSeamCrumbs';
import BravaisSeamSearchHistory from './BravaisSeamSearchHistory';
import { useSearchNavigationStore } from '../../../stores/useSearchNavigationStore';

// src/library/suites/bravais/BravaisSeamSearch.tsx
// 首頁縫裡的全域性搜尋框（設計稿 §10.5「全域性搜尋的過渡方案」）：⌕ 或 `/` 把首頁窄縫臨時展開成完整寬度，輸入框拿焦點。
// 提交走宿主的 onSearchCommitted，跳到 SearchWorkspace——過渡期唯一的離牆路徑（計劃完成標準 5），提交後搜尋框關上；
// 「關閉搜尋」、Esc 只關框。輸入框非受控：打字不經過層描述，只在提交時把詞交給 surface。
// 與當前頁過濾（BravaisSeamFilterField）明確區分（設計稿 §7.6）：這裡是放大鏡 + 帶框的輸入框 +「搜尋線上平臺」+ 搜尋按鈕，
// 佔整條縫（麵包屑「書庫 › 搜尋」），提交才發 provider 請求、換到搜尋結果；過濾是漏斗 + 下劃線，只收窄當前牆、不發請求。

const BravaisSeamSearch: React.FC<{ layer: BravaisLayer }> = ({ layer }) => {
    const inputRef = useRef<HTMLInputElement>(null);
    const search = layer.seam.home?.search;
    // 歷史是全域性那一份（useSearchNavigationStore，由 submitSearch 記）：這裡只讀、刪一條、清空。
    const { searchHistory, forgetSearchHistoryQuery, clearSearchHistory } = useSearchNavigationStore(useShallow(state => ({
        searchHistory: state.searchHistory,
        forgetSearchHistoryQuery: state.forgetSearchHistoryQuery,
        clearSearchHistory: state.clearSearchHistory,
    })));
    useEffect(() => {
        inputRef.current?.focus({ preventScroll: true });
    }, []);
    if (!search) return null;
    const close = () => setBravaisSearchOpen(false);
    // 一個詞從輸入框或歷史標籤來都一樣：交給 surface（它的 submitSearch 順帶記歷史）、關框。
    const runSearch = (query: string) => {
        const trimmed = query.trim();
        if (!trimmed) return;
        search.onSubmit(trimmed);
        close();
    };
    const submit = (event: FormEvent) => {
        event.preventDefault();
        runSearch(inputRef.current?.value ?? '');
    };
    const pickHistory = (query: string) => {
        if (inputRef.current) inputRef.current.value = query;
        runSearch(query);
    };
    const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        close();
    };
    return (
        <div className="bravais-seam-search" data-bravais-search data-bravais-input-kind="search">
            <div className="bravais-seam-crumbs">
                <BravaisSeamCrumbs layer={layer} panelLabel={search.title} onClosePanel={close} />
                <button type="button" className="bravais-seam-level" data-bravais-seam-action="close-search" onClick={close}>
                    {search.closeLabel}
                </button>
            </div>
            <form className="bravais-search-form" role="search" onSubmit={submit}>
                <Search aria-hidden />
                <input
                    ref={inputRef}
                    name="bravais-search"
                    type="search"
                    placeholder={search.placeholder}
                    aria-label={search.title}
                    autoComplete="off"
                    spellCheck={false}
                    onKeyDown={onKeyDown}
                />
                <button type="button" className="bravais-seam-icon" aria-label={search.closeLabel} title={search.closeLabel} onClick={close}>
                    <X aria-hidden />
                </button>
            </form>
            <p className="bravais-search-hint">{search.hint}</p>
            <span className="bravais-form-buttons">
                <button type="button" className="bravais-chrome-button is-primary" data-bravais-seam-action="submit-search"
                    onClick={() => inputRef.current?.form?.requestSubmit()}>
                    <Search aria-hidden />{search.submitLabel}
                </button>
            </span>
            <BravaisSeamSearchHistory
                items={searchHistory}
                onPick={pickHistory}
                onRemove={forgetSearchHistoryQuery}
                onClear={clearSearchHistory}
            />
        </div>
    );
};

export default BravaisSeamSearch;
