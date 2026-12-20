import { useBravaisUiStore } from './bravaisUiStore';

// src/library/suites/bravais/bravaisPanelHistory.ts
// 列表面板的 history 記錄（設計稿 §5：打開面板是一次導航，麵包屑多一級，返回先關面板；要同時寫一條 history 記錄，
// 與「beforeBack 只執行一次」的約定一致）。沿用 useAppNavigation 的歷史狀態形狀：在當前記錄上加一個 bravaisPanel
// 標記、appHistoryIndex 加一後 pushState，檢視與集合快照原樣帶著——瀏覽器後退回到上一條記錄時，宿主的 popstate 恢復的
// 是同一份集合棧（不算彈棧，不跑 beforeBack），stage 只據記錄上的標記開合面板。應用內關閉（Esc、‹、面板的關閉按鈕）
// 在面板記錄正是當前記錄時走 history.back()，否則（記錄已不在頂上）直接關。

const MARKER = 'bravaisPanel';

type HistoryRecord = Record<string, unknown> & { appHistoryIndex?: number };

const currentRecord = (): HistoryRecord | null => {
    const state = typeof window === 'undefined' ? null : window.history.state;
    return state && typeof state === 'object' ? state as HistoryRecord : null;
};

/** 當前 history 記錄上的面板標記（層 key），沒有就是 null。 */
export const readPanelHistoryMarker = (): string | null => {
    const marker = currentRecord()?.[MARKER];
    return typeof marker === 'string' ? marker : null;
};

export const openBravaisPanel = (layerKey: string) => {
    if (useBravaisUiStore.getState().panelFor === layerKey) return;
    const record = currentRecord() ?? {};
    const index = typeof record.appHistoryIndex === 'number' ? record.appHistoryIndex : 0;
    try {
        window.history.pushState({ ...record, appHistoryIndex: index + 1, [MARKER]: layerKey }, '', window.location.hash || undefined);
    } catch {
        // 寫不了 history（極少見）：面板照開，只是瀏覽器後退不經過它。
    }
    useBravaisUiStore.setState({ panelFor: layerKey });
};

export const closeBravaisPanel = () => {
    const open = useBravaisUiStore.getState().panelFor;
    if (!open) return;
    if (readPanelHistoryMarker() === open) {
        // popstate 裡再按記錄收起（見 syncPanelWithHistory），不在這裡改 store，免得和後退各收一次。
        window.history.back();
        return;
    }
    useBravaisUiStore.setState({ panelFor: null });
};

/** popstate 之後：面板開合跟著當前記錄上的標記走（後退關、前進重開）。 */
export const syncPanelWithHistory = () => {
    const marker = readPanelHistoryMarker();
    if (useBravaisUiStore.getState().panelFor !== marker) useBravaisUiStore.setState({ panelFor: marker });
};

/** 換層時：不是壓棧（返回、換頁籤、換 suite 重掛）而且新層不是面板所在的層，就收起（不動 history）。 */
export const releasePanelOnLayerChange = (kind: 'push' | 'back' | 'replace' | 'first', nextLayerKey: string) => {
    if (kind === 'push') return;
    const open = useBravaisUiStore.getState().panelFor;
    if (open && open !== nextLayerKey) useBravaisUiStore.setState({ panelFor: null });
};
