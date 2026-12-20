import React, { useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { FolderPlus, RefreshCw, type LucideIcon } from 'lucide-react';
import type { LocalLibraryGroup, LocalSong } from '../../../types';
import type { LibraryCollectionDescriptor } from '../../core/collection/collection.contract';
import type { LibraryDirectoryBatchController, LibraryHiddenScope } from '../../core/directory/directory.contract';
import type { LibraryLocalCatalogSnapshot } from '../../core/home/home.contract';
import type {
    LibraryHomeActionsController,
    LibraryHomeCard,
    LibraryHomeListState,
    LibraryHomeOnlineSource,
    LibraryHomeTabKey,
    LibraryLocalDirectoryTreesResource,
    LibraryNavidromeHomeResource,
} from '../../core/home/homeModel.contract';
import type { LibraryDeclaredActions, LibraryHomeActionId } from '../../core/suite/suite.contract';
import type { LibraryAccountController } from '../../core/account/account.contract';
import { isPersonalFmCard } from '../../core/home/homeCards';
import { resolveLocalHomeActions, type LocalHomeRow } from '../../core/home/localHomeModel';
import { isNavidromeHomeSection, resolveNavidromeCollectionType } from '../../core/home/navidrome/navidromeHomeModel';
import type { LibraryHomeOnlineList } from '../../core/home/online/useLibraryHomeOnline';
import { useLibraryHomeLocal, useLocalDirectoryTrees, useLocalHomeBatchConfig } from '../../core/home/useLibraryHomeLocal';
import { useLibraryHomeNavidrome } from '../../core/home/navidrome/useLibraryHomeNavidrome';
import { useLibraryHomeActions } from '../../core/home/useLibraryHomeActions';
import { useLibraryHomeListRegistration } from '../../core/home/useLibraryHomeSurfaceRegistration';
import type { BravaisHomeTool } from './bravaisHomeModels';
import type { BravaisSeamMenuItem } from './bravaisSeamModels';
import type { BravaisHomeChrome } from './useBravaisHomeChrome';
import BravaisHomeDirectory from './BravaisHomeDirectory';
import { availableLocalTabLabel, localWallHint, onlineWallHint } from './bravaisEmptyWallHint';
import { useBravaisHomeAccount } from './useBravaisHomeAccount';
import { quickPriority } from './bravaisSeamQuickCells';

// src/library/suites/bravais/BravaisHomeSources.tsx
// bravais 首頁三個來源的牆（設計稿 §10.5）：線上（賬戶歌單 / 電臺 / 收藏專輯）、本地（資料夾 / 專輯 / 歌手
// 三行是縫裡的二級切換）、Navidrome（五個 section）。與 TUI 的 LibraryTuiHomeLists 同一個結構：每個來源只在顯示時
// 掛載（Navidrome 概覽、本地資料夾樹都是進頁籤時 ensure），資料、section、動作與開啟都來自 Library Core 的首頁模型與
// 首頁資源；每個來源把自己的列表交給首頁 surface 控制程式碼（useLibraryHomeListRegistration），行為探針讀它。
// 牆本身（目錄會話、批次、隱藏、層描述）是 BravaisHomeDirectory。私人 FM 卡直接播放（openOnlineCard 判定），不進新層。
// 特殊集合的直達入口：線上頁籤看當前頁籤自己的卡（我喜歡的音樂、雲盤在歌單頁籤，私人 FM、每日推薦在電臺頁籤——電臺資料
// 只在電臺頁籤讀，別的頁籤不為入口多發請求）；本地看資料夾那一行（全部歌曲），Navidrome 看歌單 section
// （隨機、收藏），都不限當前 section。

type BravaisHomeSourceCommonProps = {
    chrome: BravaisHomeChrome;
    directoryKey: string;
    hiddenScope: LibraryHiddenScope;
    declaredActions: LibraryDeclaredActions;
    isInteractive: boolean;
    homeActions: LibraryHomeActionsController;
    onOpenGridView: (collection: LibraryCollectionDescriptor) => void;
};

/** 本地動作在工具格里的圖示（方案 C：匯入資料夾、重新整理、匯入歌單檔案直接成格，BravaisSeamHomeTools）。 */
const LOCAL_ACTION_ICONS: Record<string, LucideIcon> = {
    'import-folder': FolderPlus,
    'refresh-folders': RefreshCw,
};

const LOCAL_ACTION_IDS: Record<string, LibraryHomeActionId> = {
    'import-folder': 'home-import-folder',
    'refresh-folders': 'home-refresh-folders',
};

export const BravaisHomeOnline: React.FC<BravaisHomeSourceCommonProps & {
    tab: LibraryHomeTabKey;
    online: LibraryHomeOnlineSource;
    list: LibraryHomeOnlineList;
    /** B10：賬戶 controller（窄縫裡的平臺切換與登出）。 */
    account: LibraryAccountController;
}> = ({ tab, online, list, account: accountController, homeActions, onOpenGridView, ...common }) => {
    const { t } = useTranslation();
    const showList = online.accountView === 'authenticated';
    useLibraryHomeListRegistration({
        enabled: showList,
        getState: (): LibraryHomeListState => ({
            tab,
            directoryKey: common.directoryKey,
            hiddenScope: common.hiddenScope,
            sections: [],
            items: list.items,
            isLoading: list.isLoading,
            actions: [],
            batchSelectionType: null,
        }),
        setSection: () => false,
        runAction: () => false,
    });
    // 未登入 / 無賬戶 / 解析中：牆空著，縫裡說原因（平臺切換與登入在 B10 的賬戶位裡）。
    // fb3（使用者實測）：未登入時不再顯示「先搜幾首喜歡的歌試試看」（grid / TUI 仍用 home.guestTitle），縫裡只有
    // 「連線線上平臺」入口；登入過期仍要說。
    const emptyMessage = online.accountView === 'guest'
        ? (online.needsRelogin ? t('status.loginExpired') : undefined)
        : online.accountView === 'resolving' ? t('home.loadingLibrary') : list.emptyMessage;
    // 未登入時牆不再整面空白：牆面上寫一段背景說明（連線線上平臺，或者去本地頁籤匯入資料夾）。
    const localTab = availableLocalTabLabel(common.chrome.tabs);
    const { accountView, needsRelogin, providerLabel } = online;
    const wallHint = useMemo(
        () => onlineWallHint({ accountView, needsRelogin, providerLabel }, localTab, t),
        [accountView, localTab, needsRelogin, providerLabel, t],
    );
    // B10：賬戶位裡的平臺切換（account-select / account-logout）。
    const account = useBravaisHomeAccount(accountController, online);
    const latest = useRef({ homeActions, providerId: online.providerId, onOpenGridView });
    latest.current = { homeActions, providerId: online.providerId, onOpenGridView };
    const onOpen = useMemo(() => (card: Parameters<LibraryHomeActionsController['openOnlineCard']>[0]) => {
        const { homeActions: actions, providerId, onOpenGridView: open } = latest.current;
        void actions.openOnlineCard(card, providerId, open);
    }, []);
    return (
        <BravaisHomeDirectory
            {...common}
            layerKey={`home:${tab}`}
            source="online"
            section={tab}
            items={showList ? list.items : []}
            isLoading={showList && list.isLoading}
            emptyMessage={emptyMessage}
            wallHint={wallHint}
            meta={online.providerLabel}
            sections={common.chrome.onlineSections}
            onSelectSection={common.chrome.onSelectOnlineSection}
            account={account}
            panelTitle={list.title}
            onOpen={onOpen}
            isDirect={isPersonalFmCard}
        />
    );
};

export const BravaisHomeLocal: React.FC<BravaisHomeSourceCommonProps & {
    meta: string;
    localSongs: LocalSong[];
    catalog: LibraryLocalCatalogSnapshot;
    activeRow: number;
    setActiveRow: (row: LocalHomeRow) => void;
    treesResource: LibraryLocalDirectoryTreesResource;
    directoryActions?: LibraryDirectoryBatchController;
}> = ({ meta, localSongs, catalog, activeRow, setActiveRow, treesResource, directoryActions, homeActions, onOpenGridView, ...common }) => {
    const { t } = useTranslation();
    const directoryTrees = useLocalDirectoryTrees(treesResource, localSongs);
    const local = useLibraryHomeLocal({ localSongs, catalog, activeRow });
    const { snapshot: actionState } = useLibraryHomeActions(homeActions);
    const batchConfig = useLocalHomeBatchConfig({
        controller: directoryActions,
        selectionType: local.batchSelectionType,
        trees: directoryTrees.trees,
        reloadTrees: directoryTrees.reload,
        reloadAllTrees: directoryTrees.reloadAll,
    });
    const activeSection = local.activeSection;
    const localActions = resolveLocalHomeActions(actionState)
        .filter(action => common.declaredActions.actions.includes(LOCAL_ACTION_IDS[action.id]));
    const runAction = (id: string) => {
        if (id === 'import-folder') void homeActions.importFolder();
        else if (id === 'refresh-folders') void homeActions.refreshFolders();
    };
    const runActionRef = useRef(runAction);
    runActionRef.current = runAction;
    const isEmptyLibrary = directoryTrees.loaded && localSongs.length === 0 && directoryTrees.trees.length === 0;
    // 空曲庫時牆面上寫一段背景說明（從縫的「⋯」匯入資料夾）。
    const canImportFolder = localActions.some(action => action.id === 'import-folder');
    const wallHint = useMemo(() => (isEmptyLibrary ? localWallHint(canImportFolder, t) : undefined), [canImportFolder, isEmptyLibrary, t]);

    useLibraryHomeListRegistration({
        enabled: !isEmptyLibrary,
        getState: (): LibraryHomeListState => ({
            tab: 'local',
            directoryKey: common.directoryKey,
            hiddenScope: common.hiddenScope,
            sections: local.sections.map(section => ({ id: section.key, label: section.label, active: section.key === activeSection.key })),
            items: activeSection.cards,
            isLoading: false,
            actions: localActions.map(action => ({ id: action.id, label: t(action.labelKey), disabled: action.disabled })),
            batchSelectionType: batchConfig ? batchConfig.selectionType : null,
            ...(activeSection.key === 'folders' ? { directoryTrees: directoryTrees.trees } : {}),
        }),
        setSection: id => {
            const section = local.sections.find(candidate => candidate.key === id);
            if (!section) return false;
            setActiveRow(section.row);
            return true;
        },
        runAction: id => {
            const action = localActions.find(candidate => candidate.id === id);
            if (!action || action.disabled) return false;
            runAction(id);
            return true;
        },
    });

    // 縫：三行是二級切換（整面翻牌，不換層）；匯入資料夾、重新整理帶圖示與優先順序，在工具格的本頁一組裡直接成格
    // （方案 C，BravaisSeamHomeTools），放不下的進「⋯」。
    const sections = useMemo(() => local.sections.map(section => ({
        key: section.key,
        label: section.label,
        active: section.key === activeSection.key,
    })), [activeSection.key, local.sections]);
    const sectionsRef = useRef({ sections: local.sections, setActiveRow });
    sectionsRef.current = { sections: local.sections, setActiveRow };
    const onSelectSection = useMemo(() => (key: string) => {
        const section = sectionsRef.current.sections.find(candidate => candidate.key === key);
        if (section) sectionsRef.current.setActiveRow(section.row);
    }, []);
    const menuKey = localActions.map(action => `${action.id}:${action.labelKey}:${action.disabled}:${action.pending}`).join('|');
    const menu = useMemo<BravaisSeamMenuItem[]>(() => localActions.map(action => ({
        id: `home-${action.id}`,
        label: t(action.labelKey),
        disabled: action.disabled,
        icon: LOCAL_ACTION_ICONS[action.id],
        priority: quickPriority(`home-${action.id}`),
        busy: action.pending,
        run: () => runActionRef.current(action.id),
    // localActions 每次渲染都是新陣列：按內容比較。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    })), [menuKey, t]);
    const latest = useRef({ homeActions, onOpenGridView });
    latest.current = { homeActions, onOpenGridView };
    const onOpen = useMemo(() => (card: { raw?: unknown }) => {
        latest.current.homeActions.openLocalGroup(card.raw as LocalLibraryGroup, latest.current.onOpenGridView);
    }, []);
    // 直達入口（全部歌曲）不限當前 section：資料夾那一行的卡片。「我喜歡」在 Folia 組。
    const shortcutCards = useMemo(
        () => local.sections.filter(entry => entry.key === 'folders').flatMap(entry => entry.cards),
        [local.sections],
    );

    return (
        <BravaisHomeDirectory
            {...common}
            layerKey="home:local"
            source="local"
            section={activeSection.key}
            items={isEmptyLibrary ? [] : activeSection.cards}
            isLoading={false}
            emptyMessage={isEmptyLibrary ? t('localMusic.noLocalMusic') : activeSection.emptyMessage}
            wallHint={wallHint}
            meta={meta}
            sections={isEmptyLibrary ? undefined : sections}
            onSelectSection={onSelectSection}
            menu={menu}
            batchConfig={isEmptyLibrary ? undefined : batchConfig}
            panelTitle={activeSection.label}
            onOpen={onOpen}
            shortcutCards={isEmptyLibrary ? NO_CARDS : shortcutCards}
        />
    );
};

export const BravaisHomeNavidrome: React.FC<BravaisHomeSourceCommonProps & {
    meta: string;
    overview: LibraryNavidromeHomeResource;
}> = ({ meta, overview, homeActions, onOpenGridView, ...common }) => {
    const { t } = useTranslation();
    const navidrome = useLibraryHomeNavidrome(overview);
    const { config, section, setSection, isLoading } = navidrome;
    const canRefresh = common.declaredActions.actions.includes('home-refresh-navidrome');
    const actions = canRefresh ? navidrome.actions : [];

    useLibraryHomeListRegistration({
        enabled: Boolean(config),
        getState: (): LibraryHomeListState => ({
            tab: 'navidrome',
            directoryKey: common.directoryKey,
            hiddenScope: common.hiddenScope,
            sections: navidrome.sections.map(entry => ({ id: entry.key, label: entry.label, active: entry.active })),
            items: navidrome.items,
            isLoading,
            actions: actions.map(action => ({ id: action.id, label: t(action.labelKey) || action.fallbackLabel || '', disabled: action.disabled })),
            batchSelectionType: null,
        }),
        setSection: id => {
            if (!isNavidromeHomeSection(id)) return false;
            setSection(id);
            return true;
        },
        runAction: id => {
            const action = actions.find(candidate => candidate.id === id);
            if (!action || action.disabled) return false;
            void navidrome.refresh();
            return true;
        },
    });

    const latest = useRef({ navidrome, homeActions, onOpenGridView });
    latest.current = { navidrome, homeActions, onOpenGridView };
    const sections = useMemo(() => navidrome.sections.map(entry => ({ key: entry.key, label: entry.label, active: entry.active })), [navidrome.sections]);
    const onSelectSection = useMemo(() => (key: string) => {
        if (isNavidromeHomeSection(key)) latest.current.navidrome.setSection(key);
    }, []);
    const refresh = actions[0];
    const refreshLabel = refresh ? t(refresh.labelKey) || refresh.fallbackLabel || '' : null;
    const hasConfig = Boolean(config);
    const sourceTools = useMemo<BravaisHomeTool[]>(() => (refreshLabel !== null && hasConfig ? [{
        id: 'refresh-navidrome',
        label: refreshLabel,
        busy: isLoading,
        disabled: isLoading,
        run: () => void latest.current.navidrome.refresh(),
    }] : []), [hasConfig, isLoading, refreshLabel]);
    const onOpen = useMemo(() => (card: Parameters<LibraryHomeActionsController['openNavidromeCard']>[0]) => {
        const { navidrome: current, homeActions: actionsController, onOpenGridView: open } = latest.current;
        actionsController.openNavidromeCard(card, resolveNavidromeCollectionType(current.section, card.id), open);
    }, []);
    // 直達入口（隨機、收藏）在歌單 section 裡：不經牆開啟時按那張卡自己的 section 定集合型別（與在歌單牆上點它一樣）。
    const openShortcut = useMemo(() => (card: Parameters<LibraryHomeActionsController['openNavidromeCard']>[0]) => {
        const { homeActions: actionsController, onOpenGridView: open } = latest.current;
        actionsController.openNavidromeCard(card, resolveNavidromeCollectionType('playlists', card.id), open);
    }, []);

    return (
        <BravaisHomeDirectory
            {...common}
            layerKey="home:navidrome"
            source="navidrome"
            section={section}
            items={config ? navidrome.items : []}
            isLoading={Boolean(config) && isLoading}
            emptyMessage={config ? navidrome.emptyMessage : t('navidrome.notConfigured') || 'Navidrome is not configured.'}
            meta={meta}
            sections={config ? sections : undefined}
            onSelectSection={onSelectSection}
            sourceTools={sourceTools}
            panelTitle={navidrome.title}
            onOpen={onOpen}
            shortcutCards={config ? navidrome.cardsBySection.playlists : NO_CARDS}
            openShortcut={openShortcut}
        />
    );
};

const NO_CARDS: LibraryHomeCard[] = [];
