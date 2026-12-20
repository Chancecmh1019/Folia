import type { GridSurfaceActionId, GridSurfaceState } from '../../../types/gridCommandSurface';
import type { LocalSongFolderSortDirection, LocalSongFolderSortField } from '../../../utils/localSongSorting';
import type { CollectionMutationController, CollectionMutationSnapshot } from './mutations/mutations.contract';
import type { LibraryActionId, LibraryDeclaredActions } from '../suite/suite.contract';

// src/library/core/collection/collectionSurface.ts
// Turns a collection view's branch flags and handlers into the flat contract the command palette reads.
// (Moved from components/folia-grid/gridSurfaceHandle.ts: a list renderer publishes the same handle.)
//
// Pure on purpose: the branch rules are the same booleans the buttons are already gated on
// (GridView's isLocalFolderCollection, supportsLocalTrackSorting, canEditPlaylist ...), so keeping
// them here rather than in a second set of `isAvailable` predicates is what stops a command from
// offering something the panel would refuse.
//
// 命令分兩半（P2.3）：core 動作（播放 / 入隊範圍、排序、重新拉取、來源維護、訂閱……）由
// buildCoreSurfaceParams 從集合檢視、集合動作與變更控制器的快照建置，任何 renderer 對同一集合狀態釋出同一組；
// renderer 動作（網格的資訊面板、曲目側欄、編輯模式）由 renderer 自己補。兩半都再按 suite 的宣告過濾。

/**
 * core 那一半，已經解析成平的布林與回撥。renderer 不手寫它：用 buildCoreSurfaceParams 從快照建置
 * （單測為了覆蓋分支規則會直接構造）。
 */
export type CoreSurfaceParams = {
    /** Branch gating — mirrors the conditions the matching buttons render under. */
    supportsLocalTrackSorting: boolean;
    canResyncFolder: boolean;
    canResyncAllFolders: boolean;
    canOrganizeSongInfo: boolean;
    canReorderPlaylist: boolean;
    canExportPlaylist: boolean;
    /** 平臺歌單 / 專輯能存成 Folia 歌單；轉存來的 Folia 歌單能從原歌單更新（都只打開對話方塊）。 */
    canSaveToFolia: boolean;
    canRefreshFromOrigin: boolean;
    canEditEntity: boolean;
    /** 本地資料夾 / 專輯 / 歌單能設自定義封面（只打開對話方塊，不隨來源動作停用）。 */
    canSetCover: boolean;
    /** 能訂閱 / 取消訂閱（線上歌單、專輯）；切換進行中由 isSubscribing 擋掉。 */
    canToggleSubscribe: boolean;
    /** Online collection that can be fetched again past its cache; false while a load is running. */
    canReloadOnlineCollection: boolean;
    /** A source action is in flight; the disk and network actions grey out, exactly as the buttons do. */
    isSourceActionPending: boolean;
    /** 訂閱切換進行中（訂閱按鈕此時停用）。 */
    isSubscribing: boolean;
    /**
     * 渲染這個 surface 的 suite 宣告的動作（見 core/suite/suite.contract）。給了就只發布宣告過的——
     * 分支規則判定「這個集合能不能做」，宣告決定「這套 UI 做不做」，命令面板看到的是兩者的交集。
     * 不給（直接掛元件的探針與單測）時不過濾。
     */
    declaredActions?: LibraryDeclaredActions;

    filteredTrackCount: number;
    isFilterActive: boolean;
    sortField: LocalSongFolderSortField;
    sortDirection: LocalSongFolderSortDirection;

    playFiltered: () => void;
    /** 隨機播放當前範圍；沒有時（suite 沒做這個入口）不釋出 shuffle-play-filtered。 */
    shufflePlayFiltered?: () => void;
    enqueueFiltered: () => void;
    /** 收進速記簿；沒有時（宿主沒給 collectTracks）不釋出 collect-filtered。 */
    collectFiltered?: () => void;
    setSortField: (field: LocalSongFolderSortField) => void;
    setSortDirection: (direction: LocalSongFolderSortDirection) => void;
    resyncFolder: () => void;
    resyncAllFolders: () => void;
    organizeSongInfo: () => void;
    reorderPlaylist: () => void;
    exportPlaylist: () => void;
    saveToFolia: () => void;
    refreshFromOrigin: () => void;
    editEntity: () => void;
    setCover: () => void;
    toggleSubscribe: () => void;
    reloadOnlineCollection: () => void;
};

/** renderer 那一半：suite 自己的區域性動作（extraActions）。沒有這些面板的 renderer 不給。 */
export type RendererSurfaceParams = {
    hasInfoPanel: boolean;
    hasTrackList: boolean;
    /** 編輯模式的開關（= 變更分支的 canEditPlaylist）；編輯模式本身屬於 renderer。 */
    canEditPlaylist: boolean;
    isInfoPanelOpen: boolean;
    isTrackListOpen: boolean;
    isEditMode: boolean;
    toggleInfoPanel: () => void;
    toggleTrackList: () => void;
    toggleEditMode: () => void;
};

export type GridSurfaceParams = CoreSurfaceParams & RendererSurfaceParams;

/**
 * core 動作的輸入，與渲染形態無關：
 * - 集合檢視（useCollectionView）：當前範圍有多少首、篩選是否生效；本地排序（檢視規則）與當前選擇；
 * - 集合動作（useCollectionActions，或網格里等價的播放回調）：播放 / 入隊範圍、重新拉取及其可用性；
 * - 變更控制器（宿主建立、renderer 訂閱）：來源維護與訂閱的能力、進行中標記讀快照，執行調控制器。
 */
export type CoreSurfaceInputs = {
    declaredActions?: LibraryDeclaredActions;

    filteredTrackCount: number;
    isFilterActive: boolean;
    supportsLocalTrackSorting: boolean;
    sortField: LocalSongFolderSortField;
    sortDirection: LocalSongFolderSortDirection;
    setSortField: (field: LocalSongFolderSortField) => void;
    setSortDirection: (direction: LocalSongFolderSortDirection) => void;

    /** 重新拉取此刻可用（useCollectionActions 的 capabilities.reload.enabled）。 */
    canReloadOnlineCollection: boolean;
    playFiltered: () => void;
    /** 隨機播放當前範圍（useCollectionActions 的 shuffleScope）；suite 沒有這個入口時不給。 */
    shufflePlayFiltered?: () => void;
    enqueueFiltered: () => void;
    /** 收進速記簿（useCollectionActions 的 collectScope）；宿主不支援時不給。 */
    collectFiltered?: () => void;
    reloadOnlineCollection: () => void;

    /** renderer 訂閱到的控制器快照（沒有控制器時是 EMPTY_COLLECTION_MUTATION_SNAPSHOT：什麼都不支援）。 */
    mutationSnapshot: CollectionMutationSnapshot;
    /** 控制器本身；null 時變更命令一律不釋出，執行也什麼都不做。 */
    mutations: CollectionMutationController | null;
};

const noop = () => {};

/** 沒有資訊面板、曲目側欄、編輯模式的 renderer（例如 TUI）用的 renderer 部分：一律沒有。 */
export const NO_RENDERER_SURFACE_ACTIONS: RendererSurfaceParams = Object.freeze({
    hasInfoPanel: false,
    hasTrackList: false,
    canEditPlaylist: false,
    isInfoPanelOpen: false,
    isTrackListOpen: false,
    isEditMode: false,
    toggleInfoPanel: noop,
    toggleTrackList: noop,
    toggleEditMode: noop,
});

/**
 * 集合 surface 的完整引數：core 動作從檢視、集合動作與變更控制器快照建置，renderer 只補自己的區域性動作
 * （不給就是沒有）。同一份集合狀態下，任何 renderer 得到的 core 動作完全相同，再各按自己的宣告過濾。
 *
 * 變更命令逐字對應按鈕：能力的 supported 決定出不出現，進行中（sourceActionPending / subscribing）由
 * buildGridSurfaceState 統一擋掉——結果與 capabilities.*.enabled 相同。沒有控制器時一律不釋出。
 */
export const buildCoreSurfaceParams = (
    inputs: CoreSurfaceInputs,
    renderer: RendererSurfaceParams = NO_RENDERER_SURFACE_ACTIONS,
): GridSurfaceParams => {
    const { mutationSnapshot: snapshot, mutations } = inputs;
    const capabilities = snapshot.capabilities;
    const hasController = mutations !== null;
    return {
        ...renderer,
        declaredActions: inputs.declaredActions,

        supportsLocalTrackSorting: inputs.supportsLocalTrackSorting,
        canReloadOnlineCollection: inputs.canReloadOnlineCollection,
        canResyncFolder: hasController && capabilities.resyncFolder.supported,
        canResyncAllFolders: hasController && capabilities.resyncAllFolders.supported,
        canOrganizeSongInfo: hasController && capabilities.organizeSongInfo.supported,
        canReorderPlaylist: hasController && capabilities.reorderPlaylist.supported,
        canExportPlaylist: hasController && capabilities.exportPlaylist.supported,
        canSaveToFolia: hasController && capabilities.saveToFolia.supported,
        canRefreshFromOrigin: hasController && capabilities.refreshFromOrigin.supported,
        canEditEntity: hasController && capabilities.editEntity.supported,
        canSetCover: hasController && capabilities.setCover.supported,
        canToggleSubscribe: hasController && capabilities.subscribe.supported,
        isSourceActionPending: snapshot.sourceActionPending,
        isSubscribing: snapshot.subscribing,

        filteredTrackCount: inputs.filteredTrackCount,
        isFilterActive: inputs.isFilterActive,
        sortField: inputs.sortField,
        sortDirection: inputs.sortDirection,

        playFiltered: inputs.playFiltered,
        shufflePlayFiltered: inputs.shufflePlayFiltered,
        enqueueFiltered: inputs.enqueueFiltered,
        collectFiltered: inputs.collectFiltered,
        setSortField: inputs.setSortField,
        setSortDirection: inputs.setSortDirection,
        reloadOnlineCollection: inputs.reloadOnlineCollection,
        // 結果不在這裡處理，與面板按鈕一致（失敗由控制器經埠的 statusMessage 報出）。
        resyncFolder: () => void mutations?.resyncFolder(),
        resyncAllFolders: () => void mutations?.resyncAllFolders(),
        organizeSongInfo: () => void mutations?.organizeSongInfo(),
        reorderPlaylist: () => void mutations?.reorderPlaylist(),
        exportPlaylist: () => void mutations?.exportPlaylist(),
        saveToFolia: () => void mutations?.saveToFolia(),
        refreshFromOrigin: () => void mutations?.refreshFromOrigin(),
        editEntity: () => void mutations?.editEntity(),
        setCover: () => void mutations?.setCover(),
        toggleSubscribe: () => void mutations?.toggleSubscribe(),
    };
};

/**
 * 每個命令面板動作來自哪裡：core 的語義動作（LibraryActionId），或 suite 自己的區域性動作。
 * 既有命令 ID 不變；這張表只決定「suite 沒宣告時不釋出」。
 */
export const GRID_SURFACE_ACTION_SOURCES: Readonly<Record<GridSurfaceActionId, { action: LibraryActionId } | { extra: string }>> = {
    'play-filtered': { action: 'play-scope' },
    'shuffle-play-filtered': { action: 'shuffle-scope' },
    'enqueue-filtered': { action: 'enqueue-scope' },
    'collect-filtered': { action: 'collect-scope' },
    'sort-file-name': { action: 'sort' },
    'sort-modified-date': { action: 'sort' },
    'sort-album-track': { action: 'sort' },
    'sort-toggle-direction': { action: 'sort' },
    'toggle-info-panel': { extra: 'toggle-info-panel' },
    'toggle-track-list': { extra: 'toggle-track-list' },
    'resync-folder': { action: 'resync-folder' },
    'resync-all-folders': { action: 'resync-all-folders' },
    'organize-song-info': { action: 'organize-song-info' },
    'reorder-playlist': { action: 'reorder-playlist' },
    'export-playlist': { action: 'export-playlist' },
    'save-to-folia': { action: 'save-to-folia' },
    'refresh-from-origin': { action: 'refresh-from-origin' },
    'edit-entity': { action: 'edit-entity' },
    'set-cover': { action: 'set-cover' },
    'toggle-edit-mode': { extra: 'toggle-edit-mode' },
    'reload-online-collection': { action: 'reload' },
    'toggle-subscribe': { action: 'subscribe' },
};

/** 這個命令面板動作是否在 suite 的聲明裡。 */
export const isGridSurfaceActionDeclared = (action: GridSurfaceActionId, declared: LibraryDeclaredActions): boolean => {
    const source = GRID_SURFACE_ACTION_SOURCES[action];
    return 'action' in source ? declared.actions.includes(source.action) : declared.extraActions.includes(source.extra);
};

const SORT_FIELD_BY_ACTION: Partial<Record<GridSurfaceActionId, LocalSongFolderSortField>> = {
    'sort-file-name': 'fileName',
    'sort-modified-date': 'fileLastModified',
    'sort-album-track': 'albumTrack',
};

export const buildGridSurfaceState = (params: GridSurfaceParams): GridSurfaceState => {
    const hasTracks = params.filteredTrackCount > 0;
    const canRunSourceAction = !params.isSourceActionPending;

    const availableActions: GridSurfaceActionId[] = [];
    if (hasTracks) {
        availableActions.push('play-filtered', 'enqueue-filtered');
        if (params.shufflePlayFiltered) availableActions.push('shuffle-play-filtered');
        if (params.collectFiltered) availableActions.push('collect-filtered');
    }
    if (params.supportsLocalTrackSorting) {
        availableActions.push('sort-file-name', 'sort-modified-date', 'sort-album-track', 'sort-toggle-direction');
    }
    if (params.hasInfoPanel) {
        availableActions.push('toggle-info-panel');
    }
    if (params.hasTrackList) {
        availableActions.push('toggle-track-list');
    }
    if (params.canResyncFolder && canRunSourceAction) {
        availableActions.push('resync-folder');
    }
    if (params.canResyncAllFolders && canRunSourceAction) {
        availableActions.push('resync-all-folders');
    }
    if (params.canOrganizeSongInfo) {
        availableActions.push('organize-song-info');
    }
    if (params.canReorderPlaylist) availableActions.push('reorder-playlist');
    if (params.canExportPlaylist && canRunSourceAction) {
        availableActions.push('export-playlist');
    }
    if (params.canSaveToFolia) availableActions.push('save-to-folia');
    if (params.canRefreshFromOrigin) availableActions.push('refresh-from-origin');
    if (params.canEditEntity) {
        availableActions.push('edit-entity');
    }
    if (params.canSetCover) {
        availableActions.push('set-cover');
    }
    if (params.canEditPlaylist && canRunSourceAction) {
        availableActions.push('toggle-edit-mode');
    }
    if (params.canReloadOnlineCollection) {
        availableActions.push('reload-online-collection');
    }
    // 訂閱按鈕在切換進行中停用，命令跟著退場。
    if (params.canToggleSubscribe && !params.isSubscribing) {
        availableActions.push('toggle-subscribe');
    }
    const declared = params.declaredActions;

    return {
        availableActions: declared
            ? availableActions.filter(action => isGridSurfaceActionDeclared(action, declared))
            : availableActions,
        filteredTrackCount: params.filteredTrackCount,
        isFilterActive: params.isFilterActive,
        sortField: params.sortField,
        sortDirection: params.sortDirection,
        isInfoPanelOpen: params.isInfoPanelOpen,
        isTrackListOpen: params.isTrackListOpen,
        isEditMode: params.isEditMode,
    };
};

/**
 * Runs one published action, refusing anything the current branch does not offer.
 *
 * The guard is not redundant with the palette's gating: `executeShortcut`, a pinned slot and a
 * stale open palette can all reach a command whose branch has since gone away.
 */
export const runGridSurfaceAction = (action: GridSurfaceActionId, params: GridSurfaceParams): void => {
    if (!buildGridSurfaceState(params).availableActions.includes(action)) {
        return;
    }

    const sortField = SORT_FIELD_BY_ACTION[action];
    if (sortField) {
        params.setSortField(sortField);
        return;
    }

    switch (action) {
        case 'play-filtered': return params.playFiltered();
        case 'shuffle-play-filtered': return params.shufflePlayFiltered?.();
        case 'enqueue-filtered': return params.enqueueFiltered();
        case 'collect-filtered': return params.collectFiltered?.();
        case 'sort-toggle-direction': return params.setSortDirection(params.sortDirection === 'asc' ? 'desc' : 'asc');
        case 'toggle-info-panel': return params.toggleInfoPanel();
        case 'toggle-track-list': return params.toggleTrackList();
        case 'resync-folder': return params.resyncFolder();
        case 'resync-all-folders': return params.resyncAllFolders();
        case 'organize-song-info': return params.organizeSongInfo();
        case 'reorder-playlist': return params.reorderPlaylist();
        case 'export-playlist': return params.exportPlaylist();
        case 'save-to-folia': return params.saveToFolia();
        case 'refresh-from-origin': return params.refreshFromOrigin();
        case 'edit-entity': return params.editEntity();
        case 'set-cover': return params.setCover();
        case 'toggle-edit-mode': return params.toggleEditMode();
        case 'reload-online-collection': return params.reloadOnlineCollection();
        case 'toggle-subscribe': return params.toggleSubscribe();
        default: return;
    }
};
