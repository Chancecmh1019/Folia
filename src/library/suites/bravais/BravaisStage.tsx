import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { WallSlot } from '../../../components/wall/wallSlots';
import { BRAVAIS_BLOCK_SHAPE, collectShapeSlots } from './bravaisWallShape';
import { FLIP_MAX_TILES } from '../../../components/wall/flipPlan';
import { useDevicePixelRatio, useMediaQuery } from '../../../hooks/useMediaQuery';
import { LIBRARY_WALL_PORTRAIT_QUERY, resolveLibraryWallSeamHorizontal } from '../../../utils/libraryWallSeamDirection';
import { useReducedMotionFor } from '../../../hooks/useReducedMotionFor';
import { useLatticeSettingsStore } from '../../../stores/useLatticeSettingsStore';
import { useLibraryWallLookStore } from '../../../stores/useLibraryWallLookStore';
import type { LibrarySuiteStageProps } from '../../core/suite/suite.contract';
import { BRAVAIS_METRICS, BRAVAIS_OVERSCAN, BRAVAIS_SEAM_ACRYLIC_BLUR } from './bravaisConstants';
import { WALL_REFLOW_CONTROLS_REVEAL } from '../../../components/wall/wallReflowMotion';
import { resolveSlotItem, type BravaisDisplay } from './bravaisDisplay';
import type { BravaisLayer } from './bravaisLayer';
import { useBravaisSeamStore, type BravaisSeamLevel } from './bravaisSeamLevel';
import { resolveCurrentLayer, useBravaisStageStore } from './bravaisStageStore';
import BravaisSeam from './BravaisSeam';
import BravaisStageChrome from './BravaisStageChrome';
import BravaisWall from './BravaisWall';
import BravaisWallHint from './BravaisWallHint';
import { useBravaisCamera } from './useBravaisCamera';
import { useBravaisChromeActions } from './useBravaisChromeActions';
import { useBravaisDisplay } from './useBravaisDisplay';
import { useBravaisLocate } from './useBravaisLocate';
import { useBravaisFocus } from './useBravaisFocus';
import { useBravaisFrame } from './useBravaisFrame';
import { bravaisSlotFromKey, useBravaisInteractions, type BravaisStagePlayback } from './useBravaisInteractions';
import { useBravaisPlayingCard } from './useBravaisPlayingCard';
import { useBravaisKeyboard } from './useBravaisKeyboard';
import { useBravaisBlockPlates } from './useBravaisBlockPlates';
import { useBravaisReflowDriver } from './useBravaisReflowDriver';
import { useBravaisPlayerSafeArea } from './useBravaisPlayerSafeArea';
import { resolveBravaisTiltDeg, resolveBravaisTiltPage } from './bravaisTilt';
import { useBravaisTilt } from './useBravaisTilt';
import { albumPaletteVars, posterPaletteVars, resolvePosterPaletteSources, useBravaisPosterPalette } from './bravaisPosterPalette';
import { useBravaisSeam } from './useBravaisSeam';
import { useBravaisViewport } from './useBravaisViewport';
import { closeCommandFilter } from '../../../stores/useAppViewStore';
import { findDisplayItemSlot } from './bravaisItemSlots';
import { closeBravaisPanel, openBravaisPanel, syncPanelWithHistory } from './bravaisPanelHistory';
import { resolveSeamAxis, resolveSeamTarget, type BravaisSeamTargetInput } from './bravaisSeamTarget';
import { seamPointOf } from './bravaisAnchor';
import { setBravaisFilterEditing, useBravaisUiStore } from './bravaisUiStore';
import type { BravaisPanelActions } from './BravaisListPanel';
import { useBravaisWallLook } from './useBravaisWallLook';
import { opensBackdropFor } from './bravaisLook';
import { libraryWallSeamStyleVars } from '../../../utils/libraryWallSeamStyle';
import { setBravaisSearchOpen, useBravaisHomeUiStore } from './bravaisHomeUiStore';
import { useBravaisReducedTransitions } from './bravaisMotion';
import { useBravaisBeforePush } from './bravaisTransitions';
import { useWallHandoffStore } from '../../../stores/useWallHandoffStore';
import { usePlaybackStore } from '../../../stores/usePlaybackStore';
import { resolveBravaisBackStep, selectBravaisHasCurrentSong, type BravaisBackStep } from './bravaisBack';
import { resolveBravaisWallHandoffState, useBravaisWallHandoff } from './useBravaisWallHandoff';
import '../../../components/wall/wall.css';
import './bravais.css';
import './bravaisAppearance.css';
import './bravaisHandoff.css';
import './bravaisSeamLooks.css';

// src/library/suites/bravais/BravaisStage.tsx
// bravais 的常駐舞臺（B1 的 stage 契約）：一面橫跨首頁與集合層的牆、相機、縫、翻牌、聚焦卡與鍵盤焦點。
// 層描述從 suite 內的 stage store 讀（surface 推進來），stage 不碰 core 的資源與控制器。視覺沿用 Lattice
// （wall.css 的 .lattice-* 類與 --lattice-* 變數，跟隨 Lattice 的染色與暗角設定），牆一律實色——透光（底板、窗、
// reportPlayerOcclusion）在 B6b③。高頻的東西（相機、縫的開合、翻牌）都不經過 React：幀狀態 + 直接寫 DOM。
// 透光（B6b③，設計稿 §11）：實色檔根節點畫牆面並報告遮擋播放頁；透明檔根節點不畫底，牆面交給世界層之下的實色底板
// （useBravaisPlate，遮罩只在窗位挖洞），縫的紙條換成半透明。
// B12b：底板改為按塊的內聯 SVG（useBravaisBlockPlates → BravaisWall 畫進世界層、磁貼之下），不再有全屏遮罩底板與
// 區域性底板；聚焦卡讓位只逐幀重畫那一塊。
// B9：首頁層的目錄樹面板與集合層的列表面板同一種開口；首頁的全域性搜尋框開著時窄縫臨時展開（search）；管理隱藏視圖裡
// 根節點掛 is-managing-hidden（歌單類磁貼的眼睛按鈕常駐）。
// B10：登入與切換確認不在縫裡（共用的登入視窗與回退到的 grid 確認框）。
// 實測意見回饋 1：燈光（is-lights-out）與疊色同 Lattice 一樣讀 useLatticeSettingsStore（一套牆面外觀設定）；左上角隱藏式返回
// 與右下角工具按鈕在 BravaisStageChrome，與 Lattice 共用 components/wall 的同一套控制元件。左上角返回的去處（bravaisBack）：
// 不在首頁根層時與縫裡的 ‹ 同一個返回，首頁根層有歌時回到播放頁、沒有歌時不畫。
// 2026-10-09：疊色與熄燈也作用到縫（bravaisAppearance.css）；集合的疊頁邊由根節點的 has-stack-edges 開啟（設定可關）。
// 2026-10-09（seam looks）：縫的材質——「始終透明」（has-clear-seam，透出 visualizer，實色牆也不報遮擋）與實色模式的預設
// （data-bravais-seam-style + 根節點上的材質變數，bravaisSeamLooks.css）；透出畫面的歌詞 / 模糊經 reportPlayerBackdrop 報給宿主。
// 實測意見回饋 fb3：宿主的播放開關與「進入播放檢視」交給聚焦卡（正在播放的那首：暫停 / 繼續 + 進入）；從牆上播放後那首的
// 聚焦卡在回來 / 返回這一層時重新展開（useBravaisPlayingCard）。
// 翻牌交接（設計稿 §7「進入佇列」）：進 / 出 Lattice 時這面牆與 Lattice 疊著換內容（useBravaisWallHandoff）。交接期間
// 縫的開口目標是 0（合上）、透光檔牆面之下墊一層實色 veil（窗關上）、牆不接指標與鍵盤、根節點掛 data-wall-handoff；
// 回來時會話結束才算落定；fb3 的正在播放那首在縫開始張開時就展開（2026-10-10）。工具按鈕在離開途中仍認領 dock，
// Lattice 後認領、蓋在上面。
// 空牆說明（BravaisWallHint）：首頁的來源因為還沒連線上平臺、還沒匯入本地資料夾而空著時，牆面上畫一段背景字（wall.hint）。
// 資訊條方向（useLibraryWallLookStore 的 seamDirection；兩種自動都按視口是不是豎著的，轉屏時縫合上再換方向張開）：橫向時
// 首頁窄縫 / 書脊、資訊條 / 書脊與搜尋框從塊的橫向縫隙裂開
// （resolveSeamAxis），牆上下分開；面板、表單與海報仍是豎的。根節點與縫掛 data-bravais-seam-axis（此刻畫著的內容的方向）。

const expandBounds = (bounds: { left: number; right: number; top: number; bottom: number }, by: number) => ({
    left: bounds.left - by,
    right: bounds.right + by,
    top: bounds.top - by,
    bottom: bounds.bottom + by,
});

/**
 * 海報的取色來源（bravaisPosterPalette）：歌手頁從這位歌手最火的三張專輯封面取；專輯頁從這張專輯的封面取（專輯裡有
 * 帶自己封面的歌時，再補上它們）。
 */
const posterPaletteSourcesFor = (target: BravaisLayer | null): readonly string[] => {
    if (!target) return NO_SOURCES;
    const sources = resolvePosterPaletteSources(target.items);
    const albumCover = target.seam.album?.coverUrl;
    return albumCover ? [albumCover, ...sources.filter(url => url !== albumCover)].slice(0, 3) : sources;
};
const NO_SOURCES: readonly string[] = [];

const BravaisStage: React.FC<LibrarySuiteStageProps> = ({
    isInteractive,
    isDaylight,
    navigation: hostNavigation,
    reportPlayerOcclusion,
    reportPlayerBackdrop,
    onBackToPlayer,
    onTogglePlayback,
    onEnterPlaybackView,
    onOpenLattice,
}) => {
    const { t } = useTranslation();
    // 交接會話：縫的開口、veil、顆粒與暗角、磁貼藏不藏都按它（純計算）；排動畫的 hook 在下面（要等顯示）。
    const handoffSession = useWallHandoffStore(state => state.session);
    const handoff = resolveBravaisWallHandoffState(handoffSession);
    // 進 Lattice 的那一刻導航層把集合棧清空（Lattice 的歷史記錄不帶集合），牆不該在離開途中翻回首頁層：離開期間沿用
    // 交接開始前的導航快照（回來時歷史後退會把集合棧恢復，stage 重新掛載時看的是恢復後的那份）。
    const frozenNavigationRef = useRef(hostNavigation);
    if (handoff.role !== 'out') frozenNavigationRef.current = hostNavigation;
    const navigation = handoff.role === 'out' ? frozenNavigationRef.current : hostNavigation;
    const rootRef = useRef<HTMLElement>(null);
    const fieldRef = useRef<HTMLDivElement>(null);
    const leftRef = useRef<HTMLDivElement>(null);
    const rightRef = useRef<HTMLDivElement>(null);
    const seamRef = useRef<HTMLDivElement>(null);
    const seamTrackRef = useRef<HTMLDivElement>(null);
    const seamContentRef = useRef<HTMLDivElement>(null);
    const tabRef = useRef<HTMLButtonElement>(null);
    const hintRef = useRef<HTMLDivElement>(null);
    const frameRefs = useMemo(() => ({ left: leftRef, right: rightRef, seam: seamRef, seamTrack: seamTrackRef, seamContent: seamContentRef, tab: tabRef, hint: hintRef }), []);
    const { stateRef: frameRef, renderFrame } = useBravaisFrame(frameRefs);
    const { wallLook, seamLook } = useBravaisWallLook(reportPlayerOcclusion, reportPlayerBackdrop);
    const view = useBravaisViewport(rootRef);
    const reducedMotion = useReducedMotionFor('lattice');
    // B11：換層的翻牌 / 波次按「降低動態效果」降級成淡入淡出（lattice 或 collectionMorph，見 bravaisMotion）。
    const reducedTransitions = useBravaisReducedTransitions();
    const devicePixelRatio = useDevicePixelRatio();
    const vignette = useLatticeSettingsStore(state => state.latticeVignette);
    const lightsOn = useLatticeSettingsStore(state => state.latticeLightsOn);
    const tintEnabled = useLatticeSettingsStore(state => state.latticePosterTintEnabled);
    const tintCustom = useLatticeSettingsStore(state => state.latticePosterTintUseCustomColor);
    const tintColor = useLatticeSettingsStore(state => state.latticePosterTintColor);
    const tintIntensity = useLatticeSettingsStore(state => state.latticePosterTintIntensity);
    const badgeCurrentOnly = useLatticeSettingsStore(state => state.latticeBadgeCurrentOnly);
    const stackEdges = useLibraryWallLookStore(state => state.collectionStackEdges);
    const seamDirection = useLibraryWallLookStore(state => state.seamDirection);
    const collectionTilt = useLibraryWallLookStore(state => state.collectionTilt);
    const homeWideSeam = useLibraryWallLookStore(state => state.homeWideSeam);
    const portrait = useMediaQuery(LIBRARY_WALL_PORTRAIT_QUERY);
    const seamHorizontal = resolveLibraryWallSeamHorizontal(seamDirection, portrait);
    // 換層編排裡按層算開口時讀最新的（不進回撥的依賴）。
    const seamHorizontalRef = useRef(seamHorizontal);
    seamHorizontalRef.current = seamHorizontal;
    const homeWideSeamRef = useRef(homeWideSeam);
    homeWideSeamRef.current = homeWideSeam;

    // 當前層：首頁時是首頁層，集合層開啟時是頂層；頂層還沒到（lazy、交接、回退給 grid）時沿用上一次畫的層。
    const home = useBravaisStageStore(state => state.home);
    const top = useBravaisStageStore(state => state.top);
    const previousLayerRef = useRef<BravaisLayer | null>(null);
    const { layer, owned } = resolveCurrentLayer({ depth: navigation.depth, home, top, previous: previousLayerRef.current });
    previousLayerRef.current = layer;

    // B7：縫此刻的開口——等級之上還有表單態、列表面板與過濾輸入位的臨時展開（bravaisSeamTarget；正在輸入過濾詞時
    // 書脊 / 摺疊的縫展開成完整資訊條，首頁是窄縫）。
    const seamLevel = useBravaisSeamStore(state => state.level);
    const panelFor = useBravaisUiStore(state => state.panelFor);
    const linkedKey = useBravaisUiStore(state => state.linkedKey);
    const isFilterOpen = useBravaisUiStore(state => state.filterEditing);
    const isSearchOpen = useBravaisHomeUiStore(state => state.searchOpen);
    const seamInputFor = useCallback((
        target: BravaisLayer,
        live?: { level: BravaisSeamLevel; panelFor: string | null; filterOpen: boolean; searchOpen: boolean },
    ): BravaisSeamTargetInput => {
        const current = live ?? {
            level: useBravaisSeamStore.getState().level,
            panelFor: useBravaisUiStore.getState().panelFor,
            filterOpen: useBravaisUiStore.getState().filterEditing,
            searchOpen: useBravaisHomeUiStore.getState().searchOpen,
        };
        return {
            surface: target.surface,
            level: current.level,
            viewportWidth: frameRef.current.view?.width ?? window.innerWidth,
            formOpen: Boolean(target.seam.collection?.form),
            panelOpen: current.panelFor === target.key && Boolean(target.entries?.hasPanel),
            filterOpen: current.filterOpen,
            searchOpen: current.searchOpen,
            // 海報（歌手頁、歌手的「全部歌曲」、專輯頁）只畫在無限拼貼上：過濾生效（有限拼貼）時 rank 圍著錨點兩邊排，海報會擋住一半。
            poster: (target.surface === 'artist' || Boolean(target.seam.artistSongs) || Boolean(target.seam.album)) && target.mode !== 'finite',
            horizontal: seamHorizontalRef.current,
            homeWide: homeWideSeamRef.current,
        };
    }, [frameRef]);
    const resolvedSeamTarget = layer
        ? resolveSeamTarget({
            ...seamInputFor(layer, { level: seamLevel, panelFor, filterOpen: isFilterOpen && owned, searchOpen: isSearchOpen }),
            // 與 seamInputFor 同一個退路：視口還沒量到時按視窗寬，免得首幀先畫窄縫、量到後再翻成寬版。
            viewportWidth: view?.width ?? window.innerWidth,
            horizontal: seamHorizontal,
            homeWide: homeWideSeam,
        })
        : { width: 0, variant: 'none' as const };
    const seamAxis = resolveSeamAxis(resolvedSeamTarget.variant, seamHorizontal);
    // 交接時縫合上：只把開口目標換成 0，內容不換（縫裡畫的仍是這一層，開口補間讓它隨寬度淡出 / 淡入）。
    const seamTarget = handoff.seamClosed
        ? { width: 0, variant: resolvedSeamTarget.variant, axis: seamAxis }
        : { ...resolvedSeamTarget, axis: seamAxis };
    const openWidthFor = useCallback((target: BravaisLayer) => (
        resolveSeamTarget(seamInputFor(target)).width
    ), [seamInputFor]);
    const posterFor = useCallback((target: BravaisLayer) => (
        resolveSeamTarget(seamInputFor(target)).variant === 'poster'
    ), [seamInputFor]);
    // 這一層的縫開在哪個方向；摺疊時（沒有方向）按設定給恢復後多半會用的方向。
    const axisFor = useCallback((target: BravaisLayer) => {
        const horizontal = seamHorizontalRef.current;
        return resolveSeamAxis(resolveSeamTarget(seamInputFor(target)).variant, horizontal) ?? (horizontal ? 'y' : 'x');
    }, [seamInputFor]);

    // 這一層的縫落定時整層傾斜多少度（與下面交給 useBravaisTilt 的同一張表、同一套條件；排開口時據此離視口邊多留一段）。
    const reducedMotionRef = useRef(reducedMotion);
    reducedMotionRef.current = reducedMotion;
    const collectionTiltRef = useRef(collectionTilt);
    collectionTiltRef.current = collectionTilt;
    const tiltFor = useCallback((target: BravaisLayer) => {
        const resolved = resolveSeamTarget(seamInputFor(target));
        const axis = resolveSeamAxis(resolved.variant, seamHorizontalRef.current);
        return resolveBravaisTiltDeg({
            variant: resolved.variant,
            openWidth: resolved.width,
            targetAxis: axis,
            renderedAxis: axis,
            finite: target.mode === 'finite',
            reducedMotion: reducedMotionRef.current,
            collectionTilt: collectionTiltRef.current,
        });
    }, [seamInputFor]);

    const camera = useBravaisCamera({ frameRef, renderFrame, fieldRef, rootRef, reducedMotion });
    // 牆此刻的顯示（useBravaisDisplay 提交時就寫進它）：形狀從它讀，換形狀的同一次提交裡各處就按新形狀找 slot。
    const displayBridgeRef = useRef<BravaisDisplay | null>(null);
    const getShape = useCallback(() => displayBridgeRef.current?.shape ?? BRAVAIS_BLOCK_SHAPE, []);
    // 縫換完方向時讓換層編排重算有限態的相機範圍（編排的 hook 在下面，經 ref 接上）。
    const refreshFiniteRangeRef = useRef<(() => void) | null>(null);
    const onAxisSettled = useCallback(() => refreshFiniteRangeRef.current?.(), []);
    const seam = useBravaisSeam({
        getShape,
        onAxisSettled,
        frameRef,
        renderFrame,
        layer,
        target: seamTarget,
        viewportWidth: view?.width ?? 0,
        contentRef: seamContentRef,
        reducedMotion,
        reducedTransitions,
        tweenCamera: camera.tweenTo,
        checkCull: camera.checkCull,
        tiltFor,
    });
    const { bottomPx, getBottomInset } = useBravaisPlayerSafeArea();
    // 整層（兩半牆與縫）一起傾斜，傾斜著照樣拖動、滾動（useBravaisTilt）。轉多少按縫裡要畫的內容定（bravaisTilt：歌手 / 專輯
    // 海報、首頁、集合頁各一個角度，見 BRAVAIS_TILT_DEG）。從橫的資訊條換過來時等橫條合上、豎的縫換上來再轉（橫條在場時
    // 幀裡沒有傾斜，提前開始補間會在換方向那一刻跳一下）。縫裡畫著資訊條 / 書脊 / 首頁窄縫時內容隨角度縮排（面板、表單、
    // 搜尋框與海報不縮排）。
    const renderedTiltPage = resolveBravaisTiltPage(seam.rendered.variant);
    useBravaisTilt({
        frameRef,
        renderFrame,
        checkCull: camera.checkCull,
        deg: resolveBravaisTiltDeg({
            variant: seamTarget.variant,
            openWidth: seamTarget.width,
            targetAxis: seamTarget.axis,
            renderedAxis: seam.rendered.axis,
            finite: layer?.mode === 'finite',
            reducedMotion,
            collectionTilt,
        }),
        seamFollowsTilt: renderedTiltPage !== null && renderedTiltPage !== 'poster',
        // 翻牌交接：縫一合上就量磁貼的位置，回正要趕上（useBravaisWallHandoff）。
        quickOut: handoff.seamClosed,
        reducedMotion,
    });

    // 量到視口（或尺寸變了）：寫進幀狀態，相機保持檢視中心不動，重新裁剪；跨過窄屏閾值時縫回到新寬度的預設等級。
    useLayoutEffect(() => {
        if (!view) return;
        frameRef.current.view = view;
        useBravaisSeamStore.getState().syncViewport(view.width);
        camera.moveTo(frameRef.current.center, true);
    }, [camera.moveTo, frameRef, view]);

    // 此刻渲染著的 slot（按顯示的形狀裁剪，見下面 useBravaisDisplay 之後）。
    const slotsRef = useRef<readonly WallSlot[]>([]);

    // 鍵盤焦點換了：把 slot 換成條目 key 交給層描述（集合頁據此寫回瀏覽會話）。
    const onFocusEntry = useCallback((slotKey: string | null) => {
        const current = displayBridgeRef.current;
        const slot = bravaisSlotFromKey(slotKey, current?.shape);
        current?.layer.onFocusEntry?.(slot ? resolveSlotItem(current, slot)?.key ?? null : null);
    }, []);
    const focus = useBravaisFocus({ frameRef, tweenTo: camera.tweenTo, getBottomInset, onFocusEntry, getShape });

    const { display, displayRef, isSettling, refreshFiniteRange } = useBravaisDisplay(layer, {
        frameRef,
        view,
        wallLook,
        slotsRef,
        navigation,
        reducedTransitions,
        openWidthFor,
        posterFor,
        axisFor,
        tiltFor,
        setCameraRange: camera.setRange,
        setAnchor: seam.setAnchor,
        planOpening: seam.planOpening,
        isAnchorOnScreen: seam.isAnchorOnScreen,
        awaitAnchor: seam.awaitAnchor,
        moveTo: camera.moveTo,
        tweenTo: camera.tweenTo,
        collapseFocusCard: focus.collapse,
        getFocusedSlotKey: () => focus.focusedRef.current,
        restoreFocus: key => focus.focusSlot(bravaisSlotFromKey(key, getShape())),
        // 從 Lattice 翻牌交接回來：磁貼由交接翻進來，不再跑整牆入場。
        suppressEntrance: () => resolveBravaisWallHandoffState(useWallHandoffStore.getState().session).role === 'in',
        displayRef: displayBridgeRef,
    });
    refreshFiniteRangeRef.current = refreshFiniteRange;
    const shape = display?.shape ?? BRAVAIS_BLOCK_SHAPE;
    const slots = useMemo<readonly WallSlot[]>(() => (
        camera.bounds ? collectShapeSlots(shape, expandBounds(camera.bounds, BRAVAIS_OVERSCAN), FLIP_MAX_TILES) : []
    ), [camera.bounds, shape]);
    slotsRef.current = slots;
    // B11 transitions.beforePush：宿主壓棧之前，沒經過牆上磁貼的開啟用鍵盤焦點所在的 slot 當起點磁貼。
    const getFocusedSlotKey = useCallback(() => focus.focusedRef.current, [focus.focusedRef]);
    useBravaisBeforePush(displayRef, getFocusedSlotKey);

    const playbackRef = useRef<BravaisStagePlayback>({});
    playbackRef.current = { toggle: onTogglePlayback, enter: onEnterPlaybackView };
    const interactions = useBravaisInteractions({
        displayRef,
        focus,
        slotsRef,
        frameRef,
        tweenTo: camera.tweenTo,
        rootRef,
        fieldRef,
        seamRef,
        seamTabRef: tabRef,
        playbackRef,
        togglesCurrent: Boolean(onTogglePlayback),
        hasEnter: Boolean(onEnterPlaybackView),
    });
    // 交接期間牆不算落定。fb3 的「正在播放那首重新展開」：從 Lattice 回來時在翻完、縫開始張開（opening）那一刻就展開，
    // 與縫張開、窗開啟同時進行（2026-10-10 使用者：先等縫張開再放大，節奏拖沓）；相機讓位按張開後的縫算。
    const settling = isSettling || (handoff.role !== null && !(handoff.role === 'in' && handoff.phase === 'opening'));
    useBravaisPlayingCard({ display, isSettling: settling, focus, frameRef });
    // 透光以牆上此刻顯示的檔位為準（換檔時與翻牌同一次提交）；還沒有顯示時看偏好。
    const seeThrough = (display?.look ?? wallLook.look) !== 'solid';
    // 透出播放頁的地方：透光檔的窗，或「始終透明」的縫（2026-10-09）。實色檔 + 透明縫時根節點同樣不畫牆面、改由塊底板鋪
    // （縫開口下面沒有底板），交接時同樣要先蓋 veil、visualizer 等窗關上才解除安裝。
    const backdropOpen = opensBackdropFor(display?.look ?? wallLook.look, seamLook.seamClear);
    useBravaisWallHandoff({
        session: handoffSession,
        rootRef,
        frameRef,
        display,
        canHandoff: isInteractive && owned && Boolean(display) && Boolean(view),
        seeThrough: backdropOpen,
        reducedMotion,
        reducedTransitions,
        expandedSlotKey: focus.expandedSlotKey,
        focusedRef: focus.focusedRef,
    });
    const plates = useBravaisBlockPlates({
        enabled: backdropOpen,
        slots,
        display,
        expandedSlotKey: focus.expandedSlotKey,
        reflow: focus.reflow,
        anchorX: seam.anchor.x,
        anchorY: seam.anchor.y,
    });
    // 聚焦卡塊內讓位：磁貼外框與透光底板的洞同一幀逐幀寫（2026-10-09 起，不再是 CSS 過渡）。
    const platesRef = useRef(plates);
    platesRef.current = plates;
    useBravaisReflowDriver({ reflow: focus.reflow, enabled: !reducedMotion, fieldRef, platesRef, getShape });

    const active = isInteractive && owned && Boolean(layer?.isInteractive) && handoff.role === null;
    useBravaisKeyboard(active, interactions.handleAction);
    // B7 列表面板：開啟是一次導航（寫 history，麵包屑多「列表」），開啟時等級拉回 full；單擊一行定位到離縫最近的一份並
    // 聚焦（歌曲直接展開聚焦卡），雙擊播放。
    const openList = useCallback(() => {
        const current = displayRef.current?.layer;
        if (!current?.entries?.hasPanel) return;
        if (useBravaisSeamStore.getState().level !== 'full') useBravaisSeamStore.getState().setLevel('full');
        openBravaisPanel(current.key);
    }, [displayRef]);
    // 定位到牆上的一份（列表面板的單擊、「定位正在播放」）：鍵盤焦點落在它上面，相機把它移到螢幕中間（與網格集合頁的定位
    // 一樣）；歌曲還展開聚焦卡，居中的是展開後的卡。
    const showSlot = useCallback((slot: WallSlot) => {
        const current = displayRef.current;
        const isTrack = current ? resolveSlotItem(current, slot)?.kind === 'track' : false;
        focus.focusSlot(slot);
        if (isTrack) focus.expand(slot, { centered: true });
        else focus.reveal(focus.drawnRect(slot), { centered: true });
    }, [displayRef, focus.drawnRect, focus.expand, focus.focusSlot, focus.reveal]);
    const panelActions = useMemo<BravaisPanelActions>(() => ({
        close: closeBravaisPanel,
        fold: () => useBravaisSeamStore.getState().setLevel('hidden'),
        locate: itemKey => {
            const slot = findDisplayItemSlot(displayRef.current, itemKey, seamPointOf(frameRef.current));
            if (slot) showSlot(slot);
        },
        play: itemKey => displayRef.current?.layer.onPlayItem?.(itemKey),
    }), [displayRef, frameRef, showSlot]);
    // 瀏覽器後退 / 前進：面板開合跟著 history 記錄上的標記走。回到首頁（導航棧空了）時面板一定收起。
    useEffect(() => {
        window.addEventListener('popstate', syncPanelWithHistory);
        return () => window.removeEventListener('popstate', syncPanelWithHistory);
    }, []);
    useEffect(() => {
        // 首頁層自己的面板（B9 的目錄樹）不在此列：它跟著首頁層與 history 記錄走。
        const open = useBravaisUiStore.getState().panelFor;
        if (navigation.depth === 0 && open !== null && open !== useBravaisStageStore.getState().home?.layer.key) {
            useBravaisUiStore.setState({ panelFor: null });
        }
    }, [navigation.depth]);
    // 過濾輸入：換了層（push、返回、換頁籤）或 stage 解除安裝時結束（過濾詞留在各層的會話裡）。
    const layerKey = layer?.key ?? null;
    useEffect(() => {
        setBravaisFilterEditing(false);
    }, [layerKey]);
    useEffect(() => () => setBravaisFilterEditing(false), []);
    // B9 全域性搜尋框：摺疊縫、離開首頁層（打開了集合）時關上；stage 解除安裝（離開首頁、換 suite）時也關上。
    useEffect(() => {
        if (seamLevel === 'hidden' || navigation.depth > 0) setBravaisSearchOpen(false);
    }, [navigation.depth, seamLevel]);
    useEffect(() => () => setBravaisSearchOpen(false), []);
    // 過濾輸入位裡按 ↓ / Enter（或命令面板浮層過濾框裡按 ↓）：結束輸入（過濾詞保留，縫縮回原等級），鍵盤焦點交給牆上的
    // 第 1 項（有限拼貼的 rank 0）。
    const { handleAction, focusWall } = interactions;
    useEffect(() => {
        if (!active) return;
        const focusFirst = () => {
            closeCommandFilter();
            setBravaisFilterEditing(false);
            focusWall();
            return handleAction({ type: 'first' }, null);
        };
        useBravaisUiStore.setState({ focusFirst });
        return () => {
            if (useBravaisUiStore.getState().focusFirst === focusFirst) useBravaisUiStore.setState({ focusFirst: null });
        };
    }, [active, focusWall, handleAction]);

    const chromeHandlers = useBravaisChromeActions({
        active,
        displayRef,
        frameRef,
        isCollapsed: seam.isCollapsed,
        reopenHere: seam.reopenHere,
        showSlot,
        openList,
    });
    // 「定位正在播放」問到這一層時回答（集合層；首頁層不被問）。
    useBravaisLocate({ display, active, isSettling: settling, frameRef, showSlot });
    // 工具按鈕上方的定位按鈕：有歌在放時畫；首頁層（定位器不問它）只在這首在牆上時畫。
    const hasSong = usePlaybackStore(state => state.currentSong !== null);
    const locatePageKey = layer?.locate?.pageKey ?? null;
    const isPlayingHere = Boolean(layer?.nowPlayingKey);
    const locateRun = chromeHandlers['locate-playing'].run;
    const locatePlaying = useMemo(() => (
        hasSong && (locatePageKey !== null || isPlayingHere) ? { run: locateRun, isHere: isPlayingHere, pageKey: locatePageKey } : null
    ), [hasSong, isPlayingHere, locatePageKey, locateRun]);

    const setLevel = useCallback((level: BravaisSeamLevel) => useBravaisSeamStore.getState().setLevel(level), []);
    // 邊緣標籤：摺疊時恢復，出屏收起時在這裡裂開。鍵盤啟用（Enter / Space，click 的 detail 為 0）時標籤隨即藏起，
    // 焦點不落空：等縫張開後交進縫裡（落點同 Tab 進縫）。
    const { focusSeamWhenOpen } = interactions;
    const onSeamTab = useCallback((event?: MouseEvent<HTMLButtonElement>) => {
        if (useBravaisSeamStore.getState().level === 'hidden') useBravaisSeamStore.getState().restore();
        else seam.reopenHere();
        if (event?.detail === 0) focusSeamWhenOpen();
    }, [focusSeamWhenOpen, seam.reopenHere]);

    // 左上角返回（bravaisBack）：渲染時判一次（顯不顯示、可訪問名），點選時按最新的層、面板與播放狀態再判一次。
    const hasCurrentSong = usePlaybackStore(selectBravaisHasCurrentSong);
    const backToPlayerRef = useRef(onBackToPlayer);
    backToPlayerRef.current = onBackToPlayer;
    const resolveBackStep = useCallback((target: BravaisLayer | null, openPanel: string | null, songLoaded: boolean): BravaisBackStep | null => {
        const hasPlayer = songLoaded && Boolean(backToPlayerRef.current);
        if (!target) return hasPlayer ? 'player' : null;
        return resolveBravaisBackStep({
            hasPanel: openPanel !== null && openPanel === target.key,
            hasForm: Boolean(target.entries?.hasForm),
            canLeaveLayer: Boolean(target.onDone),
            hasPlayer,
        });
    }, []);
    const runBack = useCallback(() => {
        const current = displayRef.current?.layer ?? null;
        const step = resolveBackStep(current, useBravaisUiStore.getState().panelFor, selectBravaisHasCurrentSong(usePlaybackStore.getState()));
        if (step === 'panel') closeBravaisPanel();
        else if (step === 'form') current?.entries?.cancelForm?.();
        else if (step === 'layer') current?.onDone?.();
        else if (step === 'player') backToPlayerRef.current?.();
    }, [displayRef, resolveBackStep]);
    const backStep = resolveBackStep(display?.layer ?? layer, panelFor, hasCurrentSong);
    const back = useMemo(() => (backStep ? { step: backStep, run: runBack } : null), [backStep, runBack]);

    // 空牆說明（層描述的 wall.hint）：跟著顯示著的那一層走（換頁籤時隨整牆出場 / 入場換），層裡有條目就不畫，交接時藏起；
    // 沒有說明時淡出，淡出途中留著上一條的文字。顯示出來的那一刻按此刻的縫寫一次橫向區間（之後每幀由 renderFrame 寫）。
    const wallHint = display && display.layer.items.length === 0 ? display.layer.wall?.hint ?? null : null;
    const lastWallHintRef = useRef(wallHint);
    if (wallHint) lastWallHintRef.current = wallHint;
    const wallHintShown = wallHint !== null && !handoff.role;
    useLayoutEffect(() => {
        if (wallHintShown) renderFrame();
    }, [renderFrame, wallHintShown]);

    // 點牆面空白處（不是磁貼）收起聚焦卡；拖動後的殘餘點選已被 onClickCapture 吞掉。
    const onFieldClick = useCallback((event: MouseEvent<HTMLDivElement>) => {
        if (event.target instanceof Element && event.target.closest('.bravais-tile')) return;
        focus.collapse();
    }, [focus.collapse]);

    // 資訊條的預設（§5「縫的材質」）：主題紙色以外的預設把材質寫成根節點上的自定義屬性；透明的縫不寫（預設不生效）。
    const seamStyleVars = useMemo(() => (seamLook.seamStyle ? libraryWallSeamStyleVars(seamLook.seamStyle) : null), [seamLook.seamStyle]);
    // 海報與旁邊那面牆共用一套顏色（bravaisPosterPalette）：歌手頁從這位歌手最火的三張專輯封面取；專輯頁從這張專輯的
    // 封面取（專輯裡有帶自己封面的歌時，再補上它們）。
    const posterActive = seamTarget.variant === 'poster';
    const albumPoster = posterActive && Boolean(layer?.seam.album);
    const renderedPosterLayer = seam.rendered.variant === 'poster' ? seam.rendered.layer : null;
    // 同一層換形態（點過濾、開列表面板、表單）時目標先不是海報了，海報還要轉出去半圈：顏色等它換下來再撤，不然轉出的
    // 那一拍回退成預設色（專輯頁是藏青色塊）。
    const paletteLayer = posterActive || (renderedPosterLayer && renderedPosterLayer.key === layer?.key) ? layer : null;
    const posterSources = useMemo(() => posterPaletteSourcesFor(paletteLayer), [paletteLayer]);
    const posterPalette = useBravaisPosterPalette(posterSources, Boolean(paletteLayer));
    // 縫裡此刻畫著的海報可能還是上一層的（換層時縫的內容晚一拍才換，約 0.2s）：它的顏色也留著，不然那一拍裡它讀不到
    // 自己的顏色、回退成預設色，看著像閃了一下。歌手與專輯兩套變數名不同，可以同時在。
    const lingeringPoster = renderedPosterLayer && renderedPosterLayer.key !== layer?.key ? renderedPosterLayer : null;
    const lingeringSources = useMemo(() => posterPaletteSourcesFor(lingeringPoster), [lingeringPoster]);
    const lingeringPalette = useBravaisPosterPalette(lingeringSources, Boolean(lingeringPoster));
    const posterVars = useMemo(() => {
        const varsFor = (target: BravaisLayer | null, palette: typeof posterPalette) => {
            if (!target) return {};
            return target.seam.album ? albumPaletteVars(palette?.album ?? null) : posterPaletteVars(palette?.artist ?? null);
        };
        return { ...varsFor(lingeringPoster, lingeringPalette), ...varsFor(paletteLayer, posterPalette) };
    }, [lingeringPalette, lingeringPoster, paletteLayer, posterPalette]);

    const rootClassName = [
        'lattice-root',
        'bravais-root',
        isDaylight ? 'is-daylight' : '',
        vignette ? 'has-vignette' : '',
        lightsOn ? '' : 'is-lights-out',
        tintEnabled ? 'has-poster-tint' : '',
        tintCustom ? 'uses-custom-poster-tint' : '',
        // 「只顯示正在播放的序號」（#930）：歌曲序號（.is-index）只留正在播放那張，wall.css。
        badgeCurrentOnly ? 'has-badge-current-only' : '',
        stackEdges ? 'has-stack-edges' : '',
        layer?.wall?.loading ? 'is-loading' : '',
        seeThrough ? 'is-see-through' : '',
        backdropOpen ? 'is-backdrop-open' : '',
        seamLook.seamClear ? 'has-clear-seam' : '',
        seamLook.backdropBlur ? 'has-backdrop-blur' : '',
        seeThrough && BRAVAIS_SEAM_ACRYLIC_BLUR ? 'has-seam-blur' : '',
        display?.layer.seam.home?.manage ? 'is-managing-hidden' : '',
        display?.layer.home?.batch ? 'is-batch' : '',
        // 歌手海報在場：牆上的磁貼改成海報的樣子（間隔拉開、封面保持正方形，bravaisPoster.css）。
        posterActive && !albumPoster ? 'has-poster-wall' : '',
        // 專輯海報在場：牆上的曲目畫成這張封面的拼貼或碎片（bravaisAlbumPoster.css）。
        albumPoster ? 'has-album-wall' : '',
    ].filter(Boolean).join(' ');

    return (
        <section
            ref={rootRef}
            className={rootClassName}
            style={{
                '--lattice-poster-tint-color': tintColor,
                '--lattice-poster-tint-intensity': tintIntensity,
                '--bravais-focus-reveal-delay': `${WALL_REFLOW_CONTROLS_REVEAL.delayMs}ms`,
                '--bravais-focus-reveal-duration': `${WALL_REFLOW_CONTROLS_REVEAL.durationMs}ms`,
                '--bravais-focus-reveal-rise': `${WALL_REFLOW_CONTROLS_REVEAL.risePx}px`,
                ...seamStyleVars,
                ...posterVars,
            } as CSSProperties}
            data-library-stage="bravais"
            data-bravais-layer={display?.layer.key}
            data-bravais-active={active || undefined}
            // 縫在軌道里自己寫回了 pointer-events: auto（軌道不擋點選），宿主藏起首頁、翻牌交接時祖先給的 none 傳不到它，
            // 由這裡補上（bravais.css 的 .bravais-seam-track）。
            data-bravais-seam-pointer={isInteractive && handoff.role === null ? undefined : 'off'}
            data-bravais-settling={settling || undefined}
            data-wall-handoff={handoff.role ?? undefined}
            data-wall-handoff-phase={handoff.phase ?? undefined}
            data-wall-handoff-mode={handoff.mode ?? undefined}
            data-wall-handoff-hold={handoff.hold || undefined}
            data-wall-handoff-overlays={handoff.overlaysOff ? 'off' : undefined}
            data-wall-handoff-veil={backdropOpen && handoff.veilOn ? 'on' : undefined}
            data-bravais-shift={display?.shift?.kind}
            data-bravais-shift-seq={display?.shift?.seq}
            data-bravais-look={display?.look ?? wallLook.look}
            data-bravais-seam-style={seamLook.seamStyle ?? 'clear'}
            data-bravais-seam-axis={seam.rendered.axis ?? undefined}
            aria-label={t('libraryBravais.wallLabel')}
        >
            {/* 交接時關窗：透光檔牆面之下的一層實色（與實色檔的牆面同一份底色與光暈），開 / 關各淡 0.2s。 */}
            {backdropOpen && <div className="bravais-handoff-veil" data-veil={handoff.veilOn ? 'on' : 'off'} aria-hidden="true" />}
            <div
                ref={fieldRef}
                className="lattice-field bravais-field"
                tabIndex={-1}
                onPointerDown={camera.pointer.onPointerDown}
                onPointerMove={camera.pointer.onPointerMove}
                onPointerUp={camera.pointer.onPointerUp}
                onPointerCancel={camera.pointer.onPointerCancel}
                onLostPointerCapture={event => {
                    if (event.target === event.currentTarget) camera.pointer.onPointerCancel(event);
                }}
                onClickCapture={camera.pointer.onClickCapture}
                onClick={onFieldClick}
            >
                <BravaisWall
                    slots={view ? slots : []}
                    display={display}
                    anchorX={seam.anchor.x}
                    anchorY={seam.anchor.y}
                    reflow={focus.reflow}
                    expandedSlotKey={focus.expandedSlotKey}
                    focusedSlotKey={focus.focusedSlotKey}
                    linkedKey={panelFor !== null && panelFor === display?.layer.key ? linkedKey : null}
                    pixelScale={(view?.scale ?? 1) * devicePixelRatio}
                    reducedMotion={reducedTransitions}
                    didDragRef={camera.pointer.didDragRef}
                    handlers={interactions.handlers}
                    leftRef={leftRef}
                    rightRef={rightRef}
                    plates={plates}
                />
                <BravaisWallHint ref={hintRef} hint={wallHint ?? lastWallHintRef.current} shown={wallHintShown} />
            </div>
            <BravaisSeam
                seamRef={seamRef}
                trackRef={seamTrackRef}
                contentRef={seamContentRef}
                tabRef={tabRef}
                variant={seam.rendered.variant}
                axis={seam.rendered.axis}
                leaving={seam.leaving}
                contentWidth={seam.rendered.width}
                layer={seam.rendered.layer}
                currentLayer={layer}
                level={seam.level}
                navigation={navigation}
                bottomPx={bottomPx}
                setLevel={setLevel}
                onTab={onSeamTab}
                openList={openList}
                panel={panelActions}
                openShortcut={interactions.openShortcut}
            />
            <BravaisStageChrome
                isDaylight={isDaylight}
                toolsClaimed={(isInteractive && owned) || handoff.role === 'out'}
                back={back}
                locatePlaying={locatePlaying}
                onOpenLattice={onOpenLattice}
            />
        </section>
    );
};

export default BravaisStage;
