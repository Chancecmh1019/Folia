import { searchFailureLabel } from '@/utils/searchFailureLabel';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import type { Theme, UnifiedSong } from '../../../types';
import type { MediaId } from '../../../types/onlineMusic';
import {
    getSearchKinds,
    type SearchCollectionResult,
    type SearchKind,
    type SearchSource,
    useSearchNavigationStore,
} from '../../../stores/useSearchNavigationStore';
import SearchResultsList from './SearchResultsList';
import SearchComposition from './SearchComposition';
import SearchTabs, { useSearchSourceLabel } from './SearchTabs';
import { useCollectionNavigationStore } from '../../../stores/useCollectionNavigationStore';
import { shouldShowSearchNoResults, useSearchSources, type SearchSourceNotice } from './searchSources';
import { collectToScratchpad } from '../../../stores/useScratchpadStore';
import { canOpenPlaylistPickerFor, openAddSongsToPlaylist } from '../../../stores/useAddToPlaylistStore';
import { getHearthisPlayer, type HearthisPlayer } from '../../../services/onlineMusic/hearthisEmbed';
import { getCommonsRecording } from '../../../services/onlineMusic/commonsPlayback';
import type { CommonsRecording } from '../../../services/onlineMusic/web/commonsRecordings';
import CommonsRecordingDialog from './CommonsRecordingDialog';
import ThemedDialog from '../../shared/ThemedDialog';
import './search.css';

// src/components/app/search/SearchWorkspace.tsx
// 搜尋頁：搜尋框、來源（當前線上平臺、已登入與無需登入的線上平臺、有歌時的本地、配好了的 Navidrome，見 searchSources）、
// 種類（單曲 / 專輯 / 歌單，線上平臺搜得到幾種就有幾種），結果是一張列表；底下壓著一幅隨種類換站位、換來源時整幅
// 轉一下的至上主義構圖（SearchComposition）。選著的來源不再可用時回落到當前平臺。
// 單曲行尾懸停出現的「加入速記簿」「收藏到歌單」直接交給速記簿與應用的歌單選擇器（與資料庫卡片上的同一對），
// 速記簿裡這一組的出處是「搜尋「詞」」。

const WEB_NOTICE_KEYS: Record<SearchSourceNotice, string> = {
    'backend-missing': 'search.webBackendMissing',
    'runtime-unavailable': 'search.webRuntimeUnavailable',
    'sign-in-required': 'search.webSignInRequired',
    'playback-sign-in-required': 'search.webPlaybackSignInRequired',
    'playback-backend-missing': 'search.webPlaybackBackendMissing',
};

type SearchWorkspaceProps = {
    theme: Theme;
    isDaylight: boolean;
    onClose: () => void;
    onSubmitSearch: (source?: SearchSource, kind?: SearchKind) => void;
    onLoadMore: () => void;
    onPlayTrack: (track: UnifiedSong) => void;
    onPauseBeforeProviderPlayer?: () => void;
    onAddTrackToQueue: (track: UnifiedSong) => void;
    onOpenArtist: (track: UnifiedSong, artistName: string, artistId?: MediaId, entityId?: string) => void;
    onOpenAlbum: (track: UnifiedSong, albumName: string, albumId?: MediaId, entityId?: string) => void;
    /** 開啟搜到的一張專輯或一個歌單。 */
    onOpenCollection: (collection: SearchCollectionResult) => void;
    /**
     * 渲染前把結果重新套上當前的展示資料（本地曲目的歌手 / 專輯實體）。store 裡的結果是提交那一刻的快照，
     * 本地曲庫的實體目錄在匯入後要晚一拍才載入完，那之前搜到的行沒有專輯、歌手鍊接是灰的；
     * 不在這裡按當前目錄重算，它們會一直停在那個狀態，直到重新搜尋。
     */
    resolveTrackDisplay?: (track: UnifiedSong) => UnifiedSong;
    /** 本地曲庫裡有沒有歌：沒有就不列「本地」這個來源。 */
    hasLocalSongs: boolean;
};

const PLACEHOLDER_KEYS: Record<SearchKind, string> = {
    song: 'search.placeholder',
    album: 'search.placeholderAlbum',
    playlist: 'search.placeholderPlaylist',
};

const SearchWorkspace: React.FC<SearchWorkspaceProps> = ({
    theme,
    isDaylight,
    onClose,
    onSubmitSearch,
    onLoadMore,
    onPlayTrack,
    onPauseBeforeProviderPlayer,
    onAddTrackToQueue,
    onOpenArtist,
    onOpenAlbum,
    onOpenCollection,
    resolveTrackDisplay,
    hasLocalSongs,
}) => {
    const { t } = useTranslation();
    const {
        searchQuery,
        submittedQuery,
        searchSourceTab,
        searchKind,
        searchResults,
        collectionResults,
        resultTotal,
        isSearchOpen,
        isSearching,
        isLoadingMore,
        searchError,
        hasMore,
        scrollTop,
        setSearchQuery,
        setSearchScrollTop,
    } = useSearchNavigationStore(useShallow(state => ({
        searchQuery: state.searchQuery,
        submittedQuery: state.submittedQuery,
        searchSourceTab: state.searchSourceTab,
        searchKind: state.searchKind,
        searchResults: state.searchResults,
        collectionResults: state.collectionResults,
        resultTotal: state.resultTotal,
        isSearchOpen: state.isSearchOpen,
        isSearching: state.isSearching,
        isLoadingMore: state.isLoadingMore,
        searchError: state.searchError,
        hasMore: state.hasMore,
        scrollTop: state.scrollTop,
        setSearchQuery: state.setSearchQuery,
        setSearchScrollTop: state.setSearchScrollTop,
    })));
    const [commonsPlayer, setCommonsPlayer] = useState<CommonsRecording | null>(null);
    useEffect(() => {
        if (!isSearchOpen || searchSourceTab !== 'wikimedia-commons') setCommonsPlayer(null);
    }, [isSearchOpen, searchSourceTab]);
    const [providerPlayer, setProviderPlayer] = useState<(HearthisPlayer & { title: string }) | null>(null);
    useEffect(() => {
        if (!isSearchOpen || searchSourceTab !== 'hearthis') setProviderPlayer(null);
    }, [isSearchOpen, searchSourceTab]);
    const playSearchTrack = useCallback((track: UnifiedSong) => {
        const recording = getCommonsRecording(track);
        if (recording) {
            setCommonsPlayer(recording);
            return;
        }
        const provider = getHearthisPlayer(track);
        if (!provider) {
            onPlayTrack(track);
            return;
        }
        if (provider.iframeUrl) onPauseBeforeProviderPlayer?.();
        setProviderPlayer({ ...provider, title: track.name });
    }, [onPauseBeforeProviderPlayer, onPlayTrack]);
    const results = useMemo(() => {
        const raw = searchResults || [];
        return resolveTrackDisplay ? raw.map(resolveTrackDisplay) : raw;
    }, [resolveTrackDisplay, searchResults]);
    const collections = collectionResults || [];
    const isCollectionKind = searchKind !== 'song';
    const resultCount = isCollectionKind ? collections.length : results.length;
    const { sources, activeProviderId, runtime, sourceNotices } = useSearchSources(hasLocalSongs);
    const sourceNotice = sourceNotices.get(searchSourceTab);
    const sourceNoticeKey = sourceNotice && (runtime === 'desktop' && sourceNotice === 'backend-missing'
        ? 'search.desktopBackendMissing'
        : runtime === 'desktop' && sourceNotice === 'runtime-unavailable'
            ? 'search.desktopRuntimeUnavailable' : WEB_NOTICE_KEYS[sourceNotice]);
    const kinds = useMemo(() => getSearchKinds(searchSourceTab), [searchSourceTab]);
    const hasCollection = useCollectionNavigationStore(state => Boolean(state.snapshot?.stack.length));
    const getSourceLabel = useSearchSourceLabel();
    const collectTrack = useCallback((track: UnifiedSong) => {
        collectToScratchpad([track], submittedQuery.trim() ? { label: t('scratchpad.originSearch', { query: submittedQuery.trim() }) } : undefined);
    }, [submittedQuery, t]);
    const saveTrackToPlaylist = useCallback((track: UnifiedSong) => {
        if (canOpenPlaylistPickerFor(track)) openAddSongsToPlaylist([track]);
    }, []);
    const paperColor = isDaylight ? 'rgba(250,250,250,0.96)' : 'rgba(8,8,10,0.94)';
    const countLabel = resultTotal !== null && resultTotal >= resultCount
        ? String(resultTotal)
        : `${resultCount}${hasMore ? '+' : ''}`;

    // 選著的來源不再可用（退出了它的登入、mod 源關掉、本地曲庫清空）：回落到當前平臺，搜過詞的話在那裡再搜一遍。
    // 只在頁面開著時看：啟動時本地曲庫還沒讀完，那時的「沒有歌」不作數。
    useEffect(() => {
        if (!isSearchOpen) return;
        // The current platform, or the first source listed where the current one has no search.
        const fallback = sources.includes(activeProviderId) ? activeProviderId : (sources[0] ?? activeProviderId);
        const fellBack = useSearchNavigationStore.getState().keepSearchSourceWithin(sources, fallback);
        if (fellBack && submittedQuery.trim()) onSubmitSearch(fallback);
    }, [activeProviderId, isSearchOpen, onSubmitSearch, sources, submittedQuery]);

    useEffect(() => {
        if (!isSearchOpen || hasCollection || providerPlayer || commonsPlayer) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                onClose();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [commonsPlayer, hasCollection, isSearchOpen, onClose, providerPlayer]);

    return (
        <>
        {commonsPlayer && isSearchOpen && searchSourceTab === 'wikimedia-commons' && (
            <CommonsRecordingDialog key={commonsPlayer.id} recording={commonsPlayer} isDaylight={isDaylight}
                onClose={() => setCommonsPlayer(null)} onPlay={onPauseBeforeProviderPlayer} />
        )}
        {providerPlayer && isSearchOpen && searchSourceTab === 'hearthis' && (
            <ThemedDialog isOpen isDaylight={isDaylight} size="m" onClose={() => setProviderPlayer(null)}
                title={providerPlayer.title} description={t('search.hearthisPlayerNote')}>
                {providerPlayer.iframeUrl && (
                    <iframe key={providerPlayer.iframeUrl} src={providerPlayer.iframeUrl} title={t('search.openHearthisPlayer')}
                        sandbox="allow-scripts allow-same-origin" referrerPolicy="origin"
                        className="block h-[200px] w-full border-0" />
                )}
                <a href={providerPlayer.pageUrl} target="_blank" rel="noopener noreferrer"
                    className="mt-3 inline-block text-sm underline">{t('search.openHearthisPage')}</a>
            </ThemedDialog>
        )}
        <AnimatePresence>
            {isSearchOpen && (
                <motion.section
                    initial={{ opacity: 0, y: 28 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 28 }}
                    className={`search-workspace fixed inset-0 flex flex-col overflow-hidden px-4 py-5 sm:px-8 sm:py-7 ${
                        hasCollection ? 'z-[5]' : 'z-50'
                    }`}
                    style={{
                        color: theme.primaryColor,
                        backgroundColor: paperColor,
                        backdropFilter: 'blur(24px)',
                        '--search-ink': theme.primaryColor,
                        '--search-accent': theme.accentColor,
                        '--search-paper': isDaylight ? '#fafafa' : '#08080a',
                    } as React.CSSProperties}
                >
                    <SearchComposition
                        kind={searchKind}
                        query={submittedQuery}
                        source={searchSourceTab}
                        sourceIndex={sources.indexOf(searchSourceTab)}
                    />

                    <header className="mx-auto flex w-full max-w-5xl shrink-0 flex-col gap-5">
                        <div className="flex items-center gap-4">
                            <form
                                className="search-field flex-1"
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    onSubmitSearch();
                                }}
                            >
                                <span className={`search-field-mark ${isSearching ? 'is-busy' : ''}`} aria-hidden="true" />
                                <input
                                    value={searchQuery}
                                    onChange={event => setSearchQuery(event.target.value)}
                                    placeholder={t(PLACEHOLDER_KEYS[searchKind])}
                                    autoFocus
                                />
                            </form>
                            <button
                                type="button"
                                onClick={onClose}
                                className="search-close"
                                aria-label={t('ui.backToHome')}
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <SearchTabs
                            sources={sources}
                            source={searchSourceTab}
                            kinds={kinds}
                            kind={searchKind}
                            onSelectSource={source => onSubmitSearch(source)}
                            onSelectKind={kind => onSubmitSearch(searchSourceTab, kind)}
                        />

                        <div className="search-meta">
                            <span>{getSourceLabel(searchSourceTab)}</span>
                            {!isSearching && resultCount > 0 && (
                                <span>{t('search.resultCount', { n: countLabel })}</span>
                            )}
                        </div>
                        {sourceNoticeKey && (
                            <p data-testid={runtime === 'web' ? 'web-search-source-notice' : 'desktop-search-source-notice'} role="status"
                                className="text-xs leading-5 opacity-75">
                                {t(sourceNoticeKey)}
                            </p>
                        )}
                    </header>

                    <div className="search-plane mx-auto mt-3 min-h-0 w-full max-w-5xl flex-1">
                        {isSearching ? (
                            <div className="flex h-full items-center justify-center">
                                <div className="search-loader" role="status" aria-label={t('localMusic.searching')}>
                                    <i />
                                    <i />
                                    <i />
                                </div>
                            </div>
                        ) : searchError && resultCount === 0 ? (
                            <div className="flex h-full flex-col items-center justify-center gap-6 text-center">
                                <div className="search-void" aria-hidden="true" />
                                <p className="text-sm font-semibold opacity-70">{t(searchFailureLabel(searchError))}</p>
                                <button
                                    type="button"
                                    onClick={() => onSubmitSearch()}
                                    className="search-flat-button"
                                >
                                    {t('search.retry')}
                                </button>
                            </div>
                        ) : resultCount === 0 ? (
                            <div className="flex h-full flex-col items-center justify-center gap-6 text-center">
                                <div className="search-void" aria-hidden="true" />
                                {shouldShowSearchNoResults(sourceNotice) && (
                                    <p className="text-sm font-semibold opacity-60">{t('home.noResults')}</p>
                                )}
                            </div>
                        ) : (
                            <div className="flex h-full flex-col">
                                <div className="min-h-0 flex-1">
                                    <SearchResultsList
                                        tracks={isCollectionKind ? undefined : results}
                                        collections={isCollectionKind ? collections : undefined}
                                        revealKey={`${searchSourceTab}:${searchKind}:${submittedQuery}`}
                                        scrollTop={scrollTop}
                                        onScrollTopChange={setSearchScrollTop}
                                        onPlayTrack={playSearchTrack}
                                        onAddTrackToQueue={onAddTrackToQueue}
                                        onCollectTrack={collectTrack}
                                        canSaveTrackToPlaylist={canOpenPlaylistPickerFor}
                                        onSaveTrackToPlaylist={saveTrackToPlaylist}
                                        onOpenArtist={onOpenArtist}
                                        onOpenAlbum={onOpenAlbum}
                                        onOpenCollection={onOpenCollection}
                                        onReachEnd={hasMore && !isLoadingMore && !searchError ? onLoadMore : undefined}
                                    />
                                </div>
                                {/* 靠右放：底部正中是播放進度條，居中會被它壓住。滾到底也會自己載入下一頁，按鈕留作手動的那一下。 */}
                                {searchError ? (
                                    <div className="flex shrink-0 items-center justify-end gap-4 py-3 text-sm">
                                        <span className="opacity-60">{t(searchFailureLabel(searchError))}</span>
                                        <button
                                            type="button"
                                            disabled={isLoadingMore}
                                            onClick={onLoadMore}
                                            className="search-flat-button"
                                        >
                                            {t('search.retry')}
                                        </button>
                                    </div>
                                ) : hasMore && (
                                    <div className="flex shrink-0 justify-end py-3">
                                        <button
                                            type="button"
                                            disabled={isLoadingMore}
                                            onClick={onLoadMore}
                                            className="search-flat-button"
                                        >
                                            {isLoadingMore ? t('localMusic.searching') : t('home.loadMore')}
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </motion.section>
            )}
        </AnimatePresence>
        </>
    );
};

export default SearchWorkspace;
