import type { LibraryDirectoryItem, LibraryDirectoryNode } from './directory.contract';
import { compactDirectoryTrees, filterDirectoryTreesByItems, flattenExpandedDirectoryNodes } from './directoryBatch';

// src/library/core/directory/directoryTree.ts
// 目錄的「列表 / 樹」行（純函式）：本地資料夾按匯入根的目錄樹排成可展開的樹，其餘目錄是平鋪的條目。
// 給列表形態的 renderer（TUI 的目錄列表）用：樹的篩選、壓縮單子鏈、展開都用批次面板同一套純函式
// （core/directory/directoryBatch），只是這裡把樹節點與目錄條目對上——節點的路徑正好是某個資料夾條目時，
// 這一行就是那個條目（能開啟、能選）；對不上的節點（沒有直屬歌曲的上層資料夾、被忽略的資料夾）是只用於
// 展示層級的節點行。沒有路徑的條目（虛擬的「全部歌曲」）與樹裡找不到的條目排在樹的前面。

export type LibraryDirectoryRow<TItem extends LibraryDirectoryItem = LibraryDirectoryItem> =
    | {
        kind: 'item';
        /** 行的身份：`item:${id}`（焦點按它記，樹形與平鋪下同一個條目是同一個 key）。 */
        key: string;
        item: TItem;
        depth: number;
        /** 樹裡對應的節點（平鋪目錄、樹外的條目沒有）。 */
        node?: LibraryDirectoryNode;
        expandable: boolean;
        expanded: boolean;
        /** 上一級行的 key（樹的根與平鋪的行為 null）。 */
        parentKey: string | null;
    }
    | {
        kind: 'node';
        /** `node:${node.id}`。 */
        key: string;
        node: LibraryDirectoryNode;
        depth: number;
        expandable: boolean;
        expanded: boolean;
        parentKey: string | null;
    };

const normalizePath = (path: string) => path.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLocaleLowerCase();

export const directoryItemRowKey = (id: string | number): string => `item:${id}`;
export const directoryNodeRowKey = (id: string): string => `node:${id}`;

const collectNodeIds = (nodes: readonly LibraryDirectoryNode[], into: string[] = []): string[] => {
    nodes.forEach(node => {
        into.push(node.id);
        collectNodeIds(node.children, into);
    });
    return into;
};

/**
 * 目錄此刻的行。displayItems 是已經按隱藏檢視與篩選詞過濾過的條目（與批次範圍同一份）；trees 給了（本地資料夾）
 * 就排成樹：有篩選詞時只留匹配的資料夾與它們的上層（filterDirectoryTreesByItems），壓縮單子鏈，collapsedIds 裡的
 * 節點不展開（預設全部展開）。
 */
export const resolveDirectoryRows = <TItem extends LibraryDirectoryItem>({
    displayItems,
    trees,
    query = '',
    collapsedIds,
}: {
    displayItems: readonly TItem[];
    trees?: readonly LibraryDirectoryNode[] | null;
    query?: string;
    collapsedIds?: ReadonlySet<string>;
}): LibraryDirectoryRow<TItem>[] => {
    const flatRow = (item: TItem): LibraryDirectoryRow<TItem> => ({
        kind: 'item',
        key: directoryItemRowKey(item.id),
        item,
        depth: 0,
        expandable: false,
        expanded: false,
        parentKey: null,
    });
    if (!trees || trees.length === 0) return displayItems.map(flatRow);

    const visibleTrees = query.trim()
        ? filterDirectoryTreesByItems([...trees], displayItems, query)
        : [...trees];
    const compacted = compactDirectoryTrees(visibleTrees);
    const collapsed = collapsedIds ?? new Set<string>();
    const expanded = new Set(collectNodeIds(compacted).filter(id => !collapsed.has(id)));
    const nodes = flattenExpandedDirectoryNodes(compacted, expanded);

    // 節點 → 條目：只認真實資料夾（有 path、不是虛擬條目），按規範化的路徑對。
    const itemsByPath = new Map<string, TItem>();
    displayItems.forEach(item => {
        if (item.path && !item.isVirtual) itemsByPath.set(normalizePath(item.path), item);
    });

    // 樹裡有位置的條目（含摺疊起來看不見的）：它們不算「樹外的條目」，摺疊時不跑到樹前面去。
    const matched = new Set<TItem>();
    flattenExpandedDirectoryNodes(compacted, new Set(collectNodeIds(compacted))).forEach(node => {
        const item = itemsByPath.get(normalizePath(node.path));
        if (item) matched.add(item);
    });
    // 展開後的順序裡父節點總在子節點前面：走到父節點時記下它的行 key，子節點據此知道自己的上一級。
    const parentKeyOf = new Map<string, string>();
    const treeRows: LibraryDirectoryRow<TItem>[] = [];
    nodes.forEach(node => {
        const item = itemsByPath.get(normalizePath(node.path));
        const key = item ? directoryItemRowKey(item.id) : directoryNodeRowKey(node.id);
        const parentKey = parentKeyOf.get(node.id) ?? null;
        const expandable = node.children.length > 0;
        const isExpanded = expandable && expanded.has(node.id);
        treeRows.push(item
            ? { kind: 'item', key, item, depth: node.depth, node, expandable, expanded: isExpanded, parentKey }
            : { kind: 'node', key, node, depth: node.depth, expandable, expanded: isExpanded, parentKey });
        node.children.forEach(child => parentKeyOf.set(child.id, key));
    });

    const loose = displayItems.filter(item => !matched.has(item)).map(flatRow);
    return [...loose, ...treeRows];
};
