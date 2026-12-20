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
        why: '清掉 monet / cappella 的素材时要把它的 tuning 退回默认，所以设置 store 驱动素材 store。反过来的边故意没有：会成环。'
            + '这条边经样式的目录（cappella、monet、monet 背景）走，不是直接 import',
    },
    {
        from: 'useHomeLayoutSettingsStore',
        to: 'useHomeCardPositionStore',
        why: '关掉“记住首页卡片位置”要丢掉已经记下的位置，所以设置 store 驱动位置 store。反过来的边同样没有：位置 store 不 import 任何 store',
    },
    {
        from: 'useExploreFeedStore',
        to: 'exploreFeedMemory',
        why: '探索页跨会话的记忆（分区顺序、拿掉的合集）：是这个 store 自己的模块，不是另一个 store，放在它旁边。别处不 import 它',
    },
    {
        from: 'useSettingsModalStore',
        to: 'pinnedCommandPreferences',
        why: '命令面板三个固定位的规整和持久化：设置弹窗 store 自己的持久化模块，不是另一个 store，放在它旁边',
    },
];
