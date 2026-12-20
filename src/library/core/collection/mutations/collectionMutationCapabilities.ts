import type { SongResult, UnifiedSong } from '../../../../types';
import type { MediaId } from '../../../../types/onlineMusic';
import type { LibraryCollectionDescriptor } from '../collection.contract';
import type { CollectionResourceKind } from '../../shared/resource.contract';
import type { LibraryCapability } from '../../shared/capability.contract';
import type { LibraryMutationPort } from '../../shared/ports.contract';
import { supportsLocalCollectionCover } from '../cover/localCollectionCover';
import { getPlaybackSongKey } from '../../../../utils/appPlaybackGuards';
import type {
    CollectionMutationBranches,
    CollectionMutationCapabilities,
    CollectionMutationSnapshot,
} from './mutations.contract';

// src/library/core/collection/mutations/collectionMutationCapabilities.ts
// 變更動作的可用性：集合屬於哪個來源分支、哪些動作能做、此刻能不能點。分支布林逐字搬自 GridView
// （isLocalPlaylistCollection、canEditOwnedPlaylist、showSubscribeButton……），網格、TUI 與命令面板
// 都問這裡，同一個集合給出同一個答案。純函式：要問 provider 的（能不能改歌單、能不能訂閱、是不是雲盤）
// 由呼叫方算好傳進來。

export type CollectionMutationBranchInput = {
    descriptor: LibraryCollectionDescriptor | null;
    /** 資源的種類：線上歌單只有拿到線上資源時才能編輯（與 GridView 的 isOnlineResource 一致）。 */
    resourceKind: CollectionResourceKind | null;
    currentUserId?: MediaId | null;
    /** omni.canEditCollectionTracks(descriptor)；非線上集合傳 false。 */
    canEditCollectionTracks: boolean;
    /** omni.canSubscribeCollection(descriptor)；非線上集合傳 false。 */
    canSubscribeCollection: boolean;
    /** omni.canDislikeCollectionSongs(descriptor)：每日推薦能不能「不喜歡並換一首」；非線上集合傳 false。 */
    canDislikeCollectionSongs: boolean;
    /** isCloudDriveCollection(descriptor)。 */
    isCloudDrive: boolean;
    /** 每日推薦當前看的日期，'' 表示今天；看歷史時不能編輯。 */
    dailyDate: string;
    /** 每日推薦正在看風格推薦（#938）：那是另一份歌，「不喜歡並換一首」不作用於它，也不能編輯。 */
    dailyStyleShown?: boolean;
    port: LibraryMutationPort;
};

/** 來源分支。每一行都對應 GridView 裡的同名布林，改這裡要同時核對網格的按鈕條件。 */
export const resolveCollectionMutationBranches = (input: CollectionMutationBranchInput): CollectionMutationBranches => {
    const collection = input.descriptor;
    const local = collection?.source === 'local' ? collection : null;
    const navidrome = collection?.source === 'navidrome' ? collection : null;
    const online = collection?.source === 'online' ? collection : null;

    const isLocalCollection = Boolean(local);
    const isNavidromeCollection = Boolean(navidrome);
    const isDailyRecommendationsCollection = Boolean(online && online.type === 'daily_recommendations');
    const isLocalFolderCollection = Boolean(local && local.type === 'folder' && !local.isVirtual);
    const isLocalAllSongsCollection = Boolean(local && local.type === 'folder' && local.isVirtual);
    const isLocalPlaylistCollection = Boolean(local && local.type === 'playlist' && local.playlistId && !local.isVirtual);
    // Folia 的「我喜歡的音樂」：不能改名、不能刪，但裡面的歌可以移除、可以重排（它混著各個來源，光靠紅心移不乾淨）。
    const isFoliaFavoritesCollection = Boolean(local && local.type === 'playlist' && local.playlistId && local.isVirtual);
    const isLocalEntityCollection = Boolean(local && local.entityId);
    const isNavidromePlaylistCollection = Boolean(navidrome && navidrome.type === 'playlist' && navidrome.editable);
    const canAddNavidromeToPlaylist = Boolean(
        navidrome
        && navidrome.type !== 'playlist'
        && (input.port.navidrome?.addToPlaylist || input.port.navidrome?.createPlaylist),
    );

    const isOnlineResource = input.resourceKind === 'online';
    const canEditOnlineCollectionTracks = Boolean(online && input.canEditCollectionTracks);
    const canEditOwnedPlaylist = Boolean(
        isOnlineResource
        && online
        && online.type === 'playlist'
        && input.currentUserId != null
        && online.creator?.id === input.currentUserId
        && canEditOnlineCollectionTracks,
    );
    const canEditProviderPlaylist = Boolean(
        isOnlineResource
        && online
        && online.type === 'playlist'
        && online.isOwned === true
        && canEditOnlineCollectionTracks,
    );
    const canEditPlaylist = Boolean(
        canEditOwnedPlaylist
        || canEditProviderPlaylist
        // 管理每日推薦就是逐首「不喜歡」：provider 有 dislikeSong 才給編輯（有的平臺是拉進黑名單、沒有替換曲）。
        || (isDailyRecommendationsCollection && !input.dailyDate && !input.dailyStyleShown && input.canDislikeCollectionSongs)
        || isLocalPlaylistCollection
        || isFoliaFavoritesCollection
        || isNavidromePlaylistCollection,
    );

    const isCloudDrive = Boolean(collection && input.isCloudDrive);
    const isOnlinePlaylist = Boolean(online && online.type === 'playlist' && !isCloudDrive);
    const isOnlineAlbum = Boolean(online && online.type === 'album' && !isCloudDrive);
    const showSubscribeButton = Boolean(
        collection
        && input.canSubscribeCollection
        && ((isOnlinePlaylist && !canEditOwnedPlaylist && !canEditProviderPlaylist) || isOnlineAlbum),
    );

    return {
        isLocalCollection,
        isNavidromeCollection,
        isDailyRecommendationsCollection,
        isLocalFolderCollection,
        isLocalAllSongsCollection,
        isLocalPlaylistCollection,
        isFoliaFavoritesCollection,
        isLocalEntityCollection,
        isNavidromePlaylistCollection,
        isCloudDrive,
        isOnlinePlaylist,
        isOnlineAlbum,
        canEditOnlineCollectionTracks,
        canEditOwnedPlaylist,
        canEditProviderPlaylist,
        canEditPlaylist,
        showSubscribeButton,
        canAddNavidromeToPlaylist,
    };
};

/** 刪一個條目走哪條路。daily：不喜歡並換一首；local / navidrome：宿主埠；online：omni。 */
export type CollectionEntryRemovalKind = 'daily-dislike' | 'local-playlist' | 'navidrome-playlist' | 'online-playlist';

/**
 * 與 GridView 的 handleRemoveTrack 分支順序一致。不同的是：沒有對應埠時直接判為不支援，
 * 不再掉進線上分支（原先本地 / Navidrome 歌單缺埠時會去調 omni，必然失敗）。
 */
export const resolveEntryRemovalKind = (
    branches: CollectionMutationBranches,
    port: LibraryMutationPort,
): CollectionEntryRemovalKind | null => {
    if (branches.isDailyRecommendationsCollection) {
        // 看歷史日期時沒有編輯開關（canEditPlaylist 為假），也就刪不了。
        return branches.canEditPlaylist ? 'daily-dislike' : null;
    }
    if (branches.isLocalPlaylistCollection || branches.isFoliaFavoritesCollection) return port.local?.removePlaylistSongs ? 'local-playlist' : null;
    if (branches.isNavidromePlaylistCollection) return port.navidrome?.removePlaylistSongs ? 'navidrome-playlist' : null;
    if (branches.canEditOwnedPlaylist || branches.canEditProviderPlaylist) return 'online-playlist';
    return null;
};

/**
 * 每日推薦與 Navidrome 的刪除一次只能有一個：前者沿用 GridView 的單飛（上游會限流）；後者按原始下標刪，
 * 兩個請求併發時，後到的那個下標在伺服器上已經錯位了。
 */
export const isSerializedRemoval = (kind: CollectionEntryRemovalKind | null): boolean => (
    kind === 'daily-dislike' || kind === 'navidrome-playlist'
);

/**
 * 一首歌在 Folia 聚合歌單裡的條目 key（歌單按它去重、按它刪）：本地歌是 `local:<曲庫裡的 id>`，別的來源是播放用的 key
 * （和 utils/foliaPlaylistEntries 存的一樣）。
 */
export const foliaPlaylistEntryKeyOf = (track: SongResult): string => {
    const localSongId = (track as UnifiedSong).localRef?.songId;
    return localSongId ? `local:${localSongId}` : getPlaybackSongKey(track);
};

/** 「匹配線上資訊」只對帶本地引用的歌有意義。 */
export const localSongIdOf = (track: SongResult): string | null => (track as UnifiedSong).localRef?.songId ?? null;

export type CollectionMutationCapabilityState = {
    hasResource: boolean;
    pendingRemovalCount: number;
    subscribing: boolean;
    sourceActionPending: boolean;
    dailyLimitReached: boolean;
    dailyDatePending: boolean;
};

const UNSUPPORTED: LibraryCapability = { supported: false, enabled: false, pending: false, reason: 'unsupported' };
const READY: LibraryCapability = { supported: true, enabled: true, pending: false };
const BLOCKED_BY_PENDING: LibraryCapability = { supported: true, enabled: false, pending: true, reason: 'pending' };

/** 支援時：進行中就不可點（共用的 pending 標記），否則可用。 */
const gated = (supported: boolean, pending: boolean): LibraryCapability => {
    if (!supported) return UNSUPPORTED;
    return pending ? BLOCKED_BY_PENDING : READY;
};

const resolveRemoveEntryCapability = (
    kind: CollectionEntryRemovalKind | null,
    state: CollectionMutationCapabilityState,
): LibraryCapability => {
    if (!kind) return UNSUPPORTED;
    const pending = state.pendingRemovalCount > 0;
    if (kind === 'daily-dislike' && state.dailyLimitReached) {
        return { supported: true, enabled: false, pending, reason: 'limit-reached' };
    }
    if (pending && isSerializedRemoval(kind)) return BLOCKED_BY_PENDING;
    // 按歌刪除可以併發（不同的歌互不影響）：別的條目仍可點，進行中的條目看 pendingEntryKeys。
    return pending ? { supported: true, enabled: true, pending: true } : READY;
};

/**
 * 各動作的可用性。按鈕可見與否對應 supported（條件與 GridView 的渲染條件一致），enabled 對應 disabled。
 * 編輯實體、整理、匹配只是開啟對話方塊，GridView 不在來源動作進行中停用它們，這裡也不停用。
 */
export const resolveCollectionMutationCapabilities = ({
    descriptor,
    branches,
    port,
    state,
}: {
    descriptor: LibraryCollectionDescriptor | null;
    branches: CollectionMutationBranches;
    port: LibraryMutationPort;
    state: CollectionMutationCapabilityState;
}): CollectionMutationCapabilities => {
    const local = descriptor?.source === 'local' ? descriptor : null;
    const navidrome = descriptor?.source === 'navidrome' ? descriptor : null;
    const pending = state.sourceActionPending;
    // 能存成 Folia 歌單的：線上音源的歌單與專輯（雲盤、每日推薦、電臺、聽歌排行這些不是「一張歌單」，不給），
    // Navidrome 的歌單與專輯。
    const canSaveToFolia = branches.isOnlinePlaylist
        || branches.isOnlineAlbum
        || Boolean(navidrome && (navidrome.type === 'playlist' || navidrome.type === 'album'));
    // 轉存來的 Folia 歌單（「我喜歡的音樂」不會是轉存來的）。
    const canRefreshFromOrigin = Boolean(
        branches.isLocalPlaylistCollection && local?.playlistId && port.folia?.hasOrigin?.(local.playlistId),
    );
    return {
        removeEntry: resolveRemoveEntryCapability(resolveEntryRemovalKind(branches, port), state),
        // 收藏一按就變、請求期間也能再按（core/collection/mutations/collectionSaves.service 讓請求跟著最後一次按下走），不因進行中停用。
        subscribe: gated(branches.showSubscribeButton, false),
        editCollection: gated(branches.canEditPlaylist, pending),
        rename: gated(branches.isLocalPlaylistCollection || branches.isNavidromePlaylistCollection, pending),
        deleteCollection: gated(
            branches.isLocalFolderCollection || branches.isLocalPlaylistCollection || branches.isNavidromePlaylistCollection,
            pending,
        ),
        resyncFolder: gated(branches.isLocalFolderCollection && Boolean(port.local?.resyncFolder), pending),
        resyncAllFolders: gated(branches.isLocalAllSongsCollection && Boolean(port.local?.resyncAllFolders), pending),
        reorderPlaylist: gated((branches.isLocalPlaylistCollection || branches.isFoliaFavoritesCollection) && Boolean(port.local?.reorderPlaylist), false),
        // 與網格的匯出按鈕同一條件：收藏這類虛擬歌單也能匯出。
        exportPlaylist: gated(
            Boolean(local && local.type === 'playlist' && local.playlistId && port.local?.exportPlaylist),
            pending,
        ),
        // 兩個都只是開啟對話方塊，不隨來源動作停用。
        saveToFolia: gated(canSaveToFolia && Boolean(port.folia?.saveCollection), false),
        refreshFromOrigin: gated(canRefreshFromOrigin && Boolean(port.folia?.refreshFromOrigin), false),
        addToPlaylist: gated(branches.canAddNavidromeToPlaylist && Boolean(port.navidrome?.addToPlaylist), pending),
        createPlaylist: gated(branches.canAddNavidromeToPlaylist && Boolean(port.navidrome?.createPlaylist), pending),
        editEntity: gated(branches.isLocalEntityCollection && Boolean(port.local?.editEntity), false),
        // 本地資料夾（含「全部歌曲」）、專輯、歌單；歌手不在內。只打開對話方塊，與編輯實體一樣不隨來源動作停用。
        setCover: gated(supportsLocalCollectionCover(local) && Boolean(port.local?.editCover), false),
        organizeSongInfo: gated(branches.isLocalFolderCollection && Boolean(port.local?.organizeFolder), false),
        matchSong: gated(Boolean(port.local?.matchSong), false),
        dailyDate: gated(branches.isDailyRecommendationsCollection && state.hasResource, state.dailyDatePending),
    };
};

const NO_PORT: LibraryMutationPort = {};
const IDLE_STATE: CollectionMutationCapabilityState = {
    hasResource: false,
    pendingRemovalCount: 0,
    subscribing: false,
    sourceActionPending: false,
    dailyLimitReached: false,
    dailyDatePending: false,
};
const NO_BRANCHES = resolveCollectionMutationBranches({
    descriptor: null,
    resourceKind: null,
    canEditCollectionTracks: false,
    canSubscribeCollection: false,
    canDislikeCollectionSongs: false,
    isCloudDrive: false,
    dailyDate: '',
    port: NO_PORT,
});

/** 沒有開啟集合（或還沒有控制器）時的快照：什麼都不支援。 */
export const EMPTY_COLLECTION_MUTATION_SNAPSHOT: CollectionMutationSnapshot = {
    subscribed: null,
    subscribing: false,
    pendingEntryKeys: [],
    dailyLimitReached: false,
    sourceActionPending: false,
    dailyDate: '',
    dailyHistoryDates: [],
    dailyHistoryAvailable: false,
    dailyStyleAvailable: false,
    dailyStyleShown: false,
    dailyStyleGroups: [],
    dailyStyleGroupsFailed: false,
    dailyStyleSelection: null,
    renamedTo: null,
    availablePlaylists: [],
    branches: NO_BRANCHES,
    capabilities: resolveCollectionMutationCapabilities({ descriptor: null, branches: NO_BRANCHES, port: NO_PORT, state: IDLE_STATE }),
};
