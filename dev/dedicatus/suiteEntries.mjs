// dev/dedicatus/suiteEntries.mjs
// D309 的登記表（checks/suiteEntries.mjs 讀）：registry 用 eager glob 發現每套 suite 的 entry.ts，誰碰 registry 誰就載入
// 全部 entry。所以非預設 suite 的 entry 只能靜態 import react，元件和 stage 一律 React.lazy(() => import('./…'))，
// 否則沒選它的人也載入它的整套介面。預設 suite 是唯一的例外（首屏與移形換影，理由寫在它的 entry.ts），
// 而且只限下面這份清單：新加的元件要麼 lazy，要麼寫明原因加進來。

export const SUITES_DIR = 'src/library/suites';

/** 預設 suite 的目錄名。 */
export const DEFAULT_SUITE = 'grid';

/** 預設 suite 的 entry 可以靜態值匯入的同目錄模組（儲存庫內路徑，不帶副檔名）。 */
export const DEFAULT_SUITE_EAGER_IMPORTS = [
    'src/library/suites/grid/home/Grid3D',
    'src/library/suites/grid/collection/GridCollectionSurface',
    'src/library/suites/grid/artist/GridArtistSurface',
    // 賬戶 surface（A5）：登入彈窗與切換確認框，A4 時首頁外殼裡的賬戶宿主本來就即時 import 它們。
    'src/library/suites/grid/account/GridAccountSurface',
    'src/library/suites/grid/transitions/CollectionMorphOverlay',
    'src/library/suites/grid/transitions/gridHostTransitions',
    // 「完成」時忘掉佈局記錄（P4.5）：只碰 sessionStorage，依賴的兩個鍵函式所在的模組上面幾項本來就即時載入。
    'src/library/suites/grid/gridLayout',
];
