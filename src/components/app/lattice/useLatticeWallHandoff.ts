import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MutableRefObject, type RefObject } from 'react';
import { getPitch, type ReflowTile, type WallMetrics } from '../../wall/layout';
import type { LatticeCamera } from '../../wall/useWallCameraPan';
import {
    getWallHandoffSpot,
    rectCenter,
    resolveWallHandoffAlignment,
    type WallHandoffRect,
} from '../../wall/wallHandoff';
import {
    resolveWallHandoffRole,
    useWallHandoffStore,
    type WallHandoffSession,
} from '../../../stores/useWallHandoffStore';
import type { QueueInstance } from '../../wall/layout';
import type { ActiveLatticePoster } from './useLatticePlaybackFocus';

// src/components/app/lattice/useLatticeWallHandoff.ts
// Lattice 這面牆在翻牌交接裡的一半（設計稿 §7「進入佇列」；協議在 stores/useWallHandoffStore，時間表在 wall/wallHandoff）。
// - 進 Lattice（這面牆進來，role = in）：掛上就不跑自己的入場波次（抬起落下），海報全部側立（hold）；量好尺寸、擺好正在
//   播放那首的相機後報準備好；開翻那一刻先把相機對齊資料庫牆（兩邊都有展開的卡時兩張卡重合，否則只對齊格線、挪動不超過
//   半格），再讓每張海報等到同一位置上資料庫牆翻出半圈之後翻進來。
// - 回資料庫牆（這面牆離開，role = out）：登記的 peer 給出波次起點（展開 / 鍵盤聚焦的海報，沒有就視口中心）；開翻後每張海報
//   按到起點的距離翻出半圈，翻完 App 把整層卸掉（不再淡出）。
// - 降低動態效果（mode = fade）：海報不翻，進來時也不跑入場波次（整層由 App 淡入淡出）。
// 每張海報的排期按「會話 + 階段 + 是否已對齊」快取：同一段裡重渲染拿到的是同一個物件，海報的 memo 不被打破、動畫不重啟。

export type LatticePosterHandoff =
    | { kind: 'hold' }
    | { kind: 'in'; delay: number; direction: -1 | 1 }
    | { kind: 'out'; delay: number; direction: -1 | 1 }
    | { kind: 'static' };

const HOLD: LatticePosterHandoff = { kind: 'hold' };
const STATIC: LatticePosterHandoff = { kind: 'static' };

type PosterRect = Omit<ReflowTile, 'instanceId'>;

export const useLatticeWallHandoff = ({
    containerRef,
    cameraRef,
    applyCamera,
    measured,
    metrics,
    activePoster,
    layout,
    focused,
    waitingForFocus,
}: {
    containerRef: RefObject<HTMLDivElement | null>;
    cameraRef: MutableRefObject<LatticeCamera>;
    applyCamera: (camera: LatticeCamera, updateBounds?: boolean) => void;
    measured: boolean;
    metrics: WallMetrics;
    activePoster: ActiveLatticePoster | null;
    layout: ReadonlyMap<string, PosterRect>;
    focused: QueueInstance | null;
    /** 正在播放那首該展開、但播放跟隨還沒把它擺出來（進來時等它，相機才是最終的樣子）。 */
    waitingForFocus: boolean;
}) => {
    const session = useWallHandoffStore(state => state.session);
    const role = resolveWallHandoffRole(session, 'lattice');
    const flip = session?.mode === 'flip';
    const phase = session?.phase ?? null;
    const sessionId = session?.id ?? null;

    /** 世界矩形 → 客戶區矩形（容器的位置 + 相機）。 */
    const toClient = useCallback((rect: PosterRect, origin?: DOMRect): WallHandoffRect => {
        const box = origin ?? containerRef.current?.getBoundingClientRect();
        const camera = cameraRef.current;
        return {
            x: (box?.left ?? 0) + camera.x + rect.x * camera.scale,
            y: (box?.top ?? 0) + camera.y + rect.y * camera.scale,
            width: rect.width * camera.scale,
            height: rect.height * camera.scale,
        };
    }, [cameraRef, containerRef]);

    // Lattice 的 peer：回資料庫牆時波次從展開 / 鍵盤聚焦的那張海報開始。
    const latestRef = useRef({ activePoster, layout, focused });
    latestRef.current = { activePoster, layout, focused };
    useEffect(() => useWallHandoffStore.getState().registerLatticePeer({
        getOrigin: () => {
            const { activePoster: active, layout: rects, focused: keyboard } = latestRef.current;
            const rect = active ? rects.get(active.instance.instanceId) ?? active.instance : keyboard;
            return rect && containerRef.current ? rectCenter(toClient(rect)) : null;
        },
    }), [containerRef, toClient]);

    // 進 Lattice · closing：量好尺寸、正在播放那首擺好之後報準備好（淡入淡出交叉也等這一步再淡入）。
    useEffect(() => {
        if (role !== 'in' || phase !== 'closing' || sessionId === null || !measured || waitingForFocus) return;
        useWallHandoffStore.getState().markLatticeReady(sessionId);
    }, [measured, phase, role, sessionId, waitingForFocus]);

    // 進 Lattice · 開翻：先對齊相機（這時海報全都側立著，挪相機看不見），對齊之後海報才排翻進的時刻。
    const [alignedId, setAlignedId] = useState<number | null>(null);
    useLayoutEffect(() => {
        if (!session || role !== 'in' || !flip || session.phase !== 'flipping' || !measured || alignedId === session.id) return;
        const box = containerRef.current?.getBoundingClientRect();
        const { align } = session;
        if (box && align) {
            const camera = cameraRef.current;
            const latticeCard = activePoster
                ? toClient(layout.get(activePoster.instance.instanceId) ?? activePoster.instance, box)
                : null;
            const shift = resolveWallHandoffAlignment({
                homeCard: align.card,
                latticeCard,
                homeGridPoint: align.gridPoint,
                latticeGridPoint: { x: box.left + camera.x, y: box.top + camera.y },
                pitchPx: getPitch(metrics) * camera.scale,
            });
            if (Math.abs(shift.x) > 0.01 || Math.abs(shift.y) > 0.01) {
                applyCamera({ ...camera, x: camera.x + shift.x, y: camera.y + shift.y }, true);
            }
        }
        setAlignedId(session.id);
    }, [activePoster, alignedId, applyCamera, cameraRef, containerRef, flip, layout, measured, metrics, role, session, toClient]);

    const aligned = session !== null && alignedId === session.id;
    const cacheKey = `${sessionId ?? ''}|${phase ?? ''}|${session?.mode ?? ''}|${aligned}`;
    const cacheRef = useRef<{ key: string; box: DOMRect | null; posters: Map<string, LatticePosterHandoff | null> }>({
        key: '',
        box: null,
        posters: new Map(),
    });
    if (cacheRef.current.key !== cacheKey) cacheRef.current = { key: cacheKey, box: null, posters: new Map() };

    /** 一張海報此刻的交接排期；不在交接裡為 null。 */
    const getPosterHandoff = (instanceId: string, rect: PosterRect): LatticePosterHandoff | null => {
        if (!session || role === null) return null;
        if (!flip) return role === 'in' ? STATIC : null;
        const cache = cacheRef.current;
        const cached = cache.posters.get(instanceId);
        if (cached !== undefined) return cached;
        let value: LatticePosterHandoff | null;
        const { origin, startedAt } = session;
        const started = session.phase !== 'closing' && session.phase !== 'waiting' && origin !== null && startedAt !== null;
        if (role === 'in' && (!started || !aligned)) {
            value = HOLD;
        } else if (!started) {
            value = null;
        } else {
            cache.box ??= containerRef.current?.getBoundingClientRect() ?? null;
            const camera = cameraRef.current;
            const spot = getWallHandoffSpot(toClient(rect, cache.box ?? undefined), origin!, getPitch(metrics) * camera.scale);
            const now = performance.now();
            const at = role === 'in' ? spot.inAt : spot.outAt;
            value = { kind: role, delay: Math.max(0, startedAt! + at - now) / 1000, direction: spot.direction };
        }
        cache.posters.set(instanceId, value);
        return value;
    };

    return {
        role,
        session: session as WallHandoffSession | null,
        /** 進來的這一面不跑自己的入場波次（翻牌或整層淡入代替了它）。 */
        suppressEntrance: role === 'in',
        getPosterHandoff,
    };
};
