import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Check } from 'lucide-react';
import { List, useListRef, type RowComponentProps } from 'react-window';
import { useReducedMotionFor } from '../../hooks/useReducedMotionFor';

// CustomSelectMenu.tsx
// Renders the viewport-anchored option menu used by CustomSelect.
//
// 選項超過 VIRTUALIZE_THRESHOLD 時改走 react-window。命令面板的固定命令設定和自定義快捷鍵
// 選擇器各要鋪約 125 條命令，是儲存庫裡最長的兩個下拉；其餘三十來個下拉只有 2-8 項，走原來的
// 分支，標記除了讀屏要用的選項 id 之外不變，不承擔任何風險。
//
// 高度策略：**不引入任何新測量**。虛擬化分支消費的是 CustomSelect.updateDropdownPosition
// 已經算好的 position.maxHeight（開合與 resize/scroll 時更新），只是把它減去內邊距當成列表高度。
//
// 高亮項（activeIndex）由 CustomSelect 的 useCustomSelectNavigation 持有：指標移動和鍵盤都改它，
// 兩個分支的底色都從它渲染。只有鍵盤移動或用鍵盤開啟（followActive）才把高亮項滾進視野，指標高亮不滾，
// 免得列表在滑鼠下面跑。
//
// 讀屏：選單從不拿焦點（mousedown 上 preventDefault），焦點一直留在觸發按鈕（role=combobox）上，由它的
// aria-activedescendant 指向高亮項，所以每個選項都有由 listboxId 和下標拼成的 id（customSelectOptionId，
// 兩個分支一樣）。虛擬化分支裡 react-window 的容器預設是 role=list，夾在 listbox 和 option 之間會斷開
// 歸屬，這裡改成 presentation；沒渲染出來的行由 aria-setsize / aria-posinset 補上「第幾項，共幾項」。

export interface CustomSelectOption {
    /** What tells the option from the others of its list: no two options of a list have the same value. */
    value: string;
    label: string;
    disabled?: boolean;
}

export interface CustomSelectMenuPosition {
    /** A menu as wide as its trigger gives left and width; a compact one gives right and a width range. */
    left?: number;
    right?: number;
    width?: number;
    minWidth?: number;
    maxWidth?: number;
    maxHeight: number;
    top?: number;
    bottom?: number;
    placement: 'top' | 'bottom' | 'viewport';
}

/** 選項的 DOM id：觸發按鈕的 aria-activedescendant 用它指向高亮項。 */
export const customSelectOptionId = (listboxId: string, index: number) => `${listboxId}-option-${index}`;

interface CustomSelectMenuProps {
    menuRef: React.RefObject<HTMLDivElement | null>;
    /** 列表的 id：觸發按鈕的 aria-controls 指向它，選項的 id 也由它派生。 */
    listboxId: string;
    position: CustomSelectMenuPosition;
    options: CustomSelectOption[];
    value: string;
    ariaLabel?: string;
    /** Names the listbox when there is no `ariaLabel`. */
    ariaLabelledBy?: string;
    /** The menu of a compact trigger: smaller rows on an opaque surface. */
    compact: boolean;
    isDaylight: boolean;
    accentColor: string;
    textColor: string;
    borderColor: string;
    /** 高亮項下標，-1 表示沒有。 */
    activeIndex: number;
    /** 高亮來自鍵盤：要把它滾進視野。 */
    followActive: boolean;
    /** 指標移到某個選項上，引數是它的值。 */
    onActivate: (value: string) => void;
    onPointerLeave: () => void;
    onSelect: (value: string) => void;
}

const VIRTUALIZE_THRESHOLD = 24;
/** 對應 space-y-0.5。虛擬化分支裡改成行容器的下內邊距，視覺一致。 */
const OPTION_ROW_GAP = 2;
/** px-3 py-2.5 text-sm：10 + 20 + 10；p-1.5，上下各 6。 */
const REGULAR_METRICS = { rowHeight: 40, menuPadding: 12 };
/** A 30px row of 13px text; p-1. */
const COMPACT_METRICS = { rowHeight: 30, menuPadding: 8 };
/** 選單剛掛上時 react-window 的容器元素可能還沒登記到 listRef，最多再等這麼多幀。 */
const LIST_READY_MAX_FRAMES = 5;

/** How many options a menu of this height shows at once: what PageUp and PageDown move by. */
export const optionsPerPage = (maxHeight: number, compact: boolean): number => {
    const { rowHeight, menuPadding } = compact ? COMPACT_METRICS : REGULAR_METRICS;
    return Math.max(1, Math.floor((maxHeight - menuPadding + OPTION_ROW_GAP) / (rowHeight + OPTION_ROW_GAP)));
};

/** How tall a menu is with all of its options showing, its padding and its border counted. */
export const menuHeightOf = (optionCount: number, compact: boolean): number => {
    const { rowHeight, menuPadding } = compact ? COMPACT_METRICS : REGULAR_METRICS;
    return Math.max(1, optionCount) * (rowHeight + OPTION_ROW_GAP) - OPTION_ROW_GAP + menuPadding + 2;
};

type OptionRowProps = {
    listboxId: string;
    options: CustomSelectOption[];
    value: string;
    activeIndex: number;
    compact: boolean;
    reducedMotion: boolean;
    isDaylight: boolean;
    accentColor: string;
    textColor: string;
    onActivate: (value: string) => void;
    onSelect: (value: string) => void;
};

// 選中項用強調色底；高亮（懸停或鍵盤）的非選中項用懸停底色。
const optionBackground = (isSelected: boolean, isActive: boolean, isDaylight: boolean, accentColor: string) => {
    if (isSelected) return isDaylight ? `${accentColor}12` : `${accentColor}18`;
    if (isActive) return isDaylight ? 'rgba(0, 0, 0, 0.04)' : 'rgba(255, 255, 255, 0.06)';
    return 'transparent';
};

const OptionButton: React.FC<Pick<OptionRowProps, 'compact' | 'reducedMotion' | 'isDaylight' | 'accentColor' | 'textColor' | 'onActivate' | 'onSelect'> & {
    id: string;
    option: CustomSelectOption;
    index: number;
    /** 虛擬化分支：選項總數，與 index 一起寫成 aria-setsize / aria-posinset。 */
    setSize?: number;
    isSelected: boolean;
    isActive: boolean;
    fixedHeight?: number;
}> = ({ id, option, index, setSize, isSelected, isActive, compact, reducedMotion, isDaylight, accentColor, textColor, fixedHeight, onActivate, onSelect }) => (
    <button
        type="button"
        id={id}
        role="option"
        aria-selected={isSelected}
        aria-disabled={option.disabled || undefined}
        disabled={option.disabled}
        aria-setsize={setSize}
        aria-posinset={setSize === undefined ? undefined : index + 1}
        data-option-index={index}
        data-active={isActive ? 'true' : undefined}
        tabIndex={-1}
        onClick={option.disabled ? undefined : () => onSelect(option.value)}
        className={`${compact
            ? 'flex h-[30px] w-full cursor-pointer items-center justify-between rounded-md px-2.5 text-left text-[13px] disabled:cursor-not-allowed disabled:opacity-50'
            : 'w-full flex items-center justify-between px-3 py-2.5 text-sm rounded-lg text-left cursor-pointer disabled:cursor-not-allowed disabled:opacity-50'}${reducedMotion ? '' : ' transition-colors'}`}
        style={{
            color: textColor,
            backgroundColor: optionBackground(isSelected, isActive, isDaylight, accentColor),
            ...(fixedHeight ? { height: fixedHeight, paddingTop: 0, paddingBottom: 0 } : {}),
        }}
        // mousemove 而不是 mouseenter：鍵盤把列表滾動後，停著不動的指標下面換了一行，不該把高亮搶走。
        onMouseMove={option.disabled || isActive ? undefined : () => onActivate(option.value)}
    >
        <span className="truncate mr-2">{option.label}</span>
        {isSelected && (
            <Check
                size={14}
                className="shrink-0"
                style={{ color: accentColor }}
            />
        )}
    </button>
);

const CustomSelectMenuRow = ({
    index,
    style,
    listboxId,
    options,
    value,
    activeIndex,
    ...optionProps
}: RowComponentProps<OptionRowProps>): React.ReactElement | null => {
    const option = options[index];
    if (!option) {
        return null;
    }

    return (
        <div style={{ ...style, paddingBottom: OPTION_ROW_GAP }}>
            <OptionButton
                {...optionProps}
                id={customSelectOptionId(listboxId, index)}
                option={option}
                index={index}
                setSize={options.length}
                isSelected={option.value === value}
                isActive={index === activeIndex}
                fixedHeight={(optionProps.compact ? COMPACT_METRICS : REGULAR_METRICS).rowHeight}
            />
        </div>
    );
};

export const CustomSelectMenu: React.FC<CustomSelectMenuProps> = ({
    menuRef,
    listboxId,
    position,
    options,
    value,
    ariaLabel,
    ariaLabelledBy,
    compact,
    isDaylight,
    accentColor,
    textColor,
    borderColor,
    activeIndex,
    followActive,
    onActivate,
    onPointerLeave,
    onSelect,
}) => {
    const isVirtualized = options.length >= VIRTUALIZE_THRESHOLD;
    const { rowHeight, menuPadding } = compact ? COMPACT_METRICS : REGULAR_METRICS;
    const listRef = useListRef(null);
    // react-window has nothing to scroll until after its first commit; it reports its size then.
    const [listReady, setListReady] = useState(false);
    const reducedMotion = useReducedMotionFor('uiMicroMotion');

    const rowProps = useMemo(() => ({
        listboxId,
        options,
        value,
        activeIndex,
        compact,
        reducedMotion,
        isDaylight,
        accentColor,
        textColor,
        onActivate,
        onSelect,
    }), [listboxId, options, value, activeIndex, compact, reducedMotion, isDaylight, accentColor, textColor, onActivate, onSelect]);

    const listHeight = Math.max(
        rowHeight,
        Math.min(
            position.maxHeight - menuPadding,
            options.length * (rowHeight + OPTION_ROW_GAP) - OPTION_ROW_GAP,
        ),
    );

    // 鍵盤移動高亮、或用鍵盤開啟選單後，把高亮項滾進視野（就近對齊，已經看得見就不動）。
    useEffect(() => {
        if (!followActive || activeIndex < 0 || activeIndex >= options.length) return undefined;
        if (!isVirtualized) {
            const row = menuRef.current?.querySelector<HTMLElement>(`[data-option-index="${activeIndex}"]`);
            row?.scrollIntoView?.({ block: 'nearest' });
            return undefined;
        }
        // react-window 把容器元素記在自己的 state 裡，選單剛掛上的這一輪裡 listRef 可能還拿不到
        // 元素（scrollToRow 會什麼都不做）；那就等下一幀再滾，它報出尺寸時（listReady）也再滾一次。
        let frame = 0;
        let framesLeft = LIST_READY_MAX_FRAMES;
        const scrollToActive = () => {
            const list = listRef.current;
            if (list?.element) {
                list.scrollToRow({ index: activeIndex, align: 'auto' });
            } else if (framesLeft > 0) {
                framesLeft -= 1;
                frame = requestAnimationFrame(scrollToActive);
            }
        };
        scrollToActive();
        return () => cancelAnimationFrame(frame);
    }, [activeIndex, followActive, isVirtualized, listRef, listReady, menuRef, options.length]);

    // With reduced motion the menu is simply there and gone.
    const hidden = reducedMotion
        ? { opacity: 0 }
        : { opacity: 0, y: position.placement === 'top' ? 8 : -8, scale: 0.96 };

    return (
        <motion.div
            ref={menuRef}
            id={listboxId}
            initial={hidden}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={hidden}
            transition={{ duration: reducedMotion ? 0 : 0.15, ease: 'easeOut' }}
            className={`fixed z-[200] border overscroll-contain custom-scrollbar ${compact ? 'rounded-[10px]' : 'rounded-xl shadow-xl backdrop-blur-md'}${isVirtualized ? '' : ' overflow-y-auto'}`}
            data-wheel-scroll-region
            role="listbox"
            aria-label={ariaLabel}
            aria-labelledby={ariaLabelledBy}
            // Keeps focus on the trigger, which closes the menu when it loses it.
            onMouseDown={event => event.preventDefault()}
            onMouseLeave={onPointerLeave}
            style={{
                left: position.left,
                right: position.right,
                top: position.top,
                bottom: position.bottom,
                width: position.width,
                minWidth: position.minWidth,
                maxWidth: position.maxWidth,
                maxHeight: position.maxHeight,
                borderColor,
                color: textColor,
                ...(compact
                    ? {
                        backgroundColor: isDaylight ? '#ffffff' : '#2b2b30',
                        boxShadow: '0 14px 36px rgba(0, 0, 0, 0.36)',
                        // Grows out of the corner of the trigger it hangs from.
                        originX: 1,
                        originY: position.placement === 'top' ? 1 : 0,
                    }
                    : { backgroundColor: isDaylight ? 'rgba(255, 255, 255, 0.96)' : 'rgba(24, 24, 27, 0.96)' }),
            }}
        >
            {isVirtualized ? (
                <div className={compact ? 'p-1' : 'p-1.5'}>
                    <List
                        listRef={listRef}
                        rowCount={options.length}
                        rowHeight={rowHeight + OPTION_ROW_GAP}
                        rowComponent={CustomSelectMenuRow}
                        rowProps={rowProps}
                        overscanCount={4}
                        onResize={() => setListReady(true)}
                        // The options belong to the listbox around this, not to a list of their own.
                        role="presentation"
                        className="custom-scrollbar"
                        style={{ height: listHeight, width: '100%' }}
                    />
                </div>
            ) : (
                <div className={compact ? 'p-1 space-y-0.5' : 'p-1.5 space-y-0.5'}>
                    {options.map((option, index) => (
                        <OptionButton
                            key={option.value}
                            id={customSelectOptionId(listboxId, index)}
                            option={option}
                            index={index}
                            isSelected={option.value === value}
                            isActive={index === activeIndex}
                            compact={compact}
                            reducedMotion={reducedMotion}
                            isDaylight={isDaylight}
                            accentColor={accentColor}
                            textColor={textColor}
                            onActivate={onActivate}
                            onSelect={onSelect}
                        />
                    ))}
                </div>
            )}
        </motion.div>
    );
};
