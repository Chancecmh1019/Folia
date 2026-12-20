import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    getActiveGridViewCollection,
    isCollectionPop,
    notifyCollectionPop,
    subscribeCollectionOpen,
    subscribeCollectionPop,
    useCollectionNavigationStore,
} from '@/stores/useCollectionNavigationStore';
import type { GridViewCollectionDescriptor } from '@/library/core/collection/collection.contract';

// test/unit/stores/collectionNavigationStore.test.ts
// 導航棧「不許壓一份當前層的副本」這條規則：詳情頁裡的卡片帶著自己所屬集合的入口
// （專輯詳情的曲目卡片有專輯連結、歌手頁有歌手鍊接），照舊壓棧的話每點一次多一層，
// 畫面沒變但返回要按好幾次才退得出去。N1 起再摺疊緊鄰往返：要進入的正好是上一層時當作一次返回（store 不動，
// 交給導航層走應用內返回）；更早的層照常壓棧。

const album = (id: string | number): GridViewCollectionDescriptor => ({
    source: 'online',
    providerId: 'netease',
    id,
    name: `Album ${id}`,
    type: 'album',
} as unknown as GridViewCollectionDescriptor);

const artist = (id: string | number): GridViewCollectionDescriptor => ({
    source: 'online',
    providerId: 'netease',
    id,
    name: `Artist ${id}`,
    type: 'artist',
} as unknown as GridViewCollectionDescriptor);

describe('collection navigation store', () => {
    beforeEach(() => {
        useCollectionNavigationStore.setState({ snapshot: null });
    });

    it('pushes a different collection onto the stack', () => {
        useCollectionNavigationStore.getState().openRoot(album('a1'), 'home');
        const decision = useCollectionNavigationStore.getState().push(artist('ar1'));

        expect(decision.kind).toBe('push');
        const snapshot = useCollectionNavigationStore.getState().snapshot;
        expect(decision.kind === 'push' && decision.snapshot).toBe(snapshot);
        expect(snapshot?.stack).toHaveLength(2);
        expect(getActiveGridViewCollection(snapshot)?.type).toBe('artist');
    });

    // 迴歸點：專輯詳情裡點曲目卡片上的專輯連結 = 點自己。
    it('refuses to stack a copy of the collection already being viewed', () => {
        useCollectionNavigationStore.getState().openRoot(album('a1'), 'home');
        const pushed = useCollectionNavigationStore.getState().push(album('a1'));

        // noop 表示「什麼都沒發生」：呼叫方（useAppNavigation）據此不再寫一條瀏覽器歷史。
        expect(pushed).toEqual({ kind: 'noop' });
        expect(useCollectionNavigationStore.getState().snapshot?.stack).toHaveLength(1);
    });

    it('compares ids as strings, because one path may carry a number and another a string', () => {
        useCollectionNavigationStore.getState().openRoot(album(42), 'home');
        expect(useCollectionNavigationStore.getState().push(album('42')).kind).toBe('noop');
    });

    it('still pushes a different type or a different source that happens to share the id', () => {
        useCollectionNavigationStore.getState().openRoot(album('shared'), 'home');

        expect(useCollectionNavigationStore.getState().push(artist('shared')).kind).toBe('push');
        expect(useCollectionNavigationStore.getState().snapshot?.stack).toHaveLength(2);
        useCollectionNavigationStore.getState().push({
            source: 'local',
            id: 'shared',
            name: 'Local',
            type: 'album',
        } as unknown as GridViewCollectionDescriptor);
        expect(useCollectionNavigationStore.getState().snapshot?.stack).toHaveLength(3);
    });

    // 兩個 provider 下的歌單 id 可以相同；身份不帶 provider 時，後一個會被當成「已經在看的那一層」。
    it('treats the same type and id from another provider as a different collection', () => {
        useCollectionNavigationStore.getState().openRoot(album('same'), 'home');
        const fromOtherProvider = { ...album('same'), providerId: 'kugou' } as GridViewCollectionDescriptor;

        expect(useCollectionNavigationStore.getState().push(fromOtherProvider).kind).toBe('push');
        expect(useCollectionNavigationStore.getState().snapshot?.stack).toHaveLength(2);
        expect(useCollectionNavigationStore.getState().push({ ...fromOtherProvider }).kind).toBe('noop');
    });

    // N1（摺疊緊鄰往返）：要進入的正好是上一層時是一次返回。store 只給出決定、自己不動：
    // 彈棧由導航層走應用內返回完成（有歷史就 history.back()），store 隨 popstate 恢復。
    it('decides to go back when the collection is the layer right below the top, without touching the store', () => {
        useCollectionNavigationStore.getState().openRoot(album('a1'), 'home');
        useCollectionNavigationStore.getState().push(artist('ar1'));
        useCollectionNavigationStore.getState().push(album('a2'));
        const before = useCollectionNavigationStore.getState().snapshot;

        const decision = useCollectionNavigationStore.getState().push(artist('ar1'));

        expect(decision).toEqual({ kind: 'back', to: { origin: 'home', stack: [album('a1'), artist('ar1')] } });
        expect(useCollectionNavigationStore.getState().snapshot).toBe(before);
    });

    // 有意只摺疊緊鄰往返：跳到棧裡更早訪問過的集合仍然算一次正常導航，退回那一層會連帶丟掉中間層級。
    it('still pushes a collection that sits deeper in the stack', () => {
        useCollectionNavigationStore.getState().openRoot(album('a1'), 'home');
        useCollectionNavigationStore.getState().push(artist('ar1'));
        useCollectionNavigationStore.getState().push(album('a2'));

        expect(useCollectionNavigationStore.getState().push(album('a1')).kind).toBe('push');
        expect(useCollectionNavigationStore.getState().snapshot?.stack).toHaveLength(4);
    });

    it('does nothing without an open root', () => {
        expect(useCollectionNavigationStore.getState().push(album('a1')).kind).toBe('noop');
        expect(useCollectionNavigationStore.getState().snapshot).toBeNull();
    });
});

// P4.5：彈棧通知。瀏覽器後退（popstate）直接恢復歷史裡的棧、不經過集合宿主；宿主靠這個通知在 store 變化之前
// 讓 suite 跑 beforeBack。只有真正的彈棧才通知：壓棧、換成別的集合、只換檢視都不算。
describe('collection pop notification', () => {
    beforeEach(() => {
        useCollectionNavigationStore.setState({ snapshot: null });
    });

    it('recognises a pop: closing, or the same root with fewer of the same layers', () => {
        const from = { origin: 'home' as const, stack: [album(1), artist(2)] };
        expect(isCollectionPop(from, null)).toBe(true);
        expect(isCollectionPop(from, { origin: 'home', stack: [album(1)] })).toBe(true);
        expect(isCollectionPop(from, { origin: 'home', stack: [album(1), artist(2), album(3)] })).toBe(false);
        expect(isCollectionPop(from, { origin: 'home', stack: [album(9)] })).toBe(false);
        expect(isCollectionPop(from, { origin: 'search', stack: [album(1)] })).toBe(false);
        expect(isCollectionPop(from, from)).toBe(false);
        expect(isCollectionPop(null, null)).toBe(false);
    });

    it('notifies with the snapshot before the store changes, and only for pops', () => {
        const store = useCollectionNavigationStore.getState();
        store.openRoot(album(1), 'home');
        store.push(artist(2));
        const before = useCollectionNavigationStore.getState().snapshot!;
        const seen = vi.fn((from: unknown) => {
            // 監聽者執行時 store 還是彈棧前的樣子。
            expect(useCollectionNavigationStore.getState().snapshot).toBe(from);
        });
        const unsubscribe = subscribeCollectionPop(seen);

        notifyCollectionPop({ ...before, stack: [...before.stack, album(3)] });
        expect(seen).not.toHaveBeenCalled();
        const next = { ...before, stack: [album(1)] };
        notifyCollectionPop(next);
        expect(seen).toHaveBeenCalledTimes(1);
        expect(seen).toHaveBeenCalledWith(before, next);

        unsubscribe();
        notifyCollectionPop(null);
        expect(seen).toHaveBeenCalledTimes(1);
    });
});

// 「顯式打開了集合」：openRoot 與真的壓了新一層的 push 通知，store 已經是新快照；歷史恢復、清空、noop / back 不通知。
// 蓋在首頁上的模組首頁頁面據此讓開（components/app/home/foliumHomePageDismissal）。
describe('collection open notification', () => {
    beforeEach(() => {
        useCollectionNavigationStore.setState({ snapshot: null });
    });

    it('notifies after openRoot and an actual push, and not for restores, clears, noops or backs', () => {
        const seen = vi.fn((snapshot: unknown) => {
            expect(useCollectionNavigationStore.getState().snapshot).toBe(snapshot);
        });
        const unsubscribe = subscribeCollectionOpen(seen);
        const store = useCollectionNavigationStore.getState();

        const root = store.openRoot(album(1), 'player');
        expect(seen).toHaveBeenCalledTimes(1);
        expect(seen).toHaveBeenLastCalledWith(root);
        const pushed = store.push(artist(2));
        expect(seen).toHaveBeenCalledTimes(2);
        expect(seen).toHaveBeenLastCalledWith(pushed.kind === 'push' ? pushed.snapshot : null);

        expect(store.push(artist(2)).kind).toBe('noop');
        expect(store.push(album(1)).kind).toBe('back');
        store.restore({ origin: 'home', stack: [album(1), artist(2), album(3)] });
        store.restore(null);
        store.clear();
        expect(seen).toHaveBeenCalledTimes(2);

        unsubscribe();
        store.openRoot(album(4), 'search');
        expect(seen).toHaveBeenCalledTimes(2);
    });
});
