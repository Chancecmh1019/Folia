import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import QuickEffectPicker from '../QuickEffectPicker';
import type { PictureState } from '../../modal/settings/kit';
import { kitTransition, useKitReducedMotion } from '../../modal/settings/kit/motion';

// src/components/panelTab/controls/ModeStepperRow.tsx
// 「‹ 字形 說明/當前模式⌄ 主引數 ›」一行，其餘引數放在下面一行、靠右和右端箭頭對齊。箭頭直接換到相鄰模式，
// 點中間那一塊才展開全部模式的小圖；下拉箭頭跟在模式名後面，不和右端的步進箭頭挨在一起。
// 兩端的步進箭頭貼著內容區左右邊，和上面的磁貼、下面各行對齊成同一條線。
// 行裡只畫當前模式的字形，不畫小圖：小圖要把樣式在視窗大小的舞臺上再畫一份，只在選擇器開著時才值得。
// 下面那行橫向能放下好幾枚，放不下就換行；這個模式沒有其餘引數時整行收起，收放走高度動畫，面板不會一下跳開。
// 切換時字形和模式名按步進方向滑入。這裡刻意不做退場動畫：連點箭頭時退場元素會和新元素搶佈局，
// 只讓新內容重新掛載入場，快速連點也不會抖。從小圖裡直接選則沒有方向，退化成淡入。

const STEP_ENTER_OFFSET_PX = 10;

interface ModeStepperRowProps<Value extends string> {
    value: Value;
    options: { value: Value; label: string; }[];
    onSelect: (value: Value) => void;
    onStep: (direction: -1 | 1) => void;
    /** Draws a mode's glyph, the row's own sign of the chosen mode. */
    renderGlyph: (value: Value) => React.ReactNode;
    /** Draws a mode's picture in the open picker; the same function each time (PictureGrid). */
    renderPicture: (value: Value, state: PictureState) => React.ReactNode;
    /** What the row chooses: the small line over the mode's name, and the row's name for assistive tech. */
    caption: string;
    /** 放在按鈕右側、步進箭頭之前的那一枚引數，例如歌詞樣式的動畫強度。 */
    aside?: React.ReactNode;
    /** 該模式其餘的引數控制元件，放在按鈕下面一行；沒有（null、undefined、false）時這一行收起。 */
    params?: React.ReactNode;
    moreLabel: string;
    onOpenMore: () => void;
    /** Whether the row's picker is open; the section keeps it, so one clock serves both rows' pictures. */
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

const ModeStepperRow = <Value extends string>({
    value,
    options,
    onSelect,
    onStep,
    renderGlyph,
    renderPicture,
    caption,
    aside,
    params,
    moreLabel,
    onOpenMore,
    open,
    onOpenChange,
}: ModeStepperRowProps<Value>) => {
    const canStep = options.length > 1;
    const reduced = useKitReducedMotion();
    const triggerRef = useRef<HTMLButtonElement>(null);
    // 0 表示不是箭頭觸發的（從小圖裡選或外部改），此時只淡入不滑動。
    const [stepDirection, setStepDirection] = useState<-1 | 0 | 1>(0);
    const selectedLabel = options.find(option => option.value === value)?.label ?? value;

    const enterOffset = reduced ? 0 : stepDirection * STEP_ENTER_OFFSET_PX;

    const handleSelect = (nextValue: Value) => {
        setStepDirection(0);
        onSelect(nextValue);
    };

    const renderStepButton = (direction: -1 | 1) => (
        <motion.button
            type="button"
            onClick={() => {
                setStepDirection(direction);
                onStep(direction);
            }}
            disabled={!canStep}
            whileTap={canStep && !reduced ? { scale: 0.82, x: direction * 2 } : undefined}
            transition={kitTransition('fast', reduced)}
            className="st-t-fast flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[color:var(--st-t3)] transition-colors hover:bg-[var(--st-fill)] hover:text-[color:var(--st-t1)] disabled:cursor-not-allowed disabled:opacity-40"
            aria-label={`${caption} ${direction === -1 ? '−' : '+'}`}
        >
            {direction === -1 ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
        </motion.button>
    );

    const hasParams = params !== null && params !== undefined && params !== false;

    return (
        <div className="py-1">
            <div className="flex items-center gap-1">
                {renderStepButton(-1)}

                <button
                    ref={triggerRef}
                    type="button"
                    onClick={() => onOpenChange(!open)}
                    className={`st-t-fast st-focus-inside flex h-12 min-w-0 flex-1 items-center rounded-[10px] pl-1.5 pr-2 text-left transition-colors hover:bg-[var(--st-fill)] ${open ? 'bg-[var(--st-fill)]' : ''}`}
                    aria-label={caption}
                    aria-haspopup="true"
                    aria-expanded={open}
                >
                    <motion.span
                        key={value}
                        initial={{ opacity: 0, x: enterOffset }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={kitTransition('move', reduced)}
                        className="flex min-w-0 flex-1 items-center gap-2.5"
                    >
                        <span className="grid h-[30px] w-12 shrink-0 place-items-center rounded-md bg-[var(--st-fill)] text-[color:var(--st-t2)] shadow-[inset_0_0_0_1px_var(--st-line)]">
                            {renderGlyph(value)}
                        </span>
                        <span className="min-w-0">
                            <span className="block text-[11.5px] leading-[15px] text-[color:var(--st-t3)]">{caption}</span>
                            {/* 下拉箭頭跟著模式名走：名字太長時名字截斷，箭頭留著。 */}
                            <span className="flex min-w-0 items-center gap-1">
                                <span className="truncate text-sm leading-[19px]">{selectedLabel}</span>
                                <ChevronDown size={13} className={`st-t-move shrink-0 text-[color:var(--st-t3)] transition-transform ${open ? 'rotate-180' : ''}`} />
                            </span>
                        </span>
                    </motion.span>
                </button>

                {aside && (
                    <motion.div
                        key={`${value}-aside`}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={kitTransition('move', reduced)}
                        className="flex shrink-0 items-center"
                    >
                        {aside}
                    </motion.div>
                )}

                {renderStepButton(1)}
            </div>

            {/* 收放的時候才裁掉溢位：放好以後開關抬起的那層陰影要露出來。 */}
            <AnimatePresence initial={false}>
                {hasParams && (
                    <motion.div
                        key="params"
                        initial={{ height: 0, opacity: 0, overflow: 'hidden' }}
                        animate={{ height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }}
                        exit={{ height: 0, opacity: 0, overflow: 'hidden' }}
                        transition={kitTransition('move', reduced)}
                    >
                        {/* 和按鈕之間留一道縫：按鈕懸停、展開時整塊鋪底色，貼著或壓上去會和引數疊在一起。
                            按鈕和引數的焦點框都畫在自己裡面（st-focus-inside），不伸進這道縫。 */}
                        <motion.div
                            key={value}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={kitTransition('move', reduced)}
                            className="flex min-h-7 flex-wrap items-center justify-end gap-1.5 pt-1"
                        >
                            {params}
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            <QuickEffectPicker<Value>
                anchorRef={triggerRef}
                open={open}
                onClose={() => onOpenChange(false)}
                value={value}
                options={options}
                picture={renderPicture}
                onChange={handleSelect}
                label={caption}
                moreLabel={moreLabel}
                onOpenMore={onOpenMore}
            />
        </div>
    );
};

export default ModeStepperRow;
