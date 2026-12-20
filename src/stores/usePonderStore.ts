import { create } from 'zustand';
import { getStoredString } from './storagePrimitives';
import { isPonderHintVisibility, type PonderHintVisibility, type PonderTargetId } from '../types/ponder';
import { parsePonderSeen, serializePonderSeen, withPonderSeen } from '../utils/ponder/ponderSeenRecord';

// src/stores/usePonderStore.ts
// 「思索」教程的會話狀態與設定。
//
// 這裡只放離散事實：哪個目標正被懸停、有沒有正在進行的教程、停在第幾個場景、暫停沒有。
// 游標座標、擦除進度、時間線播放進度都不在這裡 —— 它們是每幀值，分別住在 motionSignals
// 的 MotionValue、WAAPI 動畫和 anime 的 timeline 裡，一個都不許經過 React state。

const PONDER_HINT_VISIBILITY_STORAGE_KEY = 'ponder_hint_visibility';
const PONDER_SEEN_STORAGE_KEY = 'folia_ponder_seen';

const readStoredVisibility = (): PonderHintVisibility => {
    try {
        const saved = getStoredString(PONDER_HINT_VISIBILITY_STORAGE_KEY, 'unseen');
        return isPonderHintVisibility(saved) ? saved : 'unseen';
    } catch {
        // getStoredString 只擋 SSR，不擋隱私模式下 getItem 直接拋。
        // 這裡必須自己兜住：讀設定失敗不該讓整個 store 模組匯入失敗。
        return 'unseen';
    }
};

const readStoredSeen = (): Set<string> => {
    if (typeof window === 'undefined') {
        return new Set();
    }
    try {
        return parsePonderSeen(localStorage.getItem(PONDER_SEEN_STORAGE_KEY));
    } catch {
        // 隱私模式等讀不到的情況：當作沒看過，寧可多提示也不要讓功能整個消失。
        return new Set();
    }
};

/** 正在進行的一次思索。null 表示沒有教程在開。 */
type PonderSession = { targetId: PonderTargetId; sceneIndex: number };

type PonderState = {
    /** 懸停滿 600ms 之後才會被置上，不是每次 pointermove 都寫。 */
    hoveredTargetId: PonderTargetId | null;
    session: PonderSession | null;
    isPaused: boolean;
    seenTargetIds: ReadonlySet<string>;
    ponderHintVisibility: PonderHintVisibility;
    /** 思索導航頁開著沒有。幫助頁那顆按鈕開的就是它。 */
    isNavigationOpen: boolean;

    setHoveredTargetId: (targetId: PonderTargetId | null) => void;
    openPonder: (targetId: PonderTargetId, sceneIndex?: number) => void;
    closePonder: () => void;
    /** 在當前目標的場景之間迴圈切換；sceneCount 由呼叫方從登入檔取。 */
    stepScene: (direction: -1 | 1, sceneCount: number) => void;
    setPaused: (paused: boolean) => void;
    markPonderSeen: (targetId: PonderTargetId) => void;
    setPonderHintVisibility: (visibility: PonderHintVisibility) => void;
    openNavigation: () => void;
    closeNavigation: () => void;
};

export const usePonderStore = create<PonderState>((set, get) => ({
    hoveredTargetId: null,
    session: null,
    isPaused: false,
    seenTargetIds: readStoredSeen(),
    ponderHintVisibility: readStoredVisibility(),
    isNavigationOpen: false,

    setHoveredTargetId: targetId => {
        if (get().hoveredTargetId === targetId) {
            return;
        }
        set({ hoveredTargetId: targetId });
    },

    openPonder: (targetId, sceneIndex = 0) => {
        set({ session: { targetId, sceneIndex }, isPaused: false, hoveredTargetId: null });
        get().markPonderSeen(targetId);
    },

    closePonder: () => set({ session: null, isPaused: false }),

    stepScene: (direction, sceneCount) => {
        const { session } = get();
        if (!session || sceneCount <= 0) {
            return;
        }
        const nextIndex = (session.sceneIndex + direction + sceneCount) % sceneCount;
        set({ session: { ...session, sceneIndex: nextIndex }, isPaused: false });
    },

    setPaused: paused => set({ isPaused: paused }),

    markPonderSeen: targetId => {
        const next = withPonderSeen(get().seenTargetIds, targetId);
        if (!next) {
            return;
        }
        set({ seenTargetIds: next });
        try {
            localStorage.setItem(PONDER_SEEN_STORAGE_KEY, serializePonderSeen(next));
        } catch {
            // 寫不進去就只在本次會話生效，不影響教程本身能看。
        }
    },

    setPonderHintVisibility: visibility => {
        set({ ponderHintVisibility: visibility });
        try {
            localStorage.setItem(PONDER_HINT_VISIBILITY_STORAGE_KEY, visibility);
        } catch {
            // 同上：設定不落盤也不該讓當前會話失效。
        }
    },

    openNavigation: () => set({ isNavigationOpen: true }),

    closeNavigation: () => set({ isNavigationOpen: false }),
}));

/** 設定面板與命令面板共用的一次性訂閱。 */
export const selectPonderSettingsSnapshot = (state: PonderState) => ({
    ponderHintVisibility: state.ponderHintVisibility,
    setPonderHintVisibility: state.setPonderHintVisibility,
});
