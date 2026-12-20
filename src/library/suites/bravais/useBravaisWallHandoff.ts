import { useEffect, useLayoutEffect, useRef, type MutableRefObject, type RefObject } from 'react';
import {
    cubicBezierCss,
    getWallHandoffPitchPx,
    getWallHandoffSpot,
    rectCenter,
    rectsIntersect,
    WALL_HANDOFF_FLIP_IN_MS,
    WALL_HANDOFF_FLIP_OUT_MS,
    WALL_HANDOFF_IN_EASE,
    WALL_HANDOFF_OUT_EASE,
    WALL_HANDOFF_PERSPECTIVE_PX,
    type WallHandoffRect,
} from '../../../components/wall/wallHandoff';
import { cameraFromViewCenter } from '../../../components/wall/wallView';
import {
    resolveWallHandoffRole,
    useWallHandoffStore,
    type WallHandoffMode,
    type WallHandoffPhase,
    type WallHandoffSession,
} from '../../../stores/useWallHandoffStore';
import { BRAVAIS_METRICS, BRAVAIS_SEAM_TWEEN_S } from './bravaisConstants';
import type { BravaisDisplay } from './bravaisDisplay';
import type { BravaisFrameState } from './useBravaisFrame';

// src/library/suites/bravais/useBravaisWallHandoff.ts
// bravais 這面牆在翻牌交接裡的一半（設計稿 §7「進入佇列」；協議在 app 層的 useWallHandoffStore，時間表在 wall 的
// wallHandoff）。stage 以「首頁牆」登記 peer（此刻能不能交接：畫著、可互動、當前層歸它），然後按會話階段動：
// - 進 Lattice（這面牆離開，role = out）：closing 時縫合上（開口補間到 0）、窗關上（透光檔在牆面之下墊一層實色的
//   veil，0.2s 淡入；全透明檔的磁貼因此也成了實色），合上後量好起點（聚焦卡 / 鍵盤焦點 / 視口中心）與對齊資訊報回去；
//   flipping 時視口裡的每張磁貼按到起點的距離錯開翻出半圈（WAAPI，只轉內容層，fill forwards 停在側立），翻完整面解除安裝。
// - 回資料庫牆（這面牆進來，role = in）：掛上時磁貼全部藏著（data-wall-handoff-hold）、縫合著、veil 蓋著；畫好之後報
//   準備好（同時報有沒有窗，visualizer 趕在窗開啟之前裝上）；flipping 時每張磁貼等到「同一位置上 Lattice 翻出半圈之後」
//   翻進來（fill backwards 在等待期間保持側立）；opening 時縫張開、veil 淡出，正在播放那首（fb3）同時展開（2026-10-10，
//   之前等會話結束才展開，節奏拖沓）；會話結束後牆才算落定。
// - 降低動態效果（mode = fade）：這面牆什麼都不做，Lattice 整層淡入蓋上 / 淡出露出。
// 交接期間牆不接指標、不接鍵盤（stage 據 role 關掉 active），根節點掛 data-wall-handoff 與階段，stage 視為 settling。
// 動畫只動 transform / opacity；DOM 讀寫只在階段切換的那一刻各一次（量起點、給視口裡的磁貼排動畫），沒有逐幀工作。

export type BravaisWallHandoffState = {
    role: 'in' | 'out' | null;
    mode: WallHandoffMode | null;
    phase: WallHandoffPhase | null;
    /** 縫的開口此刻要合上（stage 把開口目標換成 0）。 */
    seamClosed: boolean;
    /** 透光檔牆面之下的實色 veil 蓋著（窗關上）。 */
    veilOn: boolean;
    /** 根節點的顆粒與暗角此刻交給 Lattice 畫（兩面牆疊著時只留上面那層的一份）。 */
    overlaysOff: boolean;
    /** 磁貼先藏著，等開翻（回資料庫牆、還沒開翻）。 */
    hold: boolean;
};

/**
 * 會話此刻要這面牆擺成什麼樣（純計算）。stage 在縫的 hook 之前就要用它（開口目標），所以與下面排動畫的 hook 分開。
 * 顆粒與暗角：兩面牆疊著時只留上面那層（Lattice）的一份——進 Lattice 的 closing 裡 Lattice 的那份關著、這面牆的照常；
 * 開翻起換過來；回資料庫牆時這面牆在 Lattice 之下，開翻前後都交給 Lattice，opening（Lattice 已解除安裝）起才回來。
 */
export const resolveBravaisWallHandoffState = (session: WallHandoffSession | null): BravaisWallHandoffState => {
    const role = resolveWallHandoffRole(session, 'home');
    const flip = session?.mode === 'flip';
    const phase = session?.phase ?? null;
    const closed = flip && (role === 'out' || (role === 'in' && phase !== 'opening'));
    return {
        role,
        mode: session?.mode ?? null,
        phase,
        seamClosed: closed,
        veilOn: closed,
        overlaysOff: flip && (phase === 'flipping' || (role === 'in' && phase === 'waiting')),
        hold: flip && role === 'in' && phase === 'waiting',
    };
};

const rotation = (degrees: number) => `perspective(${WALL_HANDOFF_PERSPECTIVE_PX}px) rotateY(${degrees}deg)`;
const OUT_EASE = cubicBezierCss(WALL_HANDOFF_OUT_EASE);
const IN_EASE = cubicBezierCss(WALL_HANDOFF_IN_EASE);
/** veil 淡入 / 淡出（與 bravais.css 的 .bravais-handoff-veil 一致）。 */
const VEIL_FADE_MS = 200;
/** 回資料庫牆：層還在載入時最多等這麼久就開翻（資料隨後到達時照常翻牌）。 */
const LOADING_GRACE_MS = 500;
/**
 * 回資料庫牆、牆上有窗時：報了「有窗」之後 App 才裝 visualizer（Pixi 初始化是主執行緒上的一大塊），從掛上起至少等這麼久
 * 再開翻，讓那一塊落在 Lattice 還靜止的時候，而不是落在 Lattice 海報翻出（Framer 逐幀）的途中。
 */
const SEE_THROUGH_SETTLE_MS = 280;
/** 回正的補間比縫合上晚起步不到一幀：量位置前多等這麼久（兩幀）。 */
const TILT_SETTLE_SLACK_MS = 34;

/**
 * 進 Lattice · closing 要等多久再量磁貼的位置：縫合上（開口補間）、veil 蓋上，以及整層回正——歌單的資訊條、海報在場時
 * 整層傾斜著，縫合上時一起回正（useBravaisTilt 的 quickOut，同一個時長），多等兩幀讓它落定；量位置、給對齊點都按沒傾斜的
 * 牆算。降低動態效果時都不等。
 */
export const handoffCloseWaitMs = ({ openWidth, tiltDeg, seeThrough, reducedMotion }: { openWidth: number; tiltDeg: number; seeThrough: boolean; reducedMotion: boolean }) => {
    if (reducedMotion) return 0;
    const seamMs = openWidth > 0.5 ? BRAVAIS_SEAM_TWEEN_S * 1000 : 0;
    const veilMs = seeThrough ? VEIL_FADE_MS : 0;
    const tiltMs = Math.abs(tiltDeg) >= 0.001 ? BRAVAIS_SEAM_TWEEN_S * 1000 + TILT_SETTLE_SLACK_MS : 0;
    return Math.max(seamMs, veilMs, tiltMs);
};

const toRect = (rect: DOMRect): WallHandoffRect => ({ x: rect.left, y: rect.top, width: rect.width, height: rect.height });

const viewportRect = (): WallHandoffRect => ({ x: 0, y: 0, width: window.innerWidth, height: window.innerHeight });

/** 視口裡的磁貼（外框與內容層）：只給看得見的排動畫。 */
const visibleTiles = (root: HTMLElement) => {
    const viewport = viewportRect();
    const tiles: Array<{ face: HTMLElement; rect: WallHandoffRect }> = [];
    for (const tile of root.querySelectorAll<HTMLElement>('.bravais-tile')) {
        const face = tile.firstElementChild;
        if (!(face instanceof HTMLElement)) continue;
        const rect = toRect(tile.getBoundingClientRect());
        if (rect.width <= 0 || rect.height <= 0 || !rectsIntersect(rect, viewport)) continue;
        tiles.push({ face, rect });
    }
    return tiles;
};

export const useBravaisWallHandoff = ({
    session,
    rootRef,
    frameRef,
    display,
    canHandoff,
    seeThrough,
    reducedMotion,
    reducedTransitions,
    expandedSlotKey,
    focusedRef,
}: {
    /** 當前的交接會話（stage 已經訂閱了 store，直接交進來）。 */
    session: WallHandoffSession | null;
    rootRef: RefObject<HTMLElement | null>;
    frameRef: MutableRefObject<BravaisFrameState>;
    display: BravaisDisplay | null;
    /** 此刻能交接：畫著、可互動、當前層歸 bravais。 */
    canHandoff: boolean;
    /** 牆上有窗（部分透明 / 全透明檔）。 */
    seeThrough: boolean;
    /** 相機與縫的補間降級（lattice 一面）。 */
    reducedMotion: boolean;
    /** 換層轉場降級（bravaisMotion）：交接也換成淡入淡出交叉。 */
    reducedTransitions: boolean;
    expandedSlotKey: string | null;
    focusedRef: MutableRefObject<string | null>;
}): void => {
    const role = resolveWallHandoffRole(session, 'home');
    const flip = session?.mode === 'flip';
    const phase = session?.phase ?? null;
    const sessionId = session?.id ?? null;

    // 首頁牆的 peer：director 在檢視切換那一刻問它（讀最新的值，不隨渲染重登記）。
    const latestRef = useRef({ canHandoff, seeThrough, reducedTransitions, expandedSlotKey });
    latestRef.current = { canHandoff, seeThrough, reducedTransitions, expandedSlotKey };
    useEffect(() => useWallHandoffStore.getState().registerHomePeer({
        canHandoff: () => latestRef.current.canHandoff,
        seeThrough: () => latestRef.current.seeThrough,
        reduced: () => latestRef.current.reducedTransitions,
    }), []);

    const animationsRef = useRef<Animation[]>([]);
    const cancelAnimations = () => {
        for (const animation of animationsRef.current) animation.cancel();
        animationsRef.current = [];
    };
    // 會話沒了（放完、被放棄）或換了一次：上一次排的翻牌全部撤掉（離開時放棄 = 磁貼回正；進來時早已放完）。
    useLayoutEffect(() => cancelAnimations, [sessionId]);

    // 進 Lattice · closing：等縫合上、veil 蓋上，量好起點與對齊資訊報回去。
    useEffect(() => {
        if (role !== 'out' || !flip || phase !== 'closing' || sessionId === null) return undefined;
        const waitMs = handoffCloseWaitMs({ openWidth: frameRef.current.openWidth, tiltDeg: frameRef.current.tiltDeg, seeThrough, reducedMotion });
        let frame: number | null = null;
        const timer = setTimeout(() => {
            frame = requestAnimationFrame(() => {
                frame = null;
                const root = rootRef.current;
                const { view, center } = frameRef.current;
                if (!root || !view) {
                    useWallHandoffStore.getState().markHomeReady(sessionId);
                    return;
                }
                const rootRect = root.getBoundingClientRect();
                const originKey = latestRef.current.expandedSlotKey ?? focusedRef.current;
                const originTile = originKey
                    ? root.querySelector<HTMLElement>(`[data-bravais-slot="${CSS.escape(originKey)}"]`)
                    : null;
                const originRect = originTile ? toRect(originTile.getBoundingClientRect()) : null;
                const usable = originRect && rectsIntersect(originRect, viewportRect()) ? originRect : null;
                // 縫合上之後兩半牆的偏移都是 0：世界原點（塊角）在客戶區裡的位置就是相機的平移。
                const camera = cameraFromViewCenter(center, view);
                useWallHandoffStore.getState().markHomeReady(sessionId, {
                    origin: usable ? rectCenter(usable) : rectCenter(toRect(rootRect)),
                    align: {
                        card: latestRef.current.expandedSlotKey && usable ? usable : null,
                        gridPoint: { x: rootRect.left + camera.x, y: rootRect.top + camera.y },
                    },
                });
            });
        }, waitMs);
        return () => {
            clearTimeout(timer);
            if (frame !== null) cancelAnimationFrame(frame);
        };
    }, [flip, focusedRef, frameRef, phase, reducedMotion, role, rootRef, seeThrough, sessionId]);

    // 回資料庫牆 · waiting：一掛上就報有沒有窗（visualizer 早一點裝上）；畫好了（層不在載入，或等夠了）報準備好。
    useEffect(() => {
        if (role !== 'in' || phase !== 'waiting' || sessionId === null) return;
        useWallHandoffStore.getState().reportSeeThrough(sessionId, seeThrough);
    }, [phase, role, seeThrough, sessionId]);
    const mountedAtRef = useRef(typeof performance !== 'undefined' ? performance.now() : 0);
    const viewReady = Boolean(display);
    const loading = Boolean(display?.layer.wall?.loading);
    useEffect(() => {
        if (role !== 'in' || phase !== 'waiting' || sessionId === null || !viewReady) return undefined;
        let frame: number | null = null;
        const report = () => {
            // 再等一幀：這一次提交裡掛上的磁貼先畫出來（藏著），開翻時才排得到它們。
            frame = requestAnimationFrame(() => {
                frame = null;
                useWallHandoffStore.getState().markHomeReady(sessionId, {
                    seeThrough: latestRef.current.seeThrough,
                    reduced: latestRef.current.reducedTransitions,
                });
            });
        };
        const now = performance.now();
        const waitMs = Math.max(
            loading ? mountedAtRef.current + LOADING_GRACE_MS - now : 0,
            latestRef.current.seeThrough ? mountedAtRef.current + SEE_THROUGH_SETTLE_MS - now : 0,
            0,
        );
        const timer = setTimeout(report, waitMs);
        return () => {
            clearTimeout(timer);
            if (frame !== null) cancelAnimationFrame(frame);
        };
    }, [loading, phase, role, sessionId, viewReady]);

    // flipping：給視口裡的磁貼排半圈翻牌（離開時翻出、進來時等同一位置上 Lattice 翻出之後再翻進）。
    useLayoutEffect(() => {
        if (!session || !flip || session.phase !== 'flipping' || role === null) return;
        const root = rootRef.current;
        const { view } = frameRef.current;
        const { origin, startedAt } = session;
        if (!root || !view || !origin || startedAt === null) return;
        cancelAnimations();
        const pitchPx = getWallHandoffPitchPx(BRAVAIS_METRICS, view.scale);
        const now = performance.now();
        const animations: Animation[] = [];
        for (const { face, rect } of visibleTiles(root)) {
            const spot = getWallHandoffSpot(rect, origin, pitchPx);
            animations.push(role === 'out'
                ? face.animate(
                    [{ transform: rotation(0) }, { transform: rotation(90 * spot.direction) }],
                    { duration: WALL_HANDOFF_FLIP_OUT_MS, delay: Math.max(0, startedAt + spot.outAt - now), easing: OUT_EASE, fill: 'forwards' },
                )
                : face.animate(
                    [{ transform: rotation(-90 * spot.direction) }, { transform: rotation(0) }],
                    { duration: WALL_HANDOFF_FLIP_IN_MS, delay: Math.max(0, startedAt + spot.inAt - now), easing: IN_EASE, fill: 'backwards' },
                ));
        }
        animationsRef.current = animations;
    // 只在進入 flipping 的那一次排（會話物件的其他欄位不變）。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [flip, phase, role, sessionId]);

    useLayoutEffect(() => () => cancelAnimations(), []);
};
