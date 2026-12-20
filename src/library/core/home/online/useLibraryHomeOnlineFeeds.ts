import { useEffect, useSyncExternalStore } from 'react';
import type { HomeViewTab } from '../../../../types';
import type { MediaId } from '../../../../types/onlineMusic';
import type {
    LibraryHomeFeedOwner,
    LibraryHomeFeedResource,
    LibraryHomeFeedSnapshot,
    LibraryHomeResources,
} from '../homeModel.contract';

// src/library/core/home/online/useLibraryHomeOnlineFeeds.ts
// 線上首頁資料的繫結：把當前 provider / 賬戶設成兩份資源的歸屬，看著哪個頁籤就讓哪份資源讀一次，
// 並訂閱它們的快照。歸屬與讀取在同一個 effect 裡按順序做（先換歸屬、再 ensure），所以切 provider 之後
// 新 provider 的收藏專輯 / 電臺一定會讀——原先兩個 effect 的先後讓它永遠不讀。
// 這裡不在解除安裝時放掉歸屬：資源屬於首頁宿主，換 suite（舊 surface 解除安裝、新 surface 掛載）時新 surface 設的是
// 同一個歸屬、ensure 也不再讀；首頁真的離開時由宿主放掉（core/home/libraryHomeLifetime.service）。

export const useLibraryHomeFeed = <TData>(resource: LibraryHomeFeedResource<TData>): LibraryHomeFeedSnapshot<TData> => (
    useSyncExternalStore(resource.subscribe, resource.getSnapshot)
);

const ownerOf = (providerId: string, userId: MediaId | null | undefined, capable: boolean): LibraryHomeFeedOwner | null => (
    capable && userId !== null && userId !== undefined ? { providerId, userId } : null
);

type OnlineHomeFeedsAttachment = {
    tab: HomeViewTab;
    providerId: string;
    userId: MediaId | null | undefined;
    canUseAlbums: boolean;
    canUseRadio: boolean;
};

/**
 * 正在顯示的首頁 surface 認領兩份線上資料：先把歸屬設成當前 provider / 賬戶，再讓當前頁籤的那份讀一次。
 * 同一個歸屬、已經讀過時什麼都不做——換 suite 後新 surface 認領同一份資料不會再請求。
 */
export const attachOnlineHomeFeeds = (
    resources: Pick<LibraryHomeResources, 'favoriteAlbums' | 'radioFeed'>,
    { tab, providerId, userId, canUseAlbums, canUseRadio }: OnlineHomeFeedsAttachment,
): void => {
    resources.favoriteAlbums.setOwner(ownerOf(providerId, userId, canUseAlbums));
    resources.radioFeed.setOwner(ownerOf(providerId, userId, canUseRadio));
    if (tab === 'albums') void resources.favoriteAlbums.ensure();
    if (tab === 'radio') void resources.radioFeed.ensure();
};

export const useLibraryHomeOnlineFeeds = ({
    resources,
    tab,
    providerId,
    userId,
    canUseAlbums,
    canUseRadio,
}: {
    resources: Pick<LibraryHomeResources, 'favoriteAlbums' | 'radioFeed'>;
    tab: HomeViewTab;
    providerId: string;
    /** 當前 provider 的已登入賬戶（沒有賬戶時為 null：兩份資料都沒有歸屬）。 */
    userId: MediaId | null | undefined;
    canUseAlbums: boolean;
    canUseRadio: boolean;
}) => {
    const { favoriteAlbums, radioFeed } = resources;
    useEffect(() => {
        attachOnlineHomeFeeds({ favoriteAlbums, radioFeed }, { tab, providerId, userId, canUseAlbums, canUseRadio });
    }, [canUseAlbums, canUseRadio, favoriteAlbums, providerId, radioFeed, tab, userId]);

    return {
        favoriteAlbums: useLibraryHomeFeed(favoriteAlbums),
        radioFeed: useLibraryHomeFeed(radioFeed),
    };
};
