// @builtin-sources
import { afterEach, describe, expect, it, vi } from 'vitest';
import { omni } from '@/services/onlineMusic/omni';
import { getOnlineMusicProvider } from '@/services/onlineMusic/providerRegistry';
import { hostQqCollection as normalizeQqCollection, hostQqSong as normalizeQqSong } from '../helpers/qqSource';
import { useOnlineProviderAccountStore } from '@/stores/useOnlineProviderAccountStore';
import { canDislikeCurrentSong } from '@/utils/playerLikeAvailability';
import type { UnifiedSong } from '@/types';

// test/unit/onlineMusic/qqOmniGates.test.ts
// QQ 能收藏歌單與專輯、能加刪歌、能紅心，卻不能不喜歡：通用介面的門控按真 provider 走一遍。

vi.mock('@/services/onlineMusic/providerAccountCache', () => ({ saveProviderAccountSnapshot: vi.fn() }));

afterEach(() => {
    vi.restoreAllMocks();
    useOnlineProviderAccountStore.setState({ accounts: {}, activeProviderId: 'qq' });
    omni.invalidateActiveRequests();
});

// GetPlaylistByUin 的自建條目帶 dirName；收藏條目沒有。
const liked = normalizeQqCollection({ tid: 7, dirId: 201, dirName: '我喜欢', songNum: 2 });
const owned = normalizeQqCollection({ tid: 70001, dirId: 5, dirName: '自建', songNum: 3 });
const ownedSystemDir = normalizeQqCollection({ tid: 70002, dirId: 5, dirType: 2, dirName: '系统目录', songNum: 3 });
const favourite = normalizeQqCollection({ tid: 80001, dirId: 36, name: '收藏的歌单', songnum: 9 });
const recommended = normalizeQqCollection({ tid: 90001, title: '推荐歌单', creator: { encrypt_uin: 'enc', nick: '别人' } });

describe('QQ collection gates', () => {
    // 「我喜歡」以前編輯不了（沒有紅心），會因此落到收藏分支，一點就是去收藏自己的 201 目錄。
    it('never offers to subscribe the account\'s own playlists, liked one included', () => {
        expect(omni.canSubscribeCollection(liked)).toBe(false);
        expect(omni.canSubscribeCollection(owned)).toBe(false);
        expect(omni.canSubscribeCollection(favourite)).toBe(true);
        expect(omni.canSubscribeCollection(recommended)).toBe(true);
        // 3.3.1 起能收藏專輯。
        expect(omni.canSubscribeCollection({ ...recommended, type: 'album' })).toBe(true);
    });

    it('edits only the ordinary playlists the backend accepts writes for', () => {
        expect(omni.canEditCollectionTracks(owned)).toBe(true);
        expect(omni.canEditCollectionTracks(ownedSystemDir)).toBe(false);
        // 「我喜歡」走紅心：刪歌就是取消紅心。
        expect(omni.canEditCollectionTracks(liked)).toBe(true);
    });

    it('offers the like button on a QQ song', () => {
        expect(omni.canLikeSong(normalizeQqSong({ mid: 'mid-a', id: 1, name: 'a', singer: [], album: {} }))).toBe(true);
    });
});

describe('QQ personal FM dislike', () => {
    // 宿主的歌要註冊著的 provider 來做，所以到用例裡才做。
    const qqSong = () => normalizeQqSong({ mid: 'mid-a', id: 1, name: 'a', singer: [], album: {} });

    // qq-music-api 3.3.6 起 QQ 有歌曲不喜歡（拉進黑名單），垃圾桶可以用；沒有 dislike 的平臺仍置灰。
    it('lets the FM trash dislike a QQ song, and greys it out for a provider without dislike', () => {
        expect(canDislikeCurrentSong(qqSong())).toBe(true);
        expect(canDislikeCurrentSong(null)).toBe(false);
        const bodianSong: UnifiedSong = { id: 1, name: 'b', artists: [], album: { id: '', name: '' }, durationMs: 1,
            sourceRef: { kind: 'online', providerId: 'bodian', mediaId: '1' } };
        // 波點是註冊著的音源模組（檔案頭的 @builtin-sources），所以「置灰」測的是「有平臺、沒有 dislike」，不是「平臺不在」。
        expect(getOnlineMusicProvider('bodian')).toBeTruthy();
        expect(canDislikeCurrentSong(bodianSong)).toBe(false);
    });
});

describe('home feed sections', () => {
    const qqRecommendations = () => getOnlineMusicProvider('qq')!.recommendations!;

    // 日推被上游拒絕不該把 FM 卡和推薦歌單一起拖下去。
    it('keeps the other sections when one fails', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => { });
        vi.spyOn(qqRecommendations(), 'getPersonalFm').mockResolvedValue([]);
        vi.spyOn(qqRecommendations(), 'getDailySongs').mockRejectedValue(new Error('recommendation.rejected'));
        vi.spyOn(qqRecommendations(), 'getRecommendedCollections').mockResolvedValue([recommended]);
        useOnlineProviderAccountStore.getState().setActiveProviderId('qq');

        await expect(omni.getHomeFeed()).resolves.toEqual({ personalFm: [], dailySongs: [], recommendedCollections: [recommended], partial: true });
        expect(console.warn).toHaveBeenCalledWith('[Omni] Home feed section failed', expect.objectContaining({ providerId: 'qq' }));
    });

    it('reports a complete feed without the partial flag', async () => {
        vi.spyOn(qqRecommendations(), 'getPersonalFm').mockResolvedValue([]);
        vi.spyOn(qqRecommendations(), 'getDailySongs').mockResolvedValue([]);
        vi.spyOn(qqRecommendations(), 'getRecommendedCollections').mockResolvedValue([]);
        useOnlineProviderAccountStore.getState().setActiveProviderId('qq');

        expect(await omni.getHomeFeed()).not.toHaveProperty('partial');
    });

    // 作廢不是某一塊的失敗：一塊被中止，整次照常作廢，資源也就不會把空塊當成讀到的結果。
    it('aborts the whole feed when one section was aborted', async () => {
        const abort = new DOMException('aborted', 'AbortError');
        vi.spyOn(qqRecommendations(), 'getPersonalFm').mockResolvedValue([]);
        vi.spyOn(qqRecommendations(), 'getDailySongs').mockRejectedValue(abort);
        vi.spyOn(qqRecommendations(), 'getRecommendedCollections').mockResolvedValue([]);
        useOnlineProviderAccountStore.getState().setActiveProviderId('qq');

        await expect(omni.getHomeFeed()).rejects.toBe(abort);
    });

    it('fails only when every section failed', async () => {
        const failure = new Error('offline');
        vi.spyOn(qqRecommendations(), 'getPersonalFm').mockRejectedValue(failure);
        vi.spyOn(qqRecommendations(), 'getDailySongs').mockRejectedValue(new Error('offline too'));
        vi.spyOn(qqRecommendations(), 'getRecommendedCollections').mockRejectedValue(new Error('offline as well'));
        useOnlineProviderAccountStore.getState().setActiveProviderId('qq');

        await expect(omni.getHomeFeed()).rejects.toBe(failure);
    });
});
