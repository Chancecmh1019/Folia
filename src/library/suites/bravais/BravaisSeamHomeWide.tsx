import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, FoldHorizontal, MoreHorizontal, Plug } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { BravaisLayer, BravaisSeamTab } from './bravaisLayer';
import type { BravaisHomeAccount, BravaisHomeEntry, BravaisHomeSeam, BravaisHomeShortcut, BravaisHomeTool, BravaisHomeToolId } from './bravaisHomeModels';
import type { BravaisSeamLevel } from './bravaisSeamLevel';
import type { BravaisSeamMenuItem } from './bravaisSeamModels';
import BravaisProviderAvatar from './BravaisProviderAvatar';
import { SectionIcon } from './BravaisSeamHome';
import BravaisSeamHomeTools, { splitHomeTools, TOOL_ICONS } from './BravaisSeamHomeTools';
import BravaisSeamFilterField from './BravaisSeamFilterField';
import { BravaisSeamFlipText } from './BravaisSeamFlip';
import { BRAVAIS_SPECIAL_ICONS } from './bravaisSpecialIcons';
import { pickQuickCells, quickBusyIcon, quickPriority } from './bravaisSeamQuickCells';
import { useBravaisReducedTransitions } from './bravaisMotion';
import { bravaisRevealMotion } from './bravaisSeamMotion';
import { useBravaisUiStore } from './bravaisUiStore';
import './bravaisHomeWide.css';

// src/library/suites/bravais/BravaisSeamHomeWide.tsx
// 首頁的寬資訊條（home-wide，視口 ≥ 1100px，272px；2026-12-13 使用者選定「書背版」）。窄縫（120px）把頁籤、二級切換、
// 直達、本頁工具、賬戶、app 工具豎著疊在一列裡，多數只剩圖示；寬版拆成兩欄：
// - 左欄是書背：書庫、摺疊、豎排頁籤（全名），底部是賬戶頭像（登入後）與 app 工具一列；和右欄同一塊扁平的底，不另畫底色，兩欄之間一道淡細線；
// - 右欄是目錄頁：頁名（章名）、目錄式的二級切換（序號 + 全名 + 圖示）、直達、本頁工具（圖示 + 全名，「過濾當前頁」
//   「有限牆模式」排最前）；
// - 未登入時賬戶入口是橫跨兩欄的「腰封」（強調色整條，「連線線上平臺」+ 平臺 · 未登入），登入後退回書背裡的頭像按鈕。
//   線上頁籤之外，Folia 頁籤也給（home.wideAccount）；窄縫與橫條不畫它。
// 跨 1100px 閾值時整條翻成另一套內容（bravaisSeamTarget 的 home-wide），這裡不處理窄 / 寬之間的切換。

type PageAction = { id: string; priority?: number } & ({ tool: BravaisHomeTool } | { item: BravaisSeamMenuItem });

/** 本頁工具最多幾行（不含總在前面的「過濾當前頁」「有限牆模式」）。 */
const PAGE_ACTION_ROWS = 4;
/** 寬版裡總是成行、排在本頁工具最前面的幾項（窄縫裡它們在「⋯」）。 */
const PINNED_PAGE_TOOLS: readonly BravaisHomeToolId[] = ['filter', 'finite-wall'];

/**
 * 本頁的動作（本頁籤的工具 + 本地動作）：按優先順序挑前四個直接成行，其餘留給「⋯」。「過濾當前頁」「有限牆模式」不再留在
 * 「⋯」，排在最前面，不佔四行的名額。返回成行的動作，和交給工具格 / 「⋯」的那一份首頁模型。
 */
export const splitWidePageActions = (home: BravaisHomeSeam) => {
    const { dock, page, app } = splitHomeTools(home.tools);
    const pinned = page.filter(tool => PINNED_PAGE_TOOLS.includes(tool.id)).length;
    const priorityOf = (id: BravaisHomeToolId) => {
        const index = PINNED_PAGE_TOOLS.indexOf(id);
        return index >= 0 ? index - PINNED_PAGE_TOOLS.length : quickPriority(id);
    };
    const candidates: PageAction[] = [
        ...page.map(tool => ({ id: tool.id, priority: priorityOf(tool.id), tool })),
        ...(home.menu ?? []).map(item => ({ id: item.id, priority: item.priority, item })),
    ];
    const { promoted, rest } = pickQuickCells(candidates, PAGE_ACTION_ROWS + pinned);
    // 工具格只剩固定的幾格與 app 級入口，「⋯」裡是沒成行的本頁動作。
    const remaining: BravaisHomeSeam = {
        ...home,
        tools: [...dock, ...rest.flatMap(entry => ('tool' in entry ? [entry.tool] : [])), ...app],
        menu: rest.flatMap(entry => ('item' in entry ? [entry.item] : [])),
    };
    return { promoted, remaining };
};

const ActionRow: React.FC<{ action: PageAction }> = ({ action }) => {
    if ('tool' in action) {
        const { tool } = action;
        const Icon = tool.busy ? quickBusyIcon(TOOL_ICONS[tool.id]) : TOOL_ICONS[tool.id];
        return (
            <button type="button" className={`bravais-wide-row${tool.pressed ? ' is-pressed' : ''}`} data-bravais-seam-action={tool.id}
                aria-pressed={tool.pressed} disabled={tool.disabled} title={tool.label} onClick={tool.run}>
                <Icon aria-hidden className={tool.busy ? 'animate-spin' : undefined} /><span>{tool.label}</span>
            </button>
        );
    }
    const { item } = action;
    const Icon = item.busy ? quickBusyIcon(item.icon ?? MoreHorizontal) : item.icon ?? MoreHorizontal;
    return (
        <button type="button" className="bravais-wide-row" data-bravais-seam-action={item.id} disabled={item.disabled} title={item.label} onClick={item.run}>
            <Icon aria-hidden className={item.busy ? 'animate-spin' : undefined} /><span>{item.label}</span>
        </button>
    );
};

/** 目錄式的二級切換：序號 + 全名 + 圖示，一項一行；選中項是強調色。 */
const TocSections: React.FC<{ home: BravaisHomeSeam; label?: string }> = ({ home, label }) => (
    <div className="bravais-wide-list" role="tablist" aria-label={label} aria-orientation="vertical">
        {(home.sections ?? []).map((section, index) => (
            <button key={section.key} type="button" role="tab" aria-selected={section.active} data-bravais-section={section.key}
                disabled={section.disabled} title={section.title ?? section.label}
                className={`bravais-wide-row is-toc${section.active ? ' is-active' : ''}`} onClick={() => home.onSelectSection?.(section.key)}>
                <span className="bravais-wide-toc-no" aria-hidden>{String(index + 1).padStart(2, '0')}</span>
                <span>{section.label}</span>
                <SectionIcon section={section} />
            </button>
        ))}
    </div>
);

/** 直達入口：圖示 + 短名，一項一行。 */
const Jumps: React.FC<{
    shortcuts: readonly BravaisHomeShortcut[];
    entries: readonly BravaisHomeEntry[];
    label?: string;
    openShortcut?: (shortcut: BravaisHomeShortcut) => void;
}> = ({ shortcuts, entries, label, openShortcut }) => {
    const { t } = useTranslation();
    if (shortcuts.length === 0 && entries.length === 0) return null;
    const name = (shortcut: BravaisHomeShortcut) => ((shortcut.special === 'fm-station' || shortcut.special === 'cloud' || shortcut.special === 'liked') && shortcut.label
        ? shortcut.label
        : t(`libraryBravaisHome.special.${shortcut.special}`));
    return (
        <div className="bravais-wide-group" role="group" aria-label={label} data-bravais-shortcuts="">
            {label && <div className="bravais-wide-caption" aria-hidden>{label}</div>}
            <div className="bravais-wide-list">
                {shortcuts.map(shortcut => {
                    const Icon = BRAVAIS_SPECIAL_ICONS[shortcut.special];
                    return (
                        <button key={shortcut.special} type="button" className="bravais-wide-row is-jump"
                            data-bravais-seam-action={`shortcut-${shortcut.special}`} data-bravais-shortcut={shortcut.special}
                            aria-label={shortcut.label} title={shortcut.label}
                            onClick={() => (openShortcut ? openShortcut(shortcut) : shortcut.open())}>
                            <Icon aria-hidden /><span aria-hidden>{name(shortcut)}</span>
                        </button>
                    );
                })}
                {entries.map(entry => (
                    <button key={entry.id} type="button" className="bravais-wide-row is-jump"
                        data-bravais-seam-action={entry.id} aria-label={entry.label} title={entry.label} onClick={entry.run}>
                        <entry.icon aria-hidden /><span aria-hidden>{entry.label}</span>
                    </button>
                ))}
            </div>
        </div>
    );
};

/** 書背上的豎排頁籤：總是全名（寬版不需要窄縫的縮短階梯）。 */
const SpineTabs: React.FC<{ title: string; tabs: readonly BravaisSeamTab[]; onSelect?: (key: string) => void }> = ({ title, tabs, onSelect }) => (
    <div className="bravais-seam-tabs" role="tablist" aria-label={title} aria-orientation="vertical">
        {tabs.map(tab => (
            <button key={tab.key} type="button" role="tab" aria-selected={tab.active} title={tab.title ?? tab.label} disabled={tab.disabled}
                data-bravais-tab={tab.key} className={`bravais-seam-home-tab${tab.active ? ' is-active' : ''}`} onClick={() => onSelect?.(tab.key)}>
                {tab.label}
            </button>
        ))}
    </div>
);

/** 未登入時的腰封：橫跨書背與書頁的一整條，「連線線上平臺」+ 平臺 · 狀態；點它開啟共用的登入視窗。 */
const Obi: React.FC<{ account: BravaisHomeAccount }> = ({ account }) => {
    const status = [account.providerLabel, account.detail].filter(Boolean).join(' · ');
    const label = `${account.connectLabel} · ${status}`;
    return (
        <div className="bravais-wide-obi" data-bravais-account-slot={account.providerId} data-bravais-account="guest">
            <button type="button" className="bravais-wide-obi-button" data-bravais-account-toggle="connect"
                aria-haspopup="dialog" aria-label={label} title={label} onClick={event => account.onOpen(event.currentTarget)}>
                <span className="bravais-wide-obi-mark" aria-hidden><Plug /></span>
                <span className="bravais-wide-obi-text" aria-hidden>
                    <strong>{account.connectLabel}</strong>
                    <small>{status}</small>
                </span>
            </button>
        </div>
    );
};

/** 登入後的賬戶入口：書背工具列最上面一顆頭像按鈕，點開同一個登入視窗。 */
const AccountButton: React.FC<{ account: BravaisHomeAccount }> = ({ account }) => {
    // 與窄縫的切換器同一個說法：平臺 · 狀態（無需登入、正在檢查……），再接暱稱。
    const label = `${account.toggleLabel} · ${[account.providerLabel, account.detail, account.nickname].filter(Boolean).join(' · ')}`;
    return (
        <div className="bravais-wide-account" data-bravais-account-slot={account.providerId}
            data-bravais-account={account.checking ? 'checking' : 'signed-in'}>
            <button type="button" className="bravais-wide-account-button" data-bravais-account-toggle="strip"
                aria-haspopup="dialog" aria-label={label} title={label} onClick={event => account.onOpen(event.currentTarget)}>
                <BravaisProviderAvatar providerId={account.providerId} name={account.providerLabel} avatarUrl={account.avatarUrl} />
            </button>
        </div>
    );
};

const BravaisSeamHomeWide: React.FC<{
    layer: BravaisLayer;
    setLevel: (level: BravaisSeamLevel) => void;
    openShortcut?: (shortcut: BravaisHomeShortcut) => void;
}> = ({ layer, setLevel, openShortcut }) => {
    const { t } = useTranslation();
    const { seam } = layer;
    const home = seam.home;
    const reveal = bravaisRevealMotion(useBravaisReducedTransitions());
    const filterEditing = useBravaisUiStore(state => state.filterEditing);
    if (!home) return null;
    const tabs = seam.tabs ?? [];
    const active = tabs.find(tab => tab.active);
    const account = home.account ?? home.wideAccount ?? null;
    const { promoted, remaining } = splitWidePageActions(home);
    const foldLabel = t('libraryBravais.seamFold');

    return (
        <div className={`bravais-seam-home bravais-seam-home-wide${account?.guest ? ' has-obi' : ''}`} data-bravais-home-seam data-bravais-home-wide="">
            {/* 書背一欄與目錄頁同一塊扁平的底；這一層畫兩欄之間的分隔線與天頭細線。地腳細線跟著工具列。 */}
            <div className="bravais-wide-spine" aria-hidden><span className="bravais-wide-spine-head" /></div>
            <div className="bravais-wide-rail">
                <div className="bravais-seam-home-title">{seam.title}</div>
                <button type="button" className="bravais-seam-icon" data-bravais-seam-action="hide" onClick={() => setLevel('hidden')}
                    aria-label={foldLabel} title={foldLabel}>
                    <FoldHorizontal aria-hidden />
                </button>
                <SpineTabs title={seam.title} tabs={tabs} onSelect={seam.onSelectTab} />
            </div>
            <div className="bravais-wide-page">
                <div className="bravais-wide-heading">{active?.label}</div>
                <AnimatePresence initial={false}>
                    {home.scan && <motion.div key="scan" className="bravais-wide-note" data-bravais-scan {...reveal}>{home.scan}</motion.div>}
                </AnimatePresence>
                {home.sections && home.sections.length > 0 && <TocSections home={home} label={seam.meta} />}
                <AnimatePresence initial={false}>
                    {home.manage && (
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
                {seam.status && (
                    <BravaisSeamFlipText as="div" axis="y" flipKey={seam.status} className="bravais-wide-note" data-bravais-seam-status>{seam.status}</BravaisSeamFlipText>
                )}
                <Jumps shortcuts={home.shortcuts ?? []} entries={home.entries ?? []} label={home.shortcutsLabel} openShortcut={openShortcut} />
            </div>
            <div className="bravais-wide-rail-foot">
                {account && !account.guest && <AccountButton account={account} />}
                <BravaisSeamHomeTools home={remaining} compact={false} onExpand={() => setLevel('full')} onOpenShortcut={openShortcut} pageLimit={0} noticeDot />
            </div>
            <div className="bravais-wide-page-foot">
                <AnimatePresence initial={false}>
                    {seam.filter && (filterEditing || seam.filter.query) && (
                        <motion.div key="filter" {...reveal}>
                            <BravaisSeamFilterField filter={seam.filter} variant="home" />
                        </motion.div>
                    )}
                </AnimatePresence>
                {promoted.length > 0 && (
                    <div className="bravais-wide-group" role="group" aria-label={home.pageToolsLabel} data-bravais-page-tools="">
                        <div className="bravais-wide-caption" aria-hidden>{home.pageToolsLabel}</div>
                        <div className="bravais-wide-list">{promoted.map(action => <ActionRow key={action.id} action={action} />)}</div>
                    </div>
                )}
            </div>
            {/* 腰封畫在最底下（grid 第三行），DOM 也排最後：方向鍵與 Tab 的順序跟著畫面從上到下。 */}
            {account?.guest && <Obi account={account} />}
        </div>
    );
};

export default BravaisSeamHomeWide;
