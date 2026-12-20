import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import type { ProviderCollection } from '@/types/onlineMusic';
import {
    buildOnlineAlbumCards,
    buildOnlinePlaylistCards,
    buildOnlineRadioCards,
    getProviderCollectionArtistLabel,
    isPersonalFmCard,
    onlineCardCollection,
} from '@/library/core/home/homeCards';

// test/unit/library/core/homeCards.test.ts
// 線上首頁卡片的檢視模型（原樣搬自 Grid3D）：欄位對映、電臺頁籤的偽條目（私人 FM、每日推薦）、
// FM 卡的描述用當前 FM 模式、開啟卡片時交給描述工廠的物件。

const t = ((key: string) => `t:${key}`) as unknown as TFunction;

const collection = (patch: Partial<ProviderCollection>): ProviderCollection => ({
    providerId: 'p',
    id: 'c1',
    name: 'Collection',
    type: 'playlist',
    ...patch,
});

describe('online home cards', () => {
    it('playlist cards show the creator, falling back to the tab name', () => {
        const owned = collection({ id: 'a', creator: { id: 1, nickname: 'Owner' }, description: 'About', trackCount: 3 });
        const cloud = collection({ id: 'cloud', type: 'cloud' });
        expect(buildOnlinePlaylistCards([owned, cloud], t)).toEqual([
            { id: 'a', name: 'Collection', coverUrl: undefined, trackCount: 3, description: 'Owner', summary: 'About', type: 'playlist', raw: owned },
            { id: 'cloud', name: 'Collection', coverUrl: undefined, trackCount: undefined, description: 't:home.playlists', summary: '', type: 'cloud', raw: cloud },
        ]);
    });

    it('album cards are typed album and show the artists or the unknown-artist label', () => {
        const withArtists = collection({ id: 'x', type: 'album', artists: [{ id: 1, name: ' A ' }, { id: 2, name: 'B' }] });
        const bare = collection({ id: 'y', type: 'album' });
        const cards = buildOnlineAlbumCards([withArtists, bare], t);
        expect(cards.map(card => [card.id, card.type, card.description])).toEqual([
            ['x', 'album', 'A, B'],
            ['y', 'album', 't:player.unknownArtist'],
        ]);
    });

    it('the artist label prefers artists over the creator', () => {
        expect(getProviderCollectionArtistLabel({ artists: [{ id: 1, name: 'A' }], creator: { id: 2, nickname: 'C' } })).toBe('A');
        expect(getProviderCollectionArtistLabel({ artists: [], creator: { id: 2, nickname: 'C' } })).toBe('C');
        expect(getProviderCollectionArtistLabel(null)).toBe('');
    });

    it('the radio tab puts Personal FM and Daily Recommendations ahead of the recommended playlists', () => {
        const recommended = collection({ id: 'r1', description: '', creator: { id: 1, nickname: 'Curator' } });
        const cards = buildOnlineRadioCards({ personalFmCoverUrl: 'fm.jpg', dailyCoverUrl: 'daily.jpg', dailyCount: 30, recommended: [recommended] }, { t });
        expect(cards.map(card => [card.id, card.type])).toEqual([
            ['personal_fm', 'radio'],
            ['daily_recommendations', 'daily_recommendations'],
            ['r1', 'playlist'],
        ]);
        expect(cards[0]).toMatchObject({ name: 't:home.personalFm', coverUrl: 'fm.jpg', description: 't:home.personalFm', summary: '' });
        expect(cards[1]).toMatchObject({
            coverUrl: 'daily.jpg',
            trackCount: 30,
            description: 't:home.dailyRecommendationsDescription',
            summary: 't:home.dailyRecommendationsSummary',
        });
        // 推薦歌單的描述是它自己的描述，沒有就用建立者；summary 同描述。
        expect(cards[2]).toMatchObject({ description: 'Curator', summary: 'Curator' });
        expect(cards[2].raw).toMatchObject({ id: 'r1', description: 'Curator', summary: 'Curator' });
    });

    it('leaves the FM card out when the provider handed over no FM song', () => {
        const cards = buildOnlineRadioCards({ hasPersonalFm: false, dailyCoverUrl: '', dailyCount: 1, recommended: [] }, { t });
        expect(cards.map(card => card.id)).toEqual(['daily_recommendations']);
    });

    it('the FM card shows the current FM mode when the provider has modes', () => {
        const feed = { dailyCoverUrl: '', dailyCount: 0, recommended: [] };
        expect(buildOnlineRadioCards(feed, { t, personalFmModeLabel: 'Mode X' })[0].description).toBe('Mode X');
        expect(buildOnlineRadioCards(feed, { t, personalFmModeLabel: '' })[0].description).toBe('t:home.personalFm');
        expect(buildOnlineRadioCards(null, { t })).toEqual([]);
    });

    it('recognises the FM card and builds the collection handed to the descriptor factory', () => {
        const [fm, daily] = buildOnlineRadioCards({ dailyCoverUrl: '', dailyCount: 1, recommended: [] }, { t });
        expect(isPersonalFmCard(fm)).toBe(true);
        expect(isPersonalFmCard(daily)).toBe(false);
        expect(isPersonalFmCard({ id: 'other', raw: { id: 'personal_fm' } })).toBe(true);
        expect(onlineCardCollection(daily)).toMatchObject({ id: 'daily_recommendations', type: 'daily_recommendations', isDailyRecommendations: true });
        expect(onlineCardCollection({ id: 'bare', name: 'Bare', type: 'album' })).toEqual({ id: 'bare', name: 'Bare', type: 'album' });
    });
});
