import { vi } from 'vitest';
import type { UnifiedSong } from '@/types';
import type { OnlineMusicProvider } from '@/types/onlineMusic';
import { getOnlineMusicProvider } from '@/services/onlineMusic/providerRegistry';
import { normalizeKugouSong } from '../../../sources/kugou/core/kugouProvider';
import { setBuiltinSourceRpc } from './builtinSources';
// test/unit/helpers/kugouSource.ts
// 酷狗音源模組（sources/kugou/）在單測裡的樣子，照 bodianSource.ts：它由 setupFiles（builtinSources.ts）用 core 的
// createSource(測試 env) 經適配層註冊，測試拿到的是宿主的 provider，走桌面版的 transport。到 main 入口的三個呼叫由
// answerKugouRequests 的 vi.fn 接住，照 main/index.ts 的樣子答：
//   - request：回的值當作橋的 data（{ ok: true, data }），拋的錯的 message 當作橋的那一行（{ ok: false, message }）；
//     其中 song_url_new（VIP 的播放地址）另由 songUrlNew 接住，預設照橋在沒有 VIP 憑據時那樣答（沒有地址），
//     這樣 request 的次數和順序仍是 /song/url 那一串；
//   - anonymousSearch / legacyPlayInfo：回的值當作酷狗的正文（{ status: 200, bodyText }）；拋的錯帶 httpStatus 時是酷狗回的
//     那個狀態，不帶時是 main 沒能問到（{ unreachable: true, message }）。
// 窗口裡的賬號 id 提示在頁面儲存（online_provider:kugou:userid），由 signInKugouHint 寫。

/** 註冊著的酷狗 provider（適配層組裝的那一個）。 */
export const kugouProvider = (): OnlineMusicProvider => {
    const provider = getOnlineMusicProvider('kugou');
    if (!provider) throw new Error('[kugouSource] kugou 没有注册：测试文件要写一行 // @builtin-sources（helpers/builtinSources.ts），并且在用例或 beforeAll 里取');
    return provider;
};

/** 註冊著的酷狗 provider，在第一次用到時才去取（內建音源在 setup 的 beforeAll 裡註冊）。 */
export const lazyKugou = (): OnlineMusicProvider => new Proxy({} as OnlineMusicProvider, {
    get: (_target, key) => Reflect.get(kugouProvider(), key),
});

/** 遷之前 normalizeKugouSong 的宿主形狀：原始記錄經模組變成 DTO，再經宿主的 normalizeSong 變成宿主的歌。 */
export const hostKugouSong = (raw: unknown): UnifiedSong => kugouProvider().normalizeSong(normalizeKugouSong(raw));

/** 窗口裡的賬號 id 提示（桌面版 transport 的 userid）：給了就是登入著，'' 或 null 就是沒有。 */
export const signInKugouHint = (userId: string | null): void => {
    const key = 'online_provider:kugou:userid';
    if (userId) localStorage.setItem(key, userId);
    else localStorage.removeItem(key);
};

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** 酷狗回的非 2xx（anonymousSearch / legacyPlayInfo 的替身拋它）。 */
export const kugouHttpAnswer = (status: number): Error => Object.assign(new Error(`HTTP ${status}`), { httpStatus: status });

const plainAnswer = async (answer: () => unknown) => {
    try {
        const body = await answer();
        return { status: 200, bodyText: JSON.stringify(body ?? null) };
    } catch (error) {
        const status = (error as { httpStatus?: unknown }).httpStatus;
        return typeof status === 'number' ? { status, bodyText: '' } : { unreachable: true, message: messageOf(error) };
    }
};

/** 橋在會話沒有 VIP 憑據時給 song_url_new 的回答（kugouApiBridge.cjs）。 */
export const KUGOU_NO_VIP_CREDENTIAL_ANSWER = { status: 0, data: null, vip_credential: false };

/** 接住 client 到 main 入口的三個呼叫；交回記下每次引數的 vi.fn。 */
export const answerKugouRequests = () => {
    const request = vi.fn<(operation: string, params: Record<string, unknown>) => unknown>();
    const songUrlNew = vi.fn<(params: Record<string, unknown>) => unknown>(() => KUGOU_NO_VIP_CREDENTIAL_ANSWER);
    const anonymousSearch = vi.fn<(keyword: string, page: number, pagesize: number) => unknown>();
    const legacyPlayInfo = vi.fn<(hash: string) => unknown>();
    const off = setBuiltinSourceRpc('kugou', {
        request: async (...args: unknown[]) => {
            try {
                const params = (args[1] ?? {}) as Record<string, unknown>;
                const data = args[0] === 'song_url_new' ? await songUrlNew(params) : await request(args[0] as string, params);
                return { ok: true, data };
            } catch (error) {
                return { ok: false, message: messageOf(error) };
            }
        },
        anonymousSearch: (...args: unknown[]) => plainAnswer(() => anonymousSearch(args[0] as string, args[1] as number, args[2] as number)),
        legacyPlayInfo: (...args: unknown[]) => plainAnswer(() => legacyPlayInfo(args[0] as string)),
    });
    return { request, songUrlNew, anonymousSearch, legacyPlayInfo, off };
};
