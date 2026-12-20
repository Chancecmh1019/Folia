import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { Lock, LockOpen } from 'lucide-react';
import type { Theme } from '../../types';
import { SettingsKitThemeContext } from '../modal/settings/kit/kitTheme';
import { SheetLayerContext } from '../shared/Sheet';
import TitlebarDragZone from '../TitlebarDragZone';
import WindowControls from '../WindowControls';
import ClickThroughMediaControls from './ClickThroughMediaControls';
import ClickThroughPinButton from './ClickThroughPinButton';
import type { TransportButtonAction } from './playback/bridges/useTransportCommandRefs';
import { usePlayerOverlayRoot, usePlayerOverlayReservation } from '../../hooks/usePlayerOverlayLayout';
import { usePlayerChromeSettingsStore } from '../../stores/usePlayerChromeSettingsStore';
import { useNativeTrafficLights } from '../../hooks/useNativeTrafficLights';
import { useDesktopSettingsStore } from '../../stores/useDesktopSettingsStore';
import { resolveUiZoomFactor } from '../../utils/uiZoom';
import {
    CLICK_THROUGH_MEDIA_CONTROLS_GAP,
    CLICK_THROUGH_PIN_BUTTON_WIDTH,
    CLICK_THROUGH_UNLOCK_BUTTON_GAP,
    CLICK_THROUGH_UNLOCK_BUTTON_WIDTH,
    nativeTrafficLightsReservedWidth,
    resolveWindowControlsExtent,
} from '../../utils/clickThroughUnlockHotspot';
import type { FoliumLayoutRect } from '../../mods/folium/contract';

// Shared shell for the app container, Electron titlebar, and mounted audio node.
type AppShellProps = {
    appStyle: React.CSSProperties;
    isElectronWindow: boolean;
    hideFullscreenButton: boolean;
    usesCustomWindowChrome: boolean;
    useCustomWindowRadius: boolean;
    showTransparentWindowBorder: boolean;
    isPlayerView: boolean;
    isTitlebarRevealed: boolean;
    alwaysShowMainWindowTitlebar: boolean;
    isMainWindowClickThroughEnabled: boolean;
    showMainWindowClickThroughToggle: boolean;
    onToggleMainWindowClickThrough: () => void;
    onClickThroughTransportAction: (action: TransportButtonAction) => void;
    isDaylight: boolean;
    theme: Theme;
    audioElement: React.ReactNode;
    children: React.ReactNode;
};

const TITLEBAR_REVEAL_HEIGHT = 56;
const titlebarRevealArea = (bounds: FoliumLayoutRect): FoliumLayoutRect => ({
    left: bounds.left, top: bounds.top, width: bounds.width, height: TITLEBAR_REVEAL_HEIGHT,
});

// 透明播放視窗的圓角應該跟宿主系統的視窗圓角一致。Windows 11 原生視窗圓角是 8px，
// 之前寫死的 18px 讓 Folia 視窗和桌面其他視窗看著不像同一套；其餘平臺沿用原來的半徑。
export const resolveWindowCornerRadius = (platform: string): string => (
    platform === 'win32' ? '8px' : '18px'
);

const AppShell: React.FC<AppShellProps> = ({
    appStyle,
    isElectronWindow,
    hideFullscreenButton,
    usesCustomWindowChrome,
    useCustomWindowRadius,
    showTransparentWindowBorder,
    isPlayerView,
    isTitlebarRevealed,
    alwaysShowMainWindowTitlebar,
    isMainWindowClickThroughEnabled,
    showMainWindowClickThroughToggle,
    onToggleMainWindowClickThrough,
    onClickThroughTransportAction,
    isDaylight,
    theme,
    audioElement,
    children,
}) => {
    const { t } = useTranslation();
    const layoutRootRef = useRef<HTMLDivElement>(null);
    usePlayerOverlayRoot(layoutRootRef, isPlayerView, { top: usesCustomWindowChrome ? TITLEBAR_REVEAL_HEIGHT : 0, right: 0, bottom: 0, left: 0 });
    usePlayerOverlayReservation('window-titlebar-reveal', 'window', titlebarRevealArea, usesCustomWindowChrome);
    // Light or dark and the theme, for the shared parts that colour themselves wherever they open (a dialog's sheet).
    const kitTheme = useMemo(() => ({ isDaylight, theme }), [isDaylight, theme]);
    const [sheetLayer, setSheetLayer] = useState<HTMLDivElement | null>(null);
    const [isWindowMaximized, setIsWindowMaximized] = useState(false);
    const [isWindowFullscreen, setIsWindowFullscreen] = useState(false);
    const hasFullscreenTitlebarButton = isElectronWindow && !hideFullscreenButton;
    const playerHeaderBlur = usePlayerChromeSettingsStore(state => state.playerHeaderBlur);
    // 視窗按鈕靠左時，鎖和切歌按鈕照映象排在它們右邊，離視窗左緣的距離與靠右時離右緣的一樣。
    const titlebarSide = usePlayerChromeSettingsStore(state => state.titlebarSide);
    const leftControls = titlebarSide === 'left';
    // 視窗帶 mac 系統紅綠燈時自繪按鈕只剩遙控/全屏，鎖和切歌按鈕跟著靠過去；靠左時整組讓開紅綠燈。
    const nativeTrafficLights = useNativeTrafficLights();
    // 紅綠燈是原生的，不跟介面縮放走，給它讓的位置要按縮放換回 CSS 畫素。
    const uiZoom = useDesktopSettingsStore(state => resolveUiZoomFactor(state.uiZoomEnabled, state.uiZoomStep));
    const windowControlsExtent = resolveWindowControlsExtent({
        hasFullscreenButton: hasFullscreenTitlebarButton,
        nativeTrafficLights,
        side: titlebarSide,
        zoom: uiZoom,
    });
    const titlebarEdge = leftControls ? 'left' : 'right';
    const clickThroughLockOffset = windowControlsExtent + CLICK_THROUGH_UNLOCK_BUTTON_GAP;
    // 置頂鍵緊挨著鎖的左邊；原生 Wayland 下置頂無效，不畫它，切歌按鈕頂上來。
    const showsClickThroughPin = useDesktopSettingsStore(state => state.windowAlwaysOnTopSupported)
        && typeof window.electron?.setMainWindowAlwaysOnTop === 'function';
    const clickThroughPinOffset = clickThroughLockOffset + CLICK_THROUGH_UNLOCK_BUTTON_WIDTH + CLICK_THROUGH_MEDIA_CONTROLS_GAP;
    const clickThroughMediaOffset = showsClickThroughPin
        ? clickThroughPinOffset + CLICK_THROUGH_PIN_BUTTON_WIDTH + CLICK_THROUGH_MEDIA_CONTROLS_GAP
        : clickThroughPinOffset;
    const windowControlsOffset = nativeTrafficLights && leftControls ? nativeTrafficLightsReservedWidth(uiZoom) : 0;

    useEffect(() => {
        if (!useCustomWindowRadius || !window.electron?.isWindowMaximized) {
            setIsWindowMaximized(false);
            return;
        }

        let isCancelled = false;

        const syncMaximizedState = async () => {
            try {
                const nextValue = await window.electron!.isWindowMaximized();
                if (!isCancelled) {
                    setIsWindowMaximized(nextValue);
                }
            } catch {
                if (!isCancelled) {
                    setIsWindowMaximized(false);
                }
            }
        };

        void syncMaximizedState();
        window.addEventListener('resize', syncMaximizedState);

        return () => {
            isCancelled = true;
            window.removeEventListener('resize', syncMaximizedState);
        };
    }, [useCustomWindowRadius]);

    // 全屏不等於「最大化」，不排除它，透明播放視窗在全屏下仍會保留圓角、露出背後的桌面。
    // 與 WindowControls 一樣，先讀一次再訂閱 enter/leave-full-screen 事件，覆蓋選單和快捷鍵觸發的全屏。
    useEffect(() => {
        if (!useCustomWindowRadius || !window.electron?.isWindowFullscreen) {
            setIsWindowFullscreen(false);
            return;
        }

        let isCancelled = false;
        let fullscreenEventReceived = false;

        const unsubscribe = window.electron!.onWindowFullscreenChanged(fullscreen => {
            fullscreenEventReceived = true;
            if (!isCancelled) {
                setIsWindowFullscreen(fullscreen);
            }
        });

        const syncFullscreenState = async () => {
            try {
                const nextValue = await window.electron!.isWindowFullscreen();
                if (!isCancelled && !fullscreenEventReceived) {
                    setIsWindowFullscreen(nextValue);
                }
            } catch {
                if (!isCancelled && !fullscreenEventReceived) {
                    setIsWindowFullscreen(false);
                }
            }
        };

        void syncFullscreenState();

        return () => {
            isCancelled = true;
            unsubscribe();
        };
    }, [useCustomWindowRadius]);

    const shouldApplyWindowRadius = useCustomWindowRadius && !isWindowMaximized && !isWindowFullscreen;
    const areTitlebarControlsVisible = isTitlebarRevealed || alwaysShowMainWindowTitlebar;
    // 播放頁頂欄模糊背景：淺色主題壓在深色畫面上時，標題欄按鈕看不清，開了就給播放頁也墊上主頁那層磨砂底。
    // 跟著按鈕一起出現（懸停頂部或「始終顯示標題欄控制按鈕」），點選穿透時按鈕都藏了，底也不畫。
    const showsPlayerHeaderBlur = isPlayerView && playerHeaderBlur && !isMainWindowClickThroughEnabled;
    const shouldRenderTitlebarBackdrop = !isPlayerView || showsPlayerHeaderBlur || (useCustomWindowRadius && !isMainWindowClickThroughEnabled);
    const isTitlebarBackdropVisible = isTitlebarRevealed || (showsPlayerHeaderBlur && alwaysShowMainWindowTitlebar);
    // 開了頂欄模糊時用更實的一層：0.18 的白在深色畫面上只會混成深灰，淺色主題的深色按鈕照樣看不清，
    // 得把底色抬到接近淺色主題的底；深色主題同理壓暗。透明視窗原有的 0.18 樣式不變。
    const titlebarBackdropClassName = showsPlayerHeaderBlur
        ? `absolute inset-0 backdrop-blur-md border-b ${
            isDaylight
                ? 'bg-white/65 border-black/5 shadow-[0_8px_28px_rgba(0,0,0,0.06)]'
                : 'bg-black/40 border-white/10 shadow-[0_8px_28px_rgba(0,0,0,0.20)]'
        }`
        : `absolute inset-0 backdrop-blur-sm ${
            isDaylight
                ? isPlayerView
                    ? 'bg-white/[0.18] border-b border-white/25 shadow-[0_8px_28px_rgba(0,0,0,0.06)]'
                    : 'bg-white/[0.12] border-b border-white/15'
                : isPlayerView
                    ? 'bg-black/[0.18] border-b border-white/10 shadow-[0_8px_28px_rgba(0,0,0,0.20)]'
                    : ''
        }`;

    // mac 系統紅綠燈跟標題欄按鈕同節奏：平時和點選穿透時藏掉，懸停頂部或常駐設定時放出。
    // 全屏由系統自動隱藏/喚出，這裡照常聯動不會打架。不畫自繪標題欄時（桌布模式）一律藏著。
    useEffect(() => {
        if (!nativeTrafficLights) return;
        void window.electron?.setTrafficLightsVisible(usesCustomWindowChrome && areTitlebarControlsVisible && !isMainWindowClickThroughEnabled);
    }, [nativeTrafficLights, usesCustomWindowChrome, areTitlebarControlsVisible, isMainWindowClickThroughEnabled]);

    return (
        <div
            ref={layoutRootRef}
            className={`fixed inset-0 flex flex-col overflow-hidden font-sans transition-colors duration-500 ${isElectronWindow ? 'w-full h-full' : 'folia-web-shell'}`}
            style={{
                ...appStyle,
                // 左上角有視窗按鈕時（自繪的靠左，或帶系統紅綠燈），牆面左上角那一排（返回、重新整理、分割槽）下移 28px 讓開，見 WallBackButton.css。
                ...(usesCustomWindowChrome && (leftControls || nativeTrafficLights) ? { '--window-buttons-drop': '28px' } : null),
                borderRadius: shouldApplyWindowRadius ? resolveWindowCornerRadius(window.electron?.platform ?? '') : undefined,
                boxShadow: showTransparentWindowBorder ? 'inset 0 0 0 1px rgba(255,255,255,0.24)' : undefined,
            }}
        >
            {usesCustomWindowChrome && (
                <div className="absolute top-0 left-0 right-0 z-[9999] h-8 pointer-events-none">
                    {shouldRenderTitlebarBackdrop && (
                        <motion.div
                            initial={false}
                            animate={{
                                opacity: isTitlebarBackdropVisible ? 1 : 0,
                            }}
                            transition={{ duration: 0.18, ease: 'easeOut' }}
                            className={titlebarBackdropClassName}
                        />
                    )}
                    <div className="relative h-full">
                        <TitlebarDragZone active={usesCustomWindowChrome} />
                        <div
                            className={`pointer-events-auto absolute ${window.electron?.platform === 'darwin' ? 'top-1' : 'top-0'} z-20 h-full flex items-center`}
                            style={{ WebkitAppRegion: 'no-drag', [titlebarEdge]: clickThroughLockOffset } as React.CSSProperties}
                        >
                            <button
                                type="button"
                                aria-label={isMainWindowClickThroughEnabled ? 'Disable click-through' : 'Enable click-through'}
                                title={isMainWindowClickThroughEnabled ? t('remote.disableClickThrough') : t('remote.enableClickThrough')}
                                onClick={onToggleMainWindowClickThrough}
                                className={`flex h-7 w-7 items-center justify-center rounded-full border shadow-[0_8px_24px_rgba(0,0,0,0.28)] backdrop-blur-md transition-all duration-200 ${
                                    showMainWindowClickThroughToggle
                                        ? 'click-through-interactive pointer-events-auto opacity-100 translate-y-0'
                                        : 'pointer-events-none opacity-0 -translate-y-1'
                                } ${
                                    isMainWindowClickThroughEnabled
                                        ? isDaylight
                                            ? 'border-amber-500/30 bg-amber-50/80 text-amber-700 hover:bg-amber-100/90'
                                            : 'border-amber-300/35 bg-black/55 text-amber-100 hover:bg-black/70'
                                        : isDaylight
                                            ? 'border-black/[0.06] bg-white/40 text-zinc-700 hover:bg-white/80 hover:text-zinc-900 shadow-[0_4px_12px_rgba(0,0,0,0.04)]'
                                            : 'border-white/15 bg-transparent text-white/75 hover:bg-black/20 hover:text-white'
                                }`}
                            >
                                {isMainWindowClickThroughEnabled ? <Lock size={14} /> : <LockOpen size={14} />}
                            </button>
                        </div>
                        {/* 點選穿透時視窗置頂鍵跟鎖一起出現，在鎖和切歌按鈕之間；平時置頂走托盤和命令面板。 */}
                        {showsClickThroughPin && (
                            <div
                                className={`pointer-events-none absolute ${window.electron?.platform === 'darwin' ? 'top-1' : 'top-0'} z-20 h-full flex items-center`}
                                style={{
                                    [titlebarEdge]: clickThroughPinOffset,
                                    ...(isMainWindowClickThroughEnabled ? { WebkitAppRegion: 'no-drag' } : null),
                                } as React.CSSProperties}
                            >
                                <ClickThroughPinButton
                                    visible={isMainWindowClickThroughEnabled && showMainWindowClickThroughToggle}
                                    isDaylight={isDaylight}
                                />
                            </div>
                        )}
                        {/* 點選穿透時視窗按鈕都藏了，切歌按鈕放在鎖的左邊，跟鎖一起出現（#471）。
                            右緣離置頂鍵 6px：鎖離右邊 180px/224px、寬 28px，置頂鍵同寬，這組寬 86px（位置由 resolveWindowControlsExtent 算）。
                            不放鎖右邊：那樣熱區要伸到離右邊 84px，壓住下面視窗的最小化/最大化按鈕。 */}
                        <div
                            className={`pointer-events-none absolute ${window.electron?.platform === 'darwin' ? 'top-1' : 'top-0'} z-20 h-full flex items-center`}
                            // 只在點選穿透時扣出不可拖的區域：平時這組按鈕不出現，標題欄這一段照常能拖視窗。
                            style={{
                                [titlebarEdge]: clickThroughMediaOffset,
                                ...(isMainWindowClickThroughEnabled ? { WebkitAppRegion: 'no-drag' } : null),
                            } as React.CSSProperties}
                        >
                            <ClickThroughMediaControls
                                visible={isMainWindowClickThroughEnabled && showMainWindowClickThroughToggle}
                                isDaylight={isDaylight}
                                onAction={onClickThroughTransportAction}
                            />
                        </div>
                        <div className="pointer-events-auto absolute top-0 z-10 h-full" style={{ [titlebarEdge]: windowControlsOffset }}>
                            <WindowControls
                                side={titlebarSide}
                                revealed={areTitlebarControlsVisible}
                                isDaylight={isDaylight}
                                isMainWindowClickThroughEnabled={isMainWindowClickThroughEnabled}
                                hideFullscreenButton={hideFullscreenButton}
                            />
                        </div>
                    </div>
                </div>
            )}

            {audioElement}
            <SettingsKitThemeContext.Provider value={kitTheme}>
                <SheetLayerContext.Provider value={sheetLayer}>
                    {children}
                </SheetLayerContext.Provider>
            </SettingsKitThemeContext.Provider>
            {/* Dialogs are drawn here: after every page and window of the app, inside its colour variables. */}
            <div ref={setSheetLayer} />
        </div>
    );
};

export default AppShell;
