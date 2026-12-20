import type {
    LibraryDirectoryBatchActionId,
    LibraryDirectoryBatchCapabilities,
    LibraryDirectoryBatchConfig,
    LibraryDirectoryBatchContext,
    LibraryDirectoryBatchPending,
    LibraryDirectoryBatchScope,
    LibraryDirectoryItem,
    LibraryDirectoryNode,
    LibraryDirectoryNodeSelection,
    LibraryDirectoryNodeSelectionTarget,
    LibraryDirectorySelectionType,
    LibraryDirectoryVisibilityMode,
} from './directory.contract';
import type { LibraryMutationResult } from '../collection/mutations/mutations.contract';
import { matchesDirectorySearch } from './directorySearch';
import { filterDirectoryByVisibility } from './directoryVisibility';

// src/library/core/directory/directoryBatch.ts
// 目錄批次的純規則（原網格的 gridMapBatch）：批次範圍、目錄樹的展開 / 壓縮 / 篩選、樹節點的三態選擇、
// 一個 section 提供哪些批次動作、批次能力，以及把動作 id 分派到控制器。
//
// 選擇按穩定的條目 id 存（會話裡的 selectedIds），不是「排除集合」：範圍 = 可見（去隱藏）→ 篩選 → 選中，
// 選中的條目按目錄順序排（不是點選順序），歌曲按條目順序去重、保留第一次出現的位置。

/** 條目路徑的比較形式：統一斜槓、去掉首尾斜槓、不區分大小寫；沒有 path 的條目用名稱。 */
const normalizeItemPath = (item: Pick<LibraryDirectoryItem, 'path' | 'name'>) => (item.path || item.name)
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .toLocaleLowerCase();

const normalizeNodePath = (path: string) => path.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLocaleLowerCase();

/** 批次範圍：displayItems 裡被選中的條目（按 displayItems 的順序）與它們去重保序後的歌曲 id。 */
export const resolveDirectoryBatchContext = <TItem extends LibraryDirectoryItem>(
    displayItems: readonly TItem[],
    selectedItemIds: ReadonlySet<string>,
): LibraryDirectoryBatchContext<TItem> => {
    const items = displayItems.filter(item => selectedItemIds.has(String(item.id)));
    const seenTrackIds = new Set<string>();
    const trackIds: string[] = [];

    for (const item of items) {
        for (const trackId of item.trackIds || []) {
            if (seenTrackIds.has(trackId)) continue;
            seenTrackIds.add(trackId);
            trackIds.push(trackId);
        }
    }

    return { items, trackIds };
};

/**
 * 目錄的批次範圍，一步到位：按隱藏檢視過濾 → 按篩選詞過濾 → 取選中的。
 * 篩掉的、隱藏的條目即使 id 還在選擇裡也不進範圍（選擇本身不動，清掉篩選後它們回來）。
 */
export const resolveDirectoryBatchScope = <TItem extends LibraryDirectoryItem>({
    items,
    hiddenIds,
    visibilityMode,
    query,
    selectedIds,
}: {
    items: readonly TItem[];
    hiddenIds: ReadonlySet<string>;
    visibilityMode: LibraryDirectoryVisibilityMode;
    query: string;
    selectedIds: ReadonlySet<string>;
}): LibraryDirectoryBatchScope<TItem> => {
    const visibleItems = filterDirectoryByVisibility(items, hiddenIds, visibilityMode);
    const displayItems = query.trim()
        ? visibleItems.filter(item => matchesDirectorySearch(item, query))
        : visibleItems;
    return { visibleItems, displayItems, context: resolveDirectoryBatchContext(displayItems, selectedIds) };
};

export const flattenExpandedDirectoryNodes = (
    roots: LibraryDirectoryNode[],
    expandedIds: ReadonlySet<string>,
): LibraryDirectoryNode[] => {
    const flattened: LibraryDirectoryNode[] = [];

    const visit = (node: LibraryDirectoryNode) => {
        flattened.push(node);
        if (!expandedIds.has(node.id)) return;
        node.children.forEach(visit);
    };

    roots.forEach(visit);
    return flattened;
};

// Compacts single-child folder chains like VS Code while preserving actionable path identity.
export const compactDirectoryTrees = (
    roots: LibraryDirectoryNode[],
): LibraryDirectoryNode[] => {
    const compactNode = (
        source: LibraryDirectoryNode,
        visualDepth: number,
        preserveNode: boolean,
    ): LibraryDirectoryNode => {
        let terminal = source;
        const names = [source.name];

        if (!preserveNode) {
            while (!terminal.ignored && terminal.directTrackCount === 0 && terminal.children.length === 1 && !terminal.children[0].ignored) {
                terminal = terminal.children[0];
                names.push(terminal.name);
            }
        }

        return {
            ...terminal,
            name: names.join(' / '),
            depth: visualDepth,
            children: terminal.children.map(child => compactNode(child, visualDepth + 1, false)),
        };
    };

    return roots.map(root => compactNode(root, 0, true));
};

// Keeps search-matching folders and their ancestors so tree context is never lost.
export const filterDirectoryTreesByItems = (
    roots: LibraryDirectoryNode[],
    items: readonly LibraryDirectoryItem[],
    query = '',
): LibraryDirectoryNode[] => {
    const itemPaths = items.map(normalizeItemPath);

    const filterNode = (node: LibraryDirectoryNode): LibraryDirectoryNode | null => {
        const nodePath = normalizeNodePath(node.path);
        const children = node.children
            .map(filterNode)
            .filter((child): child is LibraryDirectoryNode => Boolean(child));
        const isContextOrMatch = itemPaths.some(path => (
            path === nodePath || path.startsWith(`${nodePath}/`)
        ));
        const matchesIgnoredFolder = node.ignored && query.trim() && matchesDirectorySearch(node, query);
        return isContextOrMatch || matchesIgnoredFolder || children.length > 0 ? { ...node, children } : null;
    };

    return roots.map(filterNode).filter((root): root is LibraryDirectoryNode => Boolean(root));
};

// Resolves one tree node against the currently filtered directory items and the selected ids.
export const resolveDirectoryNodeSelection = (
    nodePath: string,
    displayItems: readonly LibraryDirectoryItem[],
    selectedItemIds: ReadonlySet<string>,
): LibraryDirectoryNodeSelection => {
    const normalizedPath = normalizeNodePath(nodePath);
    const itemIds = displayItems
        .filter(item => {
            const itemPath = normalizeItemPath(item);
            return itemPath === normalizedPath || itemPath.startsWith(`${normalizedPath}/`);
        })
        .map(item => String(item.id));
    const directItemIds = displayItems
        .filter(item => normalizeItemPath(item) === normalizedPath)
        .map(item => String(item.id));
    const selectedCount = itemIds.reduce(
        (count, itemId) => count + (selectedItemIds.has(itemId) ? 1 : 0),
        0,
    );
    const directSelectedCount = directItemIds.reduce(
        (count, itemId) => count + (selectedItemIds.has(itemId) ? 1 : 0),
        0,
    );
    const hasOnlyDirectItemsSelected = directItemIds.length > 0
        && directSelectedCount === directItemIds.length
        && selectedCount === directSelectedCount;

    return {
        itemIds,
        directItemIds,
        selectedCount,
        state: selectedCount === 0
            ? 'none'
            : selectedCount === itemIds.length
                ? 'all'
                : hasOnlyDirectItemsSelected
                    ? 'direct'
                    : 'partial',
    };
};

// Cycles a directory between subtree selection, no selection, and direct tracks only.
export const resolveNextDirectoryNodeSelectionTarget = (
    selection: LibraryDirectoryNodeSelection,
): LibraryDirectoryNodeSelectionTarget => {
    if (selection.state === 'all') return 'none';
    if (selection.state === 'none' && selection.directItemIds.length > 0 && selection.directItemIds.length < selection.itemIds.length) {
        return 'direct';
    }
    return 'all';
};

const LOCAL_FOLDER_BATCH_ACTIONS: LibraryDirectoryBatchActionId[] = [
    'play',
    'enqueue',
    'create-playlist',
    'remove',
    'rescan-root',
    'remove-root',
    'clear-ignore',
];
const TRACK_BATCH_ACTIONS: LibraryDirectoryBatchActionId[] = ['play', 'enqueue', 'create-playlist'];

/**
 * 一個 section 提供的批次動作，按固定順序（面板按鈕與命令都按這個順序）。
 * 批次 section 都是本地曲庫的：資料夾有全部七個（刪除、重掃根、移除根、恢復忽略目錄只對資料夾有意義），
 * 專輯與歌手只有播放、入隊、新建歌單。
 */
export const resolveDirectoryBatchActions = (
    config: { selectionType: LibraryDirectorySelectionType },
): LibraryDirectoryBatchActionId[] => (
    config.selectionType === 'folders' ? [...LOCAL_FOLDER_BATCH_ACTIONS] : [...TRACK_BATCH_ACTIONS]
);

/** 落在選中範圍的歌上的動作：範圍裡沒歌、或別的動作還在進行時都不可用。 */
const TRACK_SCOPE_ACTIONS = new Set<LibraryDirectoryBatchActionId>(['play', 'enqueue', 'create-playlist', 'remove']);

/** 批次能力：面板的按鈕與目錄命令面板都讀它（同一個來源，不各自判斷）。 */
export const resolveDirectoryBatchCapabilities = (
    config: { selectionType: LibraryDirectorySelectionType },
    context: Pick<LibraryDirectoryBatchContext, 'trackIds'>,
    pending: LibraryDirectoryBatchPending | null,
): LibraryDirectoryBatchCapabilities => ({
    actions: resolveDirectoryBatchActions(config),
    pending,
    canUseTracks: context.trackIds.length > 0 && !pending,
});

/** 這個動作此刻能不能對選中範圍用（只看範圍類動作；根上的動作由目錄樹那一行自己判斷）。 */
export const canRunDirectoryBatchAction = (
    capabilities: LibraryDirectoryBatchCapabilities,
    action: LibraryDirectoryBatchActionId,
): boolean => capabilities.actions.includes(action)
    && (!TRACK_SCOPE_ACTIONS.has(action) || capabilities.canUseTracks);

const UNSUPPORTED: LibraryMutationResult = { ok: false, reason: 'unsupported' };

/**
 * 把一個批次動作分派到配置裡的控制器（面板按鈕、命令面板、探針走同一個入口）。
 * section 不支援的動作、根上的動作缺引數時返回 unsupported，不調控制器。
 * 刪除與恢復忽略目錄之後的檢視收尾（afterAction）在控制器的 pending 期間執行。
 */
export const runDirectoryBatchAction = (
    config: LibraryDirectoryBatchConfig,
    action: LibraryDirectoryBatchActionId,
    context: LibraryDirectoryBatchContext,
    arg?: string,
): Promise<LibraryMutationResult> => {
    if (!resolveDirectoryBatchActions(config).includes(action)) return Promise.resolve(UNSUPPORTED);
    const { controller } = config;
    const after = config.afterAction ? { after: () => config.afterAction?.(action) } : undefined;
    switch (action) {
        case 'play': return controller.play(context);
        case 'enqueue': return controller.enqueue(context);
        case 'create-playlist': return arg?.trim() ? controller.createPlaylist(arg, context) : Promise.resolve(UNSUPPORTED);
        case 'remove': return controller.remove(context, after);
        case 'rescan-root': return arg ? controller.rescanRoot(arg, after) : Promise.resolve(UNSUPPORTED);
        case 'remove-root': return arg ? controller.removeRoot(arg, after) : Promise.resolve(UNSUPPORTED);
        case 'clear-ignore': return arg ? controller.clearIgnore(arg, after) : Promise.resolve(UNSUPPORTED);
    }
    return Promise.resolve(UNSUPPORTED);
};
