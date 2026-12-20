import type { LocalSong } from '../../../types';
import type { LibraryMutationResult } from '../collection/mutations/mutations.contract';

// src/library/core/directory/directory.contract.ts
// 首頁目錄的契約：目錄條目（任意 suite 展示的一張卡 / 一行的業務部分）、本地資料夾樹節點、批次範圍與批次動作。
// 只有型別。條目裡不放 ReactNode 之類的 UI 欄位；網格需要隨卡帶回的原物件（rawCollection）由網格自己的
// GridMapItem 擴充套件，不進契約。

/**
 * 目錄裡的一個條目（歌單、專輯、歌手、資料夾、電臺……）。
 * `id` 在同一個目錄（同一來源的同一 section）裡唯一；隱藏、批選、焦點都按它認人。
 */
export interface LibraryDirectoryItem {
    id: string | number;
    name: string;
    /** 條目型別：playlist、album、artist、folder、cloud、radio、daily_recommendations、personal_fm…… */
    type?: string;
    /** 本地真實資料夾的相對路徑（目錄樹與批次範圍按它匹配）；虛擬條目沒有。 */
    path?: string;
    description?: string;
    summary?: string;
    trackCount?: number;
    /** 這個條目包含的歌曲 id（目前只有本地條目有），批次範圍按它去重保序。 */
    trackIds?: string[];
    coverUrl?: string;
    /** 不對應真實來源物件的條目：本地「全部歌曲」「我喜歡」、未知專輯 / 歌手、Navidrome 隨機 / 收藏歌單。 */
    isVirtual?: boolean;
    /** 顯式宣告能否隱藏；不給時按型別推斷（見 core/directory/directoryVisibility 的 isHideableDirectoryItem）。 */
    hideable?: boolean;
}

/** 本地資料夾樹的一個節點（只含目錄，不含曲目）。service 建置它，批次面板 / 目錄樹展示它。 */
export interface LibraryDirectoryNode {
    id: string;
    name: string;
    path: string;
    rootPath: string;
    depth: number;
    ignored?: boolean;
    directTrackCount: number;
    totalTrackCount: number;
    children: LibraryDirectoryNode[];
}

/** 支持批量的 section。 */
export type LibraryDirectorySelectionType = 'folders' | 'albums' | 'artists';

/**
 * 批次動作 id。隱藏不是批次動作（見 directoryVisibility 的產品語義）。
 * play / enqueue / create-playlist 每個批次 section 都有；其餘只有本地資料夾有。
 */
export type LibraryDirectoryBatchActionId =
    | 'play'
    | 'enqueue'
    | 'create-playlist'
    | 'remove'
    | 'rescan-root'
    | 'remove-root'
    | 'clear-ignore';

/** 批次範圍：選中的條目（按目錄順序）與它們去重保序後的歌曲 id。 */
export interface LibraryDirectoryBatchContext<TItem extends LibraryDirectoryItem = LibraryDirectoryItem> {
    items: TItem[];
    trackIds: string[];
}

/**
 * 批次動作進行中的那一個（同一時間只允許一個，見 core/directory/localDirectoryActions.service）。
 * rootPath：落在某個匯入根上的動作（重掃根、移除根、恢復忽略目錄）——面板只讓那一行顯示忙。
 */
export interface LibraryDirectoryBatchPending {
    action: LibraryDirectoryBatchActionId;
    rootPath?: string;
}

/** 批次動作控制器的快照。 */
export interface LibraryDirectoryBatchSnapshot {
    pending: LibraryDirectoryBatchPending | null;
}

/** 控制器動作的可選收尾：在 pending 期間、曲庫重新整理之後執行（本地資料夾檢視在這裡重讀目錄樹）。 */
export interface LibraryDirectoryBatchRunOptions {
    after?: () => Promise<void> | void;
}

/**
 * 本地目錄的批次動作控制器（實現在 core/directory/localDirectoryActions.service，宿主裝配埠後建立，
 * 經首頁 surface 交給 suite）。所有動作返回 LibraryMutationResult：進行中再提交返回 busy，
 * 範圍裡沒有歌返回 unsupported，拋錯返回 failed；做成的動作之後都會刷新曲庫。
 */
export interface LibraryDirectoryBatchController {
    getSnapshot(): LibraryDirectoryBatchSnapshot;
    subscribe(listener: () => void): () => void;
    play(context: LibraryDirectoryBatchContext): Promise<LibraryMutationResult>;
    enqueue(context: LibraryDirectoryBatchContext): Promise<LibraryMutationResult>;
    createPlaylist(name: string, context: LibraryDirectoryBatchContext): Promise<LibraryMutationResult>;
    /** 資料夾刪除的路徑規則見實現（「全部歌曲」不按資料夾刪；整個資料夾都選中才刪資料夾）。 */
    remove(context: LibraryDirectoryBatchContext, options?: LibraryDirectoryBatchRunOptions): Promise<LibraryMutationResult>;
    clearIgnore(folderPath: string, options?: LibraryDirectoryBatchRunOptions): Promise<LibraryMutationResult>;
    rescanRoot(rootPath: string, options?: LibraryDirectoryBatchRunOptions): Promise<LibraryMutationResult>;
    removeRoot(rootPath: string, options?: LibraryDirectoryBatchRunOptions): Promise<LibraryMutationResult>;
}

/**
 * 批次動作的副作用埠（宿主裝配，見 library/app/createLibraryDirectoryBatchPort）：播放 / 入隊怎麼建佇列、
 * 本地曲庫服務怎麼調，都在宿主一側；core 只決定調哪些、按什麼順序。
 */
export interface LibraryDirectoryBatchPort {
    /** 宿主此刻的本地曲庫（批次範圍的歌曲 id 按它解析；資料夾刪除的路徑規則讀 folderName）。 */
    getLocalSongs(): readonly LocalSong[];
    playLocalSongs(songs: LocalSong[]): Promise<void> | void;
    enqueueLocalSongs(songs: LocalSong[]): Promise<void> | void;
    createLocalPlaylist(name: string, songs: LocalSong[]): Promise<void> | void;
    deleteFolderSongs(folderPath: string): Promise<void> | void;
    deleteSongsByIds(songIds: string[]): Promise<void> | void;
    clearFolderIgnore(folderPath: string): Promise<void> | void;
    resyncFolder(rootPath: string): Promise<void> | void;
    removeImportedRoot(rootPath: string): Promise<void> | void;
    /** 重新讀取本地曲庫（歌曲、歌單）。 */
    refreshLibrary(): Promise<void> | void;
}

/**
 * 一個目錄 section 的批次配置（首頁檢視裝配）：section 型別、資料夾樹、動作控制器。
 * 能用哪些動作由 core/directory/directoryBatch 的 resolveDirectoryBatchActions 按 section 型別給出。
 */
export interface LibraryDirectoryBatchConfig {
    selectionType: LibraryDirectorySelectionType;
    directoryTrees?: LibraryDirectoryNode[];
    controller: LibraryDirectoryBatchController;
    /** 動作做成之後、仍在 pending 期間，檢視要補的事（本地資料夾：刪除、恢復忽略後重讀目錄樹）。 */
    afterAction?: (action: LibraryDirectoryBatchActionId) => Promise<void> | void;
}

/** 目錄樹上一個節點相對當前（已篩選）條目的選中狀態。 */
export interface LibraryDirectoryNodeSelection {
    /** 這個節點及其子孫對應的條目。 */
    itemIds: string[];
    /** 正好是這個節點本身的條目。 */
    directItemIds: string[];
    selectedCount: number;
    state: 'none' | 'partial' | 'direct' | 'all';
}

/** 點一次節點核取方塊後要變成的選擇：全部取消、只選本層、選整棵子樹。 */
export type LibraryDirectoryNodeSelectionTarget = 'none' | 'direct' | 'all';

/**
 * 隱藏項的作用域：線上按 provider 分（`online:${providerId}`），本地曲庫一個、Navidrome 一個；
 * `default` 是沒宣告作用域的目錄的兜底。同一個 id 在不同作用域互不影響。
 */
export type LibraryHiddenScope = `online:${string}` | 'local' | 'navidrome' | 'default';

/**
 * 隱藏表：作用域 → 隱藏的條目 id（按隱藏的先後）。就是 localStorage `hidden_grid_playlists` 裡存的格式；
 * 取消隱藏後作用域留一個空陣列。
 */
export type LibraryHiddenCollections = Record<string, string[]>;

/**
 * 目錄的隱藏檢視：browse 只顯示未隱藏的（瀏覽、篩選、批次都在這之上）；manage 顯示全部並標出隱藏的；
 * manage-hidden-only 只顯示隱藏的。後兩個是「管理隱藏」（網格里是 GridMap 的隱藏編輯模式）。
 */
export type LibraryDirectoryVisibilityMode = 'browse' | 'manage' | 'manage-hidden-only';

/**
 * 首頁上的一個目錄：來源 + section。key 由 core/directory/directorySession 的 directoryKey 算出
 * （`home:local:folders`、`home:online:${providerId}:playlists`、`home:navidrome:${section}`）。
 */
export type LibraryDirectoryRef =
    | { source: 'local'; section: string }
    | { source: 'online'; providerId: string; section: string }
    | { source: 'navidrome'; section: string };

/**
 * 目錄的瀏覽會話（core/directory/useLibraryDirectorySessionStore）：篩選詞、批選、隱藏檢視。按目錄 key 分開，
 * 跨 suite 共用（網格的 GridMap、以後的 TUI 目錄讀寫同一份）。
 * selectedIds 是穩定的條目 id（不是下標），按選中的先後存；批次範圍按目錄順序重排，不按點選順序。
 */
export interface LibraryDirectorySession {
    query: string;
    selectedIds: readonly string[];
    visibilityMode: LibraryDirectoryVisibilityMode;
}

/** 批次範圍的推導結果：可見（去隱藏）→ 篩選 → 選中（見 core/directory/directoryBatch 的 resolveDirectoryBatchScope）。 */
export interface LibraryDirectoryBatchScope<TItem extends LibraryDirectoryItem = LibraryDirectoryItem> {
    /** 隱藏檢視過濾之後的條目。 */
    visibleItems: TItem[];
    /** 再按篩選詞過濾之後的條目（介面上顯示的那些）。 */
    displayItems: TItem[];
    /** displayItems 裡被選中的條目（目錄順序）與它們去重保序的歌。 */
    context: LibraryDirectoryBatchContext<TItem>;
}

/** 批次能力（面板按鈕與命令面板同源）：section 支援的動作、此刻能不能對選中的歌動手。 */
export interface LibraryDirectoryBatchCapabilities {
    actions: LibraryDirectoryBatchActionId[];
    pending: LibraryDirectoryBatchPending | null;
    /** 選中範圍裡有歌、且沒有動作在進行：播放、入隊、新建歌單、刪除可用。 */
    canUseTracks: boolean;
}

/**
 * 目錄交給命令面板的動作（directory surface）。批次動作作用於選中範圍；select-all 選中篩選出的全部條目
 * （網格里會先開啟批次面板）；remove-selection 只請求刪除（網格里開啟確認框，TUI 裡是行內確認）；manage-hidden
 * 切換「管理隱藏」檢視。後四個作用於目錄裡「當前焦點」那一項，只有有焦點概念的目錄釋出（TUI 的目錄列表；網格的
 * GridMap 用卡片上的按鈕與批次面板目錄樹上的按鈕做這些）：toggle-hidden 隱藏 / 取消隱藏焦點條目；rescan-root、
 * remove-root 作用於焦點那個匯入根（remove-root 先確認）；clear-ignore 恢復焦點那個被忽略的資料夾。
 */
export type LibraryDirectorySurfaceActionId =
    | 'play-selection'
    | 'enqueue-selection'
    | 'create-playlist'
    | 'remove-selection'
    | 'select-all'
    | 'clear-selection'
    | 'manage-hidden'
    | 'toggle-hidden'
    | 'rescan-root'
    | 'remove-root'
    | 'clear-ignore';

/** 目錄裡當前焦點那一項能做的事（只有有焦點概念的目錄給出）。 */
export interface LibraryDirectoryFocusedTarget {
    /** 焦點條目可以隱藏（歌單類）。 */
    hideable?: boolean;
    /** 焦點是一個匯入根（目錄樹的根節點）：它的根路徑。 */
    rootPath?: string;
    /** 焦點是一個被忽略的資料夾：它的路徑。 */
    ignoredPath?: string;
}

/** 命令面板問目錄的狀態；每次現讀，不快取。 */
export interface LibraryDirectorySurfaceState {
    directoryKey: string;
    /** 此刻可用的動作（core/directory/directorySurface 的 resolveDirectorySurfaceActions，與面板按鈕同源）。 */
    availableActions: readonly LibraryDirectorySurfaceActionId[];
    displayItemCount: number;
    selectedItemCount: number;
    selectedTrackCount: number;
    visibilityMode: LibraryDirectoryVisibilityMode;
}

/** 正在互動的目錄釋出給命令面板的控制程式碼。run 返回動作是否被接下（create-playlist 沒有名字時為 false）。 */
export interface LibraryDirectorySurfaceHandle {
    getState(): LibraryDirectorySurfaceState;
    run(action: LibraryDirectorySurfaceActionId, input?: string): boolean;
}
