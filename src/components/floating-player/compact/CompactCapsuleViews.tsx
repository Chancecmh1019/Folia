import React, { Suspense, lazy, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Crosshair, Music } from 'lucide-react';
import type { Theme } from '../../../types';
import type { NowPlayingToastSong, StageTrackPillMode } from '../../app/overlays/NowPlayingToast';
import type { TransitionBorderCue } from '../../app/overlays/now-playing-toast/useTransitionBorderCue';
import type { WallLocateAction } from '../../../stores/useBottomDockStore';

// src/components/floating-player/compact/CompactCapsuleViews.tsx
// 緊湊檔（視窗窄於 960，progress-bar v3）的膠囊裡面長什麼樣。只管排布，按鈕、進度條、標題這些零件由
// FloatingPlayerControls 造好交進來，和寬屏膠囊用的是同一批元件。
//
// 收起：[封面][歌名 · 歌手 / 3px 進度][播放]（右端給掛上來的面板按鈕或牆工具按鈕留 40px）。歌曲卡片設成
// 限時顯示或不顯示時，左半邊換成 [時間 進度條 時長]，膠囊大小不變。
// 展開：最下一行和收起時同一高度、封面和右端按鈕不動，向上長出標題行（兩側切歌箭頭）和進度行；
// 快捷操作是最上面一行。

/** 膠囊左端那一份歌曲卡片：App 按卡片能不能在這一頁出現算好，null 就是卡片不在。 */
export type CompactCapsuleCard = {
    song: NowPlayingToastSong;
    trackKey: string;
    nextUp: NowPlayingToastSong | null;
    isNextUp: boolean;
    mode: StageTrackPillMode;
    timeoutSec: number;
    /** 點封面做什麼（播放頁開啟歌曲卡片、首頁去播放頁、Lattice 定位）；牆上有定位動作時以定位為準。 */
    onActivate?: () => void;
    activateLabel?: string;
};

/** 收起時左半邊顯示的那首歌；null 是進度態。 */
export type CompactCapsuleInfo = {
    title: string;
    artist: string | null;
    coverUrl: string | null;
    /** 小標（“接下來播放”）；平時不掛。 */
    label: string | null;
};

/** 展開時封面旁邊的字。平時是歌手 / 專輯；預告下一首時是小標 + 下一首的歌名 / 歌手（封面那時也是下一首的）。 */
export type CompactCapsuleMeta = {
    label: string | null;
    primary: string | null;
    secondary: string | null;
};

const NowPlayingToastTransitionBorder = lazy(() => import('../../app/overlays/now-playing-toast/NowPlayingToastTransitionBorder'));

/** 緊湊膠囊的圓角：收起是 56 高的膠囊，展開後是圓角卡片，兩種形狀用同一個半徑。 */
export const COMPACT_CAPSULE_RADIUS_PX = 28;

type CompactCoverProps = {
    coverUrl: string | null;
    isDaylight: boolean;
    /** 牆上的定位動作：有就按它，封面角上畫定位記號。 */
    locate: WallLocateAction | null;
    onActivate?: () => void;
    activateLabel?: string;
    /** 歌曲卡片設成不顯示、但牆上要能定位時：不畫封面，只畫一顆定位按鈕。 */
    locateOnly?: boolean;
};

/**
 * 膠囊左端的圓形封面。牆上按它定位當前歌（原來疊在牆工具按鈕上方的那顆定位按鈕），別處按卡片原來的動作。
 * 封面地址失效時退回音符，和寬屏卡片一樣。
 */
export const CompactCover: React.FC<CompactCoverProps> = ({ coverUrl, isDaylight, locate, onActivate, activateLabel, locateOnly = false }) => {
    const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
    const [presses, setPresses] = useState(0);
    const src = coverUrl && coverUrl !== brokenUrl ? coverUrl : null;
    const action = locate ? locate.run : onActivate;
    const label = locate ? locate.title : activateLabel;
    const face = locateOnly && locate ? (
        <span className="relative flex h-10 w-10 items-center justify-center rounded-full bg-current/10">
            <Crosshair size={18} style={{ color: locate.isHere ? 'var(--text-accent)' : undefined }} />
        </span>
    ) : (
        <span className={`relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-full ${isDaylight ? 'bg-zinc-200' : 'bg-zinc-800'}`}>
            {src
                ? <img key={src} src={src} alt="" aria-hidden decoding="async" draggable={false} onError={() => setBrokenUrl(src)} className="absolute inset-0 h-full w-full object-cover" />
                : <Music size={16} className={isDaylight ? 'text-black/35' : 'text-white/35'} />}
        </span>
    );
    const badge = locate && !locateOnly && (
        <span
            aria-hidden
            className={`absolute -bottom-0.5 -right-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full shadow ${isDaylight ? 'bg-zinc-900 text-white' : 'bg-white text-zinc-900'}`}
        >
            <Crosshair size={11} strokeWidth={2.6} style={{ color: locate.isHere ? 'var(--text-accent)' : undefined }} />
        </span>
    );
    if (!action) {
        return <span className="relative shrink-0">{face}</span>;
    }
    return (
        <button
            type="button"
            aria-label={label}
            title={label}
            data-compact-cover={locate ? 'locate' : 'card'}
            aria-busy={locate?.isSeeking || undefined}
            onClick={event => {
                // 膠囊自己的點選是開命令面板或去播放頁，封面這一下不往上冒。
                event.stopPropagation();
                setPresses(count => count + 1);
                action();
            }}
            className="relative shrink-0 rounded-full transition-transform active:scale-95"
        >
            {face}
            {locate && (locate.isSeeking
                ? <span className="locate-seeking pointer-events-none absolute inset-0 rounded-full border" style={{ borderColor: 'var(--text-accent)' }} />
                : presses > 0 && <span key={presses} className="locate-ring pointer-events-none absolute inset-0 rounded-full border" style={{ borderColor: 'var(--text-accent)' }} />)}
            {badge}
        </button>
    );
};

type CompactCollapsedViewProps = {
    info: CompactCapsuleInfo | null;
    cover: ReactNode;
    /** 進度態左端的東西（牆上卡片不顯示時的定位按鈕）；沒有為 null。 */
    progressLeading: ReactNode | null;
    /** 左半邊的進度條：資訊態是 'line'（歌名下的細條），進度態是帶時間的那條。 */
    renderProgress: (variant: 'line' | 'full') => ReactNode;
    playButton: ReactNode;
    hasCompanion: boolean;
    primaryColor: string;
};

/** 收起的緊湊膠囊：56 高，左半邊在資訊態和進度態之間交叉淡入，右半邊（播放、掛件位）不動。 */
export const CompactCollapsedView: React.FC<CompactCollapsedViewProps> = ({ info, cover, progressLeading, renderProgress, playButton, hasCompanion, primaryColor }) => (
    <div className="flex h-14 w-full items-center gap-2 px-2" data-compact-capsule="rest">
        {/* compact-swap：從展開收回來時這一塊淡入（bottomDock.css），不瞬間替換。 */}
        <div className="compact-swap relative h-full min-w-0 flex-1">
            <AnimatePresence initial={false}>
                {info ? (
                    <motion.div
                        key="info"
                        className="absolute inset-0 flex items-center gap-2"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.32, ease: [0.32, 0.72, 0, 1] }}
                        data-compact-left="info"
                    >
                        {cover}
                        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 px-1">
                            {info.label && (
                                <span className="h-[10px] text-[9px] font-semibold uppercase leading-[10px] tracking-[0.14em] opacity-60 select-none" style={{ color: primaryColor }}>
                                    {info.label}
                                </span>
                            )}
                            <div className="flex min-w-0 items-baseline gap-1.5 select-none" style={{ color: primaryColor }}>
                                <span className="max-w-[70%] shrink-0 truncate text-[13px] font-semibold leading-4">{info.title}</span>
                                {info.artist && <span className="min-w-0 truncate text-xs leading-4 opacity-60">{info.artist}</span>}
                            </div>
                            {renderProgress('line')}
                        </div>
                    </motion.div>
                ) : (
                    <motion.div
                        key="progress"
                        className={`absolute inset-0 flex items-center gap-2 pr-1 ${progressLeading ? '' : 'pl-1'}`}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.32, ease: [0.32, 0.72, 0, 1] }}
                        data-compact-left="progress"
                    >
                        {progressLeading}
                        {renderProgress('full')}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
        {playButton}
        {hasCompanion && (
            <>
                <span aria-hidden className="h-6 w-px shrink-0 bg-current opacity-15" style={{ color: primaryColor }} />
                {/* 掛件（面板按鈕 / 牆工具按鈕）浮在這 40px 上，它自己是另一個元件。 */}
                <span aria-hidden className="h-10 w-10 shrink-0" />
            </>
        )}
    </div>
);

type CompactExpandedViewProps = {
    /** 快捷操作那一行；沒停夠或不在播放頁時為 null。 */
    quickRow: ReactNode | null;
    /** 標題行：TrackTitleNavigator（兩側切歌箭頭 + 預告），和寬屏膠囊同一個。 */
    titleRow: ReactNode;
    progressRow: ReactNode;
    /** 封面；卡片不在場時為 null。 */
    cover: ReactNode | null;
    /** 封面旁邊的兩行字（歌手 / 專輯，預告時是下一首）；卡片不在場或沒有可寫的為 null。 */
    meta: CompactCapsuleMeta | null;
    primaryColor: string;
    slotPrimary: ReactNode;
    slotSecondary: ReactNode;
    playButton: ReactNode;
    hasCompanion: boolean;
};

/**
 * 展開的緊湊膠囊。最下一行和收起時那一行一模一樣：左邊封面，右邊播放鍵、分隔線和掛件位，離底邊的距離也一樣
 * （下邊距 4 + 48 高的一行，中心離底 28）。展開、收起之間封面、播放鍵、右端按鈕都不挪不變，只有中間那一塊
 * 換內容：封面旁邊是歌手和專輯（歌名已經在標題行），兩個槽位靠在播放鍵左邊。和收起時一樣左邊是封面加字、
 * 右邊是控制元件，中間不留空。
 */
export const CompactExpandedView: React.FC<CompactExpandedViewProps> = ({
    quickRow,
    titleRow,
    progressRow,
    cover,
    meta,
    primaryColor,
    slotPrimary,
    slotSecondary,
    playButton,
    hasCompanion,
}) => (
    <div className={`flex w-full flex-col gap-3 px-1 pb-1 ${quickRow ? 'pt-2' : 'pt-3.5'}`} data-compact-capsule="expanded">
        {/* compact-reveal：隨裁切淡入、上浮（bottomDock.css）；快捷行單獨長出來時只有它動。 */}
        {quickRow && (
            <div className="compact-reveal compact-reveal-quick border-b border-current/10 px-1 pb-2">
                {quickRow}
            </div>
        )}
        <div className="compact-reveal min-w-0 px-2">{titleRow}</div>
        <div className="compact-reveal min-w-0 px-3">{progressRow}</div>
        <div className="flex h-12 items-center gap-2 px-1">
            {cover}
            {/* 這一塊自己是容器：窄到兩行字只剩三四個字元（約 360 以下的手機）時不寫字，兩個槽位在封面和播放鍵之間勻開。 */}
            <div className="compact-swap @container min-w-0 flex-1">
                <div className="flex items-center gap-1 @max-[159px]:justify-around">
                    <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-1 select-none @max-[159px]:hidden" style={{ color: primaryColor }} data-compact-meta>
                        {meta?.label && (
                            <span className="h-[10px] truncate text-[9px] font-semibold uppercase leading-[10px] tracking-[0.14em] opacity-60">{meta.label}</span>
                        )}
                        {meta?.primary && <span className="truncate text-[13px] font-medium leading-4">{meta.primary}</span>}
                        {meta?.secondary && <span className="truncate text-[11px] leading-[14px] opacity-60">{meta.secondary}</span>}
                    </div>
                    {slotPrimary}
                    {slotSecondary}
                </div>
            </div>
            {playButton}
            {hasCompanion && (
                <>
                    <span aria-hidden className="h-6 w-px shrink-0 bg-current opacity-15" />
                    {/* 掛件（面板按鈕 / 牆工具按鈕）浮在這 40px 上，和收起時同一個位置。 */}
                    <span aria-hidden className="h-10 w-10 shrink-0" />
                </>
            )}
        </div>
    </div>
);

type CompactCapsuleBorderProps = {
    /** 膠囊本身（描邊貼著它的外沿畫）。 */
    targetRef: RefObject<HTMLElement | null>;
    cue: TransitionBorderCue;
    /** 膠囊此刻的形態；一變，描邊先淡出，變形落定後按新尺寸淡回來。 */
    shape: string;
    isDaylight: boolean;
    theme?: Theme;
};

/** 變形動畫的時長再多一點：描邊等它落定再回來。 */
const SHAPE_SETTLE_MS = 320;

/**
 * automix 的“卡片描邊”在緊湊檔裡畫在膠囊外沿：膠囊左端就是卡片。只在混音時掛載；掛著時量膠囊的尺寸
 * （ResizeObserver，只在尺寸真變了時 setState），描邊不解除安裝、不重起，進度從混音的起點接著走。
 */
export const CompactCapsuleBorder: React.FC<CompactCapsuleBorderProps> = ({ targetRef, cue, shape, isDaylight, theme }) => {
    const [size, setSize] = useState({ width: 0, height: 0 });
    const [settled, setSettled] = useState(true);
    const firstShapeRef = useRef(shape);

    useEffect(() => {
        const element = targetRef.current;
        if (!element || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(([entry]) => {
            // 邊框盒：膠囊有 1px 描邊，描邊要壓在它外沿上。
            const [box] = entry.borderBoxSize;
            const width = box.inlineSize;
            const height = box.blockSize;
            setSize(prev => (Math.abs(prev.width - width) < 0.5 && Math.abs(prev.height - height) < 0.5 ? prev : { width, height }));
        });
        observer.observe(element);
        return () => observer.disconnect();
    }, [targetRef]);

    useEffect(() => {
        if (shape === firstShapeRef.current) return;
        firstShapeRef.current = shape;
        setSettled(false);
        const timer = window.setTimeout(() => setSettled(true), SHAPE_SETTLE_MS);
        return () => window.clearTimeout(timer);
    }, [shape]);

    if (size.width <= 0) return null;
    return (
        <div
            aria-hidden
            className="pointer-events-none absolute inset-0 transition-opacity duration-200"
            style={{ opacity: settled ? 1 : 0 }}
        >
            <Suspense fallback={null}>
                <NowPlayingToastTransitionBorder
                    cue={cue.cue}
                    startAtMs={cue.startAtMs}
                    cardWidth={size.width}
                    cardHeight={size.height}
                    cardRadius={COMPACT_CAPSULE_RADIUS_PX}
                    isDaylight={isDaylight}
                    theme={theme}
                />
            </Suspense>
        </div>
    );
};
