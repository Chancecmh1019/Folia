import { create } from 'zustand';

// src/stores/useCapsulePaletteStore.ts
// 進度條膠囊和命令面板之間的約定：膠囊在場時把自己登記在這裡，面板開啟那一刻看見它就從它
// 原地長出來；面板開著時告訴膠囊「您現在是我」，膠囊就淡出，免得兩個疊在一起。

type CapsulePaletteState = {
    /** 能讓面板從它長出來的膠囊節點；膠囊被隱藏、在定位模式裡或不渲染時為 null。 */
    anchor: HTMLElement | null;
    /** 面板正以膠囊為外殼開著（含收起動畫期間之前的那一刻）。 */
    isMorphed: boolean;
    setAnchor: (anchor: HTMLElement | null) => void;
    setIsMorphed: (isMorphed: boolean) => void;
};

export const useCapsulePaletteStore = create<CapsulePaletteState>(set => ({
    anchor: null,
    isMorphed: false,
    setAnchor: anchor => set(state => (state.anchor === anchor ? state : { anchor })),
    setIsMorphed: isMorphed => set(state => (state.isMorphed === isMorphed ? state : { isMorphed })),
}));
