import type { LibraryHomeTabKey } from '../../../library/core/home/homeModel.contract';
import { closeFoliumHomeTab, useFoliumHomeTabStore } from '../../../mods/folium/registries/homeTabs';
import { subscribeCollectionOpen } from '../../../stores/useCollectionNavigationStore';
import { useSearchNavigationStore } from '../../../stores/useSearchNavigationStore';

// src/components/app/home/foliumHomePageDismissal.ts
// 首頁之外的導航關掉模組首頁頁面（FoliumHomePage）的兩條規則。頁面的選中態（activeId）在 Home 解除安裝、首頁藏起時都還在，
// 這兩條不能掛在 Home 外殼上：Lattice 下 Home 整個解除安裝，播放頁下首頁藏起超過 350ms 後首頁 surface 與它的頁籤控制程式碼也不在了。
// - 顯式開啟集合（installFoliumHomePageDismissal，主視窗啟動時裝一次）：集合層畫在原生首頁那一層裡，頁面開著時那一層
//   inert 並整個壓在頁面下面，開啟的集合看不見也點不了，所以先關掉頁面。只認 openRoot 與 push 壓了新一層；頁面開啟在
//   已有集合之上（快照不變）、瀏覽器前進後退恢復的集合（restore）都不關，頁面照舊在最上面。
// - 首頁 surface 不在時選原生頁籤（selectNativeHomeTabWithoutSurface，命令面板用）：重選當前頁籤時 homeViewTab 不變，
//   Home 外殼對它的監聽收不到；Lattice 下外殼本身也不在。所以像掛著的 surface 的頁籤控制程式碼那樣，直接關掉頁面。

/** 裝上「顯式開啟集合時關掉開著的模組首頁頁面」，返回卸下函式。 */
export const installFoliumHomePageDismissal = (): (() => void) => subscribeCollectionOpen(() => {
    if (useFoliumHomeTabStore.getState().activeId !== null) closeFoliumHomeTab();
});

/**
 * 沒有首頁 surface 的頁籤控制程式碼可用時（或控制程式碼不接這個頁籤時）選原生首頁頁籤：關掉開著的模組首頁頁面，再寫 homeViewTab。
 * 命令面板的「開啟歌單 / 本機音樂…」在控制程式碼之外走這裡（CommandPaletteNavigationContext.selectHomeViewTab）。
 */
export const selectNativeHomeTabWithoutSurface = (key: LibraryHomeTabKey): void => {
    closeFoliumHomeTab();
    useSearchNavigationStore.getState().setHomeViewTab(key);
};
