import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { LibraryHomeCard, LibraryHomeResources } from '../homeModel.contract';
import { buildOnlineAlbumCards, buildOnlinePlaylistCards, buildOnlineRadioCards } from '../homeCards';
import {
    isOnlineHomeTab,
    onlineHomeTitleKey,
    resolveOnlineHomeLoading,
    resolveOnlineTabUnavailableReason,
    translateHomeMessage,
} from '../homeSources';
import { useLibraryHomeOnlineFeeds } from './useLibraryHomeOnlineFeeds';
import type { LibraryHomeSources } from '../useLibraryHomeSources';

// src/library/core/home/online/useLibraryHomeOnline.ts
// 線上頁籤的列表：賬戶歌單 / 收藏專輯 / 電臺三份卡片（core/home/homeCards），當前頁籤的標題、載入態與
// 不可用原因。收藏專輯與電臺來自宿主的首頁資源（歸屬與讀取見 useLibraryHomeOnlineFeeds）。

export type LibraryHomeOnlineList = {
    /** 當前線上頁籤的卡片（不在線上頁籤時為空）。 */
    items: LibraryHomeCard[];
    title: string;
    isLoading: boolean;
    /** 列表為空時顯示的文案：頁籤不可用的原因，否則是「載入中」。 */
    emptyMessage: string;
};

export const useLibraryHomeOnline = (
    resources: Pick<LibraryHomeResources, 'favoriteAlbums' | 'radioFeed'>,
    sources: Pick<LibraryHomeSources, 'tab' | 'online' | 'personalFmModeLabel'>,
): LibraryHomeOnlineList => {
    const { t } = useTranslation();
    const { tab, online, personalFmModeLabel } = sources;
    const { favoriteAlbums, radioFeed } = useLibraryHomeOnlineFeeds({
        resources,
        tab,
        providerId: online.providerId,
        userId: online.user?.id ?? null,
        canUseAlbums: online.canUseAlbums,
        canUseRadio: online.canUseRadio,
    });

    const playlistCards = useMemo(() => buildOnlinePlaylistCards(online.collections, t), [online.collections, t]);
    const albumCards = useMemo(() => buildOnlineAlbumCards(favoriteAlbums.data, t), [favoriteAlbums.data, t]);
    const radioCards = useMemo(
        () => buildOnlineRadioCards(radioFeed.data, { t, personalFmModeLabel }),
        [personalFmModeLabel, radioFeed.data, t],
    );

    const items = tab === 'playlist' ? playlistCards : tab === 'albums' ? albumCards : tab === 'radio' ? radioCards : NO_CARDS;
    const onlineTab = isOnlineHomeTab(tab) ? tab : 'radio';
    const unavailable = resolveOnlineTabUnavailableReason(online, onlineTab);
    return {
        items,
        title: t(onlineHomeTitleKey(onlineTab)),
        isLoading: resolveOnlineHomeLoading({
            tab,
            source: online,
            favoriteAlbumsLoading: favoriteAlbums.status === 'loading',
            radioFeedLoading: radioFeed.status === 'loading',
        }),
        emptyMessage: unavailable ? translateHomeMessage(t, unavailable) : t('home.loadingLibrary'),
    };
};

const NO_CARDS: LibraryHomeCard[] = [];
