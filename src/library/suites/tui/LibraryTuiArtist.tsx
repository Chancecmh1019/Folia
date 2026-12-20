import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useIsPresent } from 'framer-motion';
import { List, useListRef } from 'react-window';
import { useTranslation } from 'react-i18next';
import type { SongResult } from '../../../types';
import type { LibraryArtistSurfaceProps } from '../../core/suite/suite.contract';
import type { LibraryArtistAlbum } from '../../core/artist/artist.contract';
import { useArtistResourceState } from '../../core/artist/useArtistResourceState';
import { useArtistView } from '../../core/artist/useArtistView';
import { useLibraryArtistSurfaceRegistration } from '../../core/artist/useLibraryArtistSurfaceRegistration';
import { artistAlbumEntryKey, artistSongEntryKey } from '../../core/artist/artistSurface';
import { resolveTrackAlbumLink, resolveTrackArtistLinks, type TrackArtistLink } from '../../core/shared/trackLinks';
import { canResolveSongCatalogRef } from '../../../services/onlineMusic/catalogRefs';
import { useGridCommandFilter } from '../../../hooks/useGridCommandFilter';
import { setStatusMessage } from '../../../stores/useStatusMessageStore';
import { colorWithAlpha } from '../../../utils/colorMix';
import { PRIMARY_MODIFIER_LABEL } from '../../../utils/platform';
import LibraryTuiArtistHeader from './LibraryTuiArtistHeader';
import {
    LIBRARY_TUI_ARTIST_ALBUM_COLUMNS,
    LIBRARY_TUI_ARTIST_ROW_HEIGHT,
    LIBRARY_TUI_ARTIST_SONG_COLUMNS,
    LibraryTuiArtistAlbumRow,
    LibraryTuiArtistSongRow,
    type LibraryTuiArtistAlbumRowProps,
} from './LibraryTuiArtistRows';
import { useLibraryTuiArtistFocus } from './useLibraryTuiArtistFocus';
import { useLibraryTuiArtistKeyboard } from './useLibraryTuiArtistKeyboard';

// src/library/suites/tui/LibraryTuiArtist.tsx
// 歌手頁的 TUI renderer（P4.3）：狀態列（名字、可展開的簡介、數量、狀態與重試）、熱門歌曲與專輯兩欄（Tab 切換）。
// 資料是宿主持有的歌手資源（與網格訂閱同一個，換 suite 不重新請求）；篩選詞與焦點在瀏覽會話裡（與網格共用），
// 能力與動作來自 core（useArtistView：宣告 ∩ 能力），並向命令面板註冊同一個 artist surface。
// 編輯本地歌手開啟宿主掛載的實體對話方塊（z-[120]/[140]，在 TUI 之上）。這裡不引用網格、六邊形視口或轉場的任何實現。

const NO_SONGS: SongResult[] = [];
const NO_ALBUMS: LibraryArtistAlbum[] = [];

/** 狀態到文案：idle / loading → 載入中；ready 但沒有詳情 → 空態；error → 集合頁同一句「載入失敗」。 */
const useArtistStatusText = (props: Pick<LibraryArtistSurfaceProps, 'collection'>, snapshot: ReturnType<typeof useArtistResourceState>['snapshot']) => {
    const { t } = useTranslation();
    const status = snapshot?.status ?? 'idle';
    if (status === 'idle' || status === 'loading') return t('playlist.loading');
    if (status === 'error') {
        return t('playlist.loadFailed', {
            error: snapshot?.error === 'source-unavailable' ? t('search.sourceNavidrome') : (props.collection.name || ''),
        });
    }
    if (!snapshot?.detail) return t('home.loadingLibrary');
    return null;
};

const LibraryTuiArtist: React.FC<LibraryArtistSurfaceProps> = ({
    collection,
    resource,
    playback,
    theme,
    isDaylight,
    isInteractive,
    declaredActions,
    onEditEntity,
    onBack,
    onDone,
    onOpenAlbum,
    onOpenArtist,
}) => {
    const { t } = useTranslation();
    const isPresent = useIsPresent();
    const isActive = isInteractive && isPresent;
    const rootRef = useRef<HTMLDivElement>(null);
    const albumsRegionRef = useRef<HTMLDivElement>(null);
    const albumListRef = useListRef(null);
    const [isBioExpanded, setIsBioExpanded] = useState(false);

    const { snapshot } = useArtistResourceState(resource);
    const view = useArtistView({
        collection,
        resource,
        snapshot,
        playback,
        declaredActions,
        onEditEntity,
        onOpenAlbum,
        setStatus: setStatusMessage,
    });
    const { actions, offers } = view;
    const statusText = useArtistStatusText({ collection }, snapshot);
    const showPanes = statusText === null;

    // 篩選框貼在頁面根上；會話裡已有篩選時首次可互動就把它帶出來（與網格一致）。
    const isFiltering = useGridCommandFilter({
        isInteractive: isActive,
        port: view.queryPort,
        anchorRef: rootRef,
        reopenIfFiltered: true,
    });
    useLibraryArtistSurfaceRegistration({ isInteractive: isActive, getState: view.surfaceState, run: view.runSurface });

    const songs = showPanes ? view.topSongs : NO_SONGS;
    const albums = showPanes ? view.shownAlbums : NO_ALBUMS;
    const songKeys = useMemo(() => songs.map(artistSongEntryKey), [songs]);
    const albumKeys = useMemo(() => albums.map(artistAlbumEntryKey), [albums]);
    const focus = useLibraryTuiArtistFocus(view.sessionKey, songKeys, albumKeys);

    const canPlay = offers('play');
    const canEnqueue = offers('enqueue');
    const canOpenAlbum = offers('open-album');
    const canOpenArtist = offers('open-artist');

    const playSongAt = (row: number) => {
        const song = songs[row];
        if (!song || !canPlay) return;
        focus.focusRow('songs', row);
        focus.persistFocus(songKeys[row]);
        actions.playSong(song);
    };
    const enqueueSongAt = (row: number) => {
        const song = songs[row];
        if (song && canEnqueue) actions.enqueueSong(song);
    };
    const openAlbumAt = (row: number) => {
        const album = albums[row];
        if (!album || !canOpenAlbum) return;
        focus.focusRow('albums', row);
        // 壓入下一層之前把焦點寫回會話：返回時回到這張專輯。
        focus.persistFocus(albumKeys[row]);
        actions.openAlbum(album);
    };
    // 歌曲行上的歌手 / 專輯連結：開啟巢狀的歌手頁 / 專輯（與網格卡片上的連結同一條規則，core/shared/trackLinks）。
    const openSongArtist = (row: number, link: TrackArtistLink) => {
        const song = songs[row];
        if (!song || link.targetId === undefined) return;
        focus.persistFocus(songKeys[row]);
        onOpenArtist(link.targetId, { ...link.artist }, song);
    };
    const openSongAlbum = (row: number, song: SongResult) => {
        const link = resolveTrackAlbumLink(song, canResolveSongCatalogRef);
        if (!link) return;
        focus.persistFocus(songKeys[row]);
        onOpenAlbum(link.targetId, { ...link.album }, song);
    };

    useLibraryTuiArtistKeyboard({
        isActive,
        isFiltering,
        rowCount: focus.rowCount,
        pageSize: Math.max(1, Math.floor((albumsRegionRef.current?.clientHeight ?? 400) / LIBRARY_TUI_ARTIST_ROW_HEIGHT) - 1),
        moveFocus: focus.moveFocus,
        onTogglePane: focus.togglePane,
        onActivateFocused: () => (focus.pane === 'songs' ? playSongAt(focus.songRow) : openAlbumAt(focus.albumRow)),
        onEnqueueFocused: () => {
            if (focus.pane === 'songs') enqueueSongAt(focus.songRow);
        },
        onPlayScope: () => {
            if (offers('play-scope')) actions.playScope();
        },
        onEnqueueScope: () => {
            if (offers('enqueue-scope')) actions.enqueueScope();
        },
        // 歌曲欄裡的 Alt+Enter / Alt+Shift+Enter：開啟焦點歌曲的專輯 / 第一個能開啟的歌手（與集合檢視同一組鍵）。
        onOpenAlbumFocused: () => {
            const song = focus.pane === 'songs' ? songs[focus.songRow] : undefined;
            if (song && canOpenAlbum) openSongAlbum(focus.songRow, song);
        },
        onOpenArtistFocused: () => {
            const song = focus.pane === 'songs' ? songs[focus.songRow] : undefined;
            const link = song && canOpenArtist
                ? resolveTrackArtistLinks(song, canResolveSongCatalogRef).find(candidate => candidate.targetId !== undefined)
                : undefined;
            if (link) openSongArtist(focus.songRow, link);
        },
        // 與集合檢視一致的階梯：先收起展開的簡介，再撤掉篩選，最後離開。
        onEscape: () => (isBioExpanded ? setIsBioExpanded(false) : view.query ? view.setQuery('') : onBack()),
    });

    // 等 react-window 量好視口再定位：剛掛載（例如從網格切過來）時列表還沒有高度。
    useEffect(() => {
        if (focus.albumRow < 0) return;
        const frame = window.requestAnimationFrame(() => {
            albumListRef.current?.scrollToRow({ index: focus.albumRow, align: 'smart', behavior: 'instant' });
        });
        return () => window.cancelAnimationFrame(frame);
    }, [albumListRef, focus.albumRow, albums.length]);

    const accentColor = theme.accentColor || 'currentColor';
    const accentBackground = colorWithAlpha(accentColor, isDaylight ? 0.16 : 0.22);
    const dimBackground = colorWithAlpha(accentColor, isDaylight ? 0.07 : 0.1);
    const albumRowProps = useMemo<LibraryTuiArtistAlbumRowProps>(() => ({
        albums,
        entryKeys: albumKeys,
        focusedRow: focus.albumRow,
        accentBackground: focus.pane === 'albums' ? accentBackground : dimBackground,
        accentColor,
        onFocusRow: row => focus.focusRow('albums', row),
        onOpenRow: canOpenAlbum ? openAlbumAt : undefined,
    // openAlbumAt 每次渲染都是新函式，但它只讀當前的焦點與檢視。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }), [accentBackground, accentColor, albumKeys, albums, canOpenAlbum, dimBackground, focus.albumRow, focus.focusRow, focus.pane]);

    const paneTitle = (pane: 'songs' | 'albums', label: string, count: number) => (
        <div
            className="shrink-0 border-b border-current/10 px-4 py-1 text-[11px] uppercase tracking-wider"
            style={{ opacity: focus.pane === pane ? 0.9 : 0.45, color: focus.pane === pane ? accentColor : undefined }}
            data-tui-pane={pane}
            aria-current={focus.pane === pane || undefined}
        >
            {`${focus.pane === pane ? '▸ ' : '  '}${label} (${count})`}
        </div>
    );

    // 頂上讓出桌面版自繪標題欄的拖拽區（h-8），與 TUI 集合檢視、首頁的 pt-8 一致。
    return (
        <div
            ref={rootRef}
            data-library-renderer="tui"
            data-ponder-page-scope="none"
            data-library-surface="artist"
            className="fixed inset-0 z-[110] flex flex-col overflow-hidden pt-8 font-mono"
            style={{ backgroundColor: 'var(--bg-color)', color: 'var(--text-primary)' }}
        >
            <LibraryTuiArtistHeader
                collection={collection}
                snapshot={snapshot}
                capabilities={view.capabilities}
                offers={offers}
                query={view.query}
                shownAlbumCount={view.shownAlbums.length}
                isBioExpanded={isBioExpanded}
                accentColor={accentColor}
                onToggleBio={() => setIsBioExpanded(expanded => !expanded)}
                // [← Back] = 完成（宿主清會話與佈局記錄）；Esc 階梯的最後一步走 onBack，離開但保留。
                onBack={onDone}
                onReload={actions.reload}
                onRetryAlbums={actions.retryAlbums}
                onEnqueueScope={() => void actions.enqueueScope()}
                onEditEntity={actions.editEntity}
            />
            {!showPanes ? (
                <div className="px-4 py-6 text-[13px] opacity-50" data-tui-empty>{statusText}</div>
            ) : (
                <>
                    {paneTitle('songs', t('libraryTui.artistSongsPane'), songs.length)}
                    <div className={`grid shrink-0 ${LIBRARY_TUI_ARTIST_SONG_COLUMNS} gap-x-3 px-4 py-0.5 text-[11px] uppercase tracking-wider opacity-35`}>
                        <span />
                        <span>{t('libraryTui.columnIndex')}</span>
                        <span>{t('libraryTui.columnTitle')}</span>
                        <span>{t('libraryTui.columnArtist')}</span>
                        <span>{t('libraryTui.columnAlbum')}</span>
                        <span>{t('libraryTui.columnTime')}</span>
                        <span />
                    </div>
                    <div role="listbox" aria-label={t('libraryTui.artistSongsPane')} className="shrink-0" data-tui-artist-songs>
                        {songs.length === 0 ? (
                            <div className="px-4 py-2 text-[13px] opacity-50">{t('home.loadingLibrary')}</div>
                        ) : songs.map((song, row) => {
                            const albumLink = canOpenAlbum ? resolveTrackAlbumLink(song, canResolveSongCatalogRef) : null;
                            return (
                                <LibraryTuiArtistSongRow
                                    key={songKeys[row]}
                                    song={song}
                                    index={row}
                                    entryKey={songKeys[row]}
                                    isFocused={row === focus.songRow}
                                    accentBackground={focus.pane === 'songs' ? accentBackground : dimBackground}
                                    accentColor={accentColor}
                                    enqueueLabel={t('libraryTui.enqueue')}
                                    unavailableLabel={t('status.songUnavailableTag')}
                                    videoLabel={t('status.songVideoTag')}
                                    artistLinks={resolveTrackArtistLinks(song, canResolveSongCatalogRef)}
                                    onOpenArtist={canOpenArtist ? link => openSongArtist(row, link) : undefined}
                                    onOpenAlbum={albumLink ? () => openSongAlbum(row, song) : undefined}
                                    onFocus={() => focus.focusRow('songs', row)}
                                    onPlay={() => playSongAt(row)}
                                    onEnqueue={canEnqueue ? () => enqueueSongAt(row) : undefined}
                                />
                            );
                        })}
                    </div>
                    {paneTitle('albums', t('libraryTui.artistAlbumsPane'), albums.length)}
                    <div className={`grid shrink-0 ${LIBRARY_TUI_ARTIST_ALBUM_COLUMNS} gap-x-3 px-4 py-0.5 text-[11px] uppercase tracking-wider opacity-35`}>
                        <span />
                        <span>{t('libraryTui.columnIndex')}</span>
                        <span>{t('libraryTui.columnName')}</span>
                        <span>{t('libraryTui.columnYear')}</span>
                    </div>
                    <div
                        ref={albumsRegionRef}
                        role="listbox"
                        aria-label={t('libraryTui.artistAlbumsPane')}
                        className="relative min-h-0 flex-1"
                        data-tui-artist-albums
                    >
                        {albums.length === 0 ? (
                            <div className="px-4 py-2 text-[13px] opacity-50">
                                {view.isFilterActive ? t('home.gridSearchNoResults') : t('home.loadingLibrary')}
                            </div>
                        ) : (
                            <List
                                listRef={albumListRef}
                                rowCount={albums.length}
                                rowHeight={LIBRARY_TUI_ARTIST_ROW_HEIGHT}
                                rowComponent={LibraryTuiArtistAlbumRow}
                                rowProps={albumRowProps}
                                overscanCount={6}
                                className="custom-scrollbar"
                                style={{ height: '100%', width: '100%' }}
                            />
                        )}
                    </div>
                </>
            )}
            <footer className="shrink-0 border-t border-current/10 px-4 py-1.5 text-[11px] opacity-50">
                {t('libraryTui.artistHints', { mod: PRIMARY_MODIFIER_LABEL })}
                {(canOpenAlbum || canOpenArtist) && ` · ${t('libraryTui.hintOpenLinks')}`}
            </footer>
        </div>
    );
};

export default LibraryTuiArtist;
