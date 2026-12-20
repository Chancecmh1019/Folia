import { useEffect, useRef, useState } from 'react';
import type { Transition } from 'framer-motion';
import type { ScratchpadTab } from '../../../stores/useScratchpadStore';

// src/components/app/scratchpad/scratchpadPaper.ts
// 四頁各一條米白的紙：這一頁是頂上的資訊條，另外三頁是底部的細紙帶（展開整頁的總覽裡四條都是一行）。左緣面板與展開整頁都這麼擺
// （使用者要的，2026-11-07：面板不再有左邊一列頁籤，好讓展開 / 收起時三條紙各自從原位長過去、縮回來）。
// 這裡是兩邊共用的：面板裡三條紙的位置、一條紙這一次怎麼動（直接挪過去，或繞一圈從下面上來）、紙裡那一面怎麼交叉淡入，
// 以及細紙帶的上下次序。

/** 一條紙的框（px）：面板裡是視窗座標，展開整頁裡是紙上座標。 */
export type PaperFrame = { top: number; left: number; width: number; height: number };

/** 一條紙這一次怎麼動：直接挪到新的框，或繞一圈（先往上出去、再從下面上來）；裡面那一面什麼時候換。 */
export type PaperMotion = {
    key: string;
    animate: Record<string, number | string | (number | string | null)[]>;
    transition: Transition;
    faceIn: Transition;
    faceOut: Transition;
};

/** 挪動、長高的曲線（與抽屜滑出同一條）。 */
export const PAPER_EASE = [0.22, 1, 0.36, 1] as const;

/**
 * 繞一圈去底部：一共多久，離開視口用掉的那一段佔多少（之後在視口外一下子跳到下面，再升上來）。
 * 從下面升回來的那一段起步快、收得乾脆（使用者嫌原來的 easeOut 拖），離開那一段是漸快的 easeIn。
 */
const WRAP_DURATION = 0.58;
const WRAP_LEAVE = 0.5;
const WRAP_RISE_EASE = [0.2, 0.8, 0.3, 1] as const;

/** 紙裡那一面的淡入淡出，時機按這一次的動法（custom）。 */
export const PAPER_FACE_VARIANTS = {
    hidden: { opacity: 0 },
    shown: (motion: PaperMotion) => ({ opacity: 1, transition: motion.faceIn }),
    gone: (motion: PaperMotion) => ({ opacity: 0, transition: motion.faceOut }),
};

/** 展開整頁裡細紙帶多高；面板裡矮一些（使用者要的，2026-11-07），展開時長到這麼高。 */
export const SLIM_HEIGHT = 36;
const PANEL_SLIM_HEIGHT = 28;

/** 左緣面板：寬 min(368px, 視窗寬 − 24px)（與 scratchpad.css 的 --scratchpad-width 一致）。 */
export const panelWidthFor = (viewWidth: number) => Math.min(368, viewWidth - 24);
/** 面板頂上那條資訊條：離視窗頂 40px（讓開標題欄），64px 高；紙都比面板寬 36px，探出面板。 */
export const PANEL_BAND_TOP = 40;
export const PANEL_BAND_HEIGHT = 64;
const PANEL_PROTRUDE = 36;
/** 面板底部三格細紙帶的上沿離視窗底邊多遠（從上往下；隔 6px，最下面一格離底邊 16px）。 */
const PANEL_SLIM_FROM_BOTTOM = [112, 78, 44] as const;
/** 面板下面那一頁給細紙帶讓出來的高度（scratchpad.css 的 .scratchpad-sheet 底邊距）。 */
export const PANEL_SLIM_ROOM = PANEL_SLIM_FROM_BOTTOM[0];
/**
 * 細紙帶上的字從左邊多遠起：展開整頁裡是紙上 186px（紙左邊多出來 160px，轉過之後約在視窗左邊 26px），
 * 面板裡挪到 26px——差的這 160px 寫在 --scratchpad-slim-shift 上（裝飾與紋理跟著挪），展開、收起時跟著紙一起變，字不跑。
 */
export const PANEL_SLIM_SHIFT = 160;

/** 面板裡一條紙的框（視窗座標）：slot 是 'band'（頂上那條）或細紙帶的第幾格（0 最上）。 */
export const panelPaperFrame = (slot: 'band' | number, viewWidth: number, viewHeight: number): PaperFrame => {
    const width = panelWidthFor(viewWidth) + PANEL_PROTRUDE;
    if (slot === 'band') return { top: PANEL_BAND_TOP, left: 0, width, height: PANEL_BAND_HEIGHT };
    return { top: viewHeight - PANEL_SLIM_FROM_BOTTOM[Math.max(0, Math.min(PANEL_SLIM_FROM_BOTTOM.length - 1, slot))], left: 0, width, height: PANEL_SLIM_HEIGHT };
};

/** 視窗的寬高（跟著視窗變）。 */
export const useViewSize = () => {
    const [size, setSize] = useState(() => (typeof window === 'undefined'
        ? { width: 1440, height: 900 }
        : { width: window.innerWidth, height: window.innerHeight }));
    useEffect(() => {
        const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight });
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);
    return size;
};

/**
 * 細紙帶的上下次序像一條傳送帶（使用者定，2026-11-06）：新收下來的那條（從下面上來）落在最下面一格，
 * 原來在下面的往上挪一格讓位，已經在上面的不動；誰也不從下面穿過另一條。面板與展開整頁共用同一個次序，
 * 展開、收起時每條細紙帶落在對面同一格。
 */
export const useSlimOrder = (tabs: readonly ScratchpadTab[], tab: ScratchpadTab): ScratchpadTab[] => {
    const orderRef = useRef<ScratchpadTab[]>([]);
    const slim = tabs.filter(id => id !== tab);
    const kept = orderRef.current.filter(id => slim.includes(id));
    const next = [...kept, ...slim.filter(id => !kept.includes(id))];
    if (next.length !== orderRef.current.length || next.some((id, index) => id !== orderRef.current[index])) orderRef.current = next;
    return orderRef.current;
};

type PaperMotionOptions = {
    calm: boolean;
    /** 繞一圈時離開視口要到哪（紙的上沿，再減去紙自己的高）、從哪回來（紙的上沿）。 */
    above: number;
    below: number;
    /**
     * 每一次都帶上的值（展開整頁裡細紙帶的 --scratchpad-slim-shift 是 0）。繞一圈那一下也得寫：animate 裡少了哪個值，
     * framer 會把它退回 initial（展開起點的 160px），從下面升上來的細紙帶字就往左挪出了紙（使用者看到的）。
     */
    settle?: Record<string, string>;
};

/**
 * 每一條紙這一次怎麼動。框或樣子變了才重算，之後（動畫途中別的狀態變了、重渲染）原樣複用同一個物件：
 * 換一個 animate 物件 framer 就會從半路直接改道去終點，繞一圈的那一下會被截斷。
 * 所有的條都朝上走（使用者定，2026-11-06）：要去當細紙帶的條（從頂上那條、從總覽的一行）先從上方離開視口，
 * 再從下面升回到底部（在視口外的那一下換高度、換樣子）；往上去的條直接挪；兩條細紙帶之間對調直接挪。
 */
export const usePaperMotions = <Mode extends string>(slimMode: Mode) => {
    const motionsRef = useRef<Partial<Record<ScratchpadTab, PaperMotion & { mode: Mode; frame: PaperFrame }>>>({});
    return (id: ScratchpadTab, mode: Mode, frame: PaperFrame, { calm, above, below, settle }: PaperMotionOptions): PaperMotion => {
        const key = `${mode}|${frame.top}|${frame.left}|${frame.width}|${frame.height}|${calm ? 1 : 0}`;
        const previous = motionsRef.current[id];
        if (previous?.key === key) return previous;
        const toBottom = !calm && previous !== undefined && previous.mode !== slimMode && mode === slimMode;
        const next: PaperMotion = toBottom
            ? {
                key,
                // null：從此刻的位置（可能還在半路）起；離開視口、在視口外跳到下面、升到細紙帶的位置。
                // 高、寬、左邊也在視口外的那一下對齊。
                animate: {
                    top: [null, above - previous.frame.height, below, frame.top],
                    height: [previous.frame.height, previous.frame.height, frame.height, frame.height],
                    left: [previous.frame.left, previous.frame.left, frame.left, frame.left],
                    width: [previous.frame.width, previous.frame.width, frame.width, frame.width],
                    ...Object.fromEntries(Object.entries(settle ?? {}).map(([name, value]) => [name, [value, value, value, value]])),
                },
                transition: {
                    duration: WRAP_DURATION,
                    times: [0, WRAP_LEAVE, WRAP_LEAVE + 0.0005, 1],
                    ease: ['easeIn', 'linear', WRAP_RISE_EASE],
                },
                // 樣子在視口外換：離開途中仍是原來的樣子，回來時已經是細紙帶。
                faceIn: { duration: 0.01, delay: WRAP_DURATION * WRAP_LEAVE },
                faceOut: { duration: 0.01, delay: WRAP_DURATION * WRAP_LEAVE },
            }
            : {
                key,
                animate: { ...frame, ...settle },
                transition: calm ? { duration: 0 } : { duration: 0.52, ease: PAPER_EASE },
                faceIn: { duration: calm ? 0.12 : 0.22, delay: calm ? 0 : 0.14 },
                faceOut: { duration: calm ? 0.08 : 0.14 },
            };
        motionsRef.current[id] = { ...next, mode, frame };
        return next;
    };
};
