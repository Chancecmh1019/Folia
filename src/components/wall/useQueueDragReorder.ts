import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import {
    QUEUE_DRAG_THRESHOLD_PX,
    QUEUE_ISLAND_ROW_HEIGHT,
    autoScrollEdgeAt,
    resolveAutoScroll,
    resolveDropIndex,
    type QueueAutoScrollEdge,
} from './queueDragGeometry';

// src/components/wall/useQueueDragReorder.ts
// 佇列浮島（WallToolsQueueIsland）的指標拖拽排序。不用 framer 的 Reorder（它要求全部條目掛載，和虛擬列表衝突），
// 也不引入 dnd 庫：
// - 手柄上按下後把指標捕獲到浮島列表的外框（captureRef，拖拽中不會解除安裝；被拖的那一行滾出虛擬視窗被卸掉也不丟指標），
//   移動超過 4px 才開始拖；
// - pointermove 只記下最新的 clientY，計算合併進 rAF：每幀算一次落點，落點變了才 setState（React 只在跨行時渲染）；
// - 幽靈行（浮島畫的那一份）的位置直接寫 ref.style.transform，不走 React state；
// - 指標離列表上下邊緣 32px 以內時 rAF 自動滾動（最快約 14px / 幀），滾動本身也會重新算落點；從某一側的邊緣區裡
//   開始拖時那一側先不滾，離開那一區之後才啟用（resolveAutoScroll）；
// - 移動時發現主鍵已經鬆開（丟了 pointerup，例如鬆手發生在視窗外又沒捕獲到）就當作取消，不讓會話一直掛著；
// - 鬆手時按 song key 複核佇列：被拖的那首還在 from 才交給 onDrop，中途佇列變了（切歌移除、別處編輯）就放棄。
// Esc 由浮島的分層處理調 cancel()。

export type QueueDrag = { from: number; to: number };

type DragSession = {
    pointerId: number;
    from: number;
    to: number;
    songKey: string;
    startX: number;
    startY: number;
    clientY: number;
    /** 按下點離那一行頂邊的距離：幽靈行跟著指標走時保持這個抓取點。 */
    grabOffset: number;
    /** 起點所在的邊緣區（那一側的自動滾動先不啟用，離開那一區後清空）。 */
    suppressedEdge: QueueAutoScrollEdge | null;
    active: boolean;
    frame: number | null;
    target: HTMLElement;
    detach: () => void;
};

type UseQueueDragReorderOptions = {
    /** 承接指標捕獲的穩定元素（浮島的列表外框）。 */
    captureRef: RefObject<HTMLElement | null>;
    /** 列表的滾動元素（react-window List 的根）。 */
    getScrollElement: () => HTMLElement | null;
    rowCount: number;
    /** 下標 → 這首歌的 playback key（越界時 null）。 */
    keyAt: (index: number) => string | null;
    onDrop: (from: number, to: number) => void;
    rowHeight?: number;
};

export const useQueueDragReorder = ({
    captureRef,
    getScrollElement,
    rowCount,
    keyAt,
    onDrop,
    rowHeight = QUEUE_ISLAND_ROW_HEIGHT,
}: UseQueueDragReorderOptions) => {
    const [drag, setDrag] = useState<QueueDrag | null>(null);
    const sessionRef = useRef<DragSession | null>(null);
    const ghostNodeRef = useRef<HTMLElement | null>(null);
    const latest = useRef({ getScrollElement, rowCount, keyAt, onDrop, rowHeight });
    latest.current = { getScrollElement, rowCount, keyAt, onDrop, rowHeight };

    /** 幽靈行跟著指標走（相對列表視口，夾在上下各半行之內）。 */
    const placeGhost = (session: DragSession, listRect: DOMRect) => {
        const ghost = ghostNodeRef.current;
        if (!ghost) return;
        const height = latest.current.rowHeight;
        const y = Math.min(listRect.height - height / 2, Math.max(-height / 2, session.clientY - listRect.top - session.grabOffset));
        ghost.style.transform = `translate3d(0, ${y}px, 0)`;
    };

    /** 一幀：自動滾動一步、算落點（變了才 setState）、擺幽靈行；還在滾就約下一幀。 */
    const step = () => {
        const session = sessionRef.current;
        if (!session) return;
        session.frame = null;
        const element = latest.current.getScrollElement();
        if (!element) return;
        const rect = element.getBoundingClientRect();
        const { velocity, suppressedEdge } = resolveAutoScroll({
            pointerY: session.clientY,
            top: rect.top,
            bottom: rect.bottom,
            suppressedEdge: session.suppressedEdge,
        });
        session.suppressedEdge = suppressedEdge;
        let scrolled = false;
        if (velocity !== 0) {
            const before = element.scrollTop;
            element.scrollTop = before + velocity;
            scrolled = element.scrollTop !== before;
        }
        const height = latest.current.rowHeight;
        const to = resolveDropIndex({
            centerY: session.clientY - rect.top + element.scrollTop - session.grabOffset + height / 2,
            rowHeight: height,
            rowCount: latest.current.rowCount,
        });
        if (to !== session.to) {
            session.to = to;
            setDrag({ from: session.from, to });
        }
        placeGhost(session, rect);
        // 指標停在邊緣不動時也要繼續滾；滾到頭了就停，等下一次移動再續上。
        if (scrolled) schedule();
    };

    const schedule = () => {
        const session = sessionRef.current;
        if (!session || !session.active || session.frame !== null) return;
        session.frame = requestAnimationFrame(step);
    };

    /** 結束這次拖拽：commit 時複核佇列後交給 onDrop，否則只撤掉。 */
    const finish = useCallback((commit: boolean) => {
        const session = sessionRef.current;
        if (!session) return;
        sessionRef.current = null;
        session.detach();
        if (session.frame !== null) cancelAnimationFrame(session.frame);
        try {
            if (session.target.hasPointerCapture(session.pointerId)) session.target.releasePointerCapture(session.pointerId);
        } catch {
            // 元素已經不在文件裡：捕獲早就沒了。
        }
        if (!session.active) return;
        setDrag(null);
        const { keyAt: readKey, onDrop: drop, rowCount: count } = latest.current;
        if (!commit || session.from === session.to || session.to >= count) return;
        if (readKey(session.from) !== session.songKey) return;
        drop(session.from, session.to);
    }, []);

    /** 手柄上按下指標（只認主鍵 / 主指標）。 */
    const beginDrag = useCallback((index: number, event: ReactPointerEvent<HTMLElement>) => {
        if (event.button !== 0 || !event.isPrimary || sessionRef.current) return;
        const target = captureRef.current;
        const songKey = latest.current.keyAt(index);
        const row = event.currentTarget.closest<HTMLElement>('[data-queue-index]');
        if (!target || songKey === null || !row) return;
        // 不讓按下變成選字或把焦點挪到別處。
        event.preventDefault();
        try {
            target.setPointerCapture(event.pointerId);
        } catch {
            return;
        }

        const handleMove = (moveEvent: PointerEvent) => {
            const session = sessionRef.current;
            if (!session || moveEvent.pointerId !== session.pointerId) return;
            // 主鍵已經不在按著：pointerup 丟了，撤掉這次拖拽（不提交）。
            if ((moveEvent.buttons & 1) === 0) {
                finish(false);
                return;
            }
            session.clientY = moveEvent.clientY;
            if (!session.active) {
                const distance = Math.hypot(moveEvent.clientX - session.startX, moveEvent.clientY - session.startY);
                if (distance <= QUEUE_DRAG_THRESHOLD_PX) return;
                session.active = true;
                setDrag({ from: session.from, to: session.from });
            }
            schedule();
        };
        const handleUp = (upEvent: PointerEvent) => {
            if (upEvent.pointerId === sessionRef.current?.pointerId) finish(true);
        };
        const handleCancel = (cancelEvent: PointerEvent) => {
            if (cancelEvent.pointerId === sessionRef.current?.pointerId) finish(false);
        };
        // 拖拽中用滾輪滾列表：落點跟著變。
        const scrollElement = latest.current.getScrollElement();
        const scrollRect = scrollElement?.getBoundingClientRect();
        const handleScroll = () => schedule();

        target.addEventListener('pointermove', handleMove);
        target.addEventListener('pointerup', handleUp);
        target.addEventListener('pointercancel', handleCancel);
        target.addEventListener('lostpointercapture', handleCancel);
        scrollElement?.addEventListener('scroll', handleScroll, { passive: true });

        sessionRef.current = {
            pointerId: event.pointerId,
            from: index,
            to: index,
            songKey,
            startX: event.clientX,
            startY: event.clientY,
            clientY: event.clientY,
            grabOffset: event.clientY - row.getBoundingClientRect().top,
            suppressedEdge: scrollRect
                ? autoScrollEdgeAt({ pointerY: event.clientY, top: scrollRect.top, bottom: scrollRect.bottom })
                : null,
            active: false,
            frame: null,
            target,
            detach: () => {
                target.removeEventListener('pointermove', handleMove);
                target.removeEventListener('pointerup', handleUp);
                target.removeEventListener('pointercancel', handleCancel);
                target.removeEventListener('lostpointercapture', handleCancel);
                scrollElement?.removeEventListener('scroll', handleScroll);
            },
        };
    // schedule / step 是每次渲染新建的閉包，但它們只讀 ref 與 setDrag，第一次渲染的那份一直對。
    }, [captureRef, finish]);

    /** 幽靈行的 ref：掛上時立刻擺到指標處，免得第一幀出現在列表頂上。 */
    const ghostRef = useCallback((node: HTMLElement | null) => {
        ghostNodeRef.current = node;
        const session = sessionRef.current;
        const element = latest.current.getScrollElement();
        if (node && session && element) placeGhost(session, element.getBoundingClientRect());
    }, []);

    const cancel = useCallback(() => finish(false), [finish]);
    /** 此刻是否正在拖（跨過了閾值）：切歌時的自動滾動在拖拽中跳過。 */
    const isDragging = useCallback(() => sessionRef.current?.active === true, []);

    // 解除安裝（面板收起、換牆）時撤掉進行中的拖拽。
    useEffect(() => () => finish(false), [finish]);

    return { drag, beginDrag, ghostRef, cancel, isDragging };
};
