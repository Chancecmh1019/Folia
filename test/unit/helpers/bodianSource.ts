import { vi } from 'vitest';
import type { SongResult, UnifiedSong } from '@/types';
import type { OnlineMusicProvider, ProviderCollection, ProviderUser } from '@/types/onlineMusic';
import { getOnlineMusicProvider } from '@/services/onlineMusic/providerRegistry';
import { toHostCollection, toHostUser } from '@/mods/folium/registries/sourceDtos';
import {
    normalizeBodianCollection as toBodianCollection,
    normalizeBodianSong as toBodianSong,
    normalizeBodianUser as toBodianUser,
} from '../../../sources/bodian/client/bodianNormalize';
import { setBuiltinSourceRpc } from './builtinSources';
// test/unit/helpers/bodianSource.ts
// 波點音源模組（sources/bodian/）在單測裡的樣子：它由 setupFiles（builtinSources.ts）經適配層註冊，測試拿到的是宿主的
// provider（和桌面上 omni 拿到的同一個形狀）。到 main 入口的 `request` 由 answerBodianRequests 的 vi.fn 接住：
// 回的值當作包的 data，拋的錯當作包的 { code, message }（沒有 code 的算 invalid-response），和 bodianApiBridge.cjs 交給視窗的一樣。

/** 註冊著的波點 provider（適配層組裝的那一個）。 */
export const bodianProvider = (): OnlineMusicProvider => {
    const provider = getOnlineMusicProvider('bodian');
    if (!provider) throw new Error('[bodianSource] bodian 没有注册：测试文件要写一行 // @builtin-sources（helpers/builtinSources.ts），并且在用例或 beforeAll 里取');
    return provider;
};

/**
 * 註冊著的波點 provider 的一部分（`provider => provider.library`），在第一次用到時才去取：內建音源在 setup 的 beforeAll 裡註冊，
 * 測試檔案頂層取的時候它還不在。
 */
export const lazyBodian = <T extends object>(pick: (provider: OnlineMusicProvider) => T | undefined): T => new Proxy({} as T, {
    get: (_target, key) => {
        const part = pick(bodianProvider());
        if (!part) throw new Error(`[bodianSource] bodian 没有这一部分（取 ${String(key)} 时）`);
        return Reflect.get(part, key);
    },
});

/** 接住 client 到 main 入口的請求；交回記下每次 (operation, params) 的 vi.fn。 */
export const answerBodianRequests = () => {
    const request = vi.fn<(operation: string, params?: Record<string, unknown>) => unknown>();
    const off = setBuiltinSourceRpc('bodian', {
        request: async (...args: unknown[]) => {
            try {
                return { ok: true, data: await request(args[0] as string, args[1] as Record<string, unknown> | undefined) };
            } catch (error) {
                const failed = error as { code?: unknown; message?: unknown };
                return { ok: false, error: { code: typeof failed.code === 'string' ? failed.code : 'invalid-response', message: String(failed.message) } };
            }
        },
    });
    return { request, off };
};

/**
 * 遷之前 normalizeBodianSong 的宿主形狀：波點的原始記錄經模組變成 DTO，再經宿主的 normalizeSong 變成宿主的歌；已經是宿主的歌
 * （快取裡的）原樣交回，和遷之前一樣。
 */
export const hostBodianSong = (raw: unknown): UnifiedSong => {
    const provider = bodianProvider();
    const loose = raw as Partial<SongResult> | null;
    return provider.normalizeSong(loose?.sourceRef ? raw : toBodianSong(raw));
};

/** 遷之前 normalizeBodianCollection 的宿主形狀。 */
export const hostBodianCollection = (raw: unknown, type?: string): ProviderCollection => toHostCollection('bodian', toBodianCollection(raw, type));

/** 遷之前 normalizeBodianUser 的宿主形狀。 */
export const hostBodianUser = (raw: unknown): ProviderUser => toHostUser(toBodianUser(raw));
