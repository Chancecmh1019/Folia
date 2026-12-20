import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { beforeAll, expect } from 'vitest';
import type { FoliumClientApi, FoliumClientModule, FoliumRpc } from '@/mods/folium/contract';
import type {
    FoliumSourceDef,
    FoliumSourceError,
    FoliumSourceErrorCode,
    FoliumSourceErrorDetails,
    FoliumSourcePageStore,
    FoliumText,
} from '@/mods/folium/sources/contract';
import type { ModRuntimeInfo } from '@/mods/types';
// test/unit/helpers/builtinSources.ts
// 單測裡的內建音源（Folium 2.0 方案 §10 的 S4）。掛在 vitest.config.ts 的 setupFiles 上：寫了 `// @builtin-sources` 的
// 測試檔案開始前（它的 beforeAll），發現 sources/<id>/（帶 mod.json 的目錄）就經適配層（src/mods/folium/registries/sources.ts）
// 註冊它，和桌面上模組的 client 註冊的是同一條路；沒寫的檔案、或者一個音源都沒有時，什麼都不做，也不載入任何宿主模組。
//
// 一個音源怎麼註冊：
//   - 有 core/index.ts 並匯出 createSource(env)：用測試的 env（BuiltinSourceTestEnv）調它，把交回的定義
//     （一個或一組）註冊上。這是網易雲、酷狗、QQ（有 core 的三家，方案 §8）的路。
//   - 否則調 client/index.ts 的預設匯出 activate(folium)，folium 是宿主給 client 的那一份，只把 rpc 換成測試的。
// 到 main 入口的呼叫（env.call、folium.rpc.call）由測試用 setBuiltinSourceRpc(模組 id, 處理器表) 接住；沒接的呼叫失敗。

//
// 測試也可以拿別的目錄調 registerBuiltinSources({ root })：建置夾具（test/fixtures/folium-sources/）就是這樣測的。

export const BUILTIN_SOURCES_ROOT = path.resolve(__dirname, '../../../sources');

/** createSource(env) 拿到的測試環境；core 的 env 照這個形狀寫（桌面上 client 入口用 folium.rpc、folium.i18n、folium.sources 與 folium.lyrics 拼出同樣的東西）。 */
export interface BuiltinSourceTestEnv {
    /** 模組 id。 */
    modId: string;
    /** 調 main 入口登記的處理器：測試裡是 setBuiltinSourceRpc 給的。 */
    call<T>(name: string, ...args: unknown[]): Promise<T>;
    /** 模組自己語言表裡的一條文字（folium.i18n.key）。 */
    text(key: string, params?: Record<string, string | number>): FoliumText;
    /** 同一條文字按現在的介面語言寫出來（folium.i18n.text）。 */
    translate(key: string, params?: Record<string, string | number>): string;
    /** 宿主讀得懂的錯（folium.sources.error）。 */
    error(code: FoliumSourceErrorCode, message: string, details?: FoliumSourceErrorDetails): FoliumSourceError;
    /** 一段歌詞文本是不是純音樂的提示（folium.lyrics.isPureMusicText）。 */
    isPureMusicText(text: string | null | undefined): boolean;
    /** 頁面內的同步儲存（folium.sources.pageStore），按宿主認的音源 id。 */
    pageStore(sourceId: string): FoliumSourcePageStore;
}

export type BuiltinSourceRpcHandlers = Record<string, (...args: unknown[]) => unknown>;

/** 註冊了的一個音源模組。 */
export interface RegisteredBuiltinSource {
    dir: string;
    modId: string;
    /** 宿主認的音源 id：受信表裡的模組是短 id，別的是 folium.<模組 id>.<名字>。 */
    sourceIds: string[];
    unregister(): void;
}

const rpcHandlers = new Map<string, BuiltinSourceRpcHandlers>();

/** 接住模組 `modId` 到 main 入口的呼叫；交回撤掉它的函式。 */
export const setBuiltinSourceRpc = (modId: string, handlers: BuiltinSourceRpcHandlers): (() => void) => {
    rpcHandlers.set(modId, handlers);
    return () => {
        if (rpcHandlers.get(modId) === handlers) rpcHandlers.delete(modId);
    };
};

const callRpc = async (modId: string, name: string, args: unknown[]): Promise<unknown> => {
    const handler = rpcHandlers.get(modId)?.[name];
    if (!handler) throw new Error(`[builtinSources] ${modId} 调了 main 入口的 ${name}，测试没有用 setBuiltinSourceRpc 接住它`);
    // 和真的 rpc 一樣只過可以 JSON 化的東西。
    return JSON.parse(JSON.stringify(await handler(...args)) ?? 'null');
};

/** `root` 下的音源目錄（帶 mod.json 的子目錄），排好序；目錄不存在時是空的。 */
export const listBuiltinSourceDirs = (root: string = BUILTIN_SOURCES_ROOT): string[] => {
    if (!fs.existsSync(root)) return [];
    return fs.readdirSync(root, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && fs.existsSync(path.join(root, entry.name, 'mod.json')))
        .map((entry) => path.join(root, entry.name))
        .sort();
};

const firstExisting = (base: string): string | null => (
    ['.ts', '.tsx', '.mts', '.js', '.mjs'].map((extension) => `${base}${extension}`).find((file) => fs.existsSync(file)) ?? null
);

interface SourceManifest {
    id: string;
    name: string;
    version: string;
    locales?: string;
    sources: { id: string; name: string | Record<string, string>; requires?: string[]; keepForMatching?: boolean }[];
}

/**
 * 註冊 `root` 下的每個音源模組（預設是儲存庫的 sources/）。一個都沒有時交回空表，不載入宿主模組。
 * 一個模組註冊失敗就拋錯（測試裡看見的應當和桌面上一樣）。
 */
export const registerBuiltinSources = async ({ root = BUILTIN_SOURCES_ROOT }: { root?: string } = {}): Promise<RegisteredBuiltinSource[]> => {
    const dirs = listBuiltinSourceDirs(root);
    if (dirs.length === 0) return [];

    const [sourcesRegistryModule, guard, api, i18nModule, sourceText, folium18n, locales, sourceErrors, sharedHelpers] = await Promise.all([
        import('@/mods/folium/registries/sources'),
        import('@/mods/runtime/guard'),
        import('@/mods/folium/api'),
        import('@/i18n/config'),
        import('@/mods/folium/registries/sourceText'),
        import('@/mods/folium/sources/i18n'),
        import('../../../dev/sources/locales.mjs') as Promise<{ SOURCE_LANGUAGES: readonly string[] }>,
        import('@/mods/folium/sources/errors'),
        import('@/mods/folium/sharedHelpers'),
    ]);
    const builtinTable = createRequire(import.meta.url)('../../../electron/modSystem/builtinSources.cjs') as { BUILTIN_SOURCE_TABLE: Record<string, { sources: string[] }> };
    const { registerFoliumSource, createFoliumPageStore, getFoliumSourceCapability, sourcesRegistry } = sourcesRegistryModule;
    const i18n = i18nModule.default;
    const table = builtinTable.BUILTIN_SOURCE_TABLE;

    const registered: RegisteredBuiltinSource[] = [];
    for (const dir of dirs) {
        const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'mod.json'), 'utf8')) as SourceManifest;
        const modId = manifest.id;
        const row = Object.hasOwn(table, modId) ? table[modId] : null;
        const hostIdOf = (localId: string) => (row?.sources.includes(localId) ? localId : `folium.${modId}.${localId}`);
        const mod: ModRuntimeInfo = {
            id: modId, name: manifest.name, version: manifest.version, author: null, description: null, permissions: [],
            status: 'loaded', error: null, enabled: true, trustStale: false,
            signature: { status: 'builtin', reason: null, keyId: null, keyLabel: null, signedAt: null },
            devSource: false, experimental: [], embedOrigins: [], folia: null, hasMain: true, clientUrl: null,
            folium: 2, tier: 'builtin', kind: 'source', contexts: null, locales: manifest.locales ?? null,
            sources: manifest.sources.map((source) => ({
                id: hostIdOf(source.id), localId: source.id, name: source.name, state: 'enabled',
                keepForMatching: source.keepForMatching === true, takeover: false, requires: source.requires ?? [],
            })),
        };


        const namespace = sourceText.foliumModTextNamespace(modId);
        const localeDir = path.join(dir, manifest.locales ?? 'locales');
        const languages: string[] = [];
        if (fs.existsSync(localeDir)) {
            for (const file of fs.readdirSync(localeDir).filter((name) => name.endsWith('.json'))) {
                const language = file.slice(0, -'.json'.length);
                const data = JSON.parse(fs.readFileSync(path.join(localeDir, file), 'utf8')) as Record<string, unknown>;
                if (!locales.SOURCE_LANGUAGES.includes(language)) continue;
                i18n.addResourceBundle(language, namespace, data, true, true);
                languages.push(language);
            }
        }

        guard.markFoliumSourceMod(modId, true);
        const stopped = () => false;
        const register = (def: FoliumSourceDef) => registerFoliumSource({ mod, stopped }, def);
        const rpc: FoliumRpc = {
            call: <T>(name: string, ...args: unknown[]) => callRpc(modId, name, args) as Promise<T>,
            on: () => () => {},
        };
        const coreFile = firstExisting(path.join(dir, 'core', 'index'));
        const core = coreFile ? await import(/* @vite-ignore */ coreFile.split(path.sep).join('/')) as { createSource?: (env: BuiltinSourceTestEnv) => FoliumSourceDef | FoliumSourceDef[] } : null;
        if (core?.createSource) {
            // 和 api.ts 給模組的 folium.i18n 一樣：文字在模組自己的名稱空間裡取，沒有的是空串。
            const i18nService = folium18n.createFoliumI18n((key, params) => i18n.t(`${namespace}:${key}`, { ...params, defaultValue: '' }));
            const env: BuiltinSourceTestEnv = {
                modId,
                call: rpc.call,
                text: (key, params) => i18nService.key(key, params),
                translate: (key, params) => i18nService.text(key, params),
                error: sourceErrors.createFoliumSourceError,
                isPureMusicText: (text) => sharedHelpers.FOLIUM_LYRICS_HELPERS.isPureMusicText(text ?? null),
                pageStore: createFoliumPageStore,
            };
            const defs = core.createSource(env);
            (Array.isArray(defs) ? defs : [defs]).forEach(register);
        } else {
            const clientFile = firstExisting(path.join(dir, 'client', 'index'));
            if (!clientFile) throw new Error(`[builtinSources] ${dir} 既没有 core/index.ts 的 createSource，也没有 client/index.ts`);
            const client = await import(/* @vite-ignore */ clientFile.split(path.sep).join('/')) as FoliumClientModule;
            const folium: FoliumClientApi = {
                ...api.createFoliumClientApi(mod, {
                    context: 'main', experimental: {}, onRelease: () => {}, stopped,
                    sources: { register, capability: getFoliumSourceCapability, pageStore: createFoliumPageStore },
                }),
                rpc,
            };
            await client.default(folium);
        }

        registered.push({
            dir,
            modId,
            sourceIds: sourcesRegistryModule.listFoliumSourceIdsOf(modId).map(hostIdOf),
            unregister: () => {
                sourcesRegistry.unregisterAll(modId);
                guard.markFoliumSourceMod(modId, false);
                languages.forEach((language) => i18n.removeResourceBundle(language, namespace));
            },
        });
    }
    return registered;
};

/** 測試檔案裡寫了這一行註釋，setup 才給它註冊儲存庫裡的音源模組（和 `// @vitest-environment jsdom` 一樣寫在檔案裡）。 */
export const BUILTIN_SOURCES_MARKER = '// @builtin-sources';

/** 這個測試檔案要不要內建音源：檔案裡有一行正是 BUILTIN_SOURCES_MARKER。 */
export const wantsBuiltinSources = (testFile: string | undefined): boolean => {
    if (!testFile || !fs.existsSync(testFile)) return false;
    return fs.readFileSync(testFile, 'utf8').split(/\r?\n/).some((line) => line.trim() === BUILTIN_SOURCES_MARKER);
};

// setupFiles：給寫了 `// @builtin-sources` 的測試檔案註冊儲存庫裡的音源模組（還沒有音源時什麼都不做）。
//
// S5 遷波點時收窄成按檔案選擇（S4 交接 §4 的建議），實測兩件事：
//   - 每個測試檔案都註冊時，全量單測從 90 秒漲到 249 秒（每個檔案都要載入 omni、適配層、i18n），43 個檔案失敗：
//     它們 vi.mock 了 omni、providerRegistry、儲存或計時器，註冊撞在這些替身上。
//   - 註冊放在 beforeAll 裡，不在 setup 檔案載入時做：setup 檔案先於測試檔案執行，它載入時 import 的宿主模組進了模組快取，
//     測試檔案裡的 vi.mock 就蓋不到它們了（lyricsSource 拿到的是真的 workerClient）。beforeAll 在測試檔案載入、它的
//     vi.mock 生效之後才跑，註冊用的就是測試檔案看到的同一批模組。所以測試檔案頂層（第一個用例之前）還拿不到內建音源：
//     要用的在用例或 beforeAll 里取（helpers/bodianSource.ts 的 lazyBodian）。
if (listBuiltinSourceDirs().length > 0 && wantsBuiltinSources(expect.getState().testPath)) {
    beforeAll(async () => { await registerBuiltinSources(); });
}
