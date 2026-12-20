import React, { useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, FoldHorizontal, ListFilter, Maximize2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { BravaisLayer, BravaisSeamTab } from './bravaisLayer';
import type { BravaisHomeShortcut } from './bravaisHomeModels';
import type { BravaisSeamLevel } from './bravaisSeamLevel';
import BravaisSeamHomeTools, { homePageLayout } from './BravaisSeamHomeTools';
import BravaisSeamAccountSwitcher from './BravaisSeamAccountSwitcher';
import { BravaisSeamAccountSlot, HomeSeamSections, HomeSeamShortcuts, seamTabClassName } from './BravaisSeamHome';
import { BravaisSeamFlipText, useBravaisSeamFade } from './BravaisSeamFlip';
import { useBravaisReducedTransitions } from './bravaisMotion';
import { bravaisRevealMotion } from './bravaisSeamMotion';
import { abbreviateSeamTabLabels } from './bravaisSeamTabLabels';
import BravaisSeamFilterField from './BravaisSeamFilterField';
import { useBravaisUiStore } from './bravaisUiStore';
import { openBravaisFilter } from './useBravaisSeamFilter';
import { useBravaisSeamRowFit } from './useBravaisSeamRowFit';
import './bravaisHome.css';
import './bravaisSeamRow.css';

// src/library/suites/bravais/BravaisSeamHomeRow.tsx
// 資訊條橫向時的首頁窄縫 / 首頁書脊（橫條，見 bravaisSeamRow.css）：一行從左到右是摺疊、導航段（「書庫」、橫排的一級頁籤、
// 掃描進度、二級切換、直達入口、管理隱藏、狀態）、過濾輸入位（正在輸入或有過濾詞時）、賬戶入口、工具格。書脊（compact）
// 的導航段只有頁籤，末尾多一個展開。
// 放不下時與豎的窄縫同一套退讓（useBravaisSeamRowFit 按寬度量）：先藏「書庫」（讀屏仍讀得到）→ 直達入口挪進「⋯」→
// 賬戶入口只留頭像 → 頁籤與啟用的二級切換縮成一個字（bravaisSeamTabLabels，全名在 title / aria-label）→ 還放不下，
// 導航段在裡面橫向滾（右邊淡出提示）。
// 控制元件、文案、data 屬性與豎的窄縫（BravaisSeamHome）相同。

/** 一級頁籤：真按鈕，或測量副本（span，不可聚焦、不進無障礙樹）。 */
const RowTabs: React.FC<{
    tabs: readonly BravaisSeamTab[];
    label: string;
    shorts: readonly string[] | null;
    onSelect?: (key: string) => void;
    measure?: boolean;
}> = ({ tabs, label, shorts, onSelect, measure = false }) => {
    if (tabs.length === 0) return null;
    const className = `bravais-seam-tabs${shorts ? ' is-short' : ''}`;
    if (measure) {
        return (
            <div className={className}>
                {tabs.map((tab, index) => (
                    <span key={tab.key} className={seamTabClassName({ ...tab, active: false })}>{shorts ? shorts[index] : tab.label}</span>
                ))}
            </div>
        );
    }
    return (
        <div className={className} role="tablist" aria-label={label} aria-orientation="horizontal">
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
                    onClick={() => onSelect?.(tab.key)}
                >
                    {shorts ? shorts[index] : tab.label}
                </button>
            ))}
        </div>
    );
};

const BravaisSeamHomeRow: React.FC<{
    layer: BravaisLayer;
    compact: boolean;
    setLevel: (level: BravaisSeamLevel) => void;
    openShortcut?: (shortcut: BravaisHomeShortcut) => void;
}> = ({ layer, compact, setLevel, openShortcut }) => {
    const { t } = useTranslation();
    const { seam } = layer;
    const home = seam.home;
    const tabs = seam.tabs ?? [];
    // 書脊不畫中段（二級切換、直達入口等），只排頁籤。
    const sections = !compact && home?.sections && home.sections.length > 0 ? home.sections : null;
    const shortcuts = home?.shortcuts && home.shortcuts.length > 0 ? home.shortcuts : null;
    const rowShortcuts = compact ? null : shortcuts;
    const rowEntries = !compact && home?.entries && home.entries.length > 0 ? home.entries : null;
    const hasRowJumps = rowShortcuts !== null || rowEntries !== null;
    const reveal = bravaisRevealMotion(useBravaisReducedTransitions());
    const filterEditing = useBravaisUiStore(state => state.filterEditing);
    const labelsKey = tabs.map(tab => tab.label).join('\u0000');
    const shortLabels = useMemo(() => abbreviateSeamTabLabels(labelsKey.split('\u0000')), [labelsKey]);

    const rowRef = useRef<HTMLDivElement>(null);
    const navRef = useRef<HTMLDivElement>(null);
    const accountRef = useRef<HTMLDivElement>(null);
    const measureRef = useRef<HTMLDivElement>(null);
    const fit = useBravaisSeamRowFit({ rowRef, navRef, accountRef, measureRef, pageCells: home ? homePageLayout(home, compact).cells : 0 });
    const short = fit.level === 'short';
    const titled = !compact && fit.level === 'titled';
    const shortcutsInRow = hasRowJumps && fit.shortcuts;
    // 縮減級別變了：導航段淡入新的樣子，不硬切。
    useBravaisSeamFade(`${fit.level}|${fit.shortcuts}|${fit.accountCompact}`, navRef);
    const expand = () => setLevel('full');

    /** 導航段裡隨級別變的那幾塊（測量副本用；真的那份在下面按 fit 畫）。 */
    const measureNav = (name: string, { title, jumps, abbreviated }: { title: boolean; jumps: boolean; abbreviated: boolean }) => (
        <div className="bravais-seam-home-row-nav" data-bravais-row-measure={name}>
            {title && !compact && <div className="bravais-seam-home-title">{seam.title}</div>}
            <RowTabs tabs={tabs} label={seam.title} shorts={abbreviated ? shortLabels : null} measure />
            {sections && (
                <div className="bravais-seam-sections-slot">
                    <HomeSeamSections sections={sections} short={abbreviated} measure />
                </div>
            )}
            {jumps && hasRowJumps && (
                <div className="bravais-seam-home-jumps">
                    <HomeSeamShortcuts shortcuts={rowShortcuts ?? []} entries={rowEntries} rule={Boolean(sections)} measure />
                </div>
            )}
        </div>
    );

    return (
        <div ref={rowRef} className={`bravais-seam-home-row${compact ? ' is-compact' : ''}${short ? ' has-short-tabs' : ''}`} data-bravais-home-seam
            data-bravais-home-fit={fit.level} data-bravais-home-shortcuts={hasRowJumps ? (shortcutsInRow ? 'column' : 'menu') : undefined}>
            <button type="button" className="bravais-seam-icon" data-bravais-seam-action="hide" onClick={() => setLevel('hidden')}
                aria-label={t('libraryBravais.seamFold')} title={t('libraryBravais.seamFold')}>
                <FoldHorizontal aria-hidden />
            </button>
            <div ref={navRef} className={`bravais-seam-home-row-nav${fit.overflowing ? ' is-overflowing' : ''}`}>
                {/* 「書庫」放不下時視覺隱藏（讀屏仍讀得到，頁籤列的 aria-label 也是它）。 */}
                {!compact && (
                    <div className={`bravais-seam-home-title${titled ? '' : ' is-hidden'}`} data-bravais-home-title={titled ? 'shown' : 'hidden'}>
                        {seam.title}
                    </div>
                )}
                <RowTabs tabs={tabs} label={seam.title} shorts={short ? shortLabels : null} onSelect={seam.onSelectTab} />
                {!compact && (
                    <div className="bravais-seam-home-row-body" data-bravais-home-body>
                        <AnimatePresence initial={false}>
                            {home?.scan && <motion.div key="scan" className="bravais-seam-scan" data-bravais-scan data-bravais-row-extra {...reveal}>{home.scan}</motion.div>}
                        </AnimatePresence>
                        {sections && (
                            <div className="bravais-seam-sections-slot">
                                <HomeSeamSections sections={sections} label={seam.meta} short={short} onSelect={home?.onSelectSection} orientation="horizontal" />
                            </div>
                        )}
                        {shortcutsInRow && (
                            <div className="bravais-seam-home-jumps" data-bravais-home-jumps>
                                <HomeSeamShortcuts shortcuts={rowShortcuts ?? []} entries={rowEntries} label={home?.shortcutsLabel} rule={Boolean(sections)} onOpen={openShortcut} />
                            </div>
                        )}
                        <AnimatePresence initial={false}>
                            {home?.manage && (
                                <motion.div key="manage" className="bravais-seam-manage" data-bravais-manage={home.manage.mode} data-bravais-row-extra {...reveal}>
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
                            <BravaisSeamFlipText as="div" flipKey={seam.status} className="bravais-seam-row-status" data-bravais-seam-status data-bravais-row-extra>
                                {seam.status}
                            </BravaisSeamFlipText>
                        )}
                    </div>
                )}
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
            {home?.account && (
                <div ref={accountRef} className="bravais-seam-row-account">
                    <BravaisSeamAccountSlot account={home.account} compact={compact || fit.accountCompact} />
                </div>
            )}
            {home && (
                <BravaisSeamHomeTools home={home} compact={compact} onExpand={expand}
                    menuShortcuts={rowShortcuts && !shortcutsInRow ? rowShortcuts : null} onOpenShortcut={openShortcut}
                    menuEntries={rowEntries && !shortcutsInRow ? rowEntries : null} pageLimit={fit.pageRows} />
            )}
            {compact && (
                <button type="button" className="bravais-seam-icon" data-bravais-seam-action="expand" onClick={expand}
                    aria-label={t('libraryBravais.seamExpand')} title={t('libraryBravais.seamExpand')}>
                    <Maximize2 aria-hidden />
                </button>
            )}
            {/* 各級導航段與兩種賬戶入口的測量副本：絕對定位、看不見、不佔位（useBravaisSeamRowFit 量它們）。 */}
            <div ref={measureRef} className="bravais-seam-home-row-measure" aria-hidden inert>
                {measureNav('titled', { title: true, jumps: true, abbreviated: false })}
                {measureNav('untitled', { title: false, jumps: true, abbreviated: false })}
                {measureNav('no-shortcuts', { title: false, jumps: false, abbreviated: false })}
                {measureNav('short', { title: false, jumps: false, abbreviated: true })}
                {home?.account && (
                    <>
                        <div data-bravais-row-measure="account-full"><BravaisSeamAccountSwitcher account={home.account} compact={compact} measure /></div>
                        <div data-bravais-row-measure="account-compact"><BravaisSeamAccountSwitcher account={home.account} compact measure /></div>
                    </>
                )}
            </div>
        </div>
    );
};

export default BravaisSeamHomeRow;
