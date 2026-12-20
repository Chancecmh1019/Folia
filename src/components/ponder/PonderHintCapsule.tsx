import React, { useLayoutEffect, useRef } from 'react';
import { motion, useIsPresent, useTransform } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { useReducedMotionFor } from '../../hooks/useReducedMotionFor';
import { ponderPointerX, ponderPointerY } from '../../stores/motionSignals';
import type { Theme } from '../../types';
import { ponderTransition } from './ponderMotion';
import { ponderLayerTokens, ponderWindowTokens } from './ponderTheme';
import { PONDER_QUIET_CAP, PonderKeyCombo } from './PonderKeyCap';

// src/components/ponder/PonderHintCapsule.tsx
// 思索的提示膠囊：一行，畫著鍵帽、「思索」和目標的名字。不可點選，不參與佈局。
//
// 位置全程走 MotionValue → useTransform，一次 React 重渲染都不產生：游標座標是每幀值，
// 寫進 state 就等於讓整棵樹按指標頻率重渲染（見 skills/frontend-runtime-guardrails）。
// 按住時的進度由 ponderHoldProgress 的 startPonderHoldProgress 用 WAAPI 直接驅動下面這四個
// ref（底色從左擦到右，兩段文案交替，文案那一格變寬），同樣不經過 React；懸停長按 G 和整頁的
// Ctrl+G 兩條路用的都是它。
//
// 「思索」換成「進入思索」時那一格要跟著變寬，名字才不會被壓住，也不用平時就留著空位；
// 提前鬆手，寬度和文案一起收回。

/** 膠囊相對游標的偏移，px。 */
const CURSOR_OFFSET_PX = 12;

/** 貼邊時留的餘量，px。 */
const VIEWPORT_MARGIN_PX = 8;

type PonderHintCapsuleProps = {
    label: string;
    /**
     * 長按之後會開啟的是哪個目標。
     *
     * 只寫「思索」的話，使用者在螢幕上同時壓著好幾個目標時（封面在面板裡、標籤頁在
     * 標籤排裡）沒法知道鬆手會講哪一個 —— 而這正是按元件劃分目標之後最容易踩空的地方。
     */
    targetName?: string;
    /**
     * 'cursor' 跟著指標走，給懸停某個元件那條路，鍵帽是 G；
     * 'page' 釘在螢幕底部中間，鍵帽是 Ctrl G —— 它是純鍵盤觸發，指標可能從沒動過，
     * 跟隨會把膠囊丟在視口左上角。
     */
    placement?: 'cursor' | 'page';
    theme?: Theme;
    isDaylight: boolean;
    wipeRef: React.RefObject<HTMLDivElement | null>;
    labelRef: React.RefObject<HTMLSpanElement | null>;
    holdLabelRef: React.RefObject<HTMLSpanElement | null>;
    /** 兩段文案共用的那一格。 */
    cellRef: React.RefObject<HTMLSpanElement | null>;
};

const PonderHintCapsule: React.FC<PonderHintCapsuleProps> = ({
    label,
    targetName,
    placement = 'cursor',
    theme,
    isDaylight,
    wipeRef,
    labelRef,
    holdLabelRef,
    cellRef,
}) => {
    const { t } = useTranslation();
    const calm = useReducedMotionFor('uiMicroMotion');
    const rootRef = useRef<HTMLDivElement | null>(null);
    // 自身尺寸量一次存 ref。貼邊鉗位每幀都要用它，但它只在掛載和語言切換時變 ——
    // 每幀去量會是一次強制重排。量的是佈局尺寸，不受入場那一下縮放影響。
    const sizeRef = useRef({ width: 160, height: 32 });
    // 膠囊自己的四個節點。長按進度寫的是上面傳下來的那組共用 ref，由在場的膠囊把自己的節點交上去。
    const ownWipeRef = useRef<HTMLDivElement | null>(null);
    const ownLabelRef = useRef<HTMLSpanElement | null>(null);
    const ownHoldLabelRef = useRef<HTMLSpanElement | null>(null);
    const ownCellRef = useRef<HTMLSpanElement | null>(null);
    const isPresent = useIsPresent();

    // 換膠囊時會有兩個同時在頁面裡：一個在退場，一個在場（新掛上的，或者退到一半又被叫回來的）。
    // 兩個拿的是同一組共用 ref，所以不能把它直接掛在節點上 —— 後解除安裝的那個會把它清成 null，
    // 下一次長按就沒有進度可看。在場的那個交上去；讓位時只在共用的還指著自己時才清掉。
    useLayoutEffect(() => {
        if (!isPresent) {
            return undefined;
        }
        const wipe = ownWipeRef.current;
        wipeRef.current = wipe;
        labelRef.current = ownLabelRef.current;
        holdLabelRef.current = ownHoldLabelRef.current;
        cellRef.current = ownCellRef.current;
        return () => {
            if (wipeRef.current !== wipe) {
                return;
            }
            wipeRef.current = null;
            labelRef.current = null;
            holdLabelRef.current = null;
            cellRef.current = null;
        };
    }, [isPresent, wipeRef, labelRef, holdLabelRef, cellRef]);

    useLayoutEffect(() => {
        const node = rootRef.current;
        const cell = ownCellRef.current;
        const rest = ownLabelRef.current?.offsetWidth ?? 0;
        const hold = ownHoldLabelRef.current?.offsetWidth ?? 0;
        // 那一格平時是靜止文案那麼寬。
        if (cell && rest > 0) {
            cell.style.width = `${rest}px`;
        }
        if (node && node.offsetWidth > 0) {
            // 按住時會變寬的那一點也算進去，貼著右邊緣時才不會長出視口。
            sizeRef.current = { width: node.offsetWidth + Math.max(0, hold - rest), height: node.offsetHeight };
        }
    }, [label, targetName]);

    const x = useTransform(ponderPointerX, value => {
        const max = window.innerWidth - sizeRef.current.width - VIEWPORT_MARGIN_PX;
        return Math.max(VIEWPORT_MARGIN_PX, Math.min(max, value + CURSOR_OFFSET_PX));
    });
    const y = useTransform(ponderPointerY, value => {
        const max = window.innerHeight - sizeRef.current.height - VIEWPORT_MARGIN_PX;
        const below = value + CURSOR_OFFSET_PX;
        // 游標下方放不下（指著貼底的進度條膠囊、面板按鈕時）就翻到游標上方，不再貼著視窗底邊壓在膠囊下沿上。
        if (below > max) {
            return Math.max(VIEWPORT_MARGIN_PX, value - CURSOR_OFFSET_PX - sizeRef.current.height);
        }
        return Math.max(VIEWPORT_MARGIN_PX, below);
    });

    const isPinned = placement === 'page';
    const transition = ponderTransition('base', calm);
    const small = calm ? 1 : 0.94;

    return (
        <motion.div
            ref={rootRef}
            style={{ ...(isPinned ? {} : { x, y }), ...ponderLayerTokens(isDaylight, theme) }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={transition}
            // z-[205]：要壓過思索的教程索引（195）和幫助對話方塊（200），否則在這些頁面內
            // 懸停目標時，已經命中的提示會被頁面本身遮住。它仍低於教程層（220）。
            className={`pointer-events-none fixed z-[205] select-none ${
                isPinned ? 'inset-x-0 bottom-24 flex justify-center' : 'left-0 top-0'
            }`}
            data-testid="ponder-hint-capsule"
            data-ponder-hint-placement={placement}
            aria-hidden="true"
        >
            {/* 從指標那個角長出來；釘在底部的那個從自己的底邊長出來。 */}
            <motion.div
                initial={{ scale: small }}
                animate={{ scale: 1 }}
                exit={{ scale: small }}
                transition={transition}
                className="relative flex h-8 items-center gap-2 overflow-hidden rounded-[10px] bg-[var(--st-menu)] pl-1.5 pr-3 text-[13px] text-[color:var(--st-t1)] shadow-[0_10px_28px_rgba(0,0,0,0.32),0_0_0_1px_var(--st-line2)]"
                style={{
                    ...ponderWindowTokens(isDaylight, theme, calm),
                    originX: isPinned ? 0.5 : 0,
                    originY: isPinned ? 1 : 0,
                }}
            >
                {/* 長按進度：由 WAAPI 把 scaleX 從 0 推到 1，不是 React 狀態。 */}
                <div
                    ref={ownWipeRef}
                    className="absolute inset-0 origin-left bg-[var(--st-accent)] opacity-[0.18]"
                    style={{ transform: 'scaleX(0)' }}
                />
                <span className="relative flex">
                    <PonderKeyCombo combo={isPinned ? 'Mod G' : 'G'} {...PONDER_QUIET_CAP} />
                </span>
                {/* 兩段文案疊在同一格里交替；這一格平時是「思索」那麼寬。兩段都靠右：
                    「進入思索」的後兩個字正好壓在「思索」上，變寬時露出來的只是前面的「進入」。 */}
                <span ref={ownCellRef} className="relative grid grid-cols-[minmax(0,1fr)] overflow-hidden whitespace-nowrap text-[color:var(--st-t2)]">
                    <span ref={ownLabelRef} className="w-max justify-self-end [grid-area:1/1]">{label}</span>
                    <span ref={ownHoldLabelRef} className="w-max justify-self-end [grid-area:1/1]" style={{ opacity: 0 }}>
                        {t('ponder.hintCapsuleHold')}
                    </span>
                </span>
                {/* 目標名不跟著交替：按住的全程都要看得見講的是哪一個。 */}
                {targetName ? <b className="relative whitespace-nowrap font-medium">{targetName}</b> : null}
            </motion.div>
        </motion.div>
    );
};

export default PonderHintCapsule;
