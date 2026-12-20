import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// test/unit/onlineMusic/qqExplore.test.ts
// QQ 音樂的探索頁：第一頁與後面幾部分各有哪些欄、欄的 id、游標、換一批（整頁重讀）時各欄怎麼輪換。
// 回應形狀取自 qq-music-api 3.3.3 的使用文件（「刷歌模式」「相似歌曲和包含這首歌的歌單」「歌單分類、分類歌單與新歌速遞」
// 「電臺」）；數字與名字是虛構示例。只測 core（createQqCore）：欄和條目是模組的形狀，欄名是文字的鍵名。

const requestMock = vi.hoisted(() => vi.fn());
const transportState = vi.hoisted(() => ({ hasSession: true }));

vi.mock('../../../sources/qq/core/qqTransport', async importOriginal => ({
    ...await importOriginal<typeof import('../../../sources/qq/core/qqTransport')>(),
    hasQqSession: () => transportState.hasSession,
    hasUsableQqSession: () => transportState.hasSession,
    requestQq: requestMock,
}));

import { createQqExplore } from '../../../sources/qq/core/qqExplore';
import { normalizeQqSong } from '../../../sources/qq/core/qqNormalize';
import type { FoliumSourceExploreSection } from '@/mods/folium/sources/contract';
import { OnlineProviderError } from '@/types/onlineMusic';
import { createQqCore } from '../helpers/qqSource';

beforeAll(async () => {
    await createQqCore();
});

const track = (mid: string, id: number) => ({ mid, id, name: `歌 ${mid}`, singer: [{ mid: 'singer-mid', name: '歌手' }], album: { mid: 'album-mid', name: '专辑' } });
const tracks = (prefix: string, from: number, count: number) => Array.from({ length: count }, (_, index) => track(`${prefix}-${from + index}`, from + index));
const emptyAnswer = () => new OnlineProviderError('network', 'QQMusicApi request failed: 422', 'qq', { errorKey: 'resource.not-found' }, 422);

const CATEGORIES = [1, 2, 3, 4, 5].map(id => ({ id: 100 + id, name: `分类 ${id}` }));
const RADIO_GROUPS = [
    { id: 48, title: '热门', radios: [{ id: 99, title: '猜你喜欢' }, { id: 101, title: '示例电台 A' }] },
    { id: 44, title: '最近', radios: [{ id: 102, title: '听过的电台' }] },
    { id: 50, title: '心情', radios: [{ id: 103, title: '示例电台 B' }] },
    { id: 51, title: '场景', radios: [{ id: 104, title: '示例电台 C' }] },
    { id: 52, title: '空的组', radios: [] },
];

// 一個照文件回答的假後端；`overrides` 換掉其中幾條路由的回答。
const answerAs = (overrides: Record<string, (params: any) => unknown> = {}) => {
    requestMock.mockImplementation(async (operation: string, params: any = {}) => {
        if (overrides[operation]) return overrides[operation](params);
        switch (operation) {
            case 'recommend_radar': return { code: 200, page: params.page, songs: tracks(`radar${params.page}`, params.page * 100, 10), more: params.page < 3 };
            case 'user_daily_songs': return { code: 200, songs: tracks('daily', 500, 5) };
            case 'song_similar': return { code: 200, songs: tracks(`like${params.id}`, params.id * 1000, 6) };
            case 'recommend_new_songs': return { code: 200, area: 5, songs: tracks('new', 2000, 30), areas: [] };
            case 'recommend_new_albums': return {
                code: 200, area: 1,
                albums: Array.from({ length: params.limit }, (_, index) => ({ mid: `album-${params.offset + index}`, name: `专辑 ${params.offset + index}`, singers: [{ mid: 's', name: '歌手' }] })),
                areas: [], total: 30, more: params.offset + params.limit < 30,
            };
            case 'recommend_feed': return { code: 200, page: 1, more: false, shelves: FEED_SHELVES };
            case 'recommend_playlists': return { code: 200, playlists: [1, 2, 3].map(index => ({ tid: 9000 + index, title: `推荐 ${index}`, picurl: 'https://img.example.test/r.jpg' })) };
            case 'recommend_toplists': return { code: 200, groups: [
                { id: 1, name: '巅峰榜', toplists: [
                    { id: 4, title: '飙升榜', period: '2026-10-17' }, { id: 26, title: '热歌榜', period: '2026_41' },
                    { id: 27, title: '新歌榜', period: '2026-10-17' }, { id: 62, title: '流行指数榜', period: '2026-10-17' },
                    { id: 5, title: '第五个榜', period: '2026_41' },
                ] },
                { id: 2, name: '地区榜', toplists: [{ id: 108, title: '示例地区榜', period: '2026_41' }] },
            ] };
            case 'recommend_toplist': return { code: 200, toplist: { id: params.id }, songs: tracks(`chart${params.id}`, 3000 + params.offset, params.limit), total: 100, more: true };
            case 'recommend_categories': return { code: 200, groups: [{ id: 1, name: '热门', categories: CATEGORIES }, { id: 2, name: '语种', categories: [{ id: 900, name: '别组的分类' }] }] };
            case 'recommend_category_playlists': return {
                code: 200,
                playlists: Array.from({ length: params.limit }, (_, index) => ({ tid: params.id * 100 + index, title: `歌单 ${params.id}-${index}`, picurl: 'https://img.example.test/p.jpg' })),
                total: 100, more: true,
            };
            case 'radio_list': return { code: 200, groups: RADIO_GROUPS };
            default: throw new Error(`unexpected ${operation}`);
        }
    });
};

// 首頁 feed 照 qq-music-api 的 `/recommend/feed`：問候語去掉、種子歌名接在標題後、沒標題的用通用字。
const FEED_SHELVES = [
    {
        id: '9001', titleTemplate: 'Hi {String}  今日为你推荐', titleContent: '示例昵称',
        items: [{ type: 'playlist', playlist: { id: 700001, title: '私荐 1', subtitle: '说明', cover: 'https://img.example.test/f.jpg' } }],
    },
    { id: '9002', titleTemplate: '心动的歌曲推荐', titleContent: '种子歌', items: [{ type: 'song', song: track('feed-a', 801) }] },
    { id: '9003', titleTemplate: '', titleContent: '', items: [{ type: 'song', song: track('feed-b', 802) }] },
];

const listened = [normalizeQqSong(track('heard-a', 11)), normalizeQqSong(track('heard-b', 12))];
const ids = (sections: FoliumSourceExploreSection[]) => sections.map(section => section.id);
// Titles here are text keys or the source's own words, all plain strings (createQqCore renders a key as itself).
const titles = (sections: FoliumSourceExploreSection[]) => sections.map(section => String(section.title));
const operations = () => requestMock.mock.calls.map(call => call[0]);

// 把整頁讀完：第一頁，再按游標讀到沒有下一部分。
const readWhole = async (explore: ReturnType<typeof createQqExplore>, heard = listened) => {
    const first = await explore.getFeed(undefined, heard);
    const sections = [...first.sections];
    let cursor = first.nextCursor;
    while (cursor) {
        const part = await explore.getFeed(cursor);
        sections.push(...part.sections);
        cursor = part.nextCursor;
    }
    return { first, sections };
};

describe('QQ explore page', () => {
    beforeEach(() => {
        requestMock.mockReset();
        transportState.hasSession = true;
        vi.spyOn(console, 'log').mockImplementation(() => { });
        vi.spyOn(console, 'warn').mockImplementation(() => { });
    });

    // 照網易雲的探索頁：第一頁是刷歌模式（置頂）、每日 30 首、推薦歌單、全部榜單的卡片。
    it('reads the song radar, the daily songs, the recommended playlists and the charts first, and says a refresh reads it anew', async () => {
        answerAs();
        const explore = createQqExplore();

        const first = await explore.getFeed(undefined, listened);

        expect(first.refreshReadsAnew).toBe(true);
        expect(first.nextCursor).toBeTruthy();
        expect(ids(first.sections)).toEqual([
            'qq-radar', 'qq-daily-songs', 'qq-feed-1', 'qq-feed-2', 'qq-feed-3', 'qq-recommended-playlists', 'qq-charts',
        ]);
        expect(titles(first.sections)).toEqual([
            'explore.radar', 'explore.dailySongs',
            '今日为你推荐', '心动的歌曲推荐 · 种子歌', 'explore.feedForYou',
            'explore.recommendedPlaylists', 'explore.charts',
        ]);
        expect(first.sections[0].items).toHaveLength(10);
        expect(first.sections[1].items.map(item => item.kind === 'song' && item.song.id)).toEqual(tracks('daily', 500, 5).map(song => song.mid));
        expect(first.sections[2].items.map(item => item.kind === 'collection' && item.collection.id)).toEqual(['700001']);
        expect(first.sections[3].items.map(item => item.kind === 'song' && item.song.id)).toEqual(['feed-a']);
        expect(first.sections.slice(2, 5).every(section => section.changesWithRead)).toBe(true);
        expect(first.sections[5].items.map(item => item.kind === 'collection' && item.collection.id)).toEqual(['9001', '9002', '9003']);
        // 暱稱不進欄標題。
        expect(titles(first.sections).join(' ')).not.toContain('示例昵称');
        expect(operations()).not.toContain('song_similar');
    });

    // 引號裡的 {String} 是作種子的歌名，不是打招呼：填進去；填不了就用通用的「為您推薦」。
    it('fills a quoted placeholder of a feed title with the seed song, and does not cut the title at it', async () => {
        const feedOf = (titleContent: string) => () => ({
            code: 200,
            shelves: [{ id: '9004', titleTemplate: '「{String}」也会喜欢', titleContent, items: [{ type: 'song', song: track('feed-c', 803) }] }],
        });
        answerAs({ recommend_feed: feedOf('种子歌') });
        const filled = await createQqExplore().getFeed(undefined, listened);
        expect(titles(filled.sections)).toContain('「种子歌」也会喜欢');
        answerAs({ recommend_feed: feedOf('$$$ & $& (Money)') });
        const dollars = await createQqExplore().getFeed(undefined, listened);
        expect(titles(dollars.sections)).toContain('「$$$ & $& (Money)」也会喜欢');
        answerAs({ recommend_feed: feedOf('') });
        const empty = await createQqExplore().getFeed(undefined, listened);
        expect(titles(empty.sections)).toContain('explore.feedForYou');
        expect(titles(empty.sections).some(title => title.startsWith('」'))).toBe(false);
    });

    it('lays the page out in the order of the client\'s pages, leaving out the account\'s own listening and the personal FM', async () => {
        answerAs();
        const { sections } = await readWhole(createQqExplore());

        const similar = (name: string) => `explore.similar(name=${name})`;
        expect(ids(sections).slice(0, 7)).toEqual([
            'qq-radar', 'qq-daily-songs', 'qq-feed-1', 'qq-feed-2', 'qq-feed-3', 'qq-recommended-playlists', 'qq-charts',
        ]);
        // 往下照網易雲的節奏：相似歌曲、新歌與新碟、相似歌曲、巔峰榜前四個榜的歌、相似歌曲、分類歌單、電臺。
        // 問的歌先用聽過的，再用每日 30 首，一部分三欄，一次讀取最多九欄。
        expect(titles(sections).slice(7, 10)).toEqual([similar('歌 heard-a'), similar('歌 heard-b'), similar('歌 daily-500')]);
        expect(ids(sections).slice(10, 12)).toEqual(['qq-new-songs', 'qq-new-albums']);
        expect(titles(sections).slice(12, 15)).toEqual([similar('歌 daily-501'), similar('歌 daily-502'), similar('歌 daily-503')]);
        // 榜單的歌照 QQ 的順序一次輪 4 個：先是巔峰榜。
        expect(ids(sections).slice(15, 19)).toEqual(['qq-chart-4', 'qq-chart-26', 'qq-chart-27', 'qq-chart-62']);
        expect(titles(sections).slice(15, 19)).toEqual(['飙升榜', '热歌榜', '新歌榜', '流行指数榜']);
        expect(titles(sections).slice(19, 20)).toEqual([similar('歌 daily-504')]);
        // 熱門那一組的分類，一次三個。
        expect(titles(sections).slice(20, 23)).toEqual(['分类 1', '分类 2', '分类 3']);
        // 電臺：「最近」與空組不出，「猜您喜歡」（電臺 99）不放，一次兩組。
        const radio = sections.slice(23);
        expect(titles(radio)).toEqual(['热门', '心情']);
        expect(radio[0].items.map(item => item.kind === 'collection' && item.collection.name)).toEqual(['示例电台 A']);
        expect(radio[0].items.every(item => item.kind === 'collection' && item.isMix)).toBe(true);
        expect(sections).toHaveLength(25);
        expect(sections.filter(section => section.id.startsWith('qq-similar')).every(section => section.changesWithRead)).toBe(true);
    });

    it('makes chart cards that open the chart, and hands out one batch of a long list with a "more"', async () => {
        answerAs();
        const { sections } = await readWhole(createQqExplore());
        const charts = sections.find(section => section.id === 'qq-charts')!;
        const newSongs = sections.find(section => section.id === 'qq-new-songs')!;

        expect(charts.items.map(item => item.kind === 'collection' && item.collection.data)).toEqual([
            { list: 'toplist', listId: 4, period: '2026-10-17' },
            { list: 'toplist', listId: 26, period: '2026_41' },
            { list: 'toplist', listId: 27, period: '2026-10-17' },
            { list: 'toplist', listId: 62, period: '2026-10-17' },
            { list: 'toplist', listId: 5, period: '2026_41' },
            { list: 'toplist', listId: 108, period: '2026_41' },
        ]);
        expect(newSongs.items).toHaveLength(12);
        const more = await createQqExplore().getSectionItems!(newSongs.moreCursor!);
        // 別的讀取的游標答空。
        expect(more.items).toEqual([]);
    });

    it('goes on with a shelf\'s "more" and answers a cursor of a read before with nothing', async () => {
        answerAs();
        const explore = createQqExplore();
        const { first, sections } = await readWhole(explore);
        const newSongs = sections.find(section => section.id === 'qq-new-songs')!;
        const radar = first.sections[0];

        const moreSongs = await explore.getSectionItems!(newSongs.moreCursor!);
        expect(moreSongs.items).toHaveLength(12);
        expect(moreSongs.items.map(item => item.kind === 'song' && item.song.id)).not.toContain(
            newSongs.items[0].kind === 'song' && newSongs.items[0].song.id,
        );
        const moreRadar = await explore.getSectionItems!(radar.moreCursor!);
        expect(moreRadar.items.map(item => item.kind === 'song' && item.song.id)[0]).toBe('radar2-200');

        await explore.getFeed(undefined, listened);
        requestMock.mockClear();
        await expect(explore.getSectionItems!(newSongs.moreCursor!)).resolves.toEqual({ items: [] });
        await expect(explore.getFeed(first.nextCursor)).resolves.toEqual({ sections: [] });
        expect(requestMock).not.toHaveBeenCalled();
    });

    // 換一批是整頁重讀：刷歌模式接著下一頁，問別的歌，輪到別的分類與電臺組，長列表先給沒交過的。
    it('changes what it can with every read anew', async () => {
        answerAs();
        const explore = createQqExplore();
        const one = (await readWhole(explore, [])).sections;
        const two = (await readWhole(explore, [])).sections;

        const radarMids = (sections: FoliumSourceExploreSection[]) => sections[0].items.map(item => item.kind === 'song' && item.song.id);
        expect(radarMids(one)[0]).toBe('radar1-100');
        expect(radarMids(two)[0]).toBe('radar2-200');
        expect(titles(one).filter(title => title.startsWith('分类'))).toEqual(['分类 1', '分类 2', '分类 3']);
        expect(titles(two).filter(title => title.startsWith('分类'))).toEqual(['分类 4', '分类 5', '分类 1']);
        expect(titles(two).filter(title => ['热门', '心情', '场景'].includes(title))).toEqual(['场景', '热门']);
        const songsOf = (sections: FoliumSourceExploreSection[]) => sections.find(section => section.id === 'qq-new-songs')!.items
            .map(item => item.kind === 'song' && item.song.id);
        expect(songsOf(two).filter(mid => songsOf(one).includes(mid))).toEqual([]);
        // 每次重讀，相似歌曲、分類、電臺的欄都是新的欄。
        // 榜單的歌接著輪：第二次先給還沒輪到的兩個，再從最早輪過的接上。
        expect(ids(two).filter(id => id.startsWith('qq-chart-'))).toEqual(['qq-chart-5', 'qq-chart-108', 'qq-chart-4', 'qq-chart-26']);
        expect(ids(two).filter(id => ids(one).includes(id))).toEqual([
            'qq-radar', 'qq-daily-songs', 'qq-recommended-playlists', 'qq-charts',
            'qq-new-songs', 'qq-new-albums', 'qq-chart-4', 'qq-chart-26',
        ]);
    });

    it('gives a guest the public shelves only', async () => {
        transportState.hasSession = false;
        answerAs();
        const { sections } = await readWhole(createQqExplore());

        expect(ids(sections).filter(id => id.startsWith('qq-similar') || id.startsWith('qq-radio'))).toEqual([]);
        expect(operations()).not.toContain('song_similar');
        expect(operations()).not.toContain('user_daily_songs');
        expect(operations()).not.toContain('radio_list');
        expect(operations()).not.toContain('recommend_feed');
        // 沒登入也有刷歌模式、推薦歌單和榜單，沒有每日 30 首和首頁 feed。
        expect(ids(sections).slice(0, 3)).toEqual(['qq-radar', 'qq-recommended-playlists', 'qq-charts']);
    });

    it('goes on without a shelf that could not be read, and leaves out one with no data', async () => {
        answerAs({
            recommend_new_songs: () => { throw new OnlineProviderError('network', 'QQMusicApi request failed: 502', 'qq', { errorKey: 'upstream.unknown' }, 502); },
            recommend_toplists: () => { throw emptyAnswer(); },
            song_similar: params => ({ code: 200, songs: params.id === 11 ? tracks('few', 1, 2) : tracks(`like${params.id}`, params.id * 1000, 6) }),
        });
        const { sections } = await readWhole(createQqExplore());

        expect(ids(sections)).not.toContain('qq-new-songs');
        expect(ids(sections)).toContain('qq-new-albums');
        expect(ids(sections)).not.toContain('qq-charts');
        expect(ids(sections).filter(id => id.startsWith('qq-chart-'))).toEqual([]);
        // 太少首的那一欄不出。
        expect(titles(sections)).not.toContain('explore.similar(name=歌 heard-a)');
    });

    // 舊後端沒有 feed 路由（404）、沒有可用架子（422）都只是少這幾欄；別的失敗也不拖垮整頁。
    it('goes on without the home feed when the backend has none or it fails', async () => {
        const missing = new OnlineProviderError('unsupported', 'QQMusicApi has no recommend_feed route', 'qq', undefined, 404);
        for (const failure of [missing, emptyAnswer(), new OnlineProviderError('network', 'QQMusicApi request failed: 502', 'qq', { errorKey: 'upstream.unknown' }, 502)]) {
            requestMock.mockReset();
            answerAs({ recommend_feed: () => { throw failure; } });
            const first = await createQqExplore().getFeed(undefined, listened);
            expect(ids(first.sections)).toEqual(['qq-radar', 'qq-daily-songs', 'qq-recommended-playlists', 'qq-charts']);
        }
    });

    // 舊後端缺這條路由是常態：不出這幾欄，也不當成讀失敗記警告。
    it('does not warn about the home feed on a backend without its route', async () => {
        answerAs({ recommend_feed: () => { throw new OnlineProviderError('unsupported', 'QQMusicApi has no recommend_feed route', 'qq', undefined, 404); } });
        await createQqExplore().getFeed(undefined, listened);
        expect(vi.mocked(console.warn).mock.calls.flat().join('\n')).not.toContain('recommend_feed');
    });

    it('fails only where nothing of the first page and the parts after it could be read', async () => {
        transportState.hasSession = false;
        requestMock.mockRejectedValue(new OnlineProviderError('network', 'QQMusicApi request failed: 503', 'qq', undefined, 503));

        await expect(createQqExplore().getFeed()).rejects.toMatchObject({ httpStatus: 503 });
    });
});
