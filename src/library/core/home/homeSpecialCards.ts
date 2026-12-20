import type { LibraryHomeCard } from './homeModel.contract';
import { DAILY_RECOMMENDATIONS_CARD_ID, isPersonalFmCard, isStationCard } from './homeCards';
import { LOCAL_ALL_SONGS_ID } from './localHomeModel';
import { NAVIDROME_FAVORITES_PLAYLIST_ID, NAVIDROME_RANDOM_PLAYLIST_ID } from './navidrome/navidromeHomeModel';

// src/library/core/home/homeSpecialCards.ts
// 首頁卡片裡的「特殊集合」：平臺或曲庫自帶、不是使用者自建也不是普通條目的那幾張（我喜歡的音樂、雲盤、私人 FM、每日推薦、
// 本地的全部歌曲與「我喜歡」、Navidrome 的隨機與收藏）。判斷只看身份欄位——卡片 id、type、isVirtual 與來源物件上的
// isLiked——不看顯示名（名字隨語言與 provider 變）。純函式，任何 suite 都能用；grid / TUI 目前不用它（行為不變）。
// 不算特殊的：本地的「未知專輯 / 未知歌手」（也是 isVirtual，但只是兜底分組）、Navidrome 的最近新增 / 最近播放
// （它們是 section，不是卡片）、電臺頁籤裡的推薦歌單（普通歌單）。

/** 特殊集合的種類。 */
export type LibraryHomeSpecialKind =
    | 'liked'
    | 'cloud'
    | 'personal-fm'
    | 'fm-station'
    | 'daily'
    | 'all-songs'
    | 'local-favorites'
    | 'navidrome-random'
    | 'navidrome-favorites';

/** 卡片來自哪個來源（同一種身份欄位在不同來源裡含義不同：本地「我喜歡」與 Navidrome 虛擬歌單都是 isVirtual 的歌單）。 */
export type LibraryHomeCardSource = 'online' | 'local' | 'navidrome';

/** 固定的先後（直達入口按它排）。 */
export const LIBRARY_HOME_SPECIAL_ORDER: readonly LibraryHomeSpecialKind[] = [
    'liked',
    'cloud',
    'personal-fm',
    'fm-station',
    'daily',
    'all-songs',
    'local-favorites',
    'navidrome-random',
    'navidrome-favorites',
];

type SpecialCardFields = Pick<LibraryHomeCard, 'id' | 'type' | 'raw' | 'isVirtual'>;

const isLikedCollection = (raw: unknown): boolean => (
    typeof raw === 'object' && raw !== null && (raw as { isLiked?: unknown }).isLiked === true
);

/** 一張首頁卡片是不是特殊集合、是哪一種；普通卡片為 null。 */
export const resolveLibraryHomeSpecial = (card: SpecialCardFields, source: LibraryHomeCardSource): LibraryHomeSpecialKind | null => {
    switch (source) {
        case 'online':
            // A provider's extra radio (its card says which station it starts) is not the Personal FM: it gets its
            // own entry, and the Personal FM keeps its own.
            if (isStationCard(card)) return 'fm-station';
            if (isPersonalFmCard(card)) return 'personal-fm';
            if (card.type === 'daily_recommendations' && card.id === DAILY_RECOMMENDATIONS_CARD_ID) return 'daily';
            if (card.type === 'cloud') return 'cloud';
            // provider 把「我喜歡的音樂」標成 isLiked（網易雲 specialType liked、酷狗 is_liked、波點 liked）。
            if (card.type !== 'album' && isLikedCollection(card.raw)) return 'liked';
            return null;
        case 'local':
            if (card.type === 'folder' && card.id === LOCAL_ALL_SONGS_ID) return 'all-songs';
            // 本地歌單裡只有「我喜歡」是 isVirtual（localHomeModel：isVirtual = playlist.isFavorite）。
            if (card.type === 'playlist' && card.isVirtual === true) return 'local-favorites';
            return null;
        case 'navidrome':
            if (card.id === NAVIDROME_RANDOM_PLAYLIST_ID) return 'navidrome-random';
            if (card.id === NAVIDROME_FAVORITES_PLAYLIST_ID) return 'navidrome-favorites';
            return null;
    }
    return null;
};
