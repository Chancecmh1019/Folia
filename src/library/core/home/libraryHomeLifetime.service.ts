import type { LibraryHomeResources, LibraryHomeTabKey } from './homeModel.contract';

// src/library/core/home/libraryHomeLifetime.service.ts
// 首頁資源的生命週期規則（宿主 library/app/useLibraryHomeResources 按它調）：資料的壽命跟著「首頁真的離開」，
// 不跟某一套 suite 的首頁元件。換 suite 時舊 surface 解除安裝、新 surface 掛載，資源還是同一份，繫結的 ensure 不會
// 再請求；只有下面兩種時刻讓資料作廢：
// - 首頁整個離開（切到播放頁後首頁藏起、宿主解除安裝）：線上資料放掉歸屬（清空、作廢進行中的讀取），Navidrome 概覽與
//   資料夾樹作廢——回到首頁時重新讀（test/ui/homeCardPosition 的「延遲專輯」用例鎖著：從播放頁回到首頁，
//   收藏專輯在新應答到達前是空的）。
// - 離開某個頁籤：Navidrome 概覽與資料夾樹作廢，下次進來重讀（與原先這兩個檢視隨頁籤解除安裝、進來時重讀一致）。
//   線上資料切頁籤不作廢（原先就是首頁一份，切頁籤不重讀）。

/** 首頁整個離開：放掉線上資料的歸屬，讓概覽與資料夾樹在回來時重讀。 */
export const releaseLibraryHomeResources = (resources: LibraryHomeResources): void => {
    resources.favoriteAlbums.setOwner(null);
    resources.radioFeed.setOwner(null);
    resources.navidromeOverview.invalidate();
    resources.localDirectoryTrees.invalidate();
};

/** 一級頁籤從 previous 換到 next：離開的頁簽上按頁籤讀的資料作廢。 */
export const invalidateLeftHomeTab = (
    resources: LibraryHomeResources,
    previous: LibraryHomeTabKey,
    next: LibraryHomeTabKey,
): void => {
    if (previous === next) return;
    if (previous === 'navidrome') resources.navidromeOverview.invalidate();
    if (previous === 'local') resources.localDirectoryTrees.invalidate();
};
