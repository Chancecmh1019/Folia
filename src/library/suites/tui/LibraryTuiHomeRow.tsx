import { traditionalMusicText } from '../../../utils/traditionalMusicDisplay';
import React from 'react';
import type { RowComponentProps } from 'react-window';
import type { LibraryDirectoryItem } from '../../core/directory/directory.contract';
import type { LibraryHomeCard } from '../../core/home/homeModel.contract';
import type { LibraryDirectoryRow } from '../../core/directory/directoryTree';
import { resolveDirectoryFolderLabel } from '../../core/directory/directoryItems';
import { resolveDirectoryNodeSelection } from '../../core/directory/directoryBatch';
import { isDirectoryItemHidden, isHideableDirectoryItem } from '../../core/directory/directoryVisibility';

// src/library/suites/tui/LibraryTuiHomeRow.tsx
// TUI 首頁目錄的一行：焦點 / 選中標記、名稱（本地資料夾按目錄樹縮排，可展開的節點帶 ▾ / ▸）、型別、曲目數、
// 說明，等寬排列。資料夾的說明格放路徑（虛擬的「全部歌曲」放它的名稱，規則見 core/directory/directoryItems）；
// 樹上對不上條目的節點（沒有直屬歌曲的上層資料夾、被忽略的資料夾）只用來表達層級。單擊移動焦點，雙擊開啟
// （節點是展開 / 摺疊）；可隱藏的條目行尾有 [隱藏] / [取消隱藏]。

/** TUI 目錄裡的一項：目錄條目（與 GridMap 同一個對映）帶著它背後的首頁卡片（開啟時用）。 */
export type LibraryTuiDirectoryEntry = LibraryDirectoryItem & { card: LibraryHomeCard };

export const LIBRARY_TUI_HOME_ROW_HEIGHT = 28;
export const LIBRARY_TUI_HOME_COLUMNS = 'grid-cols-[2ch_2ch_minmax(0,3fr)_9ch_6ch_minmax(0,2fr)_10ch]';

export type LibraryTuiHomeRowProps = {
    rows: LibraryDirectoryRow<LibraryTuiDirectoryEntry>[];
    /** 篩選、隱藏檢視之後的條目（樹節點的選中狀態按它算）。 */
    displayItems: LibraryTuiDirectoryEntry[];
    focusedRow: number;
    selectedIds: ReadonlySet<string>;
    hiddenIds: ReadonlySet<string>;
    /** 這個目錄有批次：顯示選中標記。 */
    showSelection: boolean;
    accentBackground: string;
    accentColor: string;
    typeLabel: (type: string | undefined) => string;
    ignoredLabel: string;
    hiddenLabel: string;
    hideLabel: string;
    unhideLabel: string;
    onFocusRow: (row: number) => void;
    onActivateRow: (row: number) => void;
    /** 沒有給時不顯示隱藏按鈕。 */
    onToggleHidden?: (item: LibraryTuiDirectoryEntry) => void;
};

const cell = 'truncate whitespace-pre';

const selectionMark = (row: LibraryDirectoryRow<LibraryTuiDirectoryEntry>, props: LibraryTuiHomeRowProps): string => {
    if (!props.showSelection) return ' ';
    if (row.kind === 'item') return props.selectedIds.has(String(row.item.id)) ? '*' : ' ';
    const selection = resolveDirectoryNodeSelection(row.node.path, props.displayItems, props.selectedIds);
    if (selection.state === 'all') return '*';
    return selection.state === 'none' ? ' ' : '~';
};

const LibraryTuiHomeRow = (props: RowComponentProps<LibraryTuiHomeRowProps>): React.ReactElement | null => {
    const { index, style, rows, focusedRow, hiddenIds, accentBackground, accentColor, typeLabel, onFocusRow, onActivateRow, onToggleHidden } = props;
    const row = rows[index];
    if (!row) return null;

    const isFocused = index === focusedRow;
    const item = row.kind === 'item' ? row.item : null;
    const hidden = item ? isDirectoryItemHidden(item, hiddenIds) : false;
    const hideable = item ? isHideableDirectoryItem(item) : false;
    const indent = '  '.repeat(row.depth);
    const fold = row.expandable ? (row.expanded ? '▾ ' : '▸ ') : (row.node ? '  ' : '');
    const name = traditionalMusicText(row.kind === 'node' || row.node ? (row.node?.name ?? '') : item?.name ?? '');
    const ignored = row.kind === 'node' && row.node.ignored;
    const description = item
        ? (item.type === 'folder' ? resolveDirectoryFolderLabel(item) : item.description ?? '')
        : ignored ? props.ignoredLabel : row.node?.path ?? '';
    const trackCount = item ? item.trackCount : row.node?.totalTrackCount;
    // Keep the provider's localized Uploads label, just as on the Bravais shortcuts.
    // Other providers' cloud collections still use the generic cloud type label.
    const itemType = item?.type === 'cloud' && typeof item.id === 'string' && item.id.startsWith('ytm-uploads:')
        ? item.name
        : typeLabel(item ? item.type : 'folder');

    return (
        <div
            role="option"
            aria-selected={isFocused}
            data-tui-home-row={index}
            data-tui-home-key={row.key}
            data-library-entry={item ? String(item.id) : undefined}
            data-tui-hidden={hidden || undefined}
            style={{
                ...style,
                backgroundColor: isFocused ? accentBackground : undefined,
                opacity: hidden || ignored ? 0.5 : row.kind === 'node' ? 0.75 : undefined,
            }}
            onClick={() => onFocusRow(index)}
            onDoubleClick={() => onActivateRow(index)}
            className={`grid cursor-default select-none ${LIBRARY_TUI_HOME_COLUMNS} items-center gap-x-3 px-4 text-[13px]`}
        >
            <span style={{ color: isFocused ? accentColor : undefined }}>{isFocused ? '>' : ' '}</span>
            <span style={{ color: accentColor }}>{selectionMark(row, props)}</span>
            <span className={`${cell} ${ignored ? 'line-through' : ''}`}>
                {`${indent}${fold}${name}`}
                {hidden ? <span className="opacity-70">{`  (${props.hiddenLabel})`}</span> : null}
            </span>
            <span className={`${cell} opacity-60`}>{itemType}</span>
            <span className="tabular-nums opacity-60">{trackCount ?? ''}</span>
            <span className={`${cell} opacity-55`}>{description}</span>
            <span>
                {hideable && onToggleHidden && item ? (
                    <button
                        type="button"
                        data-tui-toggle-hidden
                        title={hidden ? props.unhideLabel : props.hideLabel}
                        onClick={(event) => {
                            event.stopPropagation();
                            onToggleHidden(item);
                        }}
                        className="opacity-50 hover:opacity-100"
                    >
                        {`[${hidden ? props.unhideLabel : props.hideLabel}]`}
                    </button>
                ) : null}
            </span>
        </div>
    );
};

export default LibraryTuiHomeRow;
