// dev/dedicatus/storeEdges.mjs
// D313 的登記表（checks/storeCoupling.mjs 讀）：store 之間的依賴。tsc 擋得住 import 一個不存在的東西，看不見的是兩個
// 領域 store 之間多出一條新的依賴，一組互不相干的 store 就是這樣變回一團的。下面每條邊都有原因，新加一條要寫同樣的原因。
// store 指 src/stores/ 下的 .ts 檔案，和 library core 裡檔名是 use*Store 的（libraryLayers.mjs 的 state 層）；
// 名字是檔名去掉副檔名，在這些目錄裡不重複。

/** 誰都可以依賴的基礎設施；它們自己依賴誰也不查。 */
export const STORE_INFRASTRUCTURE = ['storagePrimitives', 'useStatusMessageStore', 'visualizerSettingsPersistence', 'motionSignals'];

/** 經各樣式、各背景的 tuning.ts / settings.ts 才夠得著 store 的那個 store（它的欄位由這些檔案拼出來），和這些檔案所在的目錄。 */
export const TUNING_STORE = 'useVisualizerSettingsStore';
export const TUNING_DIR = 'src/components/visualizer/';
export const TUNING_FILE = /(^|\/)(tuning|settings)\.ts$/;

/** @type {{ from: string, to: string, why: string }[]} */
export const ALLOWED_STORE_EDGES = [
    {
        from: 'useVisualizerSettingsStore',
        to: 'useVisualizerAssetStore',
        why: '清掉 monet / cappella 的素材時要把它的 tuning 退回預設，所以設定 store 驅動素材 store。反過來的邊故意沒有：會成環。'
            + '這條邊經樣式的目錄（cappella、monet、monet 背景）走，不是直接 import',
    },
    {
        from: 'useHomeLayoutSettingsStore',
        to: 'useHomeCardPositionStore',
        why: '關掉“記住首頁卡片位置”要丟掉已經記下的位置，所以設定 store 驅動位置 store。反過來的邊同樣沒有：位置 store 不 import 任何 store',
    },
    {
        from: 'useExploreFeedStore',
        to: 'exploreFeedMemory',
        why: '探索頁跨會話的記憶（分割槽順序、拿掉的合集）：是這個 store 自己的模組，不是另一個 store，放在它旁邊。別處不 import 它',
    },
    {
        from: 'useSettingsModalStore',
        to: 'pinnedCommandPreferences',
        why: '命令面板三個固定位的規整和持久化：設定彈窗 store 自己的持久化模組，不是另一個 store，放在它旁邊',
    },
];
