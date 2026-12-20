import type { SongResult, UnifiedSong } from '../../../../types';
import type {
    DailyStyleGroup,
    DailyStyleSelection,
    OmniCollection,
    OmniProviderId,
    ProviderCapabilities,
} from '../../../../types/onlineMusic';
import type {
    CollectionMutationBranches,
    CollectionMutationCapabilities,
    CollectionMutationController,
    CollectionMutationInputs,
    CollectionMutationSnapshot,
    LibraryEntryRef,
    LibraryMutationFailureReason,
    LibraryMutationResult,
} from './mutations.contract';
import { getPlaybackSongKey } from '../../../../utils/appPlaybackGuards';
import { buildDuplicateOccurrences, entryKeyAt, findEntryIndex } from '../collectionEntries';
import {
    isSerializedRemoval,
    foliaPlaylistEntryKeyOf,
    localSongIdOf,
    resolveCollectionMutationBranches,
    resolveCollectionMutationCapabilities,
    resolveEntryRemovalKind,
    type CollectionEntryRemovalKind,
} from './collectionMutationCapabilities';
import { getProviderCacheKey } from '../../../../services/onlineMusic/providerStorage';
import { isCloudDriveCollection } from '../collectionIdentity';
import { supportsLocalCollectionCover } from '../cover/localCollectionCover';
import { errorMessage } from '../../../../utils/errorText';
import {
    askCollectionSaved,
    collectionSaveKey,
    collectionSaveMark,
    collectionSaveReadIsCurrent,
    collectionSaveUnderWay,
    watchCollectionSaves,
} from './collectionSaves.service';

// src/library/core/collection/mutations/collectionMutations.service.ts
// 集合的變更動作層：刪條目、訂閱、改名、刪除集合、重掃、匯出、加入 / 新建 Navidrome 歌單、
// 編輯實體、整理、匹配、每日推薦換日期與風格推薦。規則搬自 GridView，歸屬從網格例項挪到「集合會話」上：
// - 一個集合會話一個控制器，宿主持有、renderer 訂閱；換 renderer 不丟進行中的狀態；
// - 上游確認之後才改資源（權威提交，立即以 urgent 通知），動畫只是 renderer 自己的事；
// - 同一條目 / 同一動作進行中再次提交返回 busy，只發一次請求；收藏（訂閱）例外：星星一按就變，請求在後臺發，
//   請求期間再按只改「要的」，請求跟著它走（core/collection/mutations/collectionSaves.service，按集合記，比控制器活得久）；
// - dispose 之後控制器的狀態凍結、不再通知；已發出的上游請求照常完成，確認後的刪除仍交給資源
//   （線上資源可能留在 LRU 裡，重進時被複用，必須與上游一致；已銷燬的資源沒有訂閱者，寫入無副作用）。

/** 控制器用到的 omni 子集；單測注入假的，應用裡由 collectionMutationDeps 裝配。 */
export type CollectionMutationOmni = {
    canEditCollectionTracks(collection: OmniCollection): boolean;
    canSubscribeCollection(collection: OmniCollection): boolean;
    canDislikeCollectionSongs(collection: OmniCollection): boolean;
    getSubscriptionStatus(collection: OmniCollection): Promise<boolean>;
    subscribe(collection: OmniCollection, subscribed: boolean): Promise<void>;
    likeSong(song: SongResult, liked: boolean): Promise<void>;
    updateCollectionTracks(collection: OmniCollection, operation: 'add' | 'del', tracks: SongResult[]): Promise<void>;
    dislikeSong(song: SongResult): Promise<{ replacement?: SongResult; limitReached?: boolean; removed?: boolean }>;
    getRecommendationHistoryDates(): Promise<string[]>;
    getRecommendationHistorySongs(date: string): Promise<SongResult[]>;
    getDailySongs(refresh?: boolean): Promise<SongResult[]>;
    /** 風格推薦（#938）的三樣；替身不給時沒有風格推薦。 */
    getDailyStyleGroups?(): Promise<DailyStyleGroup[]>;
    getDailyStyleSongs?(): Promise<{ songs: SongResult[]; selection: DailyStyleSelection | null }>;
    setDailyStyle?(selection: DailyStyleSelection): Promise<void>;
    /**
     * 平臺的能力（這裡只看每日推薦有沒有歷史日期 historyRecommendations、有沒有風格推薦 dailyStyleRecommendations）。
     * 單測的替身可以不給：那時歷史日期當作有，風格推薦當作沒有。
     */
    getProviderCapabilities?(providerId: OmniProviderId): Pick<ProviderCapabilities, 'historyRecommendations' | 'dailyStyleRecommendations'>;
    /** 賬號上的推薦偏好存過（說是哪個平臺）；替身不給時不聽。 */
    subscribeRecommendationPreferenceSaves?(listener: (providerId: OmniProviderId) => void): () => void;
};

/**
 * 每日推薦上次看的是哪一種（#938，core/collection/useDailyRecommendationModeStore）。資源按它載入，控制器按它定
 * 開始時是不是風格推薦；切換成功後寫回。styleSelection 是資源載入的風格推薦答覆說的風格。
 */
export type DailyRecommendationModePort = {
    read(): { prefersStyle: boolean; styleSelection: DailyStyleSelection | null };
    setPrefersStyle(prefersStyle: boolean): void;
    /** 控制器換成功的風格推薦是哪些風格（下一個控制器起步時用）。 */
    noteStyleSelection(selection: DailyStyleSelection | null): void;
    subscribe(listener: () => void): () => void;
};

export type CollectionMutationDeps = {
    omni: CollectionMutationOmni;
    /** 刪一條應用快取（線上歌單刪歌后作廢 `playlist_detail_${id}`）。 */
    removeCacheEntry: (key: string) => Promise<void>;
    /** 單測可以不給：那時每日推薦總是從預設推薦開始，也不記。 */
    dailyMode?: DailyRecommendationModePort;
};

export type CollectionMutationControllerOptions = CollectionMutationInputs & CollectionMutationDeps;

const OK: LibraryMutationResult = { ok: true };
const fail = (reason: LibraryMutationFailureReason, message?: string): LibraryMutationResult => (
    message === undefined ? { ok: false, reason } : { ok: false, reason, message }
);
const failed = (error: unknown) => fail('failed', errorMessage(error));

/** 資源當前曲目裡這個條目的原始下標（重複序號按 collectionEntries 的規則）；不在了返回 -1。 */
const resolveRawIndex = (tracks: readonly SongResult[], entryKey: string): number => (
    findEntryIndex(tracks, buildDuplicateOccurrences(tracks as SongResult[], null).occurrences, entryKey)
);
const entryKeyAtRawIndex = (tracks: readonly SongResult[], index: number): string | null => (
    entryKeyAt(tracks, buildDuplicateOccurrences(tracks as SongResult[], null).occurrences, index)
);

/** 跟隨的善後（刷新曲庫、重新整理賬戶、作廢快取）失敗不影響結果：上游已經改了。 */
const followUp = (label: string, run: () => Promise<void> | void) => {
    try {
        void Promise.resolve(run()).catch(error => console.warn(`[LibraryUi] ${label} failed:`, error));
    } catch (error) {
        console.warn(`[LibraryUi] ${label} failed:`, error);
    }
};

const sameShallow = <T extends object>(left: T, right: T) => {
    const keys = Object.keys(left) as Array<keyof T>;
    return keys.length === Object.keys(right).length && keys.every(key => Object.is(left[key], right[key]));
};
const sameList = (left: readonly unknown[], right: readonly unknown[]) => (
    left.length === right.length && left.every((value, index) => Object.is(value, right[index]))
);
const sameCapabilities = (left: CollectionMutationCapabilities, right: CollectionMutationCapabilities) => (
    (Object.keys(left) as Array<keyof CollectionMutationCapabilities>).every(key => sameShallow(left[key], right[key]))
);

export const createCollectionMutationController = (
    options: CollectionMutationControllerOptions,
): CollectionMutationController => {
    const { omni, removeCacheEntry, dailyMode } = options;
    let inputs: CollectionMutationInputs = {
        descriptor: options.descriptor,
        resource: options.resource,
        port: options.port,
        currentUserId: options.currentUserId,
    };
    let disposed = false;
    const listeners = new Set<() => void>();

    /** 平臺上一次確認（或答覆）的收藏狀態；星星顯示的是進行中的請求要的那個（collectionSaveUnderWay），沒有請求時是它。 */
    let subscribed: boolean | null = null;
    let subscriptionRequested = false;
    let historyRequested = false;
    let dailyHistoryDates: readonly string[] = [];
    let dailyDate = '';
    let dailyListVersion = 0;
    let dailyDatePending = false;
    let dailyStyleShown = false;
    let stopWatchingDailyMode: (() => void) | null = null;
    let stopWatchingPreferenceSaves: (() => void) | null = null;
    let dailyPreferenceRefreshPending = false;
    let stopWatchingDailyLoad: (() => void) | null = null;
    let dailyStyleGroupsPrefetched = false;
    let dailyStyleGroups: readonly DailyStyleGroup[] = [];
    let dailyStyleGroupsRequested = false;
    let dailyStyleGroupsFailed = false;
    let dailyStyleSelection: DailyStyleSelection | null = null;
    let dailyLimitReached = false;
    let sourceActionPending = false;
    /**
     * 改名成功之後、宿主的描述還沒跟上之前的新名字。描述本身不改（它可能是導航棧裡共用的物件）；
     * 宿主的描述一旦變了（重新整理帶回新名字，或者別處改了名），以宿主為準，這條記錄作廢。
     */
    let renamed: { from: string; to: string } | null = null;
    /** 進行中的刪除：條目鍵 → 去重範圍（同一首歌 / 整個集合）。 */
    const pendingRemovals = new Map<string, string>();

    const resolveBranches = (): CollectionMutationBranches => {
        const { descriptor, resource, port, currentUserId } = inputs;
        const online = descriptor.source === 'online' ? descriptor : null;
        return resolveCollectionMutationBranches({
            descriptor,
            resourceKind: resource?.kind ?? null,
            currentUserId,
            canEditCollectionTracks: online ? omni.canEditCollectionTracks(online) : false,
            canSubscribeCollection: online ? omni.canSubscribeCollection(online) : false,
            canDislikeCollectionSongs: online ? omni.canDislikeCollectionSongs(online) : false,
            isCloudDrive: isCloudDriveCollection(descriptor),
            dailyDate,
            dailyStyleShown,
            port,
        });
    };

    const currentRename = () => (renamed && inputs.descriptor.name === renamed.from ? renamed.to : null);

    /** 這個集合在收藏請求登記處的鍵（只有在線集合有）。 */
    const saveKey = () => (inputs.descriptor.source === 'online' ? collectionSaveKey(inputs.descriptor) : null);
    /** 每日推薦有沒有歷史日期可看：平臺說了才算；單測的替身不說時當作有（與原來一樣）。 */
    const historyAvailable = () => {
        const { descriptor } = inputs;
        if (descriptor.source !== 'online' || descriptor.type !== 'daily_recommendations') return false;
        const capabilities = omni.getProviderCapabilities?.(descriptor.providerId);
        return capabilities ? capabilities.historyRecommendations === true : true;
    };
    /** 每日推薦有沒有風格推薦：平臺說了、omni 也有這幾樣才算。 */
    const styleAvailable = () => {
        const { descriptor } = inputs;
        if (descriptor.source !== 'online' || descriptor.type !== 'daily_recommendations') return false;
        if (!omni.getDailyStyleSongs || !omni.setDailyStyle) return false;
        return omni.getProviderCapabilities?.(descriptor.providerId)?.dailyStyleRecommendations === true;
    };
    // 每日推薦的資源按上次看的那種載入（dailyRecommendationLoad.service），控制器從同一處起步。
    dailyStyleShown = Boolean(dailyMode?.read().prefersStyle) && styleAvailable();
    /** 正在看的風格：控制器自己換來的為準；開始時那份是資源載入的，風格記在 dailyMode 裡。 */
    const currentStyleSelection = () => (
        dailyStyleSelection ?? (dailyStyleShown ? dailyMode?.read().styleSelection ?? null : null)
    );

    const compute = (previous: CollectionMutationSnapshot | null): CollectionMutationSnapshot => {
        const branches = resolveBranches();
        const capabilities = resolveCollectionMutationCapabilities({
            descriptor: inputs.descriptor,
            branches,
            port: inputs.port,
            state: {
                hasResource: Boolean(inputs.resource),
                pendingRemovalCount: pendingRemovals.size,
                subscribing: false,
                sourceActionPending,
                dailyLimitReached,
                dailyDatePending,
            },
        });
        const pendingEntryKeys = [...pendingRemovals.keys()];
        const availablePlaylists = inputs.port.navidrome?.availablePlaylists ?? [];
        // 沒變的部分沿用舊引用：renderer 可以按引用比較，宿主每次渲染 update 也不會白通知。
        const key = saveKey();
        const wanted = key ? collectionSaveUnderWay(key) : undefined;
        return {
            subscribed: wanted ?? subscribed,
            subscribing: wanted !== undefined,
            pendingEntryKeys: previous && sameList(previous.pendingEntryKeys, pendingEntryKeys) ? previous.pendingEntryKeys : pendingEntryKeys,
            dailyLimitReached,
            sourceActionPending,
            dailyDate,
            dailyHistoryDates,
            dailyHistoryAvailable: historyAvailable(),
            dailyStyleAvailable: styleAvailable(),
            dailyStyleShown,
            dailyStyleGroups,
            dailyStyleGroupsFailed,
            dailyStyleSelection: currentStyleSelection(),
            renamedTo: currentRename(),
            availablePlaylists: previous && sameList(previous.availablePlaylists, availablePlaylists) ? previous.availablePlaylists : availablePlaylists,
            branches: previous && sameShallow(previous.branches, branches) ? previous.branches : branches,
            capabilities: previous && sameCapabilities(previous.capabilities, capabilities) ? previous.capabilities : capabilities,
        };
    };

    let snapshot = compute(null);

    // 重算快照，有變化才通知。dispose 之後什麼都不做：快照停在銷燬那一刻。
    const emit = () => {
        if (disposed) return;
        const next = compute(snapshot);
        if (sameShallow(snapshot, next)) return;
        snapshot = next;
        listeners.forEach(listener => listener());
    };

    const clearDailyPreferenceRefresh = () => {
        dailyPreferenceRefreshPending = false;
        stopWatchingDailyLoad?.();
        stopWatchingDailyLoad = null;
    };

    // 切換以最終顯示的日期和模式為準，資源自己發出的載入也要等這一輪結束。
    const refreshDailyAfterPreferenceSave = () => {
        if (!dailyPreferenceRefreshPending || dailyDatePending) return;
        const { resource } = inputs;
        if (dailyDate || dailyStyleShown || !resource) {
            clearDailyPreferenceRefresh();
            return;
        }
        if (resource.getSnapshot().status === 'loading') {
            stopWatchingDailyLoad ??= resource.subscribe(() => {
                if (resource.getSnapshot().status !== 'loading') queueMicrotask(refreshDailyAfterPreferenceSave);
            });
            return;
        }
        clearDailyPreferenceRefresh();
        void setDailyDate('', { afresh: true }).then(result => {
            if (!result.ok) console.warn('[LibraryUi] Daily recommendations were not read again after preferences changed:', result.reason);
        });
    };

    // 訂閱狀態與歷史日期都是「有人看才需要」：第一個訂閱者到來（或能力後來才出現）時各取一次。
    const prefetch = () => {
        if (disposed || listeners.size === 0) return;
        const { descriptor } = inputs;
        if (!subscriptionRequested && snapshot.capabilities.subscribe.supported && descriptor.source === 'online') {
            subscriptionRequested = true;
            // An answer is left aside when a request to save or take out is under way, or has ended
            // since the asking began: it may be of before the change.
            const key = collectionSaveKey(descriptor);
            const mark = collectionSaveMark(key);
            omni.getSubscriptionStatus(descriptor)
                .then(status => {
                    if (disposed || !collectionSaveReadIsCurrent(key, mark) || typeof status !== 'boolean') return;
                    subscribed = status;
                    emit();
                })
                .catch(error => console.warn('[LibraryUi] Failed to fetch collection subscription status:', error));
        }
        // 開始時就是風格推薦：選中的風格要分組才寫得出名字；資源載入完記下的風格到了也要通知。
        // 自動只取一次；沒取到之後由選擇器（開啟、重試）再取，宿主每次 update 不跟著重發。
        if (dailyStyleShown && !dailyStyleGroupsPrefetched) {
            dailyStyleGroupsPrefetched = true;
            loadDailyStyleGroups();
        }
        if (!stopWatchingDailyMode && dailyMode && styleAvailable()) stopWatchingDailyMode = dailyMode.subscribe(emit);
        // 賬號上的推薦偏好存過：這個平臺今天的每日推薦可能換了。
        if (!stopWatchingPreferenceSaves && snapshot.branches.isDailyRecommendationsCollection && omni.subscribeRecommendationPreferenceSaves) {
            stopWatchingPreferenceSaves = omni.subscribeRecommendationPreferenceSaves(providerId => {
                const current = inputs.descriptor;
                if (disposed || current.source !== 'online' || current.type !== 'daily_recommendations' || current.providerId !== providerId) return;
                dailyPreferenceRefreshPending = true;
                refreshDailyAfterPreferenceSave();
            });
        }
        if (!historyRequested && snapshot.branches.isDailyRecommendationsCollection && historyAvailable()) {
            historyRequested = true;
            omni.getRecommendationHistoryDates()
                .then(dates => {
                    if (disposed) return;
                    dailyHistoryDates = dates || [];
                    emit();
                })
                .catch(error => console.error('[LibraryUi] Failed to load daily recommendation history dates:', error));
        }
    };

    /** 執行時重新判定：快照可能還沒跟上最新的輸入。 */
    const currentCapabilities = () => compute(null).capabilities;

    // ---- 刪條目 ----

    const removeDaily = async (entry: LibraryEntryRef): Promise<LibraryMutationResult> => {
        const listVersion = dailyListVersion;
        const originalResource = inputs.resource;
        const originalUser = inputs.currentUserId;
        const result = await omni.dislikeSong(entry.track);
        if (result?.replacement) {
            const resource = inputs.resource;
            const tracks = resource?.getSnapshot().tracks ?? [];
            const index = resolveRawIndex(tracks, entry.entryKey);
            if (!resource || index < 0) return fail('stale');
            return resource.replaceTrackAt(index, getPlaybackSongKey(entry.track), result.replacement) ? OK : fail('stale');
        }
        if (result?.limitReached) {
            dailyLimitReached = true;
            return fail('limit-reached');
        }
        // 寫進黑名單但沒有替換曲：把這一行從當天的列表去掉。
        if (result?.removed) {
            if (listVersion !== dailyListVersion || inputs.resource !== originalResource || inputs.currentUserId !== originalUser) return fail('stale');
            const resource = inputs.resource;
            const tracks = resource?.getSnapshot().tracks ?? [];
            const index = resolveRawIndex(tracks, entry.entryKey);
            if (!resource || index < 0) return fail('stale');
            return resource.removeAt(index, getPlaybackSongKey(entry.track)) ? OK : fail('stale');
        }
        return fail('failed');
    };

    type RemovePlaylistSongs<T> = (playlistId: string, items: T[]) => Promise<void> | void;

    const removeLocal = async (
        entries: readonly LibraryEntryRef[],
        playlistId: string,
        removePlaylistSongs: RemovePlaylistSongs<string>,
    ): Promise<LibraryMutationResult> => {
        const entryKeys = entries.map(entry => foliaPlaylistEntryKeyOf(entry.track));
        await removePlaylistSongs(playlistId, entryKeys);
        // 歌單按條目 key 刪（一張歌單裡同一個 key 只有一條），資源也刪掉同 key 的條目。
        // 本地集合的資源會隨曲庫重新整理換新，所以提交給此刻的那一個。
        const removed = new Set(entryKeys);
        try {
            await inputs.resource?.removeTracks(track => removed.has(foliaPlaylistEntryKeyOf(track)));
        } catch (error) {
            console.warn('[LibraryUi] Failed to commit local playlist removal:', error);
        }
        followUp('Refreshing local library', () => inputs.port.local?.refresh?.());
        return OK;
    };

    const removeNavidrome = async (
        entry: LibraryEntryRef,
        playlistId: string,
        rawIndex: number,
        removePlaylistSongs: RemovePlaylistSongs<number>,
    ): Promise<LibraryMutationResult> => {
        await removePlaylistSongs(playlistId, [rawIndex]);
        // 請求期間列表可能變了（重新載入、別的編輯）：那個下標處已經不是這個條目就不動資源。
        const resource = inputs.resource;
        const tracks = resource?.getSnapshot().tracks ?? [];
        if (!resource || entryKeyAtRawIndex(tracks, rawIndex) !== entry.entryKey) return fail('stale');
        return resource.removeAt(rawIndex, getPlaybackSongKey(entry.track)) ? OK : fail('stale');
    };

    const removeOnline = async (entry: LibraryEntryRef): Promise<LibraryMutationResult> => {
        const { descriptor } = inputs;
        if (descriptor.source !== 'online') return fail('unsupported');
        if (descriptor.isLiked === true) {
            await omni.likeSong(entry.track, false);
        } else {
            await omni.updateCollectionTracks(descriptor, 'del', [entry.track]);
        }
        // 上游按歌刪，資源也刪掉這首的全部條目，並記墓碑、作廢曲目快取（之後到達的分頁不會帶回來）。
        // 集合給每一行起了名字時（collectionRowId，YouTube Music 的歌單），上游只刪了這一行：這首歌的別的行留著。
        const playbackKey = getPlaybackSongKey(entry.track);
        const rowId = (entry.track as UnifiedSong).collectionRowId;
        try {
            await inputs.resource?.removeTracks(track => getPlaybackSongKey(track) === playbackKey
                && (rowId === undefined || (track as UnifiedSong).collectionRowId === rowId));
        } catch (error) {
            console.warn('[LibraryUi] Failed to invalidate collection tracks cache:', error);
        }
        try {
            await removeCacheEntry(getProviderCacheKey(descriptor.providerId, `playlist_detail_${descriptor.id}`));
        } catch (error) {
            console.warn('[LibraryUi] Failed to remove playlist detail cache:', error);
        }
        followUp('Refreshing collections after removal', () => inputs.port.onCollectionMutated?.());
        return OK;
    };

    // 同一首歌（線上 / 本地按歌刪）或整個集合（序列的刪除）作為去重範圍。
    const removalScope = (kind: CollectionEntryRemovalKind, entry: LibraryEntryRef) => {
        if (isSerializedRemoval(kind)) return 'collection';
        return kind === 'local-playlist'
            ? `folia:${foliaPlaylistEntryKeyOf(entry.track)}`
            : `song:${getPlaybackSongKey(entry.track)}`;
    };

    const removeEntry = async (entry: LibraryEntryRef): Promise<LibraryMutationResult> => {
        if (disposed) return fail('stale');
        const { descriptor, port } = inputs;
        const kind = resolveEntryRemovalKind(resolveBranches(), port);
        if (!kind) return fail('unsupported');
        // 與 GridView 一致：次數用完時先告訴使用者，不再發請求。
        if (kind === 'daily-dislike' && dailyLimitReached) return fail('limit-reached');
        const scope = removalScope(kind, entry);
        if (pendingRemovals.has(entry.entryKey) || [...pendingRemovals.values()].includes(scope)) return fail('busy');
        if (isSerializedRemoval(kind) && pendingRemovals.size > 0) return fail('busy');

        let run: () => Promise<LibraryMutationResult>;
        const removeLocalSongs = port.local?.removePlaylistSongs;
        const removeNavidromeSongs = port.navidrome?.removePlaylistSongs;
        if (kind === 'daily-dislike') {
            run = () => removeDaily(entry);
        } else if (kind === 'local-playlist' && descriptor.source === 'local' && descriptor.playlistId && removeLocalSongs) {
            const playlistId = descriptor.playlistId;
            run = () => removeLocal([entry], playlistId, removeLocalSongs);
        } else if (kind === 'navidrome-playlist' && removeNavidromeSongs) {
            // 發請求前先在資源當前的曲目裡解出原始下標：不用介面上的顯示下標。
            const rawIndex = resolveRawIndex(inputs.resource?.getSnapshot().tracks ?? [], entry.entryKey);
            if (rawIndex < 0) return fail('stale');
            const playlistId = String(descriptor.id);
            run = () => removeNavidrome(entry, playlistId, rawIndex, removeNavidromeSongs);
        } else if (kind === 'online-playlist') {
            run = () => removeOnline(entry);
        } else {
            return fail('unsupported');
        }

        pendingRemovals.set(entry.entryKey, scope);
        emit();
        try {
            return await run();
        } catch (error) {
            console.error('[LibraryUi] Failed to remove collection entry:', error);
            return failed(error);
        } finally {
            pendingRemovals.delete(entry.entryKey);
            emit();
        }
    };

    // 一次移除好幾條（Bravais 刪除模式退出時把草稿一起寫入）：只有 Folia 歌單支援，一次寫、一次重新整理。
    // 任何一條正在刪、或這幾條裡有重複的，整批返回 busy，什麼都不寫。
    const removeEntries = async (entries: readonly LibraryEntryRef[]): Promise<LibraryMutationResult> => {
        if (disposed) return fail('stale');
        if (entries.length === 0) return OK;
        const { descriptor, port } = inputs;
        const kind = resolveEntryRemovalKind(resolveBranches(), port);
        const removeLocalSongs = port.local?.removePlaylistSongs;
        if (kind !== 'local-playlist' || descriptor.source !== 'local' || !descriptor.playlistId || !removeLocalSongs) return fail('unsupported');
        const scopes = entries.map(entry => removalScope(kind, entry));
        const pendingScopes = new Set(pendingRemovals.values());
        if (new Set(scopes).size !== scopes.length
            || entries.some((entry, index) => pendingRemovals.has(entry.entryKey) || pendingScopes.has(scopes[index]))) {
            return fail('busy');
        }
        const playlistId = descriptor.playlistId;
        entries.forEach((entry, index) => pendingRemovals.set(entry.entryKey, scopes[index]));
        emit();
        try {
            return await removeLocal(entries, playlistId, removeLocalSongs);
        } catch (error) {
            console.error('[LibraryUi] Failed to remove collection entries:', error);
            return failed(error);
        } finally {
            entries.forEach(entry => pendingRemovals.delete(entry.entryKey));
            emit();
        }
    };

    // ---- 訂閱 ----

    // 星星顯示的狀態立即翻過來；請求在後臺發（collectionSaves），請求期間再按只改「要的」。發起的那一次在平臺
    // 停在要的狀態（或拒絕）時才有結果：拒絕時星星迴到平臺上的樣子，返回 failed，由 renderer 說一句。
    const toggleSubscribe = async (): Promise<LibraryMutationResult> => {
        if (disposed) return fail('stale');
        const { descriptor } = inputs;
        if (!currentCapabilities().subscribe.supported || descriptor.source !== 'online') return fail('unsupported');
        const key = collectionSaveKey(descriptor);
        const isAlbum = resolveBranches().isOnlineAlbum;
        // 狀態還不知道時按「未訂閱」處理（與 GridView 的 !null 一致）。
        const wanted = !(collectionSaveUnderWay(key) ?? subscribed);
        const outcome = askCollectionSaved(key, wanted, {
            send: next => omni.subscribe(descriptor, next),
            onChanged: (saved) => {
                // 控制器可能已經隨集合會話放掉了：跟隨的善後照常做（上游已經改了），自己的狀態不再動。
                if (!disposed) subscribed = saved;
                const port = inputs.port;
                port.onCollectionSaved?.(descriptor, saved);
                if (isAlbum) followUp('Notifying favorite albums', () => port.notifyFavoriteAlbumsChanged?.());
                followUp('Refreshing collections after subscription', () => port.onCollectionMutated?.());
            },
        });
        emit();
        const ended = await outcome;
        return ended.failed ? fail('failed') : OK;
    };
    // 任何一頁發起的收藏請求結束時，平臺停在的狀態就是這個集合此刻的狀態。
    const stopWatchingSaves = watchCollectionSaves((key, saved) => {
        if (disposed || key !== saveKey()) return;
        subscribed = saved;
        emit();
    });

    // ---- 來源動作 ----

    /**
     * 共用一個 pending 標記（與 GridView 的 isSourceActionPending 一致：進行中時這些按鈕都不可點），
     * 進行中再次提交任何一個都返回 busy。只打開對話方塊的動作不佔這個標記。
     */
    const runSourceAction = async (
        capability: keyof CollectionMutationCapabilities,
        run: () => Promise<void> | void,
        { exclusive = true }: { exclusive?: boolean } = {},
    ): Promise<LibraryMutationResult> => {
        if (disposed) return fail('stale');
        if (!currentCapabilities()[capability].supported) return fail('unsupported');
        if (!exclusive) {
            try {
                await run();
                return OK;
            } catch (error) {
                console.error(`[LibraryUi] Collection action ${capability} failed:`, error);
                return failed(error);
            }
        }
        if (sourceActionPending) return fail('busy');
        sourceActionPending = true;
        emit();
        try {
            await run();
            return OK;
        } catch (error) {
            console.error(`[LibraryUi] Collection action ${capability} failed:`, error);
            return failed(error);
        } finally {
            sourceActionPending = false;
            emit();
        }
    };

    const rename = async (name: string): Promise<LibraryMutationResult> => {
        if (disposed) return fail('stale');
        const { descriptor, port } = inputs;
        if (!currentCapabilities().rename.supported) return fail('unsupported');
        const nextName = name.trim();
        // 與當前顯示的名字比：剛改過名、宿主還沒跟上時，改回原名不是空操作。
        if (!nextName || nextName === (currentRename() ?? descriptor.name)) return OK;
        return runSourceAction('rename', async () => {
            if (descriptor.source === 'local' && descriptor.playlistId) {
                await port.local?.renamePlaylist?.(descriptor.playlistId, nextName);
            } else if (descriptor.source === 'navidrome') {
                await port.navidrome?.renamePlaylist?.(String(descriptor.id), nextName);
            } else {
                return;
            }
            // 按此刻宿主的描述記：請求期間宿主已經帶回新名字的話就不用再記。
            const hostName = inputs.descriptor.name;
            renamed = hostName === nextName ? null : { from: hostName, to: nextName };
        });
    };

    const deleteCollection = () => {
        const { descriptor, port } = inputs;
        const branches = resolveBranches();
        return runSourceAction('deleteCollection', () => {
            if (branches.isLocalFolderCollection && descriptor.source === 'local') {
                return port.local?.deleteFolder?.(descriptor);
            }
            if (branches.isLocalPlaylistCollection && descriptor.source === 'local' && descriptor.playlistId) {
                return port.local?.deletePlaylist?.(descriptor.playlistId);
            }
            if (branches.isNavidromePlaylistCollection) {
                return port.navidrome?.deletePlaylist?.(String(descriptor.id));
            }
        });
    };

    const setDailyDate = async (date: string, { afresh = false }: { afresh?: boolean } = {}): Promise<LibraryMutationResult> => {
        if (disposed) return fail('stale');
        const resource = inputs.resource;
        if (!currentCapabilities().dailyDate.supported || !resource) return fail('unsupported');
        // 歷史日期只給有這個功能的平臺；今天（'' ）的重新整理誰都有。
        if (date && !historyAvailable()) return fail('unsupported');
        if (dailyDatePending) return fail('busy');
        dailyDatePending = true;
        emit();
        try {
            // 整表替換交給資源（載入中狀態、作廢晚到結果都在那裡）；失敗時保持原樣，日期也不切。
            const replaced = await resource.replaceAll(() => (
                date ? omni.getRecommendationHistorySongs(date) : omni.getDailySongs(afresh)
            ));
            if (!replaced) return fail('failed');
            dailyListVersion += 1;
            dailyDate = date;
            dailyStyleShown = false;
            if (date) clearDailyPreferenceRefresh();
            dailyMode?.setPrefersStyle(false);
            return OK;
        } finally {
            dailyDatePending = false;
            emit();
            refreshDailyAfterPreferenceSave();
        }
    };

    // ---- 風格推薦（#938） ----

    /**
     * 風格分組取到一次就不再取，不擋著換歌。沒取到（失敗或一組都沒有）時記成失敗，選擇器據此給重試，
     * 再調一次就再取。
     */
    const loadDailyStyleGroups = () => {
        if (disposed || dailyStyleGroupsRequested || !omni.getDailyStyleGroups || !styleAvailable()) return;
        dailyStyleGroupsRequested = true;
        if (dailyStyleGroupsFailed) {
            dailyStyleGroupsFailed = false;
            emit();
        }
        omni.getDailyStyleGroups()
            .then(groups => {
                if (disposed) return;
                dailyStyleGroups = groups || [];
                if (dailyStyleGroups.length === 0) {
                    dailyStyleGroupsRequested = false;
                    dailyStyleGroupsFailed = true;
                    console.warn('[LibraryUi] Daily style groups came back empty');
                }
                emit();
            })
            .catch(error => {
                if (disposed) return;
                dailyStyleGroupsRequested = false;
                dailyStyleGroupsFailed = true;
                console.warn('[LibraryUi] Failed to load daily style groups:', error);
                emit();
            });
    };

    /**
     * 換成風格推薦的歌；saving 是要先存到賬號上的新風格，存失敗時什麼都不換。選中的風格只在歌換成功之後才改：
     * 存成功、取歌失敗時介面仍是原來的風格和歌，同一組風格可以再確認一次重試。
     */
    const replaceWithDailyStyle = async (saving?: DailyStyleSelection): Promise<LibraryMutationResult> => {
        if (disposed) return fail('stale');
        const resource = inputs.resource;
        if (!currentCapabilities().dailyDate.supported || !resource || !styleAvailable()) return fail('unsupported');
        if (dailyDatePending) return fail('busy');
        dailyDatePending = true;
        emit();
        loadDailyStyleGroups();
        try {
            if (saving) {
                try {
                    await omni.setDailyStyle?.(saving);
                } catch (error) {
                    console.warn('[LibraryUi] Failed to save the daily style:', error);
                    return failed(error);
                }
            }
            const answer: { selection: DailyStyleSelection | null } = { selection: null };
            const replaced = await resource.replaceAll(async () => {
                const result = await omni.getDailyStyleSongs?.();
                answer.selection = result?.selection ?? null;
                return result?.songs ?? [];
            });
            if (!replaced) return fail('failed');
            dailyListVersion += 1;
            dailyDate = '';
            dailyStyleShown = true;
            clearDailyPreferenceRefresh();
            dailyMode?.setPrefersStyle(true);
            const shownFor = answer.selection ?? saving;
            dailyStyleSelection = shownFor ? { groupId: shownFor.groupId, tagIds: [...shownFor.tagIds] } : null;
            dailyMode?.noteStyleSelection(dailyStyleSelection);
            return OK;
        } finally {
            dailyDatePending = false;
            emit();
            refreshDailyAfterPreferenceSave();
        }
    };

    const showDailyStyle = () => replaceWithDailyStyle();

    const setDailyStyle = (selection: DailyStyleSelection): Promise<LibraryMutationResult> => {
        if (!selection.groupId || selection.tagIds.length === 0) return Promise.resolve(fail('unsupported'));
        return replaceWithDailyStyle(selection);
    };

    return {
        getSnapshot: () => snapshot,
        subscribe: (listener) => {
            if (disposed) return () => {};
            listeners.add(listener);
            prefetch();
            return () => {
                listeners.delete(listener);
            };
        },
        update: (next) => {
            if (disposed) return;
            const previous = inputs;
            inputs = { ...inputs, ...next };
            if (
                previous.resource !== inputs.resource
                || String(previous.currentUserId ?? '') !== String(inputs.currentUserId ?? '')
                || (previous.descriptor.source === 'online' ? previous.descriptor.providerId : null)
                    !== (inputs.descriptor.source === 'online' ? inputs.descriptor.providerId : null)
            ) clearDailyPreferenceRefresh();
            // 宿主的描述換了名字：記錄作廢（之後即使又變回舊名，也不再拿出來）。
            if (renamed && inputs.descriptor.name !== renamed.from) renamed = null;
            emit();
            prefetch();
        },
        removeEntry,
        removeEntries,
        toggleSubscribe,
        rename,
        deleteCollection,
        resyncFolder: () => {
            const { descriptor, port } = inputs;
            return runSourceAction('resyncFolder', () => (
                descriptor.source === 'local' ? port.local?.resyncFolder?.(descriptor) : undefined
            ));
        },
        resyncAllFolders: () => runSourceAction('resyncAllFolders', () => inputs.port.local?.resyncAllFolders?.()),
        reorderPlaylist: () => {
            const { descriptor, port } = inputs;
            return runSourceAction('reorderPlaylist', () => {
                if (descriptor.source === 'local' && descriptor.playlistId) {
                    port.local?.reorderPlaylist?.(descriptor.playlistId);
                }
            }, { exclusive: false });
        },
        exportPlaylist: () => {
            const { descriptor, port } = inputs;
            return runSourceAction('exportPlaylist', () => (
                descriptor.source === 'local' && descriptor.playlistId
                    ? port.local?.exportPlaylist?.(descriptor.playlistId)
                    : undefined
            ));
        },
        saveToFolia: () => {
            const { descriptor, port } = inputs;
            return runSourceAction('saveToFolia', () => {
                if (descriptor.source !== 'local') port.folia?.saveCollection?.(descriptor);
            }, { exclusive: false });
        },
        refreshFromOrigin: () => {
            const { descriptor, port } = inputs;
            return runSourceAction('refreshFromOrigin', () => {
                if (descriptor.source === 'local' && descriptor.playlistId) {
                    port.folia?.refreshFromOrigin?.(descriptor.playlistId);
                }
            }, { exclusive: false });
        },
        addToPlaylist: (playlistId, tracks) => runSourceAction(
            'addToPlaylist',
            () => inputs.port.navidrome?.addToPlaylist?.(playlistId, tracks),
        ),
        createPlaylist: (name, tracks) => runSourceAction(
            'createPlaylist',
            () => inputs.port.navidrome?.createPlaylist?.(name, tracks),
        ),
        editEntity: () => {
            const { descriptor, port } = inputs;
            return runSourceAction('editEntity', () => (
                descriptor.source === 'local' && descriptor.entityId
                    ? port.local?.editEntity?.(String(descriptor.entityId))
                    : undefined
            ), { exclusive: false });
        },
        setCover: () => {
            const { descriptor, port } = inputs;
            return runSourceAction('setCover', () => (
                descriptor.source === 'local' && supportsLocalCollectionCover(descriptor)
                    ? port.local?.editCover?.(descriptor)
                    : undefined
            ), { exclusive: false });
        },
        organizeSongInfo: () => {
            const { descriptor, port } = inputs;
            return runSourceAction('organizeSongInfo', () => (
                descriptor.source === 'local' ? port.local?.organizeFolder?.(descriptor) : undefined
            ), { exclusive: false });
        },
        matchSong: async (track) => {
            const songId = localSongIdOf(track);
            if (!songId) return fail('unsupported');
            return runSourceAction('matchSong', () => inputs.port.local?.matchSong?.(songId), { exclusive: false });
        },
        setDailyDate,
        showDailyStyle,
        setDailyStyle,
        loadDailyStyleGroups,
        dispose: () => {
            disposed = true;
            clearDailyPreferenceRefresh();
            stopWatchingSaves();
            stopWatchingDailyMode?.();
            stopWatchingDailyMode = null;
            stopWatchingPreferenceSaves?.();
            stopWatchingPreferenceSaves = null;
            listeners.clear();
        },
    };
};
