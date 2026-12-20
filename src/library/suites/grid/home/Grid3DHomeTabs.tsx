import React from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { PanelsTopLeft } from 'lucide-react';
import type { LibraryHomeGroupView } from '../../../core/home/homeModel.contract';
import type { LibraryHomeExtraTab } from '../../../core/suite/suite.contract';

// src/library/suites/grid/home/Grid3DHomeTabs.tsx
// 網格首頁頂部的膠囊：首頁兩級頁籤的一級那一排——Folia、當前線上音源（名字跟著當前音源，只是一個頁籤；換音源在賬戶 / 登入窗口裡做）、本地、
// Navidrome，後面接模組的首頁頁面、舞臺與佇列拼貼這幾個「去哪兒」。二級頁簽在它正下方的小膠囊裡（GridViewTabs：
// 線上組的歌單 / 推薦 / 探索 / 專輯，本地與 Navidrome 的 section）。資料都是 Grid3D 給的，這裡只畫。

const HIGHLIGHT_LAYOUT_ID = 'home-active-tab-pill-desktop';

type Grid3DHomeTabsProps = {
    groups: readonly LibraryHomeGroupView[];
    onSelectGroup: (group: LibraryHomeGroupView) => void;
    extraTabs?: readonly LibraryHomeExtraTab[];
    isDaylight: boolean;
    stage: { enabled: boolean; active: boolean; open?: () => void };
    /** 佇列拼貼（或探索頁上的探索拼貼）的入口；不該出現時為 null。 */
    lattice: { explore: boolean; open: () => void } | null;
};

export const Grid3DHomeTabs: React.FC<Grid3DHomeTabsProps> = ({
    groups,
    onSelectGroup,
    extraTabs,
    isDaylight,
    stage,
    lattice,
}) => {
    const { t } = useTranslation();
    const navPillBg = isDaylight ? 'bg-black/5' : 'bg-white/10';
    const inactiveText = isDaylight ? 'text-black/60 hover:text-black' : 'text-white/60 hover:text-white';
    const activeText = isDaylight ? 'text-black font-bold' : 'text-black';

    return (
        <div className={`relative ${navPillBg} backdrop-blur-md p-1 rounded-3xl scale-90 md:scale-100 origin-center max-w-full`}>
            {/* 窄窗口裡放不下一行時折成兩行（圓角是 3xl：一行時仍是膠囊形）。 */}
            <div className="inline-flex max-w-full flex-wrap items-center justify-center gap-0" role="navigation">
                {groups.map((group) => {
                    return (
                        <span key={group.key} title={group.disabledReason || group.label} className="inline-flex">
                            <button
                                type="button"
                                data-home-group={group.key}
                                disabled={group.target === null}
                                aria-label={group.disabledReason || group.label}
                                aria-current={group.active ? 'page' : undefined}
                                onClick={() => onSelectGroup(group)}
                                className={`relative inline-flex items-center justify-center px-4 py-1.5 rounded-full text-xs md:text-sm font-medium transition-colors duration-300 whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-35 ${group.active ? activeText : inactiveText}`}
                            >
                                {group.active && (
                                    <motion.span
                                        layoutId={HIGHLIGHT_LAYOUT_ID}
                                        className="absolute inset-0 rounded-full bg-white shadow-sm"
                                        transition={{ type: 'spring', stiffness: 460, damping: 36, mass: 0.9 }}
                                    />
                                )}
                                {/* 線上組的名字是音源的名字，長短不定：太長的截斷，全名在 title。 */}
                                <span className="relative z-10 block max-w-[9rem] truncate">{group.label}</span>
                            </button>
                        </span>
                    );
                })}
                {extraTabs?.map(tab => (
                    <button key={tab.id} type="button" onClick={tab.select}
                        className={`relative inline-flex items-center justify-center px-4 py-1.5 rounded-full text-xs md:text-sm font-medium whitespace-nowrap ${inactiveText}`}>
                        {tab.label}
                    </button>
                ))}
                {stage.enabled && (
                    <button
                        onClick={() => stage.open?.()}
                        data-stage-active={stage.active ? 'true' : 'false'}
                        className={`relative inline-flex items-center justify-center px-4 py-1.5 rounded-full text-xs md:text-sm font-medium transition-colors duration-300 whitespace-nowrap ${inactiveText}`}
                    >
                        <span className="relative z-10">{t('home.stage')}</span>
                    </button>
                )}
                {/* 播放佇列的海報檢視和 Stage 一樣屬於「去哪兒」，所以它在這一排，
                    而不是標題旁的工具圖示。沒有在播歌曲時佇列也是空的，直接不出現。
                    平時只佔一個圖示的寬度，指標懸停或鍵盤聚焦時才展開文字——這一排
                    已經有幾個內容 tab，多一個常駐文字就把膠囊撐得太長。點選始終直達。
                    在「探索」頁簽上它開啟的是同一面牆，鋪的是探索頁的條目（探索拼貼）：
                    探索頁有條目可鋪時出現，不看有沒有在播歌曲。 */}
                {lattice && (
                    <button
                        onClick={lattice.open}
                        data-testid="home-lattice-pill"
                        title={t(lattice.explore ? 'home.latticeExplore' : 'home.lattice')}
                        aria-label={t(lattice.explore ? 'home.latticeExplore' : 'home.lattice')}
                        className={`group relative inline-flex items-center justify-center px-3 py-1.5 rounded-full text-xs md:text-sm font-medium transition-colors duration-300 whitespace-nowrap ${inactiveText}`}
                    >
                        <PanelsTopLeft size={14} className="relative z-10 shrink-0" />
                        <span
                            aria-hidden="true"
                            className="relative z-10 max-w-0 overflow-hidden opacity-0 transition-all duration-300 ease-out group-hover:ml-1.5 group-hover:max-w-28 group-hover:opacity-100 group-focus-visible:ml-1.5 group-focus-visible:max-w-28 group-focus-visible:opacity-100"
                        >
                            {t(lattice.explore ? 'home.latticeExplore' : 'home.latticeLabel')}
                        </span>
                    </button>
                )}
            </div>
        </div>
    );
};

export default Grid3DHomeTabs;
