import React from 'react';
import { Tooltip } from '../modal/settings/kit/Tooltip';

// src/components/shared/QuickControlChip.tsx
// 播放面板裡緊湊引數控制元件的兩種形態：短文字膠囊和圖示開關。
// 放在 shared/ 下，讓面板和各 visualizer 背景模式都能用，不產生反向依賴。
// 兩種都畫成控制頁那幾格的樣子（QuickTile）：平時是一層淡底，開著的開關抬起一層、圖示用強調色；
// 顏色全取面板的 --st-* 變數，亮暗跟著面板走，不用呼叫方再傳。

const BASE = 'st-t-fast st-focus-inside inline-flex h-7 shrink-0 items-center justify-center rounded-lg transition-[background-color,color,box-shadow,scale,opacity] enabled:active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40';

/** The value after `current` in `values`, from the first again after the last: what a chip that cycles shows next. */
export const cycleValue = <T,>(values: readonly T[], current: T): T => (
    values[(values.indexOf(current) + 1) % values.length]
);

interface QuickControlChipProps {
    onClick: () => void;
    label: string;
    title: string;
    /** Nothing to change to now (an uploaded picture is the other choice, and there is none): the chip only says what is set. */
    disabled?: boolean;
    /** For a chip that opens a layer (the kit's Popover): the button it opens from. */
    buttonRef?: React.Ref<HTMLButtonElement>;
    /** For a chip that opens a layer: whether it is open. The chip then says it has one, and looks pressed while it is open. */
    expanded?: boolean;
}

export const QuickControlChip: React.FC<QuickControlChipProps> = ({
    onClick,
    label,
    title,
    disabled,
    buttonRef,
    expanded,
}) => (
    <Tooltip text={title} className="flex">
        <button
            ref={buttonRef}
            type="button"
            onClick={onClick}
            disabled={disabled}
            className={`${BASE} whitespace-nowrap px-2.5 text-xs enabled:hover:text-[color:var(--st-t1)] ${expanded ? 'bg-[var(--st-fill2)] text-[color:var(--st-t1)]' : 'bg-[var(--st-fill)] text-[color:var(--st-t2)] enabled:hover:bg-[var(--st-fill2)]'}`}
            aria-label={title}
            aria-haspopup={expanded === undefined ? undefined : 'true'}
            aria-expanded={expanded}
        >
            {label}
        </button>
    </Tooltip>
);

interface QuickControlToggleProps {
    active: boolean;
    onToggle: () => void;
    label: string;
    children: React.ReactNode;
}

export const QuickControlToggle: React.FC<QuickControlToggleProps> = ({
    active,
    onToggle,
    label,
    children,
}) => (
    <Tooltip text={label} className="flex">
        <button
            type="button"
            onClick={onToggle}
            className={`${BASE} w-7 ${active
                ? 'bg-[var(--st-raise)] text-[color:var(--st-accent)] shadow-[0_1px_2px_rgba(0,0,0,0.2)]'
                : 'bg-[var(--st-fill)] text-[color:var(--st-t3)] hover:bg-[var(--st-fill2)] hover:text-[color:var(--st-t1)]'}`}
            aria-label={label}
            aria-pressed={active}
        >
            {children}
        </button>
    </Tooltip>
);
