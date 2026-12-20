import { vi } from 'vitest';
import type { UnifiedSong } from '@/types';
import type { OnlineMusicProvider, ProviderCollection } from '@/types/onlineMusic';
import { getOnlineMusicProvider } from '@/services/onlineMusic/providerRegistry';
import { toHostCollection, toHostSong } from '@/mods/folium/registries/sourceDtos';
import { spotifyAlbumOf, spotifyArtistOf, spotifyPlaylistOf, spotifySongOf } from '../../../sources/spotify/client/spotifyNormalize';
import type { SpotifyAlbum, SpotifyArtistRow, SpotifyPlaylist, SpotifyTrack } from '../../../sources/spotify/client/spotifyNormalize';
import { setBuiltinSourceRpc } from './builtinSources';
// test/unit/helpers/spotifySource.ts
// Spotify 音源模組（sources/spotify/）在單測裡的樣子，照 ytmSource.ts：它由 setupFiles（builtinSources.ts）經適配層註冊，
// 測試拿到的是宿主的 provider。到 main 入口的 `request` 由 answerSpotifyRequests 的 vi.fn 接住：回的值當作橋的 data，拋的錯當作橋的
// { code, message, reason? }（沒有 code 的算 invalid-response），和 spotifyApiBridge.cjs 交給視窗的一樣。

const SOURCE_ID = 'spotify';

/** 註冊著的 Spotify provider（適配層組裝的那一個）。 */
export const spotifyProvider = (): OnlineMusicProvider => {
    const provider = getOnlineMusicProvider(SOURCE_ID);
    if (!provider) throw new Error('[spotifySource] spotify 没有注册：测试文件要写一行 // @builtin-sources（helpers/builtinSources.ts），并且在用例或 beforeAll 里取');
    return provider;
};

/** 註冊著的 Spotify provider 本身，在第一次用到時才去取（內建音源在 setup 的 beforeAll 裡註冊）。 */
export const lazySpotifyProvider = (): OnlineMusicProvider => new Proxy({} as OnlineMusicProvider, {
    get: (_target, key) => Reflect.get(spotifyProvider(), key),
    has: (_target, key) => Reflect.has(spotifyProvider(), key),
});

/** 橋拒絕時交給視窗的錯：code、原話，以及它自己說的原因（有的時候）。 */
export const spotifyRefusal = (code: string, message: string, reason?: string) => (
    Object.assign(new Error(message), { code, ...(reason ? { reason } : {}) })
);

// 用方法的寫法宣告，引數按雙向比較：測試的替身可以把 params 寫成它自己讀的形狀。
interface SpotifyRequestAnswer { answer(operation: string, params: Record<string, unknown>): unknown }

/** 接住 client 到 main 入口的請求；交回記下每次 (operation, params) 的 vi.fn。 */
export const answerSpotifyRequests = () => {
    const request = vi.fn<SpotifyRequestAnswer['answer']>();
    const off = setBuiltinSourceRpc(SOURCE_ID, {
        request: async (...args: unknown[]) => {
            try {
                return { ok: true, data: await request(args[0] as string, (args[1] ?? {}) as Record<string, unknown>) ?? null };
            } catch (error) {
                const failed = error as { code?: unknown; message?: unknown; reason?: unknown };
                return { ok: false, error: {
                    code: typeof failed.code === 'string' ? failed.code : 'invalid-response', message: String(failed.message),
                    ...(typeof failed.reason === 'string' ? { reason: failed.reason } : {}),
                } };
            }
        },
    });
    return { request, off };
};

/** 遷之前 normalizeSpotifySong 的宿主形狀：查詢答覆裡的一行經模組變成 DTO，再經適配層變成宿主的歌。不是歌的行拋錯。 */
export const hostSpotifySong = (raw: unknown): UnifiedSong => {
    const song = spotifySongOf(raw as SpotifyTrack);
    if (!song) throw new Error('[spotifySource] the row is not a song');
    return toHostSong(SOURCE_ID, song);
};

/** 遷之前 normalizeSpotifyCollection 的宿主形狀：按 `type` 讀一行歌單、專輯或歌手。 */
export const hostSpotifyCollection = (raw: unknown, type: 'playlist' | 'album' | 'artist'): ProviderCollection => {
    const collection = type === 'album' ? spotifyAlbumOf(raw as SpotifyAlbum)
        : type === 'artist' ? spotifyArtistOf(raw as SpotifyArtistRow)
            : spotifyPlaylistOf(raw as SpotifyPlaylist);
    if (!collection) throw new Error(`[spotifySource] the row is not a ${type}`);
    return toHostCollection(SOURCE_ID, collection);
};
