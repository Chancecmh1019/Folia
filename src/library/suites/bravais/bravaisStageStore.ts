import { create } from 'zustand';
import type { BravaisLayer } from './bravaisLayer';

// src/library/suites/bravais/bravaisStageStore.ts
// bravais 的層棧：surface 推層描述，stage 讀。只有兩個位：首頁層（BravaisHome 一直掛著）與頂層（宿主只掛導航棧
// 棧頂那一層的集合 surface，中間層不在場——返回時那一層重新掛載、重新推）。
// 每次登記拿一個 token：AnimatePresence 換層時新舊 surface 的掛載 / 解除安裝先後不定，舊的那個解除安裝時只放掉自己的
// 登記，頂不掉接手的新層。模組作用域的 store 跨 stage 解除安裝存活（離開首頁約 350ms 後 stage 解除安裝）。
// 另記一條「待用的起點」：stage 在開啟一張磁貼之前記下被點的 slot，新層到達時把它當起點磁貼（設計稿 §7）。

export type BravaisLayerSlot = 'home' | 'top';

export type BravaisLayerRegistration = { token: number; layer: BravaisLayer };

/**
 * 開啟一張磁貼時記下的起點：哪一層、哪個 slot。slotKey 為 null 是「這次明確沒有起點磁貼」（縫裡的直達入口開啟的
 * 集合不在屏內）：新層不讀佈局記憶裡的起點、beforePush 也不拿鍵盤焦點補一個，以縫為中心排序。
 */
export type BravaisPendingOrigin = { fromLayerKey: string; slotKey: string | null };

export type BravaisStageState = {
    home: BravaisLayerRegistration | null;
    top: BravaisLayerRegistration | null;
    pendingOrigin: BravaisPendingOrigin | null;
};

const EMPTY: BravaisStageState = { home: null, top: null, pendingOrigin: null };

/** 登記或更新：同一個 token 更新層描述，新 token 頂替舊的持有者。 */
export const applyLayerRegistration = (
    state: BravaisStageState,
    slot: BravaisLayerSlot,
    token: number,
    layer: BravaisLayer,
): BravaisStageState => {
    const current = state[slot];
    if (current && current.token === token && current.layer === layer) return state;
    return { ...state, [slot]: { token, layer } };
};

/** 放掉登記：只放自己的（舊持有者晚一步解除安裝不清掉新持有者）。 */
export const releaseLayerRegistration = (
    state: BravaisStageState,
    slot: BravaisLayerSlot,
    token: number,
): BravaisStageState => (state[slot]?.token === token ? { ...state, [slot]: null } : state);

/**
 * 此刻該畫哪一層：導航深度為 0 時是首頁層；否則是頂層。頂層還沒到（lazy 的 surface 還在載入、換層時新舊交接的
 * 那一拍，或這一層回退給了 grid）時沿用上一次畫的層，不閃成空牆。`owned` 表示這一層確實歸 bravais 渲染，
 * stage 只在 owned 時接鍵盤與外觀動作。
 */
export const resolveCurrentLayer = ({
    depth,
    home,
    top,
    previous,
}: {
    depth: number;
    home: BravaisLayerRegistration | null;
    top: BravaisLayerRegistration | null;
    previous: BravaisLayer | null;
}): { layer: BravaisLayer | null; owned: boolean } => {
    if (depth <= 0) return { layer: home?.layer ?? previous, owned: Boolean(home) };
    if (top) return { layer: top.layer, owned: true };
    return { layer: previous, owned: false };
};

export const useBravaisStageStore = create<BravaisStageState>(() => EMPTY);

let nextToken = 1;

/** surface 掛載時拿一個 token（StrictMode 下雙掛載各拿各的）。 */
export const takeBravaisLayerToken = () => {
    const token = nextToken;
    nextToken += 1;
    return token;
};

export const registerBravaisLayer = (slot: BravaisLayerSlot, token: number, layer: BravaisLayer) => {
    useBravaisStageStore.setState(state => applyLayerRegistration(state, slot, token, layer));
};

export const releaseBravaisLayer = (slot: BravaisLayerSlot, token: number) => {
    useBravaisStageStore.setState(state => releaseLayerRegistration(state, slot, token));
};

export const setBravaisPendingOrigin = (origin: BravaisPendingOrigin | null) => {
    useBravaisStageStore.setState({ pendingOrigin: origin });
};

/** 取走待用的起點：只有它記下時的那一層正是換層前畫的那一層才算數。 */
export const takeBravaisPendingOrigin = (fromLayerKey: string | null): BravaisPendingOrigin | null => {
    const origin = useBravaisStageStore.getState().pendingOrigin;
    if (!origin) return null;
    useBravaisStageStore.setState({ pendingOrigin: null });
    return origin.fromLayerKey === fromLayerKey ? origin : null;
};
