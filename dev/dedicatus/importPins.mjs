import { LIBRARY_CORE, libraryLayerOf } from '../mcp/ts-code-map/libraryLayers.mjs';
// dev/dedicatus/importPins.mjs
// 點名檔案的 import 規矩（checks/importPins.mjs 讀）：模組圖的邊界規則（rules.mjs）說的是“這一片不依賴那一片”，
// 這裡說的是“這幾個檔案只許 / 不許 import 什麼”，而且要看得見圖裡沒有的目標：npm 包（react、framer-motion）和
// 不是程式碼的檔案（src/assets）。所以按檔案裡寫的說明符查，不走模組圖。
//
// 每條：
//   code     報哪個程式碼
//   files    管哪些檔案：路徑陣列（檔案不在了要報，免得規則悄悄不管事），或者一個判斷函式
//   present  用判斷函式選檔案時，點名幾個一定要被選中的檔案（同樣防規則落空）
//   scope    'value' 只看執行時的匯入（值匯入、re-export、副作用匯入、動態 import()）；'all' 連 `import type` 也算
//   forbidden(target, file)  target 是說明符解析出的儲存庫內路徑（不帶 .ts / .tsx），裸包名原樣
//   requires 這個檔案必須 import 的目標（同樣的寫法）
//   why      報出來的話

const layer = target => libraryLayerOf(target);
const inCore = layers => file => file.startsWith(LIBRARY_CORE) && layers.includes(layer(file));
const isState = target => layer(target) === 'state';

const CORE = 'src/library/core';
const GRID_HOME = 'src/library/suites/grid/home';

/**
 * @type {{
 *   code: string,
 *   files: string[] | ((file: string) => boolean),
 *   present?: string[],
 *   scope: 'value' | 'all',
 *   forbidden: (target: string, file: string) => boolean,
 *   requires?: string[],
 *   why: string,
 * }[]}
 */
export const IMPORT_PINS = [
    // core 裡不含 React 的三層。元件目錄由 rules.mjs 的 D201 管，這裡補上圖裡看不見的兩個包。
    {
        code: 'D201',
        files: inCore(['contract', 'model', 'service']),
        scope: 'value',
        forbidden: target => target === 'react' || target === 'framer-motion',
        why: 'core 的契约、纯变换和 service 不含 React，也不含动画库',
    },
    {
        code: 'D201',
        files: inCore(['binding']),
        present: [`${CORE}/collection/mutations/useCollectionMutations.ts`],
        scope: 'value',
        forbidden: target => target === 'framer-motion',
        why: 'core 的 React 绑定不带动画库：动画是 suite 的事',
    },
    {
        code: 'D208',
        files: ['src/library/registry.ts'],
        scope: 'all',
        forbidden: target => !(target === 'react' || ['contract', 'model'].includes(layer(target) ?? '')),
        why: 'registry 只做发现：除了 React 的类型，只引用 core 的契约和纯规则（suite 的 entry 由 glob 收集）',
    },
    // 登入彈窗、確認框和它們的展示元件屬於渲染 account surface 的那套 suite；宿主只經 registry 解析。
    {
        code: 'D209',
        files: ['src/library/app/LibraryAccountHost.tsx'],
        scope: 'all',
        forbidden: target => /^src\/(components|assets)\//.test(target) || target === 'framer-motion',
        requires: ['src/library/registry'],
        why: '账户宿主不认任何一套 suite 的组件：account surface 经 registry 解析',
    },
    // 來源 / 頁籤、線上首頁資料、匯入、Navidrome 概覽、資料夾樹都在 core；網格的首頁檢視只做展示。
    {
        code: 'D210',
        files: ['Grid3D.tsx', 'LocalGrid3DView.tsx', 'NavidromeGrid3DView.tsx'].map(name => `${GRID_HOME}/${name}`),
        scope: 'all',
        forbidden: target => /^src\/services\/(localMusicService|foliaPlaylist\/\w+|localLibraryDirectoryTree|localLibraryAvailability|navidromeService)$/.test(target)
            || target === 'src/hooks/useLocalLibraryCatalog',
        why: '网格的首页视图不直接调本地曲库 / Navidrome 的 service：数据由 core 的首页编排给',
    },
    // 歌手頁的資料是宿主持有的歌手資源（core/artist/artistResource.service），本地歌手由宿主的 catalog 派生。
    {
        code: 'D210',
        files: file => file.startsWith('src/library/suites/grid/artist/'),
        present: ['src/library/suites/grid/artist/ArtistGridView.tsx'],
        scope: 'all',
        forbidden: target => /^src\/services\/(onlineMusic\/omni|navidromeService|localCoverAssetUrl|playbackAdapters)$/.test(target)
            || target === 'src/hooks/useLocalLibraryCatalog',
        why: '网格的歌手页自己不加载数据：歌手资源由宿主传入',
    },
    // 下面三條：service 只用注入的上游，預設裝配集中在各自的 *Deps.service.ts，單測不經過它。
    {
        code: 'D211',
        files: [`${CORE}/artist/artistResource.service.ts`],
        scope: 'value',
        forbidden: target => /onlineMusic\/omni$|navidromeService$|\/stores\//.test(target) || isState(target),
        why: '歌手资源只用注入的上游：omni、Navidrome 和 store 在 artistResourceDeps 里装配',
    },
    {
        code: 'D211',
        files: [`${CORE}/account/providerLoginSession.service.ts`, `${CORE}/account/providerAccountController.service.ts`],
        scope: 'all',
        forbidden: target => /onlineMusic\/omni$|\/stores\/|^react$/.test(target) || isState(target),
        why: '扫码会话和账户 controller 只经注入的端口工作：omni 和 store 在 providerAccountDeps 里装配',
    },
    {
        code: 'D211',
        files: [`${CORE}/collection/mutations/collectionMutations.service.ts`],
        scope: 'value',
        forbidden: target => /onlineMusic\/omni$|\/db$|\/stores\//.test(target) || isState(target),
        why: '变更动作层只用注入的 omni 子集和缓存删除函数：默认装配在 collectionMutationDeps',
    },
];
