import React from 'react';
import { useTranslation } from 'react-i18next';
import type { LibraryCollectionDescriptor } from '../../core/collection/collection.contract';
import type { LibraryArtistCapabilities, LibraryArtistSnapshot } from '../../core/artist/artist.contract';

// src/library/suites/tui/LibraryTuiArtistHeader.tsx
// TUI 歌手頁的狀態列：返回、歌手名（與別名）、來源、熱門歌曲與專輯數、載入狀態（載入中 / 專輯分頁中 / 分頁失敗可續 /
// 載入失敗可重試）、重新載入、「加入熱門歌曲」、編輯本地歌手，可展開的簡介，以及當前篩選。按鈕只在 suite 聲明瞭、
// 且 core 說這個歌手支援時出現（呼叫方傳 offers）；文案沿用網格歌手頁與集合頁已有的條目，兩套 UI 對同一狀態說同一句話。

type LibraryTuiArtistHeaderProps = {
    collection: LibraryCollectionDescriptor;
    snapshot: LibraryArtistSnapshot | null;
    capabilities: LibraryArtistCapabilities;
    offers: (action: keyof LibraryArtistCapabilities) => boolean;
    query: string;
    shownAlbumCount: number;
    isBioExpanded: boolean;
    accentColor: string;
    onToggleBio: () => void;
    onBack: () => void;
    onReload: () => void;
    onRetryAlbums: () => void;
    onEnqueueScope: () => void;
    onEditEntity: () => void;
};

const sourceLabel = (collection: LibraryCollectionDescriptor, t: (key: string, options?: Record<string, unknown>) => string) => {
    if (collection.source === 'online') return t('libraryTui.sourceOnline', { provider: collection.providerId });
    return collection.source === 'local' ? t('libraryTui.sourceLocal') : t('libraryTui.sourceNavidrome');
};

const LibraryTuiArtistHeader: React.FC<LibraryTuiArtistHeaderProps> = ({
    collection,
    snapshot,
    capabilities,
    offers,
    query,
    shownAlbumCount,
    isBioExpanded,
    accentColor,
    onToggleBio,
    onBack,
    onReload,
    onRetryAlbums,
    onEnqueueScope,
    onEditEntity,
}) => {
    const { t } = useTranslation();
    const detail = snapshot?.detail ?? null;
    const status = snapshot?.status ?? 'idle';
    const isLoading = status === 'idle' || status === 'loading';
    const albumSync = snapshot?.albumSync ?? { state: 'none' as const };
    // 被暫停的分頁（資源剛被複用、ensure 馬上會續上）按「還在載入」顯示。
    const albumsLoading = albumSync.state === 'syncing' || (albumSync.state === 'interrupted' && albumSync.reason === 'paused');
    const albumsFailed = albumSync.state === 'interrupted' && albumSync.reason === 'failed';
    const albumCount = snapshot?.albums.length ?? 0;
    const description = detail?.description?.trim() ?? '';
    const alias = detail?.aliases?.[0];

    return (
        <header className="shrink-0 border-b border-current/15 px-4 py-2 text-[13px]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <button type="button" onClick={onBack} className="opacity-70 hover:opacity-100" data-tui-back>
                    {`[← ${t('libraryTui.back')}]`}
                </button>
                <span className="font-bold" style={{ color: accentColor }} data-tui-title>{detail?.name || collection.name}</span>
                {alias && <span className="opacity-50">{alias}</span>}
                <span className="opacity-50">{`${t('navidrome.artists') || 'Artists'} · ${sourceLabel(collection, t)}`}</span>
                {detail && (
                    <span className="tabular-nums opacity-70" data-tui-artist-counts>
                        {t('libraryTui.artistCounts', { songs: snapshot?.topSongs.length ?? 0, albums: albumCount })}
                    </span>
                )}
                {isLoading && <span className="opacity-50" data-tui-status="loading">{t('playlist.loading')}</span>}
                {status === 'ready' && albumsLoading && (
                    <span className="opacity-70" data-tui-status="syncing">{t('libraryTui.artistAlbumsLoading')}</span>
                )}
                {status === 'error' && (
                    <button type="button" data-tui-retry="reload" onClick={onReload} className="underline decoration-dotted">
                        {`[${t('ui.retry')}]`}
                    </button>
                )}
                {status === 'ready' && albumsFailed && offers('resume-sync') && (
                    <button
                        type="button"
                        data-tui-retry="albums"
                        onClick={onRetryAlbums}
                        className="underline decoration-dotted"
                    >
                        {`${t('libraryTui.artistAlbumsInterrupted')} · [${t('ui.retry')}]`}
                    </button>
                )}
                {status !== 'error' && offers('reload') && (
                    <button
                        type="button"
                        data-tui-action="reload"
                        onClick={onReload}
                        disabled={!capabilities.reload.enabled}
                        className="opacity-70 hover:opacity-100 disabled:opacity-30"
                    >
                        {`[${t('playlist.reload')}]`}
                    </button>
                )}
                {offers('enqueue-scope') && (
                    <button
                        type="button"
                        data-tui-action="enqueue-top-songs"
                        onClick={onEnqueueScope}
                        disabled={!capabilities['enqueue-scope'].enabled}
                        className="opacity-70 hover:opacity-100 disabled:opacity-30"
                    >
                        {`[${t('artistGrid.addTopSongsToQueue')}]`}
                    </button>
                )}
                {offers('edit-entity') && (
                    <button
                        type="button"
                        data-tui-action="edit-entity"
                        onClick={onEditEntity}
                        className="opacity-70 hover:opacity-100"
                    >
                        {`[${t('libraryTui.artistEdit')}]`}
                    </button>
                )}
            </div>
            {description && (
                <div className="mt-1 flex items-start gap-2 opacity-70" data-tui-bio={isBioExpanded ? 'expanded' : 'collapsed'}>
                    <p className={isBioExpanded
                        ? 'max-h-40 min-w-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words custom-scrollbar'
                        : 'min-w-0 flex-1 truncate'}
                    >
                        {isBioExpanded ? description : description.replace(/\s+/g, ' ')}
                    </p>
                    <button type="button" onClick={onToggleBio} className="shrink-0 opacity-70 hover:opacity-100" data-tui-bio-toggle>
                        {`[${t(isBioExpanded ? 'libraryTui.bioLess' : 'libraryTui.bioMore')}]`}
                    </button>
                </div>
            )}
            <div className="mt-1 flex items-center gap-3 opacity-70">
                <span data-tui-filter>{query ? t('libraryTui.filter', { query }) : t('libraryTui.filterHint')}</span>
                {query && (
                    <span className="tabular-nums opacity-70">{t('libraryTui.homeShown', { shown: shownAlbumCount, total: albumCount })}</span>
                )}
            </div>
        </header>
    );
};

export default LibraryTuiArtistHeader;
