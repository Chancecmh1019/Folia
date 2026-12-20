import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from 'react';
import { planFlip, type FlipOrigin } from '../../../components/wall/flipPlan';
import type { WallView, WallViewCenter } from '../../../components/wall/wallView';
import type { WallSlot } from '../../../components/wall/wallSlots';
import type { WallCameraRange } from '../../../components/wall/finiteWall';
import type { SeamAxis } from '../../../components/wall/seamPlan';
import type { LibraryNavigationContext } from '../../core/suite/suite.contract';
import { BRAVAIS_METRICS, BRAVAIS_REDUCED_FADE_MS } from './bravaisConstants';
import {
    isGrownExploreShape,
    moveStartSlotKey,
    nearestShapeBoundaryX,
    nearestShapeBoundaryY,
    resolveLayerShape,
    resolveShiftStart,
    shapeSlotFromKey,
    splitGrownSlots,
    type BravaisWallShape,
} from './bravaisWallShape';
import {
    createBravaisDisplay,
    diffDisplays,
    findNearestSlot,
    isDisplayedWallLook,
    pointOrigin,
    resolveSlotFaceKey,
    toFlipSteps,
    toWaveSteps,
    type BravaisDisplay,
    type BravaisEntrance,
    type BravaisFlipStep,
} from './bravaisDisplay';
import { decideDataUpdate } from './bravaisDisplayUpdate';
import { canReuseFinitePlan, planBravaisFinite, resolveFiniteCameraRange, type BravaisFiniteState } from './bravaisFiniteWall';
import { findDisplayItemSlot } from './bravaisItemSlots';
import type { BravaisLayer } from './bravaisLayer';
import { fitBravaisLayoutToShape, readBravaisLayout, writeBravaisLayout } from './bravaisLayoutMemory';
import { resolveReservedPerBlock, type BravaisWallLook } from './bravaisLook';
import { releasePanelOnLayerChange } from './bravaisPanelHistory';
import { maskRemovedEntries } from './bravaisRemoval';
import { takeBravaisPendingOrigin } from './bravaisStageStore';
import { takeBravaisRemovalOrigin } from './bravaisUiStore';
import type { BravaisFrameState } from './useBravaisFrame';
import type { BravaisOpeningPlan } from './useBravaisSeam';
import { anchorAxis, anchorOf, columnAnchor, rowAnchor, seamPointOf, type BravaisAnchor } from './bravaisAnchor';
import { getFlipRanges } from './useBravaisCamera';
import { planWallWave, WALL_WAVE_EXIT_TOTAL_MS, WALL_WAVE_IN_MS, WALL_WAVE_MAX_DELAY_MS } from './bravaisWallWave';
import { isSourceOrigin, layerMatchesNavigation, resolveShiftKind, type BravaisShiftKind } from './bravaisShift';

// src/library/suites/bravais/useBravaisDisplay.ts
// 換層的編排（設計稿 §7 轉場語法）：store 給出的當前層一變，就決定這是 push / back / 原地替換（首頁換頁籤）還是同一層
// 的資料更新，算出新層的起點 slot、縫錨點與相機去處，對已渲染的 slot 比較前後內容排一次翻牌（wall 的 planFlip），
// 一次 setState 換上新的顯示。縫保持張開、只翻縫裡的內容（useBravaisSeam）；push 時被點的磁貼是起點磁貼，原地成為
// 新層的第 1 項；back 時相機回到父層離開時的位置，翻牌從縫開始。
// B7：同一層的資料更新分四種（bravaisDisplayUpdate）——進出有限態 / 過濾從縫的兩側邊緣翻；移除先把那一項翻成牆面、
// 翻完（按住舊幀）再讓後面的 rank 前移；有限態的相機鉗制在有內容的部分；進入一層時沒有起點磁貼就用會話的
// focusedEntryKey 擺鍵盤焦點。
// B6b③：透光換檔 / 換窗數也走同一層的資料更新（只翻開窗、關窗與內容因跳過窗位而挪了的 slot）；有限拼貼按同一個
// 每塊窗數規劃，換窗數時重新規劃。
// 佈局記憶：push 離開一層時、stage 解除安裝時寫 sessionStorage；back 時離開的那一層不寫（「完成」剛讓宿主忘掉了它）。
// B9：換首頁頁籤（首頁層之間的 replace）不從縫翻牌，而是整牆出場 → 入場（bravaisWallWave，沿用 Lattice 的 lift wave）。
// B11：換層種類加上來源（bravaisShift）——從搜尋 / 播放頁開啟集合是整牆入場（enter，沒有起點磁貼，相機直接就位），
// 回到來源是整牆出場（exit，下面的首頁層在搜尋頁 / 淡出的首頁之下落回）；棧裡有重複的集合時「同一個鍵、深度變了」
// 也算換層（麵包屑跳回同名的那一層）。降低動態效果（reducedTransitions）時波次換成從起點 / 縫開始的翻牌、由磁貼淡入淡出，
// 落定時刻按 0.18s 算。每次換層在顯示上記一個 shift（種類 + 序號），stage 根節點據此標記。
// 資訊條橫向：錨點可以是塊行邊界的世界 y（bravaisAnchor）。這裡算出的錨點都先放在本地，最後交給 setAnchor 一次——縫換
// 方向時 setAnchor 先合上再換（useBravaisSeam），不能先把幀狀態改了。新層的方向由 axisFor 給；記憶裡的錨點方向不同
// （設定改過）就不沿用，按相機另取。
// 換形狀（bravaisWallShape：塊 ↔ 探索的地，或探索頁的 section 變了）：slot 的矩形整套換掉，不能原地翻。先在舊形狀上
// 整牆出場（換層時是這次換層自己的波次 / 淡出，目標全是牆面），按住到出場放完（期間來的資料先不上牆），再換上新形狀：
// 縫錨點挪到新形狀最近的塊邊界、相機跟著平移同樣的距離（縫在螢幕上不動），換層時再像平常一樣給新開口排相機，
// 磁貼按新形狀重新掛載、整牆入場落回。探索頁的 section 補到（isGrownExploreShape）不走這兩段：原地換上新形狀，
// 換了地的塊重新掛載落回（只給新掛載的磁貼的入場），沒換的不動。

/** 翻牌只排視口外擴這麼多（世界單位）以內的磁貼。 */
const FLIP_OVERSCAN = 160;
/** 移除第一段（翻成牆面）放完之後再多等這麼久才換上新資料。 */
const REMOVAL_SETTLE_MS = 40;

export type BravaisDisplayControls = {
    frameRef: MutableRefObject<BravaisFrameState>;
    view: WallView | null;
    /** 透光偏好（B6b③）：換檔 / 換窗數走同一層的資料更新，只翻開窗、關窗與內容因跳過窗位而變了的 slot。 */
    wallLook: BravaisWallLook;
    /** 此刻渲染著的 slot（翻牌只比較它們）。 */
    slotsRef: MutableRefObject<readonly WallSlot[]>;
    /** 導航快照（深度、來源、各層的鍵）。 */
    navigation: LibraryNavigationContext;
    /** 換層轉場降級成淡入淡出、不放整牆波次（bravaisMotion）。 */
    reducedTransitions: boolean;
    /** 這一層此刻的開口寬度（等級、面板、表單、過濾框都算進去了）。 */
    openWidthFor: (layer: BravaisLayer) => number;
    /** 這一層的縫是不是歌手海報（planOpening 換成把縫帶到最左邊的相機）。 */
    posterFor: (layer: BravaisLayer) => boolean;
    /** 這一層的縫開在哪個方向（資訊條橫向時的資訊條是 'y'；摺疊時是恢復後會用的方向）。 */
    axisFor: (layer: BravaisLayer) => SeamAxis;
    /** 這一層的縫落定時整層傾斜多少度（bravaisTilt；planOpening 據此離視口邊多留一段）。 */
    tiltFor: (layer: BravaisLayer) => number;
    setAnchor: (anchor: BravaisAnchor) => void;
    /** prefer：想沿用的錨點（同方向才算數）；shape：縫開在哪種形狀的塊邊界上（預設是顯示著的那一層的形狀）。 */
    planOpening: (center: WallViewCenter, width: number, prefer: BravaisAnchor | null, poster?: boolean, shape?: BravaisWallShape, axis?: SeamAxis, tiltDeg?: number) => BravaisOpeningPlan;
    /** 換層要先換牆的形狀、且縫要換方向：讓縫合上後等 finishShapeChange 給錨點再張開（useBravaisSeam 的 awaitAnchor）。 */
    awaitAnchor?: () => void;
    /** 錨點（預設是牆上此刻的）在不在屏內。 */
    isAnchorOnScreen: (anchor?: BravaisAnchor) => boolean;
    moveTo: (center: WallViewCenter, forceRecull?: boolean) => void;
    tweenTo: (center: WallViewCenter) => void;
    /** 有限態的相機範圍（無限態給 null）。 */
    setCameraRange: (range: WallCameraRange | null, settle?: boolean) => void;
    /** 換層時收起聚焦卡、按起點 / 記憶放鍵盤焦點。 */
    collapseFocusCard: () => void;
    getFocusedSlotKey: () => string | null;
    restoreFocus: (slotKey: string | null) => void;
    /** 掛載時不跑整牆入場（翻牌交接從 Lattice 回來：磁貼由交接翻進來）。只在第一次顯示時問。 */
    suppressEntrance?: () => boolean;
    /** 顯示寫進這個 ref（stage 的其餘部分在換形狀的同一次提交裡就能讀到新形狀）；不給就用自己的。 */
    displayRef?: MutableRefObject<BravaisDisplay | null>;
};

/** 換形狀按住的那一段放完之後要做的事：新形狀上的起點、相機與焦點。 */
type ShapeChange = {
    startSlotKey: string | null;
    /** 落定時的相機（返回時是記憶裡的）與錨點（錨點會挪到新形狀的塊邊界上，相機跟著平移）。 */
    center: WallViewCenter;
    anchor: BravaisAnchor;
    /** 相機補間過去（返回、換頁籤）；否則直接就位。 */
    tween: boolean;
    focusKey: string | null;
    focusFromSession: boolean;
    /** 換層：落定時像平常的換層一樣給開口排相機（縫可見就沿用它的邊界）；資料讓形狀變了時不給（不排）。 */
    preferAnchor?: boolean;
};

/** 一層的佈局記憶，已經搬到這一層的形狀上（首頁各頁籤共用一份，記著的可能是另一種形狀的）。 */
const readLayoutFor = (layer: BravaisLayer) => {
    const memory = readBravaisLayout(layer.sessionKey);
    return memory && fitBravaisLayoutToShape(memory, resolveLayerShape(layer.shape, null));
};

/**
 * 一層開縫的錨點：沿用 `from`（同方向的才算，落到這個形狀最近的塊邊界上），否則按相機 `center` 取 `axis` 方向上最近的
 * 塊邊界。
 */
const anchorOnShape = (shape: BravaisWallShape, axis: SeamAxis, from: BravaisAnchor | null, center: WallViewCenter): BravaisAnchor => (
    axis === 'y'
        ? rowAnchor(nearestShapeBoundaryY(shape, from?.y ?? center.y))
        : columnAnchor(nearestShapeBoundaryX(shape, from?.x ?? center.x))
);

/** 記憶裡的錨點（沒有記憶或沒有錨點時為 null）。 */
const memoryAnchor = (memory: { anchorX: number | null; anchorY?: number | null } | null): BravaisAnchor | null => {
    if (!memory) return null;
    const anchor = anchorOf(memory);
    return anchorAxis(anchor) === null ? null : anchor;
};

/** 一個起點 slot 搬到這一層的形狀上（起點是舊牆上的 slot）。 */
const startOnLayerShape = (key: string | null, from: BravaisWallShape, layer: BravaisLayer) => (
    moveStartSlotKey(key, from, resolveLayerShape(layer.shape, null))
);

/**
 * 同一層的資料更新：還在翻的磁貼（目標沒變、這次又沒安排它）保留原來的安排，不被打斷。B9：整牆入場還在進行時
 * （換到一個還在載入的頁籤，資料隨後到達），這一次的磁貼仍走整牆的那一步，只把目標換成新內容（不改成從起點翻牌）。
 */
const mergeFlipSteps = (
    previous: BravaisDisplay,
    next: BravaisDisplay,
    fresh: ReadonlyMap<string, BravaisFlipStep>,
    slots: readonly WallSlot[],
    waveRunning = false,
): ReadonlyMap<string, BravaisFlipStep> => {
    if (previous.flips.size === 0) return fresh;
    const merged = new Map(fresh);
    if (waveRunning) {
        for (const [key, step] of fresh) {
            const running = previous.flips.get(key);
            if (running?.wave) merged.set(key, { ...running, to: step.to });
        }
    }
    for (const slot of slots) {
        if (merged.has(slot.key)) continue;
        const step = previous.flips.get(slot.key);
        if (step && step.to === resolveSlotFaceKey(next, slot)) merged.set(slot.key, step);
    }
    return merged;
};

export const useBravaisDisplay = (layer: BravaisLayer | null, controls: BravaisDisplayControls) => {
    const [display, setDisplay] = useState<BravaisDisplay | null>(null);
    const ownDisplayRef = useRef<BravaisDisplay | null>(null);
    const displayRef = controls.displayRef ?? ownDisplayRef;
    const displayedDepthRef = useRef(controls.navigation.depth);
    /** 顯示著的那一層開啟時的導航來源（回到深度 0 時據此判斷是不是回到搜尋 / 播放頁）。 */
    const displayedOriginRef = useRef(controls.navigation.origin);
    const shiftSeqRef = useRef(0);
    const flipTokenRef = useRef(0);
    const latestControls = useRef(controls);
    latestControls.current = controls;
    // 移除的第一段在放：期間來的層先不上牆，放完一次換上最新的（holdRelease 讓 effect 重跑）。
    const holdRef = useRef<{ timer: ReturnType<typeof setTimeout>; origin: FlipOrigin } | null>(null);
    // 換形狀的出場在放：放完時把要做的事交給 effect（與移除同一個 holdRef 按住資料更新）。
    const releasedShapeRef = useRef<ShapeChange | null>(null);
    const releasedOriginRef = useRef<FlipOrigin | null>(null);
    const [holdRelease, setHoldRelease] = useState(0);
    // 翻牌在放（含移除按住舊幀的那一段）：給 stage 根節點掛 data-bravais-settling，探針據此等牆落定再操作。
    // 只在一次翻牌開始與結束時各 setState 一次（離散）。
    const [isSettling, setIsSettling] = useState(false);
    const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    /** B9：整牆出場 / 入場放到什麼時候（這之前同一層的資料更新沿用整牆的那一步，只換目標）。 */
    const waveUntilRef = useRef(0);
    // B9：一次翻牌還沒放完又來一次（整牆入場途中資料到達）時，落定時刻取兩者裡晚的那個，不被短的那次提前撤掉。
    const settleUntilRef = useRef(0);
    const markSettling = useCallback((planned: number | undefined) => {
        if (!planned || planned <= 0) return;
        // 降低動態效果：磁貼不錯開、各自淡出淡入，0.18s 就落定。
        const durationMs = latestControls.current.reducedTransitions ? BRAVAIS_REDUCED_FADE_MS : planned;
        setIsSettling(true);
        const now = performance.now();
        const until = Math.max(settleUntilRef.current, now + durationMs + REMOVAL_SETTLE_MS * 2);
        settleUntilRef.current = until;
        if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
        settleTimerRef.current = setTimeout(() => {
            settleTimerRef.current = null;
            if (!holdRef.current) setIsSettling(false);
        }, until - now);
    }, []);

    /**
     * 換上新的顯示。shift 給了就是一次換層（記下種類與序號、導航來源）；沒給是同一層的資料更新，沿用上一次的 shift，
     * 整牆入場還沒放完時也沿用它（入場途中到達的資料照樣落回，不重啟）。
     */
    const commit = useCallback((next: BravaisDisplay, depth: number, shift?: BravaisShiftKind | 'first') => {
        const previous = displayRef.current;
        const now = performance.now();
        const carried = previous?.entrance && now < previous.entrance.until ? previous.entrance : null;
        const committed: BravaisDisplay = {
            ...next,
            shift: shift ? { kind: shift, seq: (shiftSeqRef.current += 1) } : previous?.shift ?? null,
            // 顯式給了 null（換形狀的出場）就不沿用還在放的入場。
            entrance: next.entrance !== undefined ? next.entrance : shift ? null : carried,
        };
        if (shift) displayedOriginRef.current = latestControls.current.navigation.origin;
        displayRef.current = committed;
        displayedDepthRef.current = depth;
        setDisplay(committed);
    }, []);

    /** 離開一層時記下它的相機、錨點、起點與鍵盤焦點。 */
    const remember = useCallback((current: BravaisDisplay) => {
        const { frameRef, getFocusedSlotKey } = latestControls.current;
        writeBravaisLayout(current.layer.sessionKey, {
            center: { ...frameRef.current.center },
            anchorX: frameRef.current.anchorX,
            anchorY: frameRef.current.anchorY,
            startSlotKey: current.startSlotKey,
            focusSlotKey: getFocusedSlotKey(),
            shapeKind: current.shape.kind,
        });
    }, []);

    const planFlipFor = useCallback((before: BravaisDisplay | null, after: BravaisDisplay, origin: FlipOrigin, slots?: readonly WallSlot[]) => {
        const { frameRef, slotsRef } = latestControls.current;
        // 「在不在屏上」按傾斜後的可見範圍算（縫在遠處時傾斜的視口整塊偏開）。
        const ranges = getFlipRanges(frameRef.current, FLIP_OVERSCAN);
        if (!ranges) return null;
        flipTokenRef.current += 1;
        const plan = planFlip({
            changes: diffDisplays(before, after, slots ?? slotsRef.current),
            origin,
            visible: ranges.visible,
            metrics: BRAVAIS_METRICS,
        });
        return { steps: toFlipSteps(flipTokenRef.current, plan), durationMs: plan.durationMs };
    }, []);

    /** 整牆出場 → 入場：從視口左上角量波次（視口加 overscan 以內的磁貼動，其餘直接換）。 */
    const planWaveFor = useCallback((before: BravaisDisplay | null, after: BravaisDisplay) => {
        const { frameRef, slotsRef } = latestControls.current;
        const ranges = getFlipRanges(frameRef.current, FLIP_OVERSCAN);
        if (!ranges) return null;
        flipTokenRef.current += 1;
        const plan = planWallWave({
            changes: diffDisplays(before, after, slotsRef.current),
            viewport: ranges.viewport,
            visible: ranges.visible,
            metrics: BRAVAIS_METRICS,
        });
        return { steps: toWaveSteps(flipTokenRef.current, plan), durationMs: plan.durationMs };
    }, []);

    /** 整牆入場（B11）：從此刻視口的左上角量錯開，入場視窗 = 最大錯開 + 落回時長（降低動效時是 0.18s 的淡入）。 */
    const planEntrance = useCallback((): BravaisEntrance | null => {
        const { frameRef, reducedTransitions } = latestControls.current;
        const bounds = getFlipRanges(frameRef.current, FLIP_OVERSCAN)?.viewport;
        if (!bounds) return null;
        flipTokenRef.current += 1;
        const startedAt = performance.now();
        const durationMs = reducedTransitions ? BRAVAIS_REDUCED_FADE_MS : WALL_WAVE_MAX_DELAY_MS + WALL_WAVE_IN_MS;
        return { token: flipTokenRef.current, corner: { left: bounds.left, top: bounds.top }, startedAt, until: startedAt + durationMs, reduced: reducedTransitions };
    }, []);

    /**
     * 有限態（過濾）：沿用上一次的規劃或以縫為中心重新規劃；無限態為 null。相機範圍隨之更新。規劃跳過部分透明的結構窗
     * （與顯示同一個 k），換窗數時不沿用舊規劃。
     */
    const resolveFinite = useCallback((next: BravaisLayer, previous: BravaisFiniteState | null | undefined, planned?: BravaisAnchor) => {
        const { frameRef, setCameraRange, openWidthFor, wallLook } = latestControls.current;
        const { view, center } = frameRef.current;
        // 平常按幀狀態裡的錨點規劃；這次換層要換方向時幀狀態裡的錨點要等縫合上才換，按排好的錨點（planned）規劃。
        const shown = anchorOf(frameRef.current);
        const anchor = planned && anchorAxis(planned) !== null && anchorAxis(planned) !== anchorAxis(shown) ? planned : shown;
        if (next.mode !== 'finite' || !view) {
            setCameraRange(null);
            return null;
        }
        const count = Math.max(next.items.length, next.wall?.planCount ?? 0);
        const reservedPerBlock = resolveReservedPerBlock(wallLook);
        const axis = anchorAxis(anchor) ?? 'x';
        // 同一層換了方向（橫的資訊條 ↔ 豎的面板）：沿用原來的規劃（不整面重排），相機範圍按此刻的方向算。
        const keepAcrossAxis = Boolean(previous && previous.axis !== axis && previous.reservedPerBlock === reservedPerBlock && count <= previous.capacity);
        const finite = previous && (keepAcrossAxis || canReuseFinitePlan(previous, { anchorX: anchor.x, anchorY: anchor.y, count, reservedPerBlock }))
            ? previous
            : planBravaisFinite({ count, anchorX: anchor.x, anchorY: anchor.y, center, view, reservedPerBlock });
        setCameraRange(resolveFiniteCameraRange({
            finite,
            itemCount: next.items.length,
            view,
            seamWidth: openWidthFor(next),
            seam: finite.axis === axis ? undefined : { axis, anchor: seamPointOf({ anchorX: anchor.x, anchorY: anchor.y, center }) },
        }), true);
        return finite;
    }, []);

    /** 縫換完方向（useBravaisSeam 合上再張開之後）：有限態的相機範圍按新的方向與錨點重算（規劃沿用）。 */
    const refreshFiniteRange = useCallback(() => {
        const current = displayRef.current;
        if (!current?.finite) return;
        resolveFinite(current.layer, current.finite);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- displayRef 是穩定的 ref
    }, [resolveFinite]);

    /** 用會話記著的焦點條目擺鍵盤焦點（離縫最近的那一份）。 */
    const focusSessionEntry = useCallback((next: BravaisDisplay) => {
        const key = next.layer.focusedEntryKey;
        if (!key) return null;
        const { frameRef } = latestControls.current;
        return findDisplayItemSlot(next, key, seamPointOf(frameRef.current))?.key ?? null;
    }, []);

    /**
     * 換形狀的第一段：舊形狀上整牆出場（目標全是牆面；降低動效時是淡出），按住到出場放完，再由 effect 換上新形狀。
     * shift 給了就是一次換層（種類記在這一次上，第二段沿用它）。
     */
    const beginShapeChange = useCallback((previous: BravaisDisplay, layer: BravaisLayer, depth: number, change: ShapeChange, shift?: BravaisShiftKind) => {
        const { reducedTransitions, frameRef, collapseFocusCard } = latestControls.current;
        collapseFocusCard();
        // 移除放完時記下的翻牌起點是舊形狀上的：丟掉。
        releasedOriginRef.current = null;
        const outgoing: BravaisDisplay = {
            ...previous,
            layer: { ...layer, items: [], shape: undefined },
            finite: null,
            hiddenKeys: undefined,
            entrance: null,
        };
        const seam = pointOrigin(seamPointOf(frameRef.current));
        const flips = reducedTransitions ? planFlipFor(previous, outgoing, seam) : planWaveFor(previous, outgoing);
        waveUntilRef.current = 0;
        commit({ ...outgoing, flips: flips?.steps ?? outgoing.flips, flipToken: flipTokenRef.current }, depth, shift);
        markSettling(flips?.durationMs);
        const release = () => {
            releasedShapeRef.current = change;
            holdRef.current = null;
            setHoldRelease(value => value + 1);
        };
        if (!flips || flips.steps.size === 0) {
            release();
            return;
        }
        const holdMs = reducedTransitions ? BRAVAIS_REDUCED_FADE_MS / 2 : WALL_WAVE_EXIT_TOTAL_MS;
        holdRef.current = { origin: seam, timer: setTimeout(release, holdMs + REMOVAL_SETTLE_MS) };
    }, [commit, markSettling, planFlipFor, planWaveFor]);

    /** 換形狀的第二段：錨點挪到新形狀的塊邊界（相機平移同樣的距離），磁貼按新形狀重新掛載、整牆入場。 */
    const finishShapeChange = useCallback((layer: BravaisLayer, change: ShapeChange) => {
        const controlsNow = latestControls.current;
        const { frameRef, wallLook } = controlsNow;
        const draft = createBravaisDisplay(layer, change.startSlotKey, undefined, wallLook);
        const axis = controlsNow.axisFor(layer);
        let center = change.center;
        let anchor = change.anchor;
        // 錨點挪到新形狀的塊邊界、相機跟著平移（縫在螢幕上不動）；新層的縫換了方向時這條縫不用了，相機不跟著平移。
        const followsAnchor = anchorAxis(change.anchor) === axis;
        if (change.anchor.x !== null) {
            const anchorX = nearestShapeBoundaryX(draft.shape, change.anchor.x);
            if (followsAnchor) center = { ...center, x: center.x + anchorX - change.anchor.x };
            anchor = columnAnchor(anchorX);
        } else if (change.anchor.y !== null) {
            const anchorY = nearestShapeBoundaryY(draft.shape, change.anchor.y);
            if (followsAnchor) center = { ...center, y: center.y + anchorY - change.anchor.y };
            anchor = rowAnchor(anchorY);
        }
        // 換層：與平常的換層同一套開口規劃（縫不在屏內時另開一道、歌手海報帶到最左邊、開口變寬時相機讓位）。
        const width = change.preferAnchor === undefined ? 0 : controlsNow.openWidthFor(layer);
        if (width > 0) {
            const plan = controlsNow.planOpening(center, width, change.preferAnchor ? anchor : null, controlsNow.posterFor(layer), draft.shape, axis, controlsNow.tiltFor(layer));
            anchor = plan.anchor;
            center = plan.center;
        }
        // 與改動前同一個時刻規劃（錨點、相機都還是出場時的樣子），只有換方向時用排好的錨點。
        const finite = resolveFinite(layer, null, anchor);
        if (anchorAxis(change.anchor) !== null || width > 0) controlsNow.setAnchor(anchor);
        if (change.tween) controlsNow.tweenTo(center);
        else controlsNow.moveTo(center, true);
        const entrance = planEntrance();
        commit({ ...draft, finite, entrance }, displayedDepthRef.current);
        if (entrance) markSettling(entrance.until - entrance.startedAt);
        controlsNow.restoreFocus(change.focusFromSession ? focusSessionEntry(draft) ?? change.focusKey : change.focusKey);
    }, [commit, focusSessionEntry, markSettling, planEntrance, resolveFinite]);

    useLayoutEffect(() => {
        const controlsNow = latestControls.current;
        const { frameRef, slotsRef } = controlsNow;
        const previous = displayRef.current;
        const { wallLook } = controlsNow;
        if (!layer || !controls.view) return;
        const { navigation } = controlsNow;
        const depth = navigation.depth;
        // 同一個鍵、深度變了（棧裡有重複的集合，麵包屑跳回同名的那一層）：store 的層正是導航此刻的那一層時才算換層。
        const sameKeyShift = previous !== null && previous.layer.key === layer.key
            && depth !== displayedDepthRef.current && layerMatchesNavigation(layer, navigation);
        if (previous && previous.layer === layer && !sameKeyShift && !releasedOriginRef.current && isDisplayedWallLook(previous, wallLook)) return;
        // 移除的第一段還在放：等它放完。
        if (holdRef.current && previous && previous.layer.key === layer.key && !sameKeyShift) return;
        const width = controlsNow.openWidthFor(layer);
        const seamPoint = () => seamPointOf(frameRef.current);
        const nearestToSeam = () => findNearestSlot(slotsRef.current, seamPoint())?.key ?? null;

        // 第一次（stage 掛載）：按記憶擺好相機與錨點，直接畫出當前層，不跑翻牌。B11：從搜尋 / 播放頁開啟集合時
        // （播放頁回來 stage 才掛載）整牆入場。
        if (!previous) {
            const memory = readLayoutFor(layer);
            let center = memory?.center ?? frameRef.current.center;
            const draft = createBravaisDisplay(layer, memory?.startSlotKey ?? null, undefined, wallLook);
            // 沒有記憶（或記著的是另一個方向）時錨點按相機落到這一層形狀的塊邊界上（記憶裡的已經搬好）。
            const axis = controlsNow.axisFor(layer);
            let anchor = anchorOnShape(draft.shape, axis, memoryAnchor(memory), center);
            if (width > 0) {
                const plan = controlsNow.planOpening(center, width, anchor, controlsNow.posterFor(layer), draft.shape, axis, controlsNow.tiltFor(layer));
                anchor = plan.anchor;
                center = plan.center;
            }
            controlsNow.setAnchor(anchor);
            controlsNow.moveTo(center, true);
            releasePanelOnLayerChange('first', layer.key);
            const entering = depth > 0 && isSourceOrigin(navigation.origin) && !controlsNow.suppressEntrance?.();
            const entrance = entering ? planEntrance() : null;
            const next = { ...draft, finite: resolveFinite(layer, null), entrance };
            commit(next, depth, entering ? 'enter' : 'first');
            if (entrance) markSettling(entrance.until - entrance.startedAt);
            controlsNow.restoreFocus(memory?.focusSlotKey ?? focusSessionEntry(next));
            return;
        }

        // 換形狀的出場放完了：同一層（期間沒換層）就換上新形狀。
        const shapeChange = releasedShapeRef.current;
        releasedShapeRef.current = null;
        if (shapeChange && previous.layer.key === layer.key && !sameKeyShift) {
            finishShapeChange(layer, shapeChange);
            return;
        }

        // 同一層的資料更新（含透光換檔 / 換窗數：層沒變但顯示的透光偏好變了，按 update 翻）。
        if (previous.layer.key === layer.key && !sameKeyShift) {
            // 資料讓形狀變了（探索頁的 section 到了 / 變了）：不原地翻，走換形狀的兩段。
            const startSlotKey = startOnLayerShape(previous.startSlotKey ?? nearestToSeam(), previous.shape, layer);
            const grown = resolveLayerShape(layer.shape, previous.startSlotKey);
            if (grown.id !== previous.shape.id && isGrownExploreShape(previous.shape, grown)) {
                // section 補到了：原地換上新形狀（起點、原點照舊）。換了地的塊重新掛載、按新的入場落回；留在原地的塊上
                // 同一序號的條目變了，照平常的資料更新從起點翻。屏內沒有塊換地就不排入場（之後平移進來的磁貼不落回）。
                releasedOriginRef.current = null;
                controlsNow.collapseFocusCard();
                const draft = { ...createBravaisDisplay(layer, previous.startSlotKey, undefined, wallLook), finite: resolveFinite(layer, previous.finite) };
                const { kept, remounted } = splitGrownSlots(previous.shape, draft.shape, slotsRef.current);
                const start = shapeSlotFromKey(previous.shape, previous.startSlotKey);
                const fresh = planFlipFor(previous, draft, pointOrigin(start ? { x: start.centerX, y: start.centerY } : seamPoint()), kept);
                const flips = mergeFlipSteps(previous, draft, fresh?.steps ?? new Map(), kept, performance.now() < waveUntilRef.current);
                const entrance = remounted.length > 0 ? planEntrance() : null;
                // 沒排入場時不給 entrance：還在放的入場照常沿用（commit）。
                commit({ ...draft, flips, flipToken: flipTokenRef.current, ...(entrance ? { entrance: { ...entrance, mountsOnly: true } } : {}) }, displayedDepthRef.current);
                markSettling(Math.max(fresh?.durationMs ?? 0, entrance ? entrance.until - entrance.startedAt : 0));
                return;
            }
            if (resolveLayerShape(layer.shape, startSlotKey).id !== previous.shape.id) {
                beginShapeChange(previous, layer, displayedDepthRef.current, {
                    startSlotKey,
                    center: { ...frameRef.current.center },
                    anchor: anchorOf(frameRef.current),
                    tween: false,
                    focusKey: null,
                    focusFromSession: false,
                });
                return;
            }
            const released = releasedOriginRef.current;
            releasedOriginRef.current = null;
            const dataDecision = released ? { kind: 'update' as const } : decideDataUpdate(previous, layer);
            const decision = dataDecision.kind === 'refresh' && !isDisplayedWallLook(previous, wallLook)
                ? { kind: 'update' as const }
                : dataDecision;
            if (decision.kind === 'refresh') {
                commit({ ...previous, layer }, displayedDepthRef.current);
                return;
            }
            const start = shapeSlotFromKey(previous.shape, previous.startSlotKey);
            const startPoint = start ? { x: start.centerX, y: start.centerY } : seamPoint();

            if (decision.kind === 'removal') {
                // 第一段：舊幀按住，只把消失的條目翻成牆面，從被刪的那張（或離縫最近的一份）開始。
                const originKey = takeBravaisRemovalOrigin(layer.key)
                    ?? findDisplayItemSlot(previous, [...decision.removed][0], seamPoint())?.key
                    ?? null;
                const originSlot = shapeSlotFromKey(previous.shape, originKey);
                const origin = pointOrigin(originSlot ? { x: originSlot.centerX, y: originSlot.centerY } : seamPoint());
                const masked = maskRemovedEntries(previous, decision.removed);
                const flip = planFlipFor(previous, masked, origin);
                controlsNow.collapseFocusCard();
                commit({ ...masked, flips: flip?.steps ?? masked.flips, flipToken: flipTokenRef.current }, displayedDepthRef.current);
                markSettling(flip?.durationMs);
                if (flip && flip.durationMs > 0) {
                    holdRef.current = {
                        origin,
                        timer: setTimeout(() => {
                            releasedOriginRef.current = holdRef.current?.origin ?? origin;
                            holdRef.current = null;
                            setHoldRelease(value => value + 1);
                        }, flip.durationMs + REMOVAL_SETTLE_MS),
                    };
                    return;
                }
                releasedOriginRef.current = null;
            }

            const finite = resolveFinite(layer, previous.finite);
            const draft = { ...createBravaisDisplay(layer, previous.startSlotKey, undefined, wallLook), finite };
            const origin: FlipOrigin = released
                ?? (decision.kind === 'filter'
                    ? (frameRef.current.anchorY !== null
                        ? { kind: 'seam-edges', y: frameRef.current.anchorY }
                        : { kind: 'seam-edges', x: frameRef.current.anchorX ?? frameRef.current.center.x })
                    : pointOrigin(startPoint));
            // B11：整牆入場還在放（入場途中資料到達）：不另排翻牌，磁貼在抬起 / 落回途中直接換成新內容。
            const entering = Boolean(previous.entrance && performance.now() < previous.entrance.until);
            const fresh = entering ? null : planFlipFor(previous, draft, origin);
            // 整牆有內容在翻：聚焦卡收起（它所在的塊也可能在翻）。
            if (fresh && fresh.steps.size > 0) controlsNow.collapseFocusCard();
            const flips = mergeFlipSteps(previous, draft, fresh?.steps ?? new Map(), slotsRef.current, performance.now() < waveUntilRef.current);
            commit({ ...draft, flips, flipToken: flipTokenRef.current }, displayedDepthRef.current);
            markSettling(fresh?.durationMs);
            return;
        }

        // 換層：上一層若還在按住移除的第一段，直接放棄。
        if (holdRef.current) {
            clearTimeout(holdRef.current.timer);
            holdRef.current = null;
        }
        releasedOriginRef.current = null;
        const kind = resolveShiftKind({
            fromDepth: displayedDepthRef.current,
            toDepth: depth,
            fromOrigin: displayedOriginRef.current,
            toOrigin: navigation.origin,
        });
        const leaving = kind === 'back' || kind === 'exit';
        const hadKeyboardFocus = controlsNow.getFocusedSlotKey() !== null;
        controlsNow.collapseFocusCard();
        // 起點只給 push 用（整牆入場沒有起點磁貼：被點的不在牆上）；任何換層都把它取走丟掉。
        const taken = takeBravaisPendingOrigin(previous.layer.key);
        const pending = kind === 'push' || kind === 'replace' ? taken : null;
        if (!leaving) remember(previous);
        releasePanelOnLayerChange(kind === 'enter' ? 'push' : kind === 'exit' ? 'back' : kind, layer.key);

        let center = frameRef.current.center;
        // 這次換層要用的錨點（先放在本地，最後交給 setAnchor；牆上此刻按幀狀態裡的錨點分兩半）。
        let anchor = anchorOf(frameRef.current);
        // 「縫在哪」按這次要用的錨點（返回 / 入場時是記憶裡的），相機還是此刻的（與改動前先把記憶錨點寫進幀狀態再量一樣）。
        const plannedSeamPoint = () => seamPointOf({ anchorX: anchor.x, anchorY: anchor.y, center: frameRef.current.center });
        const nearestToPlannedSeam = () => findNearestSlot(slotsRef.current, plannedSeamPoint())?.key ?? null;
        let startSlotKey: string | null;
        let origin: FlipOrigin;
        let focusKey: string | null = null;
        let focusFromSession = false;
        if (leaving) {
            const memory = readLayoutFor(layer);
            center = memory?.center ?? center;
            anchor = memoryAnchor(memory) ?? anchor;
            // B8：記憶裡的起點是 null（這一層第一次畫時沒有起點，迴圈偏移按 0 算）也照記憶恢復，牆回到離開時的樣子；
            // 只有沒有記憶時才取離縫最近的 slot（以前一律取最近的，返回到這種層時整面牆換了一種排法）。
            startSlotKey = memory ? memory.startSlotKey : nearestToPlannedSeam();
            origin = pointOrigin(plannedSeamPoint());
            focusKey = memory?.focusSlotKey ?? null;
            focusFromSession = !focusKey;
        } else {
            const memory = pending ? null : readLayoutFor(layer);
            // 整牆入場回到這一層上次離開時的位置（相機與縫的錨點一起，起點磁貼才在屏內）。
            if (kind === 'enter' && memory?.center) {
                center = memory.center;
                anchor = memoryAnchor(memory) ?? anchor;
            }
            // 起點：被點的那張、離縫最近的是舊牆上的 slot，搬到新形狀上；記憶裡的（換頁籤前記下的）readLayoutFor 已經搬好，
            // 不再搬第二次。翻牌從它開始。
            const remembered = pending ? null : memory?.startSlotKey ?? null;
            const start = resolveShiftStart(
                remembered === null ? { onPrevious: pending?.slotKey ?? nearestToPlannedSeam() } : { remembered },
                previous.shape,
                layer.shape,
            );
            startSlotKey = start.key;
            origin = pointOrigin(start.slot ? { x: start.slot.centerX, y: start.slot.centerY } : plannedSeamPoint());
            if (hadKeyboardFocus) focusKey = startSlotKey;
            // 不是從一張磁貼開啟的（從別處、換 suite 時正開著）：焦點落在會話記著的那一項上。
            focusFromSession = !pending && !hadKeyboardFocus;
        }
        // 換形狀：這次換層先在舊形狀上整牆出場，相機、錨點與新內容等出場放完再一起換（finishShapeChange）。
        if (resolveLayerShape(layer.shape, startSlotKey).id !== previous.shape.id) {
            // 與下面平常的換層同一個判斷（此刻的錨點在不在屏內），落定時據此排開口。
            const preferAnchor = leaving || controlsNow.isAnchorOnScreen(anchor);
            if (width > 0 && controlsNow.axisFor(layer) !== anchorAxis(anchorOf(frameRef.current))) controlsNow.awaitAnchor?.();
            beginShapeChange(previous, layer, depth, {
                startSlotKey,
                center,
                anchor,
                tween: leaving,
                focusKey,
                focusFromSession,
                preferAnchor,
            }, kind);
            return;
        }
        // 縫保持張開：可見就沿用它的塊邊界，新開口放不下時相機最小讓位（完全收起時不為看不見的縫平移相機）。
        // 新層的縫換了方向時不沿用（planOpening 只認同方向的），合上後在新方向上張開（useBravaisSeam）。
        if (width > 0) {
            const preferAnchor = leaving || controlsNow.isAnchorOnScreen(anchor);
            const plan = controlsNow.planOpening(center, width, preferAnchor ? anchor : null, controlsNow.posterFor(layer), previous.shape, controlsNow.axisFor(layer), controlsNow.tiltFor(layer));
            anchor = plan.anchor;
            center = plan.center;
        }
        controlsNow.setAnchor(anchor);
        // 整牆入場：相機直接就位（被點的不在牆上，沒有可以跟著走的東西），波次從就位後的視口左上角量。
        if (kind === 'enter') controlsNow.moveTo(center, true);
        const draft = { ...createBravaisDisplay(layer, startSlotKey, undefined, wallLook), finite: resolveFinite(layer, null, anchor) };
        const isHomeTabSwitch = kind === 'replace' && layer.surface === 'home' && previous.layer.surface === 'home';
        // 整牆波次：換首頁頁籤（出場 → 入場）、歌手頁 ↔ 專輯頁與回到來源（出場；首頁層在遮蓋之下落回）。降低動效時換成
        // 普通翻牌（磁貼淡入淡出）。
        // 歌手頁 ↔ 專輯頁：同樣整牆波次（歌手牆按對角線抬起淡出、曲目牆再按對角線落進來），封面另外從牆上飛到海報上
        // （bravaisCoverFlight）。
        const isArtistAlbumHop = (kind === 'push' && previous.layer.surface === 'artist' && Boolean(layer.seam.album))
            || (kind === 'back' && layer.surface === 'artist' && Boolean(previous.layer.seam.album));
        const waves = (isHomeTabSwitch || isArtistAlbumHop || kind === 'exit') && !controlsNow.reducedTransitions;
        const entrance = kind === 'enter' ? planEntrance() : null;
        const flips = entrance ? null : waves ? planWaveFor(previous, draft) : planFlipFor(previous, draft, origin);
        waveUntilRef.current = waves && flips ? performance.now() + flips.durationMs : 0;
        commit({ ...draft, flips: flips?.steps ?? draft.flips, flipToken: flipTokenRef.current, entrance }, depth, kind);
        markSettling(entrance ? entrance.until - entrance.startedAt : flips?.durationMs);
        if (kind !== 'enter') controlsNow.tweenTo(center);
        controlsNow.restoreFocus(focusFromSession ? focusSessionEntry(draft) ?? focusKey : focusKey);
    }, [beginShapeChange, commit, controls.navigation, controls.view, controls.wallLook, finishShapeChange, focusSessionEntry, holdRelease, layer, markSettling, planEntrance, planFlipFor, planWaveFor, remember, resolveFinite]);

    // stage 解除安裝（離開首頁約 350ms 後）：記下當前層，回來時按它恢復；還在按住的移除第一段丟掉。
    useEffect(() => () => {
        if (holdRef.current) clearTimeout(holdRef.current.timer);
        if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
        holdRef.current = null;
        if (displayRef.current) remember(displayRef.current);
    }, [remember]);

    return { display, displayRef, isSettling, refreshFiniteRange };
};
