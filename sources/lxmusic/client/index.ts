import type { FoliumClientApi, FoliumSourceHandle, FoliumSourcePageStore } from '@folia/folium';
import { createLxCommands } from './lxCommands';
import { createLxSource } from './lxProvider';
import { createLxTransport } from './lxTransport';
import type { LxState } from './lxTransport';

// sources/lxmusic/client/index.ts
// 洛雪音源模組的 client 入口：在第一個 await 之前註冊音源（方案 §5.4 末尾的約定），再登記指令碼管理的命令，
// 然後向 main 入口問一次指令碼庫的狀態。「有沒有指令碼」「搜哪家平臺」記在音源的頁面儲存裡：宿主畫行時同步地問
// getAvailability，等不了一次 rpc。問狀態只讀模組自己的儲存，不聯網。當前指令碼支援哪些平臺也記在那裡：
// 「對應歌曲」能答哪幾家（songs@1.counterpartSources）宿主也是同步讀的。

/** client 入口。 */
export default function activate(folium: FoliumClientApi): void {
    const transport = createLxTransport({
        call: <T>(name: string, ...args: unknown[]) => folium.rpc.call<T>(name, ...args),
        error: (code, message, details) => folium.sources.error(code, message, details),
    });
    // 頁面儲存只有主視窗有；別處（匯出視窗）register 本身也會拋，這裡先不讓它搶在前面拋。
    let store: FoliumSourcePageStore | null = null;
    try { store = folium.sources.pageStore('lxmusic'); } catch { /* 下面的 register 會說為什麼 */ }
    let configured = store?.get('configured') === '1';
    let platform = store?.get('platform') ?? null;
    let platforms: string[] = (store?.get('platforms') ?? '').split(',').filter(Boolean);

    const handle: FoliumSourceHandle = folium.sources.register(createLxSource({
        transport,
        text: (key, params) => folium.i18n.key(key, params),
        isConfigured: () => configured,
        platform: () => platform,
        platforms: () => (configured ? platforms : []),
    }));

    let refreshCommands: (state: LxState) => void = () => undefined;
    const onState = (state: LxState) => {
        const nowConfigured = state.activeId !== null;
        const nowPlatforms = Array.isArray(state.platforms) ? state.platforms.filter(key => typeof key === 'string' && key !== '') : [];
        const changed = nowConfigured !== configured || state.platform !== platform || nowPlatforms.join(',') !== platforms.join(',');
        configured = nowConfigured;
        platform = state.platform;
        platforms = nowPlatforms;
        store?.set('configured', configured ? '1' : null);
        store?.set('platform', platform);
        store?.set('platforms', platforms.length > 0 ? platforms.join(',') : null);
        refreshCommands(state);
        // 宿主同步讀的東西（能不能用）變了：讓它重讀這家音源。
        if (changed) handle.changed();
    };
    refreshCommands = createLxCommands({
        transport,
        register: def => folium.registries.commands.register(def),
        translate: (key, params) => folium.i18n.text(key, params),
        onState,
    });

    transport.request<LxState>('state').then(onState, (error: unknown) => {
        folium.log.warn('[LxMusic] could not read the script library', error);
    });
}
