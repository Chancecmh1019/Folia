// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
    // jsdom 環境下 node 自帶的 localStorage 佔位沒有 getItem，i18n 初始化會直接拋。
    const entries = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
        value: {
            getItem: (key: string) => (entries.has(key) ? entries.get(key)! : null),
            setItem: (key: string, value: string) => { entries.set(key, String(value)); },
            removeItem: (key: string) => { entries.delete(key); },
            clear: () => { entries.clear(); },
            key: (index: number) => Array.from(entries.keys())[index] ?? null,
            get length() { return entries.size; },
        },
        configurable: true,
        writable: true,
    });
});

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useAppNavigation, type NavigationHistoryState } from '@/hooks/useAppNavigation';
import { subscribeCollectionPop, useCollectionNavigationStore } from '@/stores/useCollectionNavigationStore';
import { useAppViewStore } from '@/stores/useAppViewStore';
import type { GridViewCollectionDescriptor } from '@/library/core/collection/collection.contract';
import { collectionKey } from '@/library/core/collection/collectionIdentity';
import {
    closeBravaisPanel,
    openBravaisPanel,
    readPanelHistoryMarker,
    syncPanelWithHistory,
} from '@/library/suites/bravais/bravaisPanelHistory';
import { useBravaisUiStore } from '@/library/suites/bravais/bravaisUiStore';

// test/unit/library/bravais/bravaisPanelNavigation.test.ts
// bravais 列表面板的 history 記錄（suite 直接 pushState：當前記錄 + bravaisPanel 標記、appHistoryIndex + 1）與 N1 的
// 導航層（真實 useAppNavigation + jsdom history + 歷史日誌）共存：
// - 面板記錄沿用當前記錄的 appHistorySession，日誌認它是本會話的記錄；
// - 面板開著時點到上一層（摺疊往返）要連面板記錄一起退、落到上一層，彈棧通知一次（stage 的反向翻牌一次）；
// - 應用內返回仍先關面板（只退一步，棧不變，不算彈棧）；
// - 麵包屑跳層落在目標層的第一條記錄上，不落在它的面板記錄上。
// stage 的 popstate 監聽在這裡由 syncPanelWithHistory 代替（stage 裡就是它）。

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const online = (type: 'album' | 'artist' | 'playlist', id: string) => ({
    source: 'online',
    providerId: 'netease',
    id,
    name: `${type} ${id}`,
    type,
} as unknown as GridViewCollectionDescriptor);

const root = online('playlist', 'root');
const album = online('album', 'skyline');
const artist = online('artist', 'polaris');

let navigation: ReturnType<typeof useAppNavigation>;
const Harness = () => {
    navigation = useAppNavigation();
    return null;
};

let container: HTMLDivElement;
let reactRoot: Root;
let unsubscribe: () => void;
const pops = vi.fn();

const stackIds = () => useCollectionNavigationStore.getState().snapshot?.stack.map(collection => String(collection.id)) ?? [];
const historyState = () => window.history.state as NavigationHistoryState & { bravaisPanel?: string };
const historyIds = () => historyState().collection?.stack.map(collection => String(collection.id)) ?? [];
const panelFor = () => useBravaisUiStore.getState().panelFor;
/** history.back / go 的 popstate 是非同步的：等它落地。 */
const settle = () => act(async () => {
    for (let i = 0; i < 5; i += 1) await new Promise(resolve => setTimeout(resolve, 0));
});
const run = (fn: () => void) => act(() => { fn(); });

beforeEach(() => {
    localStorage.clear();
    useCollectionNavigationStore.setState({ snapshot: null });
    useAppViewStore.setState({ view: 'home' });
    useBravaisUiStore.setState({ panelFor: null });
    pops.mockReset();
    unsubscribe = subscribeCollectionPop(pops);
    // stage 的 popstate 監聽：面板開合跟著當前記錄上的標記走。
    window.addEventListener('popstate', syncPanelWithHistory);
    container = document.createElement('div');
    reactRoot = createRoot(container);
    act(() => reactRoot.render(React.createElement(Harness)));
});

afterEach(async () => {
    vi.restoreAllMocks();
    window.removeEventListener('popstate', syncPanelWithHistory);
    unsubscribe();
    act(() => reactRoot.unmount());
    await settle();
});

/** 首頁 → 歌單 → 專輯 → 歌手。 */
const openThreeLayers = () => {
    run(() => navigation.navigateToCollection(root, 'home'));
    run(() => navigation.pushCollection(album));
    run(() => navigation.pushCollection(artist));
};

describe('bravais list panel records under N1', () => {
    it('writes the panel record with the session marker and the next index', () => {
        openThreeLayers();
        const base = historyState();
        run(() => openBravaisPanel(collectionKey(artist)));
        expect(panelFor()).toBe(collectionKey(artist));
        expect(historyState()).toMatchObject({
            appHistoryIndex: base.appHistoryIndex + 1,
            appHistorySession: base.appHistorySession,
            bravaisPanel: collectionKey(artist),
        });
        expect(historyIds()).toEqual(['root', 'skyline', 'polaris']);
    });

    it('folding into the layer below with the panel open leaves the layer (panel record included), popping once', async () => {
        openThreeLayers();
        const albumIndex = historyState().appHistoryIndex - 1;
        run(() => openBravaisPanel(collectionKey(artist)));
        const go = vi.spyOn(window.history, 'go');

        run(() => navigation.pushCollection(album));
        expect(go).toHaveBeenCalledWith(-2);
        await settle();

        expect(stackIds()).toEqual(['root', 'skyline']);
        expect(historyState().appHistoryIndex).toBe(albumIndex);
        expect(readPanelHistoryMarker()).toBeNull();
        expect(panelFor()).toBeNull();
        // 一次彈棧通知（宿主 beforeBack 一次；bravais 的 stage 看到深度變淺，按返回翻一次）。
        expect(pops).toHaveBeenCalledTimes(1);
    });

    it('folding back onto a layer whose panel stayed open (push keeps it) lands where a back would: the panel reopens', async () => {
        run(() => navigation.navigateToCollection(root, 'home'));
        run(() => navigation.pushCollection(album));
        run(() => openBravaisPanel(collectionKey(album)));
        const panelIndex = historyState().appHistoryIndex;
        run(() => navigation.pushCollection(artist));
        expect(panelFor()).toBe(collectionKey(album));
        const back = vi.spyOn(window.history, 'back');

        run(() => navigation.pushCollection(album));
        expect(back).toHaveBeenCalledTimes(1);
        await settle();
        expect(stackIds()).toEqual(['root', 'skyline']);
        expect(historyState().appHistoryIndex).toBe(panelIndex);
        expect(panelFor()).toBe(collectionKey(album));
        expect(pops).toHaveBeenCalledTimes(1);
    });

    it('an in-app back still closes the panel first (one step, same stack)', async () => {
        openThreeLayers();
        run(() => openBravaisPanel(collectionKey(artist)));
        run(() => navigation.backCollection());
        await settle();
        expect(stackIds()).toEqual(['root', 'skyline', 'polaris']);
        expect(panelFor()).toBeNull();
        // 同一個棧：不算彈棧（沒有彈棧通知，suite 不跑 beforeBack）。
        expect(pops).not.toHaveBeenCalled();

        // 關掉之後的摺疊往返就是普通的一步返回。
        const back = vi.spyOn(window.history, 'back');
        run(() => navigation.pushCollection(album));
        expect(back).toHaveBeenCalledTimes(1);
        await settle();
        expect(stackIds()).toEqual(['root', 'skyline']);
    });

    it('closing the panel in-app while its record is on top goes back one step', async () => {
        openThreeLayers();
        const index = historyState().appHistoryIndex;
        run(() => openBravaisPanel(collectionKey(artist)));
        run(() => closeBravaisPanel());
        await settle();
        expect(historyState().appHistoryIndex).toBe(index);
        expect(panelFor()).toBeNull();
        expect(stackIds()).toEqual(['root', 'skyline', 'polaris']);
    });

    it('a breadcrumb jump skips the panel records of the target layer and of the current one', async () => {
        run(() => navigation.navigateToCollection(root, 'home'));
        const rootIndex = historyState().appHistoryIndex;
        run(() => openBravaisPanel(collectionKey(root)));
        run(() => navigation.pushCollection(album));
        run(() => navigation.pushCollection(artist));
        run(() => openBravaisPanel(collectionKey(artist)));
        const go = vi.spyOn(window.history, 'go');

        run(() => navigation.popCollectionTo(1));
        expect(go).toHaveBeenCalledWith(-4);
        await settle();
        expect(stackIds()).toEqual(['root']);
        expect(historyState().appHistoryIndex).toBe(rootIndex);
        expect(panelFor()).toBeNull();
        expect(pops).toHaveBeenCalledTimes(1);
    });

    it('closing everything with a panel record on the root lands before the root', async () => {
        run(() => navigation.navigateToCollection(root, 'home'));
        const rootIndex = historyState().appHistoryIndex;
        run(() => openBravaisPanel(collectionKey(root)));
        run(() => navigation.pushCollection(album));
        const go = vi.spyOn(window.history, 'go');

        run(() => navigation.popCollectionTo(0));
        expect(go).toHaveBeenCalledWith(-3);
        await settle();
        expect(useCollectionNavigationStore.getState().snapshot).toBeNull();
        expect(historyState().appHistoryIndex).toBe(rootIndex - 1);
        expect(panelFor()).toBeNull();
    });
});
