// @builtin-sources
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// test/unit/onlineMusic/qq.recommendations!.test.ts
// 推薦路由的響應形狀取自 qq-music-api 3.3.0 的使用文件（docs/README.md「猜您喜歡、電臺與推薦歌單」）；數字與名字是虛構示例。
// 經註冊著的 QQ 音源模組跑（helpers/qqSource.ts），讀到的是宿主的形狀。

const requestMock = vi.hoisted(() => vi.fn());
const transportState = vi.hoisted(() => ({ hasSession: true }));

vi.mock('../../../sources/qq/core/qqTransport', async importOriginal => ({
    ...await importOriginal<object>(),
    hasQqSession: () => transportState.hasSession,
    hasUsableQqSession: () => transportState.hasSession,
    requestQq: requestMock,
}));

import { OnlineProviderError } from '@/types/onlineMusic';
import { lazyQq, songIdOf } from '../helpers/qqSource';
import { resetQqPersonalFmPage } from '../../../sources/qq/core/qqRecommendations';

const qq = lazyQq();

const song = (mid: string, id: number) => ({
    mid,
    id,
    name: `歌 ${mid}`,
    singer: [{ mid: 'singer-mid', name: '歌手' }],
    album: { mid: 'album-mid', name: '专辑' },
    file: { media_mid: `${mid}-media` },
    interval: 200,
});

const emptyAnswer = () => new OnlineProviderError('network', 'QQMusicApi user_daily_songs failed: HTTP 422', 'qq', { errorKey: 'resource.not-found' }, 422);
const missingRoute = () => new OnlineProviderError('unsupported', 'QQMusicApi has no user_daily_songs route', 'qq', undefined, 404);
const upstreamFailure = () => new OnlineProviderError('network', 'QQMusicApi failed: HTTP 502', 'qq', { errorKey: 'recommendation.rejected' }, 502);

describe('QQ recommendations', () => {
    beforeEach(() => {
        requestMock.mockReset();
        transportState.hasSession = true;
        resetQqPersonalFmPage();
        vi.spyOn(console, 'warn').mockImplementation(() => { });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('daily songs', () => {
        it('reads today\'s songs onto songmid identity', async () => {
            requestMock.mockResolvedValueOnce({ code: 200, songs: [song('mid-a', 101), song('mid-b', 102)] });

            const songs = await qq.recommendations!.getDailySongs!();

            expect(requestMock).toHaveBeenCalledWith('user_daily_songs');
            // 宿主的歌 id 是數字 songid（給別的模組的 FoliumSong.id 照舊），播放鍵 mediaId 是 songmid。
            expect(songs.map(item => [item.id, songIdOf(item), item.sourceRef?.kind === 'online' ? item.sourceRef.mediaId : null]))
                .toEqual([['101', 101, 'mid-a'], ['102', 102, 'mid-b']]);
        });

        // 這幾條都要登入：沒有會話就不發請求，一個 401 只會把空會話再清一遍。
        it('asks nothing without a session', async () => {
            transportState.hasSession = false;
            await expect(qq.recommendations!.getDailySongs!()).resolves.toEqual([]);
            expect(requestMock).not.toHaveBeenCalled();
        });

        it('treats 422 (no data) and a backend without the route as an empty day', async () => {
            requestMock.mockRejectedValueOnce(emptyAnswer()).mockRejectedValueOnce(missingRoute());
            await expect(qq.recommendations!.getDailySongs!()).resolves.toEqual([]);
            await expect(qq.recommendations!.getDailySongs!()).resolves.toEqual([]);
        });

        it('surfaces a real failure so the daily view can say so', async () => {
            requestMock.mockRejectedValueOnce(upstreamFailure());
            await expect(qq.recommendations!.getDailySongs!()).rejects.toMatchObject({ httpStatus: 502 });
        });
    });

    describe('personal FM', () => {
        // 批內去重；跨批的重複由續歌的地方按佇列去掉（utils/fmQueue）。官方客戶端每續一批頁碼加一，這裡也是。
        it('hands out a batch without repeats inside it, and asks the next page for the next batch', async () => {
            requestMock
                .mockResolvedValueOnce({ code: 200, station: 'personal-fm', page: 1, songs: [song('a', 1), song('b', 2), song('a', 1)], more: true, nextPage: 2 })
                .mockResolvedValueOnce({ code: 200, station: 'personal-fm', page: 1, songs: [song('b', 2), song('c', 3)], more: true, nextPage: 2 });

            const first = await qq.recommendations!.getPersonalFm!();
            const second = await qq.recommendations!.getPersonalFm!();

            expect(first.map(item => item.qqMid)).toEqual(['a', 'b']);
            expect(second.map(item => item.qqMid)).toEqual(['b', 'c']);
            expect(requestMock.mock.calls).toEqual([
                ['user_personal_fm', { page: 1 }],
                ['user_personal_fm', { page: 2 }],
            ]);
        });

        it('asks the same page again after a failed or empty batch, wraps after page 100 and starts over on reset', async () => {
            requestMock
                .mockRejectedValueOnce(upstreamFailure())
                .mockRejectedValueOnce(emptyAnswer())
                .mockResolvedValue({ code: 200, songs: [song('a', 1)] });

            await qq.recommendations!.getPersonalFm!();
            await qq.recommendations!.getPersonalFm!();
            await qq.recommendations!.getPersonalFm!();
            expect(requestMock.mock.calls.map(call => (call[1] as { page: number }).page)).toEqual([1, 1, 1]);

            for (let page = 2; page <= 100; page += 1) await qq.recommendations!.getPersonalFm!();
            requestMock.mockClear();
            await qq.recommendations!.getPersonalFm!();
            expect(requestMock).toHaveBeenLastCalledWith('user_personal_fm', { page: 1 });

            await qq.recommendations!.getPersonalFm!();
            resetQqPersonalFmPage();
            await qq.recommendations!.getPersonalFm!();
            expect(requestMock).toHaveBeenLastCalledWith('user_personal_fm', { page: 1 });
        });

        // 重設（換賬號、登出）之前就在路上的那一批是上一個賬號的：回來時不推頁碼，也不交出去。
        it('drops a batch that comes back after a reset, without moving the page', async () => {
            let release!: (value: unknown) => void;
            requestMock
                .mockImplementationOnce(() => new Promise(resolve => { release = resolve; }))
                .mockResolvedValue({ code: 200, songs: [song('new', 2)] });

            const pending = qq.recommendations!.getPersonalFm!();
            await vi.waitFor(() => expect(release).toBeDefined());
            resetQqPersonalFmPage();
            release({ code: 200, songs: [song('old', 1)] });

            await expect(pending).resolves.toEqual([]);
            await qq.recommendations!.getPersonalFm!();
            expect(requestMock.mock.calls.map(call => (call[1] as { page: number }).page)).toEqual([1, 1]);
        });

        it('asks nothing without a session', async () => {
            transportState.hasSession = false;
            await expect(qq.recommendations!.getPersonalFm!()).resolves.toEqual([]);
            expect(requestMock).not.toHaveBeenCalled();
        });

        it('treats 422 (an empty batch) as no songs without asking again', async () => {
            requestMock.mockRejectedValueOnce(emptyAnswer());
            await expect(qq.recommendations!.getPersonalFm!()).resolves.toEqual([]);
            expect(requestMock).toHaveBeenCalledTimes(1);
        });

        // 3.3.6 之前的後端沒有私人 FM 路由（404）：照舊讀猜您喜歡，FM 不因換了後端就斷。
        it('falls back to guess-you-like on a backend without the personal FM route', async () => {
            requestMock
                .mockRejectedValueOnce(missingRoute())
                .mockResolvedValueOnce({ code: 200, songs: [song('d', 4)] });

            const songs = await qq.recommendations!.getPersonalFm!();

            expect(songs.map(item => item.qqMid)).toEqual(['d']);
            expect(requestMock.mock.calls).toEqual([['user_personal_fm', { page: 1 }], ['user_guess_you_like']]);
        });

        // 與波點的 FM 一樣：上游拒絕（22006）只是這次沒有歌，不讓首頁電臺整塊失敗。
        it('turns a failed batch into no songs', async () => {
            requestMock.mockRejectedValueOnce(upstreamFailure());
            await expect(qq.recommendations!.getPersonalFm!()).resolves.toEqual([]);
            expect(console.warn).toHaveBeenCalledWith('[QQProvider] personal-fm:failed', expect.objectContaining({ name: 'OnlineProviderError' }));
        });
    });

    describe('daily songs history', () => {
        // 日期照後端給的順序，可能不連續；不在這裡按日曆補日子。
        it('reads the dates the backend lists, in its order', async () => {
            requestMock.mockResolvedValueOnce({ code: 200, dates: ['2026-11-01', '2026-10-27', 20261020, ''] });

            await expect(qq.recommendations!.getHistoryDates!()).resolves.toEqual(['2026-11-01', '2026-10-27']);
            expect(requestMock).toHaveBeenCalledWith('user_daily_history_dates');
        });

        it('reads the songs of a date, given as text or as an entry', async () => {
            requestMock
                .mockResolvedValueOnce({ code: 200, date: '2026-10-27', songs: [song('h-a', 201), song('h-b', 202)] })
                .mockResolvedValueOnce({ code: 200, date: '2026-11-01', songs: [song('h-c', 203)] });

            const byText = await qq.recommendations!.getHistorySongs!('2026-10-27');
            const byEntry = await qq.recommendations!.getHistorySongs!({ id: '2026-11-01', label: '2026-11-01' });

            expect(byText.map(item => [item.id, songIdOf(item)])).toEqual([['201', 201], ['202', 202]]);
            expect(byEntry.map(item => item.qqMid)).toEqual(['h-c']);
            expect(requestMock.mock.calls).toEqual([
                ['user_daily_history', { date: '2026-10-27' }],
                ['user_daily_history', { date: '2026-11-01' }],
            ]);
        });

        it('asks nothing without a session', async () => {
            transportState.hasSession = false;
            await expect(qq.recommendations!.getHistoryDates!()).resolves.toEqual([]);
            await expect(qq.recommendations!.getHistorySongs!('2026-10-27')).resolves.toEqual([]);
            expect(requestMock).not.toHaveBeenCalled();
        });

        // 422 是沒有日期或這天沒有歌；舊後端沒有這兩條路由回 404。都當空，不算失敗。
        it('treats 422 and a backend without the routes as nothing to show', async () => {
            requestMock
                .mockRejectedValueOnce(emptyAnswer())
                .mockRejectedValueOnce(missingRoute())
                .mockRejectedValueOnce(emptyAnswer())
                .mockRejectedValueOnce(missingRoute());
            await expect(qq.recommendations!.getHistoryDates!()).resolves.toEqual([]);
            await expect(qq.recommendations!.getHistoryDates!()).resolves.toEqual([]);
            await expect(qq.recommendations!.getHistorySongs!('2026-10-27')).resolves.toEqual([]);
            await expect(qq.recommendations!.getHistorySongs!('2026-10-27')).resolves.toEqual([]);
        });

        it('surfaces a real failure', async () => {
            requestMock.mockRejectedValueOnce(upstreamFailure()).mockRejectedValueOnce(upstreamFailure());
            await expect(qq.recommendations!.getHistoryDates!()).rejects.toMatchObject({ httpStatus: 502 });
            await expect(qq.recommendations!.getHistorySongs!('2026-10-27')).rejects.toMatchObject({ httpStatus: 502 });
        });
    });

    // 手機上私人 FM、猜您喜歡、其他電臺與每日 30 首的「不喜歡」都是把這首歌拉進黑名單，不帶電臺或歌單的上下文。
    describe('dislike a song', () => {
        const confirmed = { code: 200, accepted: true, verified: true, verification: 'confirmed', writeAttempted: true, coverage: 'first-page', complete: false, results: [] };

        it('puts the song on the blacklist once and hands back no replacement', async () => {
            vi.spyOn(console, 'info').mockImplementation(() => { });
            requestMock.mockResolvedValue(confirmed);

            await expect(qq.recommendations!.dislikeSong!(101)).resolves.toEqual({ removed: true });
            await expect(qq.recommendations!.dislikeSong!('102')).resolves.toEqual({ removed: true });
            expect(requestMock.mock.calls).toEqual([
                ['user_blacklist_add', {}, { songs: ['101'] }],
                ['user_blacklist_add', {}, { songs: ['102'] }],
            ]);
        });

        // 後端只認數字 songid；沒有數字 id 的條目送去也只會被拒，乾脆不送。
        it('sends nothing for a song without a numeric id', async () => {
            await expect(qq.recommendations!.dislikeSong!('0039MnYb0qxYhV')).rejects.toMatchObject({ code: 'invalid-response' });
            expect(requestMock).not.toHaveBeenCalled();
        });

        // 上游收下了、只是首屏沒讀到：算成功（報失敗只會讓人再寫一次），也不再送一次。
        it('counts an accepted write the first page did not show as done, without resending', async () => {
            vi.spyOn(console, 'info').mockImplementation(() => { });
            requestMock.mockResolvedValueOnce({ ...confirmed, verified: false, verification: 'unconfirmed' });
            await expect(qq.recommendations!.dislikeSong!(101)).resolves.toEqual({ removed: true });
            expect(requestMock).toHaveBeenCalledTimes(1);
            expect(console.info).toHaveBeenCalledWith('[QQProvider] dislike:accepted', { verified: false });
        });

        // 寫入收下了、核對的那一讀失敗（非 2xx 的錯誤體裡帶 writeAttempted 與 accepted）：同樣算成功。
        it('counts an accepted write whose read-back failed as done', async () => {
            requestMock.mockRejectedValueOnce(new OnlineProviderError('network', 'QQMusicApi request failed: 502', 'qq', {
                writeAttempted: true, accepted: true, verified: false, verification: 'unconfirmed', retryable: false,
            }, 502));
            await expect(qq.recommendations!.dislikeSong!(101)).resolves.toEqual({ removed: true });
            expect(requestMock).toHaveBeenCalledTimes(1);
        });

        // 上游沒有收下（回包裡既沒核對也沒收下，或寫了但沒被接受）：報失敗，不再送一次。
        it('fails without resending when the write was not accepted', async () => {
            requestMock.mockResolvedValueOnce({ code: 200, verified: false });
            await expect(qq.recommendations!.dislikeSong!(101)).rejects.toMatchObject({ code: 'invalid-response' });
            requestMock.mockRejectedValueOnce(new OnlineProviderError('network', 'QQMusicApi request failed: 502', 'qq', {
                writeAttempted: true, accepted: false, verified: false,
            }, 502));
            await expect(qq.recommendations!.dislikeSong!(102)).rejects.toMatchObject({ httpStatus: 502 });
            expect(requestMock).toHaveBeenCalledTimes(2);
            expect(console.warn).toHaveBeenCalledWith('[QQProvider] dislike:failed', expect.objectContaining({ name: 'OnlineProviderError' }));
        });

        it('passes a backend failure on without resending', async () => {
            requestMock.mockRejectedValueOnce(upstreamFailure());
            await expect(qq.recommendations!.dislikeSong!(101)).rejects.toMatchObject({ httpStatus: 502 });
            expect(requestMock).toHaveBeenCalledTimes(1);
        });
    });

    describe('recommended playlists', () => {
        const PLAYLIST = {
            tid: 90001,
            title: '示例歌单',
            desc: '示例简介',
            picurl: 'https://img.example.test/cover.jpg',
            songnum: 30,
            play_cnt: 4321,
            creator: { uin: 'demo-creator', encrypt_uin: 'demo-encrypted-id', nick: '示例创建者' },
        };

        it('reads the playlists with their description, play count and creator, anonymously when signed out', async () => {
            transportState.hasSession = false;
            requestMock.mockResolvedValueOnce({ code: 200, playlists: [PLAYLIST, { tid: 0, title: '' }], more: true });

            const collections = await qq.recommendations!.getRecommendedCollections!(35);

            expect(requestMock).toHaveBeenCalledWith('recommend_playlists', { limit: 35 });
            expect(collections).toEqual([{
                providerId: 'qq',
                id: '90001',
                name: '示例歌单',
                type: 'playlist',
                coverUrl: 'https://img.example.test/cover.jpg',
                description: '示例简介',
                trackCount: 30,
                playCount: 4321,
                creator: { id: 'demo-encrypted-id', nickname: '示例创建者' },
                providerData: { tid: 90001 },
            }]);
        });

        it('clamps the page size to what the backend accepts', async () => {
            requestMock.mockResolvedValue({ code: 200, playlists: [] });
            await qq.recommendations!.getRecommendedCollections!(500);
            await qq.recommendations!.getRecommendedCollections!(0);
            expect(requestMock.mock.calls.filter(call => call[0] === 'recommend_playlists').map(call => call[1])).toEqual([{ limit: 60 }, { limit: 1 }]);
        });

        // 首頁三塊推薦一起取：推薦歌單失敗不該把 FM 與日推一起拖下去。
        it('degrades to no playlists when the request fails', async () => {
            const failures = [upstreamFailure(), emptyAnswer()];
            requestMock.mockImplementation(async (operation: string) => {
                if (operation === 'recommend_playlists') throw failures.shift();
                return { code: 200, primaryModes: [], scenes: [] };
            });
            // Only the station card of Guess You Like is left, which comes from elsewhere.
            const playlistsOf = (collections: { personalFm?: unknown }[]) => collections.filter(collection => !collection.personalFm);
            expect(playlistsOf(await qq.recommendations!.getRecommendedCollections!(10))).toEqual([]);
            expect(playlistsOf(await qq.recommendations!.getRecommendedCollections!(10))).toEqual([]);
            expect(console.warn).toHaveBeenCalledTimes(1);
        });
    });
});
