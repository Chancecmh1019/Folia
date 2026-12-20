import type { AppView, LatticeSource } from '../stores/useAppViewStore';
import type { SearchKind, SearchReturnView, SearchSource } from '../stores/useSearchNavigationStore';
import type { CollectionNavigationSnapshot } from '../library/core/collection/collection.contract';
import {
    isSameCollectionPath,
    isSameCollectionVisit,
} from '../library/core/collection/collectionNavigation';

// src/hooks/navigationHistoryJournal.ts
// 應用歷史記錄的記憶體日誌（N1）：appHistoryIndex → 那條記錄的 NavigationHistoryState。瀏覽器不讓頁面讀別的歷史記錄，
// 而麵包屑跳層（popCollectionTo）要知道「退回那一層要後退幾步」（history.go(-k)），所以 useAppNavigation 每寫一條
// 記錄（push / replace）、每次 popstate、啟動時都同步一份到這裡。純邏輯、不碰 window，單測直接喂記錄。
// 摺疊緊鄰往返不用它：那是一次普通的應用內返回（history.back()）。
// 例外（合併進 bravais 時補）：當前層之上壓著 suite 自己的面板記錄時，摺疊往返要連它一起越過（findLayerBaseIndex），
// 否則 history.back() 只關掉面板、留在這一層。
//
// 日誌只信同一個頁面會話寫的記錄（appHistorySession）：重新整理之後，舊會話留下的記錄 index 會與新會話重疊，
// 落到那種記錄上（瀏覽器後退回到重新整理前）就清空日誌，之後找不到對應記錄的跳層走兜底。

export type NavigationHistoryState = {
    view: AppView;
    /** `kind`：搜的是單曲、專輯還是歌單；舊記錄沒有它。 */
    search?: { query: string; sourceTab: SearchSource; kind?: SearchKind; returnView?: SearchReturnView; } | null;
    collection?: CollectionNavigationSnapshot | null;
    /** Set on a 'lattice' entry that shows the explore page's entries; one without it shows the play queue. */
    latticeSource?: LatticeSource;
    appHistoryIndex: number;
    /** 寫這條記錄的頁面會話（每次載入頁面一個新值）；舊記錄沒有它。 */
    appHistorySession?: string;
};

/** 本次頁面載入的會話標記，寫進每一條應用歷史記錄。 */
export const APP_HISTORY_SESSION = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export type NavigationHistoryJournal = {
    /** 應用自己 pushState / replaceState 之後記下這一條；push 同時丟掉它之後的前進部分（瀏覽器也丟了）。 */
    record: (state: NavigationHistoryState, mode: 'push' | 'replace') => void;
    /**
     * 當前記錄換成了 state（popstate 落到它，或別處直接 pushState 之後我們第一次看到它）：同一會話的就記下，
     * 不是（重新整理前的舊記錄、沒有狀態）就清空日誌——它周圍的 index 已經對不上了。
     */
    observe: (state: unknown) => void;
    /** 清空，只留 state 這一條（啟動、無狀態記錄被替換時）。 */
    reset: (state: NavigationHistoryState) => void;
    get: (index: number) => NavigationHistoryState | undefined;
    /** 日誌的副本（下標即 appHistoryIndex，空位是沒見過的記錄）；給單測與除錯用。 */
    entries: () => Array<NavigationHistoryState | undefined>;
};

const isValidIndex = (index: unknown): index is number => (
    typeof index === 'number' && Number.isInteger(index) && index >= 0
);

/** 建立一份日誌；session 預設是本次頁面載入的會話（單測傳自己的）。 */
export const createNavigationHistoryJournal = (session: string = APP_HISTORY_SESSION): NavigationHistoryJournal => {
    let entries: Array<NavigationHistoryState | undefined> = [];
    const isOwn = (state: unknown): state is NavigationHistoryState => (
        Boolean(state)
        && typeof state === 'object'
        && (state as NavigationHistoryState).appHistorySession === session
        && isValidIndex((state as NavigationHistoryState).appHistoryIndex)
    );
    return {
        record: (state, mode) => {
            if (!isOwn(state)) {
                entries = [];
                return;
            }
            const index = state.appHistoryIndex;
            if (mode === 'push') entries.length = Math.min(entries.length, index);
            entries[index] = state;
        },
        observe: (state) => {
            if (!isOwn(state)) {
                entries = [];
                return;
            }
            entries[state.appHistoryIndex] = state;
        },
        reset: (state) => {
            entries = [];
            if (isOwn(state)) entries[state.appHistoryIndex] = state;
        },
        get: (index) => (isValidIndex(index) ? entries[index] : undefined),
        entries: () => Array.from({ length: entries.length }, (_, index) => entries[index]),
    };
};

/**
 * index 那條記錄所在「這一層」的第一條記錄：往回連著的、view 都是 home、集合棧與它逐層一致的記錄算同一層。
 * suite 在一層之上自己 pushState 的記錄（bravais 的列表面板：在當前記錄上加標記、appHistoryIndex + 1，棧不變）就是
 * 這種——退出這一層（摺疊往返）、跳到這一層（麵包屑）時都以第一條為準，不落在面板記錄上。播放頁等別的 view 的記錄、
 * 日誌空位都會打斷。index 那條不是 home 或不在日誌裡時原樣返回。
 */
export const findLayerBaseIndex = (
    journal: Pick<NavigationHistoryJournal, 'get'>,
    index: number,
): number => {
    const current = journal.get(index);
    if (!current || current.view !== 'home') return index;
    let base = index;
    for (let previous = journal.get(base - 1); previous; previous = journal.get(base - 1)) {
        if (previous.view !== 'home' || !isSameCollectionPath(previous.collection, current.collection)) break;
        base -= 1;
    }
    return base;
};

/**
 * 從 from（當前集合棧，日誌裡當前那條記錄必須正是它）退到 to 要後退幾步；找不到返回 null，呼叫方走兜底。
 *
 * 從當前記錄往回找，只在同一次集合瀏覽裡找（同 origin、同一個根；中間的播放頁記錄帶著同一份棧，也算），
 * 遇到日誌空位或別的瀏覽就停：
 * - to 是更淺的一層：最近一條「view 為 home、快照與 to 是同一個位置」的記錄（再往回越過同一層的面板記錄，見
 *   findLayerBaseIndex）；
 * - to 為 null（整個關掉）：根集合那條記錄的前一條，也就是從根返回時 history.back() 會落到的那條。
 */
export const findCollectionTraversal = (
    journal: Pick<NavigationHistoryJournal, 'get'>,
    currentIndex: number,
    from: CollectionNavigationSnapshot,
    to: CollectionNavigationSnapshot | null,
): number | null => {
    const current = journal.get(currentIndex);
    if (!current || !isSameCollectionPath(current.collection, from)) return null;
    const landing = to ?? { origin: from.origin, stack: from.stack.slice(0, 1) };
    for (let index = currentIndex; index >= 0; index -= 1) {
        const entry = journal.get(index);
        if (!entry || !isSameCollectionVisit(entry.collection, from)) return null;
        if (entry.view !== 'home' || !isSameCollectionPath(entry.collection, landing)) continue;
        if (to && index === currentIndex) return null;
        // 落在那一層的第一條記錄上（越過 suite 在它之上寫的面板記錄）。
        const base = findLayerBaseIndex(journal, index);
        if (to) return currentIndex - base;
        // 整個關掉：落到根之前那一條（它必須在日誌裡，否則不知道那裡是什麼）。
        return base > 0 && journal.get(base - 1) ? currentIndex - base + 1 : null;
    }
    return null;
};
