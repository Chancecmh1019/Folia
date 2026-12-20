import React, { useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
    CalendarPlus,
    Check,
    Compass,
    DiscAlbum,
    Folder,
    FoldHorizontal,
    Hash,
    History,
    LayoutGrid,
    ListFilter,
    Library,
    ListMusic,
    Maximize2,
    MicVocal,
    Radio,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { BravaisLayer, BravaisSeamTab } from './bravaisLayer';
import type { BravaisHomeAccount, BravaisHomeEntry, BravaisHomeSection, BravaisHomeShortcut } from './bravaisHomeModels';
import type { BravaisSeamLevel } from './bravaisSeamLevel';
import BravaisSeamAccountSwitcher from './BravaisSeamAccountSwitcher';
import BravaisSeamHomeTools, { homePageLayout } from './BravaisSeamHomeTools';
import { abbreviateSeamTabLabel, abbreviateSeamTabLabels } from './bravaisSeamTabLabels';
import { useBravaisSeamTabsFit } from './useBravaisSeamTabsFit';
import { BravaisSeamFlipText, useBravaisSeamFade } from './BravaisSeamFlip';
import { useBravaisReducedTransitions } from './bravaisMotion';
import { bravaisRevealMotion, BRAVAIS_SEAM_FLIP_IN_EASING_BEZIER } from './bravaisSeamMotion';
import { BRAVAIS_SEAM_FLIP_IN_MS } from './bravaisConstants';
import BravaisSeamFilterField from './BravaisSeamFilterField';
import { useBravaisUiStore } from './bravaisUiStore';
import { openBravaisFilter } from './useBravaisSeamFilter';
import './bravaisHome.css';

// src/library/suites/bravais/BravaisSeamHome.tsx
// 首頁窄縫 / 首頁書脊（設計稿 §5「開合」、§10.5）：摺疊、豎排「書庫」、頁籤（五個一級頁籤，豎排並列成一排書脊）、
// 二級切換（本地四行、Navidrome 的 section——切換整面翻牌，不換層）、管理隱藏檢視的開關、掃描進度、給 B10 留的賬戶位，
// 底部一格格的工具按鈕（搜尋、目錄、管理隱藏、Navidrome 重新整理、佇列 / 播放頁 / 舞臺 / 設定）與本地「⋯」。
// 文案都來自層描述（已翻譯），回撥都是 surface 給的；這裡只排版。
// fb2 重排（使用者實測：120px 裡太擠、底部圖示擠成一團）：
// - 從上到下：導航區（頁頭 + 二級切換 + 管理隱藏，唯一可伸縮的一段，放不下時可滾）→ 掃描進度 → 賬戶位 → 狀態
//   → 工具格（BravaisSeamHomeTools：常駐圖示兩列，次要的收進「⋯」）。各段是自然高度、互不重疊，
//   整體在播放條安全區之上（縫內容的底部內邊距）。
// - 頁頭：頁籤豎排（writing-mode: vertical-rl，與縫裡豎排標題同一套排版語言），一列一個頁籤。最上面一行是「書庫」
//   小字；摺疊按鈕單獨一行，在標題之下、頁籤列之上（窄縫與書脊一樣）。
// - 縱向放不下全名時頁籤縮成一個字（bravaisSeamTabLabels），按測量決定（useBravaisSeamTabsFit），全名留在
//   title / aria-label。
// - fb2 第二輪：「書庫」是頁頭最上面一行小字，摺疊按鈕緊挨在它下面。縮減順序：先視覺隱藏這行標題（讀屏仍讀得到，
//   頁籤列的 aria-label 也是它）→ 再把頁籤縮成一個字 → 再不夠導航區在裡面滾。三級都按測量（useBravaisSeamTabsFit）。
// fb3（使用者實測）：
// - 導航區分上下兩段：頁頭（標題、摺疊、頁籤）貼頂；中段（掃描進度、二級切換、管理隱藏、狀態、線上頁籤的賬戶入口）
//   在頁頭與工具格之間的剩餘空間裡豎直居中，不貼著頁籤。放不下時中段回到自然高度、與頁頭一起在導航區裡滾。
// - 二級切換（本地的資料夾 / 專輯 / 藝術家 / 歌單，Navidrome 的 section）縱向一項一行，只有啟用項顯示豎排文字
//   （圖示在上、文字豎寫），其餘只顯示圖示（aria-label / title 是全名）。啟用項的文字與頁籤同級退讓：short 時縮成
//   一個字。選中態與頁籤區分：頁籤是填色的塊，二級切換是強調色 + 側邊一道細線。
// - 工具格固定四格（搜尋、設定、佇列、「⋯」），其餘進「⋯」；書脊上「⋯」先展開縫再開選單（BravaisSeamHomeTools）。
//   方案 C（2026-11-13）：工具格上面多一組本頁格（目錄、匯入資料夾、重新整理……），按優先順序直接成格，並進頁籤的高度階梯
//   （useBravaisSeamTabsFit 的 pageRows）：入口能留時本頁一行行讓 → 入口進「⋯」→ 本頁一行行進「⋯」→ 頁籤縮成一個字。
// - 未登入時賬戶位只是一個「連線線上平臺」入口（BravaisSeamAccountSwitcher）；「先搜幾首喜歡的歌」那行不再顯示。
// fb4（使用者實測）：賬戶入口（已登入的切換按鈕、未登入的「連線線上平臺」、書脊上的圖示）不在中段了，挪到導航區與
// 工具格之間、貼著工具格（自然高度，導航區照舊是唯一可伸縮的一段）。平臺列表從入口往上彈出、絕對定位蓋在導航區上，
// 不推擠頁籤，所以頁籤的縮減級別與列表開合無關。中段只剩掃描進度、二級切換、管理隱藏、狀態，仍按 fb3 豎直居中。
// 當前頁過濾（設計稿 §7.6）：過濾輸入位（BravaisSeamFilterField）只在正在輸入或有過濾詞時出現，排在導航區與賬戶入口
// 之間（自然高度，導航區照舊是唯一可伸縮的一段，頁籤的縮減按剩下的高度重新量）；平時不佔窄縫的縱向空間，入口是牆上
// 直接打字與「⋯」裡的「過濾當前頁」。書脊（64px）放不下輸入框：過濾中只有一個強調色的過濾圖示，點它或打字先展開成窄縫。
// 動效（設計稿 §7「縫內的過渡」）：換頁籤時整條縫像磁貼一樣翻成新頁籤（useBravaisSeam，2026-10-09 起與原型一致；之前
// 頁籤列不動、只翻中段，線上頁籤的中段常常是空的，看上去是硬切）；換二級切換時各行滑到新位置、新的文字翻進來；縮減
// 級別變了頁頭淡入新的樣子；掃描進度、管理隱藏的開關淡入 / 淡出；狀態文字換了翻進新的一行。降低動效時都只淡入淡出。
// 直達入口（特殊集合：我喜歡的音樂、私人 FM、全部歌曲…）：二級切換是「換這面牆看什麼」（tab，選中態），入口是「開啟那張
// 集合」（普通按鈕），所以分開成兩組、中間一道線。點它交給 stage 的 openShortcut（與點牆上那張卡同一條開啟路徑）。放不下時
// 入口先於二級切換讓位，挪進「⋯」選單（useBravaisSeamTabsFit）。
// fb11（使用者實測：只有圖示和窄縫其它部分不統一；入口孤零零浮在中間）：
// - 入口改成文字：豎排（與頁籤、啟用的二級切換同一套 vertical-rl），各入口並排成幾列豎行（一頁籤最多兩個，並排只佔
//   最長那個的高度），顯示種類的固定短名（libraryBravaisHome.special.*；provider 給的卡名可能帶暱稱、長短不一），全名仍在
//   aria-label / title。字號小一級、字重常規、顏色是副文色——與強調色 + 粗體的啟用二級切換分得開，不像又一組頁籤。
// - 位置靠下：入口是中段的第二塊（.bravais-seam-home-jumps），貼在中段底部（離賬戶入口 / 工具格一個段間距）；二級切換、
//   掃描進度、狀態仍在上面剩下的空間裡豎直居中。

/**
 * B10 賬戶位：首頁線上頁籤窄縫裡的平臺切換（account-select / account-logout）放在這裡。B9 只給一個空容器，掛著
 * `data-bravais-account-slot=<providerId>`；裡面是賬戶入口，點了開啟共用的登入視窗。
 * 容器裡是 BravaisSeamAccountSwitcher（書脊上是一個圖示按鈕）。
 * fb4：容器是首頁窄縫的直接子級，排在工具格正上方。
 */
export const BravaisSeamAccountSlot: React.FC<{ account: BravaisHomeAccount; compact: boolean }> = ({ account, compact }) => (
    <div className="bravais-seam-account" data-bravais-account-slot={account.providerId} aria-label={account.providerLabel}>
        <BravaisSeamAccountSwitcher account={account} compact={compact} />
    </div>
);

export const seamTabClassName = (tab: BravaisSeamTab) => `bravais-seam-home-tab${tab.active ? ' is-active' : ''}`;

/** 二級切換的圖示（線上組的頁、本地四行與 Navidrome 的 section 按 key 取；未知的 key 用 LayoutGrid）。 */
const SECTION_ICONS: Record<string, React.ComponentType<{ 'aria-hidden'?: boolean }>> = {
    playlist: ListMusic,
    radio: Radio,
    explore: Compass,
    folders: Folder,
    albums: DiscAlbum,
    artists: MicVocal,
    playlists: Library,
    'recently-added': CalendarPlus,
    'recently-played': History,
    // 首頁 Folia 的標籤頁籤（速記簿「時刻」裡打的標籤）。
    tags: Hash,
};

export const SectionIcon: React.FC<{ section: BravaisHomeSection }> = ({ section }) => {
    const Icon = SECTION_ICONS[section.key] ?? LayoutGrid;
    return <Icon aria-hidden />;
};

/**
 * 二級切換（fb3）：縱向一項一行，啟用項是圖示 + 豎排文字（short 時文字縮成一個字），其餘只有圖示；全名在
 * aria-label / title。`measure` 是全名測量副本（span，不可聚焦、不進無障礙樹）。
 */
export const HomeSeamSections: React.FC<{
    sections: readonly BravaisHomeSection[];
    label?: string;
    short: boolean;
    onSelect?: (key: string) => void;
    measure?: boolean;
    /** 橫的縫（BravaisSeamHomeRow）裡排成一行。 */
    orientation?: 'vertical' | 'horizontal';
}> = ({ sections, label, short, onSelect, measure = false, orientation = 'vertical' }) => {
    const reduced = useBravaisReducedTransitions();
    const activeKey = sections.find(section => section.active)?.key ?? '';
    const labelText = (section: BravaisHomeSection) => (short ? abbreviateSeamTabLabel(section.label) : section.label);
    const body = (section: BravaisHomeSection) => (
        <>
            <SectionIcon section={section} />
            {section.active && <span className="is-label" aria-hidden>{labelText(section)}</span>}
        </>
    );
    if (measure) {
        return (
            <div className="bravais-seam-sections">
                {sections.map(section => <span key={section.key} className={`bravais-seam-section${section.active ? ' is-active' : ''}`}>{body(section)}</span>)}
            </div>
        );
    }
    return (
        <div className={`bravais-seam-sections${short ? ' is-short' : ''}`} role="tablist" aria-label={label} aria-orientation={orientation}>
            {sections.map(section => (
                // 換啟用項：文字從舊的一行挪到新的一行，各行滑到新位置（只在啟用項變了時量，layoutDependency），新的文字像
                // 翻牌一樣轉進來；降低動效時不滑、文字淡入。
                <motion.button
                    key={section.key}
                    layout={reduced ? false : 'position'}
                    layoutDependency={activeKey}
                    transition={{ duration: BRAVAIS_SEAM_FLIP_IN_MS / 1000, ease: BRAVAIS_SEAM_FLIP_IN_EASING_BEZIER }}
                    type="button"
                    role="tab"
                    aria-selected={section.active}
                    aria-label={section.label}
                    title={section.title ?? section.label}
                    disabled={section.disabled}
                    data-bravais-section={section.key}
                    className={`bravais-seam-section${section.active ? ' is-active' : ''}`}
                    onClick={() => onSelect?.(section.key)}
                >
                    <SectionIcon section={section} />
                    <AnimatePresence initial={false}>
                        {section.active && (
                            <motion.span
                                key="label"
                                className="is-label"
                                aria-hidden
                                initial={reduced ? { opacity: 0 } : { rotateY: -90, transformPerspective: 1400 }}
                                animate={{ rotateY: 0, opacity: 1 }}
                                transition={{ duration: (reduced ? BRAVAIS_SEAM_FLIP_IN_MS / 2 : BRAVAIS_SEAM_FLIP_IN_MS) / 1000, ease: BRAVAIS_SEAM_FLIP_IN_EASING_BEZIER }}
                            >
                                {labelText(section)}
                            </motion.span>
                        )}
                    </AnimatePresence>
                </motion.button>
            ))}
        </div>
    );
};

/**
 * 直達入口（特殊集合，fb11）：並排的幾列豎排文字按鈕，顯示種類的短名（`names`），全名在 aria-label / title；`rule` 時上面
 * 一道分隔線（與二級切換隔開）。`measure` 是測量副本（span，不可聚焦、不進無障礙樹）。
 */
export const HomeSeamShortcuts: React.FC<{
    shortcuts: readonly BravaisHomeShortcut[];
    /** 排在後面的動作入口（偏好設定這類）：同一列、同樣的豎排字，點了直接做事。 */
    entries?: readonly BravaisHomeEntry[] | null;
    label?: string;
    rule: boolean;
    onOpen?: (shortcut: BravaisHomeShortcut) => void;
    measure?: boolean;
}> = ({ shortcuts, entries, label, rule, onOpen, measure = false }) => {
    const { t } = useTranslation();
    // A provider's extra radio goes by its own name (Guess You Like); the other kinds by their fixed short names.
    const name = (shortcut: BravaisHomeShortcut) => ((shortcut.special === 'fm-station' || shortcut.itemKey.startsWith('card:cloud:ytm-uploads:')) && shortcut.label
        ? shortcut.label
        : t(`libraryBravaisHome.special.${shortcut.special}`));
    return (
        <div className="bravais-seam-shortcuts-wrap">
            {rule && <span className="bravais-seam-shortcuts-rule" aria-hidden />}
            <div className="bravais-seam-shortcuts" role={measure ? undefined : 'group'} aria-label={measure ? undefined : label}
                data-bravais-shortcuts={measure ? undefined : ''}>
                {shortcuts.map(shortcut => (measure ? (
                    <span key={shortcut.special} className="bravais-seam-shortcut"><span className="is-label">{name(shortcut)}</span></span>
                ) : (
                    <button
                        key={shortcut.special}
                        type="button"
                        className="bravais-seam-shortcut"
                        data-bravais-seam-action={`shortcut-${shortcut.special}`}
                        data-bravais-shortcut={shortcut.special}
                        aria-label={shortcut.label}
                        title={shortcut.label}
                        onClick={() => (onOpen ? onOpen(shortcut) : shortcut.open())}
                    >
                        <span className="is-label" aria-hidden>{name(shortcut)}</span>
                    </button>
                )))}
                {entries?.map(entry => (measure ? (
                    <span key={entry.id} className="bravais-seam-shortcut"><span className="is-label">{entry.label}</span></span>
                ) : (
                    <button key={entry.id} type="button" className="bravais-seam-shortcut" data-bravais-seam-action={entry.id}
                        aria-label={entry.label} title={entry.label} onClick={entry.run}>
                        <span className="is-label" aria-hidden>{entry.label}</span>
                    </button>
                )))}
            </div>
        </div>
    );
};

/**
 * 頁頭：標題與豎排頁籤（真按鈕），或它的全名測量副本（span，不可聚焦、不進無障礙樹）。`lead` 是頁籤那一列旁邊的
 * 東西（摺疊按鈕；測量副本里是同尺寸的佔位）：單獨一行，排在頁籤列上面（窄縫與書脊一樣）。
 * fb2 第二輪（使用者看了截圖）：「書庫」改成頁頭最上面一行小字（橫排），不再與頁籤列並排佔一大塊；摺疊按鈕緊挨在它
 * 下面單獨一行（第三輪：不與第一個頁籤並排），再下面是頁籤列。空間不夠時先隱藏這行標題（`hideTitle`：視覺隱藏，
 * 讀屏仍讀得到；摺疊按鈕那一行不隱藏，兩份測量副本里都有它），再不夠才把頁籤縮成一個字。
 */
const HomeSeamHead: React.FC<{
    title: string;
    hideTitle: boolean;
    tabs: readonly BravaisSeamTab[];
    shorts: readonly string[] | null;
    lead: React.ReactNode;
    onSelectTab?: (key: string) => void;
    measure?: boolean;
}> = ({ title, hideTitle, tabs, shorts, lead, onSelectTab, measure = false }) => {
    return (
        <div className="bravais-seam-home-head">
            <div className={`bravais-seam-home-title${hideTitle ? ' is-hidden' : ''}`} data-bravais-home-title={measure ? undefined : hideTitle ? 'hidden' : 'shown'}>
                {title}
            </div>
            <div className="bravais-seam-home-side">
                {lead}
                {tabs.length > 0 && (measure ? (
                    <div className="bravais-seam-tabs">
                        {tabs.map(tab => <span key={tab.key} className={seamTabClassName({ ...tab, active: false })}>{tab.label}</span>)}
                    </div>
                ) : (
                    <div className={`bravais-seam-tabs${shorts ? ' is-short' : ''}`} role="tablist" aria-label={title} aria-orientation="vertical">
                        {tabs.map((tab, index) => (
                            <button
                                key={tab.key}
                                type="button"
                                role="tab"
                                aria-selected={tab.active}
                                aria-label={shorts ? tab.label : undefined}
                                title={tab.title ?? tab.label}
                                disabled={tab.disabled}
                                data-bravais-tab={tab.key}
                                data-bravais-tab-short={shorts ? 'true' : undefined}
                                className={seamTabClassName(tab)}
                                onClick={() => onSelectTab?.(tab.key)}
                            >
                                {shorts ? shorts[index] : tab.label}
                            </button>
                        ))}
                    </div>
                ))}
            </div>
        </div>
    );
};

const BravaisSeamHome: React.FC<{
    layer: BravaisLayer;
    compact: boolean;
    setLevel: (level: BravaisSeamLevel) => void;
    /** stage 的直達入口開啟（牆上找得到那張卡就以它為起點磁貼）。 */
    openShortcut?: (shortcut: BravaisHomeShortcut) => void;
}> = ({ layer, compact, setLevel, openShortcut }) => {
    const { t } = useTranslation();
    const { seam } = layer;
    const home = seam.home;
    const tabs = seam.tabs ?? [];
    const sections = home?.sections && home.sections.length > 0 ? home.sections : null;
    const shortcuts = home?.shortcuts && home.shortcuts.length > 0 ? home.shortcuts : null;
    const entries = home?.entries && home.entries.length > 0 ? home.entries : null;
    // 直達入口這一列：特殊集合的入口，後面是動作入口；兩樣都沒有就不畫。
    const hasJumps = shortcuts !== null || entries !== null;
    const navRef = useRef<HTMLDivElement>(null);
    const headRef = useRef<HTMLDivElement>(null);
    const middleRef = useRef<HTMLDivElement>(null);
    const bodyRef = useRef<HTMLDivElement>(null);
    const slotRef = useRef<HTMLDivElement>(null);
    const titledHeadRef = useRef<HTMLDivElement>(null);
    const bareHeadRef = useRef<HTMLDivElement>(null);
    const fullSlotRef = useRef<HTMLDivElement>(null);
    const jumpsRef = useRef<HTMLDivElement>(null);
    const jumpsMeasureRef = useRef<HTMLDivElement>(null);
    const pageLayout = home ? homePageLayout(home, compact) : { cells: 0, columns: 1 };
    const fit = useBravaisSeamTabsFit({
        navRef, headRef, middleRef, bodyRef, slotRef, titledHeadRef, bareHeadRef, fullSlotRef, jumpsRef, jumpsMeasureRef,
        pageCells: pageLayout.cells, pageColumns: pageLayout.columns,
    });
    const { level, overflowing } = fit;
    const short = level === 'short';
    // 直達入口放得下就在中段，否則挪進「⋯」選單（先於二級切換讓位）。
    const shortcutsInColumn = hasJumps && fit.shortcuts;
    const labelsKey = tabs.map(tab => tab.label).join('\u0000');
    const shortLabels = useMemo(() => abbreviateSeamTabLabels(labelsKey.split('\u0000')), [labelsKey]);
    // 後設資料行：平時是來源（線上平臺名 / 本地 / Navidrome），本地匯入 / 重掃時換成掃描進度。
    // fb2：來源名與賬戶位（線上平臺名）、當前頁籤（本地 / Navidrome）重複，窄縫裡縱向空間最緊，平時不畫，只在掃描時
    // 顯示進度；頁籤縮成一個字時全名在頁籤的 title / aria-label 裡。
    const reduced = useBravaisReducedTransitions();
    const reveal = bravaisRevealMotion(reduced);
    const filterEditing = useBravaisUiStore(state => state.filterEditing);
    const meta = home?.scan ? <motion.div key="scan" className="bravais-seam-scan" data-bravais-scan {...reveal}>{home.scan}</motion.div> : null;
    // 縮減級別變了（標題隱藏、頁籤縮成一個字、入口挪進 / 挪出選單）：頁頭與切換位淡入新的樣子，不硬切。
    useBravaisSeamFade(`${level}|${shortcutsInColumn}`, headRef, slotRef, jumpsRef);
    const expand = () => setLevel('full');
    const foldButton = (
        <button type="button" className="bravais-seam-icon" data-bravais-seam-action="hide" onClick={() => setLevel('hidden')}
            aria-label={t('libraryBravais.seamFold')} title={t('libraryBravais.seamFold')}>
            <FoldHorizontal aria-hidden />
        </button>
    );
    return (
        <div className={`bravais-seam-home${compact ? ' is-compact' : ''}${short ? ' has-short-tabs' : ''}`} data-bravais-home-seam
            data-bravais-home-fit={level} data-bravais-home-shortcuts={hasJumps ? (shortcutsInColumn ? 'column' : 'menu') : undefined}>
            <div ref={navRef} className={`bravais-seam-home-nav${overflowing ? ' is-overflowing' : ''}`}>
                <div className="bravais-seam-home-nav-content">
                    <div ref={headRef}>
                        <HomeSeamHead title={seam.title} hideTitle={level !== 'titled'} tabs={tabs} shorts={short ? shortLabels : null}
                            lead={foldButton} onSelectTab={seam.onSelectTab} />
                    </div>
                    {/* fb3：中段在頁頭與工具格之間的剩餘空間裡豎直居中。 */}
                    <div ref={middleRef} className="bravais-seam-home-middle">
                        <div ref={bodyRef} className="bravais-seam-home-body" data-bravais-home-body>
                            <AnimatePresence initial={false}>{meta}</AnimatePresence>
                            {sections && (
                                <div ref={slotRef} className="bravais-seam-sections-slot">
                                    <HomeSeamSections sections={sections} label={seam.meta} short={short} onSelect={home?.onSelectSection} />
                                </div>
                            )}
                            <AnimatePresence initial={false}>
                                {home?.manage && (
                                    <motion.div key="manage" className="bravais-seam-manage" data-bravais-manage={home.manage.mode} {...reveal}>
                                        <span>{home.manage.title}</span>
                                        <button type="button" aria-pressed={home.manage.mode === 'manage-hidden-only'} data-bravais-seam-action="hidden-only"
                                            className={home.manage.mode === 'manage-hidden-only' ? 'is-active' : undefined} onClick={home.manage.onToggleHiddenOnly}>
                                            {home.manage.mode === 'manage-hidden-only' && <Check aria-hidden />}{home.manage.hiddenOnlyLabel}
                                        </button>
                                        <button type="button" data-bravais-seam-action="manage-done" onClick={home.manage.onDone}>{home.manage.doneLabel}</button>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                            {seam.status && <BravaisSeamFlipText as="div" axis="y" flipKey={seam.status} className="bravais-seam-vstatus" data-bravais-seam-status>{seam.status}</BravaisSeamFlipText>}
                        </div>
                        {/* fb11：直達入口貼在中段底部（上面的內容在剩下的空間裡居中）。 */}
                        <div ref={jumpsRef} className="bravais-seam-home-jumps" data-bravais-home-jumps>
                            {shortcutsInColumn && (
                                <HomeSeamShortcuts shortcuts={shortcuts ?? []} entries={entries} label={home?.shortcutsLabel} rule={Boolean(sections)} onOpen={openShortcut} />
                            )}
                        </div>
                    </div>
                </div>
            </div>
            {/* 全名頁頭的測量副本：與頁頭同寬、絕對定位不佔位（useBravaisSeamTabsFit 量它）。
                fb2 第二輪：兩份——帶標題的全名頁頭、不帶標題的全名頁頭。fb3：再加一份全名二級切換（容器常在）。 */}
            <div ref={titledHeadRef} className="bravais-seam-home-measure" aria-hidden>
                <HomeSeamHead title={seam.title} hideTitle={false} tabs={tabs} shorts={null} measure
                    lead={<span className="bravais-seam-icon" />} />
            </div>
            <div ref={bareHeadRef} className="bravais-seam-home-measure" aria-hidden>
                <HomeSeamHead title={seam.title} hideTitle tabs={tabs} shorts={null} measure
                    lead={<span className="bravais-seam-icon" />} />
            </div>
            {/* 全名二級切換的測量副本；直達入口一列的測量副本（fb11：入口貼在中段底部，單獨量）。 */}
            <div ref={fullSlotRef} className="bravais-seam-home-measure" aria-hidden>
                {sections && (
                    <div className="bravais-seam-sections-slot">
                        <HomeSeamSections sections={sections} short={false} measure />
                    </div>
                )}
            </div>
            <div ref={jumpsMeasureRef} className="bravais-seam-home-measure" aria-hidden>
                {hasJumps && <HomeSeamShortcuts shortcuts={shortcuts ?? []} entries={entries} rule={Boolean(sections)} measure />}
            </div>
            <AnimatePresence initial={false}>
                {seam.filter && !compact && (filterEditing || seam.filter.query) && (
                    <motion.div key="filter" className="bravais-seam-home-filter" {...reveal}>
                        <BravaisSeamFilterField filter={seam.filter} variant="home" />
                    </motion.div>
                )}
            </AnimatePresence>
            {seam.filter?.query && compact && (
                <button type="button" className="bravais-seam-icon is-filtering" data-bravais-seam-action="filter" onClick={openBravaisFilter}
                    aria-label={seam.filter.placeholder} title={`${seam.filter.placeholder} · ${seam.filter.query}`}>
                    <ListFilter aria-hidden />
                </button>
            )}
            {/* fb4：賬戶入口貼在工具格正上方（不在中段），平臺列表從它往上彈出、蓋在導航區上。 */}
            {home?.account && <BravaisSeamAccountSlot account={home.account} compact={compact} />}
            {home && (
                <BravaisSeamHomeTools home={home} compact={compact} onExpand={expand}
                    menuShortcuts={shortcuts && !shortcutsInColumn ? shortcuts : null} onOpenShortcut={openShortcut}
                    menuEntries={entries && !shortcutsInColumn ? entries : null} pageLimit={fit.pageRows * pageLayout.columns} />
            )}
            {compact && (
                <button type="button" className="bravais-seam-icon" data-bravais-seam-action="expand" onClick={expand}
                    aria-label={t('libraryBravais.seamExpand')} title={t('libraryBravais.seamExpand')}>
                    <Maximize2 aria-hidden />
                </button>
            )}
        </div>
    );
};

export default BravaisSeamHome;
