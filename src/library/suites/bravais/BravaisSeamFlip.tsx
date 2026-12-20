import React, { useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode, type Ref, type RefObject } from 'react';
import { BRAVAIS_REDUCED_FADE_MS } from './bravaisConstants';
import { useBravaisReducedTransitions } from './bravaisMotion';
import {
    clearSeamFlipPhase,
    playSeamFlipIn,
    playSeamFlipOut,
    refocusWithin,
    type BravaisSeamFlipAxis,
} from './bravaisSeamMotion';

// src/library/suites/bravais/BravaisSeamFlip.tsx
// 縫裡一塊內容的翻牌（設計稿 §7「縫內的過渡」）：
// - BravaisSeamFlip：`flipKey` 變了，這一塊先帶著舊內容轉出半圈（舊內容 inert，不可點、不進無障礙樹），轉到 90° 換成
//   新內容再轉回來；同一個 key 下的資料更新就地重新整理。轉出途中 key 又變了不重來，轉到 90° 時換成最新的。換內容前焦點在
//   這一塊裡的，換完落到新內容裡選中的那一項（否則第一個能聚焦的）。
// - useBravaisSeamFade：同一塊內容換了樣子（首頁頁籤縮成一個字、標題隱藏）——淡入新的樣子（只動 opacity）。
// - BravaisSeamFlipText：一行字（計數、狀態、日期）變了，新字只轉進半圈（不等舊字轉出，打字過濾時不拖慢）。
// 降低動態效果時兩者都換成淡入淡出（bravaisSeamMotion）。

type FlipProps = Omit<HTMLAttributes<HTMLDivElement>, 'children'> & {
    flipKey: string;
    axis?: BravaisSeamFlipAxis;
    children: ReactNode;
    ref?: Ref<HTMLDivElement>;
};

/** 把外面給的 ref 與自己用的 ref 接到同一個元素上。 */
const assignRef = <T,>(ref: Ref<T> | undefined, value: T | null) => {
    if (typeof ref === 'function') ref(value);
    else if (ref) (ref as React.MutableRefObject<T | null>).current = value;
};

export const BravaisSeamFlip: React.FC<FlipProps> = ({ flipKey, axis = 'y', children, ref, ...rest }) => {
    const reduced = useBravaisReducedTransitions();
    const elementRef = useRef<HTMLDivElement | null>(null);
    const [shownKey, setShownKey] = useState(flipKey);
    /** 此刻畫著的那個 key 的內容（同一個 key 下隨渲染重新整理；轉出途中停在舊的那份）。 */
    const shownChildrenRef = useRef<ReactNode>(children);
    if (shownKey === flipKey) shownChildrenRef.current = children;
    const flipping = shownKey !== flipKey;
    const latestKeyRef = useRef(flipKey);
    latestKeyRef.current = flipKey;
    const outRef = useRef<Animation | null>(null);
    const inRef = useRef<Animation | null>(null);
    /** 轉出放完、等新內容渲染出來再轉進；記著換之前焦點在不在這一塊裡。 */
    const pendingInRef = useRef<{ hadFocus: boolean } | null>(null);
    const reducedRef = useRef(reduced);
    reducedRef.current = reduced;

    const setRef = (element: HTMLDivElement | null) => {
        elementRef.current = element;
        assignRef(ref, element);
    };

    useLayoutEffect(() => {
        if (!flipping) return undefined;
        const element = elementRef.current;
        if (!element) {
            setShownKey(latestKeyRef.current);
            return undefined;
        }
        inRef.current?.cancel();
        inRef.current = null;
        const hadFocus = element.contains(document.activeElement);
        const out = playSeamFlipOut(element, axis, reducedRef.current);
        outRef.current = out;
        out.onfinish = () => {
            pendingInRef.current = { hadFocus };
            setShownKey(latestKeyRef.current);
        };
        return () => {
            // 轉出段放完後由轉進段接手；還沒放完（解除安裝）就地取消，內容回正。
            if (pendingInRef.current === null) {
                out.cancel();
                clearSeamFlipPhase(element);
            }
        };
    // 只在「開始翻」時跑：轉出途中 key 又變了，轉到 90° 時直接換成最新的（latestKeyRef）。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [flipping]);

    useLayoutEffect(() => {
        const pending = pendingInRef.current;
        if (pending === null) return;
        pendingInRef.current = null;
        outRef.current?.cancel();
        outRef.current = null;
        const element = elementRef.current;
        if (!element) return;
        if (pending.hadFocus) refocusWithin(element);
        inRef.current = playSeamFlipIn(element, axis, reducedRef.current, () => { inRef.current = null; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [shownKey]);

    useLayoutEffect(() => () => {
        outRef.current?.cancel();
        inRef.current?.cancel();
    }, []);

    return (
        <div ref={setRef} {...rest} inert={flipping || undefined} aria-hidden={flipping || rest['aria-hidden'] || undefined}>
            {flipping ? shownChildrenRef.current : children}
        </div>
    );
};

type FlipTextProps = HTMLAttributes<HTMLSpanElement> & {
    /** 變了就翻（一般就是顯示的文字）。 */
    flipKey: string;
    axis?: BravaisSeamFlipAxis;
    as?: 'span' | 'div' | 'p';
};

/** 一行字變了：新字轉進半圈（降級時淡入）。第一次掛載不翻。 */
export const BravaisSeamFlipText: React.FC<FlipTextProps> = ({ flipKey, axis = 'x', as = 'span', ...rest }) => {
    const reduced = useBravaisReducedTransitions();
    const elementRef = useRef<HTMLElement | null>(null);
    const previousRef = useRef(flipKey);
    const animationRef = useRef<Animation | null>(null);
    useLayoutEffect(() => {
        if (previousRef.current === flipKey) return;
        previousRef.current = flipKey;
        const element = elementRef.current;
        if (!element) return;
        animationRef.current?.cancel();
        animationRef.current = playSeamFlipIn(element, axis, reduced, () => { animationRef.current = null; });
    }, [axis, flipKey, reduced]);
    useLayoutEffect(() => () => animationRef.current?.cancel(), []);
    const Tag = as;
    return <Tag ref={(element: HTMLElement | null) => { elementRef.current = element; }} {...rest} />;
};

/** `key` 變了（第一次掛載不算），給這幾個元素放一段 0.18s 的淡入（只動 opacity，不影響量高度）。 */
export const useBravaisSeamFade = (key: string, ...refs: RefObject<HTMLElement | null>[]) => {
    const previousRef = useRef(key);
    useLayoutEffect(() => {
        if (previousRef.current === key) return undefined;
        previousRef.current = key;
        const animations = refs.flatMap(ref => (ref.current
            ? [ref.current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: BRAVAIS_REDUCED_FADE_MS, easing: 'ease-out' })]
            : []));
        return () => animations.forEach(animation => animation.cancel());
    // refs 是穩定的 ref 物件。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);
};
