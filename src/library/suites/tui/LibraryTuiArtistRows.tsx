import React from 'react';
import type { RowComponentProps } from 'react-window';
import type { SongResult } from '../../../types';
import type { LibraryArtistAlbum } from '../../core/artist/artist.contract';
import type { TrackArtistLink } from '../../core/shared/trackLinks';
import { isSongUnavailable } from '../../../services/onlineMusic/songAvailability';
import { formatTime } from '../../../utils/appPlaybackHelpers';

// src/library/suites/tui/LibraryTuiArtistRows.tsx
// TUI 歌手頁的兩種行：熱門歌曲（序號、歌名、歌手、專輯、時長、[+]）與專輯（名字、年份）。等寬排列，單擊移動焦點，
// 雙擊播放 / 開啟；歌曲行上的歌手名與專輯名在能解析出目錄引用時是按鈕，點了開啟巢狀的歌手頁 / 專輯。

export const LIBRARY_TUI_ARTIST_ROW_HEIGHT = 28;
export const LIBRARY_TUI_ARTIST_SONG_COLUMNS = 'grid-cols-[2ch_4ch_minmax(0,3fr)_minmax(0,2fr)_minmax(0,2fr)_6ch_4ch]';
export const LIBRARY_TUI_ARTIST_ALBUM_COLUMNS = 'grid-cols-[2ch_6ch_minmax(0,1fr)_6ch]';

const cell = 'truncate whitespace-pre';
const linkClass = 'hover:underline hover:opacity-100';

/** 一首熱門歌曲在行上要顯示的東西（連結由呼叫方按「宣告 ∩ 能力」與目錄引用規則算好）。 */
export type LibraryTuiArtistSongRowProps = {
    song: SongResult;
    index: number;
    entryKey: string;
    isFocused: boolean;
    accentBackground: string;
    accentColor: string;
    enqueueLabel: string;
    unavailableLabel: string;
    videoLabel: string;
    artistLinks: TrackArtistLink[];
    /** 能開啟專輯時給出開啟它的回撥。 */
    onOpenAlbum?: () => void;
    onOpenArtist?: (link: TrackArtistLink) => void;
    onFocus: () => void;
    onPlay: () => void;
    onEnqueue?: () => void;
};

export const LibraryTuiArtistSongRow: React.FC<LibraryTuiArtistSongRowProps> = ({
    song,
    index,
    entryKey,
    isFocused,
    accentBackground,
    accentColor,
    enqueueLabel,
    unavailableLabel,
    videoLabel,
    artistLinks,
    onOpenAlbum,
    onOpenArtist,
    onFocus,
    onPlay,
    onEnqueue,
}) => {
    const unavailable = isSongUnavailable(song);
    const tag = unavailable ? unavailableLabel : song.isVideo ? videoLabel : '';
    return (
        <div
            role="option"
            aria-selected={isFocused}
            data-tui-artist-song={index}
            data-library-entry={entryKey}
            style={{
                height: LIBRARY_TUI_ARTIST_ROW_HEIGHT,
                backgroundColor: isFocused ? accentBackground : undefined,
                opacity: unavailable ? 0.45 : undefined,
            }}
            onClick={onFocus}
            onDoubleClick={onPlay}
            className={`grid cursor-default select-none ${LIBRARY_TUI_ARTIST_SONG_COLUMNS} items-center gap-x-3 px-4 text-[13px]`}
        >
            <span style={{ color: isFocused ? accentColor : undefined }}>{isFocused ? '>' : ' '}</span>
            <span className="tabular-nums opacity-50">{String(index + 1).padStart(2, '0')}</span>
            <span className={cell}>
                {song.name}
                {tag ? <span className="opacity-70">{`  (${tag})`}</span> : null}
            </span>
            <span className={`${cell} opacity-70`}>
                {artistLinks.map((link, linkIndex) => (
                    <React.Fragment key={`${link.artist.id ?? 'artist'}-${linkIndex}`}>
                        {linkIndex > 0 ? ', ' : ''}
                        {link.targetId !== undefined && onOpenArtist ? (
                            <button
                                type="button"
                                data-tui-link="artist"
                                onClick={(event) => {
                                    event.stopPropagation();
                                    onOpenArtist(link);
                                }}
                                className={linkClass}
                            >
                                {link.artist.name}
                            </button>
                        ) : link.artist.name}
                    </React.Fragment>
                ))}
            </span>
            <span className={`${cell} opacity-55`}>
                {onOpenAlbum ? (
                    <button
                        type="button"
                        data-tui-link="album"
                        onClick={(event) => {
                            event.stopPropagation();
                            onOpenAlbum();
                        }}
                        className={linkClass}
                    >
                        {song.album?.name || ''}
                    </button>
                ) : song.album?.name || ''}
            </span>
            <span className="tabular-nums opacity-55">{formatTime((song.durationMs || 0) / 1000)}</span>
            <span>
                {onEnqueue ? (
                    <button
                        type="button"
                        title={enqueueLabel}
                        aria-label={enqueueLabel}
                        onClick={(event) => {
                            event.stopPropagation();
                            onEnqueue();
                        }}
                        className="opacity-50 hover:opacity-100 disabled:opacity-20"
                        disabled={unavailable}
                    >
                        [+]
                    </button>
                ) : null}
            </span>
        </div>
    );
};

/** 專輯列表（react-window）的行引數。 */
export type LibraryTuiArtistAlbumRowProps = {
    albums: readonly LibraryArtistAlbum[];
    entryKeys: readonly string[];
    focusedRow: number;
    accentBackground: string;
    accentColor: string;
    onFocusRow: (row: number) => void;
    onOpenRow?: (row: number) => void;
};

const albumYear = (album: LibraryArtistAlbum) => (album.publishedAt ? new Date(album.publishedAt).getFullYear().toString() : '');

export const LibraryTuiArtistAlbumRow = ({
    index,
    style,
    albums,
    entryKeys,
    focusedRow,
    accentBackground,
    accentColor,
    onFocusRow,
    onOpenRow,
}: RowComponentProps<LibraryTuiArtistAlbumRowProps>): React.ReactElement | null => {
    const album = albums[index];
    if (!album) return null;
    const isFocused = index === focusedRow;
    return (
        <div
            role="option"
            aria-selected={isFocused}
            data-tui-artist-album={index}
            data-library-entry={entryKeys[index]}
            style={{ ...style, backgroundColor: isFocused ? accentBackground : undefined }}
            onClick={() => onFocusRow(index)}
            onDoubleClick={() => onOpenRow?.(index)}
            className={`grid cursor-default select-none ${LIBRARY_TUI_ARTIST_ALBUM_COLUMNS} items-center gap-x-3 px-4 text-[13px]`}
        >
            <span style={{ color: isFocused ? accentColor : undefined }}>{isFocused ? '>' : ' '}</span>
            <span className="tabular-nums opacity-50">{String(index + 1).padStart(4, '0')}</span>
            <span className={cell}>{album.name}</span>
            <span className="tabular-nums opacity-55">{albumYear(album)}</span>
        </div>
    );
};
