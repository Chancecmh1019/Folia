import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { motion } from 'framer-motion';
import { List, useListRef } from 'react-window';
import { GripVertical } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { selectDisplaySong, usePlaybackStore } from '../../stores/usePlaybackStore';
import { getSongArtistLabel } from '../../services/onlineMusic/songMetadata';
import { getPlaybackSongKey } from '../../utils/appPlaybackGuards';
import { isTextEntryTarget } from '../../utils/keyboardTargets';
import { canSaveQueueAsPlaylist } from '../../utils/queueReorder';
import { buildQueueSearchIndex } from '../command-palette/queueSearchIndex';
import { normalizeSearchText, splitWords } from '../command-palette/search/normalize';
import { QUEUE_ISLAND_ROW_HEIGHT } from './queueDragGeometry';
import { useQueueDragReorder } from './useQueueDragReorder';
import { WallToolsQueueIslandHeader } from './WallToolsQueueIslandHeader';
import { WallToolsQueueRow, type QueueIslandRowActions, type QueueIslandRowProps } from './WallToolsQueueRow';
import type { WallToolsHost } from './wallToolsHost';
import './WallToolsQueueIsland.css';

// src/components/wall/WallToolsQueueIsland.tsx
// 牆面工具面板（WallToolsButton，bravais 與 Lattice 共用）上方的佇列浮島：由快捷排的「佇列」格開合（偏好記在
// useLatticeSettingsStore.wallToolsQueueIslandOpen），和麵板一起出現、一起收起，私人 FM 下不顯示。
// 佇列資料直接讀 usePlaybackStore（playQueue、currentSong、activePlaybackContext），動作全部經宿主（wallToolsHost）。
// 「當前歌」標記與開啟時的居中用顯示歌曲（selectDisplaySong：automix 交叉淡入時仍是正在淡出、聽得見的那首），與播放頁、
// Lattice 一致；顯示的那首與內部 currentSong（淡入的那首）都不能從浮島移除（與 Electron 舞臺的 remove 拒絕移除當前曲目
// 一致，也免得移除後預取視窗落空），這兩行不給「移除」與「下一首播放」（後者對當前那首本來就是空操作）。
// - 頭部（WallToolsQueueIslandHeader）：「播放佇列 · N 首」、搜尋（內聯輸入框）、存為本地歌單（內聯輸入框）、清空（兩步確認）。
// - 搜尋：與遙控視窗的佇列搜尋同一條規則（命令面板的佇列索引，輸入的每個詞都在一首歌的檢索文字裡才算匹配），列表只留匹配的行，
//   行號（列表裡的位置）經 matches 映射回佇列下標，動作都按佇列下標走。篩選中不能拖拽排序、不能 Alt+↑↓（挪的是篩掉的行之間的
//   相對位置，看不出挪到了哪），其餘照常。浮島高度仍按整個佇列算，打字時不跳。新的搜尋詞從頂上看起，清掉搜尋詞時把當前歌曲
//   滾回正中。搜尋框裡 ↓ 進第一行、Enter 播放第一首匹配；第一行上 ↑ 回到搜尋框。
// - 列表：react-window 虛擬列表，行元件 WallToolsQueueRow；點行播放不跳頁；懸停 / 聚焦行出現下一首播放、移到末尾、移除；
//   手柄拖拽排序（useQueueDragReorder）；鍵盤 Enter 播放、Alt+↑↓ 挪一位並播報、Delete 移除、↑↓ 在行之間移焦，
//   用掉的按鍵都 preventDefault（bravais 的 window 按鍵監聽認 defaultPrevented）。Delete 在浮島裡（只讀時、當前行上、
//   焦點在懸停動作按鈕或頭部按鈕上）一律被浮島消費，不會漏到 bravais 的批次移除；文字輸入框裡的 Delete 照常刪字。
// - 滾動：開啟後先在 layout 階段同步量出列表的真實高度，量到之後再把當前歌曲滾到正中；切歌時 smart 平滑滾動，拖拽中跳過。
// - Esc 分層：拖拽中只撤拖拽；內聯輸入（命名、搜尋）/ 清空待確認時只撤這一步；否則交給面板（WallToolsSurface 一起收起面板與浮島）。
// - 外部舞臺播放（activePlaybackContext === 'stage'）時只讀：只能點歌播放。

/** 頭部高度（px）；浮島高度 = 上下邊框 + 頭部 + 最多 8 行，至少 112px（視窗矮時由 CSS 只壓縮浮島）。 */
const ISLAND_HEADER_HEIGHT = 36;
const ISLAND_MAX_VISIBLE_ROWS = 8;
const ISLAND_MIN_HEIGHT = 112;
/** 浮島上下各 1px 邊框（border-box：高度裡要把它們算上，否則 2–8 首時列表少 2px，出捲軸、末行被裁）。 */
const ISLAND_BORDER_HEIGHT = 2;

export const queueIslandHeight = (rowCount: number) => Math.max(
    ISLAND_MIN_HEIGHT,
    ISLAND_BORDER_HEIGHT + ISLAND_HEADER_HEIGHT + Math.min(rowCount, ISLAND_MAX_VISIBLE_ROWS) * QUEUE_ISLAND_ROW_HEIGHT,
);

/** 按行數算出的列表理想高度（還沒量到真實高度時先用它）。 */
const idealListHeight = (rowCount: number) => queueIslandHeight(rowCount) - ISLAND_BORDER_HEIGHT - ISLAND_HEADER_HEIGHT;

/** 與面板一起開啟時浮島晚出現的那一拍（秒）：面板入場 0.2s，浮島在它走了一小半時才開始浮現。 */
const TRAIL_PANEL_DELAY = 0.09;

/** 搜尋命中的佇列下標（按佇列順序）；搜尋詞為空時是 null（不篩選，行號就是佇列下標）。 */
const filterQueue = (searchTexts: readonly string[], query: string): number[] | null => {
    const words = splitWords(normalizeSearchText(query));
    if (words.length === 0) return null;
    const matches: number[] = [];
    searchTexts.forEach((text, index) => {
        if (words.every(word => text.includes(word))) matches.push(index);
    });
    return matches;
};

export function WallToolsQueueIsland({ id, host, trailsPanel = false, onClosePanel }: { id: string; host: WallToolsHost; trailsPanel?: boolean; onClosePanel: () => void }) {
    const { t } = useTranslation();
    const playQueue = usePlaybackStore(state => state.playQueue);
    const currentSong = usePlaybackStore(state => state.currentSong);
    const displaySong = usePlaybackStore(selectDisplaySong);
    // 外部舞臺播放（activePlaybackContext === 'stage'）時只讀。它包含了「正在播放」舞臺（isNowPlayingStageActive 是
    // stage 且來源為 now-playing）——那時應用的 clearQueue / shuffleQueue 都是空操作，浮島也就不給清空與編輯。
    const readOnly = usePlaybackStore(state => state.activePlaybackContext === 'stage');
    const currentSongKey = displaySong ? getPlaybackSongKey(displaySong) : null;
    const playingSongKey = currentSong ? getPlaybackSongKey(currentSong) : null;
    const currentIndex = useMemo(
        () => (currentSongKey ? playQueue.findIndex(song => getPlaybackSongKey(song) === currentSongKey) : -1),
        [currentSongKey, playQueue],
    );
    const canSave = useMemo(
        () => !readOnly && canSaveQueueAsPlaylist(currentSong, playQueue),
        [currentSong, playQueue, readOnly],
    );

    // 搜尋：searching 是輸入框開著，query 是輸入的詞；檢索文字只在開著搜尋時按佇列建一份。
    const [searching, setSearching] = useState(false);
    const [query, setQuery] = useState('');
    const searchTexts = useMemo(
        () => (searching ? buildQueueSearchIndex(playQueue).map(entry => entry.searchText) : []),
        [playQueue, searching],
    );
    const matches = useMemo(() => (searching ? filterQueue(searchTexts, query) : null), [query, searchTexts, searching]);
    const filtering = matches !== null;
    const rowCount = matches ? matches.length : playQueue.length;
    /** 當前歌曲在列表裡的行號（被篩掉了就是 -1）。 */
    const currentRow = matches ? matches.indexOf(currentIndex) : currentIndex;

    const listRef = useListRef(null);
    const frameRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);
    // 列表的畫素高度：自己量列表外框（視窗矮時浮島會被壓縮），以數字交給 react-window——它拿到的是確定的高度，
    // 開啟那一幀的居中滾動就不會落在「還沒量完、高度當 0」的那一刻。量到之前先用按行數算出的理想高度。
    const [measuredListHeight, setMeasuredListHeight] = useState<number | null>(null);
    const [announcement, setAnnouncement] = useState({ text: '', nonce: 0 });

    // 行動作與按鍵處理讀這裡（身份穩定的 actions 物件，行不因為它重渲染）。
    const latest = useRef({ playQueue, matches, host, readOnly, currentRow, currentSongKey, playingSongKey, t });
    latest.current = { playQueue, matches, host, readOnly, currentRow, currentSongKey, playingSongKey, t };

    /** 第 row 行（列表裡的位置）對應的佇列下標（不篩選時就是 row）。 */
    const queueIndexAt = useCallback((row: number) => {
        const rows = latest.current.matches;
        return rows ? rows[row] ?? -1 : row;
    }, []);

    /** 第 index 行是不是正在播放（顯示的那首或內部 currentSong）：這兩行不能移除、不能「下一首播放」。 */
    const isPlayingRow = useCallback((index: number) => {
        const song = latest.current.playQueue[index];
        if (!song) return false;
        const key = getPlaybackSongKey(song);
        return key === latest.current.currentSongKey || key === latest.current.playingSongKey;
    }, []);

    /** 播報一句（每次換一個子節點，同一句連說兩次讀屏也會再讀）。 */
    const announce = useCallback((text: string) => {
        setAnnouncement(previous => ({ text, nonce: previous.nonce + 1 }));
    }, []);

    /** 把第 row 行（列表裡的位置）滾進視口並把焦點放到它的主按鈕上（那一行可能要等滾動後才掛載，最多再等兩幀）。 */
    const focusRow = useCallback((row: number) => {
        const list = listRef.current;
        const { matches: rows, playQueue: queue } = latest.current;
        if (!list || row < 0 || row >= (rows ? rows.length : queue.length)) return;
        list.scrollToRow({ index: row, align: 'auto', behavior: 'instant' });
        let attempts = 3;
        const tryFocus = () => {
            const button = list.element?.querySelector<HTMLButtonElement>(`[data-queue-row="${row}"] .lattice-tools-island-song`);
            if (button) button.focus({ preventScroll: true });
            else if (--attempts > 0) requestAnimationFrame(tryFocus);
        };
        requestAnimationFrame(tryFocus);
    }, [listRef]);

    const moveSong = useCallback((from: number, to: number) => {
        const { host: currentHost, t: translate, readOnly: locked } = latest.current;
        // 拖拽 / Alt+↑↓ 提交的這一刻再查一次：拖到一半外部舞臺接管了播放，就不再改佇列。
        if (locked) return;
        currentHost.moveQueueSong(from, to);
        announce(translate('wallTools.queueMoved', { position: to + 1 }));
    }, [announce]);

    const keyAt = useCallback((index: number) => {
        const song = latest.current.playQueue[index];
        return song ? getPlaybackSongKey(song) : null;
    }, []);

    const reorder = useQueueDragReorder({
        captureRef: frameRef,
        getScrollElement: () => listRef.current?.element ?? null,
        rowCount: playQueue.length,
        keyAt,
        onDrop: moveSong,
    });
    const { drag, beginDrag, ghostRef, cancel: cancelDrag, isDragging } = reorder;

    /** 行上的按鍵（row 是列表裡的位置）：Enter 播放、↑↓ 移焦（搜尋框開著時第一行再 ↑ 回到搜尋框）、Alt+↑↓ 挪一位
     *  （篩選中不行）、Delete 移除；用掉的都 preventDefault。 */
    const handleRowKeyDown = useCallback((row: number, event: ReactKeyboardEvent<HTMLButtonElement>) => {
        if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey) return;
        const { playQueue: queue, matches: rows, host: currentHost, readOnly: locked } = latest.current;
        const { key, altKey, shiftKey } = event;
        const index = queueIndexAt(row);
        const visibleCount = rows ? rows.length : queue.length;
        if (key === 'Enter' && !altKey && !shiftKey) {
            event.preventDefault();
            const song = queue[index];
            if (song) currentHost.playQueueSong(song);
            return;
        }
        if ((key === 'ArrowUp' || key === 'ArrowDown') && !shiftKey) {
            event.preventDefault();
            const target = row + (key === 'ArrowUp' ? -1 : 1);
            if (target < 0 && !altKey) {
                searchInputRef.current?.focus();
                return;
            }
            if (target < 0 || target >= visibleCount) return;
            if (altKey) {
                if (locked || rows) return;
                moveSong(index, target);
            }
            focusRow(target);
            return;
        }
        if (key === 'Delete') {
            // 不管能不能刪都消費掉（只讀、當前行也一樣），免得落到 bravais 的批次移除。
            event.preventDefault();
            if (altKey || shiftKey || locked || isPlayingRow(index)) return;
            currentHost.removeQueueSong(index);
            // 刪的是最後剩下的一行（多半是篩出的唯一一首）：焦點回搜尋框，別掉到 body 上把方向鍵交給牆。
            const nextRow = Math.min(row, visibleCount - 2);
            if (nextRow < 0) searchInputRef.current?.focus();
            else focusRow(nextRow);
        }
    }, [focusRow, isPlayingRow, moveSong, queueIndexAt]);

    const actions = useMemo<QueueIslandRowActions>(() => ({
        play: index => {
            const song = latest.current.playQueue[index];
            if (song) latest.current.host.playQueueSong(song);
        },
        playNext: index => {
            if (!latest.current.readOnly && !isPlayingRow(index)) latest.current.host.playQueueSongNext(index);
        },
        moveToEnd: index => {
            if (!latest.current.readOnly) latest.current.host.moveQueueSongToEnd(index);
        },
        remove: index => {
            if (!latest.current.readOnly && !isPlayingRow(index)) latest.current.host.removeQueueSong(index);
        },
        keyDown: handleRowKeyDown,
        beginDrag: (index, event) => {
            if (!latest.current.readOnly && !latest.current.matches) beginDrag(index, event);
        },
    }), [beginDrag, handleRowKeyDown, isPlayingRow]);

    const labels = useMemo<QueueIslandRowProps['labels']>(() => ({
        unavailable: t('status.songUnavailableTag'),
        video: t('status.songVideoTag'),
        playNext: t('queue.playNext'),
        moveToEnd: t('queue.moveToEnd'),
        remove: t('queue.remove'),
        dragHandle: t('wallTools.queueDragHandle'),
    }), [t]);

    const rowProps = useMemo<QueueIslandRowProps>(
        () => ({ playQueue, matches, currentSongKey, playingSongKey, readOnly, drag, actions, labels }),
        [actions, currentSongKey, drag, labels, matches, playQueue, playingSongKey, readOnly],
    );

    useLayoutEffect(() => {
        const frame = frameRef.current;
        if (!frame) return undefined;
        // 先同步量一次（layout 階段，繪製前）：開啟時的居中滾動用真實高度，而不是測量前按行數算的理想高度
        // （視窗矮、浮島被壓縮時兩者不同，居中會偏）。之後的變化交給 ResizeObserver。
        const initialHeight = Math.round(frame.clientHeight);
        setMeasuredListHeight(previous => (previous === initialHeight ? previous : initialHeight));
        if (typeof ResizeObserver === 'undefined') return undefined;
        const observer = new ResizeObserver(entries => {
            const height = Math.round(entries[entries.length - 1].contentRect.height);
            setMeasuredListHeight(previous => (previous === height ? previous : height));
        });
        observer.observe(frame);
        return () => observer.disconnect();
    }, []);

    // 開啟後、量到列表真實高度之後，等一幀（react-window 拿到自己的元素）再把當前歌曲滾到正中；只做一次。
    const hasMeasured = measuredListHeight !== null;
    const centeredRef = useRef(false);
    useEffect(() => {
        if (!hasMeasured || centeredRef.current) return undefined;
        const frame = requestAnimationFrame(() => {
            centeredRef.current = true;
            const row = latest.current.currentRow;
            if (row >= 0) listRef.current?.scrollToRow({ index: row, align: 'center', behavior: 'instant' });
        });
        return () => cancelAnimationFrame(frame);
    }, [hasMeasured, listRef]);

    // 切歌：smart 平滑滾動（已經在視口裡就不動）；拖拽中跳過。
    const scrolledKeyRef = useRef(currentSongKey);
    useEffect(() => {
        if (scrolledKeyRef.current === currentSongKey) return;
        scrolledKeyRef.current = currentSongKey;
        if (currentRow < 0 || isDragging()) return;
        listRef.current?.scrollToRow({ index: currentRow, align: 'smart', behavior: 'smooth' });
    }, [currentRow, currentSongKey, isDragging, listRef]);

    // 搜尋詞變了：新的搜尋從頂上看起；清掉搜尋詞（或關掉搜尋）時把當前歌曲滾回正中。開啟時的那一次居中由上面負責。
    const filterKey = matches ? normalizeSearchText(query) : null;
    const filterKeyRef = useRef(filterKey);
    useEffect(() => {
        if (filterKeyRef.current === filterKey) return;
        filterKeyRef.current = filterKey;
        // 拖拽中改了搜尋詞（按住手柄的同時打字）：落點按的是換過的列表，撤掉這次拖拽。
        if (isDragging()) cancelDrag();
        if (!centeredRef.current) return;
        const row = latest.current.currentRow;
        if (filterKey !== null) listRef.current?.scrollToRow({ index: 0, align: 'start', behavior: 'instant' });
        else if (row >= 0) listRef.current?.scrollToRow({ index: row, align: 'center', behavior: 'instant' });
    }, [cancelDrag, filterKey, isDragging, listRef]);

    /** 搜尋框裡的按鍵：↓ 進第一行，Enter 播放第一首匹配。 */
    const handleSearchKeyDown = useCallback((event: ReactKeyboardEvent<HTMLInputElement>) => {
        if (event.nativeEvent.isComposing) return;
        const { matches: rows, playQueue: queue, host: currentHost } = latest.current;
        if (event.key === 'ArrowDown' && (rows ? rows.length : queue.length) > 0) {
            event.preventDefault();
            focusRow(0);
        } else if (event.key === 'Enter' && rows && rows.length > 0) {
            event.preventDefault();
            const song = queue[rows[0]];
            if (song) currentHost.playQueueSong(song);
        }
    }, [focusRow]);

    const closeSearch = useCallback(() => {
        setSearching(false);
        setQuery('');
    }, []);
    const search = useMemo(() => ({
        open: searching,
        query,
        inputRef: searchInputRef,
        onOpen: () => setSearching(true),
        onClose: closeSearch,
        onQueryChange: setQuery,
        onKeyDown: handleSearchKeyDown,
    }), [closeSearch, handleSearchKeyDown, query, searching]);

    // Esc：拖拽中只撤拖拽（捕獲階段，先於頭部與面板的監聽）。
    const dragging = drag !== null;
    useEffect(() => {
        if (!dragging) return undefined;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.isComposing || !isDragging()) return;
            cancelDrag();
            event.preventDefault();
        };
        document.addEventListener('keydown', handleKeyDown, true);
        return () => document.removeEventListener('keydown', handleKeyDown, true);
    }, [cancelDrag, dragging, isDragging]);

    const count = playQueue.length;
    const ghostSong = drag ? playQueue[drag.from] : undefined;

    return (
        <motion.section
            id={id}
            role="region"
            aria-label={t('wallTools.queueIsland')}
            className="lattice-tools-island"
            data-queue-island=""
            data-queue-readonly={readOnly || undefined}
            data-queue-filtering={filtering || undefined}
            style={{ height: queueIslandHeight(count) }}
            onKeyDown={event => {
                // Delete 在浮島裡一律消費（行上的按鍵處理之外：懸停動作按鈕、頭部按鈕、只讀時），文字輸入框裡照常刪字。
                if (event.key === 'Delete' && !isTextEntryTarget(event.target)) event.preventDefault();
            }}
            initial={{ opacity: 0, scale: 0.96, originX: 1, originY: 1 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: 0.18, ease: 'easeOut', delay: trailsPanel ? TRAIL_PANEL_DELAY : 0 } }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
        >
            <WallToolsQueueIslandHeader
                host={host}
                count={count}
                readOnly={readOnly}
                canSave={canSave}
                announce={announce}
                isDragging={isDragging}
                search={search}
                onOpenScratchpad={onClosePanel}
            />
            <div ref={frameRef} className={drag ? 'lattice-tools-island-list is-dragging' : 'lattice-tools-island-list'}>
                {count === 0 ? (
                    <p className="lattice-tools-island-empty">{t('queue.empty')}</p>
                ) : rowCount === 0 ? (
                    <p className="lattice-tools-island-empty">{t('wallTools.queueNoMatch')}</p>
                ) : (
                    <List
                        listRef={listRef}
                        aria-label={t('wallTools.queueIsland')}
                        rowCount={rowCount}
                        rowHeight={QUEUE_ISLAND_ROW_HEIGHT}
                        rowComponent={WallToolsQueueRow}
                        rowProps={rowProps}
                        overscanCount={4}
                        className="lattice-tools-island-scroll custom-scrollbar"
                        style={{ height: measuredListHeight ?? idealListHeight(count) }}
                    />
                )}
                {ghostSong && (
                    <div ref={ghostRef} className="lattice-tools-island-ghost" aria-hidden="true">
                        <GripVertical />
                        <span className="lattice-tools-island-text">
                            <span className="lattice-tools-island-name">{ghostSong.name}</span>
                            <span className="lattice-tools-island-artist">{getSongArtistLabel(ghostSong)}</span>
                        </span>
                    </div>
                )}
            </div>
            <div className="sr-only" role="status" aria-live="polite" data-queue-island-live="">
                <span key={announcement.nonce}>{announcement.text}</span>
            </div>
        </motion.section>
    );
}
