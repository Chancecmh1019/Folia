import { useEffect, useRef } from 'react';
import type {
    LibraryHomeListHandle,
    LibraryHomeListState,
    LibraryHomeTabKey,
    LibraryHomeTabsState,
} from './homeModel.contract';
import { useLibraryHomeSurfaceStore } from './useLibraryHomeSurfaceStore';

// src/library/core/home/useLibraryHomeSurfaceRegistration.ts
// 把首頁的頁籤條與當前列表交給 useLibraryHomeSurfaceStore（做法同 useLibraryDirectorySurfaceRegistration）：
// 控制程式碼經 latest-ref 讀最近一次渲染的狀態與動作；註冊與可互動無關（首頁掛著就在），列表不顯示時（賬戶面板、
// 空曲庫提示、Navidrome 未配置）傳 enabled=false 不註冊。註冊只寫 store，不讓註冊方重渲染。

export const useLibraryHomeTabsRegistration = ({
    getState,
    setTab,
    cycleTab,
}: {
    getState: () => LibraryHomeTabsState;
    setTab: (tab: LibraryHomeTabKey) => boolean;
    /** 首頁自己的頁籤迴圈鍵（bravais 的 F6）；沒有就不提供（見 LibraryHomeTabsHandle.cycleTab）。 */
    cycleTab?: (delta: 1 | -1) => boolean;
}) => {
    // 渲染時賦值而不是在 effect 裡：effect 之前的窗口裡讀到的會是上一次渲染的狀態。
    const latestRef = useRef({ getState, setTab, cycleTab });
    latestRef.current = { getState, setTab, cycleTab };
    const canCycle = Boolean(cycleTab);

    useEffect(() => useLibraryHomeSurfaceStore.getState().registerTabs({
        getState: () => latestRef.current.getState(),
        setTab: tab => latestRef.current.setTab(tab),
        ...(canCycle ? { cycleTab: (delta: 1 | -1) => latestRef.current.cycleTab?.(delta) ?? false } : {}),
    }), [canCycle]);
};

export const useLibraryHomeListRegistration = ({
    enabled,
    getState,
    setSection,
    runAction,
    importPlaylistFile,
}: {
    enabled: boolean;
    getState: () => LibraryHomeListState;
    setSection: LibraryHomeListHandle['setSection'];
    runAction: LibraryHomeListHandle['runAction'];
    importPlaylistFile?: (file: File) => Promise<boolean>;
}) => {
    const latestRef = useRef({ getState, setSection, runAction, importPlaylistFile });
    latestRef.current = { getState, setSection, runAction, importPlaylistFile };
    const canImportPlaylist = Boolean(importPlaylistFile);

    useEffect(() => {
        if (!enabled) return undefined;
        return useLibraryHomeSurfaceStore.getState().registerList({
            getState: () => latestRef.current.getState(),
            setSection: id => latestRef.current.setSection(id),
            runAction: id => latestRef.current.runAction(id),
            ...(canImportPlaylist
                ? { importPlaylistFile: (file: File) => latestRef.current.importPlaylistFile?.(file) ?? Promise.resolve(false) }
                : {}),
        });
    }, [canImportPlaylist, enabled]);
};
