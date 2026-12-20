import type { LibraryDirectoryBatchConfig, LibraryHiddenScope } from '../../../src/library/core/directory/directory.contract';
import type { LibraryHomeCard } from '../../../src/library/core/home/homeModel.contract';
import BravaisHomeDirectory from '../../../src/library/suites/bravais/BravaisHomeDirectory';
import { closeBravaisPanel, openBravaisPanel } from '../../../src/library/suites/bravais/bravaisPanelHistory';
import { useBravaisUiStore } from '../../../src/library/suites/bravais/bravaisUiStore';
import { useBravaisSeamStore } from '../../../src/library/suites/bravais/bravaisSeamLevel';
import { findPresentComponent, propsOf } from './reactFiberProbe';

// dev/probes/homeBehavior/bravaisHomeProbe.ts
// `window.__homeProbe` 在 bravais 首頁上的那幾處（B9）。讀的是 BravaisHomeDirectory（每個來源的牆）的 props：
// directoryKey、items、hiddenScope、batchConfig、layerKey、onOpen。網格專屬概念在 bravais 上的對應：
// - 牆就是目錄（與 TUI 一樣，顯示哪個目錄就開啟哪個）：isMapOpen 在牆在場時為 true；visibleItems / open 按瀏覽檢視
//   （去掉隱藏的）找，open 調 onOpen——與點卡片同一個回撥（不經 stage 的起點記錄）。
// - 「地圖」的篩選與批次 = 目錄樹面板（本地有批次的幾行）：openMap / openPanel 打開面板（與窄縫的 ▤ 同一個入口：
//   面板 history + 縫拉回完整），batchOpen = 面板開著；沒有批次的目錄（線上、Navidrome、本地歌單）openMap 什麼都不做。
//   當前頁過濾（設計稿 §7.6）：每個頁籤的牆都註冊過濾（目錄會話的 query），線上頁簽上 setQuery 同樣生效；面板裡的輸入位
//   是同一個過濾。
// - closeMap = 關面板（退出批次模式）+ 關閉目錄（與 TUI 一樣丟掉會話再開啟一個空的，getQuery 是 ''）。

export type BravaisDirectoryProbeProps = {
    layerKey: string;
    directoryKey: string;
    hiddenScope: LibraryHiddenScope;
    items: LibraryHomeCard[];
    batchConfig?: LibraryDirectoryBatchConfig;
    onOpen: (card: LibraryHomeCard) => void;
};

export const bravaisDirectoryProps = () => propsOf<BravaisDirectoryProbeProps>(findPresentComponent(BravaisHomeDirectory));

export const isBravaisPanelOpen = (props: BravaisDirectoryProbeProps) => (
    Boolean(props.batchConfig) && useBravaisUiStore.getState().panelFor === props.layerKey
);

/** 開啟目錄樹面板（窄縫 ▤ 的同一個入口）；沒有批次的目錄什麼都不做。 */
export const openBravaisDirectoryPanel = (props: BravaisDirectoryProbeProps) => {
    if (!props.batchConfig) return;
    if (useBravaisSeamStore.getState().level !== 'full') useBravaisSeamStore.getState().setLevel('full');
    openBravaisPanel(props.layerKey);
};

export const closeBravaisDirectoryPanel = (props: BravaisDirectoryProbeProps) => {
    if (useBravaisUiStore.getState().panelFor === props.layerKey) closeBravaisPanel();
};
