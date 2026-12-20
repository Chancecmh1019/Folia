import React from 'react';
import { Compass, Disc3, ListMusic, Radio } from 'lucide-react';
import type { LibraryHomeGroupView, LibraryHomeOnlineTab, LibraryHomeTabKey } from '../../../core/home/homeModel.contract';
import type { DesktopGrid3DAction } from './DesktopGrid3DSurface';
import { GridViewTabs } from './GridViewTabs';

// src/library/suites/grid/home/OnlineGridTabs.tsx
// 線上組的二級頁籤（歌單 / 推薦 / 探索 / 專輯）在網格首頁裡的樣子：和本地、Navidrome 的 section 一樣，是頂部膠囊
// 正下方那隻小膠囊裡的選項（GridViewTabs）。有卡片列表的頁把它們交給 DesktopGrid3DSurface（和「全部」地圖入口排在
// 一隻膠囊裡）；沒有卡片列表的頁（探索、未登入、無賬戶、沒有音源）用 OnlineGridTabsRow 在同一個位置單獨畫一隻。
// 組裡只有一頁時不畫（沒有可切的）。

const ONLINE_TAB_ICONS: Record<LibraryHomeOnlineTab, React.ReactNode> = {
    playlist: <ListMusic size={13} />,
    radio: <Radio size={13} />,
    explore: <Compass size={13} />,
    albums: <Disc3 size={13} />,
};

/** 線上組的頁 → 小膠囊裡的選項；不可用的頁停用，原因在 title。 */
export const buildOnlineGridTabs = (
    group: LibraryHomeGroupView | undefined,
    active: LibraryHomeTabKey,
    onSelect: (tab: LibraryHomeTabKey) => void,
): DesktopGrid3DAction[] => {
    if (!group || group.tabs.length < 2) return [];
    return group.tabs.map(tab => ({
        id: tab.key,
        label: tab.label,
        icon: ONLINE_TAB_ICONS[tab.key as LibraryHomeOnlineTab],
        active: tab.key === active,
        disabled: Boolean(tab.disabledReason),
        title: tab.disabledReason,
        onClick: () => onSelect(tab.key),
    }));
};

/** 沒有卡片列表的線上頁上的二級頁籤：位置與 DesktopGrid3DSurface 的那一行相同（頂部膠囊正下方、同一條中線）。 */
export const OnlineGridTabsRow: React.FC<{ tabs: DesktopGrid3DAction[]; isDaylight: boolean; label: string }> = ({ tabs, isDaylight, label }) => {
    if (tabs.length === 0) return null;
    return (
        <div className="pointer-events-none absolute inset-x-0 top-2 z-10 flex justify-center px-4" data-home-online-tabs>
            <GridViewTabs tabs={tabs} isDaylight={isDaylight} label={label} />
        </div>
    );
};
