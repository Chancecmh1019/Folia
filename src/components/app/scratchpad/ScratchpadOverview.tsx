import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import { ListPlus, NotebookPen, Star, Trash2, X } from 'lucide-react';
import type { SongResult } from '../../../types';
import { collectToScratchpad, groupScratchpadEntries, useScratchpadStore, type ScratchpadTab } from '../../../stores/useScratchpadStore';
import { selectDisplaySong, usePlaybackStore } from '../../../stores/usePlaybackStore';
import { canOpenPlaylistPickerFor, openAddSongsToPlaylist } from '../../../stores/useAddToPlaylistStore';
import { setStatusMessage } from '../../../stores/useStatusMessageStore';
import { getPlaybackSongKey } from '../../../utils/appPlaybackGuards';
import { getSongArtistLabel } from '../../../services/onlineMusic/songMetadata';
import { forgetPlays } from '../home/explore/recentPlays';
import ScratchpadCard, { type CanvasEntry, type CardMotion, type CardVariant } from './ScratchpadCard';
import ScratchpadShape from './ScratchpadShape';
import { historyScopes, useScratchpadHistory } from './useScratchpadHistory';
import { useRecentSongNotes, useSongNoteTags } from '../../song-notes/useSongNotesStore';
import { catalogCardFields } from './commentCards';
import { CATALOG_ROW_SPACING, FILM_ROW_SPACING, NOTE_ROW_SPACING, PHOTO_ROW_SPACING, cardSize, overviewBottomInset, overviewRowTops, rectFromPoints, rectsIntersect, type Point, type Rect, type Spacing } from './canvasLayout';
import { SCRATCHPAD_TABS, SCRATCHPAD_TAB_SHAPES } from './scratchpadLook';
import { clientToLocal } from './scratchpadTilt';
import type { ScratchpadPlayback, ScratchpadQueuePort } from './ScratchpadHost';

// src/components/app/scratchpad/ScratchpadOverview.tsx
// 總覽（設計稿 F 的 Rows，2026-11-24 照 G 組加成四行）裡的四行卡：每頁的資訊條（ScratchpadSheet 畫，進出總覽時挪動、長高）下面一行這一頁的頭幾張卡
// （速記簿的頭幾首、最近放的幾首、正在播的那首起的幾格膠片、最近評論過的幾首的目錄卡），行尾一塊「還有幾首 · 展開整頁 ›」。在空白處拖出框選（跟著紙斜的矩形，可以跨行），Ctrl 點加選；
// 選中後在卡片下面浮出一塊墨色的板：加入佇列、加入歌單（同一來源時）、加入速記簿（選了歷史、佇列或評論裡的歌時）、移除
// （速記簿裡的移出、歷史裡的刪記錄；佇列裡的歌要到播放佇列那一頁移出，評論不在這裡刪）。雙擊播放。不能在這裡拖動重排（各頁展開整頁裡拖）。
// 紙的傾斜由 ScratchpadSheet 給；座標換算與展開整頁的畫布同一套（scratchpadTilt）。

/** 紙比視窗上邊多出來的那一截：行的頂邊（視窗座標，overviewRowTops）加上它才是紙上的位置。 */
const SHEET_BLEED_Y = 130;
/** 一行裡卡片的左邊、相對資訊條頂邊往下多少，右邊留給跳到欄的寬度。 */
const CARDS_LEFT = 196;
const CARDS_BELOW_BAND = 84;
const RIGHT_ROOM = 184 + 170;

const ROW_SPACING: Record<ScratchpadTab, Spacing> = { notes: NOTE_ROW_SPACING, history: PHOTO_ROW_SPACING, queue: FILM_ROW_SPACING, comments: CATALOG_ROW_SPACING };
const ROW_VARIANT: Record<ScratchpadTab, CardVariant> = { notes: 'note', history: 'photo', queue: 'film', comments: 'catalog' };
/** 每行最多幾張。 */
const ROW_CAP: Record<ScratchpadTab, number> = { notes: 10, history: 8, queue: 10, comments: 8 };

/** 一張卡：哪一行的，以及它在那一行的什麼歌。 */
type OverviewEntry = CanvasEntry & { tab: ScratchpadTab; sourceKey: string };

const noopRegister = (_key: string, _motion: CardMotion | null) => undefined;

type ScratchpadOverviewProps = {
    playback: ScratchpadPlayback;
    queue: ScratchpadQueuePort;
    tilt: number;
    sheetWidth: number;
    /** 窗口的高度：三行按它排。 */
    viewHeight: number;
    onOpenPage: (tab: ScratchpadTab) => void;
    /** 沒有選擇時按 Esc：收回左緣的面板。 */
    onEscape: () => void;
};

const ScratchpadOverview: React.FC<ScratchpadOverviewProps> = ({ playback, queue, tilt, sheetWidth, viewHeight, onOpenPage, onEscape }) => {
    const { t, i18n } = useTranslation();
    const notes = useScratchpadStore(state => state.entries);
    const plays = useScratchpadHistory();
    const { playQueue, displaySong } = usePlaybackStore(useShallow(state => ({ playQueue: state.playQueue, displaySong: selectDisplaySong(state) })));
    const commented = useRecentSongNotes(ROW_CAP.comments);
    const tagNames = useSongNoteTags();
    const rootRef = useRef<HTMLDivElement>(null);
    const rowRefs = useRef(new Map<ScratchpadTab, HTMLDivElement>());
    const marqueeRef = useRef<HTMLDivElement>(null);
    const dragRef = useRef<{ pointerId: number; start: Point; base: ReadonlySet<string>; moved: boolean; collapses: boolean } | null>(null);
    const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
    const [boxing, setBoxing] = useState(false);

    // 每行的卡：放得下幾張就幾張（不超過 ROW_CAP），剩下的寫在行尾。
    const rows = useMemo(() => {
        const fit = (tab: ScratchpadTab) => {
            const { width } = cardSize(ROW_SPACING[tab]);
            const step = width + ROW_SPACING[tab].x;
            return Math.max(1, Math.min(ROW_CAP[tab], Math.floor((sheetWidth - CARDS_LEFT - RIGHT_ROOM) / step)));
        };
        const flatNotes = groupScratchpadEntries(notes).flatMap(group => group.entries);
        const displayKey = displaySong ? getPlaybackSongKey(displaySong) : null;
        const currentIndex = displayKey === null ? -1 : playQueue.findIndex(song => getPlaybackSongKey(song) === displayKey);
        const queueFrom = Math.max(0, currentIndex);
        const time = new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
        const make = (tab: ScratchpadTab, sourceKey: string, song: SongResult, extra: Partial<CanvasEntry> = {}): OverviewEntry => ({
            key: `${tab}|${sourceKey}`, tab, sourceKey, song, ...extra,
        });
        const notesRow = flatNotes.slice(0, fit('notes')).map(entry => make('notes', entry.key, entry.song, {
            meta: [getSongArtistLabel(entry.song), entry.origin?.label].filter(Boolean).join(' · '),
        }));
        const historyRow = plays.slice(0, fit('history')).map(play => make('history', getPlaybackSongKey(play.song), play.song, { meta: time.format(play.at) }));
        const queueRow = playQueue.slice(queueFrom, queueFrom + fit('queue')).map((song, offset) => make('queue', `${getPlaybackSongKey(song)}#${queueFrom + offset}`, song, {
            position: queueFrom + offset + 1,
            isCurrent: queueFrom + offset === currentIndex,
        }));
        const commentsRow = commented.rows.slice(0, fit('comments')).map((row, index) => make('comments', row.key, row.song, {
            ...catalogCardFields(row, tagNames, t),
            catalogNumber: t('songNotes.catalogNumber', { number: String(index + 1).padStart(2, '0') }),
            isCurrent: row.key === displayKey,
        }));
        return {
            notes: { entries: notesRow, more: flatNotes.length - notesRow.length, total: flatNotes.length },
            history: { entries: historyRow, more: plays.length - historyRow.length, total: plays.length },
            queue: { entries: queueRow, more: playQueue.length - queueFrom - queueRow.length, total: playQueue.length },
            comments: { entries: commentsRow, more: commented.total - commentsRow.length, total: commented.total },
        };
    }, [commented, displaySong, i18n.language, notes, playQueue, plays, sheetWidth, t, tagNames]);
    const all = useMemo(() => SCRATCHPAD_TABS.flatMap(tab => rows[tab].entries), [rows]);
    // 與資訊條（ScratchpadSheet）同一套排法：紙斜著時行的右端低一截，底下讓出來。
    const tops = useMemo(() => overviewRowTops(viewHeight, overviewBottomInset(sheetWidth, tilt)), [sheetWidth, tilt, viewHeight]);

    // 掛上時焦點不在任何地方（點的「‹ 三行總覽」跟著資訊條一起卸掉了）：接過焦點，Esc 與快捷鍵才歸總覽。
    useEffect(() => {
        const active = document.activeElement;
        if (!active || active === document.body || active.closest('.scratchpad-drawer.is-panel')) rootRef.current?.focus({ preventScroll: true });
    }, []);

    // 行裡的卡換了（收進新歌、切了歌）時，選擇裡也去掉不在了的。
    useEffect(() => {
        const keys = new Set(all.map(entry => entry.key));
        setSelected(current => {
            const next = new Set([...current].filter(key => keys.has(key)));
            return next.size === current.size ? current : next;
        });
    }, [all]);

    /** 一行裡第 index 張卡在總覽座標裡的矩形（行的頂邊量 offsetTop）。 */
    const cardBox = useCallback((tab: ScratchpadTab, index: number): Rect | null => {
        const row = rowRefs.current.get(tab);
        if (!row) return null;
        const spacing = ROW_SPACING[tab];
        const { width, height } = cardSize(spacing);
        const left = CARDS_LEFT + index * (width + spacing.x);
        const top = row.offsetTop;
        return { left, top, right: left + width, bottom: top + height };
    }, []);

    const selectedEntries = useMemo(() => all.filter(entry => selected.has(entry.key)), [all, selected]);

    // —— 選擇 ——
    const handleCardDown = useCallback((entry: CanvasEntry, event: React.PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        rootRef.current?.focus({ preventScroll: true });
        const toggle = event.ctrlKey || event.metaKey || event.shiftKey;
        setSelected(current => {
            if (!toggle) return new Set([entry.key]);
            const next = new Set(current);
            if (next.has(entry.key)) next.delete(entry.key);
            else next.add(entry.key);
            return next;
        });
    }, []);

    const play = useCallback((entry: CanvasEntry) => {
        const item = entry as OverviewEntry;
        if (item.tab === 'queue') queue.playSong(item.song);
        else playback.playNow(item.song);
    }, [playback, queue]);

    // —— 空白處框選（總覽座標裡的矩形，跟著紙斜，可以跨行）——
    const applyBox = (clientX: number, clientY: number) => {
        const root = rootRef.current;
        const drag = dragRef.current;
        if (!root || !drag) return;
        const point = clientToLocal(root, { x: clientX, y: clientY }, tilt);
        if (!drag.moved && Math.hypot(point.x - drag.start.x, point.y - drag.start.y) < 4) return;
        if (!drag.moved) setBoxing(true);
        drag.moved = true;
        const area = rectFromPoints(drag.start, point);
        const box = marqueeRef.current;
        if (box) {
            box.hidden = false;
            box.style.transform = `translate(${area.left}px, ${area.top}px)`;
            box.style.width = `${area.right - area.left}px`;
            box.style.height = `${area.bottom - area.top}px`;
        }
        const next = new Set(drag.base);
        for (const tab of SCRATCHPAD_TABS) {
            rows[tab].entries.forEach((entry, index) => {
                const rect = cardBox(tab, index);
                if (rect && rectsIntersect(area, rect)) next.add(entry.key);
            });
        }
        setSelected(current => (current.size === next.size && [...next].every(key => current.has(key)) ? current : next));
    };

    const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0 || event.pointerType === 'touch' || !rootRef.current) return;
        if ((event.target as HTMLElement).closest('button, .scratchpad-card, .scratchpad-band, .scratchpad-selection-menu')) return;
        rootRef.current.focus({ preventScroll: true });
        const additive = event.shiftKey || event.ctrlKey || event.metaKey;
        dragRef.current = {
            pointerId: event.pointerId,
            start: clientToLocal(rootRef.current, { x: event.clientX, y: event.clientY }, tilt),
            base: additive ? selected : new Set(),
            moved: false,
            // 空著的地方點一下、又沒有選中什麼：收回左緣的面板（同 Esc，使用者要的「點空白處退出」）。
            collapses: !additive && selected.size === 0,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
    };

    const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
        if (dragRef.current?.pointerId !== event.pointerId) return;
        applyBox(event.clientX, event.clientY);
    };

    const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        dragRef.current = null;
        setBoxing(false);
        if (marqueeRef.current) marqueeRef.current.hidden = true;
        if (drag.moved) return;
        if (drag.collapses) onEscape();
        else if (drag.base.size === 0) setSelected(new Set());
    };

    // —— 選中後的動作 ——
    const songs = selectedEntries.map(entry => entry.song);
    // 選中的全是速記簿裡的歌時，這一批算「速記簿存成歌單」（成功提示裡帶清空速記簿）。
    const fromNotesOnly = selectedEntries.length > 0 && selectedEntries.every(entry => entry.tab === 'notes');
    const fromQueue = selectedEntries.some(entry => entry.tab === 'queue');
    const fromComments = selectedEntries.some(entry => entry.tab === 'comments');
    const collectable = selectedEntries.filter(entry => entry.tab !== 'notes');
    const remove = () => {
        if (fromQueue || fromComments) return;
        const noteKeys = selectedEntries.filter(entry => entry.tab === 'notes').map(entry => entry.sourceKey);
        const historyKeys = selectedEntries.filter(entry => entry.tab === 'history').map(entry => entry.sourceKey);
        if (noteKeys.length > 0) useScratchpadStore.getState().remove(noteKeys);
        if (historyKeys.length > 0 && forgetPlays(historyScopes(), historyKeys) > 0) {
            setStatusMessage({ type: 'success', text: t('scratchpad.historyDeleted', { count: historyKeys.length }), nonce: Date.now(), durationMs: 1600 });
        }
        setSelected(new Set());
    };
    const collect = () => {
        const history = collectable.filter(entry => entry.tab === 'history').map(entry => entry.song);
        const queued = collectable.filter(entry => entry.tab === 'queue').map(entry => entry.song);
        const commentedSongs = collectable.filter(entry => entry.tab === 'comments').map(entry => entry.song);
        if (history.length > 0) collectToScratchpad(history, { label: t('scratchpad.originHistory') });
        if (queued.length > 0) collectToScratchpad(queued, { label: t('scratchpad.originQueue') });
        if (commentedSongs.length > 0) collectToScratchpad(commentedSongs, { label: t('songNotes.title') });
    };

    const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (selected.size > 0) setSelected(new Set());
            else onEscape();
            return;
        }
        if ((event.key === 'Delete' || event.key === 'Backspace') && selected.size > 0) {
            event.preventDefault();
            event.stopPropagation();
            remove();
            return;
        }
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
            event.preventDefault();
            event.stopPropagation();
            setSelected(new Set(all.map(entry => entry.key)));
        }
    };

    // 浮動的板：放在選中卡片的外框下面（最下面那一行時放到上面），跟著紙一起斜。
    let menuStyle: React.CSSProperties | null = null;
    if (selectedEntries.length > 0 && !boxing) {
        const boxes = selectedEntries.flatMap(entry => {
            const index = rows[entry.tab].entries.indexOf(entry);
            const rect = cardBox(entry.tab, index);
            return rect ? [rect] : [];
        });
        if (boxes.length > 0) {
            const left = Math.min(...boxes.map(box => box.left));
            const top = Math.min(...boxes.map(box => box.top));
            const bottom = Math.max(...boxes.map(box => box.bottom));
            const below = selectedEntries.every(entry => entry.tab !== SCRATCHPAD_TABS[SCRATCHPAD_TABS.length - 1]);
            menuStyle = below ? { left, top: bottom + 14 } : { left, top: top - 14, transform: 'translateY(-100%)' };
        }
    }

    const moreLabel = (tab: ScratchpadTab, more: number) => (
        tab === 'queue' ? t('scratchpad.overviewQueueMore', { count: Math.max(0, more) }) : t('scratchpad.overviewMore', { count: Math.max(0, more) })
    );

    return (
        <div
            ref={rootRef}
            className={`scratchpad-overview${boxing ? ' is-box-selecting' : ''}${selected.size > 0 ? ' has-selection' : ''}`}
            data-testid="scratchpad-overview"
            role="listbox"
            aria-multiselectable="true"
            aria-label={t('scratchpad.overview')}
            tabIndex={-1}
            onKeyDown={handleKeyDown}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
        >
            {SCRATCHPAD_TABS.map((tab, order) => {
                const row = rows[tab];
                const spacing = ROW_SPACING[tab];
                const { width, height } = cardSize(spacing);
                const step = width + spacing.x;
                return (
                    <div
                        key={tab}
                        ref={element => {
                            if (element) rowRefs.current.set(tab, element);
                            else rowRefs.current.delete(tab);
                        }}
                        className="scratchpad-overview-row"
                        data-page={tab}
                        // 一行卡放在這一行資訊條下面 84px（資訊條本身由 ScratchpadSheet 畫，挪動、長高都在那邊）。
                        style={{ top: SHEET_BLEED_Y + tops[order] + CARDS_BELOW_BAND, height }}
                    >
                        <div className="scratchpad-overview-cards" style={{ height }}>
                            {row.entries.map((entry, index) => (
                                <ScratchpadCard
                                    key={entry.key}
                                    entry={entry}
                                    slotX={index * step}
                                    slotY={0}
                                    isMoving={false}
                                    isSelected={selected.has(entry.key)}
                                    isFresh={false}
                                    width={width}
                                    height={height}
                                    variant={ROW_VARIANT[tab]}
                                    currentLabel={t('scratchpad.nowPlaying')}
                                    playLabel={t(tab === 'queue' ? 'scratchpad.playFromQueue' : 'scratchpad.play')}
                                    register={noopRegister}
                                    onPointerDown={handleCardDown}
                                    onPlay={play}
                                />
                            ))}
                            <button
                                type="button"
                                className="scratchpad-overview-more"
                                style={{ left: row.entries.length * step + 10, height }}
                                onClick={() => onOpenPage(tab)}
                            >
                                <ScratchpadShape kind={SCRATCHPAD_TAB_SHAPES[tab]} size={18} fill="var(--scratchpad-mark-wall)" />
                                <span className="scratchpad-overview-more-count">{moreLabel(tab, row.more)}</span>
                                <span className="scratchpad-slim-open">{t('scratchpad.expandPage')} ›</span>
                            </button>
                        </div>
                    </div>
                );
            })}
            <div ref={marqueeRef} className="scratchpad-marquee" hidden />
            {menuStyle && (
                <div
                    className="scratchpad-selection-menu"
                    style={menuStyle}
                    role="toolbar"
                    aria-label={t('scratchpad.selectedCount', { count: selectedEntries.length })}
                    data-testid="scratchpad-selection-menu"
                    onPointerDown={event => event.stopPropagation()}
                >
                    <span className="scratchpad-selection-count">{t('scratchpad.selectedCount', { count: selectedEntries.length })}</span>
                    <button type="button" className="scratchpad-menu-button" onClick={() => playback.enqueueAll(songs)}>
                        <ListPlus aria-hidden="true" /><span>{t('scratchpad.enqueue')}</span>
                    </button>
                    <button
                        type="button"
                        className="scratchpad-menu-button"
                        disabled={!songs.every(canOpenPlaylistPickerFor)}
                        onClick={() => openAddSongsToPlaylist(songs, fromNotesOnly ? 'scratchpad' : undefined)}
                    >
                        <Star aria-hidden="true" /><span>{t('scratchpad.addToPlaylist')}</span>
                    </button>
                    {collectable.length > 0 && (
                        <button type="button" className="scratchpad-menu-button" onClick={collect}>
                            <NotebookPen aria-hidden="true" /><span>{t('scratchpad.collect')}</span>
                        </button>
                    )}
                    <button
                        type="button"
                        className="scratchpad-menu-button"
                        title={fromQueue ? t('scratchpad.overviewRemoveQueueHint') : fromComments ? t('songNotes.overviewRemoveHint') : undefined}
                        disabled={fromQueue || fromComments}
                        onClick={remove}
                    >
                        <Trash2 aria-hidden="true" /><span>{t('scratchpad.overviewRemove')}</span>
                    </button>
                    <button type="button" className="scratchpad-icon-button" title={t('scratchpad.clearSelection')} aria-label={t('scratchpad.clearSelection')} onClick={() => setSelected(new Set())}>
                        <X aria-hidden="true" />
                    </button>
                </div>
            )}
        </div>
    );
};

export default ScratchpadOverview;
