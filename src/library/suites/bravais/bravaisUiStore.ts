import { create } from 'zustand';

// src/library/suites/bravais/bravaisUiStore.ts
// stage 與集合 surface 之間、層描述以外的幾樣小狀態（模組作用域，跨 stage 解除安裝存活）：
// - panelFor：列表面板開在哪一層（層 key）。面板是導航狀態（設計稿 §5「面板」）：開啟時寫一條 history 記錄
//   （bravaisPanelHistory），瀏覽器後退、Esc、‹ 都先關它；換到別的層不清掉——壓棧後返回時面板仍開著，與 history 一致。
// - linkedKey / wallHoverKey：列表 ↔ 牆的聯動（懸停列表行高亮牆上的副本；懸停磁貼高亮並滾到列表行）。
// - filterEditing：縫裡的過濾輸入位正在輸入（打字觸發、點輸入位、命令面板的 openCommandFilter 請求）：書脊 / 摺疊的縫
//   臨時展開（bravaisSeamTarget 的 filterOpen），輸入位掛載時拿焦點；Esc（空詞時）、↓ / Enter、點別處結束。
// - filterComposing：輸入位里正在輸入法組詞（牆用的過濾詞停在組詞開始前的那一個）。
// - filterInput：此刻掛著的輸入位（翻牌途中新舊兩份同時在，後掛上的那份是要換上的；inert 的不算）。
// - focusFirst：stage 註冊的「把鍵盤焦點交給牆上第 1 項」（輸入位裡按 ↓ / Enter、命令面板過濾框裡按 ↓）。
// - removalOrigin：聚焦卡「⋯ → 移出」時記下的 slot，移除的兩段翻牌從它開始。

export type BravaisRemovalOrigin = { layerKey: string; slotKey: string };

export type BravaisUiState = {
    panelFor: string | null;
    linkedKey: string | null;
    wallHoverKey: string | null;
    filterEditing: boolean;
    filterComposing: boolean;
    filterInput: HTMLInputElement | null;
    focusFirst: (() => boolean) | null;
    removalOrigin: BravaisRemovalOrigin | null;
};

export const useBravaisUiStore = create<BravaisUiState>(() => ({
    panelFor: null,
    linkedKey: null,
    wallHoverKey: null,
    filterEditing: false,
    filterComposing: false,
    filterInput: null,
    focusFirst: null,
    removalOrigin: null,
}));

export const setBravaisFilterEditing = (editing: boolean) => {
    if (useBravaisUiStore.getState().filterEditing !== editing) useBravaisUiStore.setState({ filterEditing: editing });
};

export const setBravaisFilterComposing = (composing: boolean) => {
    if (useBravaisUiStore.getState().filterComposing !== composing) useBravaisUiStore.setState({ filterComposing: composing });
};

/** 輸入位掛上時登記自己；返回登出（只登出自己，後掛上的那份不被先解除安裝的舊份清掉）。 */
export const registerBravaisFilterInput = (input: HTMLInputElement) => {
    useBravaisUiStore.setState({ filterInput: input });
    return () => {
        if (useBravaisUiStore.getState().filterInput === input) useBravaisUiStore.setState({ filterInput: null, filterComposing: false });
    };
};

export const setBravaisLinkedKey = (key: string | null) => {
    if (useBravaisUiStore.getState().linkedKey !== key) useBravaisUiStore.setState({ linkedKey: key });
};

export const setBravaisWallHoverKey = (key: string | null) => {
    if (useBravaisUiStore.getState().wallHoverKey !== key) useBravaisUiStore.setState({ wallHoverKey: key });
};

/** 取走移除的翻牌起點：只認這一層記下的。 */
export const takeBravaisRemovalOrigin = (layerKey: string): string | null => {
    const origin = useBravaisUiStore.getState().removalOrigin;
    if (!origin) return null;
    useBravaisUiStore.setState({ removalOrigin: null });
    return origin.layerKey === layerKey ? origin.slotKey : null;
};
