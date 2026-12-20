import { vi } from 'vitest';
import type { OnlineMusicProvider } from '@/types/onlineMusic';
import { getOnlineMusicProvider } from '@/services/onlineMusic/providerRegistry';
import { setBuiltinSourceRpc } from './builtinSources';
// test/unit/helpers/fnmusicSource.ts
// 飛牛音源模組（sources/fnmusic/）在單測裡的樣子，照 bodianSource.ts：它由 setupFiles（builtinSources.ts）經適配層註冊，測試
// 拿到的是宿主的 provider。到 main 入口的 `request` 由 answerFnMusicRequests 的 vi.fn 接住：它回的就是橋的答覆
// （{ ok, data } 或 { ok: false, status?, error }），和 fnmusicApiBridge.cjs 交給視窗的一樣。

/** 註冊著的飛牛 provider（適配層組裝的那一個）。 */
export const fnmusicProvider = (): OnlineMusicProvider => {
    const provider = getOnlineMusicProvider('fnmusic');
    if (!provider) throw new Error('[fnmusicSource] fnmusic 没有注册：测试文件要写一行 // @builtin-sources（helpers/builtinSources.ts），并且在用例或 beforeAll 里取');
    return provider;
};

/** 接住 client 到 main 入口的請求；交回記下每次 (operation, params) 的 vi.fn，預設答 { ok: true, data: null }。 */
export const answerFnMusicRequests = () => {
    const request = vi.fn<(operation: string, params?: Record<string, unknown>) => unknown>()
        .mockResolvedValue({ ok: true, data: null });
    const off = setBuiltinSourceRpc('fnmusic', {
        request: (...args: unknown[]) => request(args[0] as string, args[1] as Record<string, unknown> | undefined),
    });
    return { request, off };
};
