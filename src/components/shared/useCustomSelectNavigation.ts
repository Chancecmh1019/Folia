import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type RefObject } from 'react';
import type { CustomSelectOption } from './CustomSelectMenu';

// src/components/shared/useCustomSelectNavigation.ts
// CustomSelect 的開合狀態、外部點選收起與鍵盤操作。下面這些行為對全倉所有 CustomSelect 用法都生效，
// 不受任何引數控制。
//
// 焦點一直留在觸發按鈕上（選單在 mousedown 上 preventDefault），所以鍵都從觸發按鈕的 onKeyDown 來：
// - 選單關著：Enter、空格、↑↓ 開啟（stopPropagation，命令面板的 Enter 不會把它當成「執行當前命令」，
//   播放頁的空格也不會跟著暫停）；空格抬起時不讓按鈕再補發一次 click。
// - 選單開著：↑↓ / Home / End / PageUp / PageDown 與打字查詢移動高亮；Enter（以及不在打字中的空格）選中
//   高亮項；Escape 只關選單；Tab 收起、焦點照常移走；輸入法組字時的鍵留給輸入法，也不往外傳。用到的鍵
//   都 stopPropagation：命令面板和設定彈窗都在 window 的冒泡階段聽 Escape，不攔下會連外層一起關掉。
//   window 捕獲階段更早掛上的監聽仍先於這裡；收裸字母的那幾個問 isTextEntryTarget，它認得開著的列表。
// - 焦點離開觸發按鈕即收起（同原生 select 失焦即收）。
// - 選單開著時在 document 的捕獲階段聽 mousedown：命令面板的面板根節點寫了 onMouseDown stopPropagation，
//   冒泡階段的監聽收不到面板內的點選，選單就關不掉（還會和另一個下拉同時開著）。
// - 選單開著時被停用即收起：它不再讀鍵，Escape 也不讀。
//
// 高亮按值記，不按下標：呼叫方可以在 onOpen 裡才去填選項（播放設定的音訊輸出裝置就是開啟時才列舉），
// 選單開著選項就變了。按下標記的高亮會停在同一位置上換進來的別的項，Enter 選中的就不是看著的那一項。
//
// 高亮停在當前值上按 Enter 只收起選單，不呼叫 onChange：原生 select 不為沒變的值發 change，
// 「Enter 開啟、Enter 關閉」也從不呼叫 onChange（GridView 換每日推薦日期、播放設定換輸出裝置這些
// onChange 都有副作用）。滑鼠點當前項照舊報告——FoliumSelectField 靠它把陳舊的儲存值寫成顯示出來的回退值。

/**
 * 高亮項。value 為 null 表示沒有高亮；value 不在選項裡時也不高亮任何一行，等選項裡出現它再高亮。
 * fromKeyboard 為 true 時選單要把它滾進視野（鍵盤移動高亮，或用鍵盤開啟選單）；指標懸停產生的
 * 高亮不滾動，免得列表在滑鼠下面跑。
 */
export interface CustomSelectActiveOption {
    value: string | null;
    fromKeyboard: boolean;
}

interface UseCustomSelectNavigationArgs {
    options: CustomSelectOption[];
    value: string;
    disabled: boolean;
    onOpen?: () => void;
    onChange: (value: string) => void;
    containerRef: RefObject<HTMLElement | null>;
    menuRef: RefObject<HTMLElement | null>;
    triggerRef: RefObject<HTMLButtonElement | null>;
    /** How many options PageUp and PageDown move by: the options the open menu shows at once. */
    optionsPerPage: () => number;
}

/** Letters typed further apart than this start a new search. */
const TYPEAHEAD_RESET_MS = 600;

/** 鍵盤移動一格後的高亮下標：沒有高亮時 ↓ 落到第一項、↑ 落到最後一項；其餘夾在兩端，不迴圈（同原生 select）。 */
export const stepCustomSelectIndex = (current: number, delta: 1 | -1, count: number): number => {
    if (count <= 0) return -1;
    if (current < 0 || current >= count) return delta > 0 ? 0 : count - 1;
    return Math.min(count - 1, Math.max(0, current + delta));
};

/** 某個值在當前選項裡的下標；null 或不在選項裡為 -1。 */
const findOptionIndex = (options: CustomSelectOption[], value: string | null) => (
    value === null ? -1 : options.findIndex((option) => option.value === value)
);

const hasCommandModifier = (event: { altKey: boolean; ctrlKey: boolean; metaKey: boolean }) => (
    event.altKey || event.ctrlKey || event.metaKey
);

export const useCustomSelectNavigation = ({
    options,
    value,
    disabled,
    onOpen,
    onChange,
    containerRef,
    menuRef,
    triggerRef,
    optionsPerPage,
}: UseCustomSelectNavigationArgs) => {
    const [isOpen, setIsOpen] = useState(false);
    const [active, setActive] = useState<CustomSelectActiveOption>({ value: null, fromKeyboard: false });
    const typeaheadRef = useRef({ text: '', at: 0 });
    // 每次渲染按最新的選項換算，選項在選單開著時變了也落在同一項上。
    const activeIndex = findOptionIndex(options, active.value);

    const close = useCallback(() => setIsOpen(false), []);

    const select = useCallback((nextValue: string) => {
        if (!options.some(option => option.value === nextValue && !option.disabled)) return;
        onChange(nextValue);
        setIsOpen(false);
    }, [onChange, options]);

    // 每次開啟都從當前選中項開始高亮，打字查詢重新開始。用鍵盤開啟時把它滾進視野：長列表裡當前項
    // 可能在視口以下，虛擬化分支裡那一行甚至還沒渲染。
    const open = (fromKeyboard: boolean) => {
        if (disabled) return;
        onOpen?.();
        typeaheadRef.current = { text: '', at: 0 };
        setActive({ value, fromKeyboard });
        setIsOpen(true);
    };

    // 空格（以及讀屏的預設動作）啟用按鈕時，瀏覽器補發的 click 的 detail 為 0；真實的指標點選至少為 1。
    const handleTriggerClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
        if (disabled) return;
        // Not every browser focuses a button it is clicked on, and the keys are read from the trigger.
        triggerRef.current?.focus();
        if (isOpen) close();
        else open(event.detail === 0);
    };

    // 指標移到某一項上：高亮跟著指標走。
    const activateFromPointer = useCallback((optionValue: string) => {
        setActive((previous) => (
            previous.value === optionValue && !previous.fromKeyboard ? previous : { value: optionValue, fromKeyboard: false }
        ));
    }, []);

    // 指標離開選單：指標留下的高亮退回選中項；鍵盤高亮保留。
    const releasePointer = useCallback(() => {
        setActive((previous) => (
            previous.fromKeyboard || previous.value === value
                ? previous
                : { value, fromKeyboard: false }
        ));
    }, [value]);

    const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
        if (disabled || hasCommandModifier(event)) return;
        const { key } = event;

        if (!isOpen) {
            if (event.nativeEvent.isComposing) return;
            if (key === 'Enter' || key === ' ' || key === 'ArrowDown' || key === 'ArrowUp') {
                event.preventDefault();
                event.stopPropagation();
                open(true);
            }
            return;
        }

        // An input method is composing: the key is its own, and not the page's behind the list either.
        if (event.nativeEvent.isComposing || key === 'Process') {
            event.stopPropagation();
            return;
        }

        const count = options.length;
        const lastIndex = count - 1;
        const typeahead = typeaheadRef.current;
        const now = Date.now();
        const isTyping = typeahead.text !== '' && now - typeahead.at <= TYPEAHEAD_RESET_MS;
        const moveTo = (index: number) => setActive({ value: options[index]?.value ?? null, fromKeyboard: true });

        if (key === 'Escape') {
            close();
        } else if (key === 'Enter' || (key === ' ' && !isTyping)) {
            // A held Enter acts once.
            if (!event.repeat) {
                const option = options[activeIndex];
                // 停在當前值上只收起，不報告沒變的值（見檔案頭）。
                if (option?.disabled) {
                    event.preventDefault();
                    event.stopPropagation();
                    return;
                }
                if (option && option.value !== value) select(option.value);
                else close();
            }
        } else if (key === 'ArrowDown' || key === 'ArrowUp') {
            moveTo(stepCustomSelectIndex(activeIndex, key === 'ArrowDown' ? 1 : -1, count));
        } else if (key === 'Home') {
            moveTo(count > 0 ? 0 : -1);
        } else if (key === 'End') {
            moveTo(lastIndex);
        } else if (key === 'PageDown' || key === 'PageUp') {
            const page = optionsPerPage();
            moveTo(key === 'PageDown'
                ? Math.min(lastIndex, activeIndex + page)
                : activeIndex < 0 ? lastIndex : Math.max(0, activeIndex - page));
        } else if (key === 'Tab') {
            // 焦點照常移走，選單跟著收起。
            close();
            return;
        } else if (key.length === 1 && count > 0) {
            // Type-ahead: the next option whose label starts with what was typed; a space typed in
            // the middle of it is part of the text. One letter typed again and again steps through
            // the options that start with it.
            typeahead.text = isTyping ? typeahead.text + key : key;
            typeahead.at = now;
            const typed = typeahead.text.toLowerCase();
            const isOneLetter = [...typed].every(letter => letter === typed[0]);
            const needle = isOneLetter ? typed[0] : typed;
            const start = isOneLetter ? activeIndex + 1 : Math.max(0, activeIndex);
            const match = options.findIndex((_, offset) => (
                options[(start + offset) % count].label.toLowerCase().startsWith(needle)
            ));
            if (match >= 0) moveTo((start + match) % count);
        } else if (key.length !== 1) {
            return;
        }

        event.preventDefault();
        event.stopPropagation();
    };

    // A button clicks itself when Space comes up; the key was handled when it went down.
    const handleTriggerKeyUp = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
        if (event.key === ' ') event.preventDefault();
    };

    // A list that is disabled while it is open closes: it no longer reads the keys, Escape included.
    useEffect(() => {
        if (disabled) setIsOpen(false);
    }, [disabled]);

    useEffect(() => {
        if (!isOpen) return undefined;

        // Close the dropdown when clicking outside of the container
        const handlePointerDown = (event: MouseEvent) => {
            const target = event.target as Node;
            if (!containerRef.current?.contains(target) && !menuRef.current?.contains(target)) close();
        };

        document.addEventListener('mousedown', handlePointerDown, true);
        return () => document.removeEventListener('mousedown', handlePointerDown, true);
    }, [close, containerRef, isOpen, menuRef]);

    return {
        isOpen,
        close,
        activeIndex,
        followActive: active.fromKeyboard,
        select,
        activateFromPointer,
        releasePointer,
        handleTriggerClick,
        handleTriggerKeyDown,
        handleTriggerKeyUp,
    };
};
