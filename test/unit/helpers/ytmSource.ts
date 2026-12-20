import { vi } from 'vitest';
import type { UnifiedSong } from '@/types';
import type { OnlineMusicProvider, ProviderCollection, ProviderUser } from '@/types/onlineMusic';
import { getOnlineMusicProvider } from '@/services/onlineMusic/providerRegistry';
import { toHostCollection, toHostUser } from '@/mods/folium/registries/sourceDtos';
import {
    normalizeYtmCollection as toYtmCollection,
    normalizeYtmSong as toYtmSong,
    normalizeYtmUser as toYtmUser,
} from '../../../sources/ytm/client/ytmNormalize';
import { setBuiltinSourceRpc } from './builtinSources';
// test/unit/helpers/ytmSource.ts
// YouTube Music 音源模組（sources/ytm/）在單測裡的樣子，照 bodianSource.ts：它由 setupFiles（builtinSources.ts）經適配層註冊，
// 測試拿到的是宿主的 provider。到 main 入口的 `request` 由 answerYtmRequests 的 vi.fn 接住：回的值當作橋的 data，拋的錯當作橋的
// { code, message, reason? }（沒有 code 的算 invalid-response），和 ytmApiBridge.cjs 交給視窗的一樣。

/** 註冊著的 YouTube Music provider（適配層組裝的那一個）。 */
export const ytmProvider = (): OnlineMusicProvider => {
    const provider = getOnlineMusicProvider('ytm');
    if (!provider) throw new Error('[ytmSource] ytm 没有注册：测试文件要写一行 // @builtin-sources（helpers/builtinSources.ts），并且在用例或 beforeAll 里取');
    return provider;
};

/** 註冊著的 YouTube Music provider 本身，在第一次用到時才去取（內建音源在 setup 的 beforeAll 裡註冊）。 */
export const lazyYtmProvider = (): OnlineMusicProvider => new Proxy({} as OnlineMusicProvider, {
    get: (_target, key) => Reflect.get(ytmProvider(), key),
    has: (_target, key) => Reflect.has(ytmProvider(), key),
});

/** 橋拒絕時交給視窗的錯：code、原話，以及它自己說的原因（有的時候）。 */
export const ytmRefusal = (code: string, message: string, reason?: string) => (
    Object.assign(new Error(message), { code, ...(reason ? { reason } : {}) })
);

// 用方法的寫法宣告，引數按雙向比較：測試的替身可以把 params 寫成它自己讀的形狀（{ continuation?: string } 之類）。
interface YtmRequestAnswer { answer(operation: string, params: Record<string, unknown>): unknown }

/** 接住 client 到 main 入口的請求；交回記下每次 (operation, params) 的 vi.fn。 */
export const answerYtmRequests = () => {
    const request = vi.fn<YtmRequestAnswer['answer']>();
    const off = setBuiltinSourceRpc('ytm', {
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

/** 遷之前 normalizeYtmSong 的宿主形狀：橋的行經模組變成 DTO，再經宿主的 normalizeSong 變成宿主的歌。 */
export const hostYtmSong = (raw: unknown): UnifiedSong => ytmProvider().normalizeSong(toYtmSong(raw));

/** 遷之前 normalizeYtmCollection 的宿主形狀。 */
export const hostYtmCollection = (raw: unknown, type?: string): ProviderCollection => toHostCollection('ytm', toYtmCollection(raw, type));

/** 遷之前 normalizeYtmUser 的宿主形狀。 */
export const hostYtmUser = (raw: unknown): ProviderUser => toHostUser(toYtmUser(raw));
