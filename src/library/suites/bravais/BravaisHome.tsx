import React, { useCallback } from 'react';
import type { LibraryHomeSurfaceProps } from '../../core/suite/suite.contract';
import type { LibraryHomeTabKey } from '../../core/home/homeModel.contract';
import { isOnlineHomeTab } from '../../core/home/homeSources';
import { useLibraryHomeSources } from '../../core/home/useLibraryHomeSources';
import { useLibraryHomeOnline } from '../../core/home/online/useLibraryHomeOnline';
import { useLibraryHomeActions } from '../../core/home/useLibraryHomeActions';
import { useLibraryHomeDirectory } from '../../core/home/useLibraryHomeDirectory';
import { useLibraryHomeTabsRegistration } from '../../core/home/useLibraryHomeSurfaceRegistration';
import { setBravaisSearchOpen } from './bravaisHomeUiStore';
import { useBravaisHomeChrome } from './useBravaisHomeChrome';
import { BravaisHomeLocal, BravaisHomeNavidrome, BravaisHomeOnline } from './BravaisHomeSources';
import BravaisHomeExplore from './BravaisHomeExplore';
import { BravaisHomeNoSources } from './BravaisHomeNotice';
import BravaisHomeFolia from './BravaisHomeFolia';

// src/library/suites/bravais/BravaisHome.tsx
// 首頁 surface（B9，設計稿 §10.5）：兩級頁籤——縫裡一級是組（Folia、當前線上音源、本地、Navidrome），二級是組裡的頁
// （線上組的歌單 / 電臺 / 專輯 / 探索，本地三行，Navidrome 的 section）。各頁（歌單 / 電臺 / 專輯 / 探索 / 本地 / Navidrome）都鋪牆；
// Folia 組是聚合歌單的牆（BravaisHomeFolia）。探索按網格探索拼貼的
// 排法鋪（BravaisHomeExplore）。與 TUI、網格用同一套首頁
// 繫結（來源與頁籤、線上列表、首頁資源與動作都來自 core，換 suite 不重新請求），按當前來源掛一個來源元件
// （BravaisHomeSources），它把當前頁籤 / section 的卡片投影成首頁層推進 stage store；這裡自己只渲染一個不可見的錨點。
// 切頁籤 = 換首頁層（`home:<頁籤>`）：stage 整牆出場 → 入場；本地四行、Navidrome 的 section 是縫裡的二級切換，不換層。
// 頁籤條交給首頁 surface 控制程式碼（useLibraryHomeTabsRegistration），命令面板的「開啟歌單 / 本地…」寫的是同一個頁籤。

const BravaisHome: React.FC<LibraryHomeSurfaceProps> = (props) => {
    const {
        account,
        user,
        playlists,
        cloudPlaylist,
        navidromeEnabled,
        localMusicState,
        setLocalMusicState,
        homeResources,
        directoryActions,
        onOpenGridView,
        isInteractive,
        declaredActions,
    } = props;
    const sources = useLibraryHomeSources({ account, user, playlists, cloudPlaylist, navidromeEnabled, folia: true });
    const { tab, setTab, tabs, groups, noOnlineSources, online } = sources;
    const onlineList = useLibraryHomeOnline(homeResources, sources);
    const { scanPercent, snapshot: actionState } = useLibraryHomeActions(homeResources.actions);
    const { directoryKey, hiddenScope } = useLibraryHomeDirectory({
        tab,
        providerId: online.providerId,
        localRow: localMusicState.activeRow,
    });

    const selectTab = useCallback((key: LibraryHomeTabKey) => {
        const target = tabs.find(candidate => candidate.key === key);
        // 不可用的頁不讓選，除非它是某個組的落點：線上組一頁都不可用（沒有啟用音源、當前音源沒有這些頁）時仍要進得去，
        // 那一頁說的正是為什麼不可用、去哪裡啟用。
        if (!target || (target.disabledReason && !groups.some(group => group.target === key))) return false;
        props.onNativeTabSelected?.();
        setBravaisSearchOpen(false);
        setTab(key);
        return true;
    }, [groups, setTab, tabs, props.onNativeTabSelected]);

    const chrome = useBravaisHomeChrome({
        tab,
        tabs,
        groups,
        noOnlineSources,
        providerId: online.providerId,
        selectTab,
        scanPercent,
        scanning: Boolean(actionState.scan?.active),
        props,
    });
    // F6 的迴圈也交給控制程式碼：模組的首頁頁面蓋住首頁時牆的按鍵監聽讓出，頁面裡按 F6 經控制程式碼接著迴圈。
    useLibraryHomeTabsRegistration({
        getState: () => ({ active: tab, tabs, groups }),
        setTab: selectTab,
        cycleTab: chrome.cycleTab,
    });
    const tabLabel = (key: LibraryHomeTabKey) => tabs.find(candidate => candidate.key === key)?.label ?? key;
    const common = {
        chrome,
        directoryKey,
        hiddenScope,
        declaredActions,
        isInteractive,
        homeActions: homeResources.actions,
        onOpenGridView,
    };

    return (
        <div
            data-library-home="bravais"
            data-library-surface="home"
            data-ponder-page-scope="bravais-wall"
            aria-hidden
            className="pointer-events-none absolute inset-0"
        >
            {tab === 'folia' ? (
                <BravaisHomeFolia
                    {...common}
                    meta={tabLabel('folia')}
                    playlists={props.localPlaylists}
                    localSongs={props.localSongs}
                    online={online}
                    account={account}
                />
            ) : isOnlineHomeTab(tab) && chrome.noSources ? (
                <BravaisHomeNoSources chrome={chrome} isInteractive={isInteractive} meta={groups.find(group => group.key === 'online')?.label ?? ''} layerKey={`home:${tab}`} />
            ) : tab === 'explore' ? (
                <BravaisHomeExplore
                    chrome={chrome}
                    online={online}
                    account={account}
                    isInteractive={isInteractive}
                    declaredActions={declaredActions}
                    playback={props.playback}
                    onPlaySong={props.onPlaySong}
                    onOpenGridView={onOpenGridView}
                />
            ) : isOnlineHomeTab(tab) ? (
                <BravaisHomeOnline {...common} tab={tab} online={online} list={onlineList} account={account} />
            ) : tab === 'local' ? (
                <BravaisHomeLocal
                    {...common}
                    meta={tabLabel('local')}
                    localSongs={props.localSongs}
                    catalog={props.localLibraryCatalog}
                    activeRow={localMusicState.activeRow}
                    setActiveRow={row => setLocalMusicState(previous => ({ ...previous, activeRow: row }))}
                    treesResource={homeResources.localDirectoryTrees}
                    directoryActions={directoryActions}
                />
            ) : (
                <BravaisHomeNavidrome {...common} meta={tabLabel('navidrome')} overview={homeResources.navidromeOverview} />
            )}
        </div>
    );
};

export default BravaisHome;
