import { create } from 'zustand';
import type {
    CollectionNavigationOrigin,
    CollectionNavigationSnapshot,
    GridViewCollectionDescriptor,
} from '../library/core/collection/collection.contract';
import { collectionKey } from '../library/core/collection/collectionIdentity';
import { resolveCollectionPush, type CollectionPushDecision } from '../library/core/collection/collectionNavigation';

// src/stores/useCollectionNavigationStore.ts
// 集合的導航棧（根集合從哪裡開啟、壓了幾層）。彈棧有兩條路：應用內返回（宿主先讓 suite 安排轉場，再走歷史後退）
// 與瀏覽器後退（popstate 直接恢復歷史裡的棧）。後者繞過宿主，所以彈棧在這裡有一個「將要彈棧」的通知
// （notifyCollectionPop）：歷史後退與沒有歷史記錄時的返回在改 store 之前呼叫它，宿主據此讓 suite 跑 beforeBack。
// 另有一個「顯式打開了集合」的通知（subscribeCollectionOpen）：openRoot 與 push 壓了新一層之後發，歷史恢復（restore）不發，
// 蓋在首頁上的東西（模組的首頁頁面）據此讓開。

export type { CollectionNavigationOrigin, CollectionNavigationSnapshot, CollectionPushDecision };

type CollectionNavigationState = {
    snapshot: CollectionNavigationSnapshot | null;
    openRoot: (collection: GridViewCollectionDescriptor, origin: CollectionNavigationOrigin) => CollectionNavigationSnapshot;
    /**
     * 進入一個集合（N1，規則在 core/collection/collectionNavigation 的 resolveCollectionPush）：只有 push 分支改 store；
     * back 分支（要進入的正好是上一層）不改 store，由導航層走應用內返回的路徑（見 hooks/useAppNavigation）；
     * noop 什麼都不做。
     */
    push: (collection: GridViewCollectionDescriptor) => CollectionPushDecision;
    restore: (snapshot: CollectionNavigationSnapshot | null) => void;
    clear: () => void;
};

export const useCollectionNavigationStore = create<CollectionNavigationState>((set, get) => ({
    snapshot: null,
    openRoot: (collection, origin) => {
        const snapshot = { origin, stack: [collection] };
        set({ snapshot });
        notifyCollectionOpen(snapshot);
        return snapshot;
    },
    push: (collection) => {
        // 已經在看的那一層不再壓一份副本。
        //
        // 詳情頁裡的卡片帶著「自己所屬的那個集合」的入口：專輯詳情的曲目卡片有專輯連結、
        // 歌手頁的曲目卡片有歌手鍊接。它們指的就是當前這一層，照舊壓棧的話每點一次就多一層
        // 一模一樣的檢視 —— 畫面看著沒變，返回卻要按好幾次才退得出去（瀏覽器歷史也一起被塞滿）。
        // 攔在這裡而不是各個呼叫點：所有 push 都經過這一處，漏一條分支就會重現。
        //
        // N1 起再摺疊緊鄰往返：要進入的正好是上一層（歌手 ↔ 專輯來回點）時當作一次返回，而不是再壓一層；
        // 這裡只給出決定（back），彈棧由導航層走應用內返回完成（有歷史就 history.back()，store 隨 popstate 恢復）。
        // 更早的層照常壓棧，棧裡可以有重複的集合（為什麼不無條件去環見 resolveCollectionPush 所在檔案的說明）。
        const decision = resolveCollectionPush(get().snapshot, collection);
        if (decision.kind === 'push') {
            set({ snapshot: decision.snapshot });
            notifyCollectionOpen(decision.snapshot);
        }
        return decision;
    },
    restore: (snapshot) => set({ snapshot }),
    clear: () => set({ snapshot: null }),
}));

export const getActiveGridViewCollection = (
    snapshot: CollectionNavigationSnapshot | null,
): GridViewCollectionDescriptor | null => snapshot?.stack[snapshot.stack.length - 1] || null;

/** 「顯式打開了集合」的監聽者：snapshot 是開啟之後的快照（store 此刻已經是它）。 */
export type CollectionOpenListener = (snapshot: CollectionNavigationSnapshot) => void;

const openListeners = new Set<CollectionOpenListener>();

/**
 * 訂閱「顯式打開了集合」：openRoot（開啟一個根集合：首頁、搜尋結果、播放頁面板……）與 push 真的壓了新一層之後通知。
 * 歷史恢復（restore：瀏覽器前進後退、應用內返回）、清空、push 的 back / noop 分支都不通知。返回登出函式。
 */
export const subscribeCollectionOpen = (listener: CollectionOpenListener): (() => void) => {
    openListeners.add(listener);
    return () => {
        openListeners.delete(listener);
    };
};

function notifyCollectionOpen(snapshot: CollectionNavigationSnapshot) {
    openListeners.forEach(listener => listener(snapshot));
}

/** 「將要彈棧」的監聽者：from 是彈棧前的快照（store 此刻仍是它），to 是彈完之後的（null 表示整個關掉）。 */
export type CollectionPopListener = (from: CollectionNavigationSnapshot, to: CollectionNavigationSnapshot | null) => void;

const popListeners = new Set<CollectionPopListener>();

/** 訂閱「將要彈棧」，返回登出函式。 */
export const subscribeCollectionPop = (listener: CollectionPopListener): (() => void) => {
    popListeners.add(listener);
    return () => {
        popListeners.delete(listener);
    };
};

/**
 * to 是不是 from 彈掉若干層之後的樣子：整個關掉，或者同一個根、更淺、而且每一層都是原來那一層。
 * 前進（壓棧）、換成別的集合、只換檢視（棧不變）都不算。
 */
export const isCollectionPop = (
    from: CollectionNavigationSnapshot | null,
    to: CollectionNavigationSnapshot | null,
): from is CollectionNavigationSnapshot => {
    if (!from || from.stack.length === 0) return false;
    if (!to) return true;
    return to.origin === from.origin
        && to.stack.length < from.stack.length
        && to.stack.every((collection, index) => collectionKey(collection) === collectionKey(from.stack[index]));
};

/**
 * 在 store 彈棧之前呼叫（歷史後退的 popstate、沒有歷史記錄時的應用內返回、探針的「瀏覽器後退」）：
 * 當前快照到 to 是一次彈棧時通知監聽者。監聽者在 store 還沒變的時候執行，介面也還是彈棧前的樣子。
 */
export const notifyCollectionPop = (to: CollectionNavigationSnapshot | null): void => {
    const from = useCollectionNavigationStore.getState().snapshot;
    if (!isCollectionPop(from, to)) return;
    popListeners.forEach(listener => listener(from, to));
};
