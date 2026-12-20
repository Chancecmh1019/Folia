import type {
    LibraryDirectoryItem,
    LibraryDirectoryNode,
    LibraryDirectoryNodeSelection,
    LibraryDirectoryVisibilityMode,
} from '../../core/directory/directory.contract';
import type { LibraryHomeCard, LibraryHomeGroupView, LibraryHomeTabView } from '../../core/home/homeModel.contract';
import { homeCardToDirectoryItem } from '../../core/directory/directoryItems';
import { isDirectoryItemHidden, isHideableDirectoryItem } from '../../core/directory/directoryVisibility';
import {
    LIBRARY_HOME_SPECIAL_ORDER,
    resolveLibraryHomeSpecial,
    type LibraryHomeCardSource,
    type LibraryHomeSpecialKind,
} from '../../core/home/homeSpecialCards';
import { resolveDirectoryRows } from '../../core/directory/directoryTree';
import { cycleIndex } from '../../core/home/homeSources';
import { resolveDirectoryNodeSelection, resolveNextDirectoryNodeSelectionTarget } from '../../core/directory/directoryBatch';
import type { LibraryHomeExtraTab } from '../../core/suite/suite.contract';
import type { BravaisItem, BravaisSeamTab } from './bravaisLayer';
import type { BravaisDirectoryRow } from './bravaisHomeModels';
import { homeCardItemKey, projectHomeCardItem, type HomeCardLabels } from './bravaisProjection';

// src/library/suites/bravais/bravaisHomeProjection.ts
// 首頁的純投影（設計稿 §10.5、§5「目錄樹 = GridMap 的批次模式」）：
// - 首頁卡片 → 目錄條目（與 GridMap、TUI 同一個對映）→ 牆上的磁貼，帶上眼睛按鈕、管理隱藏視圖裡的已隱藏、
//   批次模式裡的選中 / 未選中（灰度 + 半透明）；
// - 牆的模式與過濾身份：批次模式與「只看隱藏」怕重複，退化為以縫為中心的有限拼貼；瀏覽與「管理隱藏」平常是無限拼貼，
//   設定「首頁只用有限牆」（useLibraryWallLookStore 的 homeFinite）開著時也是有限拼貼；
//   過濾身份（wall.filterKey）裡帶上二級切換的 section，所以切本地四行、進出管理隱藏 / 批次都從縫的兩側邊緣整面翻；
// - 目錄樹面板的行：core 的 resolveDirectoryRows 排樹，三態與「僅本層」沿用 resolveDirectoryNodeSelection /
//   resolveNextDirectoryNodeSelectionTarget（與 GridMap 的批次面板同一套）；
// - F6 切頁籤：跳過不可用的頁籤，繞回。
// - 特殊集合（core 的 resolveLibraryHomeSpecial）：磁貼帶 special（型別標籤換樣式）；縫裡的直達入口（projectHomeShortcuts）
//   只列此刻真有的那幾張——資料裡有、沒被隱藏——按固定先後排。

/** 首頁的一個目錄條目：帶著原卡片與它在牆上的條目 key。 */
export type BravaisHomeEntry = LibraryDirectoryItem & { card: LibraryHomeCard; itemKey: string };

export const toHomeEntry = (card: LibraryHomeCard): BravaisHomeEntry => ({
    ...homeCardToDirectoryItem(card),
    card,
    itemKey: homeCardItemKey(card),
});

export type BravaisHomeWallMode = { mode: 'infinite' | 'finite'; filterKey: string };

/** 牆此刻是哪種拼貼、過濾身份是什麼（變了就從縫的兩側邊緣翻）。 */
export const resolveHomeWallMode = ({
    section,
    visibilityMode,
    batch,
    query,
    finiteOnly = false,
}: {
    /** 二級切換的 section（線上頁籤給頁籤自己）。 */
    section: string;
    visibilityMode: LibraryDirectoryVisibilityMode;
    /** 目錄樹面板開著（批次模式）。 */
    batch: boolean;
    /** 這一頁的過濾詞（目錄會話的 query；瀏覽、管理隱藏、批次模式裡都生效）。 */
    query: string;
    /** 首頁只用有限牆（設定開關；首頁 Folia 的標籤頁籤一直這樣）：瀏覽與「管理隱藏」也給有限拼貼，不迴圈重複。 */
    finiteOnly?: boolean;
}): BravaisHomeWallMode => {
    const text = query.trim();
    if (batch) return { mode: 'finite', filterKey: `${section}|batch|${text}` };
    // 當前頁過濾（設計稿 §7.6 / §4）：過濾中退化為以縫為中心的有限拼貼（不重複）；過濾身份帶上詞，換詞就從縫的兩側翻。
    if (visibilityMode === 'manage-hidden-only') return { mode: 'finite', filterKey: `${section}|hidden-only${text ? `|${text}` : ''}` };
    if (text) return { mode: 'finite', filterKey: `${section}|${visibilityMode}|filter|${text}` };
    // 換開關時 mode 變了，stage 照樣整面翻（bravaisDisplayUpdate 比 mode），過濾身份不用另帶標記。
    const mode = finiteOnly ? 'finite' : 'infinite';
    if (visibilityMode === 'manage') return { mode, filterKey: `${section}|manage` };
    return { mode, filterKey: section };
};

type HomeItemFlags = Pick<BravaisItem, 'hideable' | 'hidden' | 'selected' | 'dimmed' | 'direct'>;

/** 投影快取：卡片與標記都沒變的條目複用上一次的物件（磁貼按條目身份 memo，選一張卡不該讓整面牆重渲染）。 */
export type BravaisHomeItemCache = Map<string, { card: LibraryHomeCard; flags: string; labels: HomeCardLabels; item: BravaisItem }>;

export const createHomeItemCache = (): BravaisHomeItemCache => new Map();

const flagsKey = (flags: HomeItemFlags) => [flags.hideable, flags.hidden, flags.selected, flags.dimmed, flags.direct].map(Number).join('');

const projectHomeItem = (
    card: LibraryHomeCard,
    itemKey: string,
    labels: HomeCardLabels,
    flags: HomeItemFlags,
    special: LibraryHomeSpecialKind | null,
): BravaisItem => {
    const item = projectHomeCardItem(card, labels, { key: itemKey, direct: flags.direct });
    (Object.keys(flags) as (keyof HomeItemFlags)[]).forEach(key => {
        if (flags[key]) item[key] = true;
    });
    if (special) item.special = special;
    return item;
};

/**
 * 牆上顯示的條目（呼叫方已按隱藏檢視與批次的過濾詞選好了 entries）：
 * - 可隱藏的（歌單類）帶眼睛按鈕；管理隱藏視圖裡已隱藏的灰度 + 半透明；
 * - 批次模式（selectedIds 不為 null）裡沒選中的灰度 + 半透明，選中的帶勾；
 * - 私人 FM 點了直接播放（direct）。
 */
export const projectHomeWallItems = (
    entries: readonly BravaisHomeEntry[],
    {
        hiddenIds,
        visibilityMode,
        selectedIds,
        isDirect,
        source,
    }: {
        hiddenIds: ReadonlySet<string>;
        visibilityMode: LibraryDirectoryVisibilityMode;
        /** 批次模式的選擇；不在批次模式時為 null。 */
        selectedIds: ReadonlySet<string> | null;
        isDirect: (card: LibraryHomeCard) => boolean;
        /** 卡片來源（特殊集合的判定按來源解釋身份欄位）。 */
        source: LibraryHomeCardSource;
    },
    labels: HomeCardLabels,
    cache?: BravaisHomeItemCache,
): BravaisItem[] => entries.map(entry => {
    const id = String(entry.id);
    const hideable = isHideableDirectoryItem(entry);
    const hidden = hideable && hiddenIds.has(id);
    const selected = selectedIds ? selectedIds.has(id) : false;
    const flags: HomeItemFlags = {
        hideable,
        hidden: hidden && visibilityMode !== 'browse',
        selected,
        dimmed: selectedIds ? !selected : visibilityMode !== 'browse' && hidden,
        direct: isDirect(entry.card),
    };
    const key = flagsKey(flags);
    const cached = cache?.get(entry.itemKey);
    if (cached && cached.card === entry.card && cached.flags === key && cached.labels === labels) return cached.item;
    const item = projectHomeItem(entry.card, entry.itemKey, labels, flags, resolveLibraryHomeSpecial(entry.card, source));
    cache?.set(entry.itemKey, { card: entry.card, flags: key, labels, item });
    return item;
});

/** 縫裡一個直達入口要的東西（還沒接上「開啟」：surface 拿 card 去開，stage 拿 itemKey 去牆上找起點）。 */
export type BravaisHomeShortcutSpec = {
    special: LibraryHomeSpecialKind;
    /** 全名（卡片名，已翻譯）：入口只顯示圖示，它進 aria-label / title。 */
    label: string;
    card: LibraryHomeCard;
    /** 這張卡在牆上的條目 key（此刻不一定在牆上：本地別的 section、被過濾掉）。 */
    itemKey: string;
    /** 點了直接播放、不進新層（私人 FM）。 */
    direct: boolean;
};

/**
 * 直達入口：這個來源裡（不限當前 section）此刻真有的特殊集合，每種一個，按固定先後。被隱藏的不列（隱藏的條目不出現在
 * 瀏覽裡，入口同理）；過濾詞不影響（入口不是牆的內容）。
 */
export const projectHomeShortcuts = (
    cards: readonly LibraryHomeCard[],
    {
        source,
        hiddenIds,
        isDirect,
    }: {
        source: LibraryHomeCardSource;
        hiddenIds: ReadonlySet<string>;
        isDirect: (card: LibraryHomeCard) => boolean;
    },
): BravaisHomeShortcutSpec[] => {
    const found = new Map<LibraryHomeSpecialKind, BravaisHomeShortcutSpec>();
    for (const card of cards) {
        const special = resolveLibraryHomeSpecial(card, source);
        if (!special || found.has(special)) continue;
        if (isDirectoryItemHidden(homeCardToDirectoryItem(card), hiddenIds)) continue;
        found.set(special, { special, label: card.name, card, itemKey: homeCardItemKey(card), direct: isDirect(card) });
    }
    return LIBRARY_HOME_SPECIAL_ORDER.flatMap(special => {
        const spec = found.get(special);
        return spec ? [spec] : [];
    });
};

export type BravaisDirectoryRowLabels = {
    ignored: string;
    /** 「僅本層 N 首」。 */
    direct: (count: number) => string;
    /** 「已選 N / M」。 */
    selection: (selected: number, total: number) => string;
    /** 「N 首」。 */
    tracks: (count: number) => string;
};

/** 點一行之後要怎麼改選擇（三態 + 僅本層，與 GridMap 的目錄樹一致）。 */
export type BravaisDirectoryRowTarget = { ids: string[]; selected: boolean };

const rowSelectionTarget = (selection: LibraryDirectoryNodeSelection): BravaisDirectoryRowTarget => {
    const next = resolveNextDirectoryNodeSelectionTarget(selection);
    if (next === 'none') return { ids: selection.itemIds, selected: false };
    if (next === 'direct') return { ids: selection.directItemIds, selected: true };
    return { ids: selection.itemIds, selected: true };
};

/**
 * 目錄樹面板的行與每一行被點時的選擇變化。displayItems 是已按過濾詞篩過的條目（與批次範圍同一份）；trees 給了
 * （本地資料夾）就排成樹（篩選時只留匹配的資料夾與上層、壓縮單子鏈、collapsedIds 裡的不展開），樹節點的三態按子樹下
 * 顯示著的卡片算；專輯 / 歌手（沒有樹）是平鋪的條目，只有選中與沒選中。
 */
export const projectDirectoryRows = ({
    displayItems,
    trees,
    query,
    collapsedIds,
    selectedIds,
    labels,
}: {
    displayItems: readonly LibraryDirectoryItem[];
    trees?: readonly LibraryDirectoryNode[];
    query: string;
    collapsedIds: ReadonlySet<string>;
    selectedIds: ReadonlySet<string>;
    labels: BravaisDirectoryRowLabels;
}): { rows: BravaisDirectoryRow[]; targets: ReadonlyMap<string, BravaisDirectoryRowTarget> } => {
    const targets = new Map<string, BravaisDirectoryRowTarget>();
    const rows = resolveDirectoryRows({ displayItems, trees, query, collapsedIds }).map((row): BravaisDirectoryRow => {
        const node = row.node;
        if (!node) {
            // 平鋪的條目（專輯、歌手、樹外的「全部歌曲」）：選中與沒選中。
            const item = row.kind === 'item' ? row.item : null;
            const id = item ? String(item.id) : '';
            const selected = selectedIds.has(id);
            targets.set(row.key, { ids: [id], selected: !selected });
            return {
                key: row.key,
                label: item?.name ?? '',
                detail: typeof item?.trackCount === 'number' ? labels.tracks(item.trackCount) : item?.description ?? '',
                depth: row.depth,
                selection: selected ? 'all' : 'none',
                selectable: Boolean(item),
                expandable: false,
                expanded: false,
                ignored: false,
            };
        }
        const selection = resolveDirectoryNodeSelection(node.path, displayItems, selectedIds);
        targets.set(row.key, rowSelectionTarget(selection));
        const ignored = Boolean(node.ignored);
        return {
            key: row.key,
            label: node.name,
            detail: ignored
                ? labels.ignored
                : selection.state === 'direct'
                    ? labels.direct(node.directTrackCount)
                    : selection.itemIds.length > 0 && selection.selectedCount > 0
                        ? labels.selection(selection.selectedCount, selection.itemIds.length)
                        : labels.tracks(node.totalTrackCount),
            depth: row.depth,
            selection: selection.state,
            selectable: selection.itemIds.length > 0,
            expandable: row.expandable,
            expanded: row.expanded,
            nodeId: node.id,
            ignored,
            ...(row.depth === 0 && !ignored ? { rootPath: node.rootPath } : {}),
            ...(ignored ? { ignoredPath: node.path } : {}),
        };
    });
    return { rows, targets };
};

/** 全選框的三態：一個沒選 / 顯示著的全選了 / 部分。 */
export const resolveSelectAllState = (selectedCount: number, displayCount: number): 'none' | 'partial' | 'all' => (
    selectedCount === 0 ? 'none' : selectedCount >= displayCount ? 'all' : 'partial'
);

/**
 * F6 / Shift+F6：從當前頁籤往前 / 往後找下一個可用的（繞回）；只有它自己可用時為 null。
 * 走 core 的 cycleIndex，與網格 / TUI 的 Tab 迴圈同一套規則（當前頁籤被隱藏、不在列表裡時，往前從最後一個找起）。
 */
export const cycleHomeTab = (
    tabs: readonly { key: string; disabledReason?: string }[],
    active: string,
    delta: 1 | -1,
): string | null => {
    const index = cycleIndex(tabs, tabs.findIndex(tab => tab.key === active), delta, tab => !tab.disabledReason);
    return index < 0 || tabs[index].key === active ? null : tabs[index].key;
};

/**
 * 首頁兩級頁籤的一級那一排：組（Folia、當前線上音源、本地、Navidrome）在前，擴充套件頁簽在後；key 是組的 key。
 * 有擴充套件頁籤開著時組都不算選中。
 */
export const projectHomeSeamGroups = (
    groups: readonly LibraryHomeGroupView[],
    extraTabs: readonly Pick<LibraryHomeExtraTab, 'id' | 'label' | 'active'>[] = [],
): BravaisSeamTab[] => {
    const extraActive = extraTabs.some(tab => tab.active);
    return [
        ...groups.map(group => ({
            key: group.key,
            label: group.label,
            active: !extraActive && group.active,
            disabled: group.target === null,
            ...(group.disabledReason ? { title: group.disabledReason } : {}),
        })),
        ...extraTabs.map(entry => ({ key: entry.id, label: entry.label, active: entry.active, disabled: false })),
    ];
};

/**
 * F6 / Shift+F6 的那一排：原生頁籤加擴充套件頁籤（與網格首頁 Tab 迴圈的 navigationTabs 同一個順序），當前項是開著的
 * 擴充套件頁籤，沒有就是原生的當前頁籤。返回下一個要選的 key，規則同 cycleHomeTab。
 */
export const cycleHomeSeamTab = (
    tabs: readonly Pick<LibraryHomeTabView, 'key' | 'disabledReason'>[],
    active: string,
    extraTabs: readonly Pick<LibraryHomeExtraTab, 'id' | 'active'>[],
    delta: 1 | -1,
): string | null => cycleHomeTab(
    [...tabs, ...extraTabs.map(entry => ({ key: entry.id }))],
    extraTabs.find(entry => entry.active)?.id ?? active,
    delta,
);
