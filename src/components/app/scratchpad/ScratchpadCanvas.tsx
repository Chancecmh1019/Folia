import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SquareCheck, X } from 'lucide-react';
import ScratchpadCard, { type CanvasEntry, type CardMotion, type CardVariant } from './ScratchpadCard';
import ScratchpadGroupHeader from './ScratchpadGroupHeader';
import {
    CONTENT_EDGE,
    DEFAULT_SPACING,
    cardRect,
    cardSize,
    columnsFor,
    dropIndexAt,
    gridHeight,
    previewSlots,
    rectFromPoints,
    rectsIntersect,
    slotPosition,
    type Point,
    type Rect,
    type Spacing,
} from './canvasLayout';
import { clientToLocal } from './scratchpadTilt';
import ScratchpadCanvasSide, { type CanvasSide, type JumpTarget } from './ScratchpadCanvasSide';
import type { ScratchpadShapeKind } from './scratchpadLook';
import type { ScratchpadAction } from './scratchpadModel';

export type { CanvasSide } from './ScratchpadCanvasSide';

// src/components/app/scratchpad/ScratchpadCanvas.tsx
// 抽屜展開後的卡片畫布（設計稿 plan/scratchpad-spec.md「畫布的互動細則」），速記簿、播放歷史、播放佇列三頁共用：
// 分組、組頭按鈕、選中後的選單、能不能拖都由呼叫方給。每組一塊卡片網格：
// - 拖動（滑鼠、筆；只有給了 onMove 時）：按下卡片走過 4px 才算拖；卡片跟著指標走（直接寫它的 MotionValue），同組其餘卡片
//   即時讓出落點；鬆手吸附到最近的索引位（onMove）。拖的是已選中的卡時，同組選中的一起挪；卡片不跨組。
// - 拖動（觸屏）：手指按住卡片不動 0.4 秒拿起來（輕震一下），之後和滑鼠一樣拖；沒拿起來之前手指一劃就是滾動畫布。
//   拿起來之後畫布不再跟著手指滾（touchmove 被攔下）。
// - 框選：在空白處按下拖出矩形，碰到的卡片選中；Shift / Ctrl 追加。單擊卡片選它一張，Ctrl 單擊切換，Shift 單擊選到上一次點的那張。
//   觸屏上沒有框選：已經有選中的卡時，點一下卡片是加選 / 取消（手機上多選的習慣），沒有時點一下選它一張。
// - 選中後在選中的卡片上方浮出一個選單（按鈕由呼叫方給）與「取消選擇」；拖動、框選進行中先收起，滾動時留在看得見的地方。
//   Delete 交給 onDelete，Ctrl+A 全選，Esc 先取消選擇、再交給抽屜收起。
// - 卡片多（播放佇列可能上千首）時只掛看得見的那幾行附近的卡片：滾動時按 400px 一檔換，檔沒變不重渲染。
// 指標移動裡只 set MotionValue 和直接改框選框的樣式；進 React state 的只有離散的落點序號、選擇集與可見的那一檔（變了才 set）。
// - 傾斜（tilt，展開整頁那張轉了 4° 的紙）：指標的螢幕座標先換算到網格、內容自己的座標裡再算（scratchpadTilt），
//   位置一律用 offsetTop / offsetLeft 與滾動量，不拿外接框相減（轉過的元素外接框是斜的）。框選框是紙上的矩形，跟著紙一起斜
//   （使用者定，2026-11-07；原來是螢幕方向的）：起點與指標都換成內容座標，兩點圍成的矩形直接和卡片比。浮動選單在內容裡，也跟著紙斜。
// - 跳到欄與操作提示（side）：展開整頁時畫在卡片右邊那一列；跳到欄按組（只有一組時按一段段）滾過去。
// - 點開（onActivate，「時刻」頁）：給了它時，單擊卡片（不帶 Ctrl / Shift，觸屏上沒有選中的卡時）是開啟這一首，不是選它；
//   多選照舊用框選、Ctrl 單擊、Shift 單擊（Shift 單擊沒有起點時選它一張、記成起點，不開啟）。
// - 卡片封面上的「評論」鈕（onComment，速記簿、播放歷史、播放佇列三頁）：看這首的評論與標籤。


export type CanvasGroup<E extends CanvasEntry = CanvasEntry> = {
    key: string;
    label: string;
    entries: E[];
    /** 組頭上「選中本組」之後的按鈕。 */
    buttons?: ScratchpadAction[];
    /** 組頭前面的幾何體（展開整頁）。 */
    mark?: ScratchpadShapeKind;
    /** 組頭裡大號的字（播放歷史那一天是幾號），寫在名字前面。 */
    lead?: string;
    /** 跳到欄裡這一組的短名字（預設用 label）。 */
    jumpLabel?: string;
};

type ScratchpadCanvasProps<E extends CanvasEntry> = {
    groups: CanvasGroup<E>[];
    freshKeys?: ReadonlySet<string>;
    ariaLabel: string;
    testId?: string;
    /** 卡片上播放鈕的名字。 */
    playLabel: string;
    onPlay: (entry: E) => void;
    /** 有它才能拖：把 keys（同一組）挪到組裡剩下的卡之間第 targetIndex 個位置。 */
    onMove?: (groupKey: string, keys: string[], targetIndex: number) => void;
    /** 一次拖動開始 / 結束（不論有沒有放下；放下時 onMove 在結束之後）。 */
    onDragStart?: () => void;
    onDragEnd?: () => void;
    /** 有選中時按 Delete。 */
    onDelete?: (entries: E[]) => void;
    /** 選中後浮動選單裡的按鈕。 */
    selectionActions: (entries: E[]) => ScratchpadAction[];
    /** 沒有選擇時按 Esc：交給抽屜（收回列表）。 */
    onEscape: () => void;
    spacing?: Spacing;
    /** 開啟時把這張卡滾到看得見的地方（播放佇列里正在播的那首）。 */
    focusKey?: string;
    /** 卡片畫成哪一種（展開整頁：筆記本 / 相片 / 膠片）。 */
    variant?: CardVariant;
    /** 畫布所在的紙轉了幾度（展開整頁 4°，降低動態效果時 0）。 */
    tilt?: number;
    /** 卡片右邊的跳到欄與操作提示（展開整頁）。 */
    side?: CanvasSide;
    /** 膠片里正在播的那一格片邊印的字。 */
    currentLabel?: string;
    /** 單擊卡片是開啟它（見檔案頭）。 */
    onActivate?: (entry: E) => void;
    /** 卡片封面上的「評論」鈕。 */
    onComment?: (entry: E) => void;
    commentLabel?: string;
};

/** 按下之後走過這麼遠才算拖（以內是點選）。 */
const DRAG_THRESHOLD = 4;
/** 手指按住卡片多久拿起來。 */
const LONG_PRESS_MS = 400;
/** 手指按住期間走過這麼遠就算在滾動（拿起來之前）。比滑鼠的門檻寬：手指按著總會抖一點。 */
const TOUCH_SLOP = 10;
/** 一起被拖的幾張卡錯開疊放的距離。 */
const STACK_OFFSET = 6;
/** 一起拖的卡最多畫幾張疊在指標下（其餘的只在按下那張的角標上算個數）。 */
const STACK_VISIBLE = 5;
/** 浮動選單與選中卡片之間的空隙，以及它離畫布內容上邊至少要留出的高度（不夠就放到卡片下面）。 */
const MENU_GAP = 8;
const MENU_ROOM_ABOVE = 52;
/** 只掛看得見的卡片：可見範圍上下各多掛這麼高，按這麼大一檔換。 */
const WINDOW_OVERSCAN = 800;
const WINDOW_STEP = 400;

type Press = {
    entry: CanvasEntry;
    groupKey: string;
    pointerId: number;
    start: Point;
    /** 指標相對卡片左上角的位置（拖動時保持不變）。 */
    grab: Point;
    modifiers: { shift: boolean; toggle: boolean };
    dragging: boolean;
    /** 手指按的：拿起來之前一劃就是滾動；拿起來要按住 LONG_PRESS_MS。 */
    isTouch: boolean;
    /** 手指按住時等著拿起來的計時器。 */
    longPress?: number;
};

/**
 * moving 是要挪的全部卡；跟著指標走、畫出來的只有 stack（按下的那張在最前，再疊幾張）：選了幾百張一起拖時，
 * 不掛幾百張卡、不每次移動寫幾百個 MotionValue。其餘要挪的卡在拖動期間不畫，鬆手後在新格子裡掛回來。
 */
type Drag = { groupKey: string; moving: ReadonlySet<string>; stack: readonly string[]; dropIndex: number };

type Marquee = {
    pointerId: number;
    start: Point;
    base: ReadonlySet<string>;
    moved: boolean;
    /** 鬆手時沒拖就收回（按下時沒有選中什麼、不是加選、不在組頭上）。 */
    collapses: boolean;
    /** 框選開始時各組網格原點（內容座標）與它們的條目。 */
    grids: { origin: Point; keys: string[] }[];
    /** 還沒處理的最近一次指標位置（視口座標）：指標事件可能一幀來好幾次（高回報率的滑鼠上千次每秒），每幀只算一次。 */
    pending: { clientX: number; clientY: number } | null;
    frame: number;
};

/** 浮動選單落在哪：選中卡片的外框中線上，外框上方（或放不下時下方）。內容座標。 */
type MenuAnchor = { centerX: number; y: number; placement: 'above' | 'below' };

/** 掛卡片的那一檔（內容座標）。 */
type Band = { top: number; bottom: number };


const NO_KEYS: ReadonlySet<string> = new Set();

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every(key => b.has(key));

const bandOf = (scrollTop: number, height: number): Band => ({
    top: Math.floor((scrollTop - WINDOW_OVERSCAN) / WINDOW_STEP) * WINDOW_STEP,
    bottom: Math.ceil((scrollTop + height + WINDOW_OVERSCAN) / WINDOW_STEP) * WINDOW_STEP,
});

function ScratchpadCanvas<E extends CanvasEntry>({
    groups,
    freshKeys = NO_KEYS,
    ariaLabel,
    testId = 'scratchpad-canvas',
    playLabel,
    onPlay,
    onMove,
    onDragStart,
    onDragEnd,
    onDelete,
    selectionActions,
    onEscape,
    spacing = DEFAULT_SPACING,
    focusKey,
    variant,
    tilt = 0,
    side,
    currentLabel,
    onActivate,
    onComment,
    commentLabel,
}: ScratchpadCanvasProps<E>) {
    const { t } = useTranslation();
    const scrollRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const marqueeRef = useRef<HTMLDivElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const gridRefs = useRef(new Map<string, HTMLDivElement>());
    const motions = useRef(new Map<string, CardMotion>());
    const pressRef = useRef<Press | null>(null);
    // 拖動狀態的即時值（指標事件裡讀寫），drag state 只是它的離散快照，用來重排讓位的卡片。
    const dragRef = useRef<Drag | null>(null);
    const marqueeStateRef = useRef<Marquee | null>(null);
    const anchorRef = useRef<string | null>(null);

    const [columns, setColumns] = useState(1);
    const [drag, setDrag] = useState<Drag | null>(null);
    const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
    const [isBoxSelecting, setIsBoxSelecting] = useState(false);
    const [menu, setMenu] = useState<MenuAnchor | null>(null);
    // 畫布滾動、改變大小時加一：浮動選單據此重新落位（只在有選中時才加，免得滾動時整塊畫布跟著重渲染）。
    const [viewTick, setViewTick] = useState(0);
    const [band, setBand] = useState<Band>(() => bandOf(0, typeof window === 'undefined' ? 1200 : window.innerHeight));
    // 各組網格的頂邊（內容座標）：只掛看得見的卡片時按它算每一行在哪。
    const [gridTops, setGridTops] = useState<ReadonlyMap<string, number>>(() => new Map());
    const hasSelectionRef = useRef(false);
    hasSelectionRef.current = selected.size > 0;

    const entries = useMemo(() => groups.flatMap(group => group.entries), [groups]);
    const groupOf = useMemo(() => {
        const map = new Map<string, CanvasGroup<E>>();
        for (const group of groups) for (const entry of group.entries) map.set(entry.key, group);
        return map;
    }, [groups]);

    // 計時器裡（手指按住 0.4 秒之後）讀的是這一刻的值，不是按下那一刻的。
    const latest = useRef({ groupOf, columns, selected, spacing, onMove, onDragStart, onDragEnd, tilt, onActivate });
    latest.current = { groupOf, columns, selected, spacing, onMove, onDragStart, onDragEnd, tilt, onActivate };
    const card = cardSize(spacing);

    // 條目被移走（這裡刪的、別處刪的）時，選擇裡也去掉它們。
    useEffect(() => {
        setSelected(current => {
            const next = new Set([...current].filter(key => groupOf.has(key)));
            return next.size === current.size ? current : next;
        });
    }, [groupOf]);

    // 列數隨畫布寬度：ResizeObserver 裡只在列數真的變了時 set。
    useLayoutEffect(() => {
        const element = scrollRef.current;
        if (!element) return;
        const measure = () => {
            // 藏起來（display: none）時寬度是 0：不當成一列，免得回來時所有卡片從一列彈回網格。
            if (element.clientWidth === 0) return;
            const next = columnsFor(element.clientWidth - (latest.current.spacing.edge ?? CONTENT_EDGE) * 2, latest.current.spacing);
            setColumns(current => (current === next ? current : next));
            const nextBand = bandOf(element.scrollTop, element.clientHeight);
            setBand(current => (current.top === nextBand.top && current.bottom === nextBand.bottom ? current : nextBand));
            if (hasSelectionRef.current) setViewTick(current => current + 1);
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    // 各組網格的頂邊：組、列數變了（網格高度跟著變）之後量一次，變了才 set。
    useLayoutEffect(() => {
        const next = new Map<string, number>();
        for (const group of groups) {
            const grid = gridRefs.current.get(group.key);
            if (grid) next.set(group.key, grid.offsetTop);
        }
        setGridTops(current => (
            current.size === next.size && [...next].every(([key, top]) => current.get(key) === top) ? current : next
        ));
    }, [columns, groups]);

    /** focusKey 那張卡在內容座標裡的頂邊（還沒量到網格時是 null）。 */
    const focusTop = useCallback((): number | null => {
        if (!focusKey) return null;
        const group = groupOf.get(focusKey);
        const gridTop = group ? gridTops.get(group.key) : undefined;
        if (!group || gridTop === undefined) return null;
        const index = group.entries.findIndex(entry => entry.key === focusKey);
        return gridTop + slotPosition(index, columns, spacing).y;
    }, [columns, focusKey, gridTops, groupOf, spacing]);

    // 開啟時滾到 focusKey 那張卡（量到網格頂邊之後，只做一次）：它落在可視高度的三分之一處。
    const didFocusRef = useRef(false);
    useLayoutEffect(() => {
        if (didFocusRef.current || !focusKey) return;
        const group = groupOf.get(focusKey);
        const scroller = scrollRef.current;
        const gridTop = group ? gridTops.get(group.key) : undefined;
        if (!group || !scroller || gridTop === undefined) return;
        didFocusRef.current = true;
        const index = group.entries.findIndex(entry => entry.key === focusKey);
        const top = gridTop + slotPosition(index, columns, spacing).y;
        scroller.scrollTop = Math.max(0, top - scroller.clientHeight / 3);
    }, [columns, focusKey, gridTops, groupOf, spacing]);

    // 手指拿起卡片之後，攔下 touchmove，畫布不再跟著手指滾（卡片上是 touch-action: pan-y，只能這樣收回來）。
    // React 的 onTouchMove 是被動監聽，攔不住，所以直接掛原生的。
    useEffect(() => {
        const element = scrollRef.current;
        if (!element) return;
        const holdStill = (event: TouchEvent) => {
            if (dragRef.current && event.cancelable) event.preventDefault();
        };
        element.addEventListener('touchmove', holdStill, { passive: false });
        return () => element.removeEventListener('touchmove', holdStill);
    }, []);

    // 滾動：每幀至多一次——換掛卡片的那一檔（檔變了才 set），有選中時浮動選單重新落位。
    useEffect(() => {
        const element = scrollRef.current;
        if (!element) return;
        let frame = 0;
        const onScroll = () => {
            if (frame) return;
            frame = requestAnimationFrame(() => {
                frame = 0;
                const nextBand = bandOf(element.scrollTop, element.clientHeight);
                setBand(current => (current.top === nextBand.top && current.bottom === nextBand.bottom ? current : nextBand));
                if (hasSelectionRef.current) setViewTick(current => current + 1);
            });
        };
        element.addEventListener('scroll', onScroll, { passive: true });
        return () => {
            element.removeEventListener('scroll', onScroll);
            if (frame) cancelAnimationFrame(frame);
        };
    }, []);

    // 掛上時焦點不在任何地方（點的那顆按鈕跟著上一頁一起卸掉了：面板的「展開整頁」、細紙帶、換頁）：接過焦點，
    // Esc、Delete、方向鍵才歸畫布與抽屜，不會落到被蓋住的資料庫牆上。
    useEffect(() => {
        const active = document.activeElement;
        if (!active || active === document.body || active.closest('.scratchpad-drawer.is-panel')) scrollRef.current?.focus({ preventScroll: true });
    }, []);

    // 解除安裝時還在等的長按計時器。
    useEffect(() => () => {
        if (pressRef.current?.longPress) window.clearTimeout(pressRef.current.longPress);
    }, []);

    const register = useCallback((key: string, motion: CardMotion | null) => {
        if (motion) motions.current.set(key, motion);
        else motions.current.delete(key);
    }, []);

    // 只在浮動選單出來時才要（框選途中每幀都換選擇，不跟著把整塊畫布的條目過濾一遍）；Delete 鍵自己現算。
    const selectedEntries = useMemo(() => (menu ? entries.filter(entry => selected.has(entry.key)) : []), [entries, menu, selected]);

    // —— 卡片：點選選擇、拖動排序 ——

    /** 一次拖動結束（放下、取消都算）：收起拖動狀態，告訴呼叫方。 */
    const endDrag = useCallback(() => {
        const wasDragging = dragRef.current !== null;
        dragRef.current = null;
        setDrag(null);
        if (wasDragging) latest.current.onDragEnd?.();
    }, []);

    /** 按下的卡（和同組選中的）開始跟著指標走。 */
    const startDrag = useCallback((press: Press) => {
        const { groupOf: groupsByKey, selected: chosen } = latest.current;
        press.dragging = true;
        // 拖的是選中的卡：同組選中的一起走；否則只拖這一張，並把選擇換成它。
        const group = groupsByKey.get(press.entry.key);
        const moving = chosen.has(press.entry.key) && group
            ? new Set(group.entries.filter(entry => chosen.has(entry.key)).map(entry => entry.key))
            : new Set([press.entry.key]);
        if (!chosen.has(press.entry.key)) setSelected(new Set([press.entry.key]));
        const index = group?.entries.findIndex(entry => entry.key === press.entry.key) ?? 0;
        const before = group?.entries.slice(0, index).filter(entry => moving.has(entry.key)).length ?? 0;
        const stack = [press.entry.key, ...[...moving].filter(key => key !== press.entry.key).slice(0, STACK_VISIBLE - 1)];
        dragRef.current = { groupKey: press.groupKey, moving, stack, dropIndex: index - before };
        setDrag(dragRef.current);
        latest.current.onDragStart?.();
    }, []);

    /** 被拖的卡跟到指標下，落點變了才 set。 */
    const followPointer = useCallback((press: Press, clientX: number, clientY: number) => {
        const { groupOf: groupsByKey, columns: columnCount, spacing: gaps } = latest.current;
        const grid = gridRefs.current.get(press.groupKey);
        const group = groupsByKey.get(press.entry.key);
        const current = dragRef.current;
        if (!grid || !group || !current) return;
        const point = clientToLocal(grid, { x: clientX, y: clientY }, latest.current.tilt);
        const topLeft = { x: point.x - press.grab.x, y: point.y - press.grab.y };
        // 被拖的卡：按下的那張在指標下，同組其餘選中的錯開疊在它後面。
        current.stack.forEach((key, order) => {
            const motion = motions.current.get(key);
            motion?.x.set(topLeft.x + order * STACK_OFFSET);
            motion?.y.set(topLeft.y + order * STACK_OFFSET);
        });
        const dropIndex = dropIndexAt(topLeft, columnCount, group.entries.length - current.moving.size, gaps);
        if (dropIndex !== current.dropIndex) {
            dragRef.current = { ...current, dropIndex };
            setDrag(dragRef.current);
        }
    }, []);

    const handleCardPointerDown = useCallback((entry: CanvasEntry, event: React.PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        // 已經有一根手指（或一個指標）按著：第二根不接，否則先按的那根的移動與抬起都對不上號，拖著的卡就停在半空。
        if (pressRef.current && pressRef.current.pointerId !== event.pointerId) return;
        const group = groupOf.get(entry.key);
        const motion = motions.current.get(entry.key);
        const grid = group ? gridRefs.current.get(group.key) : undefined;
        if (!group || !motion || !grid) return;
        scrollRef.current?.focus({ preventScroll: true });
        const point = clientToLocal(grid, { x: event.clientX, y: event.clientY }, latest.current.tilt);
        const press: Press = {
            entry,
            groupKey: group.key,
            pointerId: event.pointerId,
            start: { x: event.clientX, y: event.clientY },
            grab: { x: point.x - motion.x.get(), y: point.y - motion.y.get() },
            modifiers: { shift: event.shiftKey, toggle: event.ctrlKey || event.metaKey },
            dragging: false,
            isTouch: event.pointerType === 'touch',
        };
        if (pressRef.current?.longPress) window.clearTimeout(pressRef.current.longPress);
        pressRef.current = press;
        if (!press.isTouch) {
            event.currentTarget.setPointerCapture(event.pointerId);
            return;
        }
        // 不能拖的畫布：手指點一下只是選擇，不等長按。
        if (!latest.current.onMove) return;
        // 手指：按住不動才拿起來（觸屏的指標本來就隱式捕獲在按下的元素上）。
        press.longPress = window.setTimeout(() => {
            press.longPress = undefined;
            if (pressRef.current !== press) return;
            startDrag(press);
            followPointer(press, press.start.x, press.start.y);
            navigator.vibrate?.(10);
        }, LONG_PRESS_MS);
    }, [followPointer, groupOf, startDrag]);

    const handleCardPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
        const press = pressRef.current;
        if (!press || press.pointerId !== event.pointerId) return;
        // 滑鼠的主鍵已經鬆開了（鬆手時卡片被卸掉、沒收到 pointerup）：這一下按壓作廢，不能沒按鍵還跟著指標拖。
        if (!press.isTouch && (event.buttons & 1) === 0) {
            pressRef.current = null;
            if (press.dragging) endDrag();
            return;
        }
        if (!press.dragging) {
            const distance = Math.hypot(event.clientX - press.start.x, event.clientY - press.start.y);
            if (press.isTouch) {
                // 還沒拿起來手指就劃開了：那是在滾動，這一下既不拖也不算點選。
                if (distance >= TOUCH_SLOP) {
                    if (press.longPress) window.clearTimeout(press.longPress);
                    pressRef.current = null;
                }
                return;
            }
            if (distance < DRAG_THRESHOLD) return;
            // 不能拖的畫布：按著走開的這一下既不拖也不算點選。
            if (!latest.current.onMove) {
                pressRef.current = null;
                return;
            }
            startDrag(press);
        }
        followPointer(press, event.clientX, event.clientY);
    }, [endDrag, followPointer, startDrag]);

    const handleCardPointerUp = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
        const press = pressRef.current;
        if (!press || press.pointerId !== event.pointerId) return;
        if (press.longPress) window.clearTimeout(press.longPress);
        pressRef.current = null;
        if (press.dragging) {
            const current = dragRef.current;
            endDrag();
            if (current) latest.current.onMove?.(current.groupKey, [...current.moving], current.dropIndex);
            return;
        }
        // 點選：選擇。
        const key = press.entry.key;
        if (press.modifiers.shift && anchorRef.current && groupOf.get(anchorRef.current) === groupOf.get(key)) {
            const groupEntries = groupOf.get(key)!.entries;
            const from = groupEntries.findIndex(entry => entry.key === anchorRef.current);
            const to = groupEntries.findIndex(entry => entry.key === key);
            const range = groupEntries.slice(Math.min(from, to), Math.max(from, to) + 1).map(entry => entry.key);
            setSelected(current => new Set([...(press.modifiers.toggle ? current : []), ...range]));
            return;
        }
        anchorRef.current = key;
        // 「時刻」頁：單擊是開啟這一首（不帶修飾鍵；觸屏上已經有選中的卡時仍是加選 / 取消）。
        const activate = latest.current.onActivate;
        if (activate && !press.modifiers.toggle && !press.modifiers.shift && !(press.isTouch && latest.current.selected.size > 0)) {
            activate(press.entry as E);
            return;
        }
        setSelected(current => {
            // Ctrl 單擊切換；手指點的，已經有選中的卡時也是切換（觸屏多選）。
            if (!press.modifiers.toggle && !(press.isTouch && current.size > 0)) return new Set([key]);
            const next = new Set(current);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    }, [endDrag, groupOf]);

    const handleCardPointerCancel = useCallback(() => {
        if (pressRef.current?.longPress) window.clearTimeout(pressRef.current.longPress);
        pressRef.current = null;
        endDrag();
    }, [endDrag]);

    // —— 空白處：框選 ——

    const contentPoint = (event: { clientX: number; clientY: number }) => (
        clientToLocal(contentRef.current!, { x: event.clientX, y: event.clientY }, tilt)
    );

    const handleCanvasPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0 || !contentRef.current) return;
        // 手指在空白處是滾動（touch-action: pan-y），不框選。
        if (event.pointerType === 'touch') return;
        if ((event.target as HTMLElement).closest('button, .scratchpad-card')) return;
        // 按在捲軸上（Chromium 也派發 pointerdown）：是滾動，不框選，也不清掉選擇。
        const scroller = scrollRef.current;
        if (scroller && clientToLocal(scroller, { x: event.clientX, y: event.clientY }, tilt).x >= scroller.clientWidth) return;
        scrollRef.current?.focus({ preventScroll: true });
        const additive = event.shiftKey || event.ctrlKey || event.metaKey;
        marqueeStateRef.current = {
            pointerId: event.pointerId,
            start: contentPoint(event),
            base: additive ? selected : new Set(),
            moved: false,
            // 空著的地方點一下、又沒有選中什麼：收回（同 Esc，使用者要的「點空白處退出」）。組頭不算空著的地方。
            collapses: !additive && selected.size === 0 && !(event.target as HTMLElement).closest('.scratchpad-group-header'),
            grids: groups.flatMap(group => {
                const grid = gridRefs.current.get(group.key);
                if (!grid) return [];
                return [{ origin: { x: grid.offsetLeft, y: grid.offsetTop }, keys: group.entries.map(entry => entry.key) }];
            }),
            pending: null,
            frame: 0,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
    };

    /** 按指標這一刻的位置更新框和選擇。讀一次內容的外框、寫一次框的樣式、至多 set 一次選擇。 */
    const applyMarquee = (marquee: Marquee, client: { clientX: number; clientY: number }) => {
        const point = contentPoint(client);
        if (!marquee.moved && Math.hypot(point.x - marquee.start.x, point.y - marquee.start.y) < DRAG_THRESHOLD) return;
        if (!marquee.moved) setIsBoxSelecting(true);
        marquee.moved = true;
        const box = marqueeRef.current;
        // 框就是內容座標裡兩點圍成的矩形（起點按內容座標記著，滾動過也對得上）；紙斜著時它跟著紙斜。
        const rect = rectFromPoints(marquee.start, point);
        const hits = (cardBox: Rect) => rectsIntersect(rect, cardBox);
        if (box) {
            box.style.transform = `translate(${rect.left}px, ${rect.top}px)`;
            box.style.width = `${rect.right - rect.left}px`;
            box.style.height = `${rect.bottom - rect.top}px`;
            box.hidden = false;
        }
        const next = new Set(marquee.base);
        for (const grid of marquee.grids) {
            grid.keys.forEach((key, index) => {
                if (hits(cardRect(grid.origin, index, columns, spacing))) next.add(key);
            });
        }
        setSelected(current => (sameSet(current, next) ? current : next));
    };

    // 指標事件只記下位置，下一幀再算：一幀裡來多少次都只重算、重渲染一次。
    const handleCanvasPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
        const marquee = marqueeStateRef.current;
        if (!marquee || marquee.pointerId !== event.pointerId) return;
        marquee.pending = { clientX: event.clientX, clientY: event.clientY };
        if (marquee.frame) return;
        marquee.frame = requestAnimationFrame(() => {
            marquee.frame = 0;
            const pending = marquee.pending;
            marquee.pending = null;
            if (pending && marqueeStateRef.current === marquee) applyMarquee(marquee, pending);
        });
    };

    const handleCanvasPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
        const marquee = marqueeStateRef.current;
        if (!marquee || marquee.pointerId !== event.pointerId) return;
        // 還沒輪到的最後一次移動先補上：鬆手那一刻框到哪就選到哪。
        if (marquee.frame) cancelAnimationFrame(marquee.frame);
        if (marquee.pending) applyMarquee(marquee, marquee.pending);
        marqueeStateRef.current = null;
        setIsBoxSelecting(false);
        if (marqueeRef.current) marqueeRef.current.hidden = true;
        // 在空白處點一下（沒拖）：取消選擇；本來就沒選中什麼時收回（同 Esc）。
        if (marquee.moved) return;
        if (marquee.collapses) onEscape();
        else if (marquee.base.size === 0) setSelected(new Set());
    };

    // 解除安裝時還在等的那一幀。
    useEffect(() => () => {
        const marquee = marqueeStateRef.current;
        if (marquee?.frame) cancelAnimationFrame(marquee.frame);
    }, []);

    // 長按在有的瀏覽器上還會彈出系統選單（複製圖片、選文字）：拿卡片的那一下不要它。
    const handleContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
        if (pressRef.current?.isTouch || dragRef.current) event.preventDefault();
    };

    // —— 選中後的浮動選單 ——

    // 落在選中卡片的外框上方；上方在看得見的範圍裡放不下時放到下方；外框整個在視口外（或比視口還高）時貼著視口的
    // 上沿或下沿，總之看得見、夠得著。拖動、框選進行中先收起來。
    useLayoutEffect(() => {
        const content = contentRef.current;
        const scroller = scrollRef.current;
        if (selected.size === 0 || drag || isBoxSelecting || !content || !scroller) {
            setMenu(null);
            return;
        }
        let union: Rect | null = null;
        for (const group of groups) {
            const grid = gridRefs.current.get(group.key);
            if (!grid) continue;
            const origin = { x: grid.offsetLeft, y: grid.offsetTop };
            group.entries.forEach((entry, index) => {
                if (!selected.has(entry.key)) return;
                const rect = cardRect(origin, index, columns, spacing);
                union = union
                    ? { left: Math.min(union.left, rect.left), top: Math.min(union.top, rect.top), right: Math.max(union.right, rect.right), bottom: Math.max(union.bottom, rect.bottom) }
                    : rect;
            });
        }
        if (!union) {
            setMenu(null);
            return;
        }
        const box: Rect = union;
        // 看得見的那一段，內容座標（內容掛在滾動容器裡，滾過的量就是看得見的頂邊）。
        const viewTop = scroller.scrollTop - content.offsetTop;
        const viewBottom = viewTop + scroller.clientHeight;
        const centerX = (box.left + box.right) / 2;
        let next: MenuAnchor;
        if (box.top - MENU_ROOM_ABOVE >= viewTop && box.top <= viewBottom) {
            next = { centerX, y: box.top - MENU_GAP, placement: 'above' };
        } else if (box.bottom + MENU_ROOM_ABOVE <= viewBottom && box.bottom >= viewTop) {
            next = { centerX, y: box.bottom + MENU_GAP, placement: 'below' };
        } else if (box.top > viewBottom - MENU_ROOM_ABOVE) {
            next = { centerX, y: viewBottom - MENU_GAP, placement: 'above' };
        } else {
            next = { centerX, y: viewTop + MENU_GAP, placement: 'below' };
        }
        setMenu(current => (
            current && current.centerX === next.centerX && current.y === next.y && current.placement === next.placement ? current : next
        ));
    }, [columns, drag, groups, isBoxSelecting, selected, spacing, viewTick]);

    // 橫向：以選中外框的中線居中，但不超出畫布內容的左右邊（選單寬度要畫出來才量得到）。
    useLayoutEffect(() => {
        const element = menuRef.current;
        const content = contentRef.current;
        if (!menu || !element || !content) return;
        const width = element.offsetWidth;
        const left = Math.min(Math.max(menu.centerX - width / 2, MENU_GAP), Math.max(MENU_GAP, content.clientWidth - width - MENU_GAP));
        element.style.left = `${left}px`;
    }, [menu, selected.size, viewTick]);

    // —— 鍵盤 ——

    const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (drag) handleCardPointerCancel();
            else if (selected.size > 0) setSelected(new Set());
            else onEscape();
            return;
        }
        if ((event.key === 'Delete' || event.key === 'Backspace') && selected.size > 0 && onDelete) {
            event.preventDefault();
            event.stopPropagation();
            onDelete(entries.filter(entry => selected.has(entry.key)));
            return;
        }
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
            event.preventDefault();
            event.stopPropagation();
            setSelected(new Set(entries.map(entry => entry.key)));
        }
    };

    const menuButtons = menu ? selectionActions(selectedEntries) : [];

    // 跳到欄：一組一項（只有一組、給了 chunk 時一段一項）；上下沿按量到的網格頂邊算（還沒量到的組不列）。
    const jumpTargets = useMemo(() => {
        if (!side) return [];
        const targets: JumpTarget[] = [];
        const span = (groupKey: string, from: number, to: number) => {
            const gridTop = gridTops.get(groupKey);
            if (gridTop === undefined) return null;
            return {
                top: gridTop + slotPosition(from, columns, spacing).y,
                bottom: gridTop + slotPosition(to, columns, spacing).y + card.height,
            };
        };
        const chunk = groups.length === 1 && side.chunk ? side.chunk : 0;
        for (const group of groups) {
            const focusIndex = focusKey ? group.entries.findIndex(entry => entry.key === focusKey) : -1;
            if (chunk > 0) {
                for (let from = 0; from < group.entries.length; from += chunk) {
                    const to = Math.min(group.entries.length, from + chunk) - 1;
                    const box = span(group.key, from, to);
                    if (!box) continue;
                    const holdsFocus = focusIndex >= from && focusIndex <= to;
                    targets.push({
                        id: `${group.key}:${from}`, groupKey: group.key, index: from, count: to - from + 1, holdsFocus,
                        label: holdsFocus ? `${from + 1}–${to + 1} · ▶ ${focusIndex + 1}` : `${from + 1}–${to + 1}`,
                        ...box,
                    });
                }
                continue;
            }
            const box = span(group.key, 0, Math.max(0, group.entries.length - 1));
            if (!box) continue;
            // 組頭也算這一項：跳過去時組名露在頂上。
            targets.push({
                id: group.key, groupKey: group.key, index: 0, count: group.entries.length, holdsFocus: focusIndex >= 0,
                label: group.jumpLabel ?? group.label, top: box.top - 44, bottom: box.bottom,
            });
        }
        return targets;
    }, [card.height, columns, focusKey, gridTops, groups, side, spacing]);
    const locate = useCallback(() => {
        const top = focusTop();
        const scroller = scrollRef.current;
        if (top === null || !scroller) return;
        scroller.scrollTo({ top: Math.max(0, top - scroller.clientHeight / 3), behavior: 'smooth' });
    }, [focusTop]);

    return (
        <>
            <div
                ref={scrollRef}
                className={`scratchpad-canvas${variant ? ` is-${variant}` : ''}${isBoxSelecting ? ' is-box-selecting' : ''}${selected.size > 0 ? ' has-selection' : ''}`}
                data-testid={testId}
                role="listbox"
                aria-multiselectable="true"
                aria-label={ariaLabel}
                tabIndex={-1}
                onKeyDown={handleKeyDown}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerCancel={handleCanvasPointerUp}
                onContextMenu={handleContextMenu}
            >
                <div
                    ref={contentRef}
                    className="scratchpad-canvas-content"
                    // 左右留白跟著空隙走：時間軸第一列前面的節點要伸出網格。
                    style={spacing.edge === undefined ? undefined : { paddingLeft: spacing.edge, paddingRight: spacing.edge }}
                >
                    {groups.map(group => {
                        const keys = group.entries.map(entry => entry.key);
                        const preview = drag?.groupKey === group.key ? previewSlots(keys, drag.moving, drag.dropIndex) : null;
                        const height = gridHeight(group.entries.length, columns, spacing);
                        const gridTop = gridTops.get(group.key);
                        const selectAll: ScratchpadAction = {
                            id: 'select-group',
                            label: t('scratchpad.selectGroup'),
                            icon: SquareCheck,
                            run: () => setSelected(current => new Set([...current, ...keys])),
                        };
                        return (
                            <section key={group.key} className="scratchpad-canvas-group" data-scratchpad-group={group.key}>
                                <ScratchpadGroupHeader
                                    label={group.label}
                                    count={group.entries.length}
                                    buttons={[selectAll, ...(group.buttons ?? [])]}
                                    mark={group.mark}
                                    lead={group.lead}
                                />
                                <div
                                    ref={element => {
                                        if (element) gridRefs.current.set(group.key, element);
                                        else gridRefs.current.delete(group.key);
                                    }}
                                    className="scratchpad-grid"
                                    style={{ height: height + spacing.y }}
                                    onPointerMove={handleCardPointerMove}
                                    onPointerUp={handleCardPointerUp}
                                    onPointerCancel={handleCardPointerCancel}
                                >
                                    {group.entries.map((entry, index) => {
                                        const isMoving = Boolean(drag?.moving.has(entry.key));
                                        // 一起挪、但不在疊起來的那幾張裡的卡：拖動期間不畫。
                                        if (isMoving && !drag?.stack.includes(entry.key)) return null;
                                        const slot = slotPosition(preview?.get(entry.key) ?? index, columns, spacing);
                                        // 只掛看得見的那一檔附近的卡片；被拖的卡總在。網格頂邊還沒量到時（剛開啟、剛多出一組）
                                        // 一張都不掛：layout effect 量完會同步重渲染，畫出來之前就補上了，長佇列不會先全掛一遍。
                                        if (!isMoving) {
                                            if (gridTop === undefined) return null;
                                            const top = gridTop + slot.y;
                                            if (top + card.height < band.top || top > band.bottom) return null;
                                        }
                                        return (
                                            <ScratchpadCard
                                                key={entry.key}
                                                entry={entry}
                                                slotX={slot.x}
                                                slotY={slot.y}
                                                isMoving={isMoving}
                                                movingCount={isMoving && drag?.stack[0] === entry.key && drag.moving.size > 1 ? drag.moving.size : 0}
                                                isSelected={selected.has(entry.key)}
                                                isFresh={freshKeys.has(entry.key)}
                                                width={card.width}
                                                height={card.height}
                                                variant={variant}
                                                currentLabel={currentLabel}
                                                playLabel={playLabel}
                                                register={register}
                                                onPointerDown={handleCardPointerDown}
                                                onPlay={onPlay as (entry: CanvasEntry) => void}
                                                onComment={onComment as ((entry: CanvasEntry) => void) | undefined}
                                                commentLabel={commentLabel}
                                            />
                                        );
                                    })}
                                </div>
                            </section>
                        );
                    })}
                    <div ref={marqueeRef} className="scratchpad-marquee" hidden />
                    {menu && (
                        <div
                            ref={menuRef}
                            className={`scratchpad-selection-menu is-${menu.placement}`}
                            style={{ top: menu.y }}
                            role="toolbar"
                            aria-label={t('scratchpad.selectedCount', { count: selected.size })}
                            data-testid="scratchpad-selection-menu"
                            // 選單上按下不是在空白處按下：不框選，也不清掉選擇。
                            onPointerDown={event => event.stopPropagation()}
                        >
                            <span className="scratchpad-selection-count">{t('scratchpad.selectedCount', { count: selected.size })}</span>
                            {menuButtons.map(({ id, label, title, icon: Icon, run, disabled }) => (
                                <button
                                    key={id}
                                    type="button"
                                    className="scratchpad-menu-button"
                                    data-scratchpad-selection-action={id}
                                    title={title ?? label}
                                    disabled={disabled}
                                    onClick={run}
                                >
                                    <Icon aria-hidden="true" />
                                    <span>{label}</span>
                                </button>
                            ))}
                            <button
                                type="button"
                                className="scratchpad-icon-button"
                                title={t('scratchpad.clearSelection')}
                                aria-label={t('scratchpad.clearSelection')}
                                onClick={() => setSelected(new Set())}
                            >
                                <X aria-hidden="true" />
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {side && (
                <ScratchpadCanvasSide
                    side={side}
                    targets={jumpTargets}
                    scrollRef={scrollRef}
                    onLocate={focusKey ? locate : undefined}
                />
            )}
        </>
    );
}

export default ScratchpadCanvas;
