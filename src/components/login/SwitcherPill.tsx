import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useMotionValueEvent } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { providerDisplayName } from '../../i18n/providerName';
import { playerBottomBarLiveOffset } from '../../stores/motionSignals';
import type { LibraryAccountController } from '../../library/core/account/account.contract';
import { useLibraryAccountProviders } from '../../library/core/account/useLibraryAccount';
import { PLAYER_BOTTOM_BAR_BASE_OFFSET_PX, resolvePlayerBottomComponentBottomPx } from '../../utils/playerBottomBarLayout';
import { Tooltip } from '../modal/settings/kit';
import { settingsTokens, useSettingsKitTheme } from '../modal/settings/kit/kitTheme';
import { kitMotionTokens, useKitReducedMotion } from '../modal/settings/kit/motion';
import { openLoginWindow, useLoginWindowStore } from './loginWindowStore';
import { AccountPicture, PlatformMark } from './PlatformMark';
import { pillProvider, pillSeenNext, rowStatus, type PillSeen } from './platformRows';

// src/components/login/SwitcherPill.tsx
// 主頁右下角的切換器：正在用的賬號的頭像，角上是平臺的記號（沒有人登入時只有記號；登入失效時記號上
// 一個黃點），旁邊是返回播放器的按鈕。點頭像開啟登入視窗，開在正在用的平臺上；換平臺、退出登入都在
// 那個窗口裡。換了平臺或者登入之後，平臺的名字在頭像旁邊展開，停 1.8 秒再收回去。

/** 名字展開著的時間。 */
const LABEL_STAYS_MS = 1800;

type SwitcherPillProps = {
    /** 平臺和它們的賬號來自賬戶 controller。 */
    account: LibraryAccountController;
    onBackToPlayer: () => void;
};

const SwitcherPill: React.FC<SwitcherPillProps> = ({ account, onBackToPlayer }) => {
    const { t } = useTranslation();
    const { providers, activeProviderId } = useLibraryAccountProviders(account);
    const { isDaylight, theme } = useSettingsKitTheme();
    const reduced = useKitReducedMotion();
    const rootRef = useRef<HTMLDivElement>(null);
    const baseBottomPxRef = useRef(16);
    const provider = pillProvider(providers, activeProviderId);
    const status = provider ? rowStatus(provider) : 'signed-out';

    /**
     * 預設高度保留原 CSS（`bottom-4 md:bottom-6`），只有真的產生抬升量時才寫內聯 bottom。
     *
     * 不是潔癖：把位置常駐交給 motion 的 style 會給這一層加上 will-change，元素被提升成
     * 獨立合成層，文字柵格化隨之改變 —— app.screenshot 的 local-library 基線能直接照出來。
     */
    const syncBottomOffset = useCallback((globalOffsetPx: number) => {
        const root = rootRef.current;
        if (!root) return;
        if (globalOffsetPx === PLAYER_BOTTOM_BAR_BASE_OFFSET_PX) {
            root.style.removeProperty('bottom');
            return;
        }
        root.style.bottom = `${resolvePlayerBottomComponentBottomPx(globalOffsetPx, baseBottomPxRef.current)}px`;
    }, []);

    useMotionValueEvent(playerBottomBarLiveOffset, 'change', syncBottomOffset);

    /** 先撤掉內聯值量回 CSS 裡的原始底距（斷點會改它），再按當前抬升量重寫。 */
    const measureAndSync = useCallback(() => {
        const root = rootRef.current;
        if (!root) return;
        root.style.removeProperty('bottom');
        const measured = Number.parseFloat(getComputedStyle(root).bottom);
        baseBottomPxRef.current = Number.isFinite(measured) ? measured : 16;
        syncBottomOffset(playerBottomBarLiveOffset.get());
    }, [syncBottomOffset]);

    /**
     * 用 callback ref 而不是掛載時的 layout effect：providers 還沒到位時下面會 return null，
     * 那一次 effect 拿到的 ref 是空的，而它不會再跑第二遍 —— 切換器就會一直停在原位，
     * 底部其他元件卻已經抬起來了。節點真正出現時才量，才不會有這個空窗。
     */
    const setRootNode = useCallback((node: HTMLDivElement | null) => {
        rootRef.current = node;
        if (node) {
            measureAndSync();
        }
    }, [measureAndSync]);

    // 斷點跨過去時 CSS 裡的原始底距會變，重量一次。
    useEffect(() => {
        window.addEventListener('resize', measureAndSync);
        return () => window.removeEventListener('resize', measureAndSync);
    }, [measureAndSync]);

    // 這裡畫的這個平臺剛確認了一次登入、動畫還沒放完：頭像要從視窗飛過來，落下之前這裡先不畫它，名字也等它
    // 落下再展開。正在登入的是別的平臺時，這裡什麼都不變。
    const shownId = provider?.providerId;
    const landing = useLoginWindowStore(state => state.landing !== null && state.landing === shownId);

    // 換了平臺，或者這個平臺剛登入上：名字展開一會兒（規則在 pillSeenNext）。
    const signedIn = status === 'signed-in';
    const known = provider !== null && provider.status !== 'unknown';
    const previousRef = useRef<PillSeen>({ shownId, signedIn, known });
    const labelTimerRef = useRef<number | undefined>(undefined);
    const [showLabel, setShowLabel] = useState(false);
    useEffect(() => {
        const next = pillSeenNext(previousRef.current, { shownId, signedIn, known }, landing);
        previousRef.current = next.seen;
        if (!next.unfolds) return;
        setShowLabel(true);
        window.clearTimeout(labelTimerRef.current);
        labelTimerRef.current = window.setTimeout(() => setShowLabel(false), LABEL_STAYS_MS);
    }, [shownId, signedIn, known, landing]);
    useEffect(() => () => window.clearTimeout(labelTimerRef.current), []);

    if (!provider) return null;

    return (
        <div
            ref={setRootNode}
            data-testid="online-provider-switcher"
            className="pointer-events-auto absolute bottom-4 right-4 z-[100] md:bottom-6 md:right-6"
            style={{ ...settingsTokens(isDaylight, theme), ...kitMotionTokens(reduced), '--login-edge': 'var(--st-menu)' } as React.CSSProperties}
        >
            <div className="flex items-center rounded-[26px] bg-[var(--st-menu)] p-0.5 text-[color:var(--st-t1)] shadow-lg md:p-1.5">
                <Tooltip text={t('home.switchOnlineProvider')} className="inline-flex">
                    <button
                        type="button"
                        onClick={event => openLoginWindow(provider.providerId, event.currentTarget.querySelector('[data-login-pill]'))}
                        aria-label={t('home.switchOnlineProvider')}
                        className="st-t-fast flex h-10 min-w-10 items-center rounded-full transition-colors hover:bg-[var(--st-fill)]"
                    >
                        {/* 登入視窗從這裡出來，登入成功後頭像飛回這裡（done/LoginDone.tsx 按這個屬性找它，屬性的值是這裡畫的平臺）。 */}
                        <span data-login-pill={provider.providerId} className="inline-flex" style={landing && status === 'signed-in' ? { opacity: 0 } : undefined}>
                            {status === 'signed-in' && provider.user
                                ? <AccountPicture user={provider.user} size={40} providerId={provider.providerId} />
                                : <PlatformMark providerId={provider.providerId} label={providerDisplayName(t, provider)} size={40} ranOut={status === 'ran-out'} />}
                        </span>
                        <span className={`st-t-move overflow-hidden whitespace-nowrap text-xs font-semibold transition-[max-width,opacity,padding] ${showLabel || status === 'checking' ? 'max-w-[180px] pl-2.5 pr-3 opacity-100' : 'max-w-0 opacity-0'}`}>
                            {status === 'checking' ? t('login.rowChecking') : providerDisplayName(t, provider)}
                        </span>
                    </button>
                </Tooltip>
                <span className="mx-1.5 hidden h-6 w-px bg-[var(--st-line2)] md:block" aria-hidden="true" />
                <Tooltip text={t('home.backToPlayer')} className="hidden md:inline-flex">
                    <button
                        type="button"
                        onClick={onBackToPlayer}
                        aria-label={t('home.backToPlayer')}
                        className="st-t-fast flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-[var(--st-fill)]"
                    >
                        <ChevronRight size={21} />
                    </button>
                </Tooltip>
            </div>
        </div>
    );
};

export default SwitcherPill;
