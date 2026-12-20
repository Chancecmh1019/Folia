import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import type { ProbeCallKind } from '../../dev/probes/libraryBehavior/probeLog';
import {
    HOME_FAVORITE_ALBUM_COUNTS,
    HOME_FM_COUNT,
    HOME_FM_PREFIX,
    HOME_PLAYLIST_FIXTURES,
    HOME_RECOMMENDED_COUNTS,
    homeFavoriteAlbumIds,
    homeRecommendedId,
    localSongTitle,
    NAVIDROME_HOME_ALBUMS,
    NAVIDROME_HOME_ARTISTS,
    NAVIDROME_NEWEST_ALBUM_IDS,
    NAVIDROME_RANDOM_SONGS,
    NAVIDROME_RECENT_ALBUM_IDS,
    NAVIDROME_STARRED_SONGS,
    ONLINE_FIXTURES,
    onlinePlaybackKey,
    onlineSongId,
    PROBE_PROVIDER_A,
    PROBE_PROVIDER_B,
} from '../../dev/probes/libraryBehavior/fixtureRules';
import {
    HOME_ALL_SONGS_ID,
    HOME_LOCAL_FOLDER_IDS,
    HOME_LOCAL_IGNORED_FOLDER,
    HOME_LOCAL_PLAYLIST,
    HOME_LOCAL_SONGS,
    homeFolderId,
    homeLocalSongId,
    homeLocalSongIds,
    homeLocalSongsIn,
} from '../../dev/probes/homeBehavior/homeFixtureRules';
import { buildServiceStubModule, LOCAL_MUSIC_SERVICE_ROUTE } from '../../dev/probes/homeBehavior/serviceStubModule';
import type { HomeBatchAction, HomeHiddenView, HomeTabKey } from '../../dev/probes/homeBehavior/probeApi';
import '../../dev/probes/homeBehavior/probeApi';

// test/component/homeBehavior.spec.ts
// 首頁與目錄（GridMap）的行為迴歸閘門（Library Core P3 期間每一步都跑，和 libraryBehavior 一起）。
//
// 斷言的是語義：宿主收到的集合描述（provider-aware key）、上游請求賬、播放 / 入隊回撥、本地曲庫服務呼叫賬
// （經 serviceStubModule 的轉接模組記下）、隱藏表。探針介面（window.__homeProbe）按語義命名，網格與 TUI 首頁
// 各實現一套（網格專屬概念——地圖、批次面板——在 TUI 上的對應見 dev/probes/homeBehavior/homeProbeApi.ts 的檔案頭）；
// 標題字首為 `[grid]` / `[tui]` / `[bravais]` 的那批用例對三個 suite 各跑一遍（B9 起 bravais 也實現首頁；它的對應見
// dev/probes/homeBehavior/bravaisHomeProbe.ts：牆就是目錄，篩選與批次是本地的目錄樹面板，線上頁籤沒有目錄過濾）。`[grid-only]` 的用例點的是網格專屬的 DOM
// （地圖按鈕、卡片、批次面板按鈕、確認框、Escape 階梯），`[tui-only]` 的按 TUI 的鍵；`[switch]` 的在兩套之間切換。
//
// 探針頁開著 StrictMode：首頁掛載時的請求會出現兩次，分頁斷言看去重後的 offset 序列。
// test.fixme 記錄的是現狀缺陷，註釋裡寫明由哪一步轉正。
//
// 首頁兩級頁籤之後：頁的 key 多了 folia（聚合歌單；本地歌單並進了它，本地頁籤只剩資料夾 / 專輯 / 歌手三個 section）。
// Folia 組只在兩級頁籤的首頁（網格、Bravais）裡有，凍結的 TUI 沒有這一頁——原先在本地「歌單」section 上驗證的行為
// 改到 Folia 頁上驗證，只對 grid / bravais 跑（hasFolia）；TUI 上那幾條只留下與頁面無關的斷言（儲存裡的歌單）。

const SUITES = ['grid', 'tui', 'bravais'] as const;
type Suite = (typeof SUITES)[number];
const A = PROBE_PROVIDER_A;
const B = PROBE_PROVIDER_B;
/** 這套首頁有沒有 Folia 頁（聚合歌單）：網格與 Bravais 有，TUI 沒有。 */
const hasFolia = (suite: Suite) => suite !== 'tui';

const playlistIds = (providerId: string) => HOME_PLAYLIST_FIXTURES[providerId].map(id => ONLINE_FIXTURES[id].collectionId);
const localKeys = (indexes: readonly number[]) => homeLocalSongIds(indexes).map(id => `local:${id}`);
const localFilePath = (index: number) => {
    const rule = HOME_LOCAL_SONGS.find(song => song.index === index)!;
    return `${rule.folder}/${String(index).padStart(2, '0')} - ${localSongTitle(index)}.mp3`;
};

const mountHome = async (mount: (id: string) => Promise<unknown>, page: Page, suite: Suite = 'grid') => {
    // 本地曲庫服務換成轉接模組：需要目錄控制程式碼的函式走探針替身，其餘放行到真實現（都記賬）。
    await page.route(LOCAL_MUSIC_SERVICE_ROUTE, route => route.fulfill({
        contentType: 'text/javascript',
        body: buildServiceStubModule(),
    }));
    await mount('homeBehavior');
    await expect.poll(() => page.evaluate(() => window.__homeProbe?.ready() ?? false), { timeout: 30_000 }).toBe(true);
    await expect.poll(() => itemIds(page)).toEqual(['public', 'cloud', 'owned', 'big', 'same']);
    if (suite !== 'grid') await setSuite(page, suite);
};

/** 換 suite（與首頁上 DEV 浮層同一條路徑），等新 suite 的首頁掛上、列表交給首頁 surface 控制程式碼。 */
const setSuite = async (page: Page, suite: Suite) => {
    await page.evaluate(id => window.__homeProbe!.setSuite(id), suite);
    await expect.poll(() => page.evaluate(() => window.__homeProbe!.homeSuite())).toBe(suite);
    await expect(page.locator('[data-library-home="tui"]')).toHaveCount(suite === 'tui' ? 1 : 0);
    // bravais 的首頁與 stage 是 lazy chunk：載入完之前網格的首頁還在，等牆上出現首頁層。
    await expect(page.locator('[data-library-home="bravais"]')).toHaveCount(suite === 'bravais' ? 1 : 0);
    if (suite === 'bravais') await expect(page.locator('[data-library-stage="bravais"]')).toHaveAttribute('data-bravais-layer', /^home:/);
};

const setTab = (page: Page, tab: HomeTabKey) => page.evaluate(key => window.__homeProbe!.setTab(key), tab);
const setSection = (page: Page, id: string) => page.evaluate(section => window.__homeProbe!.setSection(section), id);
const activeSection = async (page: Page) => (
    (await page.evaluate(() => window.__homeProbe!.sections())).find(section => section.active)?.id
);
const items = (page: Page) => page.evaluate(() => window.__homeProbe!.items());
const itemIds = async (page: Page) => (await items(page)).map(item => item.id);
const itemById = async (page: Page, id: string) => (await items(page)).find(item => item.id === id);
const visibleIds = (page: Page) => page.evaluate(() => window.__homeProbe!.visibleItems());
const scope = (page: Page) => page.evaluate(() => window.__homeProbe!.scope());
const open = (page: Page, id: string) => page.evaluate(itemId => window.__homeProbe!.open(itemId), id);
const opened = (page: Page) => page.evaluate(() => window.__homeProbe!.opened());
const lastOpened = async (page: Page) => (await opened(page)).at(-1);
const stack = (page: Page) => page.evaluate(() => window.__homeProbe!.stack());
const openMap = (page: Page) => page.evaluate(() => window.__homeProbe!.openMap());
const closeMap = (page: Page) => page.evaluate(() => window.__homeProbe!.closeMap());
const isMapOpen = (page: Page) => page.evaluate(() => window.__homeProbe!.isMapOpen());
const mapItems = (page: Page) => page.evaluate(() => window.__homeProbe!.mapItems());
const mapIds = async (page: Page) => (await mapItems(page)).map(item => item.id);
const setQuery = (page: Page, query: string) => page.evaluate(value => window.__homeProbe!.setQuery(value), query);
const getQuery = (page: Page) => page.evaluate(() => window.__homeProbe!.getQuery());
const openPanel = (page: Page) => page.evaluate(() => window.__homeProbe!.openPanel());
const batchScope = (page: Page) => page.evaluate(() => window.__homeProbe!.batchScope());
const batchSelect = (page: Page, ids: string[], selected = true) => (
    page.evaluate(([itemIdsToSelect, value]) => window.__homeProbe!.batchSelect(itemIdsToSelect, value), [ids, selected] as const)
);
const batchSelectAll = (page: Page, selected = true) => page.evaluate(value => window.__homeProbe!.batchSelectAll(value), selected);
const runBatch = (page: Page, action: HomeBatchAction, arg?: string) => (
    page.evaluate(([batchAction, value]) => window.__homeProbe!.runBatch(batchAction, value), [action, arg] as const)
);
const toggleHidden = (page: Page, id: string) => page.evaluate(itemId => window.__homeProbe!.toggleHidden(itemId), id);
const hiddenView = (page: Page) => page.evaluate(() => window.__homeProbe!.hiddenView());
const directoryCommands = (page: Page) => page.evaluate(() => window.__homeProbe!.directoryCommands());
const runDirectoryCommand = (page: Page, id: string, input?: string) => (
    page.evaluate(([commandId, value]) => window.__homeProbe!.runDirectoryCommand(commandId, value), [id, input] as const)
);
const BATCH_SELECTION_COMMANDS = [
    'directory-play-selection',
    'directory-enqueue-selection',
    'directory-create-playlist',
];
const setHiddenView = (page: Page, view: HomeHiddenView) => page.evaluate(value => window.__homeProbe!.setHiddenView(value), view);
const storedHidden = (page: Page) => page.evaluate(() => window.__homeProbe!.storedHidden());
const switchProvider = (page: Page, providerId: string) => page.evaluate(id => window.__homeProbe!.switchProvider(id), providerId);
const clearLog = (page: Page) => page.evaluate(() => window.__homeProbe!.clearLog());
const calls = (page: Page, kind: ProbeCallKind) => (
    page.evaluate(callKind => window.__homeProbe!.calls().filter(call => call.kind === callKind), kind)
);
const serviceCalls = async (page: Page) => (await calls(page, 'service')).map(call => ({ name: call.key, args: call.detail }));
const requests = (page: Page, op: string, target?: string) => page.evaluate(([requestOp, requestTarget]) => (
    window.__homeProbe!.requests().filter(request => (
        request.op === requestOp && (requestTarget === undefined || request.target === requestTarget)
    ))
), [op, target] as const);
const distinctPages = async (page: Page, op: string, target: string) => (
    [...new Set((await requests(page, op, target)).map(request => `${request.offset}+${request.limit}`))]
);
const localSongIds = (page: Page) => page.evaluate(() => window.__homeProbe!.localSongIds());
const localPlaylists = (page: Page) => page.evaluate(() => window.__homeProbe!.localPlaylists());

/**
 * 關掉開啟的集合，並等集合 surface 真正解除安裝（AnimatePresence 退場期間同一個 key 再進場會複用舊例項）。
 * 集合層一掛上就可以關（開啟後馬上關掉不會再留下卡住的透明層，見「closing a collection right after it opened」）。
 */
const closeCollection = async (page: Page) => {
    await expect(page.locator('[data-library-renderer]')).toHaveCount(1);
    await page.evaluate(() => window.__homeProbe!.closeCollection());
    await expect(page.locator('[data-library-renderer]')).toHaveCount(0);
};

/** 開啟某個頁籤 / section 並等列表到位。 */
const showList = async (page: Page, tab: HomeTabKey, section?: string) => {
    await setTab(page, tab);
    if (section) {
        await expect.poll(() => setSection(page, section)).toBe(true);
        await expect.poll(() => activeSection(page)).toBe(section);
    }
    await expect.poll(async () => (await items(page)).length).toBeGreaterThan(0);
};

/** 開啟 GridMap 並等它在場；有批次配置時再開啟批次面板。 */
const showMap = async (page: Page) => {
    await expect.poll(() => openMap(page)).toBe(true);
    await expect.poll(() => isMapOpen(page)).toBe(true);
    await expect.poll(() => getQuery(page)).toBe('');
};
const showBatch = async (page: Page) => {
    await showMap(page);
    expect(await openPanel(page)).toBe(true);
    await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([]);
};

/**
 * 關閉目錄：網格是關掉 GridMap（地圖退場、會話丟掉，getQuery 變成 null）；TUI 的目錄檢視一直開著，
 * 關閉就是丟掉會話再開啟一個空的（getQuery 是 ''）。bravais 與 TUI 一樣（牆一直是目錄），另外收起目錄樹面板。
 */
const hideMap = async (page: Page) => {
    expect(await closeMap(page)).toBe(true);
    await expectDirectoryClosed(page);
};
const expectDirectoryClosed = async (page: Page) => {
    if (await page.evaluate(() => window.__homeProbe!.homeSuite()) !== 'grid') {
        await expect.poll(() => getQuery(page)).toBe('');
        expect(await isMapOpen(page)).toBe(true);
        return;
    }
    await expect.poll(() => isMapOpen(page)).toBe(false);
    await expect.poll(() => getQuery(page)).toBeNull();
};

/**
 * 只作用於焦點那一項的目錄命令（隱藏焦點歌單、匯入根上的重掃 / 移除、恢復忽略目錄）：只有有焦點的目錄（TUI）
 * 釋出，取決於焦點落在哪一行。語義用例比的是其餘的命令（兩套 suite 一樣）。
 */
const FOCUSED_DIRECTORY_COMMANDS = ['directory-toggle-hidden', 'directory-rescan-root', 'directory-remove-root', 'directory-clear-ignore'];
const scopeCommands = async (page: Page) => (await directoryCommands(page)).filter(id => !FOCUSED_DIRECTORY_COMMANDS.includes(id));

for (const suite of SUITES) {
test.describe(`[${suite}] online tabs`, () => {
    test('the playlist tab lists the account playlists with the cloud drive second', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        const list = await items(page);
        expect(list.map(item => [item.id, item.type])).toEqual([
            ['public', 'playlist'],
            ['cloud', 'cloud'],
            ['owned', 'playlist'],
            ['big', 'playlist'],
            ['same', 'playlist'],
        ]);
        expect(list.every(item => item.hideable && !item.hidden)).toBe(true);
        expect(await scope(page)).toBe(`online:${A}`);
        expect(await distinctPages(page, 'userPlaylists', `${A}:userPlaylists`)).toEqual(['0+50']);
        expect((await requests(page, 'cloudCollection', `${A}:cloud`)).length).toBeGreaterThan(0);
        // 全部的頁（各組的頁按頁籤條的順序排成一排）：Folia 在最前，只在有 Folia 組的首頁裡出現。
        expect(await page.evaluate(() => window.__homeProbe!.tabs().map(tab => [tab.key, tab.disabled]))).toEqual([
            ...(hasFolia(suite) ? [['folia', false]] : []),
            ['playlist', false],
            ['radio', false],
            ['albums', false],
            ['local', false],
            ['navidrome', false],
        ]);
    });

    test('favorite albums load every page in upstream order', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await setTab(page, 'albums');
        await expect.poll(() => itemIds(page)).toEqual(homeFavoriteAlbumIds(A));
        expect(HOME_FAVORITE_ALBUM_COUNTS[A]).toBe(120);
        expect(await distinctPages(page, 'userAlbums', `${A}:userAlbums`)).toEqual(['0+50', '50+50', '100+50']);
        expect((await items(page)).every(item => item.type === 'album' && !item.hideable)).toBe(true);
    });

    test('the favorite-albums refresh event re-reads the list from the first page', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await setTab(page, 'albums');
        await expect.poll(() => itemIds(page)).toEqual(homeFavoriteAlbumIds(A));
        await clearLog(page);

        await page.evaluate(() => window.dispatchEvent(new Event('folia-refresh-favorite-albums')));
        await expect.poll(() => distinctPages(page, 'userAlbums', `${A}:userAlbums`)).toEqual(['0+50', '50+50', '100+50']);
        await expect.poll(() => itemIds(page)).toEqual(homeFavoriteAlbumIds(A));
    });

    test('the radio tab puts Personal FM and Daily Recommendations ahead of the recommended playlists', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await setTab(page, 'radio');
        const expected = [
            ['personal_fm', 'radio'],
            ['daily_recommendations', 'daily_recommendations'],
            ...Array.from({ length: HOME_RECOMMENDED_COUNTS[A] }, (_, index) => [homeRecommendedId(A, index), 'playlist']),
        ];
        await expect.poll(async () => (await items(page)).map(item => [item.id, item.type])).toEqual(expected);
        expect((await itemById(page, 'daily_recommendations'))?.trackCount).toBe(ONLINE_FIXTURES['online-daily'].rawIndexes.length);
        for (const op of ['personalFm', 'dailySongs', 'recommendedCollections']) {
            expect((await requests(page, op)).length, op).toBeGreaterThan(0);
        }
    });

    test('opening a playlist, an album and the daily recommendations hands the host provider-aware descriptors', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        expect(await open(page, 'owned')).toBe(true);
        await expect.poll(async () => (await lastOpened(page))?.key).toBe(`online:${A}:playlist:owned`);
        expect(await lastOpened(page)).toMatchObject({ source: 'online', providerId: A, type: 'playlist', id: 'owned', name: 'Owned Playlist' });
        await expect.poll(() => stack(page)).toEqual(['Owned Playlist']);
        await closeCollection(page);

        await setTab(page, 'albums');
        await expect.poll(() => itemIds(page)).toEqual(homeFavoriteAlbumIds(A));
        expect(await open(page, homeFavoriteAlbumIds(A)[3])).toBe(true);
        await expect.poll(async () => (await lastOpened(page))?.key).toBe(`online:${A}:album:${homeFavoriteAlbumIds(A)[3]}`);
        await closeCollection(page);

        await setTab(page, 'radio');
        await expect.poll(() => itemIds(page)).toContain('daily_recommendations');
        expect(await open(page, 'daily_recommendations')).toBe(true);
        await expect.poll(async () => (await lastOpened(page))?.key)
            .toBe(`online:${A}:daily_recommendations:daily_recommendations`);
        expect(await opened(page)).toHaveLength(3);
    });

    test('Personal FM plays straight away and opens no collection', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await setTab(page, 'radio');
        await expect.poll(() => itemIds(page)).toContain('personal_fm');
        await clearLog(page);

        expect(await open(page, 'personal_fm')).toBe(true);
        const fmKeys = Array.from({ length: HOME_FM_COUNT }, (_, index) => onlinePlaybackKey(A, onlineSongId(HOME_FM_PREFIX, index)));
        await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
        expect((await calls(page, 'playSong'))[0]).toMatchObject({ ids: [fmKeys[0]], queueIds: fmKeys, isFm: true });
        expect(await requests(page, 'personalFm', `${A}:fm`)).toHaveLength(1);
        expect(await opened(page)).toEqual([]);
        expect(await stack(page)).toEqual([]);
    });

    // P3.0 記下的缺陷，P3.5 修復後轉正：從首頁開啟集合後馬上關掉（導航棧剛出現就清掉），首屏曲目的提交落在
    // 退場開始之後，網格右下角的列表按鈕（帶 exit 的 motion 元素）在集合層退場中途才掛上；framer 把它登記為
    // 「退場未完成」卻不會給它播退場，集合層於是停在 opacity 0、仍是 fixed inset-0 z-[110]，擋住首頁。
    // 現在按鈕在父層已退場時不掛（GridListSearchButton）。owned / public / cloud 原先必現，big 首屏慢、不復現；
    // 本地歌手頁（ArtistGridView，專輯到達後掛同一個按鈕）也同樣復現。
    test('closing a collection right after it opened does not leave an invisible layer over the home', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        for (const id of ['owned', 'public', 'cloud', 'big']) {
            expect(await open(page, id), id).toBe(true);
            await expect.poll(async () => (await stack(page)).length, id).toBe(1);
            await page.evaluate(() => window.__homeProbe!.closeCollection());
            await expect(page.locator('[data-library-renderer]'), id).toHaveCount(0);
            expect(await stack(page)).toEqual([]);
        }
        // 歌手頁（ArtistGridView）同理：專輯到達後才掛列表按鈕。
        await showList(page, 'local', 'artists');
        for (const { id } of (await items(page)).slice(0, 3)) {
            expect(await open(page, id), id).toBe(true);
            await expect.poll(async () => (await stack(page)).length, id).toBe(1);
            await page.evaluate(() => window.__homeProbe!.closeCollection());
            await expect(page.locator('[data-library-renderer]'), id).toHaveCount(0);
        }
        await setTab(page, 'playlist');
        await expect.poll(() => itemIds(page)).toEqual(['public', 'cloud', 'owned', 'big', 'same']);
        // 同一個任務裡開了就關（集合層與導航棧同一幀出現又清掉）也一樣。
        await page.evaluate(() => {
            window.__homeProbe!.open('owned');
            window.__homeProbe!.closeCollection();
        });
        await expect(page.locator('[data-library-renderer]')).toHaveCount(0);
        expect(await stack(page)).toEqual([]);
        if (suite === 'grid') {
            // 關掉後馬上再開啟同一個集合（AnimatePresence 複用正在退場的那層網格）：列表按鈕照常在。
            expect(await open(page, 'owned')).toBe(true);
            await expect.poll(async () => (await stack(page)).length).toBe(1);
            await page.evaluate(() => window.__homeProbe!.closeCollection());
            expect(await open(page, 'owned')).toBe(true);
            await expect(page.locator('[data-library-renderer]')).toHaveCount(1);
            await expect(page.getByTestId('grid-list-search-button')).toHaveCount(1);
            await closeCollection(page);
        }
    });

    test('the same playlist id under two providers opens two different collections', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        expect(await open(page, 'same')).toBe(true);
        await expect.poll(async () => (await lastOpened(page))?.key).toBe(`online:${A}:playlist:same`);
        await closeCollection(page);

        expect(await switchProvider(page, B)).toBe(true);
        await expect.poll(() => itemIds(page)).toEqual(playlistIds(B));
        expect(await scope(page)).toBe(`online:${B}`);
        expect(await open(page, 'same')).toBe(true);
        await expect.poll(async () => (await lastOpened(page))?.key).toBe(`online:${B}:playlist:same`);
        expect((await opened(page)).map(descriptor => descriptor.name)).toEqual(['Same Id (A)', 'Same Id (B)']);
    });
});

test.describe(`[${suite}] provider switch`, () => {
    test('a slow favorite-albums response from the previous provider never lands in the new list', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await page.evaluate(target => window.__homeProbe!.setLatency(target, { first: 1500 }), `${A}:userAlbums`);
        await setTab(page, 'albums');
        await page.waitForTimeout(200);

        expect(await switchProvider(page, B)).toBe(true);
        await expect.poll(() => itemIds(page)).toEqual(homeFavoriteAlbumIds(B));
        // A 的首頁應答在切換之後才回來（omni 按 provider / generation 丟棄它）；之後列表仍是 B 的。
        await expect.poll(() => requests(page, 'userAlbums', `${A}:userAlbums`), { timeout: 5_000 }).toHaveLength(1);
        await page.waitForTimeout(500);
        expect(await itemIds(page)).toEqual(homeFavoriteAlbumIds(B));
    });

    // P3.0 記下的缺陷，P3.3 修復後轉正：原先收藏專輯 / 電臺的載入 effect 先於「切 provider 清空」的 effect 執行，
    // 判斷 `favoriteAlbums.length === 0` 時讀到的還是上一個 provider 的列表，於是不載入，新 provider 的收藏專輯
    // 一直不出現。現在兩份資料是首頁資源（core/home/online/onlineHomeFeeds.service），繫結在同一個 effect 裡先換歸屬再 ensure。
    test('switching provider after the albums tab has loaded shows the new provider\'s albums', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await setTab(page, 'albums');
        await expect.poll(() => itemIds(page)).toEqual(homeFavoriteAlbumIds(A));

        expect(await switchProvider(page, B)).toBe(true);
        await expect.poll(() => itemIds(page)).toEqual(homeFavoriteAlbumIds(B));
    });

    // 同一個缺陷的電臺版本（P3.3 修復後轉正）。
    test('switching provider after the radio tab has loaded shows the new provider\'s feed', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await setTab(page, 'radio');
        await expect.poll(() => itemIds(page)).toContain(homeRecommendedId(A, 0));

        expect(await switchProvider(page, B)).toBe(true);
        await expect.poll(() => itemIds(page)).toContain(homeRecommendedId(B, 0));
        expect(await itemIds(page)).not.toContain(homeRecommendedId(A, 0));
    });
});

test.describe(`[${suite}] local tab`, () => {
    test('the three sections list folders (with the virtual All Songs), albums and artists', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'local');
        expect(await page.evaluate(() => window.__homeProbe!.sections())).toEqual([
            { id: 'folders', active: true },
            { id: 'albums', active: false },
            { id: 'artists', active: false },
        ]);
        expect(await scope(page)).toBe('local');

        const folders = await items(page);
        expect(folders.map(item => item.id)).toEqual(HOME_LOCAL_FOLDER_IDS);
        expect(folders.every(item => item.type === 'folder' && !item.hideable)).toBe(true);
        // 「全部歌曲」作為虛擬條目交給目錄（P3.1 起滑條條目保留 isVirtual，刪除守衛按它判斷）。
        expect(folders.filter(item => item.isVirtual).map(item => item.id)).toEqual([HOME_ALL_SONGS_ID]);
        expect(folders[0].trackIds).toEqual(homeLocalSongIds(HOME_LOCAL_SONGS.map(song => song.index)));
        for (const folder of ['Extra', 'Music/Alpha', 'Music/Alpha/Live', 'Music/Beta']) {
            expect(folders.find(item => item.id === homeFolderId(folder))?.trackIds, folder).toEqual(homeLocalSongIds(homeLocalSongsIn(folder)));
        }

        const grouped = (rows: { name: string; trackIds?: string[] }[]) => Object.fromEntries(
            rows.map(row => [row.name, [...(row.trackIds ?? [])].sort()]),
        );
        const byField = (field: 'album' | 'artist') => {
            const result: Record<string, string[]> = {};
            HOME_LOCAL_SONGS.forEach(song => {
                (result[song[field]] ??= []).push(homeLocalSongId(song.index));
            });
            Object.values(result).forEach(ids => ids.sort());
            return result;
        };

        await showList(page, 'local', 'albums');
        expect((await items(page)).every(item => item.type === 'album' && !item.hideable)).toBe(true);
        expect(grouped(await items(page))).toEqual(byField('album'));

        await showList(page, 'local', 'artists');
        expect((await items(page)).every(item => item.type === 'artist' && !item.hideable)).toBe(true);
        expect(grouped(await items(page))).toEqual(byField('artist'));
        // 本地不再有「歌單」這一頁（歌單在 Folia 頁，見下面的 folia tab）。
        expect(await setSection(page, 'playlists')).toBe(false);
    });

    test('opening local entries hands the host local descriptors (All Songs is virtual)', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'local');
        expect(await open(page, HOME_ALL_SONGS_ID)).toBe(true);
        await expect.poll(async () => (await lastOpened(page))?.key).toBe(`local:folder:${HOME_ALL_SONGS_ID}`);
        expect(await lastOpened(page)).toMatchObject({
            source: 'local',
            type: 'folder',
            isVirtual: true,
            songIds: homeLocalSongIds(HOME_LOCAL_SONGS.map(song => song.index)),
        });
        await closeCollection(page);

        expect(await open(page, homeFolderId('Music/Beta'))).toBe(true);
        await expect.poll(async () => (await lastOpened(page))?.key).toBe(`local:folder:${homeFolderId('Music/Beta')}`);
        expect((await lastOpened(page))?.songIds).toEqual(homeLocalSongIds(homeLocalSongsIn('Music/Beta')));
        await closeCollection(page);

        await showList(page, 'local', 'albums');
        const album = (await items(page)).find(item => item.name === 'Alpha Album')!;
        expect(await open(page, album.id)).toBe(true);
        await expect.poll(async () => (await lastOpened(page))?.key).toBe(`local:album:${album.id}`);
        expect((await lastOpened(page))?.entityId).toBe(album.id);
    });
});

// 原先本地頁籤「歌單」section 上的兩條（列出歌單、開啟歌單）：本地歌單並進了 Folia 聚合歌單，改在 Folia 頁上驗證。
if (hasFolia(suite)) {
test.describe(`[${suite}] folia tab`, () => {
    test('the Folia tab lists the aggregate playlists with Liked Songs first, without sections', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'folia');
        expect(await page.evaluate(() => window.__homeProbe!.tab())).toBe('folia');
        expect(await page.evaluate(() => window.__homeProbe!.sections())).toEqual([]);
        // 歌單的隱藏沿用本地那一個作用域（從本地歌單遷來，卡片 id 沒變）。
        expect(await scope(page)).toBe('local');
        const playlists = await items(page);
        // 「我喜歡」是自帶的收藏歌單（讀歌單時自動建出），排在自建歌單前面。
        expect(playlists.map(item => [item.name, item.type, item.hideable])).toEqual([
            ['Liked Songs', 'playlist', true],
            [HOME_LOCAL_PLAYLIST.name, 'playlist', true],
        ]);
        expect(playlists.map(item => Boolean(item.isVirtual))).toEqual([true, false]);
        expect(playlists[0].trackIds).toEqual([]);
        expect(playlists[1].trackIds).toEqual(homeLocalSongIds(HOME_LOCAL_PLAYLIST.songs));
    });

    test('opening a Folia playlist hands the host a local playlist descriptor', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'folia');
        const playlist = (await items(page)).find(item => item.name === HOME_LOCAL_PLAYLIST.name)!;
        expect(await open(page, playlist.id)).toBe(true);
        await expect.poll(async () => (await lastOpened(page))?.key).toBe(`local:playlist:${playlist.id}`);
        expect((await lastOpened(page))?.songIds).toEqual(homeLocalSongIds(HOME_LOCAL_PLAYLIST.songs));
    });
});
}

test.describe(`[${suite}] navidrome tab`, () => {
    test('sections come from the overview requests, with virtual Random and Favorites playlists', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'navidrome');
        expect(await activeSection(page)).toBe('albums');
        expect(await scope(page)).toBe('navidrome');
        expect(await itemIds(page)).toEqual(NAVIDROME_HOME_ALBUMS.map(album => album.id));

        await showList(page, 'navidrome', 'recently-added');
        expect(await itemIds(page)).toEqual(NAVIDROME_NEWEST_ALBUM_IDS);
        await showList(page, 'navidrome', 'recently-played');
        expect(await itemIds(page)).toEqual(NAVIDROME_RECENT_ALBUM_IDS);
        await showList(page, 'navidrome', 'artists');
        expect(await itemIds(page)).toEqual(NAVIDROME_HOME_ARTISTS.map(artist => artist.id));

        await showList(page, 'navidrome', 'playlists');
        const playlists = await items(page);
        expect(playlists.map(item => [item.id, item.type, item.hideable])).toEqual([
            ['__navi_random__', 'playlist', true],
            ['__navi_favorites__', 'playlist', true],
            ['navi-pl-1', 'playlist', true],
            ['navi-pl-2', 'playlist', true],
        ]);
        // 「隨機」「收藏」是虛擬歌單（P3.3 起帶 isVirtual），伺服器上的歌單不是。
        expect(playlists.map(item => Boolean(item.isVirtual))).toEqual([true, true, false, false]);
        expect(playlists[0].trackCount).toBe(NAVIDROME_RANDOM_SONGS.length);
        expect(playlists[1].trackCount).toBe(NAVIDROME_STARRED_SONGS.length);

        expect([...new Set((await requests(page, 'getAlbumList2')).map(request => `${request.target}:${request.offset}+${request.limit}`))])
            .toEqual(['alphabeticalByName:0+500', 'newest:0+500', 'recent:0+500']);
        for (const op of ['getPlaylists', 'getArtists', 'getRandomSongs', 'getStarred2']) {
            expect((await requests(page, op)).length, op).toBeGreaterThan(0);
        }
    });

    test('opening Navidrome entries resolves album, random, favorites, playlist and artist descriptors', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'navidrome');
        const openAndClose = async (id: string, key: string) => {
            expect(await open(page, id)).toBe(true);
            await expect.poll(async () => (await lastOpened(page))?.key).toBe(key);
            await closeCollection(page);
        };
        await openAndClose('navi-al-1', 'navidrome:album:navi-al-1');
        await showList(page, 'navidrome', 'playlists');
        await openAndClose('__navi_random__', 'navidrome:random:__navi_random__');
        await openAndClose('__navi_favorites__', 'navidrome:favorites:__navi_favorites__');
        await openAndClose('navi-pl-1', 'navidrome:playlist:navi-pl-1');
        expect(await lastOpened(page)).toMatchObject({ editable: true });
        await showList(page, 'navidrome', 'artists');
        await openAndClose('navi-ar-1', 'navidrome:artist:navi-ar-1');
    });

    test('the last section is remembered under folia_navidrome_last_section across remounts', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'navidrome', 'playlists');
        expect(await page.evaluate(() => localStorage.getItem('folia_navidrome_last_section'))).toBe('playlists');

        await page.evaluate(() => window.__homeProbe!.remount());
        await expect.poll(() => activeSection(page)).toBe('playlists');
        await expect.poll(() => itemIds(page)).toContain('__navi_random__');
    });
});

test.describe(`[${suite}] directory filter`, () => {
    test('the query filters the map by name or path; every term has to match; empty shows all', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'local');
        await showMap(page);
        expect(await mapIds(page)).toEqual(HOME_LOCAL_FOLDER_IDS);
        // 虛擬的「全部歌曲」不是資料夾：地圖上沒有路徑（不按路徑匹配、不進目錄樹的路徑規則）。
        const allSongs = (await mapItems(page)).find(item => item.id === HOME_ALL_SONGS_ID);
        expect(allSongs?.isVirtual).toBe(true);
        expect(allSongs?.path).toBeUndefined();
        // 可見文字不變：描述行仍是名稱「All Songs」，不是「Folder」（local-library 截圖基線鎖著它）。
        expect(allSongs?.description).toBe('All Songs');

        expect(await setQuery(page, 'alpha')).toBe(true);
        await expect.poll(() => mapIds(page)).toEqual([homeFolderId('Music/Alpha'), homeFolderId('Music/Alpha/Live')]);
        expect(await setQuery(page, 'music live')).toBe(true);
        await expect.poll(() => mapIds(page)).toEqual([homeFolderId('Music/Alpha/Live')]);
        expect(await setQuery(page, 'nothing-matches')).toBe(true);
        await expect.poll(() => mapIds(page)).toEqual([]);
        expect(await setQuery(page, '')).toBe(true);
        await expect.poll(() => mapIds(page)).toEqual(HOME_LOCAL_FOLDER_IDS);
        // 篩選只作用於地圖：滑條上的列表不變。
        expect(await visibleIds(page)).toEqual(HOME_LOCAL_FOLDER_IDS);
    });

    test('closing the map drops the query; reopening starts unfiltered', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        if (suite === 'bravais') {
            // 每面牆都註冊了當前頁過濾（設計稿 §7.6）：線上頁簽上也能過濾，過濾詞是目錄會話的 query；關閉目錄丟掉它。
            expect(await setQuery(page, 'owned')).toBe(true);
            await expect.poll(() => mapIds(page)).toEqual(['owned']);
            await hideMap(page);
            expect(await mapIds(page)).toEqual(['public', 'cloud', 'owned', 'big', 'same']);
            // 本地的目錄樹面板裡是同一個過濾（同一個目錄 query）。
            await showList(page, 'local');
            await showMap(page);
            expect(await setQuery(page, 'beta')).toBe(true);
            await expect.poll(() => mapIds(page)).toEqual([homeFolderId('Music/Beta')]);
            await hideMap(page);
            await showMap(page);
            expect(await mapIds(page)).toEqual(HOME_LOCAL_FOLDER_IDS);
            return;
        }
        await showMap(page);
        expect(await setQuery(page, 'owned')).toBe(true);
        await expect.poll(() => mapIds(page)).toEqual(['owned']);

        await hideMap(page);
        await showMap(page);
        expect(await mapIds(page)).toEqual(['public', 'cloud', 'owned', 'big', 'same']);
    });
});

test.describe(`[${suite}] directory batch`, () => {
    test('the batch scope starts empty and follows card order, not click order', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'local');
        await showBatch(page);
        expect(await batchScope(page)).toMatchObject({
            selectionType: 'folders',
            itemIds: [],
            trackIds: [],
            totalItemCount: HOME_LOCAL_FOLDER_IDS.length,
            actions: ['play', 'enqueue', 'create-playlist', 'remove', 'rescan-root', 'remove-root', 'clear-ignore'],
        });

        await batchSelect(page, [homeFolderId('Music/Beta')]);
        await batchSelect(page, [homeFolderId('Extra')]);
        const expectedTracks = homeLocalSongIds([...homeLocalSongsIn('Extra'), ...homeLocalSongsIn('Music/Beta')]);
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([homeFolderId('Extra'), homeFolderId('Music/Beta')]);
        expect((await batchScope(page))?.trackIds).toEqual(expectedTracks);

        await clearLog(page);
        expect(await runBatch(page, 'play')).toBe(true);
        expect(await runBatch(page, 'enqueue')).toBe(true);
        expect((await calls(page, 'playAll')).map(call => call.ids)).toEqual([expectedTracks.map(id => `local:${id}`)]);
        expect((await calls(page, 'addAllToQueue')).map(call => call.ids)).toEqual([expectedTracks.map(id => `local:${id}`)]);

        await batchSelect(page, [homeFolderId('Extra')], false);
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([homeFolderId('Music/Beta')]);
    });

    test('overlapping selections are de-duplicated and keep the first occurrence', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'local');
        await showBatch(page);
        await batchSelect(page, [homeFolderId('Music/Alpha'), HOME_ALL_SONGS_ID]);
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([HOME_ALL_SONGS_ID, homeFolderId('Music/Alpha')]);
        expect((await batchScope(page))?.trackIds).toEqual(homeLocalSongIds(HOME_LOCAL_SONGS.map(song => song.index)));

        await clearLog(page);
        await runBatch(page, 'play');
        expect((await calls(page, 'playAll'))[0].ids).toEqual(localKeys(HOME_LOCAL_SONGS.map(song => song.index)));
    });

    test('select-all takes only the filtered cards, and the selection outlives the query', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'local');
        await showBatch(page);
        await setQuery(page, 'alpha');
        await expect.poll(() => mapIds(page)).toEqual([homeFolderId('Music/Alpha'), homeFolderId('Music/Alpha/Live')]);

        await batchSelectAll(page);
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([homeFolderId('Music/Alpha'), homeFolderId('Music/Alpha/Live')]);
        expect(await batchScope(page)).toMatchObject({
            trackIds: homeLocalSongIds([...homeLocalSongsIn('Music/Alpha'), ...homeLocalSongsIn('Music/Alpha/Live')]),
            totalItemCount: 2,
        });

        await setQuery(page, '');
        await expect.poll(async () => (await batchScope(page))?.totalItemCount).toBe(HOME_LOCAL_FOLDER_IDS.length);
        expect((await batchScope(page))?.itemIds).toEqual([homeFolderId('Music/Alpha'), homeFolderId('Music/Alpha/Live')]);

        await batchSelectAll(page, false);
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([]);
    });

    test('create playlist writes a local playlist with the scope\'s songs in order', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'local');
        await showBatch(page);
        await batchSelect(page, [homeFolderId('Music/Beta'), homeFolderId('Extra')]);
        await expect.poll(async () => (await batchScope(page))?.itemIds).toHaveLength(2);
        await clearLog(page);

        expect(await runBatch(page, 'create-playlist', 'Batch Mix')).toBe(true);
        expect(await calls(page, 'refreshLocalSongs')).toHaveLength(1);
        await expect.poll(async () => (await localPlaylists(page)).find(playlist => playlist.name === 'Batch Mix')?.songIds)
            .toEqual(homeLocalSongIds([...homeLocalSongsIn('Extra'), ...homeLocalSongsIn('Music/Beta')]));

        await hideMap(page);
        // 新建的歌單出現在 Folia 頁（TUI 沒有這一頁：只看上面儲存裡的歌單）。
        if (hasFolia(suite)) {
            await showList(page, 'folia');
            await expect.poll(async () => (await items(page)).map(item => item.name)).toContain('Batch Mix');
        }
    });

    test('albums and artists offer play, enqueue and create playlist only; the Folia playlists have no batch', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        for (const section of ['albums', 'artists'] as const) {
            await showList(page, 'local', section);
            await showBatch(page);
            expect(await batchScope(page)).toMatchObject({ selectionType: section, actions: ['play', 'enqueue', 'create-playlist'] });
            expect(await page.evaluate(() => window.__homeProbe!.directoryNodes())).toEqual([]);
            await hideMap(page);
        }
        // 歌單（Folia 頁；TUI 沒有這一頁）沒有批次。
        if (hasFolia(suite)) {
            await showList(page, 'folia');
            expect(await page.evaluate(() => window.__homeProbe!.batchAvailable())).toBe(false);
        }
        await showList(page, 'local', 'albums');
        await showBatch(page);
        const [first, second] = await mapIds(page);
        await batchSelect(page, [second, first]);
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([first, second]);
    });

    test('removing a folder whose subfolders are not selected deletes only its own songs', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'local');
        await showBatch(page);
        await batchSelect(page, [homeFolderId('Music/Alpha')]);
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([homeFolderId('Music/Alpha')]);
        await clearLog(page);

        expect(await runBatch(page, 'remove')).toBe(true);
        expect(await serviceCalls(page)).toEqual([
            { name: 'deleteSongsByIds', args: [homeLocalSongIds(homeLocalSongsIn('Music/Alpha'))] },
        ]);
        await expect.poll(() => localSongIds(page)).toEqual(homeLocalSongIds([4, 5, 6, 7, 8]));
    });

    test('removing a folder together with all its subfolders removes the top folder', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'local');
        await showBatch(page);
        await batchSelect(page, [homeFolderId('Music/Alpha'), homeFolderId('Music/Alpha/Live')]);
        await expect.poll(async () => (await batchScope(page))?.itemIds).toHaveLength(2);
        await clearLog(page);

        expect(await runBatch(page, 'remove')).toBe(true);
        expect(await serviceCalls(page)).toEqual([
            { name: 'deleteFolderSongs', args: ['Music/Alpha'] },
            { name: 'deleteSongsByIds', args: [homeLocalSongIds([1, 2, 3, 4, 5])] },
        ]);
        await expect.poll(() => localSongIds(page)).toEqual(homeLocalSongIds([6, 7, 8]));
        // 刪掉的子目錄在掃描快照裡記為忽略，目錄樹裡能「恢復並重掃」。
        await expect.poll(async () => (await page.evaluate(() => window.__homeProbe!.directoryNodes()))
            .find(node => node.path === 'Music/Alpha')?.ignored).toBe(true);
    });

    test('All Songs is never removed as a folder; its songs are removed by id', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'local');
        await showBatch(page);
        await batchSelect(page, [HOME_ALL_SONGS_ID]);
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([HOME_ALL_SONGS_ID]);
        await clearLog(page);

        expect(await runBatch(page, 'remove')).toBe(true);
        expect(await serviceCalls(page)).toEqual([
            { name: 'deleteSongsByIds', args: [homeLocalSongIds(HOME_LOCAL_SONGS.map(song => song.index))] },
        ]);
        await expect.poll(() => localSongIds(page)).toEqual([]);
    });

    test('a fully selected top-level folder is removed through its root path', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'local');
        await showBatch(page);
        await batchSelect(page, [homeFolderId('Extra')]);
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([homeFolderId('Extra')]);
        await clearLog(page);

        expect(await runBatch(page, 'remove')).toBe(true);
        expect(await serviceCalls(page)).toEqual([
            { name: 'deleteFolderSongs', args: ['Extra'] },
            { name: 'deleteSongsByIds', args: [homeLocalSongIds(homeLocalSongsIn('Extra'))] },
        ]);
        await expect.poll(() => localSongIds(page)).toEqual(homeLocalSongIds([1, 2, 3, 4, 5, 6, 7]));
        await expect.poll(async () => (await page.evaluate(() => window.__homeProbe!.directoryNodes())).map(node => node.path))
            .not.toContain('Extra');
    });

    test('rescan root, remove root and clear ignore reach their services and refresh the library', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'local');
        await showBatch(page);
        expect((await page.evaluate(() => window.__homeProbe!.directoryNodes())).filter(node => node.depth === 0).map(node => node.path))
            .toEqual(['Extra', 'Music']);
        expect((await page.evaluate(() => window.__homeProbe!.directoryNodes())).find(node => node.path === HOME_LOCAL_IGNORED_FOLDER)?.ignored)
            .toBe(true);
        await clearLog(page);

        expect(await runBatch(page, 'rescan-root', 'Music')).toBe(true);
        expect(await serviceCalls(page)).toEqual([{ name: 'resyncFolder', args: ['Music'] }]);
        expect(await calls(page, 'refreshLocalSongs')).toHaveLength(1);
        await clearLog(page);

        expect(await runBatch(page, 'clear-ignore', HOME_LOCAL_IGNORED_FOLDER)).toBe(true);
        expect(await serviceCalls(page)).toEqual([{ name: 'clearFolderIgnore', args: [HOME_LOCAL_IGNORED_FOLDER] }]);
        expect(await calls(page, 'refreshLocalSongs')).toHaveLength(1);
        await clearLog(page);

        expect(await runBatch(page, 'remove-root', 'Music')).toBe(true);
        expect((await serviceCalls(page))[0]).toEqual({ name: 'removeImportedRoot', args: ['Music'] });
        expect(await calls(page, 'refreshLocalSongs')).toHaveLength(1);
        await expect.poll(() => localSongIds(page)).toEqual(homeLocalSongIds(homeLocalSongsIn('Extra')));
    });
});

test.describe(`[${suite}] directory commands`, () => {
    // 目錄命令只在目錄可互動時出現（網格：GridMap 開啟時註冊 directory surface；TUI 的目錄列表一直註冊），
    // 能不能做與批次面板的按鈕同源。
    test('directory commands exist only while the directory is open and follow what the section supports', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        const closedCommands = suite === 'grid' ? [] : ['directory-manage-hidden'];
        await expect.poll(() => scopeCommands(page)).toEqual(closedCommands);
        await showMap(page);
        // 線上歌單沒有批次，可隱藏：只有「管理隱藏」。
        await expect.poll(() => scopeCommands(page)).toEqual(['directory-manage-hidden']);
        await hideMap(page);
        await expect.poll(() => scopeCommands(page)).toEqual(closedCommands);

        await showList(page, 'local');
        await showMap(page);
        await expect.poll(() => scopeCommands(page)).toEqual(['directory-select-all']);
        expect(await openPanel(page)).toBe(true);
        await batchSelect(page, [homeFolderId('Extra')]);
        await expect.poll(() => scopeCommands(page)).toEqual([
            ...BATCH_SELECTION_COMMANDS,
            'directory-remove-selection',
            'directory-select-all',
            'directory-clear-selection',
        ]);
        await hideMap(page);
        await expect.poll(() => scopeCommands(page)).toEqual(suite === 'grid' ? [] : ['directory-select-all']);

        // 專輯：沒有刪除。
        await showList(page, 'local', 'albums');
        await showBatch(page);
        const [firstAlbum] = await mapIds(page);
        await batchSelect(page, [firstAlbum]);
        await expect.poll(() => scopeCommands(page)).toEqual([
            ...BATCH_SELECTION_COMMANDS,
            'directory-select-all',
            'directory-clear-selection',
        ]);
        await hideMap(page);

        // 歌單（Folia 頁；TUI 沒有這一頁）：沒有批次，可隱藏。
        if (hasFolia(suite)) {
            await showList(page, 'folia');
            await showMap(page);
            await expect.poll(() => scopeCommands(page)).toEqual(['directory-manage-hidden']);
        }
    });

    test('select-all from the palette opens the batch panel on the filtered cards; clear empties the selection', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'local');
        await showMap(page);
        await setQuery(page, 'alpha');
        await expect.poll(() => mapIds(page)).toEqual([homeFolderId('Music/Alpha'), homeFolderId('Music/Alpha/Live')]);

        expect(await runDirectoryCommand(page, 'directory-select-all')).toBe(true);
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([homeFolderId('Music/Alpha'), homeFolderId('Music/Alpha/Live')]);
        expect(await getQuery(page)).toBe('alpha');

        expect(await runDirectoryCommand(page, 'directory-clear-selection')).toBe(true);
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([]);
        await expect.poll(() => scopeCommands(page)).toEqual(['directory-select-all']);
    });

    test('create playlist from the palette takes the typed name and refuses an empty one', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'local');
        await showBatch(page);
        await batchSelect(page, [homeFolderId('Music/Beta'), homeFolderId('Extra')]);
        await expect.poll(() => directoryCommands(page)).toContain('directory-create-playlist');
        await clearLog(page);

        expect(await runDirectoryCommand(page, 'directory-create-playlist', '   ')).toBe(false);
        expect(await runDirectoryCommand(page, 'directory-create-playlist', 'Palette Mix')).toBe(true);
        await expect.poll(async () => (await localPlaylists(page)).find(playlist => playlist.name === 'Palette Mix')?.songIds)
            .toEqual(homeLocalSongIds([...homeLocalSongsIn('Extra'), ...homeLocalSongsIn('Music/Beta')]));
        expect(await calls(page, 'refreshLocalSongs')).toHaveLength(1);
    });

    test('manage hidden from the palette enters the hidden view and leaves it again', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showMap(page);
        await expect.poll(() => scopeCommands(page)).toEqual(['directory-manage-hidden']);

        expect(await runDirectoryCommand(page, 'directory-manage-hidden')).toBe(true);
        await expect.poll(() => hiddenView(page)).toBe('manage');
        expect(await toggleHidden(page, 'owned')).toBe(true);
        await expect.poll(async () => (await mapItems(page)).find(item => item.id === 'owned')?.hidden).toBe(true);

        expect(await runDirectoryCommand(page, 'directory-manage-hidden')).toBe(true);
        await expect.poll(() => hiddenView(page)).toBe('browse');
        await expect.poll(() => mapIds(page)).toEqual(['public', 'cloud', 'big', 'same']);
    });
});

test.describe(`[${suite}] hidden items`, () => {
    test('a hidden playlist leaves the slider, the map and map search; unhiding restores it', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showMap(page);
        expect(await toggleHidden(page, 'owned')).toBe(true);

        await expect.poll(() => visibleIds(page)).toEqual(['public', 'cloud', 'big', 'same']);
        expect(await itemById(page, 'owned')).toMatchObject({ hidden: true, hideable: true });
        await expect.poll(() => mapIds(page)).toEqual(['public', 'cloud', 'big', 'same']);
        expect(await storedHidden(page)).toEqual({ [`online:${A}`]: ['owned'] });
        // bravais 的線上頁籤沒有目錄過濾（首頁不註冊過濾）。
        if (suite !== 'bravais') {
            await setQuery(page, 'owned');
            await expect.poll(() => mapIds(page)).toEqual([]);
            await setQuery(page, '');
        }

        expect(await toggleHidden(page, 'owned')).toBe(true);
        await expect.poll(() => visibleIds(page)).toEqual(['public', 'cloud', 'owned', 'big', 'same']);
        await expect.poll(() => mapIds(page)).toEqual(['public', 'cloud', 'owned', 'big', 'same']);
        expect(await storedHidden(page)).toEqual({ [`online:${A}`]: [] });
    });

    test('a hidden card cannot be opened from the slider', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showMap(page);
        await toggleHidden(page, 'owned');
        await expect.poll(() => visibleIds(page)).not.toContain('owned');
        await hideMap(page);
        expect(await open(page, 'owned')).toBe(false);
        expect(await opened(page)).toEqual([]);
    });

    test('the manage view shows everything with hidden flags, or only the hidden ones', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showMap(page);
        await toggleHidden(page, 'owned');
        await toggleHidden(page, 'big');
        await expect.poll(() => mapIds(page)).toEqual(['public', 'cloud', 'same']);

        expect(await setHiddenView(page, 'manage')).toBe(true);
        await expect.poll(async () => (await mapItems(page)).map(item => [item.id, item.hidden])).toEqual([
            ['public', false],
            ['cloud', false],
            ['owned', true],
            ['big', true],
            ['same', false],
        ]);
        expect(await setHiddenView(page, 'manage-hidden-only')).toBe(true);
        await expect.poll(() => mapIds(page)).toEqual(['owned', 'big']);
        expect(await setHiddenView(page, 'browse')).toBe(true);
        await expect.poll(() => mapIds(page)).toEqual(['public', 'cloud', 'same']);
    });

    test('hidden ids are scoped per provider, local library and Navidrome', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showMap(page);
        await toggleHidden(page, 'same');
        await expect.poll(() => visibleIds(page)).not.toContain('same');
        await hideMap(page);

        expect(await switchProvider(page, B)).toBe(true);
        await expect.poll(() => itemIds(page)).toEqual(playlistIds(B));
        expect(await visibleIds(page)).toEqual(['same']);
        expect(await itemById(page, 'same')).toMatchObject({ hidden: false });

        // 本地這一個作用域裡可隱藏的只有歌單，它們現在在 Folia 頁（沿用 local 作用域）；TUI 沒有這一頁，這一段不走。
        let localPlaylistId: string | null = null;
        if (hasFolia(suite)) {
            await showList(page, 'folia');
            const foliaPlaylists = await items(page);
            const playlistId = foliaPlaylists.find(item => item.name === HOME_LOCAL_PLAYLIST.name)!.id;
            await showMap(page);
            expect(await toggleHidden(page, playlistId)).toBe(true);
            await expect.poll(() => visibleIds(page)).toEqual(foliaPlaylists.filter(item => item.id !== playlistId).map(item => item.id));
            await hideMap(page);
            localPlaylistId = playlistId;
        }

        await showList(page, 'navidrome', 'playlists');
        await showMap(page);
        expect(await toggleHidden(page, '__navi_random__')).toBe(true);
        await expect.poll(() => visibleIds(page)).toEqual(['__navi_favorites__', 'navi-pl-1', 'navi-pl-2']);
        await hideMap(page);

        expect(await storedHidden(page)).toEqual({
            [`online:${A}`]: ['same'],
            ...(localPlaylistId ? { local: [localPlaylistId] } : {}),
            navidrome: ['__navi_random__'],
        });

        await setTab(page, 'playlist');
        expect(await switchProvider(page, A)).toBe(true);
        await expect.poll(() => visibleIds(page)).toEqual(['public', 'cloud', 'owned', 'big']);
    });

    test('hiding survives a remount; folders, albums and artists cannot be hidden', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showMap(page);
        await toggleHidden(page, 'owned');
        await expect.poll(() => visibleIds(page)).not.toContain('owned');
        await hideMap(page);

        await page.evaluate(() => window.__homeProbe!.remount());
        await expect.poll(() => itemIds(page)).toEqual(['public', 'cloud', 'owned', 'big', 'same']);
        await expect.poll(() => visibleIds(page)).toEqual(['public', 'cloud', 'big', 'same']);

        for (const section of ['folders', 'albums', 'artists']) {
            await showList(page, 'local', section);
            await showMap(page);
            const [first] = await mapIds(page);
            expect(await toggleHidden(page, first), section).toBe(false);
            await hideMap(page);
        }
        expect(await storedHidden(page)).toEqual({ [`online:${A}`]: ['owned'] });
    });

    test('batch-capable sections have nothing hideable and hideable lists have no batch', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        expect(await page.evaluate(() => window.__homeProbe!.batchAvailable())).toBe(false);
        for (const section of ['folders', 'albums', 'artists']) {
            await showList(page, 'local', section);
            expect(await page.evaluate(() => window.__homeProbe!.batchAvailable()), section).toBe(true);
            expect((await items(page)).some(item => item.hideable), section).toBe(false);
        }
        await showList(page, 'navidrome', 'playlists');
        expect(await page.evaluate(() => window.__homeProbe!.batchAvailable())).toBe(false);
    });
});

test.describe(`[${suite}] imports`, () => {
    test('folder import calls the import service and refreshes the library', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'local');
        await clearLog(page);

        expect(await page.evaluate(() => window.__homeProbe!.runAction('import-folder'))).toBe(true);
        await expect.poll(() => serviceCalls(page)).toEqual([{ name: 'importFolder', args: [] }]);
        await expect.poll(() => calls(page, 'refreshLocalSongs')).toHaveLength(1);
        await expect.poll(() => itemIds(page)).toContain(homeFolderId('Imported'));
    });

    test('refresh re-syncs all roots and refreshes the library', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        await showList(page, 'local');
        await clearLog(page);

        expect(await page.evaluate(() => window.__homeProbe!.runAction('refresh-folders'))).toBe(true);
        await expect.poll(() => serviceCalls(page)).toEqual([{ name: 'resyncAllFolders', args: [] }]);
        await expect.poll(() => calls(page, 'refreshLocalSongs')).toHaveLength(1);
    });

    // 匯入先開預覽對話方塊（讀檔案、說出認回幾首），點了「匯入」才寫歌單；結果由對話方塊自己在全域性提示通道上報。
    test('a playlist file import previews the file, then creates a playlist from matching paths and reports the result', async ({ mount, page }) => {
        await mountHome(mount, page, suite);
        // 匯入歌單檔案搬到了 Folia 頁；TUI 沒有這一頁，它的本地列表仍接這個檔案。
        await showList(page, hasFolia(suite) ? 'folia' : 'local');
        await clearLog(page);
        const dialog = page.locator('[data-folia-file-dialog="import"]');
        // 與在檔案選擇框裡選中這個檔案一樣；對話方塊關掉之前這次匯入不返回，所以不在這裡等它。
        const startImport = async (name: string, lines: string[]) => {
            const done = page.evaluate(
                ([fileName, text]) => window.__homeProbe!.importPlaylistFile(fileName, text),
                [name, ['#EXTM3U', ...lines].join('\n')] as const,
            );
            await expect(dialog).toHaveAttribute('data-folia-file-state', 'm3u');
            // 包一層：async 函式直接返回 Promise 會被一併等掉。
            return { done };
        };
        const confirm = page.locator('[data-folia-file-action="confirm"]');
        const toasts = async () => (await calls(page, 'toast')).map(call => ({ status: call.status, text: call.text }));

        const road = await startImport('road.m3u8', ['#PLAYLIST:Road Trip', localFilePath(6), localFilePath(1)]);
        await expect(dialog.getByRole('textbox')).toHaveValue('Road Trip');
        await expect(dialog).toContainText('The file has 2 paths; 2 match a song in the library');
        // 點確認之前什麼都沒寫。
        expect((await localPlaylists(page)).some(playlist => playlist.name === 'Road Trip')).toBe(false);
        await confirm.click();
        expect(await road.done).toBe(true);
        await expect(dialog).toHaveCount(0);
        expect(await toasts()).toEqual([{ status: 'success', text: 'Imported playlist "Road Trip": 2 in total' }]);
        // 首頁動作不再另發一條。
        expect(await calls(page, 'statusMessage')).toEqual([]);
        expect(await calls(page, 'refreshLocalSongs')).toHaveLength(1);
        await expect.poll(async () => (await localPlaylists(page)).find(playlist => playlist.name === 'Road Trip')?.songIds)
            .toEqual(homeLocalSongIds([6, 1]));
        if (hasFolia(suite)) await expect.poll(async () => (await items(page)).map(item => item.name)).toContain('Road Trip');
        await clearLog(page);

        // 只認回一部分：預覽裡說出幾條認不回，匯入的是認回的那幾首。
        const partial = await startImport('partial.m3u8', ['#PLAYLIST:Partial', localFilePath(2), 'Missing/nowhere.mp3']);
        await expect(dialog).toContainText('The file has 2 paths; 1 match a song in the library');
        await expect(dialog).toContainText('1 paths match nothing, or more than one song, and will not be imported.');
        await confirm.click();
        expect(await partial.done).toBe(true);
        expect(await toasts()).toEqual([{ status: 'success', text: 'Imported playlist "Partial": 1 in total' }]);
        await expect.poll(async () => (await localPlaylists(page)).find(playlist => playlist.name === 'Partial')?.songIds)
            .toEqual(homeLocalSongIds([2]));
        await clearLog(page);

        // 一首都認不回：預覽照實說，不讓匯入；關掉之後什麼都沒寫、也不報結果。
        const none = await startImport('none.m3u8', ['Missing/nowhere.mp3']);
        await expect(dialog).toContainText('There is nothing to import.');
        await expect(confirm).toBeDisabled();
        const before = (await localPlaylists(page)).length;
        await page.locator('[data-folia-file-action="cancel"]').click();
        expect(await none.done).toBe(true);
        await expect(dialog).toHaveCount(0);
        expect(await toasts()).toEqual([]);
        expect(await calls(page, 'statusMessage')).toEqual([]);
        expect(await calls(page, 'refreshLocalSongs')).toHaveLength(0);
        expect((await localPlaylists(page)).length).toBe(before);
    });
});
}

test.describe('[grid-only] directory interactions', () => {
    // P3.1 保留 isVirtual 後這張卡的第二行一度變成「Folder」、地圖卡丟了「本目錄 N 首」；這條把可見文字釘住。
    test('the virtual All Songs card reads "All Songs" under its title on the slider and in the map', async ({ mount, page }) => {
        await mountHome(mount, page);
        await showList(page, 'local');
        const infoTitle = page.locator('h3.text-2xl', { hasText: /^All Songs$/ });
        await expect(infoTitle).toHaveCount(1);
        await expect(infoTitle.locator('xpath=following-sibling::p[1]')).toHaveText(`${HOME_LOCAL_SONGS.length} Tracks • All Songs`);

        await showMap(page);
        const allSongsCard = page.locator('[data-ponder-page-scope="local-grid-map-page"] .theme-polaroid-card')
            .filter({ hasText: `${HOME_LOCAL_SONGS.length} tracks in this folder` })
            .filter({ hasText: 'All Songs' });
        await expect(allSongsCard).toHaveCount(1);
        expect((await allSongsCard.innerText()).split(/\r?\n/).map(line => line.trim()).filter(Boolean))
            .toEqual(['All Songs', 'All Songs', `${HOME_LOCAL_SONGS.length} tracks in this folder`]);
    });

    test('the map button opens GridMap; Escape clears the query before it closes the map', async ({ mount, page }) => {
        await mountHome(mount, page);
        await showList(page, 'local');
        await page.getByRole('button', { name: 'All', exact: true }).click();
        await expect.poll(() => isMapOpen(page)).toBe(true);
        await expect.poll(() => getQuery(page)).toBe('');

        await setQuery(page, 'alpha');
        await expect.poll(() => mapIds(page)).toHaveLength(2);
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.keyboard.press('Escape');
        await expect.poll(() => getQuery(page)).toBe('');
        expect(await isMapOpen(page)).toBe(true);
        await page.keyboard.press('Escape');
        await expect.poll(() => isMapOpen(page)).toBe(false);
    });

    test('in batch mode the tree checkbox and a card click select, and the panel button plays the scope', async ({ mount, page }) => {
        await mountHome(mount, page);
        await showList(page, 'local');
        await showMap(page);
        await page.locator('button[class*="group/grid-title"]').click();
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([]);

        await page.locator('button[role="checkbox"][title="Music/Beta"]').click();
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([homeFolderId('Music/Beta')]);
        // 卡片在批次面板下面露出的部分不一定能點到中心：直接派發 click（卡片的 onClick 就是批選切換）。
        await page.locator('[data-ponder-page-scope="local-grid-map-page"] .theme-polaroid-card', { hasText: 'Extra' }).dispatchEvent('click');
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([homeFolderId('Extra'), homeFolderId('Music/Beta')]);

        await clearLog(page);
        await page.getByRole('button', { name: 'Play 3 songs' }).click();
        await expect.poll(async () => (await calls(page, 'playAll')).map(call => call.ids))
            .toEqual([localKeys([...homeLocalSongsIn('Extra'), ...homeLocalSongsIn('Music/Beta')])]);
    });

    test('removing from the panel and removing a root both ask for confirmation first', async ({ mount, page }) => {
        await mountHome(mount, page);
        await showList(page, 'local');
        await showBatch(page);
        await page.locator('button[role="checkbox"][title="Music/Beta"]').click();
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([homeFolderId('Music/Beta')]);
        await clearLog(page);

        await page.getByRole('button', { name: 'Remove from library' }).click();
        await page.waitForTimeout(300);
        expect(await serviceCalls(page)).toEqual([]);
        await page.getByRole('button', { name: 'Remove from library' }).last().click();
        await expect.poll(() => serviceCalls(page)).toEqual([
            { name: 'deleteFolderSongs', args: ['Music/Beta'] },
            { name: 'deleteSongsByIds', args: [homeLocalSongIds(homeLocalSongsIn('Music/Beta'))] },
        ]);
        await clearLog(page);

        await page.locator('button[title="Remove imported root"]').first().click();
        await page.waitForTimeout(300);
        expect(await serviceCalls(page)).toEqual([]);
        await page.getByRole('button', { name: 'Remove imported root' }).last().click();
        await expect.poll(async () => (await serviceCalls(page))[0]).toEqual({ name: 'removeImportedRoot', args: ['Extra'] });
    });

    test('play from the palette reaches the playback port with the same songs as the panel button', async ({ mount, page }) => {
        await mountHome(mount, page);
        await showList(page, 'local');
        await showMap(page);
        await page.locator('button[class*="group/grid-title"]').click();
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([]);
        await page.locator('button[role="checkbox"][title="Music/Beta"]').click();
        await page.locator('[data-ponder-page-scope="local-grid-map-page"] .theme-polaroid-card', { hasText: 'Extra' }).dispatchEvent('click');
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([homeFolderId('Extra'), homeFolderId('Music/Beta')]);
        await clearLog(page);

        expect(await runDirectoryCommand(page, 'directory-play-selection')).toBe(true);
        await expect.poll(async () => (await calls(page, 'playAll')).length).toBe(1);
        await page.getByRole('button', { name: 'Play 3 songs' }).click();
        await expect.poll(async () => (await calls(page, 'playAll')).length).toBe(2);
        const [fromPalette, fromPanel] = (await calls(page, 'playAll')).map(call => call.ids);
        expect(fromPalette).toEqual(fromPanel);
        expect(fromPalette).toEqual(localKeys([...homeLocalSongsIn('Extra'), ...homeLocalSongsIn('Music/Beta')]));
    });

    test('remove from the palette asks for the same confirmation as the panel button', async ({ mount, page }) => {
        await mountHome(mount, page);
        await showList(page, 'local');
        await showBatch(page);
        await page.locator('button[role="checkbox"][title="Music/Beta"]').click();
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([homeFolderId('Music/Beta')]);
        await clearLog(page);

        expect(await runDirectoryCommand(page, 'directory-remove-selection')).toBe(true);
        await page.waitForTimeout(300);
        expect(await serviceCalls(page)).toEqual([]);
        await page.getByRole('button', { name: 'Remove from library' }).last().click();
        await expect.poll(() => serviceCalls(page)).toEqual([
            { name: 'deleteFolderSongs', args: ['Music/Beta'] },
            { name: 'deleteSongsByIds', args: [homeLocalSongIds(homeLocalSongsIn('Music/Beta'))] },
        ]);
    });

    test('the eye button on a card hides it while the hide editor is on', async ({ mount, page }) => {
        await mountHome(mount, page);
        await showMap(page);
        expect(await setHiddenView(page, 'manage')).toBe(true);
        await page.locator('.theme-polaroid-card', { hasText: 'Owned Playlist' }).getByTitle('Hide playlist').click();
        await expect.poll(() => storedHidden(page)).toEqual({ [`online:${A}`]: ['owned'] });
        await expect.poll(async () => (await mapItems(page)).find(item => item.id === 'owned')?.hidden).toBe(true);
        expect(await visibleIds(page)).not.toContain('owned');
    });
});

// ---- 在兩套 suite 之間切換（P3.4） ----
// 首頁資料與目錄會話的壽命跟語義走：換 suite 不重新請求；目錄會話（篩選詞、選擇、管理隱藏檢視）跟著
// 「目錄開啟 / 關閉」，換 suite 不丟，關閉目錄在兩套裡都丟掉會話。
const tuiHome = (page: Page) => page.locator('[data-library-home="tui"]');
const tuiRows = (page: Page) => tuiHome(page).locator('[data-tui-home-row]');
const tuiRowOf = (page: Page, itemId: string) => tuiHome(page).locator(`[data-library-entry="${itemId}"]`);
const focusedTuiRow = (page: Page) => tuiHome(page).locator('[data-tui-home-row][aria-selected="true"]');
const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
const playAllIds = async (page: Page) => (await calls(page, 'playAll')).map(call => call.ids);
const ALPHA = homeFolderId('Music/Alpha');
const LIVE = homeFolderId('Music/Alpha/Live');
const BETA = homeFolderId('Music/Beta');
const EXTRA = homeFolderId('Extra');

test.describe('[switch] grid and TUI share the home', () => {
    test('filter and selection made in GridMap carry over to the TUI and back; batch play is the same; nothing is refetched', async ({ mount, page }) => {
        await mountHome(mount, page);
        await showList(page, 'local');
        await showMap(page);
        expect(await setQuery(page, 'music')).toBe(true);
        await expect.poll(() => mapIds(page)).toEqual([ALPHA, LIVE, BETA]);
        expect(await openPanel(page)).toBe(true);
        await batchSelect(page, [BETA, ALPHA]);
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([ALPHA, BETA]);
        await clearLog(page);
        expect(await runBatch(page, 'play')).toBe(true);
        const gridPlay = await playAllIds(page);
        expect(gridPlay).toEqual([localKeys([...homeLocalSongsIn('Music/Alpha'), ...homeLocalSongsIn('Music/Beta')])]);
        await clearLog(page);

        await setSuite(page, 'tui');
        await expect.poll(() => getQuery(page)).toBe('music');
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([ALPHA, BETA]);
        expect(await mapIds(page)).toEqual([ALPHA, LIVE, BETA]);
        await expect(tuiHome(page).locator('[data-tui-filter]')).toContainText('music');
        expect(await runBatch(page, 'play')).toBe(true);
        // TUI 的鍵：Ctrl+Enter 播放選中的範圍，與網格的面板按鈕同一份歌。
        await blur(page);
        await page.keyboard.press('Control+Enter');
        await expect.poll(() => playAllIds(page)).toEqual([...gridPlay, ...gridPlay]);
        expect(await page.evaluate(() => window.__homeProbe!.requests())).toEqual([]);
        expect(await serviceCalls(page)).toEqual([]);

        await setSuite(page, 'grid');
        // 網格掛載時目錄還開著、會話有篩選與選擇：GridMap 與批次面板直接開著把它們顯示出來。
        await expect.poll(() => isMapOpen(page)).toBe(true);
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([ALPHA, BETA]);
        expect(await getQuery(page)).toBe('music');
        expect(await mapIds(page)).toEqual([ALPHA, LIVE, BETA]);
        expect(await page.evaluate(() => window.__homeProbe!.requests())).toEqual([]);
    });

    test('switching suites on the home requests nothing again: favorite albums, radio feed, Navidrome overview', async ({ mount, page }) => {
        await mountHome(mount, page);
        for (const tab of ['albums', 'radio', 'navidrome'] as const) {
            await showList(page, tab);
            await expect.poll(() => page.evaluate(() => window.__homeProbe!.isLoading())).toBe(false);
            const before = await itemIds(page);
            await page.waitForTimeout(200);
            await clearLog(page);

            await setSuite(page, 'tui');
            await expect.poll(() => itemIds(page)).toEqual(before);
            await setSuite(page, 'grid');
            await expect.poll(() => itemIds(page)).toEqual(before);
            await page.waitForTimeout(200);
            expect(await page.evaluate(() => window.__homeProbe!.requests()), tab).toEqual([]);
        }
    });

    test('closing the directory drops the query and the selection in both suites', async ({ mount, page }) => {
        await mountHome(mount, page, 'tui');
        await showList(page, 'local');
        expect(await setQuery(page, 'alpha')).toBe(true);
        await expect.poll(() => mapIds(page)).toEqual([ALPHA, LIVE]);
        await batchSelect(page, [ALPHA]);
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([ALPHA]);
        await hideMap(page);
        expect((await batchScope(page))?.itemIds).toEqual([]);

        // 關掉之後還是空會話：切到網格時地圖不會自己開啟。
        await setSuite(page, 'grid');
        await page.waitForTimeout(200);
        expect(await isMapOpen(page)).toBe(false);

        await showMap(page);
        expect(await setQuery(page, 'beta')).toBe(true);
        await expect.poll(() => mapIds(page)).toEqual([BETA]);
        await hideMap(page);
        await setSuite(page, 'tui');
        await expect.poll(() => getQuery(page)).toBe('');
        expect(await mapIds(page)).toEqual(HOME_LOCAL_FOLDER_IDS);
    });
});

test.describe('[tui-only] directory keys', () => {
    test('Insert selects and moves down, Ctrl+A selects the filtered rows, Ctrl+Enter plays the selection or the focused row', async ({ mount, page }) => {
        await mountHome(mount, page, 'tui');
        await showList(page, 'local');
        await expect(tuiRowOf(page, EXTRA)).toHaveCount(1);
        await tuiRowOf(page, EXTRA).click();
        await expect(tuiRowOf(page, EXTRA)).toHaveAttribute('aria-selected', 'true');
        await blur(page);

        await page.keyboard.press('Insert');
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([EXTRA]);
        // 下一行是沒有直屬歌曲的 Music：Insert 選中它下面顯示著的全部資料夾。
        await expect(focusedTuiRow(page)).toHaveAttribute('data-tui-home-key', /^node:/);
        await page.keyboard.press('Insert');
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([EXTRA, ALPHA, LIVE, BETA]);

        await clearLog(page);
        await page.keyboard.press('Control+Enter');
        await expect.poll(() => playAllIds(page)).toEqual([localKeys([
            ...homeLocalSongsIn('Extra'), ...homeLocalSongsIn('Music/Alpha'), ...homeLocalSongsIn('Music/Alpha/Live'), ...homeLocalSongsIn('Music/Beta'),
        ])]);

        await page.keyboard.press('Control+a');
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual(HOME_LOCAL_FOLDER_IDS);

        // Esc（沒有篩選詞時）關閉目錄：選擇丟掉。之後 Ctrl+Enter 播放焦點那一行，Ctrl+Shift+Enter 入隊。
        await page.keyboard.press('Escape');
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([]);
        await tuiRowOf(page, BETA).click();
        await blur(page);
        await clearLog(page);
        await page.keyboard.press('Control+Enter');
        await expect.poll(() => playAllIds(page)).toEqual([localKeys(homeLocalSongsIn('Music/Beta'))]);
        // 批次動作同一時間只做一個：等播放做完（批次控制器不再忙）再入隊。
        await expect(tuiHome(page).locator('[data-tui-busy]')).toHaveCount(0);
        await page.keyboard.press('Control+Shift+Enter');
        await expect.poll(async () => (await calls(page, 'addAllToQueue')).map(call => call.ids)).toEqual([localKeys(homeLocalSongsIn('Music/Beta'))]);
    });

    test('the folder tree folds with arrows; Enter opens the TUI collection and Back returns with the focus kept', async ({ mount, page }) => {
        await mountHome(mount, page, 'tui');
        await showList(page, 'local');
        await tuiRowOf(page, ALPHA).click();
        await blur(page);
        await page.keyboard.press('ArrowLeft');
        await expect(tuiRowOf(page, LIVE)).toHaveCount(0);
        await page.keyboard.press('ArrowRight');
        await expect(tuiRowOf(page, LIVE)).toHaveCount(1);

        await page.keyboard.press('Enter');
        await expect.poll(async () => (await lastOpened(page))?.key).toBe(`local:folder:${ALPHA}`);
        await expect(page.locator('[data-library-renderer="tui"]')).toHaveCount(1);
        await page.waitForTimeout(250);
        await page.locator('[data-library-renderer="tui"]').getByRole('button', { name: /Back/ }).click();
        await expect(page.locator('[data-library-renderer]')).toHaveCount(0);
        await expect(focusedTuiRow(page)).toHaveAttribute('data-library-entry', ALPHA);
        await blur(page);
        await page.keyboard.press('ArrowDown');
        await expect(focusedTuiRow(page)).toHaveAttribute('data-library-entry', LIVE);
    });

    test('commands on the focused row: hide a playlist, rescan or remove a root, restore an ignored folder; removals ask first', async ({ mount, page }) => {
        await mountHome(mount, page, 'tui');
        await tuiRowOf(page, 'owned').click();
        await expect.poll(() => directoryCommands(page)).toEqual(['directory-manage-hidden', 'directory-toggle-hidden']);
        expect(await runDirectoryCommand(page, 'directory-toggle-hidden')).toBe(true);
        await expect.poll(() => storedHidden(page)).toEqual({ [`online:${A}`]: ['owned'] });
        await expect(tuiRowOf(page, 'owned')).toHaveCount(0);

        await showList(page, 'local');
        const musicRow = tuiHome(page).locator('[data-tui-home-key^="node:"]', { hasText: 'Music' }).first();
        await musicRow.click();
        await expect.poll(() => directoryCommands(page)).toEqual(['directory-select-all', 'directory-rescan-root', 'directory-remove-root']);
        await clearLog(page);
        expect(await runDirectoryCommand(page, 'directory-rescan-root')).toBe(true);
        await expect.poll(() => serviceCalls(page)).toEqual([{ name: 'resyncFolder', args: ['Music'] }]);

        await tuiRows(page).filter({ hasText: 'Hidden' }).click();
        await expect.poll(() => directoryCommands(page)).toContain('directory-clear-ignore');
        await clearLog(page);
        expect(await runDirectoryCommand(page, 'directory-clear-ignore')).toBe(true);
        await expect.poll(() => serviceCalls(page)).toEqual([{ name: 'clearFolderIgnore', args: [HOME_LOCAL_IGNORED_FOLDER] }]);

        // 新建歌單的行內輸入；從曲庫刪除選中的先確認。
        await tuiRowOf(page, BETA).click();
        await blur(page);
        await page.keyboard.press('Insert');
        await expect.poll(async () => (await batchScope(page))?.itemIds).toEqual([BETA]);
        await tuiHome(page).locator('[data-tui-create-playlist]').click();
        await page.locator('[data-tui-prompt="create-playlist"] input').fill('Inline Mix');
        await page.keyboard.press('Enter');
        await expect.poll(async () => (await localPlaylists(page)).find(playlist => playlist.name === 'Inline Mix')?.songIds)
            .toEqual(homeLocalSongIds(homeLocalSongsIn('Music/Beta')));
        await expect(page.locator('[data-tui-prompt]')).toHaveCount(0);

        await clearLog(page);
        expect(await runDirectoryCommand(page, 'directory-remove-selection')).toBe(true);
        await expect(page.locator('[data-tui-prompt="remove-selection"]')).toBeFocused();
        await page.waitForTimeout(200);
        expect(await serviceCalls(page)).toEqual([]);
        await page.keyboard.press('Enter');
        await expect.poll(() => serviceCalls(page)).toEqual([
            { name: 'deleteFolderSongs', args: ['Music/Beta'] },
            { name: 'deleteSongsByIds', args: [homeLocalSongIds(homeLocalSongsIn('Music/Beta'))] },
        ]);

        await tuiRowOf(page, EXTRA).click();
        await expect.poll(() => directoryCommands(page)).toContain('directory-remove-root');
        await clearLog(page);
        expect(await runDirectoryCommand(page, 'directory-remove-root')).toBe(true);
        await expect(page.locator('[data-tui-prompt="remove-root:Extra"]')).toBeFocused();
        expect(await serviceCalls(page)).toEqual([]);
        await page.keyboard.press('Enter');
        await expect.poll(async () => (await serviceCalls(page))[0]).toEqual({ name: 'removeImportedRoot', args: ['Extra'] });
    });
});
