import React, { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ListFilter, X } from 'lucide-react';
import type { BravaisSeamFilter } from './bravaisSeamModels';
import { BravaisSeamFlipText } from './BravaisSeamFlip';
import { useBravaisReducedTransitions } from './bravaisMotion';
import { bravaisRevealMotion } from './bravaisSeamMotion';
import { registerBravaisFilterInput, setBravaisFilterComposing, setBravaisFilterEditing, useBravaisUiStore } from './bravaisUiStore';
import { focusBravaisFilterInput } from './useBravaisSeamFilter';

// src/library/suites/bravais/BravaisSeamFilterField.tsx
// 縫裡的「過濾當前頁」輸入位（設計稿 §7.6）：縫自己的樣式（縫的字型與墨色、一道下劃線，聚焦時下劃線換強調色），不是
// 命令面板的內聯框。與「搜尋線上平臺」明確區分：過濾是漏斗圖示 + 下劃線 + 「過濾當前頁」，就在這面牆的資訊條 / 面板 /
// 首頁窄縫裡，只收窄當前牆、不發請求；搜尋是放大鏡 + 帶框的輸入框 + 「搜尋」按鈕，佔整條縫（書庫 › 搜尋）。
// - 值：打過字之後是本地草稿（每一下按鍵先進草稿再寫 query，不等層描述繞一圈回來，游標與輸入法組詞不被打斷），失焦後
//   跟著 query（清除按鈕、牆上 Esc 階梯清掉的、命令面板浮層裡改的）。
// - 鍵：Esc 有詞先清空、沒詞結束輸入（焦點離開輸入框）；↓ / Enter 把鍵盤焦點交給牆上的 rank 0（過濾詞保留）；
//   輸入法組詞期間都不處理。
// - 「正在輸入」（bravaisUiStore.filterEditing）：聚焦即開始；失焦結束——但輸入位隨縫翻走（解除安裝、翻走的那一半 inert）
//   時不算，換上來的那份接著拿焦點。
// - 有詞時右邊是匹配數（變了新字翻進來）與清除。`variant`：完整資訊條 / 面板是一行；首頁窄縫（120px）裡匹配數另起一行。

const BravaisSeamFilterField: React.FC<{ filter: BravaisSeamFilter; variant?: 'strip' | 'panel' | 'home' }> = ({ filter, variant = 'strip' }) => {
    const inputRef = useRef<HTMLInputElement>(null);
    const [draft, setDraft] = useState<string | null>(null);
    const value = draft ?? filter.query;
    const editing = useBravaisUiStore(state => state.filterEditing);
    const reveal = bravaisRevealMotion(useBravaisReducedTransitions());

    useLayoutEffect(() => {
        const input = inputRef.current;
        return input ? registerBravaisFilterInput(input) : undefined;
    }, []);
    // 「正在輸入」時掛上（縫從書脊 / 摺疊臨時展開、面板與資訊條之間換形態）或被要求開啟：拿焦點，游標在末尾。
    useEffect(() => {
        if (editing) focusBravaisFilterInput();
    }, [editing]);

    const write = (next: string, typed = false) => {
        if (typed || inputRef.current === document.activeElement) setDraft(next);
        filter.setQuery(next);
    };

    const onBlur = () => {
        setDraft(null);
        setBravaisFilterComposing(false);
        const input = inputRef.current;
        // 翻牌把輸入位換走（解除安裝、翻走的那一半變 inert）不是「結束輸入」：換上來的那份會接著拿焦點。
        window.setTimeout(() => {
            if (!input || !input.isConnected || input.closest('[inert]')) return;
            if (document.activeElement === input || useBravaisUiStore.getState().filterInput !== input) return;
            setBravaisFilterEditing(false);
        }, 0);
    };

    const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (value) {
                write('');
                return;
            }
            setBravaisFilterEditing(false);
            inputRef.current?.blur();
            return;
        }
        if ((event.key === 'ArrowDown' && !event.shiftKey) || (event.key === 'Enter' && !event.shiftKey)) {
            // 交給牆之後同一下按鍵不能再冒泡到牆的方向鍵處理（焦點會多走一格）。
            const handed = useBravaisUiStore.getState().focusFirst?.() ?? false;
            if (!handed && event.key === 'ArrowDown') return;
            event.preventDefault();
            event.stopPropagation();
            setBravaisFilterEditing(false);
            if (!handed) inputRef.current?.blur();
        }
    };

    return (
        <div
            className={`bravais-seam-filter-field is-${variant}${value ? ' has-query' : ''}${editing ? ' is-editing' : ''}`}
            data-bravais-seam-filter={value ? 'active' : 'idle'}
            data-bravais-seam-filter-variant={variant}
            data-bravais-input-kind="filter"
        >
            <label className="bravais-seam-filter-line">
                <ListFilter aria-hidden className="bravais-seam-filter-icon" />
                <input
                    ref={inputRef}
                    type="text"
                    data-bravais-filter-input
                    value={value}
                    placeholder={filter.placeholder}
                    aria-label={filter.placeholder}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="done"
                    // 聚焦時不拍快照：打字觸發、輸入位剛掛上時，第一下按鍵追加進 query 的值可能還在路上（層描述晚一拍），
                    // 第一次 onChange 才開始用草稿。
                    onFocus={() => setBravaisFilterEditing(true)}
                    onBlur={onBlur}
                    onChange={event => write(event.target.value, true)}
                    onCompositionStart={() => setBravaisFilterComposing(true)}
                    onCompositionEnd={event => {
                        setBravaisFilterComposing(false);
                        write(event.currentTarget.value);
                    }}
                    onKeyDown={onKeyDown}
                />
                {variant !== 'home' && value && (
                    <BravaisSeamFlipText as="span" flipKey={filter.matchLabel} className="bravais-seam-filter-count" data-bravais-filter-count>
                        {filter.matchLabel}
                    </BravaisSeamFlipText>
                )}
                {value && (
                    <button
                        type="button"
                        className="bravais-seam-filter-clear"
                        data-bravais-seam-action="clear-filter"
                        aria-label={filter.clearLabel}
                        title={filter.clearLabel}
                        // 按下時不搶走輸入框的焦點：清空後接著打字。
                        onMouseDown={event => event.preventDefault()}
                        onClick={() => write('')}
                    >
                        <X aria-hidden />
                    </button>
                )}
            </label>
            <AnimatePresence initial={false}>
                {variant === 'home' && value && (
                    <motion.div key="count" className="bravais-seam-filter-count-line" {...reveal}>
                        <BravaisSeamFlipText as="span" flipKey={filter.matchLabel} className="bravais-seam-filter-count" data-bravais-filter-count>
                            {filter.matchLabel}
                        </BravaisSeamFlipText>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default BravaisSeamFilterField;
