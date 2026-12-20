import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useIsPresent } from 'framer-motion';
import { List, useListRef } from 'react-window';
import { useTranslation } from 'react-i18next';
import { isYtmUploadsReadFailure } from '../../../services/onlineMusic/ytmUploadPage';
import type { LibraryActionId, LibraryCollectionSurfaceProps } from '../../core/suite/suite.contract';
import type { LibraryMutationResult } from '../../core/collection/mutations/mutations.contract';
import { resolveDeclaredMutationActions } from '../../core/suite/librarySuites';
import { collectionDisplayName, collectionKey } from '../../core/collection/collectionIdentity';
import { buildCoreSurfaceParams, buildGridSurfaceState, runGridSurfaceAction } from '../../core/collection/collectionSurface';
import { useCollectionResourceState } from '../../core/collection/resource/useCollectionResourceState';
import { useCollectionView } from '../../core/collection/useCollectionView';
import { useCollectionActions } from '../../core/collection/mutations/useCollectionActions';
import { useCommittedQuery } from '../../core/shared/useCommittedQuery';
import { useLibrarySessionQuery } from '../../core/shared/useLibrarySessionQuery';
import { useCollectionMutationSnapshot } from '../../core/collection/mutations/useCollectionMutations';
import { resolveTrackAlbumLink, resolveTrackArtistLinks, type TrackArtistLink } from '../../core/shared/trackLinks';
import { canResolveSongCatalogRef } from '../../../services/onlineMusic/catalogRefs';
import { useGridCommandFilter } from '../../../hooks/useGridCommandFilter';
import { useGridSurfaceRegistration } from '../../../hooks/useGridSurfaceRegistration';
import { useLocalTrackSortStore } from '../../core/directory/useLocalTrackSortStore';
import { colorWithAlpha } from '../../../utils/colorMix';
import { PRIMARY_MODIFIER_LABEL } from '../../../utils/platform';
import LibraryTuiHeader from './LibraryTuiHeader';
import LibraryTuiRow, { LIBRARY_TUI_COLUMNS, LIBRARY_TUI_ROW_HEIGHT, type LibraryTuiRowProps } from './LibraryTuiRow';
import LibraryTuiPrompt, { type LibraryTuiPromptRequest } from './LibraryTuiPrompt';
import { useLibraryTuiFocus } from './useLibraryTuiFocus';
import { useLibraryTuiKeyboard } from './useLibraryTuiKeyboard';

// src/library/suites/tui/LibraryTuiView.tsx
// 集合詳情的第二個 renderer：終端風格的等寬列表。它只做展示和按鍵對映——曲目、篩選、排序、
// 播放範圍與動作全部來自與網格相同的 Library Core（資源、瀏覽會話、useCollectionView、
// useCollectionActions），並向命令面板註冊同一個 surface，只是沒有資訊面板、側欄與編輯模式。
// 這裡不引用網格、六邊形視口或轉場的任何實現。

// 宿主交給任何 suite 的集合 surface 輸入（core/suite/suite.contract）。變更（刪條目 / 不喜歡、訂閱、改名、刪除集合、
// 每日推薦日期、手動匹配）都經宿主傳來的變更控制器，與網格是同一個例項、同一份快照；TUI 只是換了入口：
// Delete 鍵、狀態列上的 [★] / [改名] / [刪除]、行上的 [i]，以及命令面板（core 動作與網格同源，
// 釋出哪些由 entry.ts 的宣告決定）。按鈕只在「宣告 ∩ 控制器能力」時出現。
const LibraryTuiView: React.FC<LibraryCollectionSurfaceProps> = ({
    collection,
    resource,
    playback: port,
    mutations,
    localSongs,
    theme,
    isDaylight,
    isInteractive,
    onBack,
    onDone,
    onOpenAlbum,
    onOpenArtist,
    onStatusMessage,
    declaredActions,
}) => {
    const { t } = useTranslation();
    const isPresent = useIsPresent();
    const isActive = isInteractive && isPresent;
    const listRegionRef = useRef<HTMLDivElement>(null);
    const listRef = useListRef(null);
    const sessionKey = collectionKey(collection);

    const { snapshot } = useCollectionResourceState(resource);
    const tracks = useMemo(() => snapshot?.tracks ?? [], [snapshot?.tracks]);
    const { query, setQuery, port: queryPort } = useLibrarySessionQuery(sessionKey);
    // 篩選框貼在列表區域上；會話裡已有篩選時首次可互動就把它帶出來（與網格一致）。
    const isFiltering = useGridCommandFilter({
        isInteractive: isActive,
        port: queryPort,
        anchorRef: listRegionRef,
        reopenIfFiltered: true,
    });
    const mutationSnapshot = useCollectionMutationSnapshot(mutations);
    const committedQuery = useCommittedQuery(query);

    // 與網格同一條規則：只有本地資料夾（含「全部歌曲」）按本地排序。
    const supportsLocalTrackSorting = collection.source === 'local' && collection.type === 'folder';
    const sortField = useLocalTrackSortStore(state => state.field);
    const sortDirection = useLocalTrackSortStore(state => state.direction);
    const setSortField = useLocalTrackSortStore(state => state.setField);
    const setSortDirection = useLocalTrackSortStore(state => state.setDirection);
    const localSongsById = useMemo(() => new Map(localSongs?.map(song => [song.id, song])), [localSongs]);
    const localSort = useMemo(() => (
        supportsLocalTrackSorting ? { songsById: localSongsById, field: sortField, direction: sortDirection } : null
    ), [localSongsById, sortDirection, sortField, supportsLocalTrackSorting]);

    const view = useCollectionView({ tracks, committedQuery, localSort });
    const actions = useCollectionActions({ resource, snapshot, view, port, collectionType: collection.type });
    const focus = useLibraryTuiFocus(sessionKey, view, committedQuery);
    const trackAtRow = (row: number) => {
        const displayIndex = focus.rowDisplayIndexes[row];
        return displayIndex === undefined ? undefined : view.displayTracks[displayIndex];
    };

    // 命令面板能對這個集合做的事：只有核心動作（播放 / 入隊範圍、重新拉取、本地排序、來源維護、訂閱），
    // 與網格同一個建置函式、同一份控制器快照，再按 entry.ts 的宣告過濾；TUI 沒有 renderer 區域性動作。
    const surfaceParams = buildCoreSurfaceParams({
        declaredActions,
        supportsLocalTrackSorting,
        canReloadOnlineCollection: actions.capabilities.reload.enabled,
        filteredTrackCount: view.contextTracks.length,
        isFilterActive: view.isFilterActive,
        sortField,
        sortDirection,
        playFiltered: actions.playScope,
        enqueueFiltered: actions.enqueueScope,
        setSortField,
        setSortDirection,
        reloadOnlineCollection: actions.reload,
        mutationSnapshot,
        mutations,
    });
    useGridSurfaceRegistration({
        isInteractive: isActive,
        getState: () => buildGridSurfaceState(surfaceParams),
        run: action => runGridSurfaceAction(action, surfaceParams),
    });

    // 變更動作：suite 聲明瞭、控制器也說這個集合支援（宣告 ∩ 能力），才有入口。
    const mutationCapabilities = mutationSnapshot.capabilities;
    const offeredMutations = useMemo(
        () => new Set(mutations ? resolveDeclaredMutationActions(declaredActions, mutationCapabilities) : []),
        [declaredActions, mutationCapabilities, mutations],
    );
    const offers = (action: LibraryActionId) => offeredMutations.has(action);
    const canRemoveEntry = offers('remove-entry');
    const isDailyRecommendations = mutationSnapshot.branches.isDailyRecommendationsCollection;
    const displayTitle = mutationSnapshot.renamedTo ?? collectionDisplayName(collection, () => t('home.cloud'));
    const pendingKeys = useMemo(() => new Set(mutationSnapshot.pendingEntryKeys), [mutationSnapshot.pendingEntryKeys]);
    const [prompt, setPrompt] = useState<LibraryTuiPromptRequest | null>(null);

    // 刪除的結果可能在 TUI 解除安裝之後才回來（控制器屬於集合會話）：那時什麼都不用做。
    const isMountedRef = useRef(false);
    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    // 刪焦點條目（每日推薦是「不喜歡並換一首」）。控制器在上游確認後直接提交給資源，TUI 沒有退出動畫，
    // 不需要按住展示；焦點在條目消失時落到原位置的下一行。進行中再按一次由控制器擋掉（busy，不發第二個請求）。
    // 結果文案與網格一致：次數用完提示一次，每日推薦失敗報錯；其它失敗由控制器經埠報出。
    const removeFocused = useCallback(async () => {
        if (!mutations || !canRemoveEntry) return;
        const row = focus.focusedRow;
        const entryKey = focus.rowKeys[row];
        const displayIndex = focus.rowDisplayIndexes[row];
        const track = displayIndex === undefined ? undefined : view.displayTracks[displayIndex];
        if (!entryKey || !track) return;
        focus.markRemoval(row);
        let result: LibraryMutationResult;
        try {
            result = await mutations.removeEntry({ entryKey, track });
        } catch (error) {
            console.error('Failed to remove track in LibraryTuiView', error);
            result = { ok: false, reason: 'failed' };
        }
        if (!isMountedRef.current || result.ok) return;
        // busy：第一次的請求還在路上，它的焦點標記要留著。
        if (result.reason !== 'busy') focus.clearRemoval(entryKey);
        if (result.reason === 'limit-reached') {
            onStatusMessage?.({ type: 'info', text: t('home.noMoreDailyRecommendations'), nonce: Date.now() });
        } else if (result.reason === 'failed' && isDailyRecommendations) {
            onStatusMessage?.({ type: 'error', text: t('home.dislikeRecommendationFailed'), nonce: Date.now() });
        }
    }, [canRemoveEntry, focus, isDailyRecommendations, mutations, onStatusMessage, t, view.displayTracks]);

    const canMatchSong = offers('match-song');
    const matchRow = (row: number) => {
        const track = trackAtRow(row);
        if (track && canMatchSong) void mutations?.matchSong(track);
    };

    const isLocalFolder = mutationSnapshot.branches.isLocalFolderCollection;
    const openRenamePrompt = () => setPrompt({ kind: 'rename', initialValue: displayTitle });
    const openDeletePrompt = () => setPrompt({
        kind: 'confirm-delete',
        // 資料夾沿用網格確認框的說明（子資料夾與根資料夾的後果不同）。
        message: isLocalFolder
            ? t(collection.name.replace(/\\/g, '/').includes('/') ? 'localMusic.deleteSubfolderMessage' : 'localMusic.deleteRootFolderMessage', { folderName: collection.name })
            : t('libraryTui.confirmDelete', { name: displayTitle }),
    });
    // 改名沒改成就留在提示裡（與網格留在編輯模式一致）；刪除先收起提示，成功才返回上一層。
    const submitPrompt = async (value: string) => {
        if (!prompt || !mutations) return;
        if (prompt.kind === 'rename') {
            const result = await mutations.rename(value);
            if (isMountedRef.current && result.ok) setPrompt(null);
            return;
        }
        setPrompt(null);
        const result = await mutations.deleteCollection();
        if (isMountedRef.current && result.ok) onBack();
    };

    // 行上的專輯 / 歌手：suite 聲明瞭 open-album / open-artist、且這一行能解析出目錄引用（core/shared/trackLinks，
    // 與網格卡片上的連結同一條規則）才能開啟。壓入下一層之前把焦點寫回會話：返回時焦點回到這一行。
    const canOpenAlbum = declaredActions.actions.includes('open-album');
    const canOpenArtist = declaredActions.actions.includes('open-artist');
    const openAlbumAt = (row: number) => {
        const track = trackAtRow(row);
        const link = track && canOpenAlbum ? resolveTrackAlbumLink(track, canResolveSongCatalogRef) : null;
        if (!track || !link) return;
        focus.focusRow(row);
        focus.persistFocus(row);
        onOpenAlbum(link.targetId, { ...link.album }, track);
    };
    const openArtistAt = (row: number, link?: TrackArtistLink) => {
        const track = trackAtRow(row);
        if (!track || !canOpenArtist) return;
        // 鍵盤沒有指定哪一位歌手：開啟這一行上第一個能開啟的。
        const target = link ?? resolveTrackArtistLinks(track, canResolveSongCatalogRef).find(candidate => candidate.targetId !== undefined);
        if (!target || target.targetId === undefined) return;
        focus.focusRow(row);
        focus.persistFocus(row);
        onOpenArtist(target.targetId, { ...target.artist }, track);
    };

    const playRow = (row: number) => {
        const track = trackAtRow(row);
        if (!track) return;
        focus.focusRow(row);
        focus.persistFocus(row);
        actions.playTrack(track);
    };
    const enqueueRow = (row: number) => {
        const track = trackAtRow(row);
        if (track) actions.enqueueTrack(track);
    };

    useLibraryTuiKeyboard({
        isActive,
        isFiltering,
        rowCount: focus.rowDisplayIndexes.length,
        pageSize: Math.max(1, Math.floor((listRegionRef.current?.clientHeight ?? 560) / LIBRARY_TUI_ROW_HEIGHT) - 1),
        moveFocus: focus.moveFocus,
        onPlayFocused: () => playRow(focus.focusedRow),
        onEnqueueFocused: () => enqueueRow(focus.focusedRow),
        onPlayScope: actions.playScope,
        onEnqueueScope: actions.enqueueScope,
        onDeleteFocused: () => void removeFocused(),
        onOpenAlbumFocused: () => openAlbumAt(focus.focusedRow),
        onOpenArtistFocused: () => openArtistAt(focus.focusedRow),
        isPromptOpen: prompt !== null,
        // 先收起行內提示；與網格一致：再撤掉篩選，最後離開。
        onEscape: () => (prompt ? setPrompt(null) : query ? setQuery('') : onBack()),
    });

    // 等 react-window 量好視口再定位：剛掛載（例如從網格切過來）時列表還沒有高度。
    useEffect(() => {
        if (focus.focusedRow < 0) return;
        const frame = window.requestAnimationFrame(() => {
            listRef.current?.scrollToRow({ index: focus.focusedRow, align: 'smart', behavior: 'instant' });
        });
        return () => window.cancelAnimationFrame(frame);
    }, [focus.focusedRow, focus.rowDisplayIndexes.length, listRef]);

    const accentColor = theme.accentColor || 'currentColor';
    const rowProps = useMemo<LibraryTuiRowProps>(() => ({
        tracks: view.displayTracks,
        rowDisplayIndexes: focus.rowDisplayIndexes,
        rowKeys: focus.rowKeys,
        focusedRow: focus.focusedRow,
        pendingKeys,
        accentBackground: colorWithAlpha(accentColor, isDaylight ? 0.16 : 0.22),
        accentColor,
        enqueueLabel: t('libraryTui.enqueue'),
        unavailableLabel: t('status.songUnavailableTag'),
        videoLabel: t('status.songVideoTag'),
        matchLabel: t('localMusic.manualMetadataMatch'),
        onFocusRow: focus.focusRow,
        onPlayRow: playRow,
        onEnqueueRow: enqueueRow,
        onMatchRow: canMatchSong ? matchRow : undefined,
        onOpenAlbumRow: canOpenAlbum ? openAlbumAt : undefined,
        onOpenArtistRow: canOpenArtist ? openArtistAt : undefined,
    // playRow / enqueueRow / matchRow / openAlbumAt / openArtistAt 每次渲染都是新函式，但它們只讀當前的 focus、view 與控制器。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }), [accentColor, canMatchSong, canOpenAlbum, canOpenArtist, focus.focusRow, focus.focusedRow, focus.rowDisplayIndexes, focus.rowKeys, isDaylight, pendingKeys, t, view.displayTracks]);

    const isEmpty = focus.rowDisplayIndexes.length === 0;
    const isLoading = !snapshot || snapshot.status === 'idle' || snapshot.status === 'loading';
    const emptyText = snapshot?.error && !view.isFilterActive
        ? (isYtmUploadsReadFailure(collection, snapshot.error.cause) ? t('playlist.ytmUploadsReadFailed')
            : snapshot.error.kind === 'not-public' ? t('playlist.loadNotPublic') : t('playlist.loadFailed', { error: snapshot.error.message }))
        : isLoading
            ? t('playlist.loading')
            : view.isFilterActive ? t('home.gridSearchNoResults') : t('home.loadingLibrary');

    // 頂上讓出桌面版自繪標題欄的拖拽區（h-8，z-[9999] 蓋在整個視窗最上面），否則頁頭那一行（[← Back]、訂閱、改名）
    // 點不到；與 TUI 首頁的 pt-8 一致（網格的集合頁把按鈕放在 top-5 往下，按鈕中心同樣避開了這一條）。
    return (
        <div
            data-library-renderer="tui"
            data-ponder-page-scope="none"
            data-library-surface="collection"
            className="fixed inset-0 z-[110] flex flex-col overflow-hidden pt-8 font-mono"
            style={{ backgroundColor: 'var(--bg-color)', color: 'var(--text-primary)' }}
        >
            <LibraryTuiHeader
                collection={collection}
                title={displayTitle}
                snapshot={snapshot}
                mutations={{
                    snapshot: mutationSnapshot,
                    showSubscribe: offers('subscribe'),
                    showRename: offers('rename'),
                    showDelete: offers('delete-collection'),
                    showDailyDate: offers('daily-date'),
                    onToggleSubscribe: () => void mutations?.toggleSubscribe(),
                    onRename: openRenamePrompt,
                    onDelete: openDeletePrompt,
                    onDailyDate: (date, afresh) => void mutations?.setDailyDate(date, { afresh }),
                }}
                query={query}
                scopeCount={view.contextTracks.length}
                reload={actions.capabilities.reload}
                accentColor={accentColor}
                // 狀態列的 [← Back] 是顯式的返回按鈕 = 完成（宿主清會話與佈局記錄）；Esc 走 onBack，離開但保留。
                onBack={onDone}
                onReload={actions.reload}
                onResumeSync={actions.resumeSync}
            />
            <div className={`grid shrink-0 ${LIBRARY_TUI_COLUMNS} gap-x-3 border-b border-current/10 px-4 py-1 text-[11px] uppercase tracking-wider opacity-45`}>
                <span />
                <span>{t('libraryTui.columnIndex')}</span>
                <span>{t('libraryTui.columnTitle')}</span>
                <span>{t('libraryTui.columnArtist')}</span>
                <span>{t('libraryTui.columnAlbum')}</span>
                <span>{t('libraryTui.columnTime')}</span>
                <span />
            </div>
            <div ref={listRegionRef} role="listbox" aria-label={displayTitle} className="relative min-h-0 flex-1">
                {isEmpty ? (
                    <div className="px-4 py-6 text-[13px] opacity-50" data-tui-empty>{emptyText}</div>
                ) : (
                    <List
                        listRef={listRef}
                        rowCount={focus.rowDisplayIndexes.length}
                        rowHeight={LIBRARY_TUI_ROW_HEIGHT}
                        rowComponent={LibraryTuiRow}
                        rowProps={rowProps}
                        overscanCount={6}
                        className="custom-scrollbar"
                        style={{ height: '100%', width: '100%' }}
                    />
                )}
            </div>
            {prompt && (
                <LibraryTuiPrompt
                    key={prompt.kind}
                    request={prompt}
                    pending={mutationSnapshot.sourceActionPending}
                    accentColor={accentColor}
                    onSubmit={value => void submitPrompt(value)}
                    onCancel={() => setPrompt(null)}
                />
            )}
            <footer className="shrink-0 border-t border-current/10 px-4 py-1.5 text-[11px] opacity-50">
                {t('libraryTui.hints', { mod: PRIMARY_MODIFIER_LABEL })}
                {canRemoveEntry && ` · ${t(isDailyRecommendations ? 'libraryTui.hintDislike' : 'libraryTui.hintRemove')}`}
                {(canOpenAlbum || canOpenArtist) && ` · ${t('libraryTui.hintOpenLinks')}`}
            </footer>
        </div>
    );
};

export default LibraryTuiView;
