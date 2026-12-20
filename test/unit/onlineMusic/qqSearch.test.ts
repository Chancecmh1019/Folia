// @builtin-sources
import { beforeEach, describe, expect, it, vi } from 'vitest';

// test/unit/onlineMusic/qqSearch.test.ts
// 經註冊著的 QQ 音源模組跑（helpers/qqSource.ts），結果是宿主的形狀；transport 與匿名搜歌用替身。

const requestMock = vi.hoisted(() => vi.fn());
const searchQQSongsMock = vi.hoisted(() => vi.fn());
const transportState = vi.hoisted(() => ({ hasSession: true, remote: null as string | null }));

vi.mock('../../../sources/qq/core/qqTransport', async importOriginal => ({
    ...await importOriginal<object>(),
    hasQqSession: () => transportState.hasSession,
    getQqRemoteApiBase: () => transportState.remote,
    hasUsableQqSession: () => transportState.hasSession,
    requestQq: requestMock,
}));

vi.mock('../../../sources/qq/core/qqLyricProvider', async importOriginal => ({
    ...await importOriginal<object>(),
    searchQQSongs: searchQQSongsMock,
}));

import { resetQqSearchFallbackMemory } from '../../../sources/qq/core/qqSearch';
import { lazyQq } from '../helpers/qqSource';
import { OnlineProviderError } from '@/types/onlineMusic';

const qq = lazyQq();
const searchQqSongs = (query: string, limit: number, offset: number) => qq.search!.searchSongs!(query, limit, offset);
const searchQqCollections = (type: 'album' | 'playlist', query: string, limit: number, offset: number) => (
    type === 'album' ? qq.search!.searchAlbums!(query, limit, offset) : qq.search!.searchPlaylists!(query, limit, offset)
);

// 後端 `/search` 原樣交出的精簡版搜尋條目（欄位按 qq-music-api 3.3.1 文件，識別符號取公開曲目）。
const LITE_ITEM = {
    id: 5105918,
    mid: '003rJSwm3TechU',
    title: '海阔天空',
    interval: 326,
    singer: [{ id: 4558, mid: '0025NhlN2yWrP4', name: 'Beyond' }],
    album: { id: 8112, mid: '0016l2F430zMux', name: '乐与怒' },
    file: { media_mid: '003rJSwm3TechU' },
};

// 匿名路徑的結果：歌詞模組已經歸一成模組的歌，只剩 songmid 與數字 songid（專輯、歌手沒有 mid）。
const ANONYMOUS_RESULT = {
    id: '003rJSwm3TechU',
    title: '海阔天空',
    artists: [{ name: 'Beyond' }],
    album: { name: '乐与怒' },
    durationMs: 326_000,
    data: { songId: 5105918 },
};

const rejected = () => new OnlineProviderError(
    'network',
    'QQMusicApi search failed: HTTP 502 (search.rejected upstream 2001: Upstream request failed)',
    'qq',
    { code: 502, errorKey: 'search.rejected', upstreamCode: 2001 },
    502,
);

describe('searchQqSongs', () => {
    beforeEach(() => {
        requestMock.mockReset();
        searchQQSongsMock.mockReset();
        transportState.hasSession = true;
        transportState.remote = null;
        // 回退過匿名的關鍵詞記在模組裡；不清的話前一條用例的回退會把後一條的後續頁送去匿名。
        resetQqSearchFallbackMemory();
    });

    it('searches through the backend with the session and keeps the catalog mids', async () => {
        requestMock.mockResolvedValue({ code: 200, type: 'song', page: 2, limit: 20, total: 36, more: true, items: [LITE_ITEM] });

        const page = await searchQqSongs('  海阔天空  ', 30, 20);

        // 搜尋頁一頁要 30 條，後端最多給 20：頁長壓到 20，offset 20 就是第 2 頁。
        expect(requestMock).toHaveBeenCalledWith('search', { keyword: '海阔天空', type: 'song', page: 2, limit: 20 });
        expect(searchQQSongsMock).not.toHaveBeenCalled();
        expect(page).toMatchObject({ total: 36, hasMore: true, nextOffset: 40 });
        expect(page.items[0]).toMatchObject({
            name: '海阔天空',
            durationMs: 326_000,
            sourceRef: { providerId: 'qq', mediaId: '003rJSwm3TechU' },
            album: { catalogRef: expect.anything() },
        });
    });

    it('trusts the backend `more` flag instead of guessing from the page length', async () => {
        requestMock.mockResolvedValue({ code: 200, more: false, items: Array.from({ length: 20 }, () => LITE_ITEM) });

        await expect(searchQqSongs('海阔天空', 20, 0)).resolves.toMatchObject({ hasMore: false, nextOffset: 20 });
    });

    it('retries anonymously when the session returns an empty first page', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        requestMock.mockResolvedValue({ code: 200, more: false, items: [] });
        searchQQSongsMock.mockResolvedValue([ANONYMOUS_RESULT]);

        const page = await searchQqSongs('海阔天空', 20, 0);

        expect(searchQQSongsMock).toHaveBeenCalledWith('海阔天空', 1, 20);
        expect(page.items[0]?.sourceRef).toMatchObject({ providerId: 'qq', mediaId: '003rJSwm3TechU' });
    });

    it('keeps an empty first page when the backend still reports more', async () => {
        requestMock.mockResolvedValue({ code: 200, more: true, items: [] });

        const page = await searchQqSongs('海阔天空', 20, 0);

        expect(searchQQSongsMock).not.toHaveBeenCalled();
        expect(page).toMatchObject({ items: [], hasMore: true });
    });

    it('does not retry anonymously on later pages', async () => {
        requestMock.mockResolvedValue({ code: 200, more: false, items: [] });

        const page = await searchQqSongs('未回退', 20, 20);

        expect(searchQQSongsMock).not.toHaveBeenCalled();
        expect(page.items).toEqual([]);
    });

    it('uses the anonymous search on later pages after a first-page fallback', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        requestMock.mockResolvedValue({ code: 200, more: false, items: [] });
        searchQQSongsMock.mockResolvedValue([ANONYMOUS_RESULT]);

        await searchQqSongs('翻页回退', 20, 0);
        expect(searchQQSongsMock).toHaveBeenCalledWith('翻页回退', 1, 20);

        requestMock.mockClear();
        searchQQSongsMock.mockClear();
        const page = await searchQqSongs('翻页回退', 20, 20);

        expect(requestMock).not.toHaveBeenCalled();
        expect(searchQQSongsMock).toHaveBeenCalledWith('翻页回退', 2, 20);
        expect(page.items).toHaveLength(1);
    });

    it('returns to the session search when a marked keyword works again', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        requestMock.mockResolvedValue({ code: 200, more: false, items: [] });
        searchQQSongsMock.mockResolvedValue([ANONYMOUS_RESULT]);

        await searchQqSongs('恢复会话', 20, 0);

        requestMock.mockReset();
        searchQQSongsMock.mockReset();
        requestMock.mockResolvedValue({ code: 200, more: true, items: [LITE_ITEM] });
        await expect(searchQqSongs('恢复会话', 20, 0)).resolves.toMatchObject({ items: [expect.anything()] });

        requestMock.mockClear();
        await searchQqSongs('恢复会话', 20, 20);

        expect(requestMock).toHaveBeenCalledWith('search', { keyword: '恢复会话', type: 'song', page: 2, limit: 20 });
        expect(searchQQSongsMock).not.toHaveBeenCalled();
    });

    it('forgets the marked keywords when the runtime memory is reset', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        requestMock.mockResolvedValue({ code: 200, more: false, items: [] });
        searchQQSongsMock.mockResolvedValue([ANONYMOUS_RESULT]);
        await searchQqSongs('重置记录', 20, 0);

        resetQqSearchFallbackMemory();
        requestMock.mockClear();
        searchQQSongsMock.mockClear();
        await searchQqSongs('重置记录', 20, 20);

        expect(requestMock).toHaveBeenCalledWith('search', { keyword: '重置记录', type: 'song', page: 2, limit: 20 });
        expect(searchQQSongsMock).not.toHaveBeenCalled();
    });

    // 會話的空頁說不準是真沒有：匿名重試失敗時報錯，不交空頁（空頁在宿主那邊是「確實沒有」）。
    it('throws when the anonymous retry of an empty session page fails, asking it once', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        requestMock.mockResolvedValue({ code: 200, more: false, total: 0, items: [] });
        searchQQSongsMock.mockRejectedValue(new Error('QQ Music API error: code 2001'));

        await expect(searchQqSongs('匿名失败', 20, 0)).rejects.toMatchObject({
            code: 'network',
            providerId: 'qq',
            cause: { upstreamCode: 2001 },
        });
        expect(searchQQSongsMock).toHaveBeenCalledTimes(1);
    });

    it('answers an empty page when the session and the anonymous retry both find nothing', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        requestMock.mockResolvedValue({ code: 200, more: false, total: 0, items: [] });
        searchQQSongsMock.mockResolvedValue([]);

        await expect(searchQqSongs('真没有', 20, 0)).resolves.toMatchObject({ items: [], hasMore: false });
        expect(searchQQSongsMock).toHaveBeenCalledTimes(1);
    });

    it('asks the anonymous search once when the session search is unavailable and the fallback fails', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        requestMock.mockRejectedValue(new OnlineProviderError('unavailable', 'Embedded QQMusicApi is not running', 'qq'));
        searchQQSongsMock.mockRejectedValue(new Error('fetch failed'));

        await expect(searchQqSongs('后端没起', 20, 0)).rejects.toMatchObject({ code: 'network', providerId: 'qq' });
        expect(searchQQSongsMock).toHaveBeenCalledTimes(1);
    });

    it('surfaces an upstream refusal instead of reporting no results', async () => {
        requestMock.mockRejectedValue(rejected());

        await expect(searchQqSongs('搁浅', 20, 0)).rejects.toMatchObject({ code: 'network', httpStatus: 502 });
        // 帶會話都被拒時，匿名只會更容易被拒，不再白打一次。
        expect(searchQQSongsMock).not.toHaveBeenCalled();
    });

    it.each([
        ['an old backend without the route', new OnlineProviderError('unsupported', 'QQMusicApi has no search route', 'qq', undefined, 404)],
        ['a session the backend no longer accepts', new OnlineProviderError('auth-required', 'QQMusicApi login required', 'qq', undefined, 401)],
        ['a backend that is not running', new OnlineProviderError('unavailable', 'Embedded QQMusicApi is not running', 'qq')],
    ])('falls back to the anonymous search on %s', async (_label, error) => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        requestMock.mockRejectedValue(error);
        searchQQSongsMock.mockResolvedValue([ANONYMOUS_RESULT]);

        const page = await searchQqSongs('海阔天空', 20, 0);

        expect(searchQQSongsMock).toHaveBeenCalledWith('海阔天空', 1, 20);
        expect(page.items[0]?.sourceRef).toMatchObject({ providerId: 'qq', mediaId: '003rJSwm3TechU' });
    });

    it('uses the configured Web public catalog without a session', async () => {
        transportState.hasSession = false;
        transportState.remote = '/api/qq';
        requestMock.mockResolvedValue({ items: [LITE_ITEM], total: 1, more: false });
        await expect(searchQqSongs('海闊天空', 20, 0)).resolves.toMatchObject({
            total: 1, items: [{ sourceRef: { providerId: 'qq', mediaId: LITE_ITEM.mid } }],
        });
        expect(requestMock).toHaveBeenCalledWith('search', { keyword: '海闊天空', type: 'song', page: 1, limit: 20 });
        expect(searchQQSongsMock).not.toHaveBeenCalled();
    });

    it('does not reroute a configured Web guest refusal or empty result', async () => {
        transportState.hasSession = false;
        transportState.remote = '/api/qq';
        requestMock.mockRejectedValueOnce(rejected()).mockResolvedValueOnce({ items: [], total: 0, more: false });
        await expect(searchQqSongs('擱淺', 20, 0)).rejects.toMatchObject({ code: 'network', httpStatus: 502 });
        await expect(searchQqSongs('無結果', 20, 0)).resolves.toMatchObject({ items: [], total: 0 });
        expect(searchQQSongsMock).not.toHaveBeenCalled();
    });

    it('searches anonymously without a session and reports a refusal as an error', async () => {
        transportState.hasSession = false;
        searchQQSongsMock.mockRejectedValue(new Error('QQ Music API error: code 2001'));

        const error = await searchQqSongs('搁浅', 30, 0).catch(caught => caught);

        expect(requestMock).not.toHaveBeenCalled();
        expect(searchQQSongsMock).toHaveBeenCalledWith('搁浅', 1, 20);
        expect(error).toBeInstanceOf(OnlineProviderError);
        // QQ's code stays on the cause, with the error the anonymous search threw.
        expect(error).toMatchObject({
            code: 'network',
            providerId: 'qq',
            cause: { upstreamCode: 2001, error: expect.any(Error) },
        });
    });

    it('skips the request for a blank keyword and caps the keyword at 60 characters', async () => {
        await expect(searchQqSongs('   ', 20, 0)).resolves.toEqual({ items: [], hasMore: false, nextOffset: 0 });
        expect(requestMock).not.toHaveBeenCalled();

        requestMock.mockResolvedValue({ code: 200, more: false, items: [] });
        searchQQSongsMock.mockResolvedValue([]);
        await searchQqSongs('长'.repeat(80), 20, 0);
        expect(requestMock).toHaveBeenCalledWith('search', expect.objectContaining({ keyword: '长'.repeat(60) }));
    });
});

// 條目欄位取自 2026-10-31 後端 `/search` type album / playlist 不帶會話的實測回答（裁剪過）。
describe('searchQqCollections', () => {
    beforeEach(() => {
        requestMock.mockReset();
    });

    it('searches albums through the backend and keys them by album mid', async () => {
        requestMock.mockResolvedValue({
            code: 200, type: 'album', page: 1, limit: 20, total: 495, more: true,
            items: [{
                albummid: '0041WVfh2vtlJE', id: 87495226, name: '太阳之子', singer: '周杰伦', singer_id: '',
                song_num: 0, publish_date: '2026-03-25',
                pic: 'http://y.gtimg.cn/music/photo_new/T002R180x180M0000041WVfh2vtlJE_1.jpg',
            }],
        });

        const page = await searchQqCollections('album', ' 周杰伦 ', 30, 0);

        expect(requestMock).toHaveBeenCalledWith('search', { keyword: '周杰伦', type: 'album', page: 1, limit: 20 });
        expect(page).toMatchObject({ total: 495, hasMore: true, nextOffset: 20 });
        expect(page.items[0]).toMatchObject({
            providerId: 'qq', id: '0041WVfh2vtlJE', type: 'album', name: '太阳之子',
            artists: [{ name: '周杰伦' }], publishedAt: Date.parse('2026-03-25'),
        });
        // 上游的 song_num 一律是 0，不當成曲目數。
        expect(page.items[0].trackCount).toBeUndefined();
    });

    it('searches playlists by dissid and leaves the numeric item type out', async () => {
        requestMock.mockResolvedValue({
            code: 200, type: 'playlist', page: 2, limit: 20, total: 299, more: false,
            items: [{
                dissid: '7039749142', dissname: '百听不厌的周杰伦', type: 0, songnum: 99, listennum: 417084720,
                nickname: '今晚月色很美', uin: '2904004371', description: '99首  今晚月色很美  4.2亿次播放  ',
                logo: 'http://qpic.y.qq.com/music_cover/abc/300?n=1',
            }],
        });

        const page = await searchQqCollections('playlist', '周杰伦', 20, 20);

        expect(requestMock).toHaveBeenCalledWith('search', { keyword: '周杰伦', type: 'playlist', page: 2, limit: 20 });
        expect(page).toMatchObject({ total: 299, hasMore: false, nextOffset: 40 });
        expect(page.items[0]).toMatchObject({
            providerId: 'qq', id: '7039749142', type: 'playlist', name: '百听不厌的周杰伦',
            trackCount: 99, playCount: 417084720, creator: { nickname: '今晚月色很美' },
        });
        expect(page.items[0].description).toBeUndefined();
    });

    it('fails on an answer without items instead of showing no results', async () => {
        requestMock.mockResolvedValue({ code: 200 });
        await expect(searchQqCollections('album', '周杰伦', 20, 0)).rejects.toMatchObject({ code: 'invalid-response' });
    });
});
