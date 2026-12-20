import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import { Check, ListEnd, ListMusic, ListStart, NotebookPen, Shuffle, Star, Tag, Trash2 } from 'lucide-react';
import type { SongResult } from '../../../types';
import { selectDisplaySong, usePlaybackStore } from '../../../stores/usePlaybackStore';
import { collectToScratchpad, useScratchpadStore } from '../../../stores/useScratchpadStore';
import { canOpenPlaylistPickerFor, openAddSongsToPlaylist } from '../../../stores/useAddToPlaylistStore';
import { setStatusMessage } from '../../../stores/useStatusMessageStore';
import { getPlaybackSongKey } from '../../../utils/appPlaybackGuards';
import { PRIMARY_MODIFIER_LABEL } from '../../../utils/platform';
import { getSongArtistLabel } from '../../../services/onlineMusic/songMetadata';
import { applyQueueBatchOperation } from '../../../utils/queueBatchOperations';
import type { QueueBatchAction } from '../../command-palette/queueQuery';
import { moveBlockToIndex } from './queueOrder';
import { FILM_SPACING } from './canvasLayout';
import { scratchpadSourceLabel, scratchpadTips, type ScratchpadAction } from './scratchpadModel';
import ScratchpadSongTable from './ScratchpadSongTable';
import ScratchpadShape from './ScratchpadShape';
import ScratchpadCanvas, { type CanvasGroup, type CanvasSide } from './ScratchpadCanvas';
import { ScratchpadBandActions } from './ScratchpadSheet';
import { useReducedMotionFor } from '../../../hooks/useReducedMotionFor';
import type { CanvasEntry } from './ScratchpadCard';
import { useQueueOrderDraft } from './useQueueOrderDraft';
import { useSongNoteChipLines } from './useSongNoteChipLines';
import { openBatchTagger } from './songNoteTagPopoverStore';
import { openSongComments } from '../../song-notes/songNoteNavigation';
import type { ScratchpadQueuePort } from './ScratchpadHost';
import { SCRATCHPAD_TILT_DEG } from './scratchpadTilt';

// src/components/app/scratchpad/ScratchpadQueue.tsx
// 速記簿的第三頁：當前的播放佇列（直接讀 usePlaybackStore）。正在播放的那首有記號，開啟時滾到它。
// 點一首就播放它（不換佇列、不跳頁）；行內按鈕：下一首播放、移到末尾、加入速記簿、移除。
// 展開整頁後是和速記簿一樣的卡片畫布（ScratchpadCanvas）：框選、Ctrl / Shift 點選，浮動選單裡下一首播放、移到末尾、加入速記簿、
// 收藏到歌單、移出佇列；選中幾張一起拖動換位置。每首是一格電影膠片，一格接一格連成一條，放過的那幾格灰掉。
// 拖動鬆手只改草稿，停手一會兒才一次寫進佇列（useQueueOrderDraft），免得 Lattice 這些跟著佇列重排的畫面連著重渲染。
// 正在播放的那首（顯示的那首與內部 currentSong，automix 交叉淡入時兩首不同）不能移除，與牆面工具的佇列浮島一致。
// 外部舞臺播放（activePlaybackContext 是 stage）與私人 FM 時只讀：只能點歌播放（FM 時照舊按 FM 播）、收進速記簿或歌單。
// 左緣面板裡（收起時）是一條豎著走的膠片：片邊印序號，已經放過的幾首預設收起（頂上一顆按鈕點開），底下一顆「打亂佇列」。

type ScratchpadQueueProps = {
    queue: ScratchpadQueuePort;
    expanded: boolean;
    /** 畫布裡沒有選擇時按 Esc：收回窄的列表。 */
    onCollapse: () => void;
};

/** 畫布上只有一組：整個佇列。 */
const QUEUE_GROUP_KEY = 'queue';

/** 此刻 store 裡的佇列（批次操作沒改動順序時，判斷草稿要不要單獨寫進去）。 */
const playQueueOf = () => usePlaybackStore.getState().playQueue;

const BATCH_STATUS_KEYS: Record<QueueBatchAction, string> = {
    remove: 'status.queueBatchRemoved',
    next: 'status.queueBatchMovedNext',
    end: 'status.queueBatchMovedEnd',
};

/** 行 id 按播放鍵記（開播時正在播的那首會換成新物件，id 不能跟著物件變），同一首排了幾次再帶上第幾次。 */
const rowIdsOf = (order: readonly SongResult[]) => {
    const seen = new Map<string, number>();
    return order.map(song => {
        const key = getPlaybackSongKey(song);
        const occurrence = seen.get(key) ?? 0;
        seen.set(key, occurrence + 1);
        return `${key}#${occurrence}`;
    });
};

const ScratchpadQueue: React.FC<ScratchpadQueueProps> = ({ queue, expanded, onCollapse }) => {
    const { t } = useTranslation();
    const { playQueue, currentSong, displaySong, readOnly } = usePlaybackStore(useShallow(state => ({
        playQueue: state.playQueue,
        currentSong: state.currentSong,
        displaySong: selectDisplaySong(state),
        readOnly: state.activePlaybackContext === 'stage' || state.isFmMode,
    })));
    const notes = useScratchpadStore(state => state.entries);
    const collectedKeys = useMemo(() => new Set(notes.map(entry => entry.key)), [notes]);

    const draft = useQueueOrderDraft(playQueue, queue.setOrder);
    const order = draft.order;
    const displayKey = displaySong ? getPlaybackSongKey(displaySong) : null;
    const playingKey = currentSong ? getPlaybackSongKey(currentSong) : null;

    const noteLines = useSongNoteChipLines();
    const rows = useMemo<CanvasEntry[]>(() => {
        const ids = rowIdsOf(order);
        const currentIndex = displayKey === null ? -1 : order.findIndex(song => getPlaybackSongKey(song) === displayKey);
        return order.map((song, index) => ({
            key: ids[index],
            song,
            meta: [getSongArtistLabel(song), scratchpadSourceLabel(song, t)].filter(Boolean).join(' · '),
            isCurrent: displayKey !== null && getPlaybackSongKey(song) === displayKey,
            // 排在當前這首之前（已經放過）的灰掉（使用者定，2026-11-05）：畫布上，與面板裡點開的那幾格膠片。
            isDimmed: currentIndex >= 0 && index < currentIndex,
            position: index + 1,
            noteLine: noteLines.get(getPlaybackSongKey(song)),
        }));
    }, [displayKey, noteLines, order, t]);
    const focusIndex = useMemo(() => rows.findIndex(row => row.isCurrent), [rows]);
    // 面板裡的膠片：已經放過的那幾首預設收起（設計稿 A 按 F 適配），點開後接在正在播的那首上面。
    const [showPlayed, setShowPlayed] = useState(false);
    const playedCount = Math.max(0, focusIndex);
    const filmRows = useMemo(() => (showPlayed ? rows : rows.slice(playedCount)), [playedCount, rows, showPlayed]);

    // 行內按鈕與選單在事件裡讀這一刻的值（身份穩定，行不因為它們重渲染）。
    const latest = useRef({ rows, order, currentSong, displayKey, playingKey, readOnly, collectedKeys, draft, queue, t });
    latest.current = { rows, order, currentSong, displayKey, playingKey, readOnly, collectedKeys, draft, queue, t };

    const isLocked = useCallback((song: SongResult) => {
        const key = getPlaybackSongKey(song);
        return key === latest.current.displayKey || key === latest.current.playingKey;
    }, []);

    /** 下一首播放、移到末尾、移除：在介面上看到的順序（含沒提交的草稿）上算，一次寫進佇列。 */
    const runBatch = useCallback((action: QueueBatchAction, targets: CanvasEntry[]) => {
        const { rows: currentRows, order: currentOrder, currentSong: playing, queue: port, draft: currentDraft, t: translate } = latest.current;
        const indexOf = new Map(currentRows.map((row, index) => [row.key, index]));
        const indices = targets
            .filter(row => action !== 'remove' || !isLocked(row.song))
            .map(row => indexOf.get(row.key) ?? -1)
            .filter(index => index >= 0);
        const result = applyQueueBatchOperation({ queue: currentOrder, targetIndices: indices, currentSong: playing, action });
        if (result.affectedCount === 0) return;
        // 算的是草稿順序：草稿就此作廢，由這一次寫入一起帶進佇列（只寫一次）。
        currentDraft.discard();
        if (result.changed) port.setOrder(result.nextQueue);
        else if (currentOrder !== playQueueOf()) port.setOrder(currentOrder);
        console.info('[Scratchpad] queue batch', { action, count: result.affectedCount });
        setStatusMessage({
            type: 'success',
            text: translate(BATCH_STATUS_KEYS[action], { count: result.affectedCount }),
            durationMs: 1600,
            channel: 'queue-edit',
        });
    }, [isLocked]);

    const play = useCallback((row: CanvasEntry) => {
        // 有沒提交的草稿先提交：播放按的是佇列裡的這一首。
        latest.current.draft.flush();
        latest.current.queue.playSong(row.song);
    }, []);

    const collect = useCallback((songs: SongResult[]) => {
        collectToScratchpad(songs, { label: latest.current.t('scratchpad.originQueue') });
    }, []);

    const rowActions = useCallback((row: CanvasEntry): ScratchpadAction[] => {
        const { readOnly: locked, collectedKeys: collected, t: translate } = latest.current;
        const actions: ScratchpadAction[] = [];
        if (!locked) {
            // 正在播的那首（顯示的與內部的）沒有「下一首播放」：對它是空操作，交叉淡入時還會把淡出的那首排回來再放一遍。
            if (!isLocked(row.song)) {
                actions.push({ id: 'play-next', label: translate('scratchpad.playNext'), icon: ListStart, run: () => runBatch('next', [row]) });
            }
            actions.push({ id: 'move-to-end', label: translate('scratchpad.moveToEnd'), icon: ListEnd, run: () => runBatch('end', [row]) });
        }
        actions.push(collected.has(getPlaybackSongKey(row.song))
            ? { id: 'collected', label: translate('scratchpad.alreadyInOne'), icon: Check, run: () => undefined, disabled: true }
            : { id: 'collect', label: translate('scratchpad.collect'), icon: NotebookPen, run: () => collect([row.song]) });
        if (!locked) {
            const cannotRemove = isLocked(row.song);
            actions.push({
                id: 'remove-from-queue',
                label: translate('scratchpad.removeFromQueue'),
                title: cannotRemove ? translate('scratchpad.cannotRemoveCurrent') : undefined,
                icon: Trash2,
                run: () => runBatch('remove', [row]),
                disabled: cannotRemove,
            });
        }
        return actions;
        // collectedKeys 與 readOnly 變了要重畫行內按鈕：放進依賴換掉函式身份。
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [collect, isLocked, runBatch, collectedKeys, readOnly]);

    const selectionActions = useCallback((selected: CanvasEntry[]): ScratchpadAction[] => {
        const { readOnly: locked, t: translate } = latest.current;
        const songs = selected.map(row => row.song);
        // 選中的歌來源不同也行：收藏框的 Folia 欄收任何來源。
        const canSave = songs.every(canOpenPlaylistPickerFor);
        const actions: ScratchpadAction[] = [];
        if (!locked) {
            actions.push(
                { id: 'play-next', label: translate('scratchpad.playNext'), icon: ListStart, run: () => runBatch('next', selected.filter(row => !isLocked(row.song))) },
                { id: 'move-to-end', label: translate('scratchpad.moveToEnd'), icon: ListEnd, run: () => runBatch('end', selected) },
            );
        }
        actions.push(
            { id: 'collect', label: translate('scratchpad.collect'), icon: NotebookPen, run: () => collect(songs) },
            {
                id: 'save-to-playlist',
                label: translate('scratchpad.addToPlaylist'),
                icon: Star,
                run: () => openAddSongsToPlaylist(songs),
                disabled: !canSave,
            },
            { id: 'tag', label: translate('songNotes.batchTag'), icon: Tag, run: () => openBatchTagger(songs) },
        );
        if (!locked) {
            actions.push({ id: 'remove-from-queue', label: translate('scratchpad.removeFromQueue'), icon: Trash2, run: () => runBatch('remove', selected) });
        }
        return actions;
    }, [collect, isLocked, runBatch]);

    // 畫布鬆手：選中的幾張整塊插到其餘卡片之間第 targetIndex 個位置，只改草稿。
    const reorder = useCallback((_groupKey: string, keys: string[], targetIndex: number) => {
        const { rows: currentRows, order: currentOrder, draft: currentDraft } = latest.current;
        const indexOf = new Map(currentRows.map((row, index) => [row.key, index]));
        const next = moveBlockToIndex(currentOrder, keys.map(key => indexOf.get(key) ?? -1), targetIndex);
        if (next !== currentOrder) currentDraft.place(next);
    }, []);
    const hold = useCallback(() => latest.current.draft.hold(), []);
    const commentOn = useCallback((row: CanvasEntry) => openSongComments(row.song), []);
    const resume = useCallback(() => latest.current.draft.resume(), []);
    const remove = useCallback((selected: CanvasEntry[]) => runBatch('remove', selected), [runBatch]);
    // 打亂：沒提交的拖動草稿直接作廢（打亂以後那個順序也就沒有意義了），交給 App 的打亂（正在播的那首留在最前）。
    const shuffle = useCallback(() => {
        latest.current.draft.discard();
        latest.current.queue.shuffle();
    }, []);

    // 畫布上的那一組：整條膠片。
    const canvasGroups = useMemo<CanvasGroup[]>(() => [{
        key: QUEUE_GROUP_KEY,
        label: t('scratchpad.queue'),
        mark: 'chev',
        entries: rows,
    }], [rows, t]);
    // 展開整頁那張紙轉不轉（降低動態效果時不轉），與右邊那一列：每 50 首一段的跳到欄、定位正在播放、操作提示。
    const tilt = useReducedMotionFor('uiMicroMotion') ? 0 : SCRATCHPAD_TILT_DEG;
    const side = useMemo<CanvasSide>(() => ({
        jumpLabel: t('scratchpad.jumpTo'),
        tipsLabel: t('scratchpad.tipsTitle'),
        mark: 'chev',
        chunk: 50,
        locateLabel: t('scratchpad.locateCurrent'),
        tips: scratchpadTips('queue', t, PRIMARY_MODIFIER_LABEL, !readOnly),
    }), [readOnly, t]);

    if (rows.length === 0) {
        return (
            <div className="scratchpad-empty" data-testid="scratchpad-queue-empty">
                <ListMusic aria-hidden="true" />
                <p>{t('scratchpad.queueEmpty')}</p>
            </div>
        );
    }

    if (expanded) {
        return (
            <>
                <ScratchpadBandActions>
                    <button
                        type="button"
                        className="scratchpad-pill is-solid"
                        data-scratchpad-action="shuffle-queue"
                        disabled={readOnly || rows.length < 2}
                        onClick={shuffle}
                    >
                        <Shuffle aria-hidden="true" />
                        <span>{t('scratchpad.shuffleQueue')}</span>
                    </button>
                </ScratchpadBandActions>
                <ScratchpadCanvas
                    groups={canvasGroups}
                    variant="film"
                    tilt={tilt}
                    side={side}
                    currentLabel={t('scratchpad.nowPlaying')}
                    ariaLabel={t('scratchpad.queue')}
                    testId="scratchpad-queue"
                    playLabel={t('scratchpad.playFromQueue')}
                    onPlay={play}
                    onMove={readOnly ? undefined : reorder}
                    onDragStart={hold}
                    onDragEnd={resume}
                    onDelete={readOnly ? undefined : remove}
                    selectionActions={selectionActions}
                    onEscape={onCollapse}
                    spacing={FILM_SPACING}
                    focusKey={focusIndex >= 0 ? rows[focusIndex].key : undefined}
                    onComment={commentOn}
                    commentLabel={t('songNotes.openComments')}
                />
            </>
        );
    }

    return (
        <>
            {playedCount > 0 && (
                <button
                    type="button"
                    className="scratchpad-played-toggle"
                    data-scratchpad-action="toggle-played"
                    aria-expanded={showPlayed}
                    onClick={() => setShowPlayed(current => !current)}
                >
                    <ScratchpadShape kind="chev" size={12} />
                    <span>{t(showPlayed ? 'scratchpad.playedShown' : 'scratchpad.playedHidden', { count: playedCount })}</span>
                </button>
            )}
            <ScratchpadSongTable
                rows={filmRows}
                primaryLabel={t('scratchpad.playFromQueue')}
                onActivate={play}
                rowActions={rowActions}
                focusIndex={showPlayed ? focusIndex : Math.min(focusIndex, 0)}
                currentLabel={t('scratchpad.nowPlaying')}
                ariaLabel={t('scratchpad.queue')}
                testId="scratchpad-queue"
            />
            <footer className="scratchpad-footer">
                <button
                    type="button"
                    className="scratchpad-pill is-solid"
                    data-scratchpad-action="shuffle-queue"
                    disabled={readOnly || rows.length < 2}
                    onClick={shuffle}
                >
                    <Shuffle aria-hidden="true" />
                    <span>{t('scratchpad.shuffleQueue')}</span>
                </button>
            </footer>
        </>
    );
};

export default ScratchpadQueue;
