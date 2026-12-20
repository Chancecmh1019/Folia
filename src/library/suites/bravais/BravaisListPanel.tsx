import React, { useEffect, useMemo, useRef } from 'react';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Check, ChevronLeft, ListPlus, ListX, Redo2, Undo2, X } from 'lucide-react';
import { List, useListRef, type RowComponentProps } from 'react-window';
import { useTranslation } from 'react-i18next';
import type { BravaisItem, BravaisLayer } from './bravaisLayer';
import type { BravaisDeleteMode } from './bravaisSeamModels';
import { BravaisSeamStatusLine } from './BravaisSeamCollection';
import BravaisSeamFilterField from './BravaisSeamFilterField';
import { setBravaisLinkedKey, useBravaisUiStore } from './bravaisUiStore';
import BravaisSeamCrumbs from './BravaisSeamCrumbs';
import BravaisSeamPlayScope from './BravaisSeamPlayScope';

// src/library/suites/bravais/BravaisListPanel.tsx
// 列表面板（設計稿 §5「面板」「歌曲列表」）：縫加寬到 min(420, 視口 − 52)，標題橫排壓在頂部，下面是工具行（本地資料夾的
// 排序）、可滾動列表（react-window 虛擬化）和底部的播放 / 入隊。列表順序 = 層的條目順序，過濾時只列匹配項。
// 列表 ↔ 牆雙向聯動：懸停一行，牆上這一項的所有可見副本高亮（is-linked）；單擊一行，相機飛到離縫最近的那一份並聚焦它
// （歌曲直接展開聚焦卡）；雙擊播放；懸停牆上的磁貼，這一行高亮並滾到可見。面板是導航狀態：返回（‹、Esc、瀏覽器後退）
// 先關它；麵包屑多一級「列表」。
// 刪除模式（useBravaisDeleteMode）：標題下面多一條模式欄（已移出幾首 · 撤銷 · 重做 · 完成），每行末尾一個 X，
// 底部的播放全部 / 入隊收起（草稿裡移出的歌還在歌單裡，不該被它們帶進佇列）。沒開著時底部靠右有「移除歌曲」入口。

export const BRAVAIS_LIST_ROW_HEIGHT = 44;

export type BravaisPanelActions = {
    close: () => void;
    /** 定位到離縫最近的一份並聚焦（歌曲展開聚焦卡）。 */
    locate: (itemKey: string) => void;
    play: (itemKey: string) => void;
    fold: () => void;
};

type RowProps = {
    items: readonly BravaisItem[];
    highlightKey: string | null;
    nowPlayingKey: string | null;
    actions: BravaisPanelActions;
    deleteMode: BravaisDeleteMode | undefined;
};

const ListRow = ({ index, style, items, highlightKey, nowPlayingKey, actions, deleteMode }: RowComponentProps<RowProps>): React.ReactElement | null => {
    const item = items[index];
    if (!item) return null;
    const classes = [
        'bravais-list-row',
        item.key === highlightKey ? 'is-linked' : '',
        item.key === nowPlayingKey ? 'is-current' : '',
        item.unavailable ? 'is-unavailable' : '',
        deleteMode ? 'is-deleting' : '',
    ].filter(Boolean).join(' ');
    const removeLabel = deleteMode?.removeLabel(item.title);
    return (
        <div
            style={style}
            className={classes}
            role="option"
            aria-selected={item.key === highlightKey}
            data-bravais-list-row={item.key}
            onMouseEnter={() => setBravaisLinkedKey(item.key)}
            onMouseLeave={() => setBravaisLinkedKey(null)}
            onClick={() => actions.locate(item.key)}
            onDoubleClick={() => actions.play(item.key)}
        >
            <span className="bravais-list-badge">{item.badge}</span>
            <span className="bravais-list-text">
                <strong>{item.title}</strong>
                {item.subtitle && <small title={item.subtitleHint}>{item.subtitle}</small>}
            </span>
            {item.durationLabel && <span className="bravais-list-time">{item.durationLabel}</span>}
            {deleteMode && (
                <button
                    type="button"
                    className="bravais-list-remove"
                    data-bravais-list-remove={item.key}
                    aria-label={removeLabel}
                    title={removeLabel}
                    onClick={(event) => {
                        event.stopPropagation();
                        deleteMode.remove(item.key);
                    }}
                    onDoubleClick={event => event.stopPropagation()}
                >
                    <X aria-hidden />
                </button>
            )}
        </div>
    );
};

const BravaisListPanel: React.FC<{ layer: BravaisLayer; depth: number; actions: BravaisPanelActions }> = ({ layer, actions }) => {
    const { t } = useTranslation();
    const listRef = useListRef(null);
    const { seam, entries } = layer;
    const collection = seam.collection;
    const linkedKey = useBravaisUiStore(state => state.linkedKey);
    const wallHoverKey = useBravaisUiStore(state => state.wallHoverKey);
    const highlightKey = wallHoverKey ?? linkedKey;
    const items = layer.items;

    // 懸停牆上的磁貼：滾到對應的行（離散事件，不跟指標逐幀）。
    useEffect(() => {
        if (!wallHoverKey) return;
        const index = items.findIndex(item => item.key === wallHoverKey);
        if (index >= 0) listRef.current?.scrollToRow({ index, align: 'smart', behavior: 'smooth' });
    }, [items, listRef, wallHoverKey]);

    // 面板關掉時撤掉聯動高亮。
    useEffect(() => () => {
        setBravaisLinkedKey(null);
        useBravaisUiStore.setState({ wallHoverKey: null });
    }, []);

    const deleteMode = entries?.deleteMode;
    // 用鍵盤按底部的「移除歌曲」進入：那個按鈕隨即卸掉，焦點交給模式欄的「完成」，不掉到 body 上。
    const focusDoneRef = useRef(false);
    const doneRef = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        if (!deleteMode || !focusDoneRef.current) return;
        focusDoneRef.current = false;
        doneRef.current?.focus();
    }, [deleteMode]);
    const rowProps = useMemo<RowProps>(() => ({
        items,
        highlightKey,
        nowPlayingKey: layer.nowPlayingKey,
        actions,
        deleteMode,
    }), [actions, deleteMode, highlightKey, items, layer.nowPlayingKey]);
    const sort = entries?.sort;

    return (
        <div className="bravais-seam-panel" data-bravais-list={layer.key}>
            <div className="bravais-seam-crumbs">
                <button type="button" className="bravais-seam-back" data-bravais-seam-action="close-list" onClick={actions.close}
                    aria-label={t('libraryBravais.seamBack')} title={t('libraryBravais.seamBack')}>
                    <ChevronLeft aria-hidden />
                </button>
                <BravaisSeamCrumbs layer={layer} panelLabel={entries?.listCrumb ?? ''} onClosePanel={actions.close} />
                <button type="button" className="bravais-seam-level" data-bravais-seam-action="hide" onClick={actions.fold}>
                    {t('libraryBravais.seamFold')}
                </button>
            </div>
            {layer.seam.filter && <BravaisSeamFilterField filter={layer.seam.filter} variant="panel" />}
            <h2 className="bravais-panel-title" data-bravais-seam-title>{seam.title}</h2>
            <div className="bravais-seam-meta">{seam.meta}</div>
            {deleteMode && (
                <div className="bravais-delete-bar" data-bravais-delete-mode role="group" aria-label={deleteMode.title}>
                    <div className="bravais-delete-bar-text">
                        <strong>{deleteMode.title}</strong>
                        <small aria-live="polite">{deleteMode.status}</small>
                    </div>
                    <button type="button" className="bravais-seam-icon" data-bravais-delete-action="undo" disabled={!deleteMode.canUndo}
                        onClick={deleteMode.undo} aria-label={deleteMode.undoLabel} title={deleteMode.undoLabel}>
                        <Undo2 aria-hidden />
                    </button>
                    <button type="button" className="bravais-seam-icon" data-bravais-delete-action="redo" disabled={!deleteMode.canRedo}
                        onClick={deleteMode.redo} aria-label={deleteMode.redoLabel} title={deleteMode.redoLabel}>
                        <Redo2 aria-hidden />
                    </button>
                    <button ref={doneRef} type="button" className="bravais-chrome-button bravais-delete-done" data-bravais-delete-action="done" onClick={deleteMode.exit}>
                        <Check aria-hidden />{deleteMode.doneLabel}
                    </button>
                </div>
            )}
            {sort && (
                <div className="bravais-panel-tools" data-bravais-list-sort>
                    <select
                        value={sort.field}
                        aria-label={entries?.panelTitle}
                        data-bravais-list-sort-field
                        onChange={event => sort.setField(event.target.value)}
                    >
                        {sort.fields.map(field => <option key={field.value} value={field.value}>{field.label}</option>)}
                    </select>
                    <button type="button" className="bravais-seam-icon" data-bravais-list-sort-direction={sort.direction}
                        onClick={sort.toggleDirection} aria-label={sort.directionLabel} title={sort.directionLabel}>
                        {sort.direction === 'asc' ? <ArrowUpNarrowWide aria-hidden /> : <ArrowDownWideNarrow aria-hidden />}
                    </button>
                </div>
            )}
            <div className="bravais-panel-list" role="listbox" aria-label={entries?.panelTitle}>
                {items.length > 0 ? (
                    <List
                        listRef={listRef}
                        rowCount={items.length}
                        rowHeight={BRAVAIS_LIST_ROW_HEIGHT}
                        rowComponent={ListRow}
                        rowProps={rowProps}
                        overscanCount={6}
                        className="custom-scrollbar"
                        style={{ height: '100%', width: '100%' }}
                    />
                ) : collection?.status && <BravaisSeamStatusLine status={collection.status} />}
            </div>
            {!deleteMode && <div className="bravais-seam-actions">
                <BravaisSeamPlayScope seam={seam} buttonClassName="bravais-chrome-button" />
                {seam.onEnqueueScope && (
                    <button type="button" className="bravais-chrome-button" data-bravais-seam-action="enqueue-scope" onClick={seam.onEnqueueScope}>
                        <ListPlus aria-hidden />{seam.scopeLabels?.enqueue ?? t('libraryBravais.enqueueAll')}
                    </button>
                )}
                {entries?.enterDeleteMode && (
                    <button type="button" className="bravais-chrome-button bravais-delete-enter" data-bravais-seam-action="delete-mode"
                        disabled={entries.enterDeleteMode.disabled}
                        onClick={(event) => {
                            focusDoneRef.current = event.detail === 0;
                            entries.enterDeleteMode?.enter();
                        }}>
                        <ListX aria-hidden />{entries.enterDeleteMode.label}
                    </button>
                )}
            </div>}
        </div>
    );
};

export default BravaisListPanel;
