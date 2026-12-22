// dev/dedicatus/closures.mjs
// D114 的登記表（checks/closures.mjs 讀）：從一個入口出發、執行時會載入到的檔案（閉包）裡不許出現什麼。
// 起因：src/mods/folium 的 services.ts 和 api.ts 也被匯出視窗載入，它們的閉包裡多一個檔案，匯出視窗的包裡就多一個；
// 宿主狀態只能經主視窗註冊的那一層（src/mods/runtime/ 下的 host*、omni/、equalizer/、visualizer/、queue/）進來。
//
// 每條：
//   entry     入口文件
//   dynamic   false：隨入口一起載入的閉包（靜態值匯入，不走動態 import()）；true：連用到時才載入的程式碼塊一起走
//   globs     寫 false 時不走 import.meta.glob 收集來的邊（預設走：儲存庫裡的 glob 都是 eager 的）
//   forbidden 閉包裡不許出現的檔案（路徑或正則）
//   contains  閉包裡一定要有的檔案：沒走到它們，說明閉包變小了，上面的“不許出現”會安靜地永遠通過
//   packages  閉包裡只有 only 列的檔案可以 import 的 npm 包（only 裡的檔案也必須真的 import 了它）
//   why       報出來的話

const SERVICES = 'src/mods/folium/services.ts';
const API = 'src/mods/folium/api.ts';
const HOME_TABS = 'src/mods/folium/registries/homeTabs.ts';

/**
 * @type {{
 *   entry: string,
 *   dynamic: boolean,
 *   globs?: boolean,
 *   forbidden: (string | RegExp)[],
 *   contains?: string[],
 *   packages?: { match: RegExp, only: string[] }[],
 *   why: string,
 * }[]}
 */
export const CLOSURE_RULES = [
    {
        entry: SERVICES,
        dynamic: true,
        forbidden: [/^src\/stores\//, /^src\/mods\/runtime\/(?:host|queue\/)/],
        contains: [HOME_TABS],
        // 「不 import 任何 app store」成立，「不 import 任何 store」不成立：閉包裡唯一的 zustand store 是模組側的
        // 首頁模組頁面選中狀態。多出別的 store 時，連同 services.ts 檔案頭的那段說明一起改。
        packages: [{ match: /^zustand(?:\/|$)/, only: [HOME_TABS] }],
        why: 'folium 的 services.ts 不 import app store，也不帶只在主視窗裝的宿主層：匯出視窗也載入它',
    },
    {
        entry: API,
        dynamic: false,
        forbidden: [/^src\/services\/onlineMusic\//, /^src\/mods\/runtime\/(?:host|omni\/|queue\/)/],
        contains: ['src/mods/folium/omni/service.ts', 'src/mods/folium/omni/requestQuota.ts'],
        why: 'folium.omni：隨 api.ts 載入的只有模組那一半；omni 一個就帶進全部平臺，讀資料的宿主層只在主視窗裝',
    },
    // globs: false：經 visualizer 的 registry（eager glob 收集各樣式的 entry）走下去，machi 用到時才載入的那一塊會經
    // services/analysis → wholeSongCheck 走到 omni.ts。這條規則原來的單測按 import 語句走、看不見 glob，所以只對
    // 不走 glob 的閉包成立；要不要把那條路也斷掉另議。
    {
        entry: API,
        dynamic: true,
        globs: false,
        forbidden: ['src/services/onlineMusic/omni.ts', /^src\/mods\/runtime\/omni\//],
        why: 'folium.omni：api.ts 連用到時才載入的程式碼塊也到不了 omni 和它的宿主層',
    },
    // 只在“隨入口一起載入”的閉包上說音訊設定 store：舞臺圖層用到時才載入的那一塊本來就能走到它。
    {
        entry: API,
        dynamic: false,
        forbidden: ['src/stores/useAudioSettingsStore.ts', /^src\/mods\/runtime\/equalizer\//],
        contains: ['src/mods/folium/equalizer/service.ts'],
        why: 'folium.equalizer：隨 api.ts 載入的只有模組那一半，讀寫音訊設定 store 的宿主層只在主視窗裝',
    },
    {
        entry: API,
        dynamic: true,
        forbidden: [/^src\/mods\/runtime\/equalizer\//],
        why: 'folium.equalizer：api.ts 連用到時才載入的程式碼塊也到不了它的宿主層',
    },
    {
        entry: API,
        dynamic: false,
        forbidden: [/^src\/mods\/runtime\/visualizer\//],
        contains: ['src/mods/folium/visualizer/service.ts'],
        why: 'folium.visualizer：隨 api.ts 載入的只有模組那一半，讀寫 visualizer 設定 store 的宿主層只在主視窗裝',
    },
    {
        entry: API,
        dynamic: true,
        forbidden: [/^src\/mods\/runtime\/visualizer\//],
        why: 'folium.visualizer：api.ts 連用到時才載入的程式碼塊也到不了它的宿主層',
    },
    // 只用 contains：Cloudflare Worker 上沒有 Buffer，打進去的音樂平臺後端和 MQTT codec 都要用，裝它的那個檔案得隨入口載入。
    // 裝沒裝上由 test/unit/onlineMusic/qqServerlessClosure.test.ts 執行這個檔案來看。
    {
        entry: 'worker/index.ts',
        dynamic: false,
        forbidden: [],
        contains: ['worker/bufferGlobal.ts'],
        why: 'worker 入口隨它一起載入 bufferGlobal.ts：Workers 上的音樂平臺後端要用全域性的 Buffer',
    },
];
