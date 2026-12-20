// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

// test/unit/search/homeViewTabMemory.test.ts
// 首頁兩級頁籤存下來的東西：上次停在哪一頁（last_home_view_tab，鍵與取值都是平鋪頁籤時代的）、線上組上次停在哪一頁
// （last_home_online_tab，新鍵）。舊版本存的六個值升級後原樣落在對應的組與頁上，一個不丟。

vi.mock('@/services/navidromeService', () => ({ getNavidromeConfig: vi.fn(() => null), navidromeApi: {} }));
vi.mock('@/services/onlineMusic/omni', () => ({ omni: {} }));

const loadStore = async () => {
    vi.resetModules();
    return (await import('@/stores/useSearchNavigationStore')).useSearchNavigationStore;
};

describe('home view tab memory', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it.each(['playlist', 'radio', 'albums', 'explore', 'local', 'navidrome'] as const)(
        'a stored %s from before two-level tabs is still the page the home opens on',
        async (saved) => {
            localStorage.setItem('last_home_view_tab', saved);
            const store = await loadStore();
            expect(store.getState().homeViewTab).toBe(saved);
        },
    );

    it('with no online page remembered yet, the online group starts on the stored page when that is an online one', async () => {
        localStorage.setItem('last_home_view_tab', 'albums');
        expect((await loadStore()).getState().homeOnlineTab).toBe('albums');
    });

    it('and on the playlists when the stored page is in another group', async () => {
        localStorage.setItem('last_home_view_tab', 'local');
        const store = await loadStore();
        expect(store.getState().homeViewTab).toBe('local');
        expect(store.getState().homeOnlineTab).toBe('playlist');
    });

    it('an unknown stored value falls back to the playlists', async () => {
        localStorage.setItem('last_home_view_tab', 'somewhere');
        localStorage.setItem('last_home_online_tab', 'local');
        const store = await loadStore();
        expect(store.getState().homeViewTab).toBe('playlist');
        expect(store.getState().homeOnlineTab).toBe('playlist');
    });

    it('remembers the online page across a visit to another group, and keeps the Folia page', async () => {
        const store = await loadStore();
        store.getState().setHomeViewTab('radio');
        store.getState().setHomeViewTab('local');
        expect(store.getState().homeOnlineTab).toBe('radio');
        expect(localStorage.getItem('last_home_online_tab')).toBe('radio');
        expect(localStorage.getItem('last_home_view_tab')).toBe('local');

        store.getState().setHomeViewTab('folia');
        const reloaded = await loadStore();
        expect(reloaded.getState().homeViewTab).toBe('folia');
        expect(reloaded.getState().homeOnlineTab).toBe('radio');
    });
});
