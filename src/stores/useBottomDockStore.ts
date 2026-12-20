import { create } from 'zustand';
import type { BottomLayout } from '../utils/playerBottomBarLayout';

// src/stores/useBottomDockStore.ts
// 底部那一排（進度條膠囊、面板按鈕、牆工具按鈕、歌曲卡片、字幕）共用的離散狀態，progress-bar v3：
// 現在是緊湊檔還是桌面檔、膠囊收著還是展開、有幾顆按鈕掛在膠囊右端、它們的面板開著沒有、哪面牆能定位當前歌。
// 只放離散值，不放幾何：位置由 CSS 按 <html data-bottom-layout / data-capsule> 擺，沒人量元素。

/** 膠囊此刻的樣子；none 是膠囊不在（沒在放歌、控制條被關掉、Lattice 上海報蓋著）。 */
export type DockCapsuleState = 'none' | 'rest' | 'expanded' | 'quick';

/** 牆（Lattice、bravais）上「定位正在播放的歌」那一下，緊湊檔裡由膠囊的封面按。 */
export type WallLocateAction = {
    run: () => void;
    /** 正在播放的歌在這面牆上有封面。 */
    isHere: boolean;
    /** 已經問過牆、牆還沒答。 */
    isSeeking: boolean;
    title: string;
};

type BottomDockState = {
    layout: BottomLayout;
    /** 最近一次換檔的時刻（performance.now）；卡片據此判斷自己是不是因為換檔才出現的。 */
    layoutChangedAt: number;
    /** 換檔追蹤開著（只在主視窗）；沒開時不往 <html> 寫屬性，OBS 之類的頁面不受影響。 */
    isTracking: boolean;
    capsule: DockCapsuleState;
    /** 掛在膠囊右端的按鈕，按登記者記：同一時刻可能有兩份（換頁的交接裡）。 */
    companions: Record<string, true>;
    /** 指標在掛著的按鈕上：膠囊當作還在懸停，免得指標從膠囊挪到按鈕上那一下膠囊收起來。 */
    companionHovered: boolean;
    /** 掛著的按鈕的面板開著：膠囊不再懸停展開，兩塊玻璃不疊在一起。 */
    openCompanions: Record<string, true>;
    /** 登記了定位動作的牆，按登記先後排，最後登記的生效（進 Lattice 時 Lattice 蓋在資料庫牆上面）。 */
    wallLocates: ReadonlyArray<{ owner: string; action: WallLocateAction }>;
    setLayout: (layout: BottomLayout) => void;
    setTracking: (isTracking: boolean) => void;
    setCapsule: (capsule: DockCapsuleState) => void;
    setCompanion: (id: string, attached: boolean) => void;
    setCompanionHovered: (hovered: boolean) => void;
    setCompanionOpen: (id: string, open: boolean) => void;
    setWallLocate: (owner: string, action: WallLocateAction | null) => void;
};

const withKey = (record: Record<string, true>, id: string, on: boolean): Record<string, true> => {
    if (on === id in record) return record;
    if (on) return { ...record, [id]: true };
    return Object.fromEntries(Object.entries(record).filter(([key]) => key !== id));
};

export const useBottomDockStore = create<BottomDockState>(set => ({
    layout: 'desktop',
    layoutChangedAt: 0,
    isTracking: false,
    capsule: 'none',
    companions: {},
    companionHovered: false,
    openCompanions: {},
    wallLocates: [],
    setLayout: layout => set(state => (state.layout === layout
        ? state
        : { layout, layoutChangedAt: typeof performance === 'undefined' ? 0 : performance.now() })),
    setTracking: isTracking => set(state => (state.isTracking === isTracking ? state : { isTracking })),
    setCapsule: capsule => set(state => (state.capsule === capsule ? state : { capsule })),
    setCompanion: (id, attached) => set(state => {
        const companions = withKey(state.companions, id, attached);
        return companions === state.companions ? state : { companions };
    }),
    setCompanionHovered: companionHovered => set(state => (state.companionHovered === companionHovered ? state : { companionHovered })),
    setCompanionOpen: (id, open) => set(state => {
        const openCompanions = withKey(state.openCompanions, id, open);
        return openCompanions === state.openCompanions ? state : { openCompanions };
    }),
    setWallLocate: (owner, action) => set(state => {
        const index = state.wallLocates.findIndex(entry => entry.owner === owner);
        if (!action) {
            return index < 0 ? state : { wallLocates: state.wallLocates.filter(entry => entry.owner !== owner) };
        }
        if (index >= 0) {
            const next = [...state.wallLocates];
            next[index] = { owner, action };
            return { wallLocates: next };
        }
        return { wallLocates: [...state.wallLocates, { owner, action }] };
    }),
}));

/**
 * 指標離開掛件後多留這麼久才算離開：從掛件挪回膠囊時，膠囊自己的懸停要過 20ms 才接上，
 * 中間不留這段餘量的話膠囊會先收一下再展開。
 */
const COMPANION_HOVER_RELEASE_MS = 120;
let companionHoverReleaseTimer: ReturnType<typeof setTimeout> | undefined;

/** 滑鼠或筆進了掛件（面板按鈕、牆工具按鈕）：膠囊當作還在懸停。手指不調它，補發的 mouseenter 不算。 */
export const holdCompanionHover = (): void => {
    clearTimeout(companionHoverReleaseTimer);
    useBottomDockStore.getState().setCompanionHovered(true);
};

/** 指標離開掛件；immediate 用在掛件解除安裝時，不等餘量。 */
export const releaseCompanionHover = (immediate = false): void => {
    clearTimeout(companionHoverReleaseTimer);
    if (immediate) {
        useBottomDockStore.getState().setCompanionHovered(false);
        return;
    }
    companionHoverReleaseTimer = setTimeout(() => useBottomDockStore.getState().setCompanionHovered(false), COMPANION_HOVER_RELEASE_MS);
};

/** 此刻生效的牆定位動作（最後登記的那面牆）。 */
export const selectWallLocate = (state: Pick<BottomDockState, 'wallLocates'>): WallLocateAction | null => (
    state.wallLocates.length > 0 ? state.wallLocates[state.wallLocates.length - 1].action : null
);

/** 緊湊檔、而且膠囊在：掛件（面板按鈕、牆工具按鈕）這時才縮排膠囊右端。 */
export const useIsDockCompactWithCapsule = (): boolean => useBottomDockStore(
    state => state.layout === 'compact' && state.capsule !== 'none',
);

export const useIsBottomLayoutCompact = (): boolean => useBottomDockStore(state => state.layout === 'compact');

// 把檔位和膠囊狀態寫到 <html> 上，CSS 照著擺位置。只在主視窗開著追蹤時寫；值不變不寫。
if (typeof document !== 'undefined') {
    const sync = (state: BottomDockState) => {
        const root = document.documentElement;
        if (!state.isTracking) {
            root.removeAttribute('data-bottom-layout');
            root.removeAttribute('data-capsule');
            return;
        }
        if (root.getAttribute('data-bottom-layout') !== state.layout) root.setAttribute('data-bottom-layout', state.layout);
        if (root.getAttribute('data-capsule') !== state.capsule) root.setAttribute('data-capsule', state.capsule);
    };
    useBottomDockStore.subscribe(sync);
}
