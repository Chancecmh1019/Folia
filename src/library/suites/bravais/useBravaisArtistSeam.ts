import { useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { IdCard, RefreshCw } from 'lucide-react';
import type { LibraryArtistSnapshot } from '../../core/artist/artist.contract';
import type { LibraryArtistActionId, LibraryArtistSurfaceProps } from '../../core/suite/suite.contract';
import type { ArtistView } from '../../core/artist/useArtistView';
import { projectArtistStatus, resolveArtistWallPeriod } from './bravaisArtistModel';
import { quickPriority } from './bravaisSeamQuickCells';
import type { BravaisLayerEntries, BravaisLayerWall, BravaisSeamArtist, BravaisSeamCollection, BravaisSeamFilter, BravaisSeamMenuItem } from './bravaisSeamModels';
import type { useBravaisMutationNotice } from './useBravaisMutationNotice';

// src/library/suites/bravais/useBravaisArtistSeam.ts
// 歌手頁在縫與牆上的投影（設計稿 §10.4 / §10.6）：縫裡的「關於藝術家」（頭像、名字、別名、簡介、統計附註）、過濾輸入位（只篩專輯名）、
// 專輯分頁進度 / 續頁、狀態行（載入、錯誤 + 重試、空、過濾無結果）、「⋯ 更多」（重新拉取、編輯本地歌手實體）與縫底的
// 提示；牆的內容規則（專輯分頁期間的迴圈週期、有限拼貼的規劃條目數、過濾身份、首屏呼吸）；列表面板。
// 縫裡的集合塊（BravaisSeamCollection）與集合頁同一套元件，所以這裡產出同一個形狀。入口只在「宣告 ∩ 能力」時出現。
// 回撥一律經 latest ref 讀最新的檢視與動作，層描述只在顯示的東西變了時換身份。

type Notice = ReturnType<typeof useBravaisMutationNotice>;

export type BravaisArtistSeamInput = {
    collection: LibraryArtistSurfaceProps['collection'];
    snapshot: LibraryArtistSnapshot | null;
    view: ArtistView;
    /** 牆上實際顯示的專輯數（按提交了的過濾詞）。 */
    shownAlbumCount: number;
    /** 會話裡的過濾詞與牆用的過濾詞（防抖、組詞按住之後）。 */
    query: string;
    committedQuery: string;
    setQuery: (query: string) => void;
    notice: Notice;
};

export const useBravaisArtistSeam = (input: BravaisArtistSeamInput) => {
    const { t } = useTranslation();
    const latest = useRef(input);
    latest.current = input;
    const { collection, snapshot, view, notice } = input;
    const { offers, capabilities } = view;
    const declares = (action: LibraryArtistActionId) => offers(action);
    const detail = snapshot?.status === 'ready' ? snapshot.detail : null;
    const albumTotal = typeof detail?.albumCount === 'number' && detail.albumCount > 0 ? detail.albumCount : undefined;
    const albumSync = snapshot?.albumSync ?? { state: 'none' as const };
    const isFilterActive = input.committedQuery.trim().length > 0;
    const topSongCount = snapshot?.topSongs.length ?? 0;
    const albumCount = snapshot?.albums.length ?? 0;

    // 狀態行與專輯分頁（錯誤與空分開；分頁失敗時整行是「續頁」）。
    const projection = projectArtistStatus(
        { snapshot, albumTotal, shownAlbumCount: input.shownAlbumCount, isFilterActive },
        {
            loading: t('playlist.loading'),
            loadFailed: error => t('playlist.loadFailed', {
                error: error === 'source-unavailable' ? t('search.sourceNavidrome') : (collection.name || ''),
            }),
            empty: t('home.loadingLibrary'),
            noMatch: t('libraryBravaisArtist.noMatchingAlbums'),
            retry: t('ui.retry'),
            clearFilter: t('libraryBravaisCollection.clearFilter'),
            albumsSyncing: (loaded, total) => (total
                ? t('libraryBravaisArtist.albumsSyncing', { loaded, total })
                : t('libraryBravaisArtist.albumsSyncingOpen', { loaded })),
            albumsInterrupted: loaded => t('libraryBravaisArtist.albumsInterrupted', { loaded }),
        },
        {
            reload: capabilities.reload.supported && declares('reload') ? () => latest.current.view.actions.reload() : undefined,
            retryAlbums: declares('resume-sync') ? () => latest.current.view.actions.retryAlbums() : undefined,
            clearFilter: () => latest.current.setQuery(''),
        },
    );
    const status = projection.status;
    const sync = projection.sync;

    // 「⋯ 更多」：重新拉取（線上 / Navidrome）、編輯本地歌手實體（宿主對話方塊）。方案 C：兩項都帶圖示與優先順序，動作格
    // 放得下時直接成一格（BravaisSeamCollectionMenu）。
    const reloadEnabled = capabilities.reload.enabled;
    const reloadPending = capabilities.reload.pending;
    const menu = useMemo<BravaisSeamMenuItem[]>(() => {
        const items: BravaisSeamMenuItem[] = [];
        if (declares('reload')) {
            items.push({ id: 'reload', icon: RefreshCw, priority: quickPriority('reload'), label: t('playlist.reload'), disabled: !reloadEnabled, busy: reloadPending, run: () => latest.current.view.actions.reload() });
        }
        if (declares('edit-entity')) {
            items.push({
                id: 'edit-entity',
                icon: IdCard,
                priority: quickPriority('edit-entity'),
                label: t('localMusic.entityInfo', { kind: t('localMusic.artistLabel') }),
                run: () => latest.current.view.actions.editEntity(),
            });
        }
        return items;
        // declares 每次渲染新建，按它背後的 offers 比較。
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [offers, reloadEnabled, reloadPending, t]);

    const matchLabel = t('libraryBravaisArtist.albumMatchCount', { matches: input.shownAlbumCount, total: albumCount });
    // 縫裡的過濾輸入位（只篩專輯名，core 約定；佔位文字照實說「過濾專輯」）。
    const filter = useMemo<BravaisSeamFilter | undefined>(() => (offers('filter') ? {
        query: input.query,
        placeholder: t('libraryBravaisArtist.filterPlaceholder'),
        matchLabel,
        clearLabel: t('libraryBravaisCollection.clearFilter'),
        setQuery: (query: string) => latest.current.setQuery(query),
    } : undefined), [input.query, matchLabel, offers, t]);

    const seamCollection = useMemo<BravaisSeamCollection>(() => ({
        sync,
        status,
        notice: notice.notice,
        menu,
        moreLabel: t('libraryBravaisCollection.more'),
        listLabel: t('libraryBravaisCollection.list'),
        form: null,
    // status / sync 是每次渲染新算的小物件：按它們的文案比較，免得層描述白換身份。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }), [menu, notice.notice, status?.tone, status?.text, sync?.state, sync?.label, t]);

    // 統計只有一行：「N 首歌 · M 張專輯」（詳情裡的總數；專輯數沒有就用上游總數或已載的條數）。熱門歌曲契約裡固定 10 首，
    // 不是資訊，不顯示。書脊與後設資料行用的也是它，完整資訊條裡它作為「關於藝術家」的附註，後設資料行不再重複。
    const detailTrackCount = typeof detail?.trackCount === 'number' && detail.trackCount > 0 ? detail.trackCount : 0;
    const statsAlbumCount = albumTotal ?? albumCount;
    const stats = [
        detailTrackCount > 0 ? t('libraryBravaisArtist.songCount', { count: detailTrackCount }) : '',
        statsAlbumCount > 0 || detailTrackCount === 0 ? t('libraryBravaisArtist.albumCount', { count: statsAlbumCount }) : '',
    ].filter(Boolean).join(' · ');

    // 縫裡的「關於藝術家」（ArtistGridView 的頭像、簡介、統計，加上別名）。
    const seamArtist = useMemo<BravaisSeamArtist | undefined>(() => {
        if (!detail) return undefined;
        const aliases = (detail.aliases ?? []).map(alias => alias.trim()).filter(Boolean);
        return {
            name: detail.name,
            coverUrl: detail.coverUrl || undefined,
            aliases: aliases.length > 0 ? t('libraryBravaisArtist.aliases', { names: aliases.join(' / ') }) : undefined,
            description: detail.description?.trim() || undefined,
            stats: stats || undefined,
        };
    }, [detail, stats, t]);

    // 牆的內容規則：專輯分頁期間的迴圈週期（新頁只翻新 slot）、有限拼貼的規劃條目數、過濾身份、首屏呼吸。
    const periodCount = resolveArtistWallPeriod({ topSongCount, albumCount, albumTotal, albumSync });
    const wall = useMemo<BravaisLayerWall>(() => ({
        periodCount,
        planCount: periodCount,
        filterKey: isFilterActive ? input.committedQuery : '',
        loading: projection.loading,
    }), [input.committedQuery, isFilterActive, periodCount, projection.loading]);

    // 列表面板（熱門歌曲與專輯按牆上的順序）；沒有條目動作（歌手頁的條目不進「⋯」）。
    const hasQuery = Boolean(input.query);
    const entries = useMemo<BravaisLayerEntries>(() => ({
        hasPanel: true,
        panelTitle: t('libraryBravaisArtist.panelTitle'),
        listCrumb: t('libraryBravaisCollection.listCrumb'),
        hasQuery,
        clearQuery: () => latest.current.setQuery(''),
        hasForm: false,
    }), [hasQuery, t]);

    // 後設資料行：統計那一行（過濾中是專輯的「匹配 / 總數」）。
    const meta = isFilterActive ? matchLabel : stats;

    return { seamCollection, seamArtist, filter, wall, entries, meta, isFilterActive };
};
