import React, { memo, useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, History, ListPlus, Music2, NotebookPen, Play, Star, Tag, Trash2 } from 'lucide-react';
import type { SongResult } from '../../../types';
import { forgetPlays, type RecentPlay } from '../home/explore/recentPlays';
import { collectToScratchpad, useScratchpadStore } from '../../../stores/useScratchpadStore';
import { canOpenPlaylistPickerFor, openAddSongsToPlaylist } from '../../../stores/useAddToPlaylistStore';
import { getSongArtistLabel } from '../../../services/onlineMusic/songMetadata';
import { scratchpadCoverUrl } from './scratchpadCover';
import { getPlaybackSongKey } from '../../../utils/appPlaybackGuards';
import { groupPlaysByDay, type HistoryDay } from './historyDays';
import { scratchpadSourceLabel, scratchpadTips, type ScratchpadAction } from './scratchpadModel';
import { historyScopes, useScratchpadHistory } from './useScratchpadHistory';
import { setStatusMessage } from '../../../stores/useStatusMessageStore';
import { PRIMARY_MODIFIER_LABEL } from '../../../utils/platform';
import ScratchpadCanvas, { type CanvasGroup, type CanvasSide } from './ScratchpadCanvas';
import { useSongNoteChipLines } from './useSongNoteChipLines';
import { openBatchTagger } from './songNoteTagPopoverStore';
import { openSongComments } from '../../song-notes/songNoteNavigation';
import { ScratchpadBandActions } from './ScratchpadSheet';
import { useReducedMotionFor } from '../../../hooks/useReducedMotionFor';
import type { CanvasEntry } from './ScratchpadCard';
import { PHOTO_SPACING } from './canvasLayout';
import type { ScratchpadPlayback } from './ScratchpadHost';
import { SCRATCHPAD_TILT_DEG } from './scratchpadTilt';
import ScratchpadShape from './ScratchpadShape';

// src/components/app/scratchpad/ScratchpadHistory.tsx
// 速記簿的第二頁：播放歷史。最近七天在這臺裝置上放過的歌（Folia 自己的播放記錄 recentPlays：線上平臺、本地、
// Navidrome 合在一起），新的在前，按天分段；每一行寫歌手 · 來源 · 幾點幾分，懸停出四顆：插進佇列播放、加入佇列、
// 加入速記簿（已經在裡面時打勾、點不了）、收藏到歌單。
// 展開整頁後是和速記簿一樣的卡片畫布（ScratchpadCanvas）：一天一組（組頭像相簿的頁首，大號的日子），每張卡是一張回憶相片，
// 底下寫幾點放的；框選、Ctrl / Shift
// 點選，浮動選單里加入佇列、加入速記簿、收藏到歌單、從播放歷史刪除（Delete 也是刪除）。播放歷史按時間排，不能拖動排序。
// 左緣面板裡（收起時）是一本相簿：每天的頁首寫大號的日子，每首的封面是一張泛黃、微歪的小相片（scratchpad.css）。

type ScratchpadHistoryProps = {
    playback: ScratchpadPlayback;
    expanded: boolean;
    /** 畫布裡沒有選擇時按 Esc：收回窄的列表。 */
    onCollapse: () => void;
};

type HistoryRowProps = {
    song: SongResult;
    collected: boolean;
    timeLabel: string;
    sourceLabel: string;
    playback: ScratchpadPlayback;
};

const HistoryRow: React.FC<HistoryRowProps> = memo(({ song, collected, timeLabel, sourceLabel, playback }) => {
    const { t } = useTranslation();
    const [coverFailed, setCoverFailed] = useState(false);
    const coverUrl = scratchpadCoverUrl(song, 96);
    const playLabel = t('scratchpad.play');
    const buttons = [
        { id: 'enqueue', label: t('scratchpad.enqueue'), icon: ListPlus, run: () => playback.enqueue(song), disabled: false },
        collected
            ? { id: 'collected', label: t('scratchpad.alreadyInOne'), icon: Check, run: () => undefined, disabled: true }
            : { id: 'collect', label: t('scratchpad.collect'), icon: NotebookPen, run: () => collectToScratchpad([song], { label: t('scratchpad.originHistory') }), disabled: false },
        ...(canOpenPlaylistPickerFor(song)
            ? [{ id: 'save-to-playlist', label: t('playlist.saveToPlaylist'), icon: Star, run: () => openAddSongsToPlaylist([song]), disabled: false }]
            : []),
    ];
    return (
        <li className="scratchpad-row" data-scratchpad-history-key={getPlaybackSongKey(song)}>
            <span className="scratchpad-cover scratchpad-photo" aria-hidden="true">
                {coverUrl && !coverFailed
                    ? <img src={coverUrl} alt="" loading="lazy" decoding="async" onError={() => setCoverFailed(true)} />
                    : <span className="grid h-full w-full place-items-center opacity-50"><Music2 size={16} /></span>}
            </span>
            <button type="button" className="scratchpad-song" title={playLabel} onClick={() => playback.playNow(song)}>
                <span className="scratchpad-name">{song.name}</span>
                <span className="scratchpad-meta">{[getSongArtistLabel(song), sourceLabel, timeLabel].filter(Boolean).join(' · ')}</span>
            </button>
            <span className="scratchpad-row-actions">
                <button
                    type="button"
                    className="scratchpad-icon-button"
                    data-scratchpad-action="play"
                    title={playLabel}
                    aria-label={playLabel}
                    onClick={() => playback.playNow(song)}
                >
                    <Play aria-hidden="true" />
                </button>
                {buttons.map(({ id, label, icon: Icon, run, disabled }) => (
                    <button
                        key={id}
                        type="button"
                        className="scratchpad-icon-button"
                        data-scratchpad-action={id}
                        title={label}
                        aria-label={label}
                        disabled={disabled}
                        onClick={event => {
                            if (event.detail > 0) event.currentTarget.blur();
                            run();
                        }}
                    >
                        <Icon aria-hidden="true" />
                    </button>
                ))}
            </span>
        </li>
    );
});
HistoryRow.displayName = 'HistoryRow';

const ScratchpadHistory: React.FC<ScratchpadHistoryProps> = ({ playback, expanded, onCollapse }) => {
    const { t, i18n } = useTranslation();
    const plays = useScratchpadHistory();
    const entries = useScratchpadStore(state => state.entries);
    const collectedKeys = useMemo(() => new Set(entries.map(entry => entry.key)), [entries]);
    // 分段按讀的那一刻算「今天」：抽屜開著跨過零點，下一首播放時就重分。
    const days = useMemo(() => groupPlaysByDay(plays, Date.now()), [plays]);
    const formats = useMemo(() => ({
        time: new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit' }),
        day: new Intl.DateTimeFormat(i18n.language, { month: 'long', day: 'numeric', weekday: 'short' }),
        // 相簿頁首：大號的日子旁邊那行小字（「11月 週五」）。
        monthWeekday: new Intl.DateTimeFormat(i18n.language, { month: 'short', weekday: 'short' }),
        // 時間軸節點上的時間：一律 24 小時制，牌子窄，放不下「下午」「PM」。
        node: new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
    }), [i18n.language]);
    const dayLabel = useCallback((day: HistoryDay) => (
        day.kind === 'today' ? t('scratchpad.today') : day.kind === 'yesterday' ? t('scratchpad.yesterday') : formats.day.format(day.start)
    ), [formats, t]);

    // 展開整頁的畫布：一天一組（新的在前），組頭是相簿的頁首（大號的日子、月份星期），相片底下寫幾點放的。
    const noteLines = useSongNoteChipLines(expanded);
    const canvasGroups = useMemo<CanvasGroup[]>(() => (expanded ? days.map(day => {
        const dayEntries = day.plays.map((play): CanvasEntry => ({
            key: getPlaybackSongKey(play.song),
            song: play.song,
            meta: formats.node.format(play.at),
            noteLine: noteLines.get(getPlaybackSongKey(play.song)),
        }));
        return {
            key: String(day.start),
            label: day.kind === 'earlier' ? formats.monthWeekday.format(day.start) : `${formats.monthWeekday.format(day.start)} · ${dayLabel(day)}`,
            mark: 'tri',
            lead: String(new Date(day.start).getDate()).padStart(2, '0'),
            jumpLabel: dayLabel(day),
            entries: dayEntries,
            buttons: [{
                id: 'enqueue-group',
                label: t('scratchpad.enqueueGroup'),
                icon: ListPlus,
                run: () => latest.current.playback.enqueueAll(dayEntries.map(entry => entry.song)),
            }],
        };
    }) : []), [dayLabel, days, expanded, formats, noteLines, t]);
    // 展開整頁那張紙轉不轉（降低動態效果時不轉），與右邊那一列的跳到欄、操作提示。
    const tilt = useReducedMotionFor('uiMicroMotion') ? 0 : SCRATCHPAD_TILT_DEG;
    const side = useMemo<CanvasSide>(() => ({
        jumpLabel: t('scratchpad.jumpTo'),
        tipsLabel: t('scratchpad.tipsTitle'),
        mark: 'tri',
        tips: scratchpadTips('history', t, PRIMARY_MODIFIER_LABEL),
    }), [t]);
    // 選單與鍵盤在事件裡讀這一刻的值。
    const latest = useRef({ playback, t });
    latest.current = { playback, t };
    const collect = useCallback((songs: SongResult[]) => {
        collectToScratchpad(songs, { label: latest.current.t('scratchpad.originHistory') });
    }, []);
    const play = useCallback((entry: CanvasEntry) => latest.current.playback.playNow(entry.song), []);
    const commentOn = useCallback((entry: CanvasEntry) => openSongComments(entry.song), []);
    // 從播放歷史裡刪掉：只刪此刻讀的這幾份記錄裡的（換了賬戶的那份不動），探索頁的「最近播放」跟著少。
    const forget = useCallback((selected: CanvasEntry[]) => {
        const count = forgetPlays(historyScopes(), selected.map(entry => entry.key));
        console.info('[Scratchpad] forget history', { requested: selected.length, count });
        if (count > 0) {
            setStatusMessage({
                type: 'success',
                text: latest.current.t('scratchpad.historyDeleted', { count: selected.length }),
                nonce: Date.now(),
                durationMs: 1600,
            });
        }
    }, []);
    const selectionActions = useCallback((selected: CanvasEntry[]): ScratchpadAction[] => {
        const { playback: port, t: translate } = latest.current;
        const songs = selected.map(entry => entry.song);
        return [
            { id: 'enqueue', label: translate('scratchpad.enqueue'), icon: ListPlus, run: () => port.enqueueAll(songs) },
            { id: 'collect', label: translate('scratchpad.collect'), icon: NotebookPen, run: () => collect(songs) },
            {
                id: 'save-to-playlist',
                label: translate('scratchpad.addToPlaylist'),
                icon: Star,
                run: () => openAddSongsToPlaylist(songs),
                // 選中的歌來源不同也行：收藏框的 Folia 欄收任何來源。
                disabled: !songs.every(canOpenPlaylistPickerFor),
            },
            { id: 'tag', label: translate('songNotes.batchTag'), icon: Tag, run: () => openBatchTagger(songs) },
            { id: 'delete-from-history', label: translate('scratchpad.deleteFromHistory'), icon: Trash2, run: () => forget(selected) },
        ];
    }, [collect, forget]);

    if (plays.length === 0) {
        return (
            <div className="scratchpad-empty" data-testid="scratchpad-history-empty">
                <History aria-hidden="true" />
                <p>{t('scratchpad.historyEmpty')}</p>
            </div>
        );
    }

    if (expanded) {
        return (
            <>
                <ScratchpadBandActions>
                    <span className="scratchpad-band-note">{t('scratchpad.historyBandHint')}</span>
                </ScratchpadBandActions>
                <ScratchpadCanvas
                    groups={canvasGroups}
                    variant="photo"
                    tilt={tilt}
                    side={side}
                    ariaLabel={t('scratchpad.history')}
                    testId="scratchpad-history"
                    playLabel={t('scratchpad.play')}
                    onPlay={play}
                    onDelete={forget}
                    selectionActions={selectionActions}
                    onEscape={onCollapse}
                    spacing={PHOTO_SPACING}
                    onComment={commentOn}
                    commentLabel={t('songNotes.openComments')}
                />
            </>
        );
    }

    return (
        <>
            <div className="scratchpad-list" data-testid="scratchpad-history">
                {days.map(day => (
                    <section key={day.start} className="scratchpad-list-group">
                        {/* 相簿的頁首：三角記號、大號的日子，旁邊小字寫月份、星期（今天 / 昨天再寫一遍），幾首。 */}
                        <div className="scratchpad-group-header is-day">
                            <ScratchpadShape kind="tri" size={11} fill="var(--scratchpad-mark-wall)" />
                            <span className="scratchpad-day-number">{String(new Date(day.start).getDate()).padStart(2, '0')}</span>
                            <span className="scratchpad-group-label">
                                {day.kind === 'earlier'
                                    ? formats.monthWeekday.format(day.start)
                                    : `${formats.monthWeekday.format(day.start)} · ${dayLabel(day)}`}
                            </span>
                            <span className="scratchpad-group-count">{t('scratchpad.count', { count: day.plays.length })}</span>
                        </div>
                        <ul>
                            {day.plays.map((play: RecentPlay) => (
                                <HistoryRow
                                    key={getPlaybackSongKey(play.song)}
                                    song={play.song}
                                    collected={collectedKeys.has(getPlaybackSongKey(play.song))}
                                    timeLabel={formats.time.format(play.at)}
                                    sourceLabel={scratchpadSourceLabel(play.song, t)}
                                    playback={playback}
                                />
                            ))}
                        </ul>
                    </section>
                ))}
            </div>
            <footer className="scratchpad-footer">
                <span className="scratchpad-footer-hint">{t('scratchpad.historyListHint')}</span>
            </footer>
        </>
    );
};

export default ScratchpadHistory;
