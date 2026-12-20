import { create } from 'zustand';

// src/stores/useWallHandoffStore.ts
// 兩面牆的翻牌交接（設計稿 §7「進入佇列」：資料庫牆 ↔ Lattice）的會話狀態機。App 不認識任何 suite：資料庫那面牆
// （bravais 的 stage）以「首頁牆」的身份登記一個 peer，Lattice 登記另一個；App 的 director 在檢視切換的同一刻開一次會話，
// 兩邊各自訂閱會話、按階段動起來，並把「我準備好了」報回來。時間表（各段時長）由 director 傳進來，store 不依賴元件。
//
// 階段：
// - 進 Lattice（to-lattice）：closing（首頁牆合上縫、關上窗；Lattice 掛上、量好尺寸，海報全部側立看不見）→ 兩邊都報
//   準備好（或超時）後 flipping（從起點向外一波翻牌：首頁牆翻出、Lattice 翻進）→ 結束（首頁牆解除安裝）。
// - 回資料庫牆（from-lattice）：waiting（Lattice 照常顯示；首頁牆在下面掛上，磁貼側立、縫合著、窗關著）→ 首頁牆報畫好了
//   之後 flipping（Lattice 翻出、首頁牆翻進）→ opening（Lattice 解除安裝；縫張開、窗開啟）→ 結束。等不到就放棄（Lattice 照舊淡出）。
// - 降低動態效果（mode = fade）：不翻牌，整面淡入淡出交叉（Lattice 淡入蓋上 / 淡出露出），flipping 這一段就是淡入淡出。
//   進 Lattice 時首頁牆不用合縫（一開始就算準備好），仍要等 Lattice 掛上、量好尺寸再開始淡入（第一次進 Lattice 時它的
//   chunk 還在載入，不等的話首頁牆先沒了、Lattice 還沒畫出來）。
// 計時器都在這裡（離散的幾次 set），不經過 React 的逐幀更新。

export type WallHandoffDirection = 'to-lattice' | 'from-lattice';
export type WallHandoffMode = 'flip' | 'fade';
export type WallHandoffPhase = 'closing' | 'waiting' | 'flipping' | 'opening';
export type WallHandoffPoint = { x: number; y: number };
export type WallHandoffRect = { x: number; y: number; width: number; height: number };

/** 進 Lattice 時首頁牆交給 Lattice 的對齊資訊（客戶區座標）。 */
export type WallHandoffAlign = {
    /** 首頁牆上展開著的聚焦卡（起點那張）；沒有為 null。 */
    card: WallHandoffRect | null;
    /** 首頁牆的一個格點（格子左上角）。 */
    gridPoint: WallHandoffPoint;
};

export type WallHandoffTiming = {
    /** flipping（翻牌一整波）的時長。 */
    waveMs: number;
    /** 降低動態效果時淡入淡出交叉的時長。 */
    fadeMs: number;
    /** 回資料庫牆：翻完之後縫張開、窗開啟的那一段。 */
    openMs: number;
    /** 進 Lattice：等兩邊準備好的上限，到點照樣開翻。 */
    closeTimeoutMs: number;
    /** 回資料庫牆：等首頁牆畫好的上限，到點放棄交接。 */
    waitTimeoutMs: number;
};

export type WallHandoffSession = {
    id: number;
    direction: WallHandoffDirection;
    mode: WallHandoffMode;
    phase: WallHandoffPhase;
    /** 進 Lattice：縫合上、窗關上了；回資料庫牆：掛上並畫好了。 */
    homeReady: boolean;
    /** 進 Lattice：Lattice 量好尺寸、擺好了相機。回資料庫牆時不用（Lattice 一直在）。 */
    latticeReady: boolean;
    /** 波次的起點（客戶區座標），開翻時定下。 */
    origin: WallHandoffPoint | null;
    /** 開翻的時刻（performance.now()）；兩邊按它對錶。 */
    startedAt: number | null;
    /** 首頁牆有沒有透光的窗（visualizer 要不要墊著）；回資料庫牆時首頁牆掛上後才知道，之前為 null。 */
    seeThrough: boolean | null;
    align: WallHandoffAlign | null;
    timing: WallHandoffTiming;
};

/** 首頁牆（資料庫的 stage）登記的 peer：此刻能不能交接、有沒有窗、換層轉場是不是降級了。 */
export type WallHandoffHomePeer = {
    canHandoff: () => boolean;
    seeThrough: () => boolean;
    reduced: () => boolean;
};

/** Lattice 登記的 peer：回資料庫牆時波次從哪裡開始（展開 / 聚焦的海報中心；沒有為 null = 視口中心）。 */
export type WallHandoffLatticePeer = {
    getOrigin: () => WallHandoffPoint | null;
};

type WallHandoffState = {
    session: WallHandoffSession | null;
    homePeer: WallHandoffHomePeer | null;
    latticePeer: WallHandoffLatticePeer | null;
    registerHomePeer: (peer: WallHandoffHomePeer) => () => void;
    registerLatticePeer: (peer: WallHandoffLatticePeer) => () => void;
    /** 開一次會話（頂掉還沒結束的那次）。返回會話 id。 */
    begin: (options: {
        direction: WallHandoffDirection;
        mode: WallHandoffMode;
        seeThrough: boolean | null;
        timing: WallHandoffTiming;
    }) => number;
    /** 首頁牆準備好了：進 Lattice 時帶上起點與對齊資訊；回資料庫牆時帶上有沒有窗、要不要降級。 */
    markHomeReady: (id: number, report?: {
        origin?: WallHandoffPoint | null;
        align?: WallHandoffAlign | null;
        seeThrough?: boolean;
        reduced?: boolean;
    }) => void;
    /** Lattice 量好尺寸、擺好相機了（進 Lattice）。 */
    markLatticeReady: (id: number) => void;
    /** 首頁牆掛上後報告有沒有窗（回資料庫牆：visualizer 可以早一點裝上）。 */
    reportSeeThrough: (id: number, seeThrough: boolean) => void;
    /** 放棄這次交接（檢視又切走了、等不到）。 */
    abort: () => void;
};

let nextSessionId = 1;
let timer: ReturnType<typeof setTimeout> | null = null;

const clearTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
};

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

const viewportCenter = (): WallHandoffPoint => (
    typeof window === 'undefined'
        ? { x: 0, y: 0 }
        : { x: window.innerWidth / 2, y: window.innerHeight / 2 }
);

export const useWallHandoffStore = create<WallHandoffState>((set, get) => {
    /** 只在會話還是 `id` 那一次時改它。 */
    const patch = (id: number, next: Partial<WallHandoffSession>) => {
        const session = get().session;
        if (!session || session.id !== id) return null;
        const updated = { ...session, ...next };
        set({ session: updated });
        return updated;
    };

    const finish = (id: number) => {
        const session = get().session;
        if (!session || session.id !== id) return;
        clearTimer();
        set({ session: null });
    };

    const schedule = (delayMs: number, run: () => void) => {
        clearTimer();
        timer = setTimeout(() => {
            timer = null;
            run();
        }, Math.max(0, delayMs));
    };

    /** 開翻：定下起點與時刻，排好下一段。 */
    const startWave = (id: number, origin: WallHandoffPoint | null) => {
        const session = patch(id, { phase: 'flipping', origin: origin ?? viewportCenter(), startedAt: now() });
        if (!session) return;
        const { timing } = session;
        const waveMs = session.mode === 'fade' ? timing.fadeMs : timing.waveMs;
        if (session.direction === 'to-lattice') {
            schedule(waveMs, () => finish(id));
            return;
        }
        // 回資料庫牆：淡入淡出交叉沒有「縫張開、窗開啟」那一段（縫與窗本來就開著）。
        if (session.mode === 'fade') {
            schedule(waveMs, () => finish(id));
            return;
        }
        schedule(waveMs, () => {
            if (!patch(id, { phase: 'opening' })) return;
            schedule(timing.openMs, () => finish(id));
        });
    };

    const tryStartToLattice = (id: number) => {
        const session = get().session;
        if (!session || session.id !== id || session.phase !== 'closing') return;
        if (session.homeReady && session.latticeReady) startWave(id, session.origin);
    };

    return {
        session: null,
        homePeer: null,
        latticePeer: null,
        registerHomePeer: peer => {
            set({ homePeer: peer });
            return () => {
                if (get().homePeer === peer) set({ homePeer: null });
            };
        },
        registerLatticePeer: peer => {
            set({ latticePeer: peer });
            return () => {
                if (get().latticePeer === peer) set({ latticePeer: null });
            };
        },
        begin: ({ direction, mode, seeThrough, timing }) => {
            clearTimer();
            const id = nextSessionId;
            nextSessionId += 1;
            const session: WallHandoffSession = {
                id,
                direction,
                mode,
                phase: direction === 'to-lattice' ? 'closing' : 'waiting',
                // 淡入淡出交叉：首頁牆不合縫，一開始就算準備好。
                homeReady: direction === 'to-lattice' && mode === 'fade',
                latticeReady: false,
                origin: null,
                startedAt: null,
                seeThrough,
                align: null,
                timing,
            };
            set({ session });
            if (direction === 'to-lattice') {
                schedule(timing.closeTimeoutMs, () => startWave(id, get().session?.origin ?? null));
            } else {
                schedule(timing.waitTimeoutMs, () => {
                    const current = get().session;
                    if (current?.id === id && current.phase === 'waiting') finish(id);
                });
            }
            return id;
        },
        markHomeReady: (id, report = {}) => {
            const session = get().session;
            if (!session || session.id !== id || session.homeReady) return;
            if (session.direction === 'to-lattice') {
                // 等不到已經按時開翻了：起點和時刻兩邊對過表，遲到的回報不能再改（test/formal 的模型查出來的）。
                if (session.phase !== 'closing') return;
                patch(id, {
                    homeReady: true,
                    origin: report.origin ?? null,
                    align: report.align ?? null,
                });
                tryStartToLattice(id);
                return;
            }
            if (session.phase !== 'waiting') return;
            patch(id, {
                homeReady: true,
                seeThrough: report.seeThrough ?? session.seeThrough,
                mode: report.reduced ? 'fade' : session.mode,
            });
            startWave(id, get().latticePeer?.getOrigin() ?? null);
        },
        markLatticeReady: id => {
            const session = get().session;
            if (!session || session.id !== id || session.latticeReady || session.direction !== 'to-lattice') return;
            patch(id, { latticeReady: true });
            tryStartToLattice(id);
        },
        reportSeeThrough: (id, seeThrough) => {
            const session = get().session;
            if (!session || session.id !== id || session.seeThrough === seeThrough) return;
            patch(id, { seeThrough });
        },
        abort: () => {
            clearTimer();
            if (get().session) set({ session: null });
        },
    };
});

/** 交接中的哪一面：資料庫牆（home）或 Lattice。 */
export type WallHandoffSide = 'home' | 'lattice';

/** 這一面在這次交接裡是離開（out）還是進來（in）。 */
export const resolveWallHandoffRole = (session: WallHandoffSession | null, side: WallHandoffSide): 'in' | 'out' | null => {
    if (!session) return null;
    const leaving: WallHandoffSide = session.direction === 'to-lattice' ? 'home' : 'lattice';
    return side === leaving ? 'out' : 'in';
};
