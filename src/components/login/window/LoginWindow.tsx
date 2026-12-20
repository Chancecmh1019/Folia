import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { OnlineProviderId } from '../../../types/onlineMusic';
import { KIT_EASE, KIT_MOTION, useKitReducedMotion } from '../../modal/settings/kit/motion';
import Sheet from '../../shared/Sheet';
import type { LoginOrigin } from '../loginWindowStore';
import { PlatformMark, platformMarkOf } from '../PlatformMark';
import '../login.css';

// src/components/login/window/LoginWindow.tsx
// 登入視窗的框和版面：772 寬、至少 420 高，左邊是平臺的那一列，右邊上面是標題，下面是那一塊畫和它
// 旁邊的話。框是共用的 Sheet（背後的遮罩、焦點留在窗口裡、關閉按鈕、Esc、點遮罩關閉都是它的）。
// 視窗帶一點正在看的那個平臺的顏色；等待時從那一塊畫往外走的圈也畫在視窗的底上。
// 應用的視窗比它窄的時候，那一列橫到上面成一排，那一塊畫站到話的上面。
// 視窗從按下去的那個東西的那一邊出來，平臺的記號從那裡走進標題。

const WIDTH = 772;
/** Sheet 在視窗四周留的邊。 */
const MARGIN = 16;
const REST_HEIGHT = 420;
/** 寬版面裡那一塊畫的中心在窗口裡的位置：圈從這裡往外走。 */
const TILE_CENTER = { x: 212 + 24 + 100, y: 130 + 100 };
/** 標題前面那個記號的大小。 */
const LEAD = 24;

const useNarrow = (): boolean => {
    const query = `(max-width: ${WIDTH + 2 * MARGIN - 1}px)`;
    const [narrow, setNarrow] = useState(() => window.matchMedia(query).matches);
    useEffect(() => {
        const media = window.matchMedia(query);
        const read = () => setNarrow(media.matches);
        media.addEventListener('change', read);
        return () => media.removeEventListener('change', read);
    }, [query]);
    return narrow;
};

/**
 * 平臺的記號從按下去的地方走進標題（480 毫秒，兩頭慢，縮到標題裡那個記號的大小），走的時候標題裡的
 * 那一個先不顯。只在視窗開在一個平臺上的那一次走，換了平臺就不走了。
 * 回的是要畫的那個在路上的記號，和標題裡那個記號要用的 ref。
 */
const useMarkArrival = (isOpen: boolean, origin: LoginOrigin | null, providerId: OnlineProviderId | null, label: string) => {
    const leadRef = useRef<HTMLSpanElement>(null);
    const flyRef = useRef<HTMLSpanElement>(null);
    // 這一次開啟還欠著一次走：視窗剛開，標題裡的記號還沒有出現過。
    const [owed, setOwed] = useState(false);
    useLayoutEffect(() => setOwed(isOpen && Boolean(origin?.providerId)), [isOpen, origin]);
    const onTheWay = owed && providerId !== null && providerId === origin?.providerId;
    useLayoutEffect(() => {
        if (!owed || providerId === null) return undefined;
        const lead = leadRef.current;
        const fly = flyRef.current;
        const panel = lead?.closest<HTMLElement>('[role="dialog"]');
        if (!onTheWay || !origin || !lead || !fly || !panel) {
            setOwed(false);
            return undefined;
        }
        // 標題裡那個記號落定之後的位置：視窗這時還在進場的路上，所以從版面算，不從螢幕上量。
        let x = (window.innerWidth - panel.offsetWidth) / 2;
        let y = Math.max(MARGIN, window.innerHeight / 2 - REST_HEIGHT / 2);
        for (let at: HTMLElement | null = lead; at && at !== panel; at = at.offsetParent as HTMLElement | null) {
            x += at.offsetLeft;
            y += at.offsetTop;
        }
        const half = origin.size / 2;
        const flight = fly.animate([
            { transform: `translate(${origin.x - half}px, ${origin.y - half}px)` },
            { transform: `translate(${x + LEAD / 2 - half}px, ${y + LEAD / 2 - half}px) scale(${LEAD / origin.size})` },
        ], { duration: KIT_MOTION.show * 1000, easing: `cubic-bezier(${KIT_EASE.inOut.join(', ')})`, fill: 'forwards' });
        flight.onfinish = () => setOwed(false);
        return () => flight.cancel();
        // 跟著「欠不欠」和選中的平臺走；origin 在一次開啟裡不變。
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [owed, providerId]);
    const flying = onTheWay && origin && providerId ? createPortal(
        <span ref={flyRef} className="pointer-events-none fixed left-0 top-0 z-[300] inline-flex">
            <PlatformMark providerId={providerId} label={label} size={origin.size} />
        </span>,
        document.body,
    ) : null;
    return { leadRef, flying, onTheWay };
};

type LoginWindowProps = {
    isOpen: boolean;
    onClose: () => void;
    title: string;
    closeTip: string;
    /** 正在看的平臺：標題前是它的記號，視窗帶它的顏色。沒有選就是 null。 */
    providerId: OnlineProviderId | null;
    providerLabel: string;
    /** 正在等：圈從那一塊畫往外走。 */
    rings: boolean;
    column: (lie: 'column' | 'row') => React.ReactNode;
    tile: React.ReactNode;
    message: React.ReactNode;
    /** 那一塊畫和話的下面：展開的詳情。只有它讓視窗變高，往下長。 */
    below?: React.ReactNode;
    /** 按下去開啟視窗的那個東西在哪：視窗從那一邊出來。 */
    origin?: LoginOrigin | null;
    /** 鋪在視窗上面的東西（登入成功的那一面顏色）；`narrow` 是窄版面。 */
    overlay?: (narrow: boolean) => React.ReactNode;
    /** 視窗原來說的（標題、那一列、那一行話）淡掉，只留那一塊畫和關閉按鈕：上面要鋪東西了。 */
    quiet?: boolean;
    /** 窗口放大着淡出，而不是往下收。 */
    leavesThrough?: boolean;
};

export const LoginWindow: React.FC<LoginWindowProps> = ({
    isOpen, onClose, title, closeTip, providerId, providerLabel, rings, column, tile, message, below, origin = null, overlay, quiet = false, leavesThrough = false,
}) => {
    const narrow = useNarrow();
    const still = useKitReducedMotion();
    const mark = providerId ? platformMarkOf(providerId, providerLabel) : null;
    // 這個平臺的顏色，和畫在它上面的字的顏色。
    const colour = { '--login-pc': mark?.color ?? 'var(--st-t3)', '--login-on-pc': mark?.onColor ?? 'var(--st-win)' } as React.CSSProperties;
    // 視窗從按下去的那一邊出來：走那段距離的三成。
    const from = useMemo(() => (origin && !still ? { x: (origin.x - window.innerWidth / 2) * 0.3, y: (origin.y - window.innerHeight / 2) * 0.3 } : null), [origin, still]);
    const arrival = useMarkArrival(isOpen, still ? null : origin, providerId, providerLabel);
    const fades = `st-t-fast transition-opacity ${quiet ? 'opacity-0' : ''}`;

    return (
        <>
            <Sheet
                isOpen={isOpen}
                onClose={onClose}
                size="side"
                restHeight={REST_HEIGHT}
                title={title}
                closeTip={closeTip}
                from={from}
                quiet={quiet}
                leave={leavesThrough ? 'through' : undefined}
                ponderId="sign-in"
                titleLead={providerId ? (
                    <span ref={arrival.leadRef} className="inline-flex" style={arrival.onTheWay ? { opacity: 0 } : undefined}>
                        <PlatformMark providerId={providerId} label={providerLabel} size={LEAD} />
                    </span>
                ) : undefined}
                aside={narrow ? undefined : (
                    <div className="relative w-[212px] shrink-0 bg-[var(--st-side)] shadow-[inset_-1px_0_0_var(--st-line)]" style={{ '--login-edge': 'var(--st-side)' } as React.CSSProperties}>
                        <div className={`absolute inset-0 flex flex-col p-2 ${fades}`}>{column('column')}</div>
                    </div>
                )}
                underlay={mark && (
                    <div className="absolute inset-0" style={colour} data-login-still={still || undefined}>
                        <div
                            key={providerId}
                            className="login-fade absolute inset-0"
                            style={{ background: 'radial-gradient(62% 120% at 100% 0%, color-mix(in srgb, var(--login-pc) 17%, transparent), transparent 72%)' }}
                        />
                        {rings && !narrow && (
                            <svg className="login-rings login-fade absolute overflow-visible" width="1" height="1" style={{ left: TILE_CENTER.x, top: TILE_CENTER.y }}>
                                <circle r="104" /><circle r="104" /><circle r="104" />
                            </svg>
                        )}
                    </div>
                )}
                overlay={overlay && <div className="absolute inset-0" style={colour}>{overlay(narrow)}</div>}
            >
                <div style={colour} data-login-still={still || undefined} className={narrow ? 'flex flex-col gap-4' : 'pb-1 pt-[70px]'}>
                    {narrow && <div className={`-mx-2 ${fades}`}>{column('row')}</div>}
                    <div className={narrow ? 'flex flex-col items-center gap-4' : 'flex gap-6'}>
                        {tile}
                        <div className={`${narrow ? 'flex w-full min-w-0' : 'flex min-w-0 flex-1'} ${fades}`}>{message}</div>
                    </div>
                    {below}
                </div>
            </Sheet>
            {arrival.flying}
        </>
    );
};

export default LoginWindow;
