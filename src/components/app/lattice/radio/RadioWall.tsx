import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type KeyboardEvent,
    type MouseEvent,
    type PointerEvent,
    type WheelEvent,
} from 'react';
import { AnimatePresence, animate, useMotionValue, type AnimationPlaybackControls } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { useReducedMotionFor } from '../../../../hooks/useReducedMotionFor';
import { setLatticeCurrentSongPosterVisible } from '../../../../stores/useLatticeControlsStore';
import { usePlayingSongLocatorStore } from '../../../../stores/usePlayingSongLocatorStore';
import { hasBlockingWindow } from '../../../../utils/keyboardTargets';
import type { LatticeTile } from '../latticeModel';
import { answerWallLocate, useWallPageKey } from '../wallLocate';
import RadioBackdrop from './RadioBackdrop';
import RadioCard, { type RadioCardEntry } from './RadioCard';
import {
    buildRadioBrowseCards,
    placeRadioRow,
    radioBrowseRange,
    radioCardInView,
    radioCardRect,
    radioStepPx,
    resolveRadioMetrics,
    type RadioCard as RadioCardModel,
    type RadioRowPlacement,
} from './radioWallModel';
import { useRadioWallHandoff } from './useRadioWallHandoff';
import './RadioWall.css';

// src/components/app/lattice/radio/RadioWall.tsx
// 電臺牆：Lattice 的第二種形態（私人 FM 下總是它），播放佇列畫成一圈帶輕微弧度的卡牌（radioWallModel.ts 定哪幾張、
// 擺在哪）。正在播放的那張在中間揭開；接下來的幾首在私人 FM 裡（或設定要求時）背面朝上。往前走時，右邊補發新卡，
// 左邊最舊的那張翻回背面銷燬。手勢和佇列牆一樣：單擊一張卡把它帶到正中（只看不播），雙擊才播放它：私人 FM 裡
// 仍在電臺裡播放（不變成普通佇列）。
// 卡都排在一條「軌道」上（rail，一個 MotionValue）：切歌是軌道滑到新的正在播放那張；左右瀏覽（拖動、滾輪、方向鍵）
// 是軌道滑到別的卡，只看不播——不切歌、不為瀏覽去向電臺要新歌（只在這一行已有的卡之間走），背面朝上的卡瀏覽到正中
// 也不翻開。拖動時軌道直接跟手，不經過 React。

type RadioWallProps = {
    /** 佇列牆的磁貼（Lattice 已經按佇列和當前曲目算好）。 */
    tiles: LatticeTile[];
    /** 私人 FM（背景上的字、牆的名字跟著它）。 */
    isFm: boolean;
    /** 接下來的歌背面朝上，輪到或這次開啟以來播過才翻開。 */
    hidesUpcoming: boolean;
    /** 列表迴圈：右邊的卡放到隊尾之後接上隊首。 */
    wrapsAround: boolean;
    onPlay: (tile: LatticeTile) => void;
    onPlayFromWall: (tile: LatticeTile) => void;
    onTogglePlayback: () => void;
    onSeek: (time: number) => void;
    onOpenPlayer: () => void;
    onBack: () => void;
};

const OPENING_STAGGER_S = 0.08;
/**
 * 開啟時那一波（整行一張張浮上來，最後一張起步晚 OPENING_STAGGER_S × 5）多久算跑完：之前歌詞場景、背面取色、
 * 背景的動畫迴圈都先不起。它們都是一次性的重活（歌詞場景要建 WebGL、編譯著色器、量字，取色要從畫布讀回畫素），
 * 從資料庫牆翻牌進來時正好壓在翻牌和這一波上，iOS Safari 上就掉幀。
 */
const OPENING_SETTLE_MS = 1300;
/** 軌道滑動（切歌、瀏覽、鬆手吸附）的彈簧：和原來每張卡各自滑動時一樣。 */
const RAIL_SPRING = { type: 'spring' as const, stiffness: 240, damping: 30, mass: 0.9 };
/**
 * 一下子回到很遠的地方（瀏覽了很久後按 Esc、定位，或這時切了歌）：軌道先跳到離目標 RAIL_JUMP_LANDING 格處再彈過去。
 * 一路彈過去的話沿途每一張卡都會掛上又翻走，走得越遠越多。
 */
const RAIL_JUMP_STEPS = 6;
const RAIL_JUMP_LANDING = 3;
/**
 * 指標挪過這麼遠才算拖動（之前仍是點選，卡照常傾斜按壓），和佇列牆一樣按直線距離算（useWallPointerPan）：
 * 斜著、豎著划過去的也不再落成一次點選。軌道只跟橫向的位移。
 */
const DRAG_START_PX = 8;
/** 拖得不到半格就鬆手、但拖過這麼遠：也算往那邊走一格（甩一下）。 */
const FLING_PX = 48;
/** 拖出這一行兩頭之後只跟三成，鬆手彈回。 */
const RUBBER_BAND = 0.3;
/** 滾輪累計滾過多少算走一格；走了一格之後短暫不再接受，免得觸控板的慣性一下子滾過好幾張。 */
const WHEEL_STEP = 90;
const WHEEL_IDLE_MS = 200;
const WHEEL_COOLDOWN_MS = 260;
/** 一次滾動事件的增量到這麼大，當作滑鼠滾輪的一格（觸控板的增量通常小得多）。 */
const WHEEL_NOTCH = 50;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const rubberBand = (value: number, min: number, max: number) => {
    if (value < min) return min - (min - value) * RUBBER_BAND;
    if (value > max) return max + (value - max) * RUBBER_BAND;
    return value;
};

type DragState = {
    pointerId: number;
    startX: number;
    startY: number;
    /** 開始拖動那一刻的軌道位置。 */
    from: number;
    /** 挪過了閾值：這次按下不再是點選（鬆手的 click 吞掉）。 */
    active: boolean;
    /** 橫著也挪過了閾值：軌道開始跟手（才算瀏覽，正中那張收起歌詞）。只豎著劃的不碰軌道。 */
    railing: boolean;
};

export default function RadioWall({
    tiles,
    isFm,
    hidesUpcoming,
    wrapsAround,
    onPlay,
    onPlayFromWall,
    onTogglePlayback,
    onSeek,
    onOpenPlayer,
    onBack,
}: RadioWallProps) {
    const { t } = useTranslation();
    const containerRef = useRef<HTMLDivElement>(null);
    const reducedMotion = useReducedMotionFor('lattice');
    const [size, setSize] = useState<{ width: number; height: number } | null>(null);
    // 尺寸只在視窗大小變時變：卡的位置由它算，不跟著任何逐幀的值走。
    useLayoutEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        const measure = () => {
            const width = container.clientWidth;
            const height = container.clientHeight;
            setSize(previous => (previous?.width === width && previous.height === height ? previous : { width, height }));
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(container);
        return () => observer.disconnect();
    }, []);
    const pixelRatio = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;

    const metrics = useMemo(() => (size ? resolveRadioMetrics(size.width, size.height) : null), [size]);
    const nowKey = useMemo(() => tiles.find(tile => tile.kind === 'song' && tile.section === 'now')?.id ?? null, [tiles]);
    // 瀏覽能走多遠：佇列裡已有的歌（列表迴圈時繞一圈），不為瀏覽去要新歌。
    const range = useMemo(() => radioBrowseRange(tiles, { wrap: wrapsAround }), [tiles, wrapsAround]);

    // 瀏覽：離正在播放那張走了幾格。正在播放那張一換（切歌、換佇列）就回到它。
    const browseKey = nowKey ?? '';
    const [browseState, setBrowseState] = useState({ key: browseKey, value: 0 });
    const browse = browseState.key === browseKey ? clamp(browseState.value, range.min, range.max) : 0;
    // 這次瀏覽經過的範圍（相對正在播放那張）：一下子跳回很遠的地方時，沿途的卡要留到軌道真的把它們帶出畫面。
    // 軌道停穩（或換了正在播放那張）就收回到只剩停下的那一格。
    const [browseSpan, setBrowseSpan] = useState({ key: browseKey, from: 0, to: 0 });
    const span = browseSpan.key === browseKey ? browseSpan : { key: browseKey, from: browse, to: browse };
    const setBrowse = useCallback((value: number) => {
        setBrowseState({ key: browseKey, value });
        setBrowseSpan(previous => {
            const base = previous.key === browseKey ? previous : { key: browseKey, from: 0, to: 0 };
            return { key: browseKey, from: Math.min(base.from, value), to: Math.max(base.to, value) };
        });
    }, [browseKey]);

    const rail = useMotionValue(0);
    const [dragging, setDragging] = useState(false);
    // 軌道停穩了：正中那張的歌詞等它停下再掛。
    const [resting, setResting] = useState(true);
    // 軌道此刻落在哪兩格之間：掛哪些卡要同時看停下的位置和軌道當前的位置（長拖動時邊上的卡要跟著進來；一下子
    // 回到很遠的地方時，還在畫面裡的卡要等軌道真的把它帶出去才卸下）。只在跨格時更新，不逐幀進 React。
    const [railSpan, setRailSpan] = useState({ low: 0, high: 0 });
    useEffect(() => rail.on('change', value => {
        const low = Math.floor(value);
        const high = Math.ceil(value);
        setRailSpan(previous => (previous.low === low && previous.high === high ? previous : { low, high }));
    }), [rail]);

    // 這一行擺哪些卡：平時左二右三；瀏覽到哪邊，哪邊就多擺到視野之外（拖動途中按軌道實際走到的位置）。
    // 切歌時不按軌道放寬：最舊的那張照舊在滑走的路上翻牌銷燬。
    const [placement, setPlacement] = useState<{
        cards: readonly RadioCardModel[];
        row: RadioRowPlacement;
        before: RadioRowPlacement | null;
    }>(() => ({ cards: [], row: placeRadioRow([], null), before: null }));
    const settledAnchor = placement.row.anchor;
    const viewFrom = Math.min(span.from, browse, dragging ? railSpan.low - settledAnchor : browse);
    const viewTo = Math.max(span.to, browse, dragging ? railSpan.high - settledAnchor : browse);
    const cards = useMemo(
        () => buildRadioBrowseCards(tiles, { from: viewFrom, to: viewTo, wrap: wrapsAround }),
        [tiles, viewFrom, viewTo, wrapsAround],
    );

    // 這次開啟以來播過的歌：往回點了一首聽過的之後，它後面那些也已經聽過，仍是正面朝上。
    // 只記還在佇列裡的（換了模式、佇列整個換掉時舊的就丟掉）。瀏覽不算播過。
    const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set());
    useEffect(() => {
        if (nowKey === null) return;
        setSeen(previous => {
            if (previous.has(nowKey)) return previous;
            const queued = new Set(tiles.map(tile => tile.id));
            return new Set([...previous].filter(key => queued.has(key))).add(nowKey);
        });
    }, [nowKey, tiles]);

    // 這一行在軌道上的位置：切歌時還在這一行裡的卡位置不變，anchor 挪到新的正在播放那張（radioWallModel 的
    // placeRadioRow）。按渲染時記（「隨 props 調整 state」）；before 是上一次的位置，用來分辨新補的卡和一直在、
    // 只是先前在視窗外沒掛的卡。
    let { row, before } = placement;
    if (placement.cards !== cards) {
        // 開啟電臺牆時還沒有上一次：在 0 格擺，軌道也從 0 起。
        before = placement.cards.length > 0 ? placement.row : null;
        row = placeRadioRow(cards, before);
        setPlacement({ cards, row, before });
    }
    const anchor = row.anchor;
    const target = anchor + browse;

    const railAnimation = useRef<AnimationPlaybackControls | null>(null);
    const settleRail = useCallback((to: number) => {
        railAnimation.current?.stop();
        railAnimation.current = null;
        const from = rail.get();
        if (Math.abs(to - from) > RAIL_JUMP_STEPS) rail.set(to + Math.sign(from - to) * RAIL_JUMP_LANDING);
        if (reducedMotion || rail.get() === to) {
            rail.set(to);
            setResting(true);
            return;
        }
        setResting(false);
        railAnimation.current = animate(rail, to, { ...RAIL_SPRING, onComplete: () => setResting(true) });
    }, [rail, reducedMotion]);
    useEffect(() => {
        if (!dragging) settleRail(target);
    }, [dragging, settleRail, target]);
    useEffect(() => () => railAnimation.current?.stop(), []);
    // 軌道從動到停的那一刻，瀏覽經過的範圍收回到停下的那一格：沿途的卡這時都已經在畫面外了。只認「動 → 停」：
    // 剛點了瀏覽的那一下 resting 還是舊的 true（軌道下一步才開動），那時收回就把沿途的卡提前卸掉了。降低動態效果時
    // 軌道直接跳到位，沒有「動」的那一段，範圍就留到下次換歌（多出來的卡在畫面外，不掛）。
    const restedRef = useRef(resting);
    useEffect(() => {
        if (resting && !restedRef.current) setBrowseSpan({ key: browseKey, from: browse, to: browse });
        restedRef.current = resting;
    }, [browse, browseKey, resting]);

    // 牆的按鍵（Esc、← →）掛在容器上：掛上時把焦點交給它（佇列牆同樣這樣做，見 useWallKeyboardFocus），
    // 被鍵盤聚焦的卡翻牌銷燬、焦點落回 body 時也收回來。
    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        // 在牆面工具面板裡用鍵盤切形態時焦點還在面板上（.lattice-tools），不搶；別處（播放頁的膠囊、空白處）照舊接過來。
        const active = document.activeElement;
        if (active?.closest('.lattice-tools') || container.contains(active)) return;
        container.focus({ preventScroll: true });
    }, []);
    useEffect(() => {
        if (document.activeElement === document.body) containerRef.current?.focus({ preventScroll: true });
    }, [cards]);

    const handoff = useRadioWallHandoff({ containerRef, measured: size !== null });
    const dealt = metrics !== null && !handoff.holdsDeal;
    // 開啟電臺牆時整行一張張浮上來；之後補的卡隨軌道從界外滑進來。掛上之後這一項就不再讀。
    const [opening, setOpening] = useState(true);
    useEffect(() => {
        if (dealt) setOpening(false);
    }, [dealt]);
    // 這一波還沒跑完（見 OPENING_SETTLE_MS）。降低動態效果時沒有這一波，一發出來就算完。
    const [entering, setEntering] = useState(true);
    useEffect(() => {
        if (!dealt) return;
        if (reducedMotion) {
            setEntering(false);
            return;
        }
        const timer = window.setTimeout(() => setEntering(false), OPENING_SETTLE_MS);
        return () => window.clearTimeout(timer);
    }, [dealt, reducedMotion]);

    // ---------- 瀏覽：拖動 ----------
    const dragRef = useRef<DragState | null>(null);
    // 拖動鬆手時瀏覽器還會補發一次 click：吞掉它，拖動不播放。
    const swallowClickRef = useRef(false);
    const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
        // 已經在拖的時候（觸屏上另一根手指碰了一下）不接新的按下：接了就把這次拖動頂掉，dragging 再也收不了尾。
        // 還沒生效的按下照常替換（滑鼠在牆外鬆手、沒收到 pointerup 時留下的那條）。
        if (dragRef.current?.active && dragRef.current.pointerId !== event.pointerId) return;
        swallowClickRef.current = false;
        if (!metrics || (event.pointerType === 'mouse' && event.button !== 0)) return;
        // 控制元件（按鈕、進度條等）自己處理指標，和佇列牆一樣（useWallPointerPan）：從上面按下不拖牆。
        if (event.target instanceof Element && event.target.closest('button, input, select, textarea, a, [contenteditable="true"], [role="slider"]')) return;
        dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, from: rail.get(), active: false, railing: false };
    };
    // 結束一次拖動：吸附到最近的一張（甩一下至少走一格）。released 為 false 時（指標被系統收走、鬆手落在牆外
    // 沒收到 pointerup）不吞點選、不算甩：之後不會再有這次按下的 click。
    const finishDrag = (drag: DragState, clientX: number, released: boolean) => {
        dragRef.current = null;
        if (!drag.active) return;
        swallowClickRef.current = released;
        if (!drag.railing) return;
        const dx = clientX - drag.startX;
        const start = Math.round(drag.from - anchor);
        let next = Math.round(rail.get() - anchor);
        if (released && next === start && Math.abs(dx) > FLING_PX) next -= Math.sign(dx);
        setBrowse(clamp(next, range.min, range.max));
        setDragging(false);
    };
    const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId || !metrics) return;
        // 滑鼠鍵已經鬆開（鬆手落在牆外的按鈕、浮島上，pointerup 沒冒泡到這裡）：這次按下作廢，不讓牆跟著懸停的
        // 指標走。
        if (event.pointerType === 'mouse' && event.buttons === 0) {
            finishDrag(drag, event.clientX, false);
            return;
        }
        if (!drag.active) {
            if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < DRAG_START_PX) return;
            // 真的在拖了才接管指標：只是點一下的話，點選照常落到卡和按鈕上。
            drag.active = true;
            event.currentTarget.setPointerCapture(event.pointerId);
        }
        if (!drag.railing) {
            if (Math.abs(event.clientX - drag.startX) < DRAG_START_PX) return;
            drag.railing = true;
            railAnimation.current?.stop();
            railAnimation.current = null;
            // 起點仍是按下的那一點和那時的軌道位置：快速拖動時生效前已經挪了一大截，不能丟（真實的滑鼠在 8px 左右
            // 就生效，看不出跳動）。
            setDragging(true);
            setResting(false);
        }
        const raw = drag.from - (event.clientX - drag.startX) / radioStepPx(metrics);
        rail.set(rubberBand(raw, anchor + range.min, anchor + range.max));
    };
    const handlePointerEnd = (event: PointerEvent<HTMLDivElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        finishDrag(drag, event.clientX, event.type === 'pointerup');
    };
    // 拖動途中指標被收走（切走視窗等）：按鬆手處理，不讓 dragging 卡住。正常鬆手時 pointerup 先到、已經收尾。
    // 只認牆自己的（和佇列牆 PosterWall 一樣）：觸屏按下時指標隱式捕獲在按到的卡上，開始拖動時牆把捕獲接過來，
    // 卡上冒上來的那次 lostpointercapture 不是拖動被打斷——認了它，手指落在封面上就一拖即停。
    const handleLostPointerCapture = (event: PointerEvent<HTMLDivElement>) => {
        if (event.target !== event.currentTarget) return;
        const drag = dragRef.current;
        if (drag?.pointerId === event.pointerId) finishDrag(drag, event.clientX, false);
    };
    const handleClickCapture = (event: MouseEvent<HTMLDivElement>) => {
        // 鍵盤、讀屏器的啟用（detail 為 0）不是拖動補發的那次 click（同 useWallPointerPan）：觸屏拖過之後瀏覽器不補發
        // click，記號會一直留到下次按下，不能把它們吞掉。
        if (!swallowClickRef.current || event.detail === 0) return;
        swallowClickRef.current = false;
        event.stopPropagation();
        event.preventDefault();
    };

    // 觸屏：在牆上按下之後的 touchmove 不交給瀏覽器（不滾動、不當成系統手勢），指標事件一直送到這裡、不被
    // pointercancel 截斷。CSS 的 touch-action 已經這樣說了，這裡是給 iOS Safari 的保險：卡牌在幾層 3D 變換
    // （preserve-3d）裡，不能指望每個版本都按外層的 touch-action 處理按在卡上的手勢。進度條（原生 range）不登記
    // 按下，照常拖。
    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        const holdTouch = (event: TouchEvent) => {
            if (dragRef.current && event.cancelable) event.preventDefault();
        };
        container.addEventListener('touchmove', holdTouch, { passive: false });
        return () => container.removeEventListener('touchmove', holdTouch);
    }, []);

    // ---------- 瀏覽：滾輪（豎著、橫著都行；往下、往右是往後） ----------
    const wheelRef = useRef({ sum: 0, lastAt: 0, lockedUntil: 0 });
    const handleWheel = (event: WheelEvent<HTMLDivElement>) => {
        if (!metrics || dragRef.current?.active || event.ctrlKey) return;
        const unit = event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? 400 : 1;
        const delta = (Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY) * unit;
        const wheel = wheelRef.current;
        const at = event.timeStamp;
        if (at - wheel.lastAt > WHEEL_IDLE_MS) wheel.sum = 0;
        wheel.lastAt = at;
        if (at < wheel.lockedUntil) {
            // 觸控板的細碎增量（慣性滾動）一直不停時一直等著：一次甩動只走一格。滑鼠滾輪一格一格的大增量不延長，
            // 快速連撥仍能連續走。
            if (Math.abs(delta) < WHEEL_NOTCH) wheel.lockedUntil = at + WHEEL_COOLDOWN_MS;
            return;
        }
        wheel.sum += delta;
        if (Math.abs(wheel.sum) < WHEEL_STEP) return;
        const next = clamp(browse + Math.sign(wheel.sum), range.min, range.max);
        wheel.sum = 0;
        wheel.lockedUntil = at + WHEEL_COOLDOWN_MS;
        if (next !== browse) setBrowse(next);
    };

    // ---------- 瀏覽：鍵盤 ----------
    const focusFrame = useRef(0);
    useEffect(() => () => cancelAnimationFrame(focusFrame.current), []);
    // 等這一幀的卡掛上再聚焦（瀏覽到的那張可能剛走進視窗）。
    const focusCard = useCallback((offset: number) => {
        cancelAnimationFrame(focusFrame.current);
        focusFrame.current = requestAnimationFrame(() => {
            containerRef.current?.querySelector<HTMLElement>(`[data-radio-card="${offset}"]`)?.focus({ preventScroll: true });
        });
    }, []);
    const backToNow = useCallback(() => {
        setBrowse(0);
        focusCard(0);
    }, [focusCard, setBrowse]);
    // 傳給每張卡（單擊、回車把它帶到正中），保持同一個函式，卡的 memo 才不會每次都失效。
    const rangeRef = useRef(range);
    rangeRef.current = range;
    const cardsRef = useRef(cards);
    cardsRef.current = cards;
    const browseTo = useCallback((offset: number) => {
        const { min, max } = rangeRef.current;
        let next = offset;
        if (offset < min || offset > max) {
            // 列表迴圈時這一行會多畫到瀏覽範圍（繞一圈）以外：點那張就是點它那首歌，帶到範圍內離它最近的那張。
            const tileId = cardsRef.current.find(card => card.offset === offset)?.tile.id;
            const twin = cardsRef.current
                .filter(card => card.tile.id === tileId && card.offset >= min && card.offset <= max)
                .sort((a, b) => Math.abs(a.offset - offset) - Math.abs(b.offset - offset))
                .at(0);
            next = twin ? twin.offset : clamp(offset, min, max);
        }
        setBrowse(next);
        focusCard(next);
    }, [focusCard, setBrowse]);

    // 和海報牆一樣（PosterWall 的 publishCurrentPosterVisibility）：正在播放那張停在正中、展開著，它自己帶著控制條，
    // 底部的進度條膠囊讓開；被瀏覽到一邊收起，或這面牆上沒有它（FM 還沒對上）時膠囊回來（AppOverlays 讀這一項）。
    const nowExpanded = nowKey !== null && browse === 0;
    useEffect(() => {
        setLatticeCurrentSongPosterVisible(nowExpanded);
    }, [nowExpanded]);
    useEffect(() => () => setLatticeCurrentSongPosterVisible(true), []);

    // 「定位正在播放的歌」（右下角工具按鈕上方那顆、緊湊檔裡膠囊的封面、命令）問到這面牆：回到正在播放那張。
    const pageKey = useWallPageKey();
    const locateRequest = usePlayingSongLocatorStore(state => state.request);
    useEffect(() => {
        if (!metrics) return;
        answerWallLocate(locateRequest, pageKey, tiles, tileId => {
            if (tileId === nowKey) backToNow();
        });
    }, [backToNow, locateRequest, metrics, nowKey, pageKey, tiles]);
    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || hasBlockingWindow()) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            // 瀏覽到別的卡時先回到正在播放那張，再按一次才離開電臺牆。
            if (browse !== 0) backToNow();
            else onBack();
            return;
        }
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        // 正在播放那張卡里的控制條自己用方向鍵（進度條是原生的 range）。
        if (event.target instanceof Element && event.target.closest('.lattice-poster-controls')) return;
        event.preventDefault();
        // 從鍵盤焦點所在的那張往旁邊走（Tab 到了別的卡時從那張起），焦點不在卡上時從正中那張起。
        const focused = document.activeElement?.closest<HTMLElement>('[data-radio-card]');
        const from = focused && containerRef.current?.contains(focused) ? Number(focused.dataset.radioCard) : browse;
        const next = clamp(from + (event.key === 'ArrowLeft' ? -1 : 1), range.min, range.max);
        if (next !== browse) setBrowse(next);
        focusCard(next);
    };

    const entryFor = (card: RadioCardModel, index: number): RadioCardEntry => {
        if (opening || !metrics) return { kind: 'opening', delay: index * OPENING_STAGGER_S };
        // 一直在這一行裡、只是先前在視窗外沒掛的卡（瀏覽時走進視窗）直接出現；新補的卡淡入。
        return before?.positions.has(card.key) ? { kind: 'appear' } : { kind: 'deal' };
    };

    return (
        <div
            ref={containerRef}
            className={`lattice-radio ${handoff.isLeaving ? 'is-leaving' : ''} ${dragging ? 'is-dragging' : ''}`}
            tabIndex={-1}
            onKeyDown={handleKeyDown}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            onLostPointerCapture={handleLostPointerCapture}
            onClickCapture={handleClickCapture}
            onWheel={handleWheel}
            role="group"
            aria-label={t(isFm ? 'home.latticeRadioLabel' : 'home.latticeRadioQueueLabel')}
        >
            {metrics && (
                <RadioBackdrop
                    metrics={metrics}
                    rail={rail}
                    anchor={nowKey === null ? null : anchor}
                    entering={entering}
                    word={t(isFm ? 'home.latticeRadioBackdropWord' : 'home.latticeRadioBackdropQueueWord')}
                />
            )}
            <AnimatePresence>
                {dealt && cards.map((card, index) => {
                    const position = anchor + card.offset;
                    const slot = position - target;
                    // 整張在視窗外的不掛（卸下時走離場，圖片、圖層一起釋放）。看停下的位置和軌道當前所在的兩格，
                    // 各自再往兩邊多看一格（拖動時鄰居可能走進來）。
                    const visible = [target, railSpan.low, railSpan.high].some(at => [0, -1, 1].some(step => (
                        radioCardInView(radioCardRect(position - at + step, metrics), metrics))));
                    if (!visible) return null;
                    return (
                        <RadioCard
                            key={card.key}
                            tile={card.tile}
                            role={card.role}
                            offset={card.offset}
                            position={position}
                            slot={slot}
                            rail={rail}
                            metrics={metrics}
                            revealed={card.role !== 'upcoming' || !hidesUpcoming || seen.has(card.tile.id)}
                            entry={entryFor(card, index)}
                            resting={resting}
                            entering={entering}
                            dragging={dragging}
                            pixelRatio={pixelRatio}
                            reducedMotion={reducedMotion}
                            onPlay={onPlay}
                            onPlayFromWall={onPlayFromWall}
                            onTogglePlayback={onTogglePlayback}
                            onSeek={onSeek}
                            onOpenPlayer={onOpenPlayer}
                            onBrowse={browseTo}
                        />
                    );
                })}
            </AnimatePresence>
        </div>
    );
}
