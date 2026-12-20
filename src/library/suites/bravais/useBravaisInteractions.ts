import { useCallback, useMemo, useRef, type MutableRefObject, type RefObject } from 'react';
import type { WallViewCenter } from '../../../components/wall/wallView';
import type { WallDirection } from '../../../components/wall/wallNavigation';
import type { WallSlot } from '../../../components/wall/wallSlots';
import { BRAVAIS_BLOCK_SHAPE, shapeSlotFromKey, type BravaisWallShape } from './bravaisWallShape';
import { findNearestSlot, resolveSlotFace, resolveSlotItem, type BravaisDisplay } from './bravaisDisplay';
import { findDisplayItemSlot } from './bravaisItemSlots';
import type { BravaisHomeShortcut } from './bravaisHomeModels';
import { resolveEscapeStep, type BravaisKeyAction } from './bravaisKeyboardModel';
import type { BravaisHomeKeyAction } from './bravaisHomeKeys';
import { findAdjacentSlot } from './bravaisNavigation';
import { setBravaisPendingOrigin } from './bravaisStageStore';
import { armBravaisPlayingCard } from './bravaisPlayingCard';
import { closeBravaisPanel } from './bravaisPanelHistory';
import { setBravaisWallHoverKey, useBravaisUiStore } from './bravaisUiStore';
import { setBravaisSearchOpen } from './bravaisHomeUiStore';
import { useBravaisSeamStore } from './bravaisSeamLevel';
import { canTakeSeamFocus, resolveSeamEntry, resolveSeamStep } from './bravaisSeamFocus';
import { BRAVAIS_SEAM_FLIP_ATTRIBUTE } from './bravaisSeamMotion';
import type { BravaisTileHandlers } from './BravaisTile';
import type { BravaisFrameState } from './useBravaisFrame';
import { filterOnScreenSlots, getVisibleWorldBounds } from './useBravaisCamera';
import type { useBravaisFocus } from './useBravaisFocus';
import { seamPointOf } from './bravaisAnchor';
import { selectDisplayPlayerState, usePlaybackStore } from '../../../stores/usePlaybackStore';
import { PlayerState } from '../../../types';

// src/library/suites/bravais/useBravaisInteractions.ts
// 點選與按鍵 → 動作：點歌曲磁貼就地展開聚焦卡（不播放），點歌單 / 專輯卡 push 下一層（先把被點的 slot 記成新層的
// 起點）；雙擊歌曲磁貼直接播放（#834）；聚焦卡上的「立即播放」「加入佇列」、歌手 / 專輯連結；方向鍵空間導航、Enter / Shift+Enter / Alt+Enter、
// Esc 階梯、Home、PgUp / PgDn、Tab 在牆與縫之間。動作一律經層描述的回撥交給 surface，stage 不碰資料。
// B9 首頁：批次模式（目錄樹面板開著）裡點卡片 / Enter 只切換選中、絕不進入資料夾（拖動後的殘餘點選在磁貼裡已吞掉）；
// 私人 FM 卡直接播放、不記起點；歌單類卡片的眼睛按鈕；F6 切頁籤與批次按鍵（bravaisHomeKeys）；Esc 階梯的「檢視」一級
// 退出管理隱藏。
// Tab（使用者實測：原先進縫後按 DOM 順序一格格走、縫摺疊時把焦點交給瀏覽器，焦點框跳到牆上的按鈕或頁面別處）：Tab / Shift+Tab
// 只在牆與縫兩站之間切換——牆上（含牆上的按鈕、左上角返回）或沒有焦點時進縫（bravaisSeamFocus 的落點），縫裡（含過濾位等
// 輸入框、縫的邊緣標籤）時回牆（上次的焦點磁貼，沒有就是有限拼貼的 rank 0 / 無限牆上離縫最近的一張）；縫裡的控制元件之間用方向鍵走。
// 鍵盤在邊緣標籤上按 Enter 恢復縫後，等縫張開再把焦點交進縫裡（focusSeamWhenOpen，落點同 Tab 進縫），不落空到 body。
// fb3：聚焦卡的「立即播放」（點按鈕或展開後再按 Enter）在正在播放的那首上是暫停 / 繼續（宿主的播放開關）；其餘的照舊
// 交給 surface 播放，並記下「回來時展開這一項」（bravaisPlayingCard）。「進入」按鈕按設定進入播放檢視。
// fb2：點窗（結構窗、透明檔有限牆的空 slot）什麼都不做：不收起聚焦卡、不動鍵盤焦點、不翻牌、不動相機。只有實色空畫框
// （實色檔或無限牆的空畫框）與磁貼之間的牆面算「空白牆面」，點它收起聚焦卡。

type BravaisFocus = ReturnType<typeof useBravaisFocus>;

/** fb3：宿主經 stage 契約交來的播放開關與「進入播放檢視」（最新值放 ref 裡，磁貼的 handlers 才能保持同一個物件）。 */
export type BravaisStagePlayback = {
    toggle?: () => void;
    enter?: () => void;
};

/** 牆上的按鍵動作：通用的（bravaisKeyboardModel）與首頁的（bravaisHomeKeys）。 */
export type BravaisWallKeyAction = BravaisKeyAction | BravaisHomeKeyAction;

/** slot key → slot，按牆此刻的形狀（bravaisWallShape）。 */
export const bravaisSlotFromKey = (key: string | null, shape: BravaisWallShape = BRAVAIS_BLOCK_SHAPE): WallSlot | null => (
    shapeSlotFromKey(shape, key)
);

const NO_MENU: readonly never[] = [];

const isControlTarget = (target: EventTarget | null) => (
    target instanceof Element && Boolean(target.closest('button, a[href], input, select, textarea'))
);

export const useBravaisInteractions = ({
    displayRef,
    focus,
    slotsRef,
    frameRef,
    tweenTo,
    rootRef,
    fieldRef,
    seamRef,
    seamTabRef,
    playbackRef,
    togglesCurrent,
    hasEnter,
}: {
    displayRef: MutableRefObject<BravaisDisplay | null>;
    focus: BravaisFocus;
    slotsRef: MutableRefObject<readonly WallSlot[]>;
    frameRef: MutableRefObject<BravaisFrameState>;
    tweenTo: (center: WallViewCenter) => void;
    rootRef: RefObject<HTMLElement | null>;
    fieldRef: RefObject<HTMLDivElement | null>;
    seamRef: RefObject<HTMLDivElement | null>;
    /** 縫的邊緣標籤（摺疊 / 出屏收起時點它恢復）：不在 seamRef 裡，但算縫的一部分。 */
    seamTabRef: RefObject<HTMLButtonElement | null>;
    playbackRef: MutableRefObject<BravaisStagePlayback>;
    /** 宿主給了播放開關（正在播放的那首上，play 改為暫停 / 繼續）。 */
    togglesCurrent: boolean;
    /** 宿主給了「進入播放檢視」。 */
    hasEnter: boolean;
}) => {
    // 只取 focus 裡身份穩定的成員：磁貼的 handlers 要跨渲染保持同一個物件，否則每張磁貼的 memo 都會失效。
    const { focusSlot, expand, collapse, expandedRef, focusedRef, drawnRect } = focus;
    const itemAt = useCallback((slotKey: string | null) => {
        const slot = bravaisSlotFromKey(slotKey, displayRef.current?.shape);
        return slot ? resolveSlotItem(displayRef.current, slot) : null;
    }, [displayRef]);

    /** 從一張磁貼開啟下一層：先記下起點（新層到達時它原地成為第 1 項）。 */
    const openFrom = useCallback((slotKey: string, open: () => void) => {
        const layer = displayRef.current?.layer;
        if (!layer) return;
        setBravaisPendingOrigin({ fromLayerKey: layer.key, slotKey });
        open();
    }, [displayRef]);

    const handlers = useMemo<BravaisTileHandlers>(() => ({
        activate: slotKey => {
            const slot = bravaisSlotFromKey(slotKey, displayRef.current?.shape);
            const item = itemAt(slotKey);
            const layer = displayRef.current?.layer;
            if (!slot || !item || !layer) {
                // 窗不是牆面：點它沒有反應（聚焦卡仍展開）。
                if (slot && resolveSlotFace(displayRef.current, slot).kind === 'window') return;
                collapse();
                return;
            }
            focusSlot(slot);
            // B9 批次模式：點卡片只切換選中，絕不進入資料夾（GridMap onSelect 裡批次模式的提前 return）。
            const batch = layer.home?.batch;
            if (batch) {
                batch.toggle(item.key);
                return;
            }
            // 刪除模式：點磁貼只把鍵盤焦點放上去，不展開聚焦卡（移出用 X 或 Delete，雙擊照常播放）。
            if (item.removable) {
                collapse();
                return;
            }
            if (item.kind === 'track') {
                if (expandedRef.current !== slotKey) expand(slot);
                return;
            }
            collapse();
            if (!layer.onOpenItem) return;
            // 私人 FM：直接播放、不進新層，不記起點（否則下一次換頁籤會把它當起點）。
            if (item.direct) layer.onOpenItem(item.key);
            else openFrom(slotKey, () => layer.onOpenItem!(item.key));
        },
        removeItem: slotKey => {
            const item = itemAt(slotKey);
            const layer = displayRef.current?.layer;
            const deleteMode = layer?.entries?.deleteMode;
            if (!item?.removable || !layer || !deleteMode) return;
            // 移出的兩段翻牌從這張開始（與聚焦卡「⋯ → 移出」同一條路徑）。
            useBravaisUiStore.setState({ removalOrigin: { layerKey: layer.key, slotKey } });
            collapse();
            deleteMode.remove(item.key);
        },
        toggleHidden: slotKey => {
            const item = itemAt(slotKey);
            if (item?.hideable) displayRef.current?.layer.home?.onToggleHidden?.(item.key);
        },
        play: slotKey => {
            const item = itemAt(slotKey);
            const layer = displayRef.current?.layer;
            if (!item || !layer) return;
            const toggle = playbackRef.current.toggle;
            if (toggle && layer.nowPlayingKey === item.key) {
                toggle();
                return;
            }
            armBravaisPlayingCard(layer.key, item.key);
            layer.onPlayItem?.(item.key);
        },
        // #834 雙擊歌曲磁貼直接播放。與聚焦卡的播放鍵不同，雙擊正在播放的那首不會把它暫停：只在它停著時繼續。
        // 批次模式裡雙擊仍只是兩下切換選中；放不了的歌（播放鍵是灰的）不播。
        playFromWall: slotKey => {
            const item = itemAt(slotKey);
            const layer = displayRef.current?.layer;
            if (!item || !layer || item.kind !== 'track' || layer.home?.batch) return;
            const toggle = playbackRef.current.toggle;
            if (toggle && layer.nowPlayingKey === item.key) {
                if (selectDisplayPlayerState(usePlaybackStore.getState()) !== PlayerState.PLAYING) toggle();
                return;
            }
            if (item.unavailable) return;
            armBravaisPlayingCard(layer.key, item.key);
            layer.onPlayItem?.(item.key);
        },
        togglesCurrent,
        enterPlayback: hasEnter ? () => playbackRef.current.enter?.() : undefined,
        enqueue: slotKey => {
            const item = itemAt(slotKey);
            if (item) displayRef.current?.layer.onEnqueueItem?.(item.key);
        },
        canCollect: itemKey => Boolean(displayRef.current?.layer.canCollectItem?.(itemKey)),
        collect: slotKey => {
            const item = itemAt(slotKey);
            if (item) displayRef.current?.layer.onCollectItem?.(item.key);
        },
        canSaveToPlaylist: itemKey => Boolean(displayRef.current?.layer.canSaveItemToPlaylist?.(itemKey)),
        saveToPlaylist: slotKey => {
            const item = itemAt(slotKey);
            if (item) displayRef.current?.layer.onSaveItemToPlaylist?.(item.key);
        },
        canOpenAlbum: itemKey => Boolean(displayRef.current?.layer.canOpenAlbum?.(itemKey)),
        openAlbum: slotKey => {
            const item = itemAt(slotKey);
            const layer = displayRef.current?.layer;
            if (item && layer?.onOpenAlbum && layer.canOpenAlbum?.(item.key)) openFrom(slotKey, () => layer.onOpenAlbum!(item.key));
        },
        canOpenArtist: (itemKey, index) => Boolean(displayRef.current?.layer.canOpenArtist?.(itemKey, index)),
        openArtist: (slotKey, index) => {
            const item = itemAt(slotKey);
            const layer = displayRef.current?.layer;
            if (item && layer?.onOpenArtist && layer.canOpenArtist?.(item.key, index)) {
                openFrom(slotKey, () => layer.onOpenArtist!(item.key, index));
            }
        },
        // B7：聚焦卡「⋯」。移出歌單先記下這張的 slot（兩段翻牌從它開始）、收起聚焦卡，再交給 surface。
        menuFor: itemKey => displayRef.current?.layer.entries?.menuFor?.(itemKey) ?? NO_MENU,
        runMenu: (slotKey, actionId) => {
            const item = itemAt(slotKey);
            const layer = displayRef.current?.layer;
            if (!item || !layer?.entries?.onMenuAction) return;
            if (actionId === 'remove-entry') {
                useBravaisUiStore.setState({ removalOrigin: { layerKey: layer.key, slotKey } });
                collapse();
            }
            layer.entries.onMenuAction(item.key, actionId);
        },
        // 懸停磁貼：列表面板開著時高亮並滾到對應的行（列表 ↔ 牆聯動）。
        hover: slotKey => {
            const layer = displayRef.current?.layer;
            if (!layer || useBravaisUiStore.getState().panelFor !== layer.key) return;
            setBravaisWallHoverKey(slotKey ? itemAt(slotKey)?.key ?? null : null);
        },
    }), [collapse, displayRef, expand, expandedRef, focusSlot, hasEnter, itemAt, openFrom, playbackRef, togglesCurrent]);

    const hasContent = useCallback((slot: WallSlot) => resolveSlotItem(displayRef.current, slot) !== null, [displayRef]);

    /** 第一次按方向鍵：落在屏內離縫最近的有內容磁貼。 */
    const seedSlot = useCallback(() => {
        // 按傾斜後的可見範圍找（縫在遠處時傾斜的視口整塊偏開）。
        if (!frameRef.current.view) return null;
        return findNearestSlot(filterOnScreenSlots(frameRef.current, slotsRef.current), seamPointOf(frameRef.current), hasContent);
    }, [frameRef, hasContent, slotsRef]);

    const focusWall = useCallback(() => fieldRef.current?.focus({ preventScroll: true }), [fieldRef]);

    /** 上次離開縫時焦點停在的控制元件（Tab 回縫時還給它）。 */
    const lastSeamFocusRef = useRef<Element | null>(null);
    const isInSeam = useCallback((target: EventTarget | null) => (
        target instanceof Node && (Boolean(seamRef.current?.contains(target)) || target === seamTabRef.current)
    ), [seamRef, seamTabRef]);

    /** 回牆：上次的焦點磁貼；沒有就是有限拼貼的 rank 0，無限牆上離縫最近的一張（不為它挪遠相機）。 */
    const returnToWall = useCallback(() => {
        focusWall();
        const display = displayRef.current;
        const current = bravaisSlotFromKey(focusedRef.current, displayRef.current?.shape);
        if (current && hasContent(current)) {
            focusSlot(current, { reveal: true });
            return;
        }
        const first = display?.finite && display.layer.items.length > 0 ? display.finite.order[0] ?? null : null;
        const target = first ?? seedSlot();
        if (target) focusSlot(target, { reveal: true });
    }, [displayRef, focusSlot, focusWall, focusedRef, hasContent, seedSlot]);

    // 兩站切換。焦點在 stage 之外的別處（標題欄、右下角工具按鈕、播放條……）時不接管，那裡的 Tab 歸瀏覽器。
    const handleTab = useCallback((target: EventTarget | null) => {
        const root = rootRef.current;
        const inStage = target instanceof Node && Boolean(root?.contains(target));
        const unfocused = target === null || target === document.body || target === document.documentElement;
        if (!inStage && !unfocused) return false;
        // 焦點還掛在縫裡一個已經藏起來的元素上（邊緣標籤點完就藏、翻走的半圈）：當作沒有焦點，進縫。
        if (isInSeam(target) && canTakeSeamFocus(target as Element)) {
            if (target instanceof Element && seamRef.current?.contains(target)) lastSeamFocusRef.current = target;
            returnToWall();
            return true;
        }
        const entry = resolveSeamEntry(seamRef.current, lastSeamFocusRef.current);
        const seamTab = seamTabRef.current;
        if (entry) entry.focus({ preventScroll: true });
        // 縫摺疊 / 出屏收起：落在邊緣標籤上（Enter 恢復縫）。
        else if (seamTab && canTakeSeamFocus(seamTab)) seamTab.focus({ preventScroll: true });
        // 縫合著（交接、翻轉途中）：留在牆上，不讓瀏覽器把焦點交給牆上的按鈕或頁面別處。
        else if (!inStage) focusWall();
        return true;
    }, [focusWall, isInSeam, returnToWall, rootRef, seamRef, seamTabRef]);

    /**
     * 鍵盤在縫的邊緣標籤上按 Enter 恢復縫之後：等縫張開（開口補間放完、內容不透明、沒有在翻）再把焦點交進縫裡，落點與
     * Tab 進縫相同。等待中焦點被放到了別處（不是 body、也不是那顆標籤）就作罷；最多等 2 秒。
     */
    const focusSeamWhenOpen = useCallback(() => {
        const startedAt = performance.now();
        const step = () => {
            const active = document.activeElement;
            if (active && active !== document.body && active !== seamTabRef.current) return;
            const seam = seamRef.current;
            if (!seam?.isConnected || performance.now() - startedAt > 2000) return;
            const content = seam.querySelector<HTMLElement>('.bravais-seam-content');
            const open = content !== null && Number(content.style.opacity || '1') >= 1
                && !seam.querySelector(`[${BRAVAIS_SEAM_FLIP_ATTRIBUTE}]`);
            const entry = open ? resolveSeamEntry(seam, lastSeamFocusRef.current) : null;
            if (entry) entry.focus({ preventScroll: true });
            else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    }, [seamRef, seamTabRef]);

    /** 縫裡的方向鍵：在控制元件之間走（文本輸入與 select 裡的方向鍵歸它們自己，到不了這裡）。 */
    const moveInSeam = useCallback((target: EventTarget | null, direction: WallDirection) => {
        const next = resolveSeamStep(seamRef.current, target instanceof Element ? target : null, direction);
        next?.focus({ preventScroll: true });
        return true;
    }, [seamRef]);

    const handleAction = useCallback((action: BravaisWallKeyAction, target: EventTarget | null): boolean => {
        const display = displayRef.current;
        const layer = display?.layer;
        if (!layer) return false;
        // Tab / Shift+Tab 都是「換到另一站」（只有兩站，反向也是同一個去處）。
        if (action.type === 'tab') return handleTab(target);
        if (action.type === 'escape') {
            const step = resolveEscapeStep({
                hasForm: Boolean(layer.entries?.hasForm),
                hasFocusCard: expandedRef.current !== null,
                hasKeyboardFocus: focusedRef.current !== null,
                hasDeleteMode: Boolean(layer.entries?.deleteMode),
                hasPanel: useBravaisUiStore.getState().panelFor === layer.key,
                hasViewMode: Boolean(layer.entries?.hasViewMode),
                hasQuery: Boolean(layer.entries?.hasQuery),
                canGoBack: Boolean(layer.onBack),
            });
            if (step === 'form') layer.entries?.cancelForm?.();
            else if (step === 'focus-card') collapse();
            else if (step === 'keyboard-focus') focusSlot(null);
            else if (step === 'delete-mode') layer.entries?.deleteMode?.exit();
            else if (step === 'panel') closeBravaisPanel();
            else if (step === 'view') layer.entries?.exitViewMode?.();
            else if (step === 'query') layer.entries?.clearQuery?.();
            else if (step === 'back') layer.onBack!();
            return step !== null;
        }
        // B9 首頁：F6 切頁籤；批次模式的 Ctrl+A / Ctrl+Enter / Delete（不在首頁、不在批次模式時不接，按鍵照常放行）。
        if (action.type === 'cycle-tab') return layer.home?.cycleTab?.(action.delta) ?? false;
        if (action.type === 'open-search') {
            // 目錄樹面板開著（批次模式）時 `/` 是過濾字元（命令面板經 ownInput 交給縫裡的輸入位），不開搜尋。
            if (!layer.seam.home || useBravaisUiStore.getState().panelFor === layer.key) return false;
            if (useBravaisSeamStore.getState().level === 'hidden') useBravaisSeamStore.getState().restore();
            setBravaisSearchOpen(true);
            return true;
        }
        const batch = layer.home?.batch;
        // 刪除模式：Delete 移出鍵盤焦點所在的那首（焦點留在原 slot，後面的歌依次前移，於是落到下一首）。
        if (action.type === 'batch-remove' && !batch && layer.entries?.deleteMode) {
            if (isControlTarget(target) || isInSeam(target)) return false;
            const focusedKey = focusedRef.current;
            if (!focusedKey || !itemAt(focusedKey)?.removable) return false;
            handlers.removeItem(focusedKey);
            return true;
        }
        if (action.type === 'batch-select-all' || action.type === 'batch-play' || action.type === 'batch-remove') {
            if (!batch) return false;
            if (action.type === 'batch-select-all') batch.selectAll();
            else if (action.type === 'batch-play') batch.play(action.enqueue);
            else batch.requestRemove();
            return true;
        }
        if (action.type === 'move' && isInSeam(target)) return moveInSeam(target, action.direction);
        // 縫裡的按鈕、頁面上別的控制元件保留自己的按鍵（Enter 啟用按鈕）。
        if (isControlTarget(target)) return false;
        const focusedKey = focusedRef.current;
        const focused = bravaisSlotFromKey(focusedKey, display.shape);
        if (action.type === 'batch-toggle') {
            // Insert：切換焦點那張的選中，焦點往下走一格（TUI 目錄頁的「切換並下移」）。
            const current = focused ? itemAt(focused.key) : null;
            if (!batch || !focused || !current) return false;
            batch.toggle(current.key);
            const next = findAdjacentSlot(focused, 'down', { drawn: drawnRect, hasContent, shape: display.shape });
            if (next) focusSlot(next, { reveal: true });
            return true;
        }
        switch (action.type) {
            case 'move': {
                const next = focused && hasContent(focused)
                    ? findAdjacentSlot(focused, action.direction, { drawn: drawnRect, hasContent, shape: display.shape })
                    : seedSlot();
                if (!next) return false;
                focusWall();
                focusSlot(next, { reveal: true });
                return true;
            }
            case 'first': {
                // 有限拼貼（過濾中）：rank 0；無限拼貼：起點磁貼（第 1 項）。
                const start = display.finite
                    ? (display.layer.items.length > 0 ? display.finite.order[0] ?? null : null)
                    : bravaisSlotFromKey(display.startSlotKey, display.shape) ?? seedSlot();
                if (!start) return false;
                focusWall();
                focusSlot(start, { reveal: true });
                return true;
            }
            case 'last': {
                // 只有有限拼貼有「最後一項」。
                const last = display.finite ? display.finite.order[display.layer.items.length - 1] ?? null : null;
                if (!last) return false;
                focusWall();
                focusSlot(last, { reveal: true });
                return true;
            }
            case 'page': {
                const { view, center } = frameRef.current;
                if (!view) return false;
                tweenTo({ x: center.x, y: center.y + action.direction * view.height * 0.85 / view.scale });
                return true;
            }
            default: break;
        }
        const item = focusedKey ? itemAt(focusedKey) : null;
        if (!focused || !item) return false;
        if (action.type === 'enter') {
            // 刪除模式裡不展開聚焦卡（與點磁貼一樣）：Enter 不做事，移出用 Delete。
            if (item.removable) return true;
            if (item.kind !== 'track') handlers.activate(focused.key);
            else if (expandedRef.current === focused.key) handlers.play(focused.key);
            else expand(focused);
            return true;
        }
        if (item.kind !== 'track') return false;
        if (action.type === 'enqueue') handlers.enqueue(focused.key);
        else if (action.type === 'open-album') handlers.openAlbum(focused.key);
        else if (action.type === 'open-artist') handlers.openArtist(focused.key, 0);
        return true;
    }, [collapse, displayRef, drawnRect, expand, expandedRef, focusSlot, focusWall, focusedRef, frameRef, handleTab, handlers, hasContent, isInSeam, itemAt, moveInSeam, seedSlot, tweenTo]);

    /**
     * 縫裡的直達入口（特殊集合）：與點牆上那張卡同一條開啟路徑。先在牆上找這一項此刻屏內離縫最近的一份，找得到就把它記成
     * 起點磁貼、走層描述的 onOpenItem（與點它一樣）；找不到（別的 section、被過濾掉、在屏外）就不經牆開啟，並明確記下
     * 「這次沒有起點」：新層不沿用它自己佈局記憶裡的起點（上次 Esc 離開時留下的），也不拿鍵盤焦點那張補，以縫為中心排序。
     * 私人 FM 直接播放，不記起點。聚焦卡先收起（與點非歌曲磁貼一樣）。
     */
    const openShortcut = useCallback((shortcut: BravaisHomeShortcut) => {
        const display = displayRef.current;
        const layer = display?.layer;
        if (!layer) {
            shortcut.open();
            return;
        }
        collapse();
        if (shortcut.direct) {
            shortcut.open();
            return;
        }
        const slot = findDisplayItemSlot(display, shortcut.itemKey, seamPointOf(frameRef.current));
        const visible = getVisibleWorldBounds(frameRef.current, undefined, { seam: false });
        const onScreen = slot && visible
            && slot.centerX >= visible.left && slot.centerX <= visible.right
            && slot.centerY >= visible.top && slot.centerY <= visible.bottom;
        if (slot && onScreen && layer.onOpenItem && resolveSlotItem(display, slot)?.key === shortcut.itemKey) {
            openFrom(slot.key, () => layer.onOpenItem!(shortcut.itemKey));
            return;
        }
        setBravaisPendingOrigin({ fromLayerKey: layer.key, slotKey: null });
        shortcut.open();
    }, [collapse, displayRef, frameRef, openFrom]);

    return { handlers, handleAction, itemAt, seedSlot, focusWall, focusSeamWhenOpen, openShortcut };
};
