import { KIT_EASE } from '../../modal/settings/kit/motion';
import type { OnlineProviderId } from '../../../types/onlineMusic';
import type { LoginScene } from '../window/loginView';

// src/components/login/done/loginDoneFrame.ts
// 登入成功的動畫，寫成時間的一個函式：給出離每一件事過了多久（掃了碼、手機上確認了、讀到了賬號），
// 回這一刻畫什麼。它不碰介面，也不看鐘：畫的人（LoginDone.tsx）每一幀來問一次，測試直接問某一刻。
// 跳過就是問「結束的那一刻」。數都照樣機的那一份（u5-signin 的 paint）。
//
// 先後：掃碼之後平臺的顏色從那一塊畫的中間長滿它，出現手機；確認之後手機換成人、一道弧繞著轉；
// 讀到賬號之後那一塊畫收成一個圓，顏色從它鋪滿整個視窗，頭像和兩行字落下，記號作水印，一個圈和對勾；
// 站 520 毫秒；然後視窗放大著淡出，頭像飛向切換器。從讀到賬號到回到應用 1.8 秒。

/** 離每一件事過了多少毫秒；還沒有發生的是 null。沒有「已掃碼」這一步的登入（瀏覽器登入）scan 一直是 null。 */
export type LoginDoneSince = { scan: number | null; confirm: number | null; read: number | null };

/** 讀到賬號之後的幾個時刻（毫秒）：顏色離開那一塊畫，全都到齊，視窗開始離開，結束。 */
export const LOGIN_DONE = { front: 110, shown: 740, leave: 1260, end: 1800 } as const;

export interface LoginDoneFrame {
    /** 那一塊畫裡：二維碼（或者瀏覽器的小畫）和它的白底還剩多少。 */
    source: number;
    /** 顏色在那一塊畫上長到哪了：0 是中間一個點，1 是長滿，圓角也跟著從圓到方。 */
    cover: number;
    /** 圖形後面那個柔和的圓。 */
    disc: number;
    phone: number;
    person: number;
    /** 等手機確認時從圖形往外走的兩個圈：各自走到哪了（0 到 1）和有多顯。 */
    rings: Array<{ at: number; opacity: number }>;
    /** 讀賬號時繞著轉的那道弧：有多顯，轉到幾度。 */
    arc: { opacity: number; turn: number };
    /** 那一塊畫收成圓：0 是原來的圓角，1 是一個圓。 */
    gather: number;
    /** 顏色的前沿從那一塊畫走到視窗最遠的角：還沒離開那一塊畫是 null。 */
    front: number | null;
    /** 緊跟在前沿後面的那一道光有多亮。 */
    light: number;
    /** 頭像：有多顯，離落定的位置還差多少（1 是還在那一塊畫的高度），多大，影子落定了多少。 */
    picture: { opacity: number; lift: number; scale: number; settle: number };
    /** 「登入成功！」和名字：各自出現了多少（還差的那一截乘上 10 和 12 畫素就是它們還要升的高度）。 */
    line1: number;
    line2: number;
    /** 平臺的記號作水印：有多顯，離落定的位置還差多少。 */
    watermark: { opacity: number; drift: number };
    /** 從頭像往外走的那一個圈。 */
    ping: { opacity: number; scale: number };
    tick: number;
    /** 視窗該離開了：它自己放大著淡出。 */
    leaving: boolean;
    /** 離開時兩行字、對勾和水印先走：它們還剩多少。 */
    words: number;
    /**
     * 頭像飛向切換器：橫著走了多少（兩頭慢），往下走了多少（先落出視窗，再滑過去），還剩多顯，
     * 白圈還剩多少，角上平臺的記號出現了多少。視窗還沒離開時是 null。
     */
    flight: { across: number; down: number; opacity: number; ring: number; mark: number } | null;
    ended: boolean;
}

type Ease = (x: number) => number;

// 把 CSS 的 cubic-bezier 算成函式：給走過的時間的比例，回走過的路的比例。
const bezier = ([x1, y1, x2, y2]: readonly number[]): Ease => {
    const curve = (t: number, a: number, b: number) => (((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t + 3 * a) * t;
    const slope = (t: number, a: number, b: number) => (3 * (1 - 3 * b + 3 * a) * t + 2 * (3 * b - 6 * a)) * t + 3 * a;
    return x => {
        if (x <= 0) return 0;
        if (x >= 1) return 1;
        let t = x;
        for (let step = 0; step < 8; step += 1) {
            const s = slope(t, x1, x2);
            if (Math.abs(s) < 1e-4) break;
            t = Math.min(1, Math.max(0, t - (curve(t, x1, x2) - x) / s));
        }
        return curve(t, y1, y2);
    };
};

const OUT = bezier(KIT_EASE.out);
const STANDARD = bezier(KIT_EASE.standard);
const IN_OUT = bezier(KIT_EASE.inOut);
const LINEAR: Ease = x => x;

/** 一段從 `from` 走到 `to`（毫秒）的變化在 t 這一刻走了多少：之前是 0，之後是 1。 */
const part = (t: number, from: number, to: number, ease: Ease = OUT): number => ease(Math.min(1, Math.max(0, (t - from) / (to - from))));
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

/** 兩個圈一輪走多久。 */
const RING_PERIOD_MS = 1800;

/**
 * 這一刻畫什麼。`clock` 是一隻一直走的鐘（毫秒），只管轉著的東西：圈走到哪、弧轉到幾度。
 * 沒有「已掃碼」這一步的登入，顏色在確認的那一刻長出來，手機和圈不出現。
 */
export const loginDoneFrame = (since: LoginDoneSince, clock: number): LoginDoneFrame => {
    // 還沒有發生的事當它在很久以後：所有跟著它的變化都還是 0。沒有「已掃碼」的登入，掃碼和確認是同一刻：
    // 手機和圈要到掃碼之後 200 毫秒才出來，而確認之後 200 毫秒它們已經走完了，所以一直是 0。
    const s = since.scan ?? since.confirm ?? -Infinity;
    const c = since.confirm ?? -Infinity;
    const g = since.read ?? -Infinity;
    const l = g - LOGIN_DONE.leave;

    // 讀到賬號之後，那一塊畫裡的東西 140 毫秒走掉。
    const gone = 1 - part(g, 0, 140, STANDARD);
    const ringStrength = part(s, 450, 650) * (1 - part(c, 0, 150, STANDARD));
    const landed = part(g, 200, 640);
    const pinged = part(g, 520, 960);
    const words = 1 - part(l, 0, 140, STANDARD);
    const flown = Math.min(1, Math.max(0, (l - 40) / 480));

    return {
        source: 1 - part(s, 0, 110, STANDARD),
        // 顏色自己長滿要 420 毫秒；賬號讀到得早，就在它離開那一塊畫之前的這一段里長滿。
        cover: Math.max(part(s, 0, 420), part(g, 0, LOGIN_DONE.front)),
        disc: part(s, 180, 460) * gone,
        phone: part(s, 200, 460) * (1 - part(c, 0, 200, STANDARD)),
        person: part(c, 120, 400) * gone,
        rings: [0, 0.5].map(offset => {
            const at = (((clock / RING_PERIOD_MS + offset) % 1) + 1) % 1;
            return { at: OUT(at), opacity: ringStrength * (1 - at) * 0.5 };
        }),
        arc: { opacity: part(c, 100, 350) * gone, turn: (clock * 0.3) % 360 },
        gather: part(g, 0, LOGIN_DONE.front, IN_OUT),
        front: g >= LOGIN_DONE.front ? part(g, LOGIN_DONE.front, 570, IN_OUT) : null,
        light: 0.16 * part(g, 110, 220, STANDARD) * (1 - part(g, 430, 570, STANDARD)),
        picture: { opacity: part(g, 200, 340, STANDARD), lift: 1 - part(g, 200, 640, IN_OUT), scale: mix(1.2, 1, landed), settle: landed },
        line1: part(g, 250, 530),
        line2: part(g, 290, 610),
        watermark: { opacity: part(g, 220, 620, STANDARD), drift: 1 - part(g, 140, 940) },
        ping: { opacity: pinged > 0 && pinged < 1 ? (1 - pinged) * 0.5 : 0, scale: mix(1, 1.7, pinged) },
        tick: part(g, 560, LOGIN_DONE.shown),
        leaving: l >= 0,
        words,
        flight: l >= 0 ? {
            across: IN_OUT(flown),
            down: STANDARD(flown),
            opacity: 1 - part(l, 510, 540, LINEAR),
            ring: 1 - IN_OUT(flown),
            mark: part(l, 180, 380, STANDARD),
        } : null,
        ended: g >= LOGIN_DONE.end,
    };
};

/** 動效關著的時候沒有這段動畫：讀到賬號就是結束，視窗照常關掉。開著的時候視窗留到動畫讓它走。 */
export const loginDonePlays = (reducedMotion: boolean): boolean => !reducedMotion;

/**
 * 這一刻動畫放不放，也就是畫它的那個迴圈轉不轉。動效關著（`still`）不放。讀到賬號之後（`done`）一直放到
 * 它自己說結束：視窗在那之前就走了，頭像還在路上。讀到賬號之前，只在視窗開著、掃了碼或者正在讀賬號的
 * 時候放：視窗一關那一次登入就停了，可登入的狀態要留到下一次開啟才清（畫面留到視窗淡出），只看狀態
 * 會一直放下去。
 */
export const loginDonePlaying = ({ open, still, scene, done }: { open: boolean; still: boolean; scene: LoginScene; done: boolean }): boolean => (
    // 登入之後的檢查（checking）接著讀賬號的那一段放：人和弧留著，等檢查有了結果。
    !still && (done || (open && (scene === 'scanned' || scene === 'reading' || scene === 'checking')))
);

/**
 * 誰的頭像正要從視窗飛向切換器（沒有就是 null）：選中的那個平臺的，從確認之後讀賬號起（賬號讀到的那一刻
 * 切換器就認得它了，要趕在那之前說），到動畫放完。動效關著沒有；視窗在讀賬號的時候關了也沒有。
 */
export const loginDoneLanding = ({ open, still, confirmed, done, providerId }: {
    open: boolean; still: boolean; confirmed: boolean; done: boolean; providerId: OnlineProviderId | null;
}): OnlineProviderId | null => (!still && (done || (open && confirmed)) ? providerId : null);
