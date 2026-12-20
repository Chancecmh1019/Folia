import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useIsPresent, type Transition } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { ChevronLeft } from 'lucide-react';
import type { ScratchpadTab } from '../../../stores/useScratchpadStore';
import ScratchpadBand, { ScratchpadSlim } from './ScratchpadBand';
import ScratchpadGreeting from './ScratchpadGreeting';
import ScratchpadShape from './ScratchpadShape';
import { useScratchpadHistory } from './useScratchpadHistory';
import { SCRATCHPAD_TABS, SCRATCHPAD_TAB_SHAPES } from './scratchpadLook';
import { overviewBottomInset, overviewRowTops, tiltDrop } from './canvasLayout';
import {
    PANEL_SLIM_SHIFT,
    PAPER_EASE,
    PAPER_FACE_VARIANTS,
    SLIM_HEIGHT,
    panelPaperFrame,
    usePaperMotions,
    type PaperFrame,
    type PaperMotion,
} from './scratchpadPaper';
import { PRIMARY_MODIFIER_LABEL } from '../../../utils/platform';

// src/components/app/scratchpad/ScratchpadSheet.tsx
// 展開整頁（設計稿 F 定稿）：整張紙向右下轉 4°（設計稿 6°，使用者嫌斜，2026-11-06 改小；降低動態效果時不轉，同歌手頁），這一頁的米白資訊條橫貫整張紙，
// 下面是這一頁的卡片（宿主交進來的 children：畫布、跳到欄與操作提示），另外三頁收成細紙帶壓在左下角
// （右邊轉出螢幕、被播放膠囊擋住），點它換過去。右上角一塊黑色直角三角（不轉）：放大的問候與麵包屑。
// 返回（收回左緣的面板）是壓在頂上那條資訊條左端的一顆墨色大方鈕（使用者要的，放在左邊、顯眼）：整頁裡在這一頁的條上，
// 總覽裡在第一行的條上，進出總覽時跟著條挪。
// 紙後面是這一頁幾何體的低可見度大構圖（照搜尋頁的至上主義構圖：大空心形、淡色塊、實心小形、髮絲線、斜線小方塊、豎排大字）。
// 資訊條右端的按鈕由各頁自己畫進來（ScratchpadBandActions，經 portal 放進條上的空位）。
// 資訊條上「‹ 三行總覽」換成三行總覽（ScratchpadOverview，宿主經 overview 交進來）：四條資訊條各帶一行頭幾張卡（第四頁「評論」2026-11-24 加進來，原來是三行）。
//
// 每頁的資訊條一直都在、各自一層（使用者要的「整個資訊條移動展開」）：總覽裡是一行 72px 的條，整頁裡這一頁是頂上 120px 的條、
// 另外幾條是左下角 36px 的細紙帶。換頁、進出總覽時每一條從現在的位置挪到新位置、長高或變矮，條裡的內容交叉淡入；
// 怎麼挪（直接挪，或先從上方出去、再從下面升回底部）與左緣面板共用（scratchpadPaper.ts）。
// 展開與收回是同一張紙的一次連續動作（使用者要的，2026-11-07）：左緣面板也是這幾條紙（頂上資訊條、底部的細紙帶），
// 展開時三條各自從面板裡的位置長出去——這一頁的條從面板頂上那條（同一個位置、同一個樣子，面板那一面，ENTER_*）
// 一邊長到整頁那條、一邊換成整頁的樣子；另外幾條從面板底部各自那一格拉長成左下角的細紙帶，字不動（--scratchpad-slim-shift 跟著變）。
// 紙同時轉到 tilt；牆上的紗單獨淡入（.scratchpad-f-scrim），面板在紗底下待著再淡掉。收回時倒過來：三條縮回面板裡各自那一格
// （總覽裡的每一行也一樣），紗淡掉；面板已經在原位（不再從左邊滑進來），條落定的那一刻整頁才淡掉，看不出接縫。
// 降低動態效果時不挪，只淡入淡出。

/** 資訊條右端的空位：各頁把自己的按鈕畫進去。 */
const BandSlotContext = createContext<HTMLElement | null>(null);

/** 把這一頁的按鈕畫到展開整頁資訊條的右端（不在展開整頁時什麼都不畫）。 */
export const ScratchpadBandActions: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const slot = useContext(BandSlotContext);
    return slot ? createPortal(children, slot) : null;
};

/** 紙比視窗每邊多出來的（轉過之後四角不露底）：左右 160px、上下 130px。 */
const SHEET_BLEED_X = 160;
const SHEET_BLEED_Y = 130;

const TITLE_KEYS: Record<ScratchpadTab, string> = { notes: 'scratchpad.title', history: 'scratchpad.history', queue: 'scratchpad.queue', comments: 'songNotes.title' };
const META_KEYS: Record<ScratchpadTab, string> = { notes: 'scratchpad.hint', history: 'scratchpad.historyHint', queue: 'scratchpad.queueHint', comments: 'songNotes.hint' };

/** 一條資訊條此刻的樣子：整頁頂上那條、總覽裡的一行、左下角的細紙帶。 */
type BandMode = 'full' | 'row' | 'slim';
/** 條裡那一面：除了上面三種，展開開頭與收回末尾是左緣面板頂上那條的樣子。 */
type FaceMode = BandMode | 'panel';

/** 左緣面板裡一條紙在紙上的位置（紙還沒轉時）：面板裡的視窗座標挪到紙上；細紙帶的字在面板裡那個位置。 */
const fromPanel = (frame: PaperFrame) => ({
    top: frame.top + SHEET_BLEED_Y,
    left: frame.left + SHEET_BLEED_X,
    width: frame.width,
    height: frame.height,
    '--scratchpad-slim-shift': `${PANEL_SLIM_SHIFT}px`,
});
/** 落定之後細紙帶的字回到紙上 186px（scratchpadPaper.ts 的 PANEL_SLIM_SHIFT）。 */
const SETTLE = { '--scratchpad-slim-shift': '0px' };
/** 整頁那條資訊條：離紙頂 230px（轉過之後左端離視窗頂約 25px），120px 高。 */
const FULL_BAND_TOP = 230;
const FULL_BAND_HEIGHT = 120;
const ROW_BAND_HEIGHT = 72;
/**
 * 細紙帶、卡片區底邊離紙底邊多遠。不傾斜時細紙帶整條挪進視窗（視窗底邊在紙上 100% − 130px），卡片區讓到它們上面；
 * 傾斜時紙的左半邊被抬起來，兩樣都往下壓 tiltSink（按 sin(tilt) 算，6° 時 54px）。
 */
const SLIM_FROM_BOTTOM_FLAT = [256, 214, 172] as const;
const BODY_FROM_BOTTOM_FLAT = 262;
const tiltSink = (tilt: number): number => Math.round((54 * Math.sin((tilt * Math.PI) / 180)) / Math.sin((6 * Math.PI) / 180));
/** 卡片區與右邊那一列在紙上的右邊界（離紙右邊多遠）：右邊那一列 124px 寬、與卡片區隔 26px。 */
const SIDE_RIGHT = 184;
const CARDS_RIGHT = SIDE_RIGHT + 124 + 26;
/** 返回鈕：在紙上的左邊（紙左邊多出來 160px，轉過之後約在視窗左邊 15–50px）、邊長。 */
const BACK_LEFT = 174;
const BACK_SIZE = 48;

/**
 * 紙上不算空白的地方：點空白處收回左緣的面板（使用者要的，2026-11-06，與 Esc 一樣），這些不算——資訊條、細紙帶、按鈕、
 * 黑三角，以及卡片畫布與三行總覽（它們自己判斷：在空著的地方點一下、又沒有選中什麼時才收，見 ScratchpadCanvas / ScratchpadOverview）。
 */
const SHEET_NOT_BLANK_SELECTOR = 'button, a[href], input, .scratchpad-sheet-band, .scratchpad-triangle, .scratchpad-overview-help, .scratchpad-canvas, .scratchpad-overview, .scratchpad-canvas-side .scratchpad-jump, [role="menu"], [role="dialog"]';
const CLICK_SLOP_PX = 6;

/** 安全區：轉過之後的底邊離視窗底邊至少留這麼多。 */
const SAFE_MARGIN = 20;

/**
 * 展開：條裡先是面板那一面，下一幀換成整頁那一面——面板那一面馬上淡掉，整頁那一面在它快淡完時接上，條長到大半時淡滿。
 * 收回：整頁那一面馬上淡掉，面板那一面接著淡入，條落定前淡滿；條縮回去比展開快一點。兩面之間不留一段空白的紙。
 */
const ENTER_FACE: Pick<PaperMotion, 'faceIn' | 'faceOut'> = { faceIn: { duration: 0.26, delay: 0.04 }, faceOut: { duration: 0.16 } };
const LEAVE_FACE: Pick<PaperMotion, 'faceIn' | 'faceOut'> = { faceIn: { duration: 0.24, delay: 0.06 }, faceOut: { duration: 0.14 } };
const LEAVE_DURATION = 0.44;

/** 繞一圈去底部時，離開時在紙上要到多高、從多低迴來（紙的上下各比視窗多 130px，再留出轉過之後右端壓低、左端抬高的那一截）。 */
const WRAP_ABOVE = -60;
const WRAP_BELOW = 60;

type ScratchpadSheetProps = {
    tab: ScratchpadTab;
    notesCount: number;
    queueCount: number;
    commentsCount: number;
    /** 紙轉幾度（降低動態效果時 0）。 */
    tilt: number;
    /** 降低動態效果：資訊條不挪，只淡入淡出。 */
    calm: boolean;
    /** 左下角細紙帶的上下次序（與左緣面板共用，useSlimOrder）。 */
    slimOrder: readonly ScratchpadTab[];
    /** 換到這一頁（細紙帶、總覽裡的「展開整頁 ›」）。 */
    onOpenPage: (tab: ScratchpadTab) => void;
    /** 收回左緣的面板。 */
    onCollapse: () => void;
    collapseLabel: string;
    collapseRef?: React.Ref<HTMLButtonElement>;
    /** 三行總覽：給了就畫它（引數是紙的寬度與視窗高度），不畫這一頁。 */
    overview?: ((sheetWidth: number, viewHeight: number) => React.ReactNode) | null;
    /** 展開整頁的資訊條上「‹ 三行總覽」。 */
    onShowOverview?: () => void;
    children: React.ReactNode;
};

/** 紙後面的大構圖：這一頁的幾何體放大、幾乎看不見（不轉）。 */
const Backdrop: React.FC<{ tab: ScratchpadTab; word: string }> = ({ tab, word }) => {
    const kind = SCRATCHPAD_TAB_SHAPES[tab];
    const turn = (deg: number): React.CSSProperties => (kind === 'circle' ? {} : { transform: `rotate(${deg}deg)` });
    return (
        <>
            <span className="scratchpad-backdrop-wedge" />
            <ScratchpadShape kind={kind} size={680} fill="none" stroke="currentColor" strokeWidth={1.5} className="scratchpad-backdrop-shape is-big" style={turn(-8)} />
            <ScratchpadShape kind={kind} size={250} fill="none" stroke="currentColor" strokeWidth={1.5} className="scratchpad-backdrop-shape is-mid" style={turn(14)} />
            <ScratchpadShape kind={kind} size={320} fill="var(--scratchpad-mark-wall)" className="scratchpad-backdrop-shape is-tint" style={turn(12)} />
            <ScratchpadShape kind={kind} size={46} fill="currentColor" className="scratchpad-backdrop-shape is-small" style={turn(-18)} />
            <span className="scratchpad-backdrop-hair is-upper" />
            <span className="scratchpad-backdrop-hair is-lower" />
            <span className="scratchpad-backdrop-hatch" />
            <span className="scratchpad-backdrop-word">{word}</span>
        </>
    );
};

const ScratchpadSheet: React.FC<ScratchpadSheetProps> = ({
    tab, notesCount, queueCount, commentsCount, tilt, calm, slimOrder, onOpenPage, onCollapse, collapseLabel, collapseRef, overview, onShowOverview, children,
}) => {
    const { t } = useTranslation();
    // 收回時（整頁正在退場）這一頁的條換回面板那一面；展開的頭一幀也是面板那一面，下一幀再換成整頁的（entering）。
    const isPresent = useIsPresent();
    const [entering, setEntering] = useState(!calm);
    useEffect(() => {
        if (entering) setEntering(false);
    }, [entering]);
    const historyCount = useScratchpadHistory().length;
    const counts: Record<ScratchpadTab, number> = { notes: notesCount, history: historyCount, queue: queueCount, comments: commentsCount };
    // 每一頁的資訊條各有一個按鈕空位（換頁時新舊兩條同時在場），這一頁的按鈕畫進這一頁的那個。
    const [slots, setSlots] = useState<Partial<Record<ScratchpadTab, HTMLElement | null>>>({});
    const slotRefs = useMemo(() => Object.fromEntries(SCRATCHPAD_TABS.map(id => [id, (element: HTMLElement | null) => {
        setSlots(current => (current[id] === element ? current : { ...current, [id]: element }));
    }])) as Record<ScratchpadTab, (element: HTMLElement | null) => void>, []);
    // 資訊條的裝飾按紙的寬度撒（視窗寬 + 兩邊多出來的）；三行總覽與細紙帶按視窗高度排。
    const [sheetWidth, setSheetWidth] = useState(() => (typeof window === 'undefined' ? 1760 : window.innerWidth + SHEET_BLEED_X * 2));
    const [viewHeight, setViewHeight] = useState(() => (typeof window === 'undefined' ? 900 : window.innerHeight));
    useEffect(() => {
        const onResize = () => {
            setSheetWidth(window.innerWidth + SHEET_BLEED_X * 2);
            setViewHeight(window.innerHeight);
        };
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);
    const indexOf = (id: ScratchpadTab) => String(SCRATCHPAD_TABS.indexOf(id) + 1).padStart(2, '0');
    // 兜底：換頁、進出總覽之後（這一頁是空的、沒有畫布來接焦點時）焦點還在 body 上，就交給整頁自己，
    // Esc 冒到抽屜上收回側欄，按鍵不落到被蓋住的牆上。等換頁的動畫（先退後進）走完再看。
    const rootRef = useRef<HTMLDivElement>(null);
    const showsOverview = Boolean(overview);
    // 總覽右上角「?」點開的一行操作說明（離開總覽就收起）。
    const [helpOpen, setHelpOpen] = useState(false);
    useEffect(() => {
        if (!showsOverview) setHelpOpen(false);
    }, [showsOverview]);
    useEffect(() => {
        const timer = window.setTimeout(() => {
            const active = document.activeElement;
            if (!active || active === document.body) rootRef.current?.focus({ preventScroll: true });
        }, 600);
        return () => window.clearTimeout(timer);
    }, [showsOverview, tab]);
    const title = t(TITLE_KEYS[tab]);
    // 點紙上的空白處收回：按下時記下位置，鬆開時沒挪開才算點。
    const pressRef = useRef<{ x: number; y: number } | null>(null);
    const handleBlankPointerDown = (event: React.PointerEvent) => {
        pressRef.current = event.button === 0 && event.isPrimary ? { x: event.clientX, y: event.clientY } : null;
    };
    const handleBlankClick = (event: React.MouseEvent) => {
        const start = pressRef.current;
        pressRef.current = null;
        if (!start || event.defaultPrevented || !(event.target instanceof Element) || event.target.closest(SHEET_NOT_BLANK_SELECTOR)) return;
        if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_SLOP_PX) return;
        onCollapse();
    };

    // 每一條此刻該在哪、多高。
    const sheetHeight = viewHeight + SHEET_BLEED_Y * 2;
    const rowTops = useMemo(() => overviewRowTops(viewHeight, overviewBottomInset(sheetWidth, tilt)), [sheetWidth, tilt, viewHeight]);
    const sink = tiltSink(tilt);
    const bodyFromBottom = BODY_FROM_BOTTOM_FLAT - sink;
    const slimFromBottom = useMemo(() => SLIM_FROM_BOTTOM_FLAT.map(offset => offset - sink), [sink]);
    // 內容安全區（使用者意見回饋：右下角的操作提示在有的視窗比例下被裁）：紙往右下轉，越靠右越低，右邊那一列（跳到欄、貼底的操作提示）
    // 與卡片區右下角會轉出視窗底邊。按這一刻的視窗算它們的底邊低出去多少（紙上的 px），往上收這麼多，再留 SAFE_MARGIN。
    const safe = useMemo(() => {
        const cos = Math.cos((tilt * Math.PI) / 180);
        const bodyBottom = sheetHeight - bodyFromBottom;
        const lift = (fromRight: number) => {
            const screenBottom = viewHeight / 2 + tiltDrop(sheetWidth / 2 - fromRight, tilt) + (bodyBottom - sheetHeight / 2) * cos;
            return Math.max(0, Math.ceil((screenBottom - (viewHeight - SAFE_MARGIN)) / cos));
        };
        return { side: lift(SIDE_RIGHT), cards: lift(CARDS_RIGHT) };
    }, [bodyFromBottom, sheetHeight, sheetWidth, tilt, viewHeight]);
    const modeOf = (id: ScratchpadTab): BandMode => (showsOverview ? 'row' : id === tab ? 'full' : 'slim');
    const frameOf = (id: ScratchpadTab): PaperFrame => {
        const across = { left: 0, width: sheetWidth };
        if (showsOverview) return { ...across, top: SHEET_BLEED_Y + rowTops[SCRATCHPAD_TABS.indexOf(id)], height: ROW_BAND_HEIGHT };
        if (id === tab) return { ...across, top: FULL_BAND_TOP, height: FULL_BAND_HEIGHT };
        return { ...across, top: sheetHeight - slimFromBottom[slimOrder.indexOf(id)], height: SLIM_HEIGHT };
    };
    const move: Transition = calm ? { duration: 0 } : { duration: 0.52, ease: PAPER_EASE };
    const faceOut: Transition = { duration: calm ? 0.08 : 0.14 };
    const motionOf = usePaperMotions<BandMode>('slim');
    const wrap = { calm, above: WRAP_ABOVE, below: sheetHeight + WRAP_BELOW, settle: SETTLE };
    // 展開的頭一幀、收回的一路上：細紙帶右端「展開整頁 ›」不顯示（面板裡沒有它），淡入淡出（scratchpad.css 的 .is-handoff）。
    const handoff = !calm && (entering || !isPresent);
    const layerIn: Transition = { duration: calm ? 0.12 : 0.3, delay: calm ? 0 : 0.2, ease: PAPER_EASE };

    const face = (id: ScratchpadTab, mode: FaceMode) => {
        if (mode === 'panel') {
            return <ScratchpadBand tab={id} index={indexOf(id)} title={t(TITLE_KEYS[id])} count={counts[id]} />;
        }
        if (mode === 'slim') {
            return (
                <ScratchpadSlim
                    tab={id}
                    index={indexOf(id)}
                    title={t(TITLE_KEYS[id])}
                    countLabel={t('scratchpad.count', { count: counts[id] })}
                    openLabel={t('scratchpad.expandPage')}
                    onOpen={onOpenPage}
                />
            );
        }
        const full = mode === 'full';
        return (
            <ScratchpadBand
                variant={mode}
                tab={id}
                index={indexOf(id)}
                title={t(TITLE_KEYS[id])}
                meta={t(META_KEYS[id])}
                count={counts[id]}
                width={sheetWidth}
                actionsRef={full ? slotRefs[id] : undefined}
                link={full
                    ? (onShowOverview ? { label: `‹ ${t('scratchpad.overview')}`, onClick: onShowOverview } : undefined)
                    : { label: `${t('scratchpad.expandPage')} ›`, onClick: () => onOpenPage(id) }}
            />
        );
    };

    return (
        <div
            ref={rootRef}
            className={`scratchpad-f${handoff ? ' is-handoff' : ''}`}
            tabIndex={-1}
            onPointerDown={handleBlankPointerDown}
            onClick={handleBlankClick}
            style={{
                '--scratchpad-safe-side': `${safe.side}px`,
                '--scratchpad-safe-cards': `${safe.cards}px`,
                '--scratchpad-body-bottom': `${bodyFromBottom}px`,
            } as React.CSSProperties}
        >
            {/* 牆上的紗：單獨淡入淡出（不讓整頁一起淡，長出來的那條資訊條從頭到尾是不透明的）。收回時稍晚一點開始淡。 */}
            <motion.div
                className="scratchpad-f-scrim"
                aria-hidden="true"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: { duration: calm ? 0.12 : 0.3 } }}
                exit={{ opacity: 0, transition: { duration: calm ? 0.12 : 0.34, delay: calm ? 0 : 0.06 } }}
            />
            {/* 紙後面的大構圖跟著這一頁換，交叉淡入；收回時跟著紗一起淡掉（包一層，理由同下面卡片那一層）。 */}
            <motion.div className="scratchpad-f-content" exit={{ opacity: 0, transition: { duration: calm ? 0.08 : 0.2 } }}>
                <AnimatePresence initial={false}>
                    <motion.div
                        key={tab}
                        className="scratchpad-backdrop"
                        aria-hidden="true"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1, transition: { duration: calm ? 0.12 : 0.45 } }}
                        exit={{ opacity: 0, transition: { duration: calm ? 0.08 : 0.3 } }}
                    >
                        <Backdrop tab={tab} word={title} />
                    </motion.div>
                </AnimatePresence>
            </motion.div>
            {/* 紙：展開時從不轉長到 tilt，收回時轉回去（紙的四角比視窗大，轉著也不露底）。 */}
            <motion.div
                className="scratchpad-f-sheet"
                initial={{ rotate: 0 }}
                animate={{ rotate: tilt }}
                exit={{ rotate: 0, transition: calm ? move : { duration: LEAVE_DURATION, ease: PAPER_EASE } }}
                transition={move}
            >
                {SCRATCHPAD_TABS.map(id => {
                    const mode = modeOf(id);
                    const frame = frameOf(id);
                    const bandMotion = motionOf(id, mode, frame, wrap);
                    // 展開時每條各自從面板裡那一格長出來（這一頁的從頂上那條，另外幾條從底部各自那一格）；收回時縮回去，
                    // 總覽裡的每一行也縮回各自那一格。
                    const origin = fromPanel(panelPaperFrame(id === tab ? 'band' : slimOrder.indexOf(id), sheetWidth - SHEET_BLEED_X * 2, viewHeight));
                    // 展開的頭一幀、收回的一路上是面板裡的樣子：這一頁是面板頂上那條，另外幾條是細紙帶（見檔案頭）。
                    const faceMode: FaceMode = handoff ? (id === tab ? 'panel' : 'slim') : mode;
                    const faceMotion: PaperMotion = calm
                        ? bandMotion
                        : !isPresent ? { ...bandMotion, ...LEAVE_FACE } : id === tab && !showsOverview ? { ...bandMotion, ...ENTER_FACE } : bandMotion;
                    return (
                        <motion.div
                            key={id}
                            className={`scratchpad-sheet-band is-${mode}`}
                            data-page={id}
                            initial={calm ? false : origin}
                            animate={bandMotion.animate}
                            exit={calm ? undefined : { ...origin, transition: { duration: LEAVE_DURATION, ease: PAPER_EASE } }}
                            transition={bandMotion.transition}
                        >
                            {/* 退場的那一面拿的是 AnimatePresence 的 custom（這一次的動法），不是它自己上一次的：繞一圈時它要留到出了視口才換。 */}
                            <AnimatePresence initial={false} custom={faceMotion}>
                                <motion.div
                                    key={faceMode}
                                    className="scratchpad-sheet-band-face"
                                    custom={faceMotion}
                                    variants={PAPER_FACE_VARIANTS}
                                    initial="hidden"
                                    animate="shown"
                                    exit="gone"
                                >
                                    {face(id, faceMode)}
                                </motion.div>
                            </AnimatePresence>
                        </motion.div>
                    );
                })}
                {/* 返回：壓在頂上那條資訊條的左端（整頁裡這一頁的條、總覽裡第一行的條），豎著居中，跟著條挪；展開時等條長出來再出現。 */}
                <motion.button
                    ref={collapseRef}
                    type="button"
                    className="scratchpad-sheet-back"
                    title={collapseLabel}
                    aria-label={collapseLabel}
                    onClick={onCollapse}
                    style={{ left: BACK_LEFT, width: BACK_SIZE, height: BACK_SIZE }}
                    initial={{ opacity: 0, top: FULL_BAND_TOP + (FULL_BAND_HEIGHT - BACK_SIZE) / 2 }}
                    animate={{
                        opacity: 1,
                        top: showsOverview
                            ? SHEET_BLEED_Y + rowTops[0] + (ROW_BAND_HEIGHT - BACK_SIZE) / 2
                            : FULL_BAND_TOP + (FULL_BAND_HEIGHT - BACK_SIZE) / 2,
                        transition: { opacity: { duration: 0.2, delay: calm ? 0 : 0.3 }, top: move },
                    }}
                    exit={{ opacity: 0, transition: { duration: 0.12 } }}
                >
                    <ChevronLeft aria-hidden="true" />
                </motion.button>
                {/* 條下面的東西（這一頁的卡片，或總覽裡的三行卡）：先退後進，等條挪得差不多了再浮上來。 */}
                {/* 收回時卡片這一層一開始就淡掉：裡面那層 AnimatePresence 不跟著整頁退場（不傳下去），不包這一層的話
                    紗都淡完了、面板都出來了，卡片還整片留在上面（使用者看到的中間狀態）。 */}
                <motion.div className="scratchpad-f-content" exit={{ opacity: 0, transition: { duration: calm ? 0.08 : 0.12 } }}>
                    <AnimatePresence mode="wait">
                        {overview ? (
                            <motion.div
                                key="overview"
                                className="scratchpad-f-layer"
                                initial={{ opacity: 0, y: calm ? 0 : 28 }}
                                animate={{ opacity: 1, y: 0, transition: layerIn }}
                                exit={{ opacity: 0, transition: faceOut }}
                            >
                                {overview(sheetWidth, viewHeight)}
                            </motion.div>
                        ) : (
                            <motion.div
                                key="page"
                                className="scratchpad-f-body"
                                initial={{ opacity: 0, y: calm ? 0 : 28 }}
                                animate={{ opacity: 1, y: 0, transition: layerIn }}
                                exit={{ opacity: 0, transition: faceOut }}
                            >
                                <BandSlotContext.Provider value={slots[tab] ?? null}>{children}</BandSlotContext.Provider>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </motion.div>
            </motion.div>
            {/* 右上角的黑色直角三角：字右對齊，順著斜邊一行比一行收進去（左下半是一塊 shape-outside 的浮動）。展開時從上面落下來。 */}
            <motion.div
                className="scratchpad-triangle"
                initial={calm ? { opacity: 0 } : { opacity: 0, y: -80 }}
                animate={{ opacity: 1, y: 0 }}
                exit={calm ? { opacity: 0 } : { opacity: 0, y: -80 }}
                transition={move}
            >
                <span className="scratchpad-triangle-float" aria-hidden="true" />
                {/* 寬的寫長版；窄屏（手機）三角收小，換成短版、不寫麵包屑（scratchpad.css，使用者定 2026-11-07）。 */}
                <ScratchpadGreeting long headline className="is-wide" />
                <ScratchpadGreeting long={false} headline className="is-narrow" />
                <span className="scratchpad-intro-rule" aria-hidden="true" />
                <span className="scratchpad-triangle-row">
                    <span className="scratchpad-triangle-crumb">
                        {overview ? t('scratchpad.crumbOverview', { title: t('scratchpad.title') }) : t('scratchpad.crumb', { page: title })}
                    </span>
                    {overview && (
                        <button
                            type="button"
                            className="scratchpad-pill is-icon is-small scratchpad-triangle-help"
                            title={t('scratchpad.overviewHelpLabel')}
                            aria-label={t('scratchpad.overviewHelpLabel')}
                            aria-expanded={helpOpen}
                            aria-controls="scratchpad-overview-help"
                            onClick={() => setHelpOpen(open => !open)}
                        >
                            ?
                        </button>
                    )}
                </span>
            </motion.div>
            {overview && helpOpen && (
                <motion.p
                    id="scratchpad-overview-help"
                    className="scratchpad-overview-help"
                    role="note"
                    exit={{ opacity: 0, transition: { duration: 0.12 } }}
                >
                    {t('scratchpad.overviewHelp', { mod: PRIMARY_MODIFIER_LABEL })}
                </motion.p>
            )}
        </div>
    );
};

export default ScratchpadSheet;
