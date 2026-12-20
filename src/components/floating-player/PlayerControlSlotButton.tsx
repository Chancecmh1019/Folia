import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { resolvePlayerControlSlot, type PlayerControlSlotActionId, type PlayerControlSlotContext } from './playerControlSlotActions';

// src/components/floating-player/PlayerControlSlotButton.tsx
// 進度條膠囊右側的一個可自定義槽位。樣式沿用原來寫死的迴圈 / 歌詞時間軸按鈕。

/** 按住這麼久算長按，開啟原地更換浮層。 */
const LONG_PRESS_MS = 500;
/** 手指挪動超過這個距離就當是在滑動，不再算長按。 */
const LONG_PRESS_SLOP_PX = 10;
/**
 * 按下後過這麼久才開始畫蓄力圈：普通點一下不到這個時間就鬆開了，不該每次點都閃一圈。
 * 圈在剩下的時間裡畫滿，畫滿的那一刻正好開啟浮層。
 */
const PRESS_FEEDBACK_DELAY_MS = 140;

interface PlayerControlSlotButtonProps {
    actionId: PlayerControlSlotActionId;
    context: PlayerControlSlotContext;
    primaryColor: string;
    isDaylight?: boolean;
    /** 定位模式或播放源不可控時，整排按鈕一起失效。 */
    controlsDisabled?: boolean;
    className?: string;
    /** 右鍵或長按時呼叫，交出按鈕當下的位置；不傳就沒有原地更換。 */
    onCustomize?: (anchorRect: DOMRect) => void;
}

const PlayerControlSlotButton: React.FC<PlayerControlSlotButtonProps> = ({
    actionId,
    context,
    primaryColor,
    isDaylight,
    controlsDisabled = false,
    className = '',
    onCustomize,
}) => {
    const { t } = useTranslation();
    const slot = resolvePlayerControlSlot(actionId, context);
    const Icon = slot.icon;
    const disabled = slot.disabled || controlsDisabled;
    const label = t(slot.labelKey);
    const longPressRef = useRef<{ timer: number; x: number; y: number; } | null>(null);
    // 長按已經打開了浮層，緊跟著的那次 click 和 contextmenu 不能再當成一次點按。
    const suppressClickRef = useRef(false);
    // 正在按住、還沒到長按：只在按下、鬆開、取消、觸發時翻轉，不跟指標移動。
    const [isPressing, setIsPressing] = useState(false);
    const reduceMotion = useReducedMotion();

    const cancelLongPress = () => {
        if (longPressRef.current) {
            window.clearTimeout(longPressRef.current.timer);
            longPressRef.current = null;
        }
        setIsPressing(false);
    };
    useEffect(() => cancelLongPress, []);

    // 三段視覺：已開啟（迴圈非 off / 已喜愛）高亮，不可用壓暗，其餘是低透明度的常態。
    const stateClass = disabled
        ? 'cursor-not-allowed opacity-20'
        : slot.active
            ? (isDaylight ? 'bg-black/10 text-black' : 'bg-white/20')
            : `opacity-40 hover:opacity-100 ${isDaylight ? 'hover:bg-black/5' : 'hover:bg-white/10'}`;

    // 動作暫時不可用（比如沒有歌詞時的時間軸）時按鈕仍要能右鍵更換，所以只有整排失效才用原生 disabled，
    // 原生 disabled 的按鈕收不到 contextmenu 和 pointer 事件。
    const canCustomize = Boolean(onCustomize) && !controlsDisabled;

    return (
        <button
            type="button"
            // 思索教程按它認這個槽位放的是哪個動作。純標記，不參與任何行為。
            data-ponder-slot={actionId}
            onClick={(e) => {
                e.stopPropagation();
                if (suppressClickRef.current) {
                    suppressClickRef.current = false;
                    return;
                }
                if (disabled) {
                    return;
                }
                slot.onActivate(e.currentTarget.getBoundingClientRect());
            }}
            onContextMenu={(e) => {
                if (!canCustomize) {
                    return;
                }
                e.preventDefault();
                e.stopPropagation();
                if (suppressClickRef.current) {
                    // 安卓長按之後瀏覽器還會補一個 contextmenu，浮層已經開了。
                    return;
                }
                onCustomize?.(e.currentTarget.getBoundingClientRect());
            }}
            onPointerDown={(e) => {
                suppressClickRef.current = false;
                // 滑鼠、觸屏、筆都能長按；滑鼠只認主鍵按住，右鍵已經由 contextmenu 處理了。
                if (!canCustomize || (e.pointerType === 'mouse' && e.button !== 0)) {
                    return;
                }
                cancelLongPress();
                const target = e.currentTarget;
                setIsPressing(true);
                longPressRef.current = {
                    x: e.clientX,
                    y: e.clientY,
                    timer: window.setTimeout(() => {
                        longPressRef.current = null;
                        suppressClickRef.current = true;
                        setIsPressing(false);
                        onCustomize?.(target.getBoundingClientRect());
                    }, LONG_PRESS_MS),
                };
            }}
            onPointerMove={(e) => {
                const press = longPressRef.current;
                if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > LONG_PRESS_SLOP_PX) {
                    cancelLongPress();
                }
            }}
            onPointerUp={cancelLongPress}
            onPointerCancel={cancelLongPress}
            onPointerLeave={cancelLongPress}
            disabled={controlsDisabled}
            aria-disabled={disabled}
            // 長按要換按鈕，不能讓 iOS 彈出系統的文本選擇和長按選單。
            className={`relative select-none rounded-full p-2 transition-colors [-webkit-touch-callout:none] ${stateClass} ${className}`}
            style={{
                color: primaryColor,
                // 按住時按鈕慢慢縮一點、亮起來，和外圈一起讀作「再按一會兒就會有事發生」；鬆開很快彈回。
                ...(isPressing ? { opacity: 1 } : null),
                ...(reduceMotion ? null : {
                    transform: isPressing ? 'scale(0.88)' : 'scale(1)',
                    transition: isPressing
                        ? `transform ${LONG_PRESS_MS - PRESS_FEEDBACK_DELAY_MS}ms cubic-bezier(0.2, 0.8, 0.2, 1) ${PRESS_FEEDBACK_DELAY_MS}ms, background-color 150ms`
                        : 'transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1), background-color 150ms',
                }),
            }}
            title={canCustomize ? `${label}\n${t('player.slotCustomizeHint')}` : label}
            aria-label={label}
        >
            <Icon
                size={20}
                className="sm:h-[18px] sm:w-[18px]"
                fill={slot.filled ? 'currentColor' : 'none'}
            />
            {/* 蓄力圈：從頂上順時針畫滿，畫滿時浮層開啟。 */}
            <AnimatePresence>
                {isPressing && !reduceMotion && (
                    <motion.svg
                        key="press-ring"
                        aria-hidden="true"
                        viewBox="0 0 36 36"
                        className="pointer-events-none absolute -inset-0.5 -rotate-90"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1, transition: { duration: 0.12, delay: PRESS_FEEDBACK_DELAY_MS / 1000 } }}
                        exit={{ opacity: 0, transition: { duration: 0.15 } }}
                    >
                        <motion.circle
                            cx="18"
                            cy="18"
                            r="16.5"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            initial={{ pathLength: 0 }}
                            animate={{
                                pathLength: 1,
                                transition: {
                                    duration: (LONG_PRESS_MS - PRESS_FEEDBACK_DELAY_MS) / 1000,
                                    delay: PRESS_FEEDBACK_DELAY_MS / 1000,
                                    ease: 'linear',
                                },
                            }}
                        />
                    </motion.svg>
                )}
            </AnimatePresence>
        </button>
    );
};

export default PlayerControlSlotButton;
