import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { getI18n } from 'react-i18next';
import { useFoliumRegistryEntries } from '../../../mods/runtime/registry';
import { closeFoliumHomeTab, homeTabsRegistry, selectFoliumHomeTab, useFoliumHomeTabStore } from '../../../mods/folium/registries/homeTabs';
import { resolveFoliumLabel } from '../../../mods/params/params';
import type { LibraryHomeExtraTab } from '../../../library/core/suite/suite.contract';
import type { LibraryHomeTabKey } from '../../../library/core/home/homeModel.contract';
import { useLibraryHomeSurfaceStore } from '../../../library/core/home/useLibraryHomeSurfaceStore';
import { useSearchNavigationStore } from '../../../stores/useSearchNavigationStore';

// src/components/app/home/useFoliumHomeNavigation.ts
// Resolve localized owned pages without sending their IDs to native data-source navigation.
// Home 外殼常駐呼叫它，所以這裡只訂閱生成擴充套件頁籤必需的東西：登入檔條目、開著的頁面（activeId），有條目時再加介面語言。
// 沒裝模組時條目一直是同一個空陣列、activeId 一直是 null、語言讀作空串，首頁外殼的渲染次數與沒有模組介面時相同。
// 原生頁籤、日夜間這些只有頁面開著才用得到的訂閱在 FoliumHomePage 裡，隨頁面掛載。

const subscribeLanguage = (onChange: () => void) => {
    const i18n = getI18n();
    i18n?.on('languageChanged', onChange);
    return () => { i18n?.off('languageChanged', onChange); };
};

export function useFoliumHomeNavigation() {
    const entries = useFoliumRegistryEntries(homeTabsRegistry);
    const activeId = useFoliumHomeTabStore(state => state.activeId);
    // 標籤按介面語言解析；沒有條目時快照恆為空串，切語言不讓外殼重渲染。
    const hasEntries = entries.length > 0;
    const language = useSyncExternalStore(subscribeLanguage, () => (hasEntries ? getI18n()?.language ?? '' : ''));
    const extraTabs = useMemo<LibraryHomeExtraTab[]>(() => [...entries]
        .sort((left, right) => (left.def.order ?? 500) - (right.def.order ?? 500) || left.id.localeCompare(right.id))
        .map(entry => ({ id: entry.id, label: resolveFoliumLabel(entry.def.label, language, entry.name),
            active: entry.id === activeId,
            select: () => { selectFoliumHomeTab(entry.id); } })), [activeId, entries, language]);
    const activeEntry = entries.find(entry => entry.id === activeId) ?? null;
    const pageOpen = activeEntry !== null;
    // Native commands continue to select the original music-source tabs, dismissing an owned page.
    // 只在有頁面開著時監聽。監聽掛在外殼（而不是 FoliumHomePage）上：首頁在播放頁下整個藏起時頁面元件已經解除安裝，
    // 這時命令面板選原生頁籤只會寫 homeViewTab（首頁 surface 不在，沒有頁籤控制程式碼），回到首頁仍要看到選的那個頁籤。
    useEffect(() => {
        if (!pageOpen) return undefined;
        return useSearchNavigationStore.subscribe((state, previous) => {
            if (state.homeViewTab !== previous.homeViewTab) closeFoliumHomeTab();
        });
    }, [pageOpen]);
    return { extraTabs, activeEntry };
}

/**
 * 頁面頁頭裡點原生頁籤：走首頁 surface 登記的頁籤控制程式碼（與命令面板選原生頁籤同一條路），而不是直接寫 homeViewTab，
 * 套件選頁籤時的副作用（Bravais 收起縫裡的搜尋框、TUI 收起賬戶列表；Grid / Bravais 的控制程式碼自己也會先關掉頁面）
 * 不會被繞過。控制程式碼拒絕（頁籤不可選）時什麼都不做，頁面留著；沒有控制程式碼時退回 writeHomeViewTab。切過去了就關掉頁面。
 * 返回頁簽有沒有切過去。
 */
export const selectNativeHomeTabFromPage = (key: LibraryHomeTabKey, writeHomeViewTab: (key: LibraryHomeTabKey) => void): boolean => {
    const handle = useLibraryHomeSurfaceStore.getState().tabs;
    if (handle) {
        if (!handle.setTab(key)) return false;
    } else {
        writeHomeViewTab(key);
    }
    closeFoliumHomeTab();
    return true;
};
