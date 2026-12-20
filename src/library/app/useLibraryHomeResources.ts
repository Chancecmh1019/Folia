import { useEffect, useRef, useState } from 'react';
import type { LibraryHomeFeedOwner, LibraryHomeResources } from '../core/home/homeModel.contract';
import type { HomeSurfaceProps } from '../../components/app/home/homeSurfaceTypes';
import { createFavoriteAlbumsFeed, createRadioFeed } from '../core/home/online/onlineHomeFeeds.service';
import { onlineHomeFeedDeps } from '../core/home/online/onlineHomeFeedDeps.service';
import { createLibraryHomeActions } from '../core/home/libraryHomeActions.service';
import { createNavidromeHomeLibrary } from '../core/home/navidrome/navidromeHomeLibrary.service';
import { navidromeHomeLibraryDeps } from '../core/home/navidrome/navidromeHomeLibraryDeps.service';
import { createLocalDirectoryTrees } from '../core/directory/localDirectoryTrees.service';
import { localDirectoryTreesDeps } from '../core/directory/localDirectoryTreesDeps.service';
import { invalidateLeftHomeTab, releaseLibraryHomeResources } from '../core/home/libraryHomeLifetime.service';
import { closeOpenLibraryDirectory } from '../core/directory/useLibraryDirectorySessionStore';
import { useSearchNavigationStore } from '../../stores/useSearchNavigationStore';
import { omni } from '../../services/onlineMusic/omni';
import { createLibraryHomePort } from './createLibraryHomePort';

// src/library/app/useLibraryHomeResources.ts
// 首頁外殼持有的首頁資源（與 useLibraryDirectoryBatchController 同一個做法）：一個首頁一份，生命週期跟著首頁，
// 不隨渲染重建——任何 suite 的首頁都訂閱同一份。資料的歸屬由正在顯示的首頁 surface 經繫結設定、讀取經繫結 ensure；
// 換 suite 時新 surface 認領的是同一份資料，不重新請求。資料什麼時候作廢由這裡按「首頁真的離開」決定
// （core/home/libraryHomeLifetime.service）：首頁整個藏起（active=false，切到播放頁之後）或宿主解除安裝時放掉線上資料的歸屬、
// 讓 Navidrome 概覽與資料夾樹作廢，並關掉開啟著的目錄（目錄會話隨之丟掉）；離開 Navidrome / 本地頁籤時讓那個頁籤的
// 資料作廢。首頁動作的埠經 ref 現讀最新的 surface。
//
// 「收藏專輯變了」的通知仍是視窗事件 `folia-refresh-favorite-albums`（變更埠在訂閱 / 取消訂閱專輯後派發，
// 應用裡別處與探針也派發它）：在這裡保留一個相容的監聽，收到就讓收藏專輯資源重新讀。監聽放在宿主而不是某個
// suite 的首頁裡，換 suite 不會漏掉通知；資源本身不碰 window，單測不需要 DOM 事件。

export const FAVORITE_ALBUMS_CHANGED_EVENT = 'folia-refresh-favorite-albums';

export const useLibraryHomeResources = (
    surface: HomeSurfaceProps,
    {
        active = true,
    }: {
        /** 首頁此刻在顯示（Home 外殼在 isHomeFullyHidden 時為 false：首頁的 surface 已經解除安裝）。 */
        active?: boolean;
    } = {},
): LibraryHomeResources => {
    // 渲染時賦值（不放 effect）：effect 之前的窗口裡動作會讀到上一次渲染的曲庫與回撥。
    const surfaceRef = useRef(surface);
    surfaceRef.current = surface;
    const [resources] = useState<LibraryHomeResources>(() => ({
        favoriteAlbums: createFavoriteAlbumsFeed(onlineHomeFeedDeps),
        radioFeed: createRadioFeed(onlineHomeFeedDeps),
        actions: createLibraryHomeActions(createLibraryHomePort(() => surfaceRef.current)),
        navidromeOverview: createNavidromeHomeLibrary(navidromeHomeLibraryDeps),
        localDirectoryTrees: createLocalDirectoryTrees(localDirectoryTreesDeps),
    }));

    // 首頁真的離開：藏起（surface 已在同一次提交裡解除安裝，子元件的清理先於這裡）與宿主解除安裝都算。
    // 回到首頁時 surface 重新掛載、繫結重新認領與 ensure，於是重新讀（homeCardPosition 的延遲專輯用例鎖著它）。
    useEffect(() => {
        if (!active) return undefined;
        return () => {
            releaseLibraryHomeResources(resources);
            closeOpenLibraryDirectory();
        };
    }, [active, resources]);

    // 頁籤切換不經任何 suite：直接看搜尋導航 store 的首頁頁籤（訂閱不觸發渲染，Home 不因此重渲染）。
    useEffect(() => useSearchNavigationStore.subscribe((state, previous) => {
        invalidateLeftHomeTab(resources, previous.homeViewTab, state.homeViewTab);
    }), [resources]);

    useEffect(() => {
        const reloadFavoriteAlbums = () => {
            void resources.favoriteAlbums.reload();
        };
        window.addEventListener(FAVORITE_ALBUMS_CHANGED_EVENT, reloadFavoriteAlbums);
        return () => window.removeEventListener(FAVORITE_ALBUMS_CHANGED_EVENT, reloadFavoriteAlbums);
    }, [resources]);

    // 賬號上的推薦偏好存過：電臺卡片讀過的就重讀（每日推薦那張的封面跟著換），正在讀的等這一輪結束。
    useEffect(() => {
        const { radioFeed } = resources;
        let pendingOwner: LibraryHomeFeedOwner | null = null;
        const stopWatchingFeed = radioFeed.subscribe(() => {
            if (!pendingOwner) return;
            const { owner, status } = radioFeed.getSnapshot();
            // 資源換歸屬才會換掉這個物件，即使後來切回原賬號也不能沿用這次重新整理。
            if (owner !== pendingOwner) {
                pendingOwner = null;
            } else if (status !== 'loading') {
                pendingOwner = null;
                void radioFeed.reload();
            }
        });
        const stopWatchingSaves = omni.subscribeRecommendationPreferenceSaves(providerId => {
            const { owner, status, data } = radioFeed.getSnapshot();
            if (owner?.providerId !== providerId) return;
            if (status === 'loading') pendingOwner = owner;
            else if (data !== null) void radioFeed.reload();
        });
        return () => {
            stopWatchingSaves();
            stopWatchingFeed();
        };
    }, [resources]);

    return resources;
};
