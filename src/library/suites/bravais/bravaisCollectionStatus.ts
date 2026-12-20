import type { CollectionLoadError, CollectionLoadStatus, CollectionSyncState } from '../../core/shared/resource.contract';
import type { LibraryMutationResult } from '../../core/collection/mutations/mutations.contract';
import type { CollectionSyncCounts } from '../../core/collection/collectionProgress';
import type { BravaisSeamStatus, BravaisSeamSync } from './bravaisSeamModels';

// src/library/suites/bravais/bravaisCollectionStatus.ts
// 集合層的狀態投影（設計稿 §10.6），純規則：載入中、後臺補頁、補頁中斷（續傳）、錯誤（重試）、空、過濾無結果——
// 錯誤與「本來就空」分開（文案、圖示、動作都不同）；動作結果的判別式翻成縫底狀態行的提示（busy 不提示）。
// 文案由呼叫方注入（surface 用 i18n），這裡只決定「哪一種」。另有補頁期間無限拼貼的迴圈週期（B6 遺留的整面翻牌）。

export type CollectionStatusInput = {
    /** 資源快照的狀態；還沒有快照時為 null（當作載入中）。 */
    status: CollectionLoadStatus | null;
    error: CollectionLoadError | null;
    sync: CollectionSyncState;
    /** 資源裡已取得的曲目數、上游總數（拿不到時 undefined）。 */
    loadedCount: number;
    totalCount: number | undefined;
    /** 層上的條目數（全量）、過濾命中數、過濾是否生效。 */
    itemCount: number;
    matchCount: number;
    isFilterActive: boolean;
};

export type CollectionStatusLabels = {
    loading: string;
    notPublic: string;
    loadFailed: (message: string) => string;
    empty: string;
    noMatch: string;
    retry: string;
    clearFilter: string;
    syncProgress: (counts: CollectionSyncCounts | null) => string;
    syncInterrupted: (counts: CollectionSyncCounts | null) => string;
    syncFailedHint: (message: string) => string;
};

export type CollectionStatusHandlers = {
    reload?: () => void;
    clearFilter: () => void;
    resumeSync: () => void;
};

export type CollectionStatusProjection = {
    status?: BravaisSeamStatus;
    sync?: BravaisSeamSync;
    /** 首屏載入中（空畫框輕微呼吸）；錯誤不呼吸。 */
    loading: boolean;
};

const isLoadingStatus = (status: CollectionLoadStatus | null) => status === null || status === 'idle' || status === 'loading';

export const projectCollectionStatus = (
    input: CollectionStatusInput,
    labels: CollectionStatusLabels,
    handlers: CollectionStatusHandlers,
    counts: CollectionSyncCounts | null,
): CollectionStatusProjection => {
    const loading = isLoadingStatus(input.status) && input.itemCount === 0 && !input.error;
    let status: BravaisSeamStatus | undefined;
    if (input.error && !input.isFilterActive) {
        status = {
            tone: 'error',
            text: input.error.kind === 'not-public' ? labels.notPublic : labels.loadFailed(input.error.message),
            action: handlers.reload ? { id: 'retry', label: labels.retry, run: handlers.reload } : undefined,
        };
    } else if (loading) {
        status = { tone: 'loading', text: labels.loading };
    } else if (input.isFilterActive && input.matchCount === 0) {
        status = { tone: 'no-match', text: labels.noMatch, action: { id: 'clear-filter', label: labels.clearFilter, run: handlers.clearFilter } };
    } else if (input.itemCount === 0 && !isLoadingStatus(input.status)) {
        status = { tone: 'empty', text: labels.empty };
    }

    let sync: BravaisSeamSync | undefined;
    if (input.sync.status === 'syncing') {
        sync = { state: 'syncing', label: labels.syncProgress(counts) };
    } else if (input.sync.status === 'interrupted') {
        sync = {
            state: 'interrupted',
            label: labels.syncInterrupted(counts),
            title: labels.syncFailedHint(input.sync.message),
            onResume: handlers.resumeSync,
        };
    }
    return { status, sync, loading };
};

/**
 * 後臺補頁期間無限拼貼的迴圈週期（B6 遺留：週期跟著條目數變，每來一頁屏內大部分 slot 換內容、整面翻一次）。
 * 補頁進行中或中斷時按上游總數算週期：已取得的條目位置不變，還沒到的位置是牆面，新頁只讓這些 slot 翻牌；
 * 補頁結束後回到條目數（上游總數與實際條目數不同時——去重、不可播放被跳過——在結束那一刻整面對齊一次）。
 */
export const resolveWallPeriodCount = ({
    itemCount,
    totalCount,
    sync,
}: {
    itemCount: number;
    totalCount: number | undefined;
    sync: CollectionSyncState;
}): number => {
    if (sync.status === 'none' || typeof totalCount !== 'number' || !Number.isFinite(totalCount)) return itemCount;
    return Math.max(itemCount, Math.floor(totalCount));
};

export type MutationNoticeLabels = {
    limitReached: string;
    dislikeFailed: string;
    failed: string;
    stale: string;
    unsupported: string;
};

/**
 * 動作結果 → 縫底狀態行的提示（設計稿 §10.6）：ok 與 busy 不提示；每日推薦的「不喜歡」失敗與次數用完用網格同一句話；
 * 其餘失敗帶上控制器給的原因。
 */
export const describeMutationResult = (
    result: LibraryMutationResult,
    labels: MutationNoticeLabels,
    { isDailyRemoval = false }: { isDailyRemoval?: boolean } = {},
): { text: string; tone: 'info' | 'error' } | null => {
    if (result.ok || result.reason === 'busy') return null;
    switch (result.reason) {
        case 'limit-reached': return { text: labels.limitReached, tone: 'info' };
        case 'stale': return { text: labels.stale, tone: 'info' };
        case 'unsupported': return { text: labels.unsupported, tone: 'info' };
        default:
            if (isDailyRemoval) return { text: labels.dislikeFailed, tone: 'error' };
            return { text: result.message ? `${labels.failed} · ${result.message}` : labels.failed, tone: 'error' };
    }
};
