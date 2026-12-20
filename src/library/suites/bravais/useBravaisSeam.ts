import { animate } from 'framer-motion';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MutableRefObject, type RefObject } from 'react';
import { SEAM_EDGE_MARGIN, blockSeamPlan, blockSeamPlanY, getSeamGeometry, getSeamGeometryY, type SeamAxis } from '../../../components/wall/seamPlan';
import type { WallViewCenter } from '../../../components/wall/wallView';
import { BRAVAIS_METRICS, BRAVAIS_SEAM_TWEEN_S, BRAVAIS_TILT_EASE, BRAVAIS_TILT_OUT_S } from './bravaisConstants';
import { liftForPivotShift, planPosterOpening, seamEdgeFor, seamPlanEdge, tiltPivotX } from './bravaisFrame';
import type { BravaisLayer } from './bravaisLayer';
import { useBravaisSeamStore } from './bravaisSeamLevel';
import { resolveSeamContentIdentity, resolveVariantWidth, type BravaisSeamContentVariant } from './bravaisSeamTarget';
import { anchorAxis, anchorOf, columnAnchor, NO_ANCHOR, rowAnchor, type BravaisAnchor } from './bravaisAnchor';
import { clearSeamFlipPhase, playSeamFlipIn, playSeamFlipOut } from './bravaisSeamMotion';
import type { BravaisFrameState } from './useBravaisFrame';
import type { BravaisWallShape } from './bravaisWallShape';

// src/library/suites/bravais/useBravaisSeam.ts
// 縫（設計稿 §5）：錨點（塊邊界的世界 x，React state——牆按它分左右兩半）、開口寬度的補間（只寫幀狀態）、
// 縫裡渲染的那套內容。換層、換等級時內容原地翻轉：轉到 90° 才換成新內容與新的排版寬度（翻轉不重排），所以
// 「此刻渲染的內容」是單獨的 state，只在換的那一刻 setState 一次。開口變寬或恢復時，錨點還在屏內就沿用它的
// 塊邊界、相機只做最小讓位；不在屏內就在當前視口裡另取最近的塊邊界（B5 的 blockSeamPlan）。
// 縫內過渡（設計稿 §7「縫內的過渡」）：內容翻轉用 bravaisSeamMotion 的半圈（與牆上磁貼同一種繞 Y 軸的翻牌），降低動效
// （B11 的同一套判斷）時換成 0.18s 淡出 → 換 → 淡入；從摺疊回來時開口補間、內容隨之淡入（降低動效時開口不補間，內容
// 淡入）。過渡中內容層掛 data-bravais-seam-flip。首頁換頁籤也整條翻（2026-10-09 起，與原型一致）。
// 資訊條橫向：錨點可以是塊行邊界的世界 y（橫的縫，內容繞 X 軸翻）。縫換方向（橫的資訊條 ↔ 豎的面板 / 海報，或改了設定）
// 不翻：開口先在原來的方向上合上（內容隨之淡出、不可點），合上的那一刻換錨點與內容，再在新方向上張開（axis switch）。
// 換方向途中來的目標寬度不另起補間，張開時取最新的；沿用的錨點若是按別的寬度排的（面板換成海報），張開前按新寬度重排。
// 換層要先換牆的形狀時（useBravaisDisplay 的 beginShapeChange，出場放完才給錨點），換層編排先 awaitAnchor：合上後只換內容、
// 開口留在 0，等錨點來了再張開（不先在臨時的邊界上張開、再跳到真的那條）。換方向途中摺疊了：合上時照樣換上給的錨點。
// 整層傾斜著換錨點（邊緣標籤「在這裡裂開」、錨點不在屏內時換等級、換層）：支點跟著縫，錨點一換牆會順著紙的豎向跳一截。
// 換的那一刻給兩半牆墊上這一截（幀狀態的 tiltLiftY，bravaisFrame 的 reanchorLift），再補間到 0——牆滑過去，不是跳過去。
// 要傾斜的縫（不是海報）排開口時離視口左右邊多留一段（tiltEdgeRoom），轉過去之後內容的上端 / 下端不橫著出屏。

export type BravaisRenderedSeam = {
    variant: BravaisSeamContentVariant;
    layer: BravaisLayer | null;
    /** 這套內容開在哪個方向（摺疊時為 null）。 */
    axis: SeamAxis | null;
};

/** 要張開的開口：錨點與讓位後的相機。 */
export type BravaisOpeningPlan = { anchor: BravaisAnchor; center: WallViewCenter };

/** 焦點此刻沒落在任何控制元件上（被 inert 擠掉後瀏覽器交給了 body）。 */
const isFocusDropped = () => document.activeElement === null || document.activeElement === document.body;


export const useBravaisSeam = ({
    frameRef,
    renderFrame,
    layer,
    target,
    viewportWidth,
    contentRef,
    reducedMotion,
    reducedTransitions,
    tweenCamera,
    checkCull,
    getShape,
    onAxisSettled,
    tiltFor,
}: {
    frameRef: MutableRefObject<BravaisFrameState>;
    renderFrame: () => void;
    layer: BravaisLayer | null;
    /** 此刻的開口、內容與方向（等級之上還有表單、列表面板、過濾框的臨時展開，見 bravaisSeamTarget）。 */
    target: { width: number; variant: BravaisSeamContentVariant; axis: SeamAxis | null };
    viewportWidth: number;
    contentRef: RefObject<HTMLDivElement | null>;
    /** 開口補間降級（只看 lattice，與相機一致）。 */
    reducedMotion: boolean;
    /** 內容翻轉降級成淡入淡出（B11 的同一套判斷，bravaisMotion）。 */
    reducedTransitions: boolean;
    tweenCamera: (center: WallViewCenter) => void;
    /** 開口變了（可見的世界範圍隨之變了）：讓相機檢查要不要重新裁剪；force = 開口落定，按含開口的範圍裁剪一次。 */
    checkCull: (force?: boolean) => void;
    /** 牆此刻的形狀（縫開在它的塊邊界上）。 */
    getShape: () => BravaisWallShape;
    /** 縫換完方向、在新方向上開始張開（換層編排據此重算有限態的相機範圍）。 */
    onAxisSettled?: () => void;
    /** 這一層的縫落定時整層傾斜多少度（bravaisTilt；排開口時據此多留邊距）。 */
    tiltFor: (layer: BravaisLayer) => number;
}) => {
    const level = useBravaisSeamStore(state => state.level);
    const [anchor, setAnchorState] = useState<BravaisAnchor>(NO_ANCHOR);
    const targetWidth = layer ? target.width : 0;
    const targetVariant: BravaisSeamContentVariant = layer ? target.variant : 'none';
    const targetAxis = layer ? target.axis : null;
    const [rendered, setRendered] = useState<BravaisRenderedSeam>({ variant: targetVariant, layer, axis: targetAxis });
    const widthAnimationRef = useRef<{ stop: () => void } | null>(null);
    const targetWidthRef = useRef(targetWidth);
    targetWidthRef.current = targetWidth;
    const tweenCameraRef = useRef(tweenCamera);
    tweenCameraRef.current = tweenCamera;
    const latestTargetRef = useRef({ layer, targetVariant, targetAxis });
    latestTargetRef.current = { layer, targetVariant, targetAxis };
    const tiltForRef = useRef(tiltFor);
    tiltForRef.current = tiltFor;
    /** 換完內容後要不要轉進來（翻轉的後半段）、焦點還給誰。 */
    const pendingInRef = useRef<{ fromNone: boolean; reduced: boolean; focused: HTMLElement | null; toggleByKeyboard: boolean } | null>(null);
    /**
     * 換方向途中。closing：開口在原來的方向上合上，合上時換成 anchor（null = 合上時按新方向另算一個；planWidth / poster 是
     * 排 anchor 時的開口，與張開時的不同就重排）。waiting：已經合上、換好內容，等換層編排給錨點（awaitAnchor）。
     */
    const switchRef = useRef<{ anchor: BravaisAnchor | null; planWidth: number; poster: boolean; phase: 'closing' | 'waiting' } | null>(null);
    /** 換層編排要求：這次換方向合上之後等它給錨點再張開。 */
    const awaitRef = useRef(false);
    const onAxisSettledRef = useRef(onAxisSettled);
    onAxisSettledRef.current = onAxisSettled;

    /** 傾斜著換錨點時墊給兩半牆的那一截，補間回 0（每幀只寫幀狀態與 DOM，途中快到裁剪邊緣時補裁剪）。 */
    const liftAnimationRef = useRef<{ stop: () => void } | null>(null);
    const settleLift = useCallback(() => {
        liftAnimationRef.current?.stop();
        liftAnimationRef.current = null;
        const from = frameRef.current.tiltLiftY;
        if (Math.abs(from) < 0.5 || reducedMotion) {
            frameRef.current.tiltLiftY = 0;
            return;
        }
        // 兩頭都平的緩動（與傾斜回正同一條）：先慢後快再慢地滑過去；相機補間那種一上來就衝的曲線在這裡看著仍像跳。
        liftAnimationRef.current = animate(from, 0, {
            duration: BRAVAIS_TILT_OUT_S,
            ease: [...BRAVAIS_TILT_EASE],
            onUpdate: value => {
                frameRef.current.tiltLiftY = value;
                renderFrame();
                checkCull();
            },
            onComplete: () => {
                liftAnimationRef.current = null;
                checkCull(true);
            },
        });
    }, [checkCull, frameRef, reducedMotion, renderFrame]);

    /** 此刻傾斜的支點在螢幕上的 x（沒傾斜、沒有豎的縫時是 null）。 */
    const pivotNow = useCallback(() => {
        const state = frameRef.current;
        return state.view ? tiltPivotX({
            center: state.center,
            view: state.view,
            anchorX: state.anchorX,
            anchorY: state.anchorY,
            openWidth: state.openWidth,
            contentWidth: state.contentWidth,
            hidden: state.hidden,
            poster: state.poster,
            tiltDeg: state.tiltDeg,
        }) : null;
    }, [frameRef]);
    /**
     * 這一輪同步程式碼裡第一次換錨點之前的支點。墊多少要等這一輪跑完再量（微任務，仍在繪製之前）：呼叫方換完錨點常常緊接著
     * 把開口歸零、或讓相機跟著錨點瞬移同樣的距離（換形狀時縫在螢幕上不動）——按那時真正畫出來的支點算，才不多墊。
     */
    const pivotBeforeRef = useRef<number | null>(null);
    const aliveRef = useRef(true);
    useEffect(() => {
        aliveRef.current = true;
        return () => { aliveRef.current = false; };
    }, []);
    const holdWall = useCallback(() => {
        const before = pivotBeforeRef.current;
        pivotBeforeRef.current = null;
        const after = pivotNow();
        if (!aliveRef.current || before === null || after === null) return;
        const lift = liftForPivotShift(after - before, frameRef.current.tiltDeg);
        if (Math.abs(lift) < 0.5) return;
        frameRef.current.tiltLiftY += lift;
        settleLift();
        renderFrame();
        checkCull();
    }, [checkCull, frameRef, pivotNow, renderFrame, settleLift]);

    /** 立即換上錨點（幀狀態 + React state，牆按它分兩半）。傾斜著換時牆留在原地、再滑過去（見檔案頭）。 */
    const applyAnchor = useCallback((next: BravaisAnchor) => {
        const state = frameRef.current;
        if (pivotBeforeRef.current === null) {
            const before = pivotNow();
            if (before !== null) {
                pivotBeforeRef.current = before;
                queueMicrotask(holdWall);
            }
        }
        state.anchorX = next.x;
        state.anchorY = next.y;
        setAnchorState(current => (current.x === next.x && current.y === next.y ? current : next));
        renderFrame();
    }, [frameRef, holdWall, pivotNow, renderFrame]);

    /** 縫錨點（預設是幀狀態裡的）此刻在不在屏內（在就沿用它的塊邊界）。 */
    const isAnchorOnScreen = useCallback((anchor?: BravaisAnchor) => {
        const { view, center } = frameRef.current;
        const { x, y } = anchor ?? anchorOf(frameRef.current);
        if (!view) return false;
        if (y !== null) {
            const geometry = getSeamGeometryY({ anchorY: y, cameraY: center.y, openWidth: 1, view });
            return geometry.screenY > 0 && geometry.screenY < view.height;
        }
        if (x === null) return false;
        const geometry = getSeamGeometry({ anchorX: x, cameraX: center.x, openWidth: 1, view });
        return geometry.screenX > 0 && geometry.screenX < view.width;
    }, [frameRef]);

    /**
     * 要張開 `width` 的縫：選塊邊界、算相機的最小讓位（相對 `center`，返回錨點與讓位後的檢視中心）。`prefer` 是想沿用的
     * 錨點（與 `axis` 同一個方向才算數）。poster（歌手海報）：照樣從塊邊界裂開，相機把它帶到視口最左邊
     * （bravaisFrame 的 planPosterOpening）。axis 'y'：橫的縫，開在塊行邊界上，相機上下讓位。tiltDeg：這道縫落定時
     * 整層的傾斜角（海報不看它：海報貼著視口邊，內容另有安全區）。
     */
    const planOpening = useCallback((
        center: WallViewCenter,
        width: number,
        prefer: BravaisAnchor | null,
        poster = false,
        shape = getShape(),
        axis: SeamAxis = 'x',
        tiltDeg = 0,
    ): BravaisOpeningPlan => {
        const { view } = frameRef.current;
        if (!view) return { anchor: prefer ?? anchorOf(frameRef.current), center };
        if (axis === 'y' && !poster) {
            const plan = blockSeamPlanY({
                cameraY: center.y,
                openWidth: width,
                view,
                metrics: BRAVAIS_METRICS,
                blockHeight: shape.blockSize.height,
                preferY: prefer?.y ?? undefined,
            });
            return { anchor: rowAnchor(plan.y), center: { x: center.x, y: plan.cameraY } };
        }
        const preferX = prefer?.x ?? undefined;
        if (poster) {
            const plan = planPosterOpening({ center, view, width, preferX });
            return { anchor: columnAnchor(plan.anchorX), center: plan.center };
        }
        const plan = blockSeamPlan({
            cameraX: center.x,
            openWidth: width,
            view,
            metrics: BRAVAIS_METRICS,
            // 縫開在牆此刻形狀的塊邊界上（探索形狀的塊含街）。
            blockWidth: shape.blockSize.width,
            preferX,
            // 要傾斜的縫離視口左右邊多留一段：轉過去之後上端 / 下端不橫著出屏。
            edge: seamPlanEdge({ view, openWidth: width, tiltDeg, edge: SEAM_EDGE_MARGIN }),
        });
        return { anchor: columnAnchor(plan.x), center: { x: plan.cameraX, y: center.y } };
    }, [frameRef, getShape]);

    /** 開口補間到 `to`（每幀只寫幀狀態與 DOM；途中快到裁剪邊緣時補裁剪，落定時按含開口的可見範圍裁剪一次）。 */
    const animateWidth = useCallback((to: number, from: number, onDone?: () => void) => {
        widthAnimationRef.current?.stop();
        frameRef.current.targetOpenWidth = to;
        if (reducedMotion || Math.abs(to - from) < 0.5) {
            widthAnimationRef.current = null;
            const changed = Math.abs(to - frameRef.current.openWidth) >= 0.5;
            frameRef.current.openWidth = to;
            renderFrame();
            checkCull(changed);
            onDone?.();
            return;
        }
        frameRef.current.openWidth = from;
        widthAnimationRef.current = animate(from, to, {
            duration: BRAVAIS_SEAM_TWEEN_S,
            ease: [0.65, 0, 0.35, 1],
            onUpdate: value => {
                frameRef.current.openWidth = value;
                renderFrame();
                checkCull();
            },
            onComplete: () => {
                widthAnimationRef.current = null;
                checkCull(true);
                onDone?.();
            },
        });
    }, [checkCull, frameRef, reducedMotion, renderFrame]);

    /** 開口補間到目標寬度。換方向途中不另起補間：合上之後按最新的目標張開。 */
    const tweenWidth = useCallback((to: number, from = frameRef.current.openWidth) => {
        if (switchRef.current) return;
        animateWidth(to, from);
    }, [animateWidth, frameRef]);

    /** 記下換方向途中給的錨點（連同排它時的開口）。 */
    const keepPendingAnchor = useCallback((next: BravaisAnchor) => {
        const switching = switchRef.current;
        if (!switching) return;
        switching.anchor = next;
        switching.planWidth = targetWidthRef.current;
        switching.poster = latestTargetRef.current.targetVariant === 'poster';
    }, []);

    /** 合上之後換上內容與錨點，按最新的目標寬度張開。 */
    const openOnNewAxis = useCallback((next: BravaisAnchor | null) => {
        const latest = latestTargetRef.current;
        awaitRef.current = false;
        if (next) applyAnchor(next);
        pendingInRef.current = null;
        setRendered({ variant: latest.targetVariant, layer: latest.layer, axis: latest.targetAxis });
        animateWidth(targetWidthRef.current, 0);
        onAxisSettledRef.current?.();
    }, [animateWidth, applyAnchor]);

    /**
     * 換方向的第二段：開口已經合上——換錨點（沒給就按新方向另算一個、相機讓位；給了但是按別的開口排的就按新開口重排）、
     * 換內容，再按最新的目標寬度張開。換層編排要求等它給錨點時，只換內容，開口留在 0。途中摺疊了：換上給的錨點，不張開。
     */
    const finishAxisSwitch = useCallback(() => {
        const pending = switchRef.current;
        switchRef.current = null;
        if (!pending) return;
        const latest = latestTargetRef.current;
        const width = targetWidthRef.current;
        if (latest.targetAxis === null) {
            openOnNewAxis(pending.anchor);
            return;
        }
        const poster = latest.targetVariant === 'poster';
        let next = pending.anchor && anchorAxis(pending.anchor) === latest.targetAxis ? pending.anchor : null;
        if (next && width > 0 && (pending.planWidth !== width || pending.poster !== poster)) {
            const plan = planOpening(frameRef.current.center, width, next, poster, getShape(), latest.targetAxis, latest.layer ? tiltForRef.current(latest.layer) : 0);
            next = plan.anchor;
            tweenCameraRef.current(plan.center);
        }
        if (!next && latest.targetAxis !== anchorAxis(anchorOf(frameRef.current))) {
            if (awaitRef.current) {
                pendingInRef.current = null;
                setRendered({ variant: latest.targetVariant, layer: latest.layer, axis: latest.targetAxis });
                switchRef.current = { anchor: null, planWidth: width, poster, phase: 'waiting' };
                return;
            }
            if (width > 0) {
                const plan = planOpening(frameRef.current.center, width, null, poster, getShape(), latest.targetAxis, latest.layer ? tiltForRef.current(latest.layer) : 0);
                next = plan.anchor;
                tweenCameraRef.current(plan.center);
            }
        }
        openOnNewAxis(next);
    }, [frameRef, getShape, openOnNewAxis, planOpening]);

    /** 換方向的第一段：開口在原來的方向上合上；已經在合了就只換掉合上後要用的錨點。 */
    const beginAxisSwitch = useCallback((next: BravaisAnchor | null) => {
        const switching = switchRef.current;
        if (switching && switching.phase === 'closing') {
            if (next) keepPendingAnchor(next);
            return;
        }
        // 正等著錨點時目標又換了方向：重新走一遍（開口已經是 0，立即合上）。
        switchRef.current = {
            anchor: next,
            planWidth: targetWidthRef.current,
            poster: latestTargetRef.current.targetVariant === 'poster',
            phase: 'closing',
        };
        animateWidth(0, frameRef.current.openWidth, finishAxisSwitch);
    }, [animateWidth, finishAxisSwitch, frameRef, keepPendingAnchor]);

    /** 換層編排：這次換方向合上之後，等我給錨點再張開（換層要先換牆的形狀，錨點要等出場放完）。 */
    const awaitAnchor = useCallback(() => {
        awaitRef.current = true;
    }, []);

    /**
     * 換錨點。與張開著的縫不同方向時不立即換：先合上再換（beginAxisSwitch）。換方向途中給回原來方向的錨點（目標又換回來了）
     * 就取消這次換方向，直接從此刻的開口補間回去；正等著錨點時給了新方向的錨點，換上並張開；途中摺疊了，記下留到合上時換。
     */
    const setAnchor = useCallback((next: BravaisAnchor) => {
        const nextAxis = anchorAxis(next);
        const currentAxis = anchorAxis(anchorOf(frameRef.current));
        const wanted = latestTargetRef.current.targetAxis;
        const switching = switchRef.current;
        if (switching?.phase === 'waiting') {
            if (wanted === null || (nextAxis !== null && nextAxis === wanted)) {
                switchRef.current = null;
                if (wanted === null) {
                    awaitRef.current = false;
                    applyAnchor(next);
                } else {
                    openOnNewAxis(next);
                }
            }
            return;
        }
        if (switching) {
            if (wanted === null || (nextAxis !== null && nextAxis === wanted && nextAxis !== currentAxis)) {
                keepPendingAnchor(next);
                return;
            }
            if (wanted === currentAxis) {
                switchRef.current = null;
                awaitRef.current = false;
                applyAnchor(next);
                animateWidth(targetWidthRef.current, frameRef.current.openWidth);
            }
            return;
        }
        if (nextAxis !== null && currentAxis !== null && nextAxis !== currentAxis && frameRef.current.openWidth >= 0.5) {
            beginAxisSwitch(next);
            return;
        }
        awaitRef.current = false;
        applyAnchor(next);
    }, [animateWidth, applyAnchor, beginAxisSwitch, frameRef, keepPendingAnchor, openOnNewAxis]);

    // 目標寬度變了（換層、換等級）就補間過去；摺疊等級也寫進幀狀態（懸浮按鈕常駐）。
    const hasLayer = Boolean(layer);
    // 「摺疊」看的是生效的內容（過濾框、面板、表單開著時摺疊等級暫不生效）。
    const isFolded = hasLayer && targetVariant === 'none';
    // 歌手海報（貼邊不收窄）：在開口補間與換層編排（useBravaisDisplay 的 layout effect，排在這之後）之前寫進幀狀態。
    const isPoster = hasLayer && targetVariant === 'poster';
    useLayoutEffect(() => {
        frameRef.current.poster = isPoster;
        renderFrame();
    }, [frameRef, isPoster, renderFrame]);
    useEffect(() => {
        frameRef.current.hidden = isFolded;
        tweenWidth(targetWidth);
    }, [frameRef, isFolded, targetWidth, tweenWidth]);

    // 同一層換了開口（換等級、開合列表面板、表單態、過濾框的臨時展開）且要張開：錨點在屏內就沿用、相機最小讓位；
    // 不在屏內就另取一條塊邊界。換層時的開口由換層編排（useBravaisDisplay）一起算，這裡不重複讓位。
    const layerKey = layer?.key ?? null;
    const previousOpeningRef = useRef({ layerKey, width: targetWidth });
    useEffect(() => {
        const previous = previousOpeningRef.current;
        previousOpeningRef.current = { layerKey, width: targetWidth };
        if (previous.layerKey !== layerKey || previous.width === targetWidth) return;
        if (!layer || targetWidth <= 0) return;
        const axis = targetAxis ?? 'x';
        const plan = planOpening(frameRef.current.center, targetWidth, isAnchorOnScreen() ? anchorOf(frameRef.current) : null, isPoster, getShape(), axis, tiltFor(layer));
        const current = anchorOf(frameRef.current);
        if (plan.anchor.x !== current.x || plan.anchor.y !== current.y) setAnchor(plan.anchor);
        tweenCamera(plan.center);
    }, [frameRef, getShape, isAnchorOnScreen, isPoster, layer, layerKey, planOpening, setAnchor, targetAxis, targetWidth, tiltFor, tweenCamera]);

    // 縫裡的內容：換層（首頁換頁籤也是換層，2026-10-09 起整條翻）或換形態時翻轉（轉到 90° 換內容與排版寬度），同一層的
    // 資料更新就地重新整理（渲染時取最新的層）。
    const renderedLayer = rendered.layer && layer && resolveSeamContentIdentity(rendered.layer) === resolveSeamContentIdentity(layer) ? layer : rendered.layer;
    const renderedKey = `${rendered.variant}|${rendered.layer ? resolveSeamContentIdentity(rendered.layer) : ''}`;
    const targetKey = `${targetVariant}|${layer ? resolveSeamContentIdentity(layer) : ''}`;
    const inAnimationRef = useRef<Animation | null>(null);
    /** 放完的轉出段停在 90°，等新內容渲染出來、轉進段開始時才取消（中間不露出轉正的舊內容）。 */
    const outAnimationRef = useRef<Animation | null>(null);
    // 翻轉途中目標又換了（A → B → C）不重來：轉到 90° 時換成最新的目標（latestTargetRef）。只有「要不要翻、怎麼翻」變了
    // 才重跑（目標回到了正畫著的內容、或換成了摺疊）。
    const fromNone = renderedKey.startsWith('none|');
    const toNone = targetKey.startsWith('none|');
    // 換方向（兩邊都有方向且不同）不翻：交給 axis switch，合上時換內容。
    const axisChange = rendered.axis !== null && targetAxis !== null && rendered.axis !== targetAxis;
    const flipMode = axisChange
        ? `axis|${targetAxis}`
        : renderedKey === targetKey ? 'none' : fromNone || toNone ? `swap|${targetKey}` : 'flip';
    useLayoutEffect(() => {
        if (flipMode === 'none') return undefined;
        const element = contentRef.current;
        // 轉出的半圈裡舊內容 inert（BravaisSeam），焦點會被瀏覽器移走：記下此刻聚焦的元素，換完內容它還在（同一種內容
        // 換了形態，React 複用了這個節點，例如書脊的「⋯」展開成窄縫）就把焦點還給它。
        const active = document.activeElement;
        const focused = element && active instanceof HTMLElement && element.contains(active) ? active : null;
        // 焦點在標題（切換開口的那個）上且是鍵盤焦點（:focus-visible）：換完內容把焦點交給新內容裡的標題。
        const toggleByKeyboard = Boolean(focused?.hasAttribute('data-bravais-seam-toggle') && focused.matches(':focus-visible'));
        const swap = (animateIn: boolean) => {
            const next = latestTargetRef.current;
            pendingInRef.current = animateIn ? { fromNone, reduced: reducedTransitions, focused, toggleByKeyboard } : null;
            setRendered({ variant: next.targetVariant, layer: next.layer, axis: next.targetAxis });
        };
        if (flipMode.startsWith('axis|')) {
            beginAxisSwitch(null);
            return undefined;
        }
        // 摺疊與展開之間不翻：開口從 0 補間、內容隨開口淡入（frame 的 contentOpacity）。降低動效時開口不補間，
        // 內容在摺疊回來時淡入。
        if (!element || flipMode !== 'flip') {
            swap(Boolean(element) && fromNone && reducedTransitions);
            return undefined;
        }
        inAnimationRef.current?.cancel();
        inAnimationRef.current = null;
        let swapped = false;
        const out = playSeamFlipOut(element, rendered.axis === 'y' ? 'x' : 'y', reducedTransitions);
        outAnimationRef.current = out;
        out.onfinish = () => {
            swapped = true;
            swap(true);
        };
        return () => {
            if (!swapped) {
                out.cancel();
                clearSeamFlipPhase(element);
            }
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fromNone 與 rendered.axis 由 renderedKey / flipMode 決定
    }, [beginAxisSwitch, contentRef, flipMode, reducedTransitions, renderedKey]);

    // 換完內容：新內容轉進來（降低動效時淡入）。轉進這一段不隨上面的 effect 清理取消：換內容本身就會讓它重跑。
    useLayoutEffect(() => {
        const pending = pendingInRef.current;
        if (pending === null) return;
        pendingInRef.current = null;
        outAnimationRef.current?.cancel();
        outAnimationRef.current = null;
        const element = contentRef.current;
        if (!element) return;
        const { focused } = pending;
        if (focused && focused.isConnected && element.contains(focused) && document.activeElement !== focused) {
            focused.focus({ preventScroll: true });
        } else if (focused && !focused.isConnected && pending.toggleByKeyboard && isFocusDropped()) {
            // fb10：用鍵盤在標題上切換了開口（完整資訊條 ↔ 書脊），舊標題隨內容解除安裝了：焦點交給新內容裡的那個標題，
            // 再按一次 Enter 就切回去（滑鼠點的不挪焦點）。
            element.querySelector<HTMLElement>('[data-bravais-seam-toggle]')?.focus({ preventScroll: true });
        }
        inAnimationRef.current = playSeamFlipIn(element, rendered.axis === 'y' ? 'x' : 'y', pending.reduced || pending.fromNone, () => { inAnimationRef.current = null; });
    }, [contentRef, rendered]);
    useEffect(() => () => {
        inAnimationRef.current?.cancel();
        outAnimationRef.current?.cancel();
    }, []);

    // 換方向途中目標又回到了縫此刻的方向：取消這次換方向，從此刻的開口補間到目標。摺疊了：合上的照樣合上（合上時換上給的
    // 錨點）；正等著錨點的不用再等。
    useLayoutEffect(() => {
        const switching = switchRef.current;
        if (axisChange || !switching) return;
        if (targetAxis === null) {
            if (switching.phase === 'waiting') {
                switchRef.current = null;
                awaitRef.current = false;
            }
            return;
        }
        if (targetAxis !== anchorAxis(anchorOf(frameRef.current))) return;
        switchRef.current = null;
        awaitRef.current = false;
        animateWidth(targetWidthRef.current, frameRef.current.openWidth);
    }, [animateWidth, axisChange, frameRef, targetAxis]);

    // 排版寬度跟著「此刻渲染的那套內容」走，不跟目標寬度走（橫的縫是排版高度）。
    useLayoutEffect(() => {
        frameRef.current.contentWidth = resolveVariantWidth(rendered.variant, viewportWidth, rendered.axis);
        renderFrame();
    }, [frameRef, renderFrame, rendered.axis, rendered.variant, viewportWidth]);

    useEffect(() => () => {
        widthAnimationRef.current?.stop();
        liftAnimationRef.current?.stop();
        switchRef.current = null;
    }, []);

    /** 自動出屏收起後，在當前視口裡裂開一道新縫（不拉回原錨點，設計稿 §5）。 */
    const reopenHere = useCallback(() => {
        if (!layer || targetWidth <= 0) return;
        const plan = planOpening(frameRef.current.center, targetWidth, null, isPoster, getShape(), targetAxis ?? 'x', tiltFor(layer));
        setAnchor(plan.anchor);
        tweenWidth(targetWidth, 0);
        tweenCamera(plan.center);
    }, [frameRef, getShape, isPoster, layer, planOpening, setAnchor, targetAxis, targetWidth, tiltFor, tweenCamera, tweenWidth]);

    /** 此刻縫本該張開卻被擠到屏外收起了（邊緣標籤在場）。 */
    const isCollapsed = useCallback(() => {
        const { anchorX: x, anchorY: y, view, center, openWidth, poster } = frameRef.current;
        if (!view || targetWidth <= 0) return false;
        const width = Math.max(openWidth, targetWidth);
        if (y !== null) return getSeamGeometryY({ anchorY: y, cameraY: center.y, openWidth: width, view }).collapsed;
        if (x === null) return false;
        return getSeamGeometry({ anchorX: x, cameraX: center.x, openWidth: width, view, edge: seamEdgeFor(poster) }).collapsed;
    }, [frameRef, targetWidth]);

    const contentWidth = resolveVariantWidth(rendered.variant, viewportWidth, rendered.axis);
    return {
        level,
        anchor,
        setAnchor,
        targetWidth,
        rendered: { variant: rendered.variant, layer: renderedLayer, width: contentWidth, axis: rendered.axis },
        /**
         * 正畫著的內容正要翻走（轉出的半圈、降低動效時的淡出）或隨換方向合上：縫把它藏起來，不可點、不進無障礙樹。
         */
        leaving: flipMode === 'flip' || flipMode.startsWith('axis|'),
        planOpening,
        isAnchorOnScreen,
        awaitAnchor,
        reopenHere,
        isCollapsed,
    };
};
