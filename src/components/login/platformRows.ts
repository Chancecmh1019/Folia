import type { OnlineProviderId, ProviderAccountSummary } from '../../types/onlineMusic';

// src/components/login/platformRows.ts
// 一個平臺作為一行時的規則，主頁的登入按鈕、切換器和登入視窗的那一列共用：它此刻是什麼狀態，
// 它們排成什麼順序，切換器上畫哪一個。都是純函式。

/** 一行（一個平臺）此刻的狀態。'off'：這個建置夠不著它（沒有配置），不能選。 */
export type RowStatus = 'signed-in' | 'ran-out' | 'signed-out' | 'accountless' | 'off' | 'checking';

export const rowStatus = (provider: ProviderAccountSummary): RowStatus => {
    if (!provider.availability.configured) return 'off';
    if (provider.requiresAccount === false) return 'accountless';
    if (provider.status === 'authenticated') return 'signed-in';
    if (provider.status === 'unknown' || provider.hydration === 'loading') return 'checking';
    return provider.error === 'auth-required' ? 'ran-out' : 'signed-out';
};

const RANK: Record<RowStatus, number> = { 'signed-in': 1, 'ran-out': 2, 'signed-out': 3, accountless: 3, off: 3, checking: 3 };

/**
 * 那一列的順序：正在用的（也就是上次用的）平臺在最前，然後是已登入的、登入失效的，其餘按註冊的順序。
 * 這個執行環境根本用不了的平臺（runtime-unavailable）不列出來。
 */
export const orderRows = (providers: readonly ProviderAccountSummary[], firstId: OnlineProviderId | null): ProviderAccountSummary[] => (
    providers
        .filter(provider => provider.availability.reason !== 'runtime-unavailable')
        .map((provider, index) => ({ provider, index, rank: provider.providerId === firstId ? 0 : RANK[rowStatus(provider)] }))
        .sort((a, b) => a.rank - b.rank || a.index - b.index)
        .map(entry => entry.provider)
);

/**
 * 切換器上畫的是哪個平臺：那一列裡第一個能選的，也就是正在用的那個；它用不了或者沒有配置時，是已登入的、
 * 登入失效的、別的能選的，按那一列的順序。一個能選的都沒有才畫不能選的第一個；一個都沒有列出來是 null。
 */
export const pillProvider = (providers: readonly ProviderAccountSummary[], activeProviderId: OnlineProviderId): ProviderAccountSummary | null => {
    const rows = orderRows(providers, activeProviderId);
    return rows.find(row => rowStatus(row) !== 'off') ?? rows[0] ?? null;
};

/** 切換器一次畫出來時知道的：畫的是哪個平臺，那裡有沒有人登入，這件事知不知道（啟動時還在問就是不知道）。 */
export type PillSeen = { shownId: OnlineProviderId | undefined; signedIn: boolean; known: boolean };

/**
 * 平臺的名字要不要在切換器旁邊展開一會兒：換了平臺，或者這個平臺剛登入上。第一次畫出來不算，退出登入不算，
 * 啟動時剛讀出記住的賬號（上一次還不知道）也不算。
 */
export const pillNameUnfolds = (before: PillSeen, now: PillSeen): boolean => (
    before.known && (before.shownId !== now.shownId || (!before.signedIn && now.signedIn))
);

/**
 * 切換器又畫了一次：它記下什麼，名字展不展開。它畫的這個平臺的頭像正從登入視窗飛過來的時候（`landing`），
 * 這一次不算看到：記著的還是之前的，等頭像落下再拿它和那時的比，名字到那時才展開。
 */
export const pillSeenNext = (before: PillSeen, now: PillSeen, landing: boolean): { seen: PillSeen; unfolds: boolean } => (
    landing ? { seen: before, unfolds: false } : { seen: now, unfolds: pillNameUnfolds(before, now) }
);
