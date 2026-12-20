import { vi } from 'vitest';
import type { UnifiedSong } from '@/types';
import type { OnlineMusicProvider, ProviderCollection } from '@/types/onlineMusic';
import { getOnlineMusicProvider } from '@/services/onlineMusic/providerRegistry';
import { toHostCollection } from '@/mods/folium/registries/sourceDtos';
import { normalizeQqCollection, normalizeQqSong } from '../../../sources/qq/core/qqNormalize';
import { setBuiltinSourceRpc } from './builtinSources';
// test/unit/helpers/qqSource.ts
// QQ 音樂音源模組（sources/qq/）在單測裡的樣子，照 kugouSource.ts。兩種用法：
//   - 經註冊的模組（測試檔案寫一行 // @builtin-sources）：setupFiles（builtinSources.ts）用 core 的 createSource(測試 env)
//     經適配層註冊它，測試拿到的是宿主的 provider（qqProvider / lazyQq），走桌面版的 transport：到 main 入口的呼叫由
//     answerQqBackend 接住，照 main/index.ts 的樣子答 —— `status` 答內嵌後端的埠（請求隨後發到 http://127.0.0.1:<埠>，
//     測試照舊替換 fetch），`musicu` 答 QQ 的狀態與正文，`diagnostics` / `selfCheck` 答快照與自檢。
//   - 只測 core（transport、歸一化這些模組級的函式，常和 vi.resetModules 一起用）：createQqCore 現載 core/index.ts，用一份
//     輕量的 env 調 createSource（不註冊），預設是網頁版（VITE_QQ_API_BASE 每次現讀 process.env），desktop() 換成桌面版。
// 窗口裡的會話（opaque 的 qqmusic_session）在頁面儲存 online_provider:qq:cookie，由 signInQq 寫。

/** 註冊著的 QQ provider（適配層組裝的那一個）。 */
export const qqProvider = (): OnlineMusicProvider => {
    const provider = getOnlineMusicProvider('qq');
    if (!provider) throw new Error('[qqSource] qq 没有注册：测试文件要写一行 // @builtin-sources（helpers/builtinSources.ts），并且在用例或 beforeAll 里取');
    return provider;
};

/** 註冊著的 QQ provider，在第一次用到時才去取（內建音源在 setup 的 beforeAll 裡註冊）。 */
export const lazyQq = (): OnlineMusicProvider => new Proxy({} as OnlineMusicProvider, {
    get: (_target, key) => Reflect.get(qqProvider(), key),
});

/** 遷之前 normalizeQqSong 的宿主形狀：原始記錄經模組變成 DTO，再經宿主的 normalizeSong 變成宿主的歌。 */
export const hostQqSong = (raw: unknown): UnifiedSong => qqProvider().normalizeSong(normalizeQqSong(raw));

/** 遷之前 normalizeQqCollection 的宿主形狀：原始條目經模組變成 DTO，再按宿主的樣子換成宿主的集合。 */
export const hostQqCollection = (raw: unknown, type?: string): ProviderCollection => toHostCollection('qq', normalizeQqCollection(raw, type));

/** A host song's numeric QQ songid: the source mod keeps it in the song's data (`sourceRef.providerData.songId`). */
export const songIdOf = (song: UnifiedSong): unknown => (song.sourceRef?.kind === 'online' ? song.sourceRef.providerData?.songId : undefined);

export const QQ_SESSION_KEY = 'online_provider:qq:cookie';

/** 窗口裡存著的後端會話：給了就是登入著，null 就是沒有。 */
export const signInQq = (session: string | null = 'qqmusic_session=opaque-token'): void => {
    if (session) localStorage.setItem(QQ_SESSION_KEY, session);
    else localStorage.removeItem(QQ_SESSION_KEY);
};

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** QQ 回的非 2xx（musicu 的替身拋它）。 */
export const qqHttpAnswer = (status: number, retryAfter: string | null = null): Error => (
    Object.assign(new Error(`HTTP ${status}`), { httpStatus: status, retryAfter })
);

/** 替身的答覆照 main 入口 `musicu` 的樣子包起來：正文、QQ 回的狀態，或者問不到。 */
const musicuAnswer = async (answer: () => unknown) => {
    try {
        const body = await answer();
        return { status: 200, text: typeof body === 'string' ? body : JSON.stringify(body ?? null), retryAfter: null };
    } catch (error) {
        const { httpStatus, retryAfter } = error as { httpStatus?: unknown; retryAfter?: unknown };
        return typeof httpStatus === 'number'
            ? { status: httpStatus, text: '', retryAfter: typeof retryAfter === 'string' ? retryAfter : null }
            : { unreachable: true, message: messageOf(error) };
    }
};

export interface QqBackendStatusAnswer {
    status?: string;
    port?: number | null;
    error?: string | null;
    sessionStoreUnreadable?: boolean;
    updatedAt?: number;
}

const statusOf = (answer: QqBackendStatusAnswer) => ({
    status: answer.status ?? (answer.port === null ? 'error' : 'running'),
    port: answer.port === undefined ? 4000 : answer.port,
    error: answer.error ?? null,
    updatedAt: answer.updatedAt ?? 1,
    ...(answer.sessionStoreUnreadable === undefined ? {} : { sessionStoreUnreadable: answer.sessionStoreUnreadable }),
});

const rpcHandlersOf = (answer: QqBackendStatusAnswer) => {
    const status = vi.fn<() => unknown>(() => statusOf(answer));
    const musicu = vi.fn<(payload: unknown) => unknown>();
    const diagnostics = vi.fn<() => unknown>(() => null);
    const selfCheck = vi.fn<() => unknown>(() => null);
    const handlers = {
        status: () => status(),
        musicu: (...args: unknown[]) => musicuAnswer(() => musicu(args[0])),
        diagnostics: () => diagnostics(),
        selfCheck: () => selfCheck(),
    };
    return { status, musicu, diagnostics, selfCheck, handlers };
};

/**
 * 接住註冊著的模組到 main 入口的呼叫；交回記下每次引數的 vi.fn（`status` 預設答 port 4000 的 running，
 * mockReturnValue 換掉它；`musicu` 回的值當作 QQ 的正文，拋 qqHttpAnswer 是 QQ 回的狀態，拋別的是沒問到）。
 */
export const answerQqBackend = (answer: QqBackendStatusAnswer = {}) => {
    const { handlers, ...fns } = rpcHandlersOf(answer);
    const off = setBuiltinSourceRpc('qq', handlers);
    return { ...fns, off };
};

// 頁面儲存（folium.sources.pageStore）的樣子，直接用全域性的 localStorage：測試常把它換成一個 Map。
const localPageStore = (sourceId: string) => ({
    get: (key: string) => localStorage.getItem(`online_provider:${sourceId}:${key}`),
    set: (key: string, value: string | null) => {
        if (value === null) localStorage.removeItem(`online_provider:${sourceId}:${key}`);
        else localStorage.setItem(`online_provider:${sourceId}:${key}`, value);
    },
    keys: () => [] as string[],
});

/** 只測 core 時那一份 env 的開關。 */
export interface QqTestCore {
    /** 換成桌面版：請求經 rpc（answer 同 answerQqBackend）。交回那幾個 vi.fn。 */
    desktop(answer?: QqBackendStatusAnswer): ReturnType<typeof rpcHandlersOf>;
    /** 換回網頁版（VITE_QQ_API_BASE）。 */
    web(): void;
    /** createSource 交回的定義。 */
    def: unknown;
}

/**
 * 現載 core/index.ts，用一份輕量的 env 調 createSource（不註冊）：文字就是鍵名（帶引數的括上引數），錯是宿主的 createFoliumSourceError，
 * 頁面儲存直接讀寫全域性的 localStorage（同一個鍵；宿主的那一個在沒有 window 的環境裡什麼都不存）。預設是網頁版；`desktop` 為 true 時一開始就是桌面版。
 */
export const createQqCore = async ({ desktop = false }: { desktop?: boolean } = {}): Promise<QqTestCore> => {
    const [core, errors, folium18n, lyricProxy, sharedHelpers] = await Promise.all([
        import('../../../sources/qq/core/index'),
        import('@/mods/folium/sources/errors'),
        import('@/mods/folium/sources/i18n'),
        import('@/services/lyricProxy'),
        import('@/mods/folium/sharedHelpers'),
    ]);
    let handlers: Record<string, (...args: unknown[]) => unknown> = {};
    let isDesktop = desktop;
    // 文字就是鍵名；帶引數的在後面括上引數（explore.similar(name=某首歌)），好分得出是哪一欄。
    const i18n = folium18n.createFoliumI18n((key, params) => (params && Object.keys(params).length > 0
        ? `${key}(${Object.entries(params).map(([name, value]) => `${name}=${value}`).join(',')})`
        : key));
    const web = {
        get apiBase() {
            return typeof process !== 'undefined' ? process.env.VITE_QQ_API_BASE ?? '' : '';
        },
        relayUrl: lyricProxy.lyricProxyWebUrl,
    };
    const env = {
        modId: 'qq',
        call: async <T>(name: string, ...args: unknown[]): Promise<T> => {
            const handler = handlers[name];
            if (!handler) throw new Error(`[qqSource] core 调了 main 入口的 ${name}，测试没有接住它`);
            return JSON.parse(JSON.stringify(await handler(...args)) ?? 'null') as T;
        },
        text: (key: string, params?: Record<string, string | number>) => i18n.key(key, params),
        translate: (key: string, params?: Record<string, string | number>) => i18n.text(key, params),
        error: errors.createFoliumSourceError,
        isPureMusicText: (text: string | null | undefined) => sharedHelpers.FOLIUM_LYRICS_HELPERS.isPureMusicText(text ?? null),
        pageStore: localPageStore,
        get web() {
            return isDesktop ? undefined : web;
        },
    };
    const def = core.createSource(env);
    const result: QqTestCore = {
        desktop: (answer = {}) => {
            isDesktop = true;
            const made = rpcHandlersOf(answer);
            handlers = made.handlers;
            return made;
        },
        web: () => {
            isDesktop = false;
        },
        def,
    };
    if (desktop) result.desktop();
    return result;
};
