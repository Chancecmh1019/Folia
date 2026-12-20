import { vi } from 'vitest';
import type { UnifiedSong } from '@/types';
import type { ModRuntimeInfo } from '@/mods/types';
import type { OnlineMusicProvider, ProviderCollection } from '@/types/onlineMusic';
import { getOnlineMusicProvider } from '@/services/onlineMusic/providerRegistry';
import { registerFoliumSource, sourcesRegistry } from '@/mods/folium/registries/sources';
import { toHostCollection, toHostSong } from '@/mods/folium/registries/sourceDtos';
import { createFoliumI18n } from '@/mods/folium/sources/i18n';
import { createAppleMusicSource } from '../../../sources/appleMusic/client/appleMusicProvider';
import {
    normalizeAppleMusicCatalogCollection,
    normalizeAppleMusicLibraryAlbum,
    normalizeAppleMusicPlaylist,
    normalizeAppleMusicSong,
} from '../../../sources/appleMusic/client/appleMusicNormalize';
import { setBuiltinSourceRpc } from './builtinSources';
// test/unit/helpers/appleMusicSource.ts
// Apple Music 音源模組（sources/appleMusic/）在單測裡的樣子，照 ytmSource.ts / fnmusicSource.ts：它由 setupFiles（builtinSources.ts）
// 經適配層註冊，測試拿到的是宿主的 provider。到 main 入口的 `request` 由 answerAppleMusicRequests 的 vi.fn 接住：它回的就是伴侶程式
// 客戶端的答覆（{ ok, data } 或 { ok: false, error, httpStatus?, playbackStage? }），和 companionClient.cjs 交給視窗的一樣。
// 播放、登入的狀態在定義的閉包裡：要一份新的（以前每個用例 createAppleMusicProvider 一次）用 freshAppleMusicProvider，它把註冊著的
// 定義換成新做的一份；系統也由它定（預設 macOS：jsdom 的 navigator 跟著跑測試的機器走）。

const MOD_ID = 'apple-music';
const SOURCE_ID = 'appleMusic';

/** 註冊著的 Apple Music provider（適配層組裝的那一個）。 */
export const appleMusicProvider = (): OnlineMusicProvider => {
    const provider = getOnlineMusicProvider(SOURCE_ID);
    if (!provider) throw new Error('[appleMusicSource] appleMusic 没有注册：测试文件要写一行 // @builtin-sources（helpers/builtinSources.ts），并且在用例或 beforeAll 里取');
    return provider;
};

/** 註冊著的 Apple Music provider 本身，在第一次用到時才去取（內建音源在 setup 的 beforeAll 裡註冊）。 */
export const lazyAppleMusicProvider = (): OnlineMusicProvider => new Proxy({} as OnlineMusicProvider, {
    get: (_target, key) => Reflect.get(appleMusicProvider(), key),
    has: (_target, key) => Reflect.has(appleMusicProvider(), key),
});

// 用方法的寫法宣告，引數按雙向比較：替身可以把 params 寫成它自己讀的形狀。
interface AppleMusicRequestAnswer { answer(operation: string, params: Record<string, unknown>): unknown }

/**
 * 接住 client 到 main 入口的請求；交回記下每次 (operation, params) 的 vi.fn，它回的是伴侶程式客戶端的答覆。
 * 給了 `answer` 就用它，否則預設答 { ok: true, data: {} }。
 */
export const answerAppleMusicRequests = (answer?: AppleMusicRequestAnswer['answer']) => {
    const request = vi.fn<AppleMusicRequestAnswer['answer']>(answer ?? (() => ({ ok: true, data: {} })));
    const off = setBuiltinSourceRpc(MOD_ID, {
        request: (...args: unknown[]) => request(args[0] as string, (args[1] ?? {}) as Record<string, unknown>),
    });
    return { request, off };
};

/**
 * 讓到 main 入口的請求交給測試自己的 `request`（遷之前 stubGlobal 的 window.electron.appleMusicRequest）：它拿到
 * (operation, params)，回伴侶程式客戶端的答覆。交回撤掉它的函式。
 */
export const stubAppleMusicBridge = (request: AppleMusicRequestAnswer['answer']): (() => void) => (
    setBuiltinSourceRpc(MOD_ID, {
        request: (...args: unknown[]) => request(args[0] as string, (args[1] ?? {}) as Record<string, unknown>),
    })
);

const mod = {
    id: MOD_ID,
    sources: [{ id: SOURCE_ID, localId: SOURCE_ID, name: 'Apple Music', state: 'enabled', keepForMatching: false, takeover: false, requires: [] }],
} as unknown as ModRuntimeInfo;

/**
 * 把註冊著的 Apple Music 換成新做的一份定義（播放、登入的狀態從頭來），交回宿主的 provider。`platform` 是 client 交給
 * 定義的系統（`darwin`、`win32`、`linux`），預設 `darwin`。
 */
export const freshAppleMusicProvider = ({ platform = 'darwin' }: { platform?: string } = {}): OnlineMusicProvider => {
    sourcesRegistry.unregisterAll(MOD_ID);
    const i18n = createFoliumI18n();
    registerFoliumSource({ mod, stopped: () => false }, createAppleMusicSource({ text: key => i18n.key(key), platform }));
    return appleMusicProvider();
};

/** 遷之前 normalizeAppleMusicSong 的宿主形狀：伴侶程式的行經模組變成 DTO，再經適配層變成宿主的歌（用例外面也能用）。 */
export const hostAppleMusicSong = (raw: unknown): UnifiedSong => toHostSong(SOURCE_ID, normalizeAppleMusicSong(raw));

/** 遷之前 normalizeAppleMusicPlaylist 的宿主形狀。 */
export const hostAppleMusicPlaylist = (raw: unknown): ProviderCollection => toHostCollection(SOURCE_ID, normalizeAppleMusicPlaylist(raw));

/** 遷之前 normalizeAppleMusicLibraryAlbum 的宿主形狀。 */
export const hostAppleMusicLibraryAlbum = (raw: unknown): ProviderCollection => toHostCollection(SOURCE_ID, normalizeAppleMusicLibraryAlbum(raw));

/** 遷之前 normalizeAppleMusicCatalogCollection 的宿主形狀。 */
export const hostAppleMusicCatalogCollection = (raw: unknown): ProviderCollection => toHostCollection(SOURCE_ID, normalizeAppleMusicCatalogCollection(raw));
