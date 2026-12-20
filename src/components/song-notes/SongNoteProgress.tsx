import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import type { SongResult } from '../../types';
import { selectDisplaySong, usePlaybackStore } from '../../stores/usePlaybackStore';
import { getPlaybackSongKey, isStagePlaybackSong } from '../../utils/appPlaybackGuards';
import { formatNoteAt, timelineMarks } from './songNotesModel';
import { writeSongComment } from './songNoteActions';
import { useSongNote } from './useSongNotesStore';
import { useThemeSettingsStore } from '../../stores/useThemeSettingsStore';
import { capsuleGlassClass, capsuleGlassStyle } from '../floating-player/capsuleGlass';
import { closeSongNotePin, useSongNotePinStore } from './songNotePin';
import './songNotes.css';

// src/components/song-notes/SongNoteProgress.tsx
// 播放條上的歌曲評論（計劃 plan/music-notes-integration-plan.md「播放條」）：
// - 小點（SongNoteMarks）：正在播的這首裡掛著時刻的評論，畫成進度條下方的一排小點，懸停出一張小紙條寫評論，點了跳過去。
//   位置只隨歌長和評論變（useMemo），不隨播放進度重算（frontend-runtime-guardrails）。
// - 「記下這個時刻」的小框（SongNotePinHost）：按鈕不在進度條上，是膠囊右側可自定義槽位裡的一個動作（songNotePin.ts）；
//   點了記下此刻的位置，在那個按鈕上方彈出一個小輸入框。Enter 儲存；Esc 不寫字，只留一道刻痕；× 或點空白處取消，什麼都不留。
//   框掛在 App 上、全域性一份，膠囊、電臺牆的槽位都用它。
// 模組的 progressLayers 也掛在 ProgressBar 上；刻痕是本體直接畫的，不走 mod registry。

/** 正在播的這首（舞臺歌不算）。 */
const usePlayingSong = (): { song: SongResult; key: string } | null => {
    const song = usePlaybackStore(selectDisplaySong);
    return useMemo(() => (song && !isStagePlaybackSong(song) ? { song, key: getPlaybackSongKey(song) } : null), [song]);
};

type SongNoteMarksProps = {
    duration: number;
    onSeek: (time: number) => void;
    disabled?: boolean;
};

export const SongNoteMarks: React.FC<SongNoteMarksProps> = memo(({ duration, onSeek, disabled = false }) => {
    const { t } = useTranslation();
    const playing = usePlayingSong();
    const { comments } = useSongNote(playing?.key ?? null);
    const marks = useMemo(() => timelineMarks(comments, duration), [comments, duration]);
    // 懸停 / 聚焦的那個點：只在進出時變，不隨播放進度變。小紙條掛在 body 上——膠囊裁掉溢位，貼在點上會被截掉。
    const [tip, setTip] = useState<{ id: string; rect: DOMRect } | null>(null);
    const isDaylight = useThemeSettingsStore(state => state.isDaylight);
    const tipMark = tip ? marks.find(mark => mark.id === tip.id) : undefined;
    if (marks.length === 0) return null;
    const show = (id: string) => (event: React.SyntheticEvent<HTMLButtonElement>) => setTip({ id, rect: event.currentTarget.getBoundingClientRect() });
    const hide = () => setTip(null);
    return (
        <div className="song-note-marks" aria-label={t('songNotes.timeline')} role="group">
            {marks.map(mark => (
                <button
                    key={mark.id}
                    type="button"
                    className="song-note-mark"
                    style={{ left: `${(mark.ratio * 100).toFixed(3)}%` }}
                    disabled={disabled}
                    aria-label={`${t('songNotes.seekTo', { at: formatNoteAt(mark.at) })}${mark.text ? ` · ${mark.text}` : ''}`}
                    onPointerEnter={show(mark.id)}
                    onPointerLeave={hide}
                    onFocus={show(mark.id)}
                    onBlur={hide}
                    // 卡在按下上：不讓進度條下面那根拖動條接走這一下。
                    onPointerDown={event => event.stopPropagation()}
                    onClick={event => {
                        event.stopPropagation();
                        onSeek(mark.at);
                    }}
                />
            ))}
            {/* 進度條失效（定位模式等）時點收不到 pointerleave：不再畫小籤，免得留在螢幕上。換了歌 tipMark 就找不到了，也不畫。 */}
            {tip && tipMark && !disabled && createPortal(
                <span
                    className={`song-note-mark-tip ${capsuleGlassClass(isDaylight)}`}
                    aria-hidden="true"
                    style={{
                        ...capsuleGlassStyle(isDaylight),
                        left: Math.max(132, Math.min(window.innerWidth - 132, tip.rect.left + tip.rect.width / 2)),
                        bottom: window.innerHeight - tip.rect.top + 12,
                    }}
                >
                    <b>{formatNoteAt(tipMark.at)}</b>
                    {tipMark.text && <span>{tipMark.text}</span>}
                </span>,
                document.body,
            )}
        </div>
    );
});
SongNoteMarks.displayName = 'SongNoteMarks';

/** 「記下這個時刻」的小框：掛在 body 上（膠囊會裁掉溢位的東西），釘在點下的那個按鈕上方。 */
export const SongNotePinHost: React.FC = () => {
    const { t } = useTranslation();
    const pending = useSongNotePinStore(state => state.pending);
    const isDaylight = useThemeSettingsStore(state => state.isDaylight);
    const playing = usePlayingSong();
    const [text, setText] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);
    // 這一次已經收尾了（Enter、Esc、×）：輸入框卸掉時再來的 blur 不再存一遍。
    const settledRef = useRef(false);

    useLayoutEffect(() => {
        if (!pending) return;
        settledRef.current = false;
        setText('');
        inputRef.current?.focus({ preventScroll: true });
    }, [pending]);

    const finish = (mode: 'save' | 'mark' | 'discard', byBlur = false) => {
        if (!pending || settledRef.current) return;
        settledRef.current = true;
        const { song, at } = pending;
        closeSongNotePin(byBlur);
        if (mode === 'discard') return;
        void writeSongComment(song, mode === 'mark' ? '' : text, at);
    };
    const finishRef = useRef(finish);
    finishRef.current = finish;

    // 換了歌、停了：記下的那一刻屬於原來那首，照樣存給它（不丟使用者按下按鈕的那一下），框收起來。
    const pendingKey = pending ? getPlaybackSongKey(pending.song) : null;
    const playingKey = playing?.key ?? null;
    useEffect(() => {
        if (pendingKey !== null && pendingKey !== playingKey) finishRef.current('save');
    }, [pendingKey, playingKey]);

    if (!pending) return null;

    const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.nativeEvent.isComposing) return;
        // 別讓播放頁的快捷鍵（空格暫停、方向鍵快進）接走輸入框裡的鍵。
        event.stopPropagation();
        if (event.key === 'Enter') {
            event.preventDefault();
            finish('save');
        } else if (event.key === 'Escape') {
            event.preventDefault();
            finish('mark');
        }
    };

    const label = t('songNotes.pinNow');
    return createPortal(
        <div
            className={`song-note-pin-popover ${capsuleGlassClass(isDaylight)}`}
            role="dialog"
            aria-label={label}
            style={{
                ...capsuleGlassStyle(isDaylight),
                left: Math.max(12, Math.min(window.innerWidth - 292, pending.anchor.left + pending.anchor.width / 2 - 140)),
                bottom: Math.max(12, window.innerHeight - pending.anchor.top + 10),
            }}
            onPointerDown={event => event.stopPropagation()}
            // 點框裡別處（時刻、標題、內邊距）不搶輸入框的焦點：失焦就是取消，不能讓點自己的框也算「點空白處」。
            onMouseDown={event => {
                if (event.target !== inputRef.current) event.preventDefault();
            }}
        >
            <div className="song-note-pin-popover-head">
                <span className="song-note-pin-popover-at">{formatNoteAt(pending.at)}</span>
                <span className="song-note-pin-popover-title">{label}</span>
                <button
                    type="button"
                    className="song-note-pin-popover-close"
                    title={t('songNotes.pinDiscard')}
                    aria-label={t('songNotes.pinDiscard')}
                    // 先於輸入框的 blur：按下就算放棄。
                    onPointerDown={event => {
                        event.preventDefault();
                        finish('discard');
                    }}
                    onClick={() => finish('discard')}
                >
                    <X aria-hidden="true" />
                </button>
            </div>
            <input
                ref={inputRef}
                className="song-note-pin-popover-input"
                value={text}
                maxLength={10_000}
                placeholder={t('songNotes.pinPlaceholder')}
                aria-label={label}
                onChange={event => setText(event.target.value)}
                onKeyDown={handleKeyDown}
                onBlur={() => {
                    // 切到別的視窗也會失焦：那不是點了空白處，框留著，回來接著寫。
                    if (!document.hasFocus()) return;
                    finish('discard', true);
                }}
            />
            <span className="song-note-pin-popover-hint">{t('songNotes.pinKeys')}</span>
        </div>,
        document.body,
    );
};
