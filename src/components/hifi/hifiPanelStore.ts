import { create } from 'zustand';

// src/components/hifi/hifiPanelStore.ts
// 訊號鏈路面板開沒開。面板本身（HifiSignalPathPanel）讀它；音質頁、HiFi 徽標和命令面板的 hifi-signal-path 命令寫它。

type HifiPanelState = {
    isSignalPathOpen: boolean;
    openSignalPath: () => void;
    closeSignalPath: () => void;
};

export const useHifiPanelStore = create<HifiPanelState>(set => ({
    isSignalPathOpen: false,
    openSignalPath: () => set({ isSignalPathOpen: true }),
    closeSignalPath: () => set({ isSignalPathOpen: false }),
}));

/** 給 React 之外的呼叫方（命令、徽標的點選處理）用。 */
export const openHifiSignalPath = () => useHifiPanelStore.getState().openSignalPath();

export const closeHifiSignalPath = () => useHifiPanelStore.getState().closeSignalPath();
