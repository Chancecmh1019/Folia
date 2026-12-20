import { describe, expect, it, vi } from 'vitest';
import {
    DEFAULT_LIBRARY_SUITE_ID,
    forgetLibraryLayouts,
    getLibrarySuite,
    hasLibrarySuite,
    listLibrarySuiteOverlays,
    listLibrarySuites,
    resolveLibraryStage,
    resolveLibrarySurface,
    resolveLibrarySurfaceActions,
} from '@/library/registry';
import {
    buildLibrarySuiteIndex,
    LIBRARY_ACCOUNT_ACTION_IDS,
    LIBRARY_ACTION_IDS,
    LIBRARY_ARTIST_ACTION_IDS,
    LIBRARY_HOME_ACTION_IDS,
} from '@/library/core/suite/librarySuites';
import type { LibrarySuiteManifest } from '@/library/core/suite/suite.contract';

// test/unit/library/registry.test.ts
// 真實的 suite 登入檔（eager glob 發現 suites/*/entry.ts）。Vitest 的 DEV 為 true，且測試配置顯式
// 啟用 VITE_LIBRARY_TUI=true，所以開發驗證 TUI 也在。純規則的邊界情況在 core/librarySuites.test.ts。

describe('library suite registry', () => {
    it('discovers the grid (default, first), bravais and the dev-only TUI', () => {
        // B6 起 bravais 進 registry（正式 suite，不門控）。
        expect(listLibrarySuites().map(suite => suite.id)).toEqual(['grid', 'bravais', 'tui']);
        expect(DEFAULT_LIBRARY_SUITE_ID).toBe('grid');
        expect(hasLibrarySuite('tui')).toBe(true);
        expect(hasLibrarySuite('renderer')).toBe(false);
        expect(getLibrarySuite('tui')?.labelKey).toBe('libraryTui.rendererTui');
    });

    it('renders every TUI surface itself, the artist page included (P4.3)', () => {
        for (const surface of ['home', 'collection', 'artist'] as const) {
            expect(resolveLibrarySurface(surface, 'tui')).toMatchObject({ suiteId: 'tui', isFallback: false });
            expect(resolveLibrarySurface(surface, 'tui').component).not.toBe(resolveLibrarySurface(surface, 'grid').component);
        }
        expect(resolveLibrarySurface('collection', 'nope').suiteId).toBe('grid');
    });

    it('renders the TUI account surface itself (A6) and declares all seven account actions', () => {
        const grid = resolveLibrarySurface('account', 'grid');
        const tui = resolveLibrarySurface('account', 'tui');
        expect(grid).toMatchObject({ suiteId: 'grid', isFallback: false });
        expect(tui).toMatchObject({ suiteId: 'tui', isFallback: false });
        expect(tui.component).not.toBe(grid.component);
        expect(tui.component).toBe(getLibrarySuite('tui')?.surfaces.account?.component);
        expect([...tui.declaredActions.actions].sort()).toEqual([...LIBRARY_ACCOUNT_ACTION_IDS].sort());
        expect(resolveLibrarySurface('account', 'tui')).toBe(tui);
    });

    it('answers bravais with the grid account surface as a whole: its sign-in is the shared window, its switch confirm grid\'s', () => {
        // 登入在共用的登入窗口裡，縫裡不再有登入態 / 確認態：bravais 不宣告 account surface，整體回退 grid 的確認框。
        const bravais = resolveLibrarySurface('account', 'bravais');
        const grid = resolveLibrarySurface('account', 'grid');
        expect(getLibrarySuite('bravais')?.surfaces.account).toBeUndefined();
        expect(bravais).toMatchObject({ suiteId: 'grid', isFallback: true });
        expect(bravais.component).toBe(grid.component);
        expect(bravais.declaredActions).toBe(grid.declaredActions);
    });

    it('still answers a suite without an account surface with the grid one as a whole', () => {
        // TUI 有了 account surface 之後，真實登入檔裡沒有回退的例子：用真實的網格清單加一套只有首頁的假 suite 驗證。
        const grid = getLibrarySuite('grid')!;
        const homeOnly: LibrarySuiteManifest = {
            id: 'home-only',
            labelKey: 'home-only',
            surfaces: { home: { component: () => null, actions: [] } },
        };
        const index = buildLibrarySuiteIndex([grid, homeOnly]);
        const account = index.resolve('account', 'home-only');
        expect(account).toMatchObject({ isFallback: true });
        expect(account.suite.id).toBe('grid');
        expect(account.declaration.component).toBe(grid.surfaces.account!.component);
        // 同一份宣告（含可選的診斷與後端重啟）：回退時那兩項照樣顯示。
        expect(account.declaredActions).toBe(index.resolve('account', 'grid').declaredActions);
    });

    it('still falls back to the grid artist page for a suite that does not implement it', () => {
        // TUI 實現歌手頁之後，真實登入檔裡已經沒有回退的例子：用真實的網格清單加一套只有集合頁的假 suite 驗證同一條規則。
        const grid = getLibrarySuite('grid')!;
        const listOnly: LibrarySuiteManifest = {
            id: 'list-only',
            labelKey: 'list-only',
            surfaces: { collection: { component: () => null, actions: ['play'] } },
        };
        const index = buildLibrarySuiteIndex([grid, listOnly]);
        const artist = index.resolve('artist', 'list-only');
        expect(artist).toMatchObject({ isFallback: true });
        expect(artist.suite.id).toBe('grid');
        expect(artist.declaration.component).toBe(grid.surfaces.artist!.component);
        expect(artist.declaredActions).toBe(index.resolve('artist', 'grid').declaredActions);
    });

    it('hands out stable results so the host can pass them as props', () => {
        expect(resolveLibrarySurface('collection', 'grid')).toBe(resolveLibrarySurface('collection', 'grid'));
        expect(resolveLibrarySurfaceActions('home', 'tui')).toBe(resolveLibrarySurfaceActions('home', 'tui'));
        expect(resolveLibrarySurfaceActions('artist', 'tui')).toBe(resolveLibrarySurfaceActions('artist', 'tui'));
    });

    it.each(['home', 'collection', 'artist', 'account'] as const)('shares the default %s result across unknown suite ids', surface => {
        const defaultSurface = resolveLibrarySurface(surface, DEFAULT_LIBRARY_SUITE_ID);
        for (let index = 0; index < 1000; index += 1) {
            // 輸入可以任意變化；解析後的元件、動作與轉場相同，就不應分配無限多份快取物件。
            const unknownSurface = resolveLibrarySurface(surface, `unknown-suite-${index}`);
            expect(unknownSurface).toBe(defaultSurface);
            expect(unknownSurface.isFallback).toBe(false);
        }
    });

    it('declares what each suite implements today', () => {
        expect([...resolveLibrarySurfaceActions('collection', 'grid').actions].sort()).toEqual([...LIBRARY_ACTION_IDS].sort());
        expect(resolveLibrarySurfaceActions('collection', 'grid').extraActions)
            .toEqual(['toggle-info-panel', 'toggle-track-list', 'toggle-edit-mode']);
        // TUI 實現了除 Navidrome「加入歌單 / 新建歌單」、本地集合「設定封面」、速記簿（collect / collect-scope）與
        // 「收藏到歌單」（save-to-playlist）、隨機播放（shuffle-scope）以外的全部集合動作（前兩個需要歌單選擇器，只在網格里；
        // 後面幾個是 TUI 凍結之後才有的，不再加入口；Folia 聚合歌單的轉存與從原歌單更新同樣）。
        expect(resolveLibrarySurfaceActions('collection', 'tui')).toEqual({
            actions: [
                'play', 'enqueue', 'play-scope', 'enqueue-scope', 'filter', 'sort', 'reload', 'resume-sync',
                'remove-entry', 'subscribe', 'rename', 'delete-collection', 'resync-folder', 'resync-all-folders',
                'export-playlist', 'edit-entity', 'organize-song-info', 'match-song', 'daily-date',
                'open-album', 'open-artist',
            ],
            extraActions: [],
        });
        expect(LIBRARY_ACTION_IDS.filter(action => !resolveLibrarySurfaceActions('collection', 'tui').actions.includes(action)))
            .toEqual(['shuffle-scope', 'collect', 'collect-scope', 'save-to-playlist', 'reorder-playlist', 'save-to-folia', 'refresh-from-origin', 'set-cover', 'add-to-playlist', 'create-playlist']);
        // 歌手頁（P4.2 / P4.3）：網格實現了全部歌手頁動作（網格的播放全部、隨機播放只經命令面板）；TUI 已凍結，沒有「全部歌曲」（#918）與隨機播放。
        expect([...resolveLibrarySurfaceActions('artist', 'grid').actions].sort()).toEqual([...LIBRARY_ARTIST_ACTION_IDS].sort());
        expect(LIBRARY_ARTIST_ACTION_IDS.filter(action => !resolveLibrarySurfaceActions('artist', 'tui').actions.includes(action)))
            .toEqual(['shuffle-scope', 'open-all-songs']);
        // B8：bravais 的歌手頁自己渲染，宣告全部 12 個歌手頁動作（不回退 grid）。
        expect(resolveLibrarySurface('artist', 'bravais')).toMatchObject({ suiteId: 'bravais', isFallback: false });
        expect([...resolveLibrarySurfaceActions('artist', 'bravais').actions].sort()).toEqual([...LIBRARY_ARTIST_ACTION_IDS].sort());
        // 首頁：兩套都實現了探索頁卡片上那一對之外的全部首頁動作（網格的焦點類動作在卡片與目錄樹的按鈕上，TUI 的在命令面板
        // 與鍵盤上）；探索頁歌曲卡片上的加入速記簿 / 收藏到歌單只有 bravais 宣告。
        const exploreCardActions = ['explore-collect', 'explore-save-to-playlist'];
        const homeWithoutExploreCards = LIBRARY_HOME_ACTION_IDS.filter(action => !exploreCardActions.includes(action)).sort();
        expect([...resolveLibrarySurfaceActions('home', 'grid').actions].sort()).toEqual(homeWithoutExploreCards);
        expect([...resolveLibrarySurfaceActions('home', 'tui').actions].sort()).toEqual(homeWithoutExploreCards);
        expect([...resolveLibrarySurfaceActions('home', 'bravais').actions].sort()).toEqual([...LIBRARY_HOME_ACTION_IDS].sort());
        // 賬戶（A5 / A6）：兩套都實現全部 7 個賬戶動作（TUI 的診斷只複製報告，後端重啟是 Enter）。
        expect(resolveLibrarySurface('account', 'grid').declaredActions).toEqual({ actions: LIBRARY_ACCOUNT_ACTION_IDS, extraActions: [] });
        expect([...resolveLibrarySurfaceActions('account', 'tui').actions].sort()).toEqual([...LIBRARY_ACCOUNT_ACTION_IDS].sort());
    });

    // P4.5：「完成」時宿主讓每套 suite 忘掉這一層的佈局記錄；網格的兩份（集合、歌手頁）都在 sessionStorage 裡，TUI 沒有。
    it('forgets the grid layout records of one layer and leaves the others', () => {
        // 測試環境是 node：Node 25 自帶 Web Storage，CI 的 Node 24 沒有，所以用記憶體實現頂上。
        const values = new Map<string, string>();
        vi.stubGlobal('sessionStorage', {
            getItem: (name: string) => values.get(name) ?? null,
            setItem: (name: string, value: string) => { values.set(name, value); },
            removeItem: (name: string) => { values.delete(name); },
            clear: () => values.clear(),
        });
        const key = 'online:netease:playlist:1';
        sessionStorage.setItem(`folia_gridview_state:v2:${key}`, '{}');
        sessionStorage.setItem(`folia_artist_grid_state:v2:${key}`, '{}');
        sessionStorage.setItem('folia_gridview_state:v2:online:netease:playlist:2', '{}');
        expect(getLibrarySuite('grid')?.layout?.forget).toBeTypeOf('function');
        expect(getLibrarySuite('tui')?.layout).toBeUndefined();

        forgetLibraryLayouts(key);
        expect(sessionStorage.getItem(`folia_gridview_state:v2:${key}`)).toBeNull();
        expect(sessionStorage.getItem(`folia_artist_grid_state:v2:${key}`)).toBeNull();
        expect(sessionStorage.getItem('folia_gridview_state:v2:online:netease:playlist:2')).toBe('{}');
        vi.unstubAllGlobals();
    });

    it('only the grid brings a transition layer', () => {
        expect(listLibrarySuiteOverlays().map(overlay => overlay.suiteId)).toEqual(['grid']);
        expect(resolveLibrarySurface('collection', 'tui').transitions).toBeUndefined();
        expect(resolveLibrarySurface('artist', 'tui').transitions).toBeUndefined();
        expect(resolveLibrarySurface('artist', 'grid').transitions?.beforeBack).toBeTypeOf('function');
    });

    it('mounts a stage only for bravais; grid, the TUI and unknown ids have none (B1, B6)', () => {
        // 只有 bravais 帶 stage；grid 與 TUI 沒有，未知 id 生效的是 grid，同樣沒有。沒有 stage 時宿主照舊墊背景板、藏首頁。
        expect(listLibrarySuites().filter(suite => suite.stage).map(suite => suite.id)).toEqual(['bravais']);
        expect(resolveLibraryStage('bravais')?.suiteId).toBe('bravais');
        expect(resolveLibraryStage('bravais')?.component).toBe(getLibrarySuite('bravais')?.stage);
        expect(resolveLibraryStage('grid')).toBeNull();
        expect(resolveLibraryStage('tui')).toBeNull();
        expect(resolveLibraryStage('nope')).toBeNull();
    });
});
