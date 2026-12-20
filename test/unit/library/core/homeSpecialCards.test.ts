import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import type { LocalSong } from '@/types';
import type { FoliaPlaylist } from '@/types/foliaPlaylist';
import { summaryOfFoliaPlaylist } from '../../helpers/foliaPlaylistSummary';
import type { ProviderCollection } from '@/types/onlineMusic';
import { buildOnlinePlaylistCards, buildOnlineRadioCards } from '@/library/core/home/homeCards';
import { buildLocalHomeCards, buildLocalHomeGroups } from '@/library/core/home/localHomeModel';
import { buildFoliaHomeGroups } from '@/library/core/home/foliaHomeModel';
import { buildNavidromeSectionCards, EMPTY_NAVIDROME_HOME_DATA } from '@/library/core/home/navidrome/navidromeHomeModel';
import { resolveLibraryHomeSpecial } from '@/library/core/home/homeSpecialCards';

// test/unit/library/core/homeSpecialCards.test.ts
// 首頁特殊集合的判定：只看身份欄位（id、type、isVirtual、來源物件的 isLiked），不看顯示名；來源不同時同樣的欄位含義不同。

const t = ((key: string) => `t:${key}`) as unknown as TFunction;

const collection = (patch: Partial<ProviderCollection>): ProviderCollection => ({
    providerId: 'p',
    id: 'c1',
    name: 'Collection',
    type: 'playlist',
    ...patch,
});

const song = (id: string, folderName: string): LocalSong => ({
    id,
    fileName: `${id}.mp3`,
    filePath: `${folderName}/${id}.mp3`,
    folderName,
    addedAt: 1,
    importedMetadata: { title: id, artistNames: ['A'], albumName: 'Al' },
} as unknown as LocalSong);

describe('home special cards', () => {
    it('online: liked, cloud, personal FM and daily recommendations, by identity not by name', () => {
        const playlists = buildOnlinePlaylistCards([
            collection({ id: 'liked', name: 'Anything at all', isLiked: true }),
            collection({ id: 'cloud', type: 'cloud' }),
            collection({ id: 'plain', name: '我喜欢的音乐' }),
        ], t);
        expect(playlists.map(card => resolveLibraryHomeSpecial(card, 'online'))).toEqual(['liked', 'cloud', null]);
        const radio = buildOnlineRadioCards({ dailyCoverUrl: '', dailyCount: 3, recommended: [collection({ id: 'rec' })] }, { t });
        expect(radio.map(card => resolveLibraryHomeSpecial(card, 'online'))).toEqual(['personal-fm', 'daily', null]);
        // 收藏專輯上的 isLiked 不是「我喜歡的音樂」。
        expect(resolveLibraryHomeSpecial({ id: 'al', type: 'album', raw: { isLiked: true } }, 'online')).toBeNull();
    });

    it('online: an extra provider radio is its own kind, the Personal FM and plain scenes stay as they were', () => {
        const radio = buildOnlineRadioCards({
            dailyCoverUrl: '',
            dailyCount: 3,
            recommended: [
                collection({ id: 'scene-1', type: 'radio', personalFm: { mode: 'SCENE_RCMD', scene: '1' } }),
                collection({ id: 'station-1', type: 'radio', personalFm: { mode: 'DEFAULT', scene: null, station: 'radio' } }),
            ],
        }, { t });
        expect(radio.map(card => resolveLibraryHomeSpecial(card, 'online'))).toEqual(['personal-fm', 'daily', 'personal-fm', 'fm-station']);
        // Only the online source has radios; the same field means nothing for another one.
        expect(resolveLibraryHomeSpecial(radio[3], 'local')).toBeNull();
    });

    it('local: All Songs and the favourite playlist; the unknown album / artist buckets are not special', () => {
        const songs = [song('s1', 'F1'), song('s2', 'F2')];
        const localEntries = (songIds: string[]) => songIds.map(id => ({ key: `local:${id}`, song: { id }, addedAt: 1 }));
        const playlists: FoliaPlaylist[] = [
            { id: 'fav', name: 'Liked', entries: localEntries(['s1']), isFavorite: true, createdAt: 1, updatedAt: 1 } as FoliaPlaylist,
            { id: 'mix', name: 'Mix', entries: localEntries(['s2']), createdAt: 1, updatedAt: 1 } as FoliaPlaylist,
        ];
        const groups = buildLocalHomeGroups(songs, t, { entities: [], assignments: [] }, () => null);
        const foliaGroups = buildFoliaHomeGroups(playlists.map(summaryOfFoliaPlaylist), songs, t, () => null);
        const special = (list: typeof groups.folders) => buildLocalHomeCards(list).map(card => resolveLibraryHomeSpecial(card, 'local'));
        expect(special(groups.folders)).toEqual(['all-songs', null, null]);
        // 歌單在 Folia 組：卡片的形狀沒變，「我喜歡的音樂」仍按 isVirtual 認。
        expect(special(foliaGroups)).toEqual(['local-favorites', null]);
        expect(special(groups.albums).every(kind => kind === null)).toBe(true);
        expect(special(groups.artists).every(kind => kind === null)).toBe(true);
    });

    it('navidrome: the random and favourites playlists; the same fields mean nothing for another source', () => {
        const cards = buildNavidromeSectionCards('playlists', EMPTY_NAVIDROME_HOME_DATA, { t, coverArtUrl: id => id });
        expect(cards.map(card => resolveLibraryHomeSpecial(card, 'navidrome'))).toEqual(['navidrome-random', 'navidrome-favorites']);
        // 同樣是 isVirtual 的歌單：本地來源裡是「我喜歡」，Navidrome 來源裡按 id 認。
        expect(resolveLibraryHomeSpecial({ id: 'playlist-x', type: 'playlist', isVirtual: true }, 'navidrome')).toBeNull();
        expect(resolveLibraryHomeSpecial(cards[0], 'local')).toBe('local-favorites');
        expect(resolveLibraryHomeSpecial(cards[0], 'online')).toBeNull();
    });
});
