// dev/probes/homeBehavior/serviceStubModule.ts
// 首頁探針替換本地曲庫服務用的「轉接模組」原始碼。刻意不 import 任何東西：component 用例（Node 側）
// import 它，用 page.route 把瀏覽器對 `/src/services/localMusicService.ts` 的請求換成這段轉接原始碼。
//
// 為什麼要這樣：資料夾匯入、重掃、恢復忽略目錄都要真實的目錄控制程式碼或系統檔案選擇器，探針裡拿不到；
// 而 LocalGrid3DView / Grid3D 是直接 import 這些函式的（ES 模組的匯出不能在執行時替換）。轉接模組
// 先 `export *` 真模組（另一個 URL：`?folia-real`，vite 照常轉換），再用同名匯出蓋住要接管的幾個函式：
// 每次呼叫先問 `window.__foliaProbeServiceHook`，鉤子記賬後決定用替身還是放行到真實現。
// 沒有鉤子時一律放行，所以沒裝路由的頁面、手動開啟的探針都走真實服務。

export const LOCAL_MUSIC_SERVICE_PATH = '/src/services/localMusicService.ts';

/** 經過鉤子的函式（其餘匯出原樣轉出）。 */
export const HOOKED_LOCAL_MUSIC_SERVICE_FUNCTIONS = [
    'importFolder',
    'resyncAllFolders',
    'resyncFolder',
    'clearFolderIgnore',
    'deleteFolderSongs',
    'deleteSongsByIds',
    'removeImportedRoot',
] as const;

export type HookedLocalMusicServiceFunction = typeof HOOKED_LOCAL_MUSIC_SERVICE_FUNCTIONS[number];

/** 只匹配應用對真模組的請求，不匹配轉接模組自己發出的 `?folia-real`。 */
export const LOCAL_MUSIC_SERVICE_ROUTE = /\/src\/services\/localMusicService\.ts(\?(?!folia-real).*)?$/;

/** 生成轉接模組原始碼。 */
export const buildServiceStubModule = (
    path: string = LOCAL_MUSIC_SERVICE_PATH,
    names: readonly string[] = HOOKED_LOCAL_MUSIC_SERVICE_FUNCTIONS,
): string => {
    const realUrl = `${path}?folia-real`;
    return [
        `import * as real from '${realUrl}';`,
        `export * from '${realUrl}';`,
        'const route = (name) => (...args) => {',
        '    const hook = window.__foliaProbeServiceHook;',
        `    return hook ? hook('${path}', name, args, () => real[name](...args)) : real[name](...args);`,
        '};',
        ...names.map(name => `export const ${name} = route('${name}');`),
        '',
    ].join('\n');
};
