import type { LocalSong } from '../../../src/types';
import { getLocalSongs, saveLocalSongs } from '../../../src/services/db';
import { recordProbeCall } from '../libraryBehavior/probeLog';
import { HOME_IMPORTED_LOCAL_SONG } from './homeLocalFixtures';
import type { HookedLocalMusicServiceFunction } from './serviceStubModule';

// dev/probes/homeBehavior/serviceStubs.ts
// 本地曲庫服務的鉤子（瀏覽器側）。轉接模組（serviceStubModule.ts，由用例經 page.route 裝上）把被接管函式的
// 每次呼叫交給這裡：先記一筆 `service` 賬（函式名 + 引數），再決定走替身還是放行到真實現。
// - 替身：需要目錄控制程式碼 / 檔案選擇器的匯入、重掃、恢復忽略目錄。匯入替身往曲庫寫一首新歌，讓「匯入後重新整理」
//   有可見的結果；全部重掃替身把現有曲目當作重掃結果返回（非空，首頁因此會重新整理）。
// - 放行：刪除資料夾、按 id 刪歌、移除匯入根——它們只動 IndexedDB，沙盒裡跑真實現，結果能從曲庫讀回來。

type ServiceHook = (module: string, name: string, args: unknown[], callReal: () => unknown) => unknown;

declare global {
    interface Window {
        __foliaProbeServiceHook?: ServiceHook;
    }
}

const FAKES: Partial<Record<HookedLocalMusicServiceFunction, (...args: unknown[]) => Promise<unknown>>> = {
    importFolder: async (): Promise<LocalSong[]> => {
        await saveLocalSongs([HOME_IMPORTED_LOCAL_SONG]);
        return [HOME_IMPORTED_LOCAL_SONG];
    },
    resyncAllFolders: async (): Promise<LocalSong[]> => getLocalSongs(),
    resyncFolder: async () => null,
    clearFolderIgnore: async () => undefined,
};

// 引數只留可序列化的部分（路徑、id 列表），記進賬裡給用例斷言。
const serializable = (value: unknown): unknown => {
    if (value === undefined || value === null) return null;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
    if (Array.isArray(value)) return value.map(serializable);
    return String(value);
};

/** 安裝鉤子，返回解除安裝函式。 */
export const installHomeServiceHook = (): (() => void) => {
    const hook: ServiceHook = (_module, name, args, callReal) => {
        recordProbeCall({ kind: 'service', ids: [], key: name, detail: args.map(serializable) });
        const fake = FAKES[name as HookedLocalMusicServiceFunction];
        return fake ? fake(...args) : callReal();
    };
    window.__foliaProbeServiceHook = hook;
    return () => {
        if (window.__foliaProbeServiceHook === hook) delete window.__foliaProbeServiceHook;
    };
};
