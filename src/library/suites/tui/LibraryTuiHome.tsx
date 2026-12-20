import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { LibraryHomeSurfaceProps } from '../../core/suite/suite.contract';
import type { LibraryHomeTabKey } from '../../core/home/homeModel.contract';
import { cycleIndex, isOnlineHomeTab, resolveHomeSourceGroups, type LibraryHomeSourceGroup } from '../../core/home/homeSources';
import { LOCAL_HOME_SECTIONS, localHomeSectionOfRow } from '../../core/home/localHomeModel';
import { NAVIDROME_HOME_SECTIONS } from '../../core/home/navidrome/navidromeHomeModel';
import { useLibraryHomeSources } from '../../core/home/useLibraryHomeSources';
import { useLibraryHomeOnline } from '../../core/home/online/useLibraryHomeOnline';
import { useLibraryHomeActions } from '../../core/home/useLibraryHomeActions';
import { useLibraryHomeDirectory } from '../../core/home/useLibraryHomeDirectory';
import { useLibraryHomeTabsRegistration } from '../../core/home/useLibraryHomeSurfaceRegistration';
import { useNavidromeHomeSectionStore } from '../../core/home/navidrome/useNavidromeHomeSectionStore';
import { useThemeSettingsStore } from '../../../stores/useThemeSettingsStore';
import { PRIMARY_MODIFIER_LABEL } from '../../../utils/platform';
import { LibraryTuiLocalList, LibraryTuiNavidromeList, LibraryTuiOnlineList } from './LibraryTuiHomeLists';
import type { LibraryTuiPromptRequest } from './LibraryTuiPrompt';
import { useLibraryTuiHomePageKeys } from './useLibraryTuiHomeKeyboard';

// src/library/suites/tui/LibraryTuiHome.tsx
// 首頁 surface 的 TUI 實現（開發版）：頂上兩行等寬的頁籤——來源（線上 / 本地 / Navidrome，可用性與不可用原因來自
// 首頁模型）與來源下的分割槽（線上的歌單 / 電臺 / 專輯，本地四個 section，Navidrome 五個 section）——下面是當前
// 目錄的列表（LibraryTuiDirectory）。來源、頁籤、線上列表、首頁資源與動作都來自 Library Core（與網格的 Grid3D 用
// 同一套繫結、同一份首頁資源，所以切 suite 不重新請求）；頁籤條交給首頁 surface 控制程式碼（useLibraryHomeTabsRegistration）。
// 線上頁籤未登入時是平臺列表（LibraryTuiAccountList），已登入時 F2 開啟它（切換平臺、登出）；掃碼登入框與切換確認由
// TUI 的 account surface（LibraryTuiAccount）畫。更新徽標、搜尋框、舞臺入口屬於網格的首頁外觀，這裡不做。
// 這裡不引用網格的任何實現。
// 宿主的擴充套件頁籤（extraTabs，模組的首頁頁面）在 TUI 裡不畫入口（頁面只能經 ui.openHomeTab 開啟）；但頁面開著時
// 選原生頁籤照契約通知宿主（onNativeTabSelected），命令面板重選當前頁籤也能關掉頁面。

type SectionTab = { key: string; label: string; active: boolean; disabledReason?: string };

const LibraryTuiHome: React.FC<LibraryHomeSurfaceProps> = (props) => {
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
        theme,
    } = props;
    const { t } = useTranslation();
    const isDaylight = useThemeSettingsStore(state => state.isDaylight);
    const accentColor = theme.accentColor || 'currentColor';
    const [prompt, setPrompt] = useState<LibraryTuiPromptRequest | null>(null);
    // 線上頁籤的平臺列表（F2）：已登入時替換目錄列表；未登入時列表總是顯示，與這個開關無關。
    const [accountsOpen, setAccountsOpen] = useState(false);

    // 與 Grid3D 同一套首頁模型：來源與頁籤、線上列表（認領首頁資源裡的線上資料）、目錄 key 與隱藏作用域。
    const sources = useLibraryHomeSources({ account, user, playlists, cloudPlaylist, navidromeEnabled });
    const { tab, setTab, online, tabs } = sources;
    const onlineList = useLibraryHomeOnline(homeResources, sources);
    const { scanPercent, snapshot: actionState } = useLibraryHomeActions(homeResources.actions);
    const { directoryKey, hiddenScope } = useLibraryHomeDirectory({
        tab,
        providerId: online.providerId,
        localRow: localMusicState.activeRow,
    });
    const navidromeSection = useNavidromeHomeSectionStore(state => state.section);
    const setNavidromeSection = useNavidromeHomeSectionStore(state => state.setSection);

    const selectTab = (key: LibraryHomeTabKey) => {
        const target = tabs.find(candidate => candidate.key === key);
        if (!target || target.disabledReason) return false;
        // 與 Grid3D / BravaisHome 相同：原生頁籤接手時通知宿主（重選當前頁籤也通知），開著的模組首頁頁面隨之關掉。
        props.onNativeTabSelected?.();
        setPrompt(null);
        if (key !== tab) setAccountsOpen(false);
        setTab(key);
        return true;
    };
    useLibraryHomeTabsRegistration({
        getState: () => ({ active: tab, tabs }),
        setTab: selectTab,
    });

    const groups = useMemo(() => resolveHomeSourceGroups(tabs), [tabs]);
    const activeSource: LibraryHomeSourceGroup['source'] = isOnlineHomeTab(tab) ? 'online' : tab === 'local' ? 'local' : 'navidrome';
    const sourceLabel = (group: LibraryHomeSourceGroup) => (
        group.source === 'online' ? online.providerLabel : group.tabs[0]?.label ?? group.source
    );
    const selectSource = (group: LibraryHomeSourceGroup) => {
        if (group.disabledReason) return;
        // 線上來源回到當前的線上頁籤（不可用時取第一個可用的）。
        const current = group.tabs.find(candidate => candidate.key === tab && !candidate.disabledReason);
        const target = current ?? group.tabs.find(candidate => !candidate.disabledReason);
        if (target) selectTab(target.key);
    };

    // 當前來源下的分割槽：線上是三個線上頁籤，本地與 Navidrome 是各自的 section。
    const localSectionKey = localHomeSectionOfRow(localMusicState.activeRow).key;
    const sections: SectionTab[] = activeSource === 'online'
        ? (groups.find(group => group.source === 'online')?.tabs ?? []).map(candidate => ({
            key: candidate.key,
            label: candidate.label,
            active: candidate.key === tab,
            disabledReason: candidate.disabledReason,
        }))
        : activeSource === 'local'
            ? LOCAL_HOME_SECTIONS.map(section => ({
                key: section.key,
                label: t(section.labelKey) || (section.fallbackLabelKey ? t(section.fallbackLabelKey) : section.key),
                active: section.key === localSectionKey,
            }))
            : NAVIDROME_HOME_SECTIONS.map(section => ({
                key: section.key,
                label: t(section.labelKey),
                active: section.key === navidromeSection,
            }));
    const selectSection = (key: string) => {
        setPrompt(null);
        if (activeSource === 'online') {
            selectTab(key as LibraryHomeTabKey);
        } else if (activeSource === 'local') {
            const section = LOCAL_HOME_SECTIONS.find(candidate => candidate.key === key);
            if (section) setLocalMusicState(previous => ({ ...previous, activeRow: section.row }));
        } else {
            const section = NAVIDROME_HOME_SECTIONS.find(candidate => candidate.key === key);
            if (section) setNavidromeSection(section.key);
        }
    };

    // 平臺換了（確認切換之後）、或當前平臺變成未登入（列表本來就是頁籤內容）時收起 F2 的平臺列表，
    // 之後登入成功回到的是新平臺的內容，而不是一個還開著的列表。
    const isGuest = online.accountView === 'guest';
    useEffect(() => setAccountsOpen(false), [online.providerId, isGuest]);
    const toggleAccounts = () => {
        if (activeSource !== 'online') {
            const onlineGroup = groups.find(group => group.source === 'online');
            if (!onlineGroup || onlineGroup.disabledReason) return;
            selectSource(onlineGroup);
            setAccountsOpen(true);
            return;
        }
        // 未登入時平臺列表本來就是線上頁籤的內容，F2 不另開一層。
        if (isGuest) return;
        setAccountsOpen(open => !open);
    };

    useLibraryTuiHomePageKeys({
        isActive: isInteractive,
        isPromptOpen: prompt !== null,
        onCycleSection: delta => {
            const next = cycleIndex(sections, sections.findIndex(section => section.active), delta, section => !section.disabledReason);
            if (next >= 0) selectSection(sections[next].key);
        },
        onCycleSource: delta => {
            const next = cycleIndex(groups, groups.findIndex(group => group.source === activeSource), delta, group => !group.disabledReason);
            if (next >= 0) selectSource(groups[next]);
        },
        onToggleAccounts: toggleAccounts,
    });

    const common = {
        directoryKey,
        hiddenScope,
        declaredActions,
        isInteractive,
        accentColor,
        isDaylight,
        homeActions: homeResources.actions,
        onOpenGridView,
        prompt,
        onPromptChange: setPrompt,
    };
    const showBatchHints = activeSource === 'local';
    // 開發版的 suite 切換浮層在首頁上貼著左下角：給它留出底部的一行，別蓋住按鍵提示。
    const devSwitchGutter = import.meta.env.DEV ? 'pb-8' : '';
    // 頂上讓出桌面版自繪標題欄的拖拽區（h-8，蓋在整個視窗最上面），否則來源頁籤點不到；網格的首頁頁頭同樣留了 p-8。

    return (
        <div
            data-library-home="tui"
            data-ponder-page-scope="none"
            className={`relative flex h-full w-full flex-col overflow-hidden pt-8 font-mono ${devSwitchGutter}`}
            style={{ backgroundColor: 'var(--bg-color)', color: 'var(--text-primary)' }}
        >
            <header className="shrink-0 border-b border-current/15 px-4 py-2 text-[13px]">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1" role="tablist" aria-label={t('libraryTui.homeSources')}>
                    <span className="font-bold" style={{ color: accentColor }}>{`folia · ${t('libraryTui.homeTitle')}`}</span>
                    {groups.map(group => {
                        const active = group.source === activeSource;
                        return (
                            <button
                                key={group.source}
                                type="button"
                                role="tab"
                                aria-selected={active}
                                data-tui-source={group.source}
                                disabled={Boolean(group.disabledReason)}
                                title={group.disabledReason || undefined}
                                onClick={() => selectSource(group)}
                                className={`${active ? 'font-bold' : 'opacity-60 hover:opacity-100'} disabled:cursor-not-allowed disabled:line-through disabled:opacity-30`}
                                style={active ? { color: accentColor } : undefined}
                            >
                                {active ? `[${sourceLabel(group)}]` : ` ${sourceLabel(group)} `}
                            </button>
                        );
                    })}
                    {actionState.scan?.active ? (
                        <span className="ml-auto tabular-nums opacity-60" data-tui-scan>{`${t('options.scanProgress')} ${scanPercent}%`}</span>
                    ) : null}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]" role="tablist">
                    {sections.map(section => (
                        <button
                            key={section.key}
                            type="button"
                            role="tab"
                            aria-selected={section.active}
                            data-tui-section={section.key}
                            disabled={Boolean(section.disabledReason)}
                            title={section.disabledReason || undefined}
                            onClick={() => selectSection(section.key)}
                            className={`${section.active ? 'font-bold' : 'opacity-60 hover:opacity-100'} disabled:cursor-not-allowed disabled:opacity-30`}
                            style={section.active ? { color: accentColor } : undefined}
                        >
                            {section.active ? `<${section.label}>` : section.label}
                        </button>
                    ))}
                </div>
            </header>

            {activeSource === 'online' ? (
                <LibraryTuiOnlineList
                    {...common}
                    tab={tab}
                    online={online}
                    list={onlineList}
                    account={account}
                    accountsOpen={accountsOpen}
                    onCloseAccounts={() => setAccountsOpen(false)}
                />
            ) : activeSource === 'local' ? (
                <LibraryTuiLocalList
                    {...common}
                    localSongs={props.localSongs}
                    catalog={props.localLibraryCatalog}
                    activeRow={localMusicState.activeRow}
                    setActiveRow={row => setLocalMusicState(previous => ({ ...previous, activeRow: row }))}
                    treesResource={homeResources.localDirectoryTrees}
                    directoryActions={directoryActions}
                />
            ) : (
                <LibraryTuiNavidromeList
                    {...common}
                    overview={homeResources.navidromeOverview}
                    onOpenSettings={props.onOpenSettings ? () => props.onOpenSettings?.('help') : undefined}
                />
            )}

            <footer className="shrink-0 border-t border-current/10 px-4 py-1.5 text-[11px] opacity-50" data-tui-home-hints>
                {t('libraryTui.homeHints')}
                {` · ${t('libraryTui.homeAccountsHint')}`}
                {activeSource === 'local' && localSectionKey === 'folders' ? ` · ${t('libraryTui.homeTreeHints')}` : ''}
                {showBatchHints ? ` · ${t('libraryTui.homeBatchHints', { mod: PRIMARY_MODIFIER_LABEL })}` : ''}
            </footer>
        </div>
    );
};

export default LibraryTuiHome;
