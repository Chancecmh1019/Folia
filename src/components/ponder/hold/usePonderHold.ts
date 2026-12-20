import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PONDER_HOLD_DURATION_MS, startPonderHoldProgress, type PonderHoldProgressRefs } from './ponderHoldProgress';

// src/components/ponder/hold/usePonderHold.ts
// 「按住，等擦除走滿，進入思索」。兩條入口共用這一份：懸停某個元件後長按 G
// （usePonderHoldToEnter），和任意頁面上長按 Ctrl+G（usePagePonderShortcut）。
//
// 兩條入口各自只說三件事：哪一下 keydown 歸它、哪個鍵鬆開算放棄、按滿了開什麼。
// 怎麼計時、怎麼取消、怎麼吃掉按鍵、進度什麼時候開始畫，都在這裡，兩邊一樣。

/**
 * 一次長按的計時規則，不碰 DOM：按下起算，按滿 durationMs 報一次，中途鬆開這一次作廢。
 * 已經按著的時候再按（鍵盤的自動重複）不重新計時。
 */
export const createPonderHold = (durationMs: number, onFull: () => void) => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    return {
        /** 開始了返回 true；已經按著返回 false。 */
        press: (): boolean => {
            if (timer !== null) {
                return false;
            }
            timer = setTimeout(() => {
                timer = null;
                onFull();
            }, durationMs);
            return true;
        },
        /** 作廢了返回 true；本來就沒按著返回 false。 */
        release: (): boolean => {
            if (timer === null) {
                return false;
            }
            clearTimeout(timer);
            timer = null;
            return true;
        },
    };
};

type PonderHoldOptions = {
    /** false = 這條入口此刻不聽鍵盤。 */
    enabled: boolean;
    /** 它一變，正在進行的那一次長按作廢（懸停換了一個元件）。 */
    resetKey?: unknown;
    /** 這一下 keydown 歸不歸這條入口：哪個鍵、帶不帶修飾鍵、焦點在哪。 */
    accepts: (event: KeyboardEvent) => boolean;
    /** 哪個鍵鬆開算放棄。 */
    releasedBy: (event: KeyboardEvent) => boolean;
    /** 按著的時候又按了一個不歸這條入口的鍵，算不算放棄。不給就不算。 */
    abandonedByKeyDown?: (event: KeyboardEvent) => boolean;
    /** 長按開始的那一下。 */
    onPress?: () => void;
    /** 按滿了。 */
    onFull: () => void;
    /** 進度往這幾個節點上寫。 */
    refs: PonderHoldProgressRefs;
};

/** 聽鍵盤、計時、畫進度。返回此刻是不是正按著。 */
export const usePonderHold = ({ enabled, resetKey, accepts, releasedBy, abandonedByKeyDown, onPress, onFull, refs }: PonderHoldOptions): boolean => {
    const [isHolding, setIsHolding] = useState(false);
    const { wipeRef, labelRef, holdLabelRef, cellRef } = refs;
    const animationsRef = useRef<Animation[]>([]);
    // 監聽不跟著每次渲染重掛（重掛會把正在進行的長按取消）；入口此刻的說法每次渲染換進來。
    const entryRef = useRef({ accepts, releasedBy, abandonedByKeyDown, onPress, onFull });
    useLayoutEffect(() => {
        entryRef.current = { accepts, releasedBy, abandonedByKeyDown, onPress, onFull };
    });

    useEffect(() => {
        if (!enabled) {
            return;
        }

        const hold = createPonderHold(PONDER_HOLD_DURATION_MS, () => {
            // 按滿：膠囊馬上要退場，擦除留在走滿的樣子，不收回去。
            animationsRef.current = [];
            setIsHolding(false);
            entryRef.current.onFull();
        });

        const release = () => {
            if (!hold.release()) {
                return;
            }
            animationsRef.current.forEach(animation => animation.cancel());
            animationsRef.current = [];
            setIsHolding(false);
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (!entryRef.current.accepts(event)) {
                if (entryRef.current.abandonedByKeyDown?.(event)) {
                    release();
                }
                return;
            }
            // 這個鍵歸我們了。自動重複的那幾下也吃掉：按住的這 400ms 裡它一旦開始，
            // 一串 g 就會落到底下的輸入框或者別的快捷鍵上。
            event.preventDefault();
            event.stopPropagation();

            if (event.repeat || !hold.press()) {
                return;
            }
            entryRef.current.onPress?.();
            setIsHolding(true);
        };

        const handleKeyUp = (event: KeyboardEvent) => {
            if (entryRef.current.releasedBy(event)) {
                release();
            }
        };

        const handleVisibilityChange = () => {
            if (document.hidden) release();
        };

        window.addEventListener('keydown', handleKeyDown, { capture: true });
        window.addEventListener('keyup', handleKeyUp, { capture: true });
        window.addEventListener('blur', release);
        document.addEventListener('visibilitychange', handleVisibilityChange);

        return () => {
            window.removeEventListener('keydown', handleKeyDown, { capture: true });
            window.removeEventListener('keyup', handleKeyUp, { capture: true });
            window.removeEventListener('blur', release);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            release();
        };
    }, [enabled, resetKey]);

    // 進度在這裡開始畫而不是 keydown 裡：頁面級那顆膠囊是 isHolding 變 true 之後才渲染的，
    // 在 keydown 當場去拿那幾個 ref 只會拿到 null。
    useLayoutEffect(() => {
        if (isHolding) {
            animationsRef.current = startPonderHoldProgress({ wipeRef, labelRef, holdLabelRef, cellRef });
        }
    }, [isHolding, wipeRef, labelRef, holdLabelRef, cellRef]);

    return isHolding;
};
