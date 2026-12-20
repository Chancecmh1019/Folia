import type { TFunction } from 'i18next';
import type { ProviderCollection } from '../../../types/onlineMusic';
import { collectionDisplayName } from '../collection/collectionIdentity';
import type { LibraryHomeCard, LibraryHomeRadioFeed } from './homeModel.contract';

// src/library/core/home/homeCards.ts
// 線上首頁三個頁籤的卡片檢視模型（純函式，原樣搬自 Grid3D）：賬戶歌單、收藏專輯、電臺（私人 FM、每日推薦、
// 推薦歌單）。卡片的 raw 是開啟集合時交給描述工廠的來源物件，形狀與原先一致，所以宿主收到的集合描述不變。

/** 電臺頁籤裡的私人 FM 卡：點它直接播放，不開啟集合。 */
export const PERSONAL_FM_CARD_ID = 'personal_fm';
/** 電臺頁籤裡的每日推薦卡。 */
export const DAILY_RECOMMENDATIONS_CARD_ID = 'daily_recommendations';

/** 線上集合卡片上的「作者」：專輯的歌手（逗號連線），沒有就用建立者暱稱。 */
export const getProviderCollectionArtistLabel = (
    collection: Pick<ProviderCollection, 'artists' | 'creator'> | null | undefined,
): string => {
    const artists = collection?.artists
        ?.map(artist => artist.name.trim())
        .filter(Boolean)
        .join(', ');
    return artists || collection?.creator?.nickname || '';
};

/** 賬戶歌單頁籤（含雲盤）。 */
export const buildOnlinePlaylistCards = (collections: readonly ProviderCollection[], t: TFunction): LibraryHomeCard[] => (
    collections.map(collection => ({
        id: collection.id,
        name: collectionDisplayName(collection, () => t('home.cloud')),
        coverUrl: collection.coverUrl,
        trackCount: collection.trackCount,
        description: collection.creator?.nickname || t('home.playlists'),
        summary: collection.description || '',
        type: collection.type,
        raw: collection,
    }))
);

/** 收藏專輯頁籤。 */
export const buildOnlineAlbumCards = (albums: readonly ProviderCollection[], t: TFunction): LibraryHomeCard[] => (
    albums.map(album => ({
        id: album.id,
        name: album.name,
        coverUrl: album.coverUrl,
        trackCount: album.trackCount,
        description: getProviderCollectionArtistLabel(album) || t('player.unknownArtist'),
        summary: album.description || '',
        type: 'album',
        raw: album,
    }))
);

type RadioSource = {
    id: string | number;
    name: string;
    coverUrl?: string;
    trackCount?: number;
    description?: string;
    summary?: string;
    isFm?: boolean;
    isDailyRecommendations?: boolean;
    type?: string;
};

/**
 * 電臺頁籤：私人 FM、每日推薦排在推薦歌單前面。私人 FM 卡的描述是當前的 FM 模式（provider 支援模式時），
 * 否則是「私人 FM」。provider 沒給 FM 的歌時沒有 FM 卡（放不出來的卡不擺出來）。feed 還沒讀到時為空。
 */
export const buildOnlineRadioCards = (
    feed: LibraryHomeRadioFeed | null,
    { t, personalFmModeLabel = '' }: { t: TFunction; personalFmModeLabel?: string },
): LibraryHomeCard[] => {
    if (!feed) return [];
    const sources: RadioSource[] = [
        ...(feed.hasPersonalFm === false ? [] : [{
            id: PERSONAL_FM_CARD_ID,
            name: t('home.personalFm'),
            coverUrl: feed.personalFmCoverUrl,
            description: t('home.personalFm'),
            isFm: true,
        }]),
        ...(feed.supportsDailySongs === false ? [] : [{
            id: DAILY_RECOMMENDATIONS_CARD_ID,
            name: t('home.dailyRecommendations'),
            coverUrl: feed.dailyCoverUrl,
            trackCount: feed.dailyCount,
            description: t('home.dailyRecommendationsDescription'),
            summary: t('home.dailyRecommendationsSummary'),
            isDailyRecommendations: true,
        }]),
        ...feed.recommended.map(collection => {
            const description = collection.description || collection.creator?.nickname || '';
            return {
                ...collection,
                isFm: Boolean(collection.personalFm),
                coverUrl: collection.coverUrl,
                description,
                summary: description,
            };
        }),
    ];
    return sources.map(source => ({
        id: source.id,
        name: source.name,
        coverUrl: source.coverUrl,
        trackCount: source.trackCount,
        description: (source.isFm && source.id === PERSONAL_FM_CARD_ID && personalFmModeLabel) || source.description || t('home.radio'),
        summary: source.summary || '',
        type: source.isFm
            ? 'radio'
            : source.isDailyRecommendations
                ? 'daily_recommendations'
                : source.type === 'album' ? 'album' : 'playlist',
        raw: source,
    }));
};

/** 這張卡是私人 FM（直接播放，不開啟集合）。 */
export const isPersonalFmCard = (card: Pick<LibraryHomeCard, 'id' | 'raw'>): boolean => (
    card.id === PERSONAL_FM_CARD_ID || (card.raw as { id?: unknown } | undefined)?.id === PERSONAL_FM_CARD_ID
    || Boolean((card.raw as ProviderCollection | undefined)?.personalFm)
);

/** 這張卡是 provider 的額外電臺（卡片帶 personalFm.station）：和私人 FM 一樣直接播放，但不是私人 FM 本身。 */
export const isStationCard = (card: Pick<LibraryHomeCard, 'raw'>): boolean => (
    Boolean((card.raw as ProviderCollection | undefined)?.personalFm?.station)
);

/** 開啟線上卡片時交給集合描述工廠的物件：來源物件帶上卡片的型別（電臺裡的推薦歌單記作 playlist）。 */
export const onlineCardCollection = (card: LibraryHomeCard): Record<string, unknown> => (
    card.raw
        ? { ...(card.raw as Record<string, unknown>), type: card.type }
        : { ...card }
);
