// src/library/suites/grid/shared/gridViewRestore.ts
// 「這個網格恢復後會聚焦到哪張卡片」的唯一真源。
//
// 這條規則現在有兩個消費者：恢復滾動/焦點的 effect，和移形換影入場的 hero 判定（扇形的
// 放射原點必須是真正被居中的那張卡，從 index 0 放射會讓整個級聯歪掉）。兩處各寫一遍的
// 後果是它們對篩選與焦點的處理會慢慢分叉，而分叉的表現只是「偶爾歪一點」，不會報錯。
// 所以索引解析放在這裡，各自的時序守衛留在各自呼叫點。
//
// 篩選詞和「看到哪首」（條目鍵）存在跨 renderer 的瀏覽會話裡；這裡的 sessionStorage 記錄只放
// 網格自己的佈局狀態，鍵帶完整的集合身份和版本號。舊版只按 id 存的記錄不再讀取。

export const GRID_VIEW_STATE_STORAGE_PREFIX = 'folia_gridview_state:v2:';

export type StoredGridViewNavigationState = {
    focusedEntryKey?: string;
    focusedIndex: number;
    dragX: number;
    dragY: number;
};

/** 掛載時決定的恢復目標；`hadQuery` 表示恢復出來的會話帶著篩選。 */
export type GridRestoreTarget = {
    entryKey: string | null;
    fallbackIndex: number;
    hadQuery: boolean;
};

export const gridViewStateStorageKey = (collectionIdentity: string): string => (
    `${GRID_VIEW_STATE_STORAGE_PREFIX}${collectionIdentity}`
);

/** 讀網格的佈局記錄；讀不到或格式不對時返回 null（並清掉壞記錄）。 */
export const readStoredGridViewState = (storageKey: string | null): Partial<StoredGridViewNavigationState> | null => {
    if (!storageKey) return null;
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return null;
    try {
        const parsed = JSON.parse(raw) as Partial<StoredGridViewNavigationState>;
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
        sessionStorage.removeItem(storageKey);
        return null;
    }
};

/**
 * 恢復目標：會話裡的語義焦點優先（另一個 renderer 也可能改過它），其次是網格自己記下的那張；
 * 都沒有、也沒有篩選時返回 null，表示沒有需要恢復的東西。
 */
export const resolveGridRestoreTarget = (
    stored: Partial<StoredGridViewNavigationState> | null,
    session: { focusedEntryKey: string | null; query: string },
): GridRestoreTarget | null => {
    const entryKey = session.focusedEntryKey ?? stored?.focusedEntryKey ?? null;
    const hadQuery = session.query.trim().length > 0;
    if (!entryKey && !stored && !hadQuery) return null;
    const storedIndex = Number.isFinite(stored?.focusedIndex) ? Number(stored!.focusedIndex) : 0;
    return { entryKey, fallbackIndex: storedIndex, hadQuery };
};

/**
 * 解出恢復後的焦點索引（在當前展示的網格項裡），必然落在 `[0, itemCount - 1]`；無法確定時返回 -1。
 *
 * 優先按條目鍵找（曲目可能在兩次開啟之間重排/增刪，索引會漂），找不到再回退到記下的索引並夾緊。
 * 按鍵查詢只比較字串，不會為了找一張卡把整張歌單的網格項都塑形一遍。
 */
export const resolveGridRestoreIndex = ({
    target,
    itemCount,
    findEntryIndex,
    matchIndexes,
}: {
    target: GridRestoreTarget | null;
    itemCount: number;
    findEntryIndex: (entryKey: string) => number;
    matchIndexes: readonly number[] | null;
}): number => {
    if (!target || itemCount === 0) return -1;
    let index = -1;
    if (target.entryKey) {
        const displayIndex = findEntryIndex(target.entryKey);
        if (displayIndex >= 0) {
            index = matchIndexes ? matchIndexes.indexOf(displayIndex) : displayIndex;
        }
    }
    if (index < 0) index = target.fallbackIndex;
    return Math.max(0, Math.min(index, itemCount - 1));
};

/**
 * 首次定位（把相機放到介紹卡上）只允許發生一次，而且必須沒有會話要恢復。
 *
 * 為什麼需要單獨一條判據：觸發它的 effect 依賴 `items.length`，而歌手頁的專輯列表是
 * **分頁追加**的 —— 使用者點開某張卡、相機已經移過去之後，下一頁資料落地會改變 length，
 * effect 再跑一次就把相機瞬移回介紹卡（表現就是「點完卡片過一會自己跳回歌手介紹」）。
 * 所以這裡看的是「定位過沒有」，而不是 length 變沒變。
 *
 * `restoreApplied` 為真時也不該再定位：那一刻相機位置來自 sessionStorage，覆蓋它等於把
 * 使用者上次的瀏覽位置丟掉。
 */
export const shouldApplyInitialGridFocus = (state: {
    itemCount: number;
    /** 已經做過一次初始定位。 */
    hasAppliedInitialFocus: boolean;
    /** 會話恢復已經應用。 */
    restoreApplied: boolean;
    /** 有待恢復的會話但還沒應用（例如過濾條件還沒到位）。 */
    restorePending: boolean;
}): boolean => (
    state.itemCount > 0
    && !state.hasAppliedInitialFocus
    && !state.restoreApplied
    && !state.restorePending
);
