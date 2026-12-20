import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import { Play, Pause } from 'lucide-react';
import { MotionValue } from 'framer-motion';
import ProgressBar from './ProgressBar';
import { PlayerState, LyricData, Theme } from '../types';
import LyricsTimelineModal from './modal/LyricsTimelineModal';
import TrackTitleNavigator from './floating-player/TrackTitleNavigator';
import PlayerControlSlotButton from './floating-player/PlayerControlSlotButton';
import PlayerBottomBarPositioner from './floating-player/PlayerBottomBarPositioner';
import PlayerControlSlotPicker from './floating-player/PlayerControlSlotPicker';
import PlayerControlSlotSuggestion from './floating-player/PlayerControlSlotSuggestion';
import CapsuleQuickActions, { useCapsuleQuickActionsDwell } from './floating-player/CapsuleQuickActions';
import { usePlayerControlSlotCustomization } from './floating-player/usePlayerControlSlotCustomization';
import { usePlayerBottomBarBottomPx } from '../hooks/usePlayerBottomBarBottomPx';
import { playerBottomBarLiveOffset } from '../stores/motionSignals';
import { usePlayerBottomBarLayoutStore } from '../stores/usePlayerBottomBarLayoutStore';
import { usePlayerChromeSettingsStore } from '../stores/usePlayerChromeSettingsStore';
import { openSettings } from '../stores/useSettingsModalStore';
import { PLAYER_BOTTOM_BAR_BASE_OFFSET_PX, clampPlayerBottomBarOffset, resolvePlayerBottomBarMaxOffset } from '../utils/playerBottomBarLayout';
import type { PlayerControlSlotActionId, PlayerControlSlotContext } from './floating-player/playerControlSlotActions';
import { usePlayerOverlayObstacle } from '../hooks/usePlayerOverlayLayout';
import { useSupportsFinePointer } from '../hooks/useSupportsFinePointer';
import { resolvePlayerCapsuleNavigationTarget } from '../hooks/useAppNavigation';
import { useCapsulePaletteStore } from '../stores/useCapsulePaletteStore';
import { openCommandPalette } from '../stores/useAppViewStore';
import { usePlaybackEntryViewStore } from '../stores/usePlaybackEntryViewStore';
import { resolveLyricSeekMediaTime } from '../utils/lyrics/lyricSeekTime';
import { HifiProgressRow } from './hifi/HifiBadge';
import { useIsHifiRoute } from './hifi/useHifiSignalPath';
import { selectWallLocate, useBottomDockStore, type DockCapsuleState } from '../stores/useBottomDockStore';
import { COMPACT_CAPSULE_BASE_BOTTOM_PX } from '../utils/playerBottomBarLayout';
import { CAPSULE_ISLAND_MAX } from '../types/playerControlSlots';
import {
    COMPACT_CAPSULE_RADIUS_PX,
    CompactCapsuleBorder,
    type CompactCapsuleCard,
    type CompactCapsuleInfo,
} from './floating-player/compact/CompactCapsuleViews';
import CompactCapsuleContent from './floating-player/compact/CompactCapsuleContent';
import { useNowPlayingCardVisibility } from './app/overlays/now-playing-toast/useNowPlayingCardVisibility';
import { useTransitionBorderCue } from './app/overlays/now-playing-toast/useTransitionBorderCue';
import './floating-player/bottomDock.css';

export interface TrackNavigation {
    /** 當前曲目的穩定身份，用於識別「確實換歌了」；相鄰兩首同名時標題字串不變，不能拿標題判斷 */
    currentTrackKey: string;
    onPrev: () => void;
    onNext: () => void;
    canPrev: boolean;
    canNext: boolean;
    prevTitle: string | null;
    nextTitle: string | null;
    prevLabel: string;
    nextLabel: string;
}

const CONTROL_LAYOUT_SPRING = {
    type: 'spring' as const,
    stiffness: 280,
    damping: 24,
};
/** 緊湊檔：佈局照常跟蹤，但不做補間，換形態的樣子交給 bottomDock.css 的 clip-path。 */
const INSTANT_LAYOUT = { duration: 0 };

/** 緊湊檔收起的那一下：展開的內容再畫這麼久，clip-path 往下收完再換成收起的樣子（bottomDock.css 同一個時長）。 */
const COMPACT_CLOSE_MS = 280;
const HOVER_EXPAND_DELAY_MS = 20;
const HOVER_COLLAPSE_DELAY_MS = 100;
/**
 * 緊湊檔的懸停稍慢一點：膠囊在窄窗口裡佔滿底邊，指標路過就展開、一離開就收，一閃一閃很毛糙。
 * 進來多等一下，離開多留一會兒（也給指標挪到掛在右端的按鈕上留出餘地）。
 */
const COMPACT_HOVER_EXPAND_DELAY_MS = 70;
const COMPACT_HOVER_COLLAPSE_DELAY_MS = 180;
const HOVER_HITBOX_BOTTOM_BUFFER_PX = 32;
/** 手指浮出的那排命令（連同它撐開的膠囊）這麼久沒碰就收起。 */
const TOUCH_REVEAL_MS = 4000;
/** 手指按下到抬起挪得比這少才算點了一下膠囊，多了是在拖進度條。 */
const TOUCH_TAP_SLOP_PX = 10;
/** 手指點出那排之後，這麼久內補發的那一下 click 不算數（見 swallowStrayClick）。 */
const TOUCH_STRAY_CLICK_MS = 400;
/** 滑鼠或手指按下到 click 挪得比這多，是拖（多半在拖進度條、拖偏了幾畫素），不算點膠囊。 */
const CLICK_DRAG_SLOP_PX = 10;
/** 進度條的軌道（ProgressBar 的 progress.track，拖動用的 range 就在裡面）。 */
const isOnSeekTrack = (target: EventTarget | null): boolean => (
    target instanceof Element && target.closest('[data-folium-part="progress.track"]') !== null
);
/*
 * 模組可以通過公開變數 --folium-player-bar-extra 加寬膠囊，補回進度條兩側按鈕佔掉的長度。
 * 外層 max-width 已經加了一份 extra；收起的膠囊是外層的 80% / 60%，所以只再補 (1 - 比例) 份，
 * 外層頂到 max-width 時收起膠囊正好寬出 extra。
 */
const COLLAPSED_WIDTH_CLASS = 'w-[min(100%,calc(80%_+_var(--folium-player-bar-extra,0px)_*_0.2))] md:w-[min(100%,calc(60%_+_var(--folium-player-bar-extra,0px)_*_0.4))]';

/**
 * 槽位上下文裡由 App 提供的部分。迴圈模式、歌詞時間軸和上一首/下一首的可用性
 * 膠囊自己已經有了，不讓呼叫方重複傳一遍。
 */
export type SlotContextFromApp = Omit<
    PlayerControlSlotContext,
    'loopMode' | 'onToggleLoop' | 'onToggleTimeline' | 'hasLyrics' | 'canPrev' | 'canNext' | 'onPrev' | 'onNext'
>;

interface FloatingPlayerControlsProps {
    currentSong: { name: string; } | null;
    playerState: PlayerState;
    currentTime: MotionValue<number>;
    lyricCurrentTime?: MotionValue<number>;
    duration: number;
    loopMode: 'off' | 'all' | 'one';
    currentView: 'home' | 'player' | 'lattice';
    audioSrc: string | null;
    canTogglePlay?: boolean;
    lyrics: LyricData | null;
    onSeek: (time: number) => void;
    onTogglePlay: () => void;
    onToggleLoop: () => void;
    onNavigateToPlayer: () => void;
    onFocusLatticeCurrentSong?: () => void;
    noTrackText?: string;
    primaryColor?: string;
    secondaryColor?: string;
    theme?: Theme;
    isDaylight: boolean;
    isHidden?: boolean;
    hideControlBar?: boolean;
    controlsDisabled?: boolean;
    trackNavigation?: TrackNavigation | null;
    /** 右側兩個可自定義槽位的動作 id。 */
    slotPrimary: PlayerControlSlotActionId;
    slotSecondary: PlayerControlSlotActionId;
    /** 槽位共用的播放上下文裡，膠囊自己能提供的那幾項在內部補齊。 */
    slotContext: SlotContextFromApp;
    /** 提交定位結果；由 App 寫回持久化設定。 */
    onCommitBottomBarOffset: (offsetPx: number) => void;
    /**
     * 這一頁的歌曲卡片（卡片能在這一頁出現時才有）。緊湊檔（視窗窄於 960，progress-bar v3）裡卡片收進膠囊左端，
     * 膠囊按它畫封面和歌名；寬屏不用，卡片還是 NowPlayingToast 自己畫。
     */
    card?: CompactCapsuleCard | null;
}

/**
 * 緊湊檔的快捷行最多放幾條（不算命令面板那一格）：按膠囊此刻能有的寬度（視窗寬減兩側 12、最寬 520，再減內邊距）
 * 和按鈕大小（手指 44、滑鼠 32，各帶 2px 間隔）算。只在這一行出現時按視窗寬度算一次，不量元素。
 */
const resolveCompactQuickActionLimit = (touch: boolean): number => {
    if (typeof window === 'undefined') return CAPSULE_ISLAND_MAX;
    const inner = Math.min(window.innerWidth - 24, 520) - 16;
    const button = (touch ? 44 : 32) + 2;
    return Math.max(2, Math.min(CAPSULE_ISLAND_MAX, Math.floor((inner - button - 8) / button)));
};


const FloatingPlayerControls: React.FC<FloatingPlayerControlsProps> = ({
    currentSong,
    playerState,
    currentTime,
    lyricCurrentTime,
    duration,
    loopMode,
    currentView,
    audioSrc,
    canTogglePlay = false,
    lyrics,
    onSeek,
    onTogglePlay,
    onToggleLoop,
    onNavigateToPlayer,
    onFocusLatticeCurrentSong,
    noTrackText = 'No Track',
    primaryColor = 'var(--text-primary)',
    secondaryColor = 'var(--text-secondary)',
    theme,
    isDaylight,
    isHidden: isChromeHidden = false,
    hideControlBar = false,
    controlsDisabled = false,
    trackNavigation = null,
    slotPrimary,
    slotSecondary,
    slotContext,
    onCommitBottomBarOffset,
    card = null,
}) => {
    const { t } = useTranslation();
    // 緊湊檔（progress-bar v3）：卡片收進膠囊左端，面板按鈕或牆工具按鈕掛到右端（它們各自登記成“掛件”）。
    const isCompact = useBottomDockStore(state => state.layout === 'compact');
    const companionCount = useBottomDockStore(state => Object.keys(state.companions).length);
    const companionHovered = useBottomDockStore(state => state.companionHovered);
    const isCompanionOpen = useBottomDockStore(state => Object.keys(state.openCompanions).length > 0);
    const wallLocate = useBottomDockStore(selectWallLocate);
    const hasCompanion = isCompact && companionCount > 0;
    // 首頁上沒有掛件（網格集合頁右下角是它自己的按鈕）時膠囊照舊讓出兩邊，底距也照舊。
    const isCompactWide = isCompact && (currentView !== 'home' || hasCompanion);
    const capsuleBaseBottomPx = isCompactWide ? COMPACT_CAPSULE_BASE_BOTTOM_PX : PLAYER_BOTTOM_BAR_BASE_OFFSET_PX;
    // 掛件的面板開著：膠囊不再懸停展開，兩塊玻璃不疊在一起。
    const isHoverSuppressed = isCompact && isCompanionOpen;
    const slotCustomization = usePlayerControlSlotCustomization(slotPrimary, slotSecondary);
    const { slotPicker, closeSlotPicker, slotSuggestion } = slotCustomization;
    // 自動隱藏播放頁控制元件只看滑鼠移動：盯著更換浮層看選項時不動滑鼠，浮層不能跟著整條控制條一起淡出。
    const isHidden = isChromeHidden && slotPicker === null;
    const { ref: layoutRef, invalidate: invalidateLayout } = usePlayerOverlayObstacle('player-controls', 'playback', !isHidden);
    // 命令面板從膠囊原地長出來時要量它，所以膠囊節點除了交給遮擋登記，也留一份自己的。
    const capsuleElementRef = useRef<HTMLDivElement | null>(null);
    const capsuleRef = useCallback((element: HTMLDivElement | null) => {
        layoutRef(element);
        capsuleElementRef.current = element;
    }, [layoutRef]);
    // 面板正以膠囊為外殼開著：膠囊自己淡出，免得兩個疊在一起。
    const isMorphedIntoPalette = useCapsulePaletteStore(state => state.isMorphed);
    // 剛從命令面板交還回來的那一次渲染：淡入要快，才能接上面板最後那點淡出。
    // 動畫只在開始時讀一次 transition，所以只要翻轉的那一次渲染判斷對就夠了。
    const wasMorphedRef = useRef(false);
    const morphJustEnded = wasMorphedRef.current && !isMorphedIntoPalette;
    useEffect(() => {
        wasMorphedRef.current = isMorphedIntoPalette;
    }, [isMorphedIntoPalette]);
    // 膠囊自己的描邊和投影；換按鈕的浮層、上方的浮動命令照這個底色做成 capsuleGlass，邊沿另用面板那條線。
    const glassBgExpanded = isDaylight ? 'bg-white/60 border border-white/20 shadow-xl' : 'bg-black/40 border border-white/5';
    const glassBgCollapsed = isDaylight ? 'bg-white/40 border border-white/20 shadow-lg hover:bg-white/50' : 'bg-black/20 border border-white/5 hover:bg-black/30';
    const trackColor = isDaylight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.1)';
    // Button bg logic
    const buttonBg = isDaylight ? { backgroundColor: primaryColor, color: 'var(--bg-color)' } : { backgroundColor: primaryColor, color: 'var(--bg-color)' }; // Keep primary for play button, looks good

    // Other buttons hover
    const iconBtnExpandedClass = isDaylight ? 'hover:bg-black/5' : 'bg-white/20'; // Wait, loop button has logic
    const iconBtnClass = isDaylight ? 'hover:bg-black/5 text-black/60' : 'hover:bg-white/10 opacity-40 hover:opacity-100';

    const [isHovered, setIsHovered] = useState(false);
    // 最近一次進入懸停區的是不是手指。只在進入和按下時寫、值不變就不更新，不跟指標移動。
    const [isTouchHover, setIsTouchHover] = useState(false);
    // 手指沒有懸停：播放頁上點開膠囊、或者一暫停，上方那排命令就直接浮出，連同撐開的膠囊
    // TOUCH_REVEAL_MS 沒碰就一起收起；點膠囊以外的地方立刻收。
    const [isTouchRevealed, setIsTouchRevealed] = useState(false);
    const touchRevealTimerRef = useRef<number | null>(null);
    // 懸停區：膠囊和浮在它上方的那兩樣。在這裡面按下算「還在用」，在外面按下就收。
    const hoverAreaRef = useRef<HTMLDivElement | null>(null);
    const stopTouchRevealTimer = useCallback(() => {
        if (touchRevealTimerRef.current !== null) {
            window.clearTimeout(touchRevealTimerRef.current);
            touchRevealTimerRef.current = null;
        }
    }, []);
    const startTouchRevealTimer = useCallback(() => {
        stopTouchRevealTimer();
        touchRevealTimerRef.current = window.setTimeout(() => {
            touchRevealTimerRef.current = null;
            setIsTouchRevealed(false);
        }, TOUCH_REVEAL_MS);
    }, [stopTouchRevealTimer]);
    const revealOnTouch = useCallback(() => {
        setIsTouchRevealed(true);
        startTouchRevealTimer();
    }, [startTouchRevealTimer]);
    const endTouchReveal = useCallback(() => {
        stopTouchRevealTimer();
        setIsTouchRevealed(false);
    }, [stopTouchRevealTimer]);
    // 觸屏上點膠囊本身：那排命令已經浮著就開命令面板，沒浮著這一下只把它（和膠囊）點出來。
    // 那排此刻出不來（提議條佔著、整排失效）時照舊：展開著就開面板，收起著就只展開。
    const showExpandedRef = useRef(false);
    const touchRowShownRef = useRef(false);
    const touchRowAllowedRef = useRef(false);
    const pressOpensPaletteRef = useRef(true);
    const clickOpensPaletteRef = useRef(false);
    // 這一下手指按下時要不要把那排點出來，以及按在哪：抬起時沒怎麼挪才算點，拖進度條不算。
    const touchRevealPressRef = useRef<{ x: number; y: number; } | null>(null);
    const swallowClickUntilRef = useRef(0);
    // 這一下按在哪、是不是按在進度條上：按在進度條上或按下後拖開了的，是拖進度，不是點膠囊（#1056）。
    const pressRef = useRef<{ x: number; y: number; onSeek: boolean; } | null>(null);
    const noteHoverPointer = useCallback((event: React.PointerEvent) => {
        setIsTouchHover(event.pointerType === 'touch');
        if (event.type === 'pointerdown') {
            // 又按下了一次：上一下點出那排補發的 click 早該過去了，這一下的 click 是真的。
            swallowClickUntilRef.current = 0;
            pressRef.current = { x: event.clientX, y: event.clientY, onSeek: isOnSeekTrack(event.target) };
            pressOpensPaletteRef.current = event.pointerType !== 'touch'
                || touchRowShownRef.current
                || (showExpandedRef.current && !touchRowAllowedRef.current);
            touchRevealPressRef.current = event.pointerType === 'touch' && clickOpensPaletteRef.current && !pressOpensPaletteRef.current
                ? { x: event.clientX, y: event.clientY }
                : null;
        }
    }, []);
    const [isTimelineOpen, setIsTimelineOpen] = useState(false);
    const expandTimeoutRef = useRef<number | null>(null);
    const collapseTimeoutRef = useRef<number | null>(null);

    const bottomBarBottomPx = usePlayerBottomBarBottomPx(capsuleBaseBottomPx);
    const isPositioning = usePlayerBottomBarLayoutStore(state => state.isPositioning);
    const commitPositioning = usePlayerBottomBarLayoutStore(state => state.commitPositioning);
    const cancelPositioning = usePlayerBottomBarLayoutStore(state => state.cancelPositioning);
    // 拖動起點：按下時的指標 Y 和當時的偏移量。位移是相對的，靠這兩個值換算成絕對偏移量。
    const dragOriginRef = useRef<{ pointerY: number; offset: number; } | null>(null);
    const [maxOffsetPx, setMaxOffsetPx] = useState(() => (
        typeof window === 'undefined'
            ? PLAYER_BOTTOM_BAR_BASE_OFFSET_PX
            : resolvePlayerBottomBarMaxOffset(window.innerHeight)
    ));

    const canAutoExpand = canTogglePlay && duration > 0;
    const showSlotSuggestion = slotSuggestion !== null && !isHidden && !isPositioning && slotPicker === null;
    // 浮動命令和提議佔同一塊地方，提議優先；換按鈕的浮層開著時也讓開。
    // 停留浮出只給能懸停的指標：觸屏點一下也會補發 mouseenter，不攔的話點膠囊去播放頁後這排會一直掛著。
    // 主指標是觸屏的裝置不走停留；帶觸屏的筆記本主指標是滑鼠，再按這一次進來的是不是手指攔。
    // 手指另走下面的 showTouchQuickActions：點開膠囊或暫停時直接浮出。
    const supportsFinePointer = useSupportsFinePointer();
    // 緊湊檔裡指標從膠囊挪到掛在右端的按鈕上時，膠囊當作還在懸停（按鈕不是膠囊的子節點）。
    const isHoverActive = (isHovered || (isCompact && companionHovered)) && !isHoverSuppressed;
    const hasDwelled = useCapsuleQuickActionsDwell(isHoverActive && !isTouchHover);
    // 手指浮出的只在播放頁：首頁點膠囊是去播放頁，歌曲牆上是定位到當前歌曲，都不是要這排。
    const touchRowAllowed = currentView === 'player' && !showSlotSuggestion && slotPicker === null
        && !isHidden && !isPositioning && !controlsDisabled && !isHoverSuppressed;
    const showTouchQuickActions = isTouchRevealed && touchRowAllowed;
    touchRowShownRef.current = showTouchQuickActions;
    touchRowAllowedRef.current = touchRowAllowed;
    const showQuickActions = showTouchQuickActions || (supportsFinePointer && hasDwelled && !showSlotSuggestion && slotPicker === null
        && !isHidden && !isPositioning && !controlsDisabled);
    // 播放頁上點膠囊本來就在要去的地方，這一下改成把膠囊變成命令面板；播放入口設成歌曲牆時
    // 這一下仍然去牆，不搶原有的跳轉。
    const playbackEntryView = usePlaybackEntryViewStore(state => state.playbackEntryView);
    const clickOpensPalette = currentView === 'player'
        && resolvePlayerCapsuleNavigationTarget('player', playbackEntryView) === 'player';

    // 手指點膠囊就點出那排的地方（clickOpensPalette），補發的 mouseenter 不再撐開膠囊，撐開交給浮出計時，
    // 不然 4 秒後那排收了膠囊還開著。播放入口設成歌曲牆時手指點不出那排，膠囊照舊靠補發的 mouseenter 撐開，
    // 不然正在放時收起的膠囊裡只有進度條，拿不到暫停和切歌。
    const hoverExpands = isHoverActive && !(isTouchHover && clickOpensPalette);
    // 定位模式強制展開：使用者要看到的是最終形態的膠囊，而不是一條細進度條。
    // 更換浮層和提議開著時也展開：兩者說的都是槽位按鈕，按鈕得看得見；提議條貼在膠囊上沿，
    // 要是懸停才展開，指標移上提議條那一下膠囊長高、提議條被頂走，會在展開和收起之間來回抖。
    // 剛換完按鈕也再展開一會兒，讓人看見換上去的結果。
    // 變成命令面板期間膠囊照常收起或展開，只是看不見：它在面板接手的那一刻就立刻隱去，
    // 收起時透過遮罩看不到它往下縮；面板收回時量的正是它此刻的樣子，收回去的寬度就對得上。
    const showExpanded = isPositioning || hoverExpands || (isTouchRevealed && currentView === 'player') || slotPicker !== null || showSlotSuggestion || slotCustomization.isShowingChange || (canAutoExpand && playerState !== PlayerState.PLAYING && currentView !== 'home' && !isHoverSuppressed);
    showExpandedRef.current = showExpanded;

    // 膠囊的離散狀態寫進 store（再寫到 <html data-capsule>）：掛件、卡片讓位、字幕按它擺，不量膠囊。
    // 膠囊淡出了（播放頁控制元件自動隱藏、或者它正當著命令面板）就算收著：暫停時它雖然“展開”，
    // 但看不見，字幕和卡片不該為它讓位；掛件仍算掛著，免得控制元件一隱一現時右下角的按鈕來回跳。
    const isCapsuleVisible = !isHidden && !isMorphedIntoPalette;
    const dockCapsuleState: DockCapsuleState = hideControlBar
        ? 'none'
        : !isCapsuleVisible ? 'rest'
            : showQuickActions && showExpanded ? 'quick' : showExpanded ? 'expanded' : 'rest';
    useEffect(() => {
        useBottomDockStore.getState().setCapsule(dockCapsuleState);
    }, [dockCapsuleState]);
    useEffect(() => () => useBottomDockStore.getState().setCapsule('none'), []);

    // 緊湊檔的形態切換不走 framer 的 layout 動畫（那是縮放，按鈕會被拉扁、內容會從頂邊往上挪）：膠囊直接定到
    // 最終尺寸，用 clip-path 從底邊往上展開（open）、快捷行多出的那一截往上長（grow）、收起時往下收（close，
    // 這 200ms 裡還畫著展開的內容，收完再換）。最下一行離底邊的距離兩種形態一樣，所以它全程不動。
    const [compactPhase, setCompactPhase] = useState<'none' | 'open' | 'grow' | 'close'>('none');
    // 從帶快捷行的樣子收起時，收的那 200ms 裡快捷行也留著，膠囊頂邊不先跳下一截。
    const [closingQuick, setClosingQuick] = useState<{ touch: boolean; limit: number; } | null>(null);
    const compactQuick = showQuickActions && showExpanded
        ? { touch: showTouchQuickActions, limit: resolveCompactQuickActionLimit(showTouchQuickActions) }
        : null;
    const prevDockCapsuleRef = useRef(dockCapsuleState);
    // 上一次提交時的快捷行（下面第二個 layout effect 每次提交後更新）：收起那一刻要知道剛才有沒有它。
    const prevCompactQuickRef = useRef(compactQuick);
    useLayoutEffect(() => {
        const prev = prevDockCapsuleRef.current;
        const prevQuick = prevCompactQuickRef.current;
        prevDockCapsuleRef.current = dockCapsuleState;
        if (prev === dockCapsuleState) return;
        if (!isCompact || dockCapsuleState === 'none') {
            setCompactPhase('none');
        } else if (dockCapsuleState === 'rest') {
            const closing = prev === 'expanded' || prev === 'quick';
            setClosingQuick(closing && prev === 'quick' ? prevQuick : null);
            setCompactPhase(closing ? 'close' : 'none');
        } else if (prev === 'rest' || prev === 'none') {
            setCompactPhase('open');
        } else if (dockCapsuleState === 'quick') {
            setCompactPhase('grow');
        }
    }, [dockCapsuleState, isCompact]);
    useLayoutEffect(() => {
        prevCompactQuickRef.current = compactQuick;
    });
    useEffect(() => {
        if (compactPhase !== 'close') return undefined;
        const timer = window.setTimeout(() => {
            setCompactPhase('none');
            setClosingQuick(null);
        }, COMPACT_CLOSE_MS);
        return () => window.clearTimeout(timer);
    }, [compactPhase]);
    const renderCompactExpanded = showExpanded || compactPhase === 'close';

    // 緊湊檔膠囊左端的那一份歌曲卡片：顯示與否和寬屏卡片同一套計時（限時、常駐、不顯示，預告和混音時按住）。
    const transitionCue = useTransitionBorderCue();
    const isCardVisible = useNowPlayingCardVisibility({
        mode: card?.mode ?? 'never',
        timeoutSec: card?.timeoutSec ?? 10,
        trackKey: card?.trackKey ?? '',
        isNextUp: card?.isNextUp ?? false,
        isMixing: transitionCue !== null,
    });
    const cardSong = card ? (card.isNextUp && card.nextUp ? card.nextUp : card.song) : null;
    const compactInfo: CompactCapsuleInfo | null = isCompact && card && cardSong && isCardVisible
        ? {
            title: cardSong.title,
            artist: cardSong.artist,
            coverUrl: cardSong.coverUrl,
            label: card.isNextUp && card.nextUp ? t('ui.stageTrackPillNext') : null,
        }
        : null;
    // 牆上（首頁的資料庫牆、Lattice）封面就是定位按鈕，原來疊在牆工具按鈕上方的那顆緊湊檔裡不畫。
    const compactLocate = isCompact && currentView !== 'player' ? wallLocate : null;

    // 一暫停就浮出：只在播放頁、主指標是觸屏（或者上一次碰膠囊的是手指）時。只認從播放到暫停那一下，
    // 開啟應用、切到播放頁時本來就停著的不算。
    const previousPlayerStateRef = useRef(playerState);
    useEffect(() => {
        const wasPlaying = previousPlayerStateRef.current === PlayerState.PLAYING;
        previousPlayerStateRef.current = playerState;
        // 控制元件隱著、膠囊正當著命令面板時不浮：那時收起的 effect 不會再跑，浮出去就沒人收。
        const mustStayDown = isHidden || isPositioning || isMorphedIntoPalette;
        if (wasPlaying && playerState === PlayerState.PAUSED && currentView === 'player' && !mustStayDown
            && (!supportsFinePointer || isTouchHover)) {
            revealOnTouch();
        }
    }, [currentView, isHidden, isMorphedIntoPalette, isPositioning, isTouchHover, playerState, revealOnTouch, supportsFinePointer]);

    // 離開播放頁、控制元件自動隱藏、進定位模式、膠囊變成命令面板：浮出的那排都不該留著，面板交還時膠囊照常收著。
    const touchRevealMustEnd = currentView !== 'player' || isHidden || isPositioning || isMorphedIntoPalette || isHoverSuppressed;
    useEffect(() => {
        if (touchRevealMustEnd) {
            endTouchReveal();
        }
    }, [endTouchReveal, touchRevealMustEnd]);

    // 浮著的時候：在懸停區裡按下先停住計時（拖進度條、長按槽位時不能半路收起），抬起再重新數 4 秒；
    // 在外面按下（包括命令面板、換按鈕的浮層）立刻收。只在浮著時掛監聽，都是按下抬起級別的事件。
    useEffect(() => {
        if (!isTouchRevealed) {
            return;
        }
        const onPointerDown = (event: PointerEvent) => {
            if (event.target instanceof Node && hoverAreaRef.current?.contains(event.target)) {
                stopTouchRevealTimer();
                return;
            }
            endTouchReveal();
        };
        const onPointerUp = () => {
            if (touchRevealTimerRef.current === null) {
                startTouchRevealTimer();
            }
        };
        window.addEventListener('pointerdown', onPointerDown, true);
        window.addEventListener('pointerup', onPointerUp, true);
        window.addEventListener('pointercancel', onPointerUp, true);
        return () => {
            window.removeEventListener('pointerdown', onPointerDown, true);
            window.removeEventListener('pointerup', onPointerUp, true);
            window.removeEventListener('pointercancel', onPointerUp, true);
        };
    }, [endTouchReveal, isTouchRevealed, startTouchRevealTimer, stopTouchRevealTimer]);

    // 上限依賴視口高度，視窗變矮時要跟著收，否則虛線框會畫到螢幕外。
    useEffect(() => {
        if (!isPositioning) {
            return;
        }

        const syncMax = () => setMaxOffsetPx(resolvePlayerBottomBarMaxOffset(window.innerHeight));
        syncMax();
        window.addEventListener('resize', syncMax);
        return () => window.removeEventListener('resize', syncMax);
    }, [isPositioning]);

    const handlePositionDragStart = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
        if (!isPositioning) {
            return;
        }
        dragOriginRef.current = { pointerY: e.clientY, offset: playerBottomBarLiveOffset.get() };
        e.currentTarget.setPointerCapture(e.pointerId);
    }, [isPositioning]);

    const handlePositionDragMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
        const origin = dragOriginRef.current;
        if (!origin) {
            return;
        }
        // 只寫 MotionValue，不進 React 更新路徑：這是 pointer move 級別的高頻回撥。
        // 指標往上走 clientY 變小，偏移量要變大，所以是 origin.pointerY - e.clientY。
        playerBottomBarLiveOffset.set(clampPlayerBottomBarOffset(
            origin.offset + (origin.pointerY - e.clientY),
            window.innerHeight,
        ));
    }, []);

    const handlePositionDragEnd = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
        if (!dragOriginRef.current) {
            return;
        }
        dragOriginRef.current = null;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
        }
    }, []);

    // 定位模式只在播放頁的控制條上成立。離開播放頁或把控制條整條隱藏後，
    // 拖手和退出按鈕都不在場了，狀態留著會把膠囊永久釘在展開且不可互動的樣子上。
    useEffect(() => {
        if (isPositioning && (currentView !== 'player' || hideControlBar)) {
            cancelPositioning();
        }
    }, [cancelPositioning, currentView, hideControlBar, isPositioning]);

    // 解除安裝時兜底：當前歌曲被清空會讓整條控制條不再渲染，上面那個 effect 也就沒機會跑，
    // 定位狀態會殘留成一個誰也退不出的模式。用 getState 讀，避免把 cleanup 綁到回撥身份上。
    const isPositioningRef = useRef(isPositioning);
    isPositioningRef.current = isPositioning;
    useEffect(() => () => {
        if (isPositioningRef.current) {
            usePlayerBottomBarLayoutStore.getState().cancelPositioning();
        }
    }, []);

    // 膠囊看得見、能點時才讓命令面板從它長出來；隱藏、定位模式或整條不畫時面板回到頂上的遮罩。
    const canAnchorPalette = !isHidden && !isPositioning && !hideControlBar;
    useEffect(() => {
        const element = capsuleElementRef.current;
        if (!canAnchorPalette || !element) {
            return;
        }
        const store = useCapsulePaletteStore.getState();
        store.setAnchor(element);
        return () => {
            if (useCapsulePaletteStore.getState().anchor === element) {
                useCapsulePaletteStore.getState().setAnchor(null);
            }
        };
    }, [canAnchorPalette]);

    // 進入定位模式或整排失效時，浮層指著的那個按鈕已經不能用了。
    useEffect(() => {
        if (slotPicker && (isPositioning || controlsDisabled)) {
            closeSlotPicker();
        }
    }, [closeSlotPicker, controlsDisabled, isPositioning, slotPicker]);

    const handleCommitPositioning = useCallback(() => {
        onCommitBottomBarOffset(commitPositioning());
    }, [commitPositioning, onCommitBottomBarOffset]);

    // Esc 取消回滾，Enter 確認。定位模式是個全屏態，鍵盤出口是必須的。
    useEffect(() => {
        if (!isPositioning) {
            return;
        }

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                cancelPositioning();
            } else if (event.key === 'Enter') {
                event.preventDefault();
                handleCommitPositioning();
            }
        };

        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [cancelPositioning, handleCommitPositioning, isPositioning]);

    // 命中區補丁按離底距離收斂。抬高後膠囊下面不再是螢幕邊緣，多出來的 padding
    // 只會變成一塊吃掉指標事件的死區。
    //
    // 讀的是已儲存值而不是拖動中的 MotionValue：這個數要參與 padding/margin 的佈局計算，
    // 跟著每幀變就得每幀 setState。拖動過程中 hover 展開本來也不起作用，落定後自然就對了。
    const savedBottomBarOffset = usePlayerChromeSettingsStore(state => state.playerBottomBarOffset);
    // 補丁的高度就是膠囊離底邊的距離：桌面 32，緊湊檔 16。
    const hoverHitboxBufferPx = Math.max(
        0,
        Math.round(Math.min(HOVER_HITBOX_BOTTOM_BUFFER_PX, capsuleBaseBottomPx) - (savedBottomBarOffset - PLAYER_BOTTOM_BAR_BASE_OFFSET_PX)),
    );

    // 槽位上下文：呼叫方給的那份，加上膠囊自己掌握的迴圈模式、歌詞時間軸和相鄰曲目可用性。
    const resolvedSlotContext = useMemo<PlayerControlSlotContext>(() => ({
        ...slotContext,
        loopMode,
        onToggleLoop,
        onToggleTimeline: () => setIsTimelineOpen(true),
        hasLyrics: !!lyrics,
        canPrev: !!trackNavigation?.canPrev,
        canNext: !!trackNavigation?.canNext,
        onPrev: trackNavigation?.onPrev ?? (() => { }),
        onNext: trackNavigation?.onNext ?? (() => { }),
    }), [lyrics, loopMode, onToggleLoop, slotContext, trackNavigation]);

    useEffect(() => {
        return () => {
            if (expandTimeoutRef.current !== null) {
                window.clearTimeout(expandTimeoutRef.current);
            }
            if (collapseTimeoutRef.current !== null) {
                window.clearTimeout(collapseTimeoutRef.current);
            }
            if (touchRevealTimerRef.current !== null) {
                window.clearTimeout(touchRevealTimerRef.current);
            }
        };
    }, []);

    const handleMouseEnter = () => {
        if (collapseTimeoutRef.current !== null) {
            window.clearTimeout(collapseTimeoutRef.current);
            collapseTimeoutRef.current = null;
        }

        if (expandTimeoutRef.current !== null) {
            return;
        }

        expandTimeoutRef.current = window.setTimeout(() => {
            setIsHovered(true);
            expandTimeoutRef.current = null;
        }, isCompact ? COMPACT_HOVER_EXPAND_DELAY_MS : HOVER_EXPAND_DELAY_MS);
    };

    const handleMouseLeave = () => {
        if (expandTimeoutRef.current !== null) {
            window.clearTimeout(expandTimeoutRef.current);
            expandTimeoutRef.current = null;
        }

        if (!isHovered || collapseTimeoutRef.current !== null) {
            return;
        }

        collapseTimeoutRef.current = window.setTimeout(() => {
            setIsHovered(false);
            collapseTimeoutRef.current = null;
        }, isCompact ? COMPACT_HOVER_COLLAPSE_DELAY_MS : HOVER_COLLAPSE_DELAY_MS);
    };

    clickOpensPaletteRef.current = clickOpensPalette && !isPositioning;

    // 手指抬起時點出來：收起的膠囊大半是進度條（range input），點它瀏覽器不發 click，只能看抬起。
    // 只認點在膠囊本身上、又不是裡面的按鈕：暫停著膠囊本來就開著，點播放鍵是要繼續放，不是要這排。
    const handleTouchRevealRelease = (event: React.PointerEvent) => {
        const press = touchRevealPressRef.current;
        touchRevealPressRef.current = null;
        const target = event.target instanceof Element ? event.target : null;
        if (!press || !target || !capsuleElementRef.current?.contains(target) || target.closest('button')) {
            return;
        }
        if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < TOUCH_TAP_SLOP_PX) {
            revealOnTouch();
            // 膠囊這就撐開了；點在別處時瀏覽器隨後補發的 click 按手指位置落到展開後的內容上，
            // 多半是播放鍵，點一下歌就停了。這一下 click 在捕獲階段吞掉。
            swallowClickUntilRef.current = performance.now() + TOUCH_STRAY_CLICK_MS;
        }
    };
    const swallowStrayClick = (event: React.MouseEvent) => {
        if (performance.now() < swallowClickUntilRef.current) {
            swallowClickUntilRef.current = 0;
            event.preventDefault();
            event.stopPropagation();
        }
    };

    // 拖進度條鬆開時瀏覽器補發的 click 落到膠囊上，就成了點膠囊開命令面板（#1056）。進度條只有
    // 6px 高，按偏幾畫素就按在了膠囊空白處，按下和鬆開都在膠囊裡，click 照常補發；按準了的，
    // 進度條在拖動中展開時被換掉、按住的元素沒了，click 也會落到兩處的共同祖先上。所以到了膠囊
    // 這裡的 click，按下後挪開過、或者按在進度條上的，都不算點膠囊。按鈕、模組的按鈕和圖層、
    // 進度條自己的 click 各自攔著，到不了這裡，不受影響；鍵盤和讀屏發的 click 沒有按下（detail 為 0），照常算。
    const isDragRelease = (event: React.MouseEvent): boolean => {
        const press = pressRef.current;
        pressRef.current = null;
        if (!press || event.detail === 0) return false;
        return press.onSeek || Math.hypot(event.clientX - press.x, event.clientY - press.y) > CLICK_DRAG_SLOP_PX;
    };

    const handleClick = (event: React.MouseEvent) => {
        if (isDragRelease(event) || isPositioning) {
            return;
        }
        if (clickOpensPalette) {
            // 手指這一下沒開面板的，抬起時已經把那排點出來了（handleTouchRevealRelease）。
            if (pressOpensPaletteRef.current) {
                openCommandPalette();
            }
            return;
        }
        if (currentView !== 'lattice') {
            onNavigateToPlayer();
        } else {
            onFocusLatticeCurrentSong?.();
        }
    };

    if (hideControlBar) {
        return null;
    }

    return (
        <>
            {/*
                定位層和動畫層必須分開。這一層用 Tailwind 的 `-translate-x-1/2` 做水平居中，
                而下面那層的 animate 會寫 y/scale —— framer-motion 生成的 transform 會整個
                蓋掉同一節點上的 Tailwind transform，合併兩層會讓膠囊丟失居中、向右偏出去。
                bottom 走共享 MotionValue（預設 32，即原來的 bottom-8），不是 transform 屬性，
                所以掛在這一層不會干擾居中。
            */}
            <motion.div
                className={`absolute left-1/2 -translate-x-1/2 z-60 w-full flex justify-center pointer-events-none ${currentView === 'home' && !isCompactWide ? 'folia-home-player-capsule' : ''}
                    ${isCompactWide
                        // 緊湊檔：兩側各留 12，最寬 520（再加模組的加寬量）；bottomDock.css 裡掛件的位置按同一組數算。
                        ? 'max-w-[min(calc(544px_+_var(--folium-player-bar-extra,0px)),100vw)] px-3'
                        : currentView === 'home'
                            ? 'max-w-[calc(100vw-120px)] md:max-w-[min(calc(32rem_+_var(--folium-player-bar-extra,0px)),calc(100vw-120px))]'
                            : 'max-w-[min(calc(32rem_+_var(--folium-player-bar-extra,0px)),100vw)] px-4'}`}
                style={{ bottom: bottomBarBottomPx }}
                onUpdate={invalidateLayout}
            >
            {/* 這一層的透明度、位移和縮放全由下面的 animate 驅動，不再疊一層 CSS transition：
                那樣 framer 每幀寫的值又被 CSS 拖慢 300ms，變成命令面板那一刻膠囊沒法立刻讓出來。 */}
            <motion.div
                className="w-full flex justify-center pointer-events-none"
                onUpdate={invalidateLayout}
                initial={false}
                animate={{
                    opacity: isHidden || isMorphedIntoPalette ? 0 : 1,
                    y: isHidden ? 24 : 0,
                    scale: isHidden ? 0.97 : 1,
                }}
                // 面板接手的那一刻膠囊立刻讓出來；交還時在面板最後的淡出裡很快接上，兩邊只交叉一下。
                transition={{ duration: isMorphedIntoPalette ? 0 : morphJustEnded ? 0.1 : 0.26, ease: 'easeOut' }}
                style={{ pointerEvents: isHidden || isMorphedIntoPalette ? 'none' : 'auto' }}
                onClick={(e) => e.stopPropagation()}
            >
                <div
                    ref={hoverAreaRef}
                    className="pointer-events-auto relative w-full flex justify-center"
                    onMouseEnter={handleMouseEnter}
                    onMouseLeave={handleMouseLeave}
                    onPointerEnter={noteHoverPointer}
                    onPointerDown={noteHoverPointer}
                    onPointerUp={handleTouchRevealRelease}
                    onClickCapture={swallowStrayClick}
                    style={{
                        // 這塊向下的命中區補丁只在膠囊貼底時才有意義；抬高之後按當前偏移量收斂，
                        // 否則膠囊下方會留一條既不可點也擋不住東西的死區。
                        paddingBottom: `${hoverHitboxBufferPx}px`,
                        marginBottom: `${-hoverHitboxBufferPx}px`,
                    }}
                >
                    {/* 定位層和動畫層分開，理由同上：提示條的 y 動畫不能蓋掉居中用的佈局。 */}
                    <div className="pointer-events-none absolute bottom-full left-0 right-0 mb-3 flex justify-center">
                        <AnimatePresence>
                            {showSlotSuggestion && slotSuggestion && (
                                <PlayerControlSlotSuggestion
                                    key={slotSuggestion}
                                    actionId={slotSuggestion}
                                    slotPrimary={slotPrimary}
                                    slotSecondary={slotSecondary}
                                    onReplace={slotCustomization.acceptSuggestion}
                                    onDismiss={slotCustomization.dismissSuggestion}
                                    isDaylight={isDaylight}
                                />
                            )}
                        </AnimatePresence>
                    </div>
                    <div className="pointer-events-none absolute bottom-full left-0 right-0 flex justify-center">
                        <AnimatePresence>
                            {/* 緊湊檔裡快捷操作是展開膠囊裡的一行（CompactCapsuleContent），不浮在外面。 */}
                            {showQuickActions && !isCompact && (
                                <CapsuleQuickActions
                                    key="quick-actions"
                                    slotPrimary={slotPrimary}
                                    slotSecondary={slotSecondary}
                                    context={resolvedSlotContext}
                                    isDaylight={isDaylight}
                                    touch={showTouchQuickActions}
                                />
                            )}
                        </AnimatePresence>
                    </div>
                    {/* 包一層是為了緊湊檔的 automix 描邊：它貼著膠囊外沿畫，得是膠囊的兄弟、和膠囊同一個參照框。 */}
                    <div className="relative flex w-full justify-center">
                    {isCompact && compactInfo && transitionCue && (
                        <CompactCapsuleBorder
                            targetRef={capsuleElementRef}
                            cue={transitionCue}
                            shape={dockCapsuleState}
                            isDaylight={isDaylight}
                            theme={theme}
                        />
                    )}
                    <motion.div
                        ref={capsuleRef}
                        title={clickOpensPalette && !isPositioning ? t('player.capsuleOpensPalette') : undefined}
                        onUpdate={invalidateLayout}
                        onLayoutAnimationComplete={invalidateLayout}
                        // layout 一直開著（framer 只在掛載時決定要不要跟蹤佈局，中途開啟不生效：視窗從窄拉寬後
                        // 寬屏膠囊的伸縮動畫會沒了）。緊湊檔裡把它的時長設成 0：那裡的形態切換交給 clip-path，
                        // 不能有縮放把按鈕拉扁。
                        layout
                        transition={{ layout: isCompact ? INSTANT_LAYOUT : CONTROL_LAYOUT_SPRING }}
                        data-compact-phase={isCompact ? compactPhase : undefined}
                        onClick={handleClick}
                        // 用原生 pointer 事件而不是 framer-motion 的 drag：位移已經由 playerBottomBarLiveOffset
                        // 經外層 lift 表達，再讓 drag 往這個節點寫一份 y 會疊加成兩倍位移；
                        // 而且 dragConstraints 依賴的起始值放在 ref 裡不會觸發重渲染，讀到的會是上一幀的。
                        data-ponder="player-bar"
                        onPointerDown={handlePositionDragStart}
                        onPointerMove={handlePositionDragMove}
                        onPointerUp={handlePositionDragEnd}
                        onPointerCancel={handlePositionDragEnd}
                        style={{
                            touchAction: isPositioning ? 'none' : undefined,
                            borderRadius: isCompact ? COMPACT_CAPSULE_RADIUS_PX : undefined,
                            // 多出快捷行那一截的高度（grow 從這裡往上展開）：手指 44 一格，滑鼠 32，加分隔線和間距。
                            '--compact-quick-h': showTouchQuickActions ? '65px' : '53px',
                        } as React.CSSProperties}
                        className={`backdrop-blur-xl shadow-2xl overflow-hidden relative transition-colors duration-300
                            ${isPositioning ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}
                            ${isCompact
                                // 緊湊檔收起和展開同一個寬度、同一個圓角（展開是圓角卡片，不是更高的膠囊），內邊距交給裡面的排布。
                                ? `compact-capsule w-full ${glassBgExpanded}`
                                : `rounded-full ${showExpanded ? `p-3 ${glassBgExpanded} w-full` : `px-4 py-2 ${glassBgCollapsed} ${COLLAPSED_WIDTH_CLASS}`}`}`}
                    >
                        <motion.div
                            layout
                            transition={{ layout: isCompact ? INSTANT_LAYOUT : CONTROL_LAYOUT_SPRING }}
                            // 定位模式下 seek 和所有按鈕一起失效：這時膠囊是個被拖的物體，不是控制元件。
                            className={`w-full ${isPositioning ? 'pointer-events-none select-none' : ''}`}
                        >
                            {isCompact ? (
                                <CompactCapsuleContent
                                    expanded={renderCompactExpanded}
                                    info={compactInfo}
                                    card={card}
                                    cardSong={cardSong}
                                    locate={compactLocate}
                                    hasCompanion={hasCompanion}
                                    currentSong={currentSong}
                                    playerState={playerState}
                                    currentTime={currentTime}
                                    duration={duration}
                                    canTogglePlay={canTogglePlay}
                                    onSeek={onSeek}
                                    onTogglePlay={onTogglePlay}
                                    noTrackText={noTrackText}
                                    primaryColor={primaryColor}
                                    secondaryColor={secondaryColor}
                                    trackColor={trackColor}
                                    isDaylight={isDaylight}
                                    controlsDisabled={controlsDisabled || isPositioning}
                                    trackNavigation={trackNavigation}
                                    slotPrimary={slotPrimary}
                                    slotSecondary={slotSecondary}
                                    slotContext={resolvedSlotContext}
                                    onCustomizePrimary={slotCustomization.openPrimaryPicker}
                                    onCustomizeSecondary={slotCustomization.openSecondaryPicker}
                                    quick={compactQuick ?? (compactPhase === 'close' ? closingQuick : null)}
                                />
                            ) : showExpanded ? (
                                <ExpandedView
                                    currentSong={currentSong}
                                    playerState={playerState}
                                    currentTime={currentTime}
                                    lyricCurrentTime={lyricCurrentTime}
                                    duration={duration}
                                    canTogglePlay={canTogglePlay}
                                    onSeek={onSeek}
                                    onTogglePlay={onTogglePlay}
                                    noTrackText={noTrackText}
                                    primaryColor={primaryColor}
                                    secondaryColor={secondaryColor}
                                    trackColor={trackColor}
                                    isDaylight={isDaylight}
                                    controlsDisabled={controlsDisabled || isPositioning}
                                    trackNavigation={trackNavigation}
                                    slotPrimary={slotPrimary}
                                    slotSecondary={slotSecondary}
                                    slotContext={resolvedSlotContext}
                                    onCustomizePrimary={slotCustomization.openPrimaryPicker}
                                    onCustomizeSecondary={slotCustomization.openSecondaryPicker}
                                />
                            ) : (
                                <CollapsedView
                                    currentTime={currentTime}
                                    duration={duration}
                                    onSeek={onSeek}
                                    primaryColor={primaryColor}
                                    secondaryColor={secondaryColor}
                                    trackColor={trackColor}
                                    controlsDisabled={controlsDisabled}
                                />
                            )}
                        </motion.div>
                    </motion.div>
                    </div>
                </div>
            </motion.div>
            </motion.div>

            {slotPicker && (
                <PlayerControlSlotPicker
                    anchorRect={slotPicker.anchorRect}
                    side={slotPicker.side}
                    current={slotPicker.side === 'primary' ? slotPrimary : slotSecondary}
                    other={slotPicker.side === 'primary' ? slotSecondary : slotPrimary}
                    onSelect={(actionId) => {
                        slotCustomization.assignSlot(slotPicker.side, actionId);
                        closeSlotPicker();
                    }}
                    onOpenSettings={() => {
                        closeSlotPicker();
                        openSettings('options', 'player', null, 'bottomUiSettings', 'playerControlSlots');
                    }}
                    onClose={closeSlotPicker}
                    isDaylight={isDaylight}
                />
            )}

            <AnimatePresence>
                {isPositioning && (
                    <PlayerBottomBarPositioner
                        maxOffsetPx={maxOffsetPx}
                        accentColor={primaryColor}
                        isDaylight={isDaylight}
                        onReset={() => playerBottomBarLiveOffset.set(PLAYER_BOTTOM_BAR_BASE_OFFSET_PX)}
                        onCommit={handleCommitPositioning}
                        onCancel={cancelPositioning}
                    />
                )}
            </AnimatePresence>

            <LyricsTimelineModal
                isOpen={isTimelineOpen}
                onClose={() => setIsTimelineOpen(false)}
                lyrics={lyrics}
                duration={duration}
                currentTime={lyricCurrentTime ?? currentTime}
                onSeek={(time) => {
                    const target = resolveLyricSeekMediaTime(time, {
                        mediaTimeSec: currentTime.get(),
                        lyricTimeSec: lyricCurrentTime?.get() ?? currentTime.get(),
                        durationSec: duration,
                    });
                    if (target !== null) onSeek(target);
                }}
                primaryColor={primaryColor}
                secondaryColor={secondaryColor}
                accentColor="var(--text-accent)"
                theme={theme}
                isDaylight={isDaylight}
                disabled={controlsDisabled}
            />
        </>
    );
};

/** 展開視圖裡進度那一行在網格中的位置；HiFi 路線和 Web 路線共用。 */
const PROGRESS_ROW_CLASS = 'col-span-3 row-start-3 w-full px-2 sm:col-start-2 sm:col-span-1 sm:row-start-2';

// 展開檢視元件
interface ExpandedViewProps {
    currentSong: { name: string; } | null;
    playerState: PlayerState;
    currentTime: MotionValue<number>;
    lyricCurrentTime?: MotionValue<number>;
    duration: number;
    canTogglePlay: boolean;
    onSeek: (time: number) => void;
    onTogglePlay: () => void;
    noTrackText: string;
    primaryColor: string;
    secondaryColor: string;
    trackColor?: string;
    isDaylight?: boolean;
    controlsDisabled?: boolean;
    trackNavigation?: TrackNavigation | null;
    slotPrimary: PlayerControlSlotActionId;
    slotSecondary: PlayerControlSlotActionId;
    slotContext: PlayerControlSlotContext;
    onCustomizePrimary: (anchorRect: DOMRect) => void;
    onCustomizeSecondary: (anchorRect: DOMRect) => void;
}

const ExpandedView: React.FC<ExpandedViewProps> = ({
    currentSong,
    playerState,
    currentTime,
    lyricCurrentTime,
    duration,
    canTogglePlay,
    onSeek,
    onTogglePlay,
    noTrackText,
    primaryColor,
    secondaryColor,
    trackColor,
    isDaylight,
    controlsDisabled = false,
    trackNavigation = null,
    slotPrimary,
    slotSecondary,
    slotContext,
    onCustomizePrimary,
    onCustomizeSecondary,
}) => {
    const isHifiRoute = useIsHifiRoute();
    const progressBar = (
        <ProgressBar
            currentTime={currentTime}
            duration={duration}
            onSeek={onSeek}
            primaryColor={primaryColor}
            secondaryColor={secondaryColor}
            trackColor={trackColor}
            disabled={controlsDisabled}
        />
    );

    return (
        <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-x-4 gap-y-2 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
            {/* Desktop Layout - responsive grid positions apply from the sm breakpoint */}
            {/* Mobile Layout - base grid positions apply below the sm breakpoint */}
            {/* Row 1: Centered Title */}
            <div className="col-span-3 row-start-1 min-w-0 px-2 sm:col-start-2 sm:col-span-1">
                {trackNavigation ? (
                    <TrackTitleNavigator
                        title={currentSong?.name || noTrackText}
                        trackKey={trackNavigation.currentTrackKey}
                        prevTitle={trackNavigation.prevTitle}
                        nextTitle={trackNavigation.nextTitle}
                        canPrev={trackNavigation.canPrev}
                        canNext={trackNavigation.canNext}
                        onPrev={trackNavigation.onPrev}
                        onNext={trackNavigation.onNext}
                        prevLabel={trackNavigation.prevLabel}
                        nextLabel={trackNavigation.nextLabel}
                        color={primaryColor}
                        isDaylight={isDaylight}
                        disabled={controlsDisabled}
                    />
                ) : (
                    <div className="truncate text-center text-sm font-bold select-none" style={{ color: primaryColor }}>
                        {currentSong?.name || noTrackText}
                    </div>
                )}
            </div>

            {/* Row 3: Loop Button, Play Button, Lyrics Button */}
            <button
                onClick={(e) => {
                    e.stopPropagation();
                    onTogglePlay();
                }}
                disabled={!canTogglePlay || controlsDisabled}
                className={`col-start-2 row-start-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-none bg-(--text-primary) text-black shadow-lg transition-transform sm:col-start-1 sm:row-start-1 sm:row-span-2 ${controlsDisabled ? 'cursor-not-allowed opacity-45' : 'hover:scale-105'}`}
                style={{ backgroundColor: primaryColor, color: 'var(--bg-color)' }}
            >
                {playerState === PlayerState.PLAYING ? (
                    <Pause size={20} fill="currentColor" />
                ) : (
                    <Play size={20} fill="currentColor" className="ml-1" />
                )}
            </button>

            {/* 兩個可自定義槽位。預設仍是迴圈模式 + 歌詞時間軸，和改動前一致。 */}
            <div
                data-ponder-slots
                className="contents sm:col-start-3 sm:row-start-1 sm:row-span-2 sm:flex sm:items-center sm:gap-1"
            >
                <PlayerControlSlotButton
                    actionId={slotPrimary}
                    context={slotContext}
                    primaryColor={primaryColor}
                    isDaylight={isDaylight}
                    controlsDisabled={controlsDisabled}
                    className="col-start-1 row-start-2 justify-self-end sm:justify-self-auto"
                    onCustomize={onCustomizePrimary}
                />

                <PlayerControlSlotButton
                    actionId={slotSecondary}
                    context={slotContext}
                    primaryColor={primaryColor}
                    isDaylight={isDaylight}
                    controlsDisabled={controlsDisabled}
                    className="col-start-3 row-start-2 justify-self-start sm:justify-self-auto"
                    onCustomize={onCustomizeSecondary}
                />
            </div>

            {/* Row 2: Current Time, Progress Bar, Duration */}
            {/* HiFi 路線上時長後面多一塊 HiFi 徽標，按這一行的寬度換長短，進度條留夠最小寬度；Web 路線和原來一模一樣。 */}
            {isHifiRoute ? (
                <HifiProgressRow className={PROGRESS_ROW_CLASS} isDaylight={isDaylight} disabled={controlsDisabled}>
                    {progressBar}
                </HifiProgressRow>
            ) : (
                <div className={PROGRESS_ROW_CLASS}>{progressBar}</div>
            )}
        </div>
    );
};

// 摺疊檢視元件
interface CollapsedViewProps {
    currentTime: MotionValue<number>;
    duration: number;
    onSeek: (time: number) => void;
    primaryColor: string;
    secondaryColor: string;
    trackColor?: string;
    controlsDisabled?: boolean;
}

const CollapsedView: React.FC<CollapsedViewProps> = ({
    currentTime,
    duration,
    onSeek,
    primaryColor,
    secondaryColor,
    trackColor,
    controlsDisabled = false,
}) => {
    return (
        <div className="flex items-center w-full justify-center h-8 px-4">
            <ProgressBar
                currentTime={currentTime}
                duration={duration}
                onSeek={onSeek}
                primaryColor={primaryColor}
                secondaryColor={secondaryColor}
                trackColor={trackColor}
                disabled={controlsDisabled}
                collapsed
            />
        </div>
    );
};

export default FloatingPlayerControls;
