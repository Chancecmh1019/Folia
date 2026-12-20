import type { SongResult } from '../../../../types';
import type { MediaId, ProviderCollection, ProviderPage } from '../../../../types/onlineMusic';
import type {
    LibraryHomeFeedOwner,
    LibraryHomeFeedResource,
    LibraryHomeFeedSnapshot,
    LibraryHomeRadioFeed,
} from '../homeModel.contract';

// src/library/core/home/online/onlineHomeFeeds.service.ts
// 線上首頁的兩份資料：收藏專輯（翻完所有頁）與電臺 feed（私人 FM、每日推薦、推薦歌單）。原先是 Grid3D 裡的
// 元件狀態，載入 effect 排在「切 provider 清空」的 effect 前面，切 provider 後新 provider 的列表一直不載入；
// 晚到的應答也沒有歸屬檢查。這裡每份資料是一個資源：歸屬（provider + 賬戶）由呼叫方顯式設定，
// 每次讀取領一個 generation，換歸屬 / 重新讀取讓舊讀取作廢，晚到的結果直接丟掉。
// 上游呼叫經注入的 deps（預設裝配在 onlineHomeFeedDeps，單測不經過它）。

/** 收藏專輯每頁取多少（與原 Grid3D 相同）。 */
export const FAVORITE_ALBUMS_PAGE_SIZE = 50;
/** 電臺頁籤的推薦歌單數（與原 Grid3D 相同）。 */
export const HOME_FEED_RECOMMENDATION_LIMIT = 35;

export type OnlineHomeFeedDeps = {
    getUserAlbums(userId: MediaId, page: { limit: number; offset: number }): Promise<ProviderPage<ProviderCollection>>;
    getHomeFeed(limit: number): Promise<{
        personalFm: SongResult[];
        dailySongs: SongResult[];
        recommendedCollections: ProviderCollection[];
        partial?: true;
    }>;
    songCoverUrl(song: SongResult | undefined, providerId: string): string | undefined;
    supportsDailySongs?(providerId: string): boolean;
};

const sameOwner = (a: LibraryHomeFeedOwner | null, b: LibraryHomeFeedOwner | null) => (
    a === b || (Boolean(a) && Boolean(b) && a!.providerId === b!.providerId && String(a!.userId) === String(b!.userId))
);

// omni 在 provider 切換後會以 AbortError 拒絕舊 provider 的應答；那是預期的作廢，不當錯誤記。
const isAbortError = (error: unknown) => (
    typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError'
);

/**
 * 通用的首頁資料資源。`load` 收到歸屬與 `isCurrent`（這次讀取是否仍有效，分頁讀取可以據此提前停下）。
 * 失敗時保留已有資料、狀態記為 error；ensure 只在這個歸屬下還沒成功讀過時才讀。
 * isComplete 判為不完整的結果照常顯示，但不算「讀過」，下次 ensure 再讀一遍。
 */
export const createHomeFeedResource = <TData>({
    label,
    empty,
    load,
    isComplete,
}: {
    label: string;
    empty: TData;
    load: (owner: LibraryHomeFeedOwner, isCurrent: () => boolean) => Promise<TData>;
    isComplete?: (data: TData) => boolean;
}): LibraryHomeFeedResource<TData> => {
    let snapshot: LibraryHomeFeedSnapshot<TData> = { owner: null, status: 'idle', loaded: false, data: empty };
    let generation = 0;
    const listeners = new Set<() => void>();

    const commit = (next: LibraryHomeFeedSnapshot<TData>) => {
        snapshot = next;
        listeners.forEach(listener => listener());
    };

    const run = async () => {
        const owner = snapshot.owner;
        if (!owner) return;
        const ticket = ++generation;
        const isCurrent = () => ticket === generation;
        commit({ ...snapshot, status: 'loading' });
        try {
            const data = await load(owner, isCurrent);
            if (!isCurrent()) return;
            commit({ owner, status: 'ready', loaded: isComplete ? isComplete(data) : true, data });
        } catch (error) {
            if (!isCurrent()) return;
            if (!isAbortError(error)) console.error(`[LibraryHome] Failed to load ${label}`, error);
            commit({ ...snapshot, status: 'error' });
        }
    };

    return {
        getSnapshot: () => snapshot,
        subscribe: (listener) => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        setOwner: (owner) => {
            if (sameOwner(owner, snapshot.owner)) return;
            generation += 1;
            commit({ owner: owner ? { ...owner } : null, status: 'idle', loaded: false, data: empty });
        },
        ensure: () => {
            if (!snapshot.owner || snapshot.loaded || snapshot.status === 'loading') return Promise.resolve();
            return run();
        },
        reload: () => run(),
    };
};

/**
 * 按頁讀完一個賬戶的收藏專輯（上游順序）。上游說沒有更多、或下一頁的 offset 不再前進時停；
 * 讀取作廢（換了歸屬）時不再請求後面的頁。
 */
export const loadAllFavoriteAlbums = async (
    deps: Pick<OnlineHomeFeedDeps, 'getUserAlbums'>,
    userId: MediaId,
    isCurrent: () => boolean = () => true,
    pageSize = FAVORITE_ALBUMS_PAGE_SIZE,
): Promise<ProviderCollection[]> => {
    const albums: ProviderCollection[] = [];
    let offset = 0;
    let hasMore = true;
    while (hasMore && isCurrent()) {
        const page = await deps.getUserAlbums(userId, { limit: pageSize, offset });
        albums.push(...page.items);
        hasMore = page.hasMore && page.nextOffset > offset;
        offset = page.nextOffset;
    }
    return albums;
};

/** 收藏專輯資源。 */
export const createFavoriteAlbumsFeed = (
    deps: Pick<OnlineHomeFeedDeps, 'getUserAlbums'>,
): LibraryHomeFeedResource<ProviderCollection[]> => createHomeFeedResource<ProviderCollection[]>({
    label: 'favorite albums',
    empty: [],
    load: (owner, isCurrent) => loadAllFavoriteAlbums(deps, owner.userId, isCurrent),
});

/** 電臺 feed 資源：私人 FM 與每日推薦只取封面與數量（卡片由 core/home/homeCards 組裝）。 */
export const createRadioFeed = (
    deps: Pick<OnlineHomeFeedDeps, 'getHomeFeed' | 'songCoverUrl' | 'supportsDailySongs'>,
): LibraryHomeFeedResource<LibraryHomeRadioFeed | null> => createHomeFeedResource<LibraryHomeRadioFeed | null>({
    label: 'radio feed',
    empty: null,
    load: async (owner) => {
        const { personalFm, dailySongs, recommendedCollections, partial } = await deps.getHomeFeed(HOME_FEED_RECOMMENDATION_LIMIT);
        return {
            ...(partial ? { partial } : {}),
            personalFmCoverUrl: deps.songCoverUrl(personalFm[0], owner.providerId),
            hasPersonalFm: personalFm.length > 0,
            dailyCoverUrl: deps.songCoverUrl(dailySongs[0], owner.providerId) || '',
            dailyCount: dailySongs.length,
            supportsDailySongs: deps.supportsDailySongs?.(owner.providerId) ?? true,
            recommended: recommendedCollections,
        };
    },
    // 有一塊沒讀到時照常顯示讀到的部分，但下次進電臺頁再讀一遍（以前整份失敗，下次進來也會重讀）。
    isComplete: feed => !feed?.partial,
});
