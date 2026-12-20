import type {
    LibraryDirectoryItem,
    LibraryDirectoryVisibilityMode,
    LibraryHiddenCollections,
    LibraryHiddenScope,
} from './directory.contract';

// src/library/core/directory/directoryVisibility.ts
// 目錄條目的隱藏規則（原網格的 gridItemVisibility，以及 DesktopGrid3DSurface / GridMap 各寫一份的隱藏過濾）。
//
// 隱藏項的產品語義：
// - 只有「歌單類」條目可隱藏：線上歌單 / 雲盤 / 聽歌排行 / 電臺 / 每日推薦、本地自建歌單（含「我喜歡」）、
//   Navidrome 歌單（含隨機 / 收藏兩個虛擬歌單）。專輯、歌手、資料夾不可隱藏。
// - 隱藏按來源作用域記：`online:${providerId}`、`local`、`navidrome`（沒宣告作用域的目錄落在 `default`）；
//   同一 id 在不同作用域互不影響。儲存 key 與格式不變（localStorage `hidden_grid_playlists`，
//   `Record<scope, id[]>`），舊資料原樣可讀；取消隱藏後作用域留空陣列。
// - 隱藏的條目不出現在瀏覽、篩選結果和任何批次範圍裡（browse 檢視先去掉隱藏的，篩選與批選都在它之上）；
//   只有「管理隱藏」檢視（manage：顯示全部並標出隱藏的；manage-hidden-only：只看隱藏的）能看到並取消隱藏。
// - 隱藏隻影響首頁目錄的展示：不刪除、不改上游，不影響搜尋結果和已開啟的集合；不進入視覺配置匯入匯出
//   （它不是設定項）。
// - 同一份隱藏狀態由一個 store 提供（core/collection/useHiddenCollectionsStore），網格滑條、GridMap 和
//   以後的 TUI 目錄讀同一份。

const HIDEABLE_DIRECTORY_ITEM_TYPES = new Set([
    'playlist',
    'cloud',
    'listening_rank',
    'radio',
    'daily_recommendations',
]);

export type DirectoryVisibilityTarget = Pick<LibraryDirectoryItem, 'type' | 'hideable'>;
type IdentifiedVisibilityTarget = DirectoryVisibilityTarget & Pick<LibraryDirectoryItem, 'id'>;

/** 只有歌單類條目可隱藏；條目顯式給了 `hideable` 時以它為準。 */
export const isHideableDirectoryItem = (item: DirectoryVisibilityTarget): boolean => (
    item.hideable ?? Boolean(item.type && HIDEABLE_DIRECTORY_ITEM_TYPES.has(item.type))
);

/** 條目此刻是否處於隱藏狀態：可隱藏、且 id 在當前作用域的隱藏集合裡。 */
export const isDirectoryItemHidden = (
    item: IdentifiedVisibilityTarget,
    hiddenIds: ReadonlySet<string>,
): boolean => isHideableDirectoryItem(item) && hiddenIds.has(String(item.id));

/** 按隱藏檢視過濾目錄條目（保持原順序）。browse 去掉隱藏的；manage 全部；manage-hidden-only 只留隱藏的。 */
export const filterDirectoryByVisibility = <TItem extends IdentifiedVisibilityTarget>(
    items: readonly TItem[],
    hiddenIds: ReadonlySet<string>,
    mode: LibraryDirectoryVisibilityMode,
): TItem[] => {
    if (mode === 'manage') return [...items];
    if (mode === 'manage-hidden-only') return items.filter(item => isDirectoryItemHidden(item, hiddenIds));
    return items.filter(item => !isDirectoryItemHidden(item, hiddenIds));
};

/** 來源列表裡的焦點下標在可見列表裡的位置；焦點條目被隱藏（或越界）時回到 0。按物件身份匹配。 */
export const resolveVisibleDirectoryIndex = <TItem>(
    sourceItems: readonly TItem[],
    visibleItems: readonly TItem[],
    sourceIndex: number,
): number => {
    const focusedItem = sourceItems[sourceIndex];
    const visibleIndex = focusedItem ? visibleItems.indexOf(focusedItem) : -1;
    return visibleIndex >= 0 ? visibleIndex : 0;
};

/** 可見列表裡的下標對應來源列表的下標；找不到時 -1。按物件身份匹配。 */
export const resolveSourceDirectoryIndex = <TItem>(
    sourceItems: readonly TItem[],
    visibleItems: readonly TItem[],
    visibleIndex: number,
): number => {
    const item = visibleItems[visibleIndex];
    return item === undefined ? -1 : sourceItems.indexOf(item);
};

/** 線上 provider 的隱藏作用域。 */
export const onlineHiddenScope = (providerId: string): LibraryHiddenScope => `online:${providerId}`;

/** 一個作用域的隱藏 id 集合（作用域沒有記錄時為空）。 */
export const hiddenIdsOf = (
    table: LibraryHiddenCollections,
    scope: LibraryHiddenScope,
): ReadonlySet<string> => new Set(table[scope] || []);

/**
 * 把儲存裡讀出的 JSON 規整成隱藏表：不是物件（或是陣列）就當空表；每個作用域只留字串 id，
 * 不是陣列的作用域記成空陣列。與原 DesktopGrid3DSurface 的讀取校驗一致。
 */
export const parseHiddenCollections = (raw: unknown): LibraryHiddenCollections => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    return Object.fromEntries(
        Object.entries(raw).map(([scope, ids]) => [
            scope,
            Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [],
        ]),
    );
};

/**
 * 設定一個 id 在某作用域的隱藏狀態，返回新表；狀態本來就是這樣時原樣返回同一個表（呼叫方據此跳過寫入）。
 * 隱藏追加到末尾；取消隱藏只把它從數組裡拿掉，作用域留下（可能是空陣列）——與原來的儲存格式一致。
 */
export const setHiddenCollection = (
    table: LibraryHiddenCollections,
    scope: LibraryHiddenScope,
    id: string,
    hidden: boolean,
): LibraryHiddenCollections => {
    const current = table[scope] || [];
    if (current.includes(id) === hidden) return table;
    return {
        ...table,
        [scope]: hidden ? [...current, id] : current.filter(candidate => candidate !== id),
    };
};

/** 切換一個 id 在某作用域的隱藏狀態。 */
export const toggleHiddenCollection = (
    table: LibraryHiddenCollections,
    scope: LibraryHiddenScope,
    id: string,
): LibraryHiddenCollections => setHiddenCollection(table, scope, id, !(table[scope] || []).includes(id));
