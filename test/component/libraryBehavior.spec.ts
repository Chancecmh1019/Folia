import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import type { GridSurfaceActionId } from '../../src/types/gridCommandSurface';
import { GRID_SURFACE_ACTION_SOURCES } from '../../src/library/core/collection/collectionSurface';
import type { ProbeCallKind } from '../../dev/probes/libraryBehavior/probeLog';
import type { ProbeFixtureId } from '../../dev/probes/libraryBehavior/fixtureRules';
import {
    expectedLoadedIndexes,
    expectedPlayableIndexes,
    hasSecondAlbum,
    LOCAL_ALBUM_NAMES,
    LOCAL_ARTIST_NAME,
    LOCAL_SORT_ORDERS,
    localSongId,
    ONLINE_FIXTURES,
    onlinePlaybackKey,
    onlineSearchText,
    onlineSongId,
    PROBE_ALBUM,
    PROBE_FIRST_PAGE,
    PROBE_LONG_DESCRIPTION,
    PROBE_PROVIDER_A,
    PROBE_PROVIDER_B,
    PROBE_SECOND_ALBUM,
    PROBE_SHORT_DESCRIPTION,
    PROBE_WORDS,
} from '../../dev/probes/libraryBehavior/fixtureRules';
import '../../dev/probes/libraryBehavior/probeApi';

// test/component/libraryBehavior.spec.ts
// 集合詳情的行為迴歸閘門（Library Core 重構期間每一步都跑）。
//
// 斷言的是語義，不是畫素：上游請求賬（假 provider / Navidrome 墊片）、宿主收到的播放與入隊回撥、
// 以及命令面板同一條通道讀到的 surface 狀態。這樣換 renderer 時，同一批場景可以原樣再跑一遍。
//
// 探針頁開著 StrictMode，掛載 effect 會跑兩遍，所以首頁請求可能出現兩次：分頁斷言看「去重後的
// offset 序列」，不數總次數。test.fixme 記錄的是已知缺陷，修它的那一步把它轉正。
//
// 與渲染形態無關的場景對網格和 TUI 各跑一遍（標題字首 [grid] / [tui]）：兩套 UI 共享同一份請求、
// 結果、篩選和動作，這批用例就是驗收。只有網格才有的互動（卡片按鈕、側欄、編輯、巢狀專輯）只跑網格。
// B7 起 bravais 也在引數化的列表裡（[bravais]）：它的牆是虛擬化、無限拼貼（同一條目有好幾份副本），用例經列表面板
// 或鍵盤焦點把條目帶進視口；聚焦卡上第一次 Enter 展開、第二次才播放；Esc 是逐級的階梯。

const fixture = ONLINE_FIXTURES;
const keysOf = (providerId: string, prefix: string, indexes: number[]) => (
    indexes.map(index => onlinePlaybackKey(providerId, onlineSongId(prefix, index)))
);
const bigKeys = (query = '') => keysOf(
    PROBE_PROVIDER_A,
    'big',
    expectedPlayableIndexes(expectedLoadedIndexes(fixture['online-big'].rawIndexes), query),
);
const localKey = (index: number) => `local:${localSongId(index)}`;
const cardSelector = (itemKey: string, occurrence = 0) => `[data-folia-grid-item-id="${itemKey}-${occurrence}"]`;
/** 一個條目在任一 renderer 裡的 DOM：網格卡片或 TUI 行（條目鍵是同一種格式）。 */
const entrySelector = (itemKey: string, occurrence = 0) => (
    `${cardSelector(itemKey, occurrence)}, [data-library-entry="${itemKey}-${occurrence}"]`
);

/**
 * 引數化用的 suite 列表（R3 之前叫 renderer）。Node 側的用例 import 不了 registry（eager glob + React），
 * 所以寫成常量，由下面「suites」裡的用例與探針頁裡真實 registry 的列表核對。
 */
const RENDERERS = ['grid', 'tui', 'bravais'] as const;
type Renderer = typeof RENDERERS[number];

const mountProbe = async (mount: (id: string) => Promise<unknown>, page: Page, renderer: Renderer = 'grid') => {
    await mount('libraryBehavior');
    await expect.poll(() => page.evaluate(() => window.__libraryProbe?.ready() ?? false)).toBe(true);
    if (renderer !== 'grid') {
        await page.evaluate(id => window.__libraryProbe!.setSuite(id), renderer);
    }
};
const setRenderer = (page: Page, renderer: Renderer) => page.evaluate(id => window.__libraryProbe!.setSuite(id), renderer);
const waitForRenderer = (page: Page, renderer: Renderer) => (
    expect(page.locator(`[data-library-renderer="${renderer}"]`)).toHaveCount(1)
);

const open = (page: Page, id: ProbeFixtureId) => page.evaluate(fixtureId => window.__libraryProbe!.open(fixtureId), id);
const back = (page: Page) => page.evaluate(() => window.__libraryProbe!.back());
const stack = (page: Page) => page.evaluate(() => window.__libraryProbe!.stack());
const topDescriptor = async (page: Page) => (await page.evaluate(() => window.__libraryProbe!.stackDescriptors())).at(-1);
const surface = (page: Page) => page.evaluate(() => window.__libraryProbe!.surface());
const scopeCount = async (page: Page) => (await surface(page))?.filteredTrackCount ?? -1;
const runSurface = (page: Page, action: GridSurfaceActionId) => (
    page.evaluate(id => window.__libraryProbe!.runSurface(id), action)
);
const setQuery = (page: Page, query: string) => page.evaluate(value => window.__libraryProbe!.setQuery(value), query);
const getQuery = (page: Page) => page.evaluate(() => window.__libraryProbe!.getQuery());
const clearLog = (page: Page) => page.evaluate(() => window.__libraryProbe!.clearLog());
const calls = (page: Page, kind: ProbeCallKind) => (
    page.evaluate(callKind => window.__libraryProbe!.calls().filter(call => call.kind === callKind), kind)
);
const lastCall = async (page: Page, kind: ProbeCallKind) => (await calls(page, kind)).at(-1);
const requests = (page: Page, op: string, target?: string) => page.evaluate(([requestOp, requestTarget]) => (
    window.__libraryProbe!.requests().filter(request => (
        request.op === requestOp && (requestTarget === undefined || request.target === requestTarget)
    ))
), [op, target] as const);
const distinctOffsets = async (page: Page, target: string) => (
    [...new Set((await requests(page, 'playlistTracks', target)).map(request => `${request.offset}+${request.limit}`))]
);

/** 等某個集合載入完成：surface 裡的可播放數量到達期望值。 */
const waitForScope = (page: Page, count: number, timeout = 15_000) => (
    expect.poll(() => scopeCount(page), { timeout }).toBe(count)
);

/** 讀當前 play-filtered 會交給播放器的歌（通過真實 surface 動作）。 */
const playFilteredIds = async (page: Page) => {
    expect(await runSurface(page, 'play-filtered')).toBe(true);
    return (await lastCall(page, 'playAll'))?.ids ?? [];
};

/**
 * 返回並等上一層真正解除安裝。AnimatePresence 退場期間如果同一個 key 再次進場，會直接複用那個正在
 * 退場的例項（不重新掛載、不重新載入），所以「退出再進」的場景必須等它走完。
 */
const backAndSettle = async (page: Page) => {
    await back(page);
    await expect(page.locator('[data-library-renderer]')).toHaveCount(0);
};

/**
 * 等篩選真正提交到網格上。surface 讀到的可能是還沒提交的那次（可打斷的）渲染：這時按鍵會落在舊網格上，
 * 隨後「篩選變化回到第一張」又把焦點拉回去。以一張不在篩選結果裡的卡消失為準。
 */
const waitForFilteredGrid = async (page: Page, hiddenKey: string) => {
    await expect(page.locator(entrySelector(hiddenKey))).toHaveCount(0);
    await page.waitForTimeout(300);
};

/** 鍵盤事件要落在 body 上：網格的鍵盤處理會忽略按鈕、輸入框裡的按鍵。 */
const pressOnGrid = async (page: Page, key: string) => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press(key);
};

/**
 * 播放鍵盤焦點所在的那一首。網格與 TUI 按一次 Enter；bravais 的歌曲磁貼第一次 Enter 展開成聚焦卡、第二次才播放
 * （已經展開著就只按一次）。
 */
const playFocused = async (page: Page, renderer: Renderer) => {
    if (renderer !== 'bravais') {
        await pressOnGrid(page, 'Enter');
        return;
    }
    const focused = page.locator('.bravais-tile[data-bravais-focused]');
    await expect(focused).toHaveCount(1);
    if (!(await focused.getAttribute('data-bravais-expanded'))) {
        await pressOnGrid(page, 'Enter');
        await expect(page.locator('.bravais-tile[data-bravais-focused][data-bravais-expanded]')).toHaveCount(1);
    }
    await pressOnGrid(page, 'Enter');
};

/** bravais：開啟縫裡當前這一層的列表面板（已經開著就不動；換層時上一層的面板可能還在翻走，不算）。 */
const openBravaisList = async (page: Page) => {
    const layerKey = await page.locator('[data-library-stage="bravais"]').getAttribute('data-bravais-layer');
    const panel = page.locator(`[data-bravais-list="${layerKey}"]`);
    if (await panel.count() === 0) await page.locator('[data-bravais-seam-action="list"]').click();
    await expect(panel).toBeVisible();
};

/** bravais：等牆上的翻牌放完（移除的兩段、過濾、資料到達）——翻牌期間聚焦卡會被收起。 */
const waitForBravaisWall = (page: Page) => (
    expect(page.locator('[data-library-stage="bravais"][data-bravais-settling]')).toHaveCount(0)
);

/** bravais：經列表面板定位一個條目（相機飛到離縫最近的一份並展開聚焦卡），返回那張聚焦卡所在的磁貼。 */
const focusBravaisEntry = async (page: Page, itemKey: string, occurrence = 0) => {
    await openBravaisList(page);
    await waitForBravaisWall(page);
    const entryKey = `${itemKey}-${occurrence}`;
    await page.locator(`[data-bravais-list-row="${entryKey}"]`).click();
    const card = page.locator(`.bravais-tile[data-bravais-expanded][data-library-entry="${entryKey}"]`);
    await expect(card).toBeVisible();
    return card;
};

/** 條目在介面上：網格與 TUI 恰好一份；bravais 的無限拼貼上可能有好幾份副本，至少一份。 */
const expectEntryShown = async (page: Page, renderer: Renderer, itemKey: string, occurrence = 0) => {
    if (renderer === 'bravais') await expect(page.locator(entrySelector(itemKey, occurrence)).first()).toBeAttached();
    else await expect(page.locator(entrySelector(itemKey, occurrence))).toHaveCount(1);
};

/**
 * bravais 縫上的集合動作（方案 C）：動作格放得下時它直接是一格圖示按鈕，否則在「⋯ 更多」裡。格里有就點它，沒有就開啟選單點
 * 那一項（刪除、摺疊永遠在選單裡）。
 */
const runBravaisSeamAction = async (page: Page, id: string) => {
    // 等動作格量好格數（翻牌換內容時舊的那一排還沒量過），再看這一項在不在格里。
    const strip = page.locator('[data-bravais-seam] .bravais-seam-actions.is-quick[data-bravais-seam-quick]').first();
    await expect(strip).toBeVisible();
    await expect(page.locator('[data-bravais-seam] [data-bravais-seam-flip]')).toHaveCount(0);
    const cell = strip.locator(`[data-bravais-seam-action="${id}"]`);
    if (await cell.count() > 0) {
        await cell.first().click();
        return;
    }
    await page.locator('[data-bravais-seam-action="more"]').first().click();
    await page.locator(`[data-bravais-seam-menu] [data-bravais-seam-action="${id}"]`).click();
};

for (const renderer of RENDERERS) {
test.describe(`[${renderer}] online paging and cache`, () => {
    test('opens with a 150-track first page and fills the rest in the background', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'online-big');
        await waitForScope(page, bigKeys().length);

        expect(await distinctOffsets(page, 'probe-a:playlist:big')).toEqual(['0+150', '150+1000']);
        expect(await playFilteredIds(page)).toEqual(bigKeys());
        expect(await stack(page)).toEqual(['Big Playlist']);
    });

    test('keeps first-page duplicates and de-duplicates later pages by playback key', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'online-dupes');
        const expected = keysOf(
            PROBE_PROVIDER_A,
            'dupes',
            expectedPlayableIndexes(expectedLoadedIndexes(fixture['online-dupes'].rawIndexes)),
        );
        await waitForScope(page, expected.length);
        expect(await playFilteredIds(page)).toEqual(expected);
    });

    test('re-entering a cached playlist makes no track requests', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'online-big');
        await waitForScope(page, bigKeys().length);
        await backAndSettle(page);
        await clearLog(page);

        await open(page, 'online-big');
        await waitForScope(page, bigKeys().length);
        await page.waitForTimeout(500);
        expect(await requests(page, 'playlistTracks')).toEqual([]);
    });

    test('reload bypasses the cache and starts again from the first page', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'online-big');
        await waitForScope(page, bigKeys().length);
        await expect.poll(async () => (await surface(page))?.availableActions.includes('reload-online-collection')).toBe(true);
        await clearLog(page);

        expect(await runSurface(page, 'reload-online-collection')).toBe(true);
        await expect.poll(() => distinctOffsets(page, 'probe-a:playlist:big')).toEqual(['0+150', '150+1000']);
        await waitForScope(page, bigKeys().length);
    });

    test('a page that fails once is retried and the playlist completes', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'online-flaky');
        const expected = expectedPlayableIndexes(fixture['online-flaky'].rawIndexes);
        await waitForScope(page, expected.length);

        const atOffset = (await requests(page, 'playlistTracks', 'probe-a:playlist:flaky')).filter(request => request.offset === 150);
        expect(atOffset.map(request => request.outcome)).toEqual(['error', 'ok']);
    });

    test('an interrupted background sync shows a retry that resumes from the failed offset', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'online-broken');
        const firstPage = expectedPlayableIndexes(fixture['online-broken'].rawIndexes.slice(0, 150));
        await waitForScope(page, firstPage.length);

        // 1 次首發 + 3 次退避（0.5s / 1.5s / 4s）後才算中斷。
        const retry = page.getByRole('button', { name: /Interrupted at 150 \/ 400.*Retry/ });
        await expect(retry).toBeVisible({ timeout: 15_000 });
        await clearLog(page);

        await retry.click();
        await waitForScope(page, expectedPlayableIndexes(fixture['online-broken'].rawIndexes).length);
        const resumed = await requests(page, 'playlistTracks', 'probe-a:playlist:broken');
        expect(resumed[0]?.offset).toBe(150);
        await expect(retry).toBeHidden();
    });

    test('a private playlist says so instead of showing an empty grid; an empty one shows no error', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'online-private');
        await expect(page.getByText('This playlist is not public')).toBeVisible();
        expect(await scopeCount(page)).toBe(0);

        await back(page);
        await open(page, 'online-empty');
        await expect.poll(() => requests(page, 'playlistTracks', 'probe-a:playlist:empty')).not.toEqual([]);
        await expect(page.getByText('No content')).toBeVisible();
        await expect(page.getByText(/not public|Failed to load/)).toHaveCount(0);
    });

    test('a slow first page from a closed playlist never lands in the next one', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'online-slow');
        await page.waitForTimeout(100);
        await back(page);
        await open(page, 'online-big');
        await waitForScope(page, bigKeys().length);
        await page.waitForTimeout(1_500);

        expect(await stack(page)).toEqual(['Big Playlist']);
        const ids = await playFilteredIds(page);
        expect(ids.some(id => id.includes(':slow-'))).toBe(false);
        expect(ids).toEqual(bigKeys());
    });

    // P1.3 之前：首頁在網格解除安裝之後才返回時，補頁迴圈自己換了一代，解除安裝時的取消攔不住它，
    // 關掉的歌單會在後臺繼續分頁並寫快取。現在請求歸屬在資源上，釋放即停。
    test('closing a playlist before its first page lands stops all further paging', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'online-slow');
        await page.waitForTimeout(300);
        await back(page);
        await page.waitForTimeout(4_000);
        const later = (await requests(page, 'playlistTracks', 'probe-a:playlist:slow')).filter(request => (request.offset ?? 0) > 0);
        expect(later).toEqual([]);
    });
});

test.describe(`[${renderer}] filter, play and enqueue`, () => {
    test('the filter scope drives play-filtered and enqueue-filtered, and skips unavailable songs', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'online-big');
        await waitForScope(page, bigKeys().length);

        for (const query of ['cedar', 'amber', 'guest', 'second', 'kite', '译名', 'track 1', 'probe artist']) {
            expect(await setQuery(page, query)).toBe(true);
            await waitForScope(page, bigKeys(query).length);
            expect((await surface(page))?.isFilterActive).toBe(true);
            expect(await playFilteredIds(page)).toEqual(bigKeys(query));
        }

        await setQuery(page, 'cedar');
        await waitForScope(page, bigKeys('cedar').length);
        expect(await runSurface(page, 'enqueue-filtered')).toBe(true);
        expect((await lastCall(page, 'addAllToQueue'))?.ids).toEqual(bigKeys('cedar'));

        await setQuery(page, '');
        await waitForScope(page, bigKeys().length);
        expect((await surface(page))?.isFilterActive).toBe(false);
    });

    test('Enter plays the focused card with the queue scoped by the collection view', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'online-big');
        await waitForScope(page, bigKeys().length);
        await setQuery(page, 'cedar');
        await waitForScope(page, bigKeys('cedar').length);
        await waitForFilteredGrid(page, onlinePlaybackKey(PROBE_PROVIDER_A, 'big-0'));

        // bravais 過濾時是有限拼貼：Home 落在 rank 0（第一個匹配項）。
        if (renderer === 'bravais') await pressOnGrid(page, 'Home');
        await playFocused(page, renderer);
        await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
        const played = await lastCall(page, 'playSong');
        expect(played?.ids).toEqual([bigKeys('cedar')[0]]);
        expect(played?.queueIds).toEqual(bigKeys(renderer === 'grid' ? undefined : 'cedar'));
    });

    test('a side-panel row plays with the unfiltered playable list as the queue', async ({ mount, page }) => {
        test.skip(renderer !== 'grid', 'only the grid has a track side panel');
        await mountProbe(mount, page, renderer);
        await open(page, 'online-big');
        await waitForScope(page, bigKeys().length);
        await setQuery(page, 'cedar');
        await waitForScope(page, bigKeys('cedar').length);

        expect(await runSurface(page, 'toggle-track-list')).toBe(true);
        const panel = page.locator('[data-testid="side-panel-list"]');
        await panel.getByText('Track 7 Cedar', { exact: true }).click();
        const played = await lastCall(page, 'playSong');
        expect(played?.ids).toEqual([onlinePlaybackKey(PROBE_PROVIDER_A, 'big-7')]);
        // 現狀：側欄忽略篩選，佇列是整張歌單的可播放曲目。
        expect(played?.queueIds).toEqual(bigKeys());
    });

    test('queueing the focused song routes online, local and Navidrome songs to their own enqueue path', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        // 網格點卡片上的入隊按鈕；TUI 對焦點行按 Shift+Enter；bravais 經列表面板聚焦它、點聚焦卡上的「加入佇列」。
        // 都落到同一個播放埠。
        const enqueueFocused = async (entryKey: string) => {
            if (renderer === 'grid') {
                await page.locator(cardSelector(entryKey)).getByTitle('Add to Queue').click();
            } else if (renderer === 'bravais') {
                const card = await focusBravaisEntry(page, entryKey);
                await card.locator('[data-bravais-action="enqueue"]').click();
            } else {
                await expect(page.locator(entrySelector(entryKey))).toHaveAttribute('aria-selected', 'true');
                await pressOnGrid(page, 'Shift+Enter');
            }
        };

        await open(page, 'online-big');
        await waitForScope(page, bigKeys().length);
        const onlineKey = onlinePlaybackKey(PROBE_PROVIDER_A, 'big-0');
        await enqueueFocused(onlineKey);
        await expect.poll(async () => (await lastCall(page, 'addSongToQueue'))?.ids).toEqual([onlineKey]);

        await backAndSettle(page);
        await open(page, 'local-all');
        await waitForScope(page, 8);
        await enqueueFocused(localKey(1));
        await expect.poll(async () => (await lastCall(page, 'addLocalSongToQueue'))?.ids).toEqual([localSongId(1)]);

        await backAndSettle(page);
        await open(page, 'navi-album');
        await waitForScope(page, 6);
        await enqueueFocused('navidrome:navi-song-1');
        await expect.poll(async () => (await lastCall(page, 'addNavidromeSongsToQueue'))?.ids).toEqual(['navi-song-1']);
    });

    test('local All Songs sorting changes the play order and persists the choice', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'local-all');
        await waitForScope(page, 8);
        const order = (indexes: readonly number[]) => indexes.map(localKey);

        expect(await playFilteredIds(page)).toEqual(order(LOCAL_SORT_ORDERS.fileNameAsc));
        await runSurface(page, 'sort-modified-date');
        await expect.poll(() => playFilteredIds(page)).toEqual(order(LOCAL_SORT_ORDERS.modifiedAsc));
        await runSurface(page, 'sort-toggle-direction');
        await expect.poll(() => playFilteredIds(page)).toEqual(order(LOCAL_SORT_ORDERS.modifiedDesc));
        await runSurface(page, 'sort-album-track');
        await expect.poll(() => playFilteredIds(page)).toEqual(order(LOCAL_SORT_ORDERS.albumTrackDesc));
        await runSurface(page, 'sort-toggle-direction');
        await expect.poll(() => playFilteredIds(page)).toEqual(order(LOCAL_SORT_ORDERS.albumTrackAsc));

        expect(await page.evaluate(() => [
            localStorage.getItem('local_track_sort_field'),
            localStorage.getItem('local_track_sort_direction'),
        ])).toEqual(['albumTrack', 'asc']);
    });

    test('local folder, album entity and Navidrome playlist load their own track sets', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'local-folder');
        await waitForScope(page, 5);
        expect([...await playFilteredIds(page)].sort()).toEqual([1, 2, 3, 4, 5].map(localKey).sort());

        await back(page);
        await open(page, 'local-album');
        await waitForScope(page, 4);
        expect([...await playFilteredIds(page)].sort()).toEqual([1, 2, 3, 4].map(localKey).sort());

        await back(page);
        await open(page, 'navi-playlist');
        await waitForScope(page, 5);
        expect(await requests(page, 'getPlaylist')).not.toEqual([]);
    });

    // P0.1 之前：集合身份不含 provider，兩個 provider 下同 id 的歌單共用一個檢視例項，
    // 後開啟的那個顯示的是前一個的曲目。
    test('two providers with the same playlist id never share tracks', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'collide-a');
        await waitForScope(page, 5);
        expect(await playFilteredIds(page)).toEqual(keysOf(PROBE_PROVIDER_A, 'ca', fixture['collide-a'].rawIndexes));

        await open(page, 'collide-b');
        await expect.poll(() => stack(page)).toEqual(['Same Id (B)']);
        await expect.poll(() => requests(page, 'playlistTracks', 'probe-b:playlist:same')).not.toEqual([]);
        await waitForScope(page, 5);
        expect(await playFilteredIds(page)).toEqual(keysOf(PROBE_PROVIDER_B, 'cb', fixture['collide-b'].rawIndexes));
    });
});
}

/**
 * 刪一個條目：網格進編輯模式點卡片上的刪除按鈕，TUI 點一下那一行（移動焦點）再按 Delete，bravais 經列表面板聚焦它、
 * 點聚焦卡右上角「⋯」裡的「移出歌單」（每日推薦是「不喜歡」）。
 * 都落到同一個變更控制器，所以下面的請求賬、結果條數與 play-filtered 斷言對三邊相同。
 */
const removeEntry = async (page: Page, renderer: Renderer, itemKey: string, occurrence = 0) => {
    if (renderer === 'bravais') {
        const card = await focusBravaisEntry(page, itemKey, occurrence);
        await card.locator('[data-bravais-action="more"]').click();
        await card.locator('[data-bravais-action="remove-entry"]').click();
        return;
    }
    if (renderer === 'grid') {
        if (!(await surface(page))?.isEditMode) {
            await expect.poll(async () => (await surface(page))?.availableActions.includes('toggle-edit-mode')).toBe(true);
            expect(await runSurface(page, 'toggle-edit-mode')).toBe(true);
            await expect.poll(async () => (await surface(page))?.isEditMode).toBe(true);
        }
        await page.locator(cardSelector(itemKey, occurrence)).locator('button.bg-red-500').click();
        return;
    }
    const row = page.locator(`[data-library-entry="${itemKey}-${occurrence}"]`);
    // 點行首（焦點標記那一列）：P4.4 起行中間的歌手 / 專輯名是連結，點中會開啟巢狀頁。
    await row.click({ position: { x: 6, y: 10 } });
    await expect(row).toHaveAttribute('aria-selected', 'true');
    await pressOnGrid(page, 'Delete');
};

/** 同一個條目再提交一次（網格再點一次刪除按鈕，TUI 再按一次 Delete，bravais 再走一遍「⋯ → 移出」），不等結果。 */
const removeAgain = async (page: Page, renderer: Renderer, itemKey: string, occurrence = 0) => {
    if (renderer === 'bravais') {
        await removeEntry(page, renderer, itemKey, occurrence);
    } else if (renderer === 'grid') {
        await page.locator(cardSelector(itemKey, occurrence)).locator('button.bg-red-500').click();
    } else {
        await pressOnGrid(page, 'Delete');
    }
};

/** 訂閱星標：網格在資訊面板的封面上，TUI 在狀態列上，bravais 在縫裡標題下面；title 是同一句。 */
const showSubscribeButton = async (page: Page, renderer: Renderer) => {
    if (renderer === 'grid' && !(await surface(page))?.isInfoPanelOpen) {
        expect(await runSurface(page, 'toggle-info-panel')).toBe(true);
    }
};
/** 當前 suite 裡的那個星標（換 suite 時舊的那一層可能還在退場）。bravais 的畫面在 stage 裡，不在 surface 的錨點裡。 */
const subscribeButton = (page: Page, renderer: Renderer, title: 'Subscribe Playlist' | 'Unsubscribe Playlist') => (
    page.locator(renderer === 'bravais' ? '[data-library-stage="bravais"]' : `[data-library-renderer="${renderer}"]`).getByTitle(title)
);

for (const renderer of RENDERERS) {
test.describe(`[${renderer}] edits`, () => {
    test('removing a song from an owned online playlist updates upstream, the view and the cache', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'online-owned');
        await waitForScope(page, 12);
        await clearLog(page);
        await removeEntry(page, renderer, onlinePlaybackKey(PROBE_PROVIDER_A, 'owned-0'));

        await expect.poll(() => requests(page, 'updatePlaylistTracks:del')).toHaveLength(1);
        expect((await requests(page, 'updatePlaylistTracks:del'))[0]?.ids).toEqual(['owned-0']);
        await waitForScope(page, 11);
        await expect.poll(() => calls(page, 'refreshUser')).not.toEqual([]);
        // 現狀：賬戶重新整理帶回新的 trackCount，集合據此從第一頁重拉，並把快取寫回有效的快照。
        await expect.poll(() => distinctOffsets(page, 'probe-a:playlist:owned')).toEqual(['0+150']);

        await backAndSettle(page);
        await clearLog(page);
        await open(page, 'online-owned');
        await waitForScope(page, 11);
        await page.waitForTimeout(500);
        expect(await requests(page, 'playlistTracks')).toEqual([]);
        expect(await playFilteredIds(page)).not.toContain(onlinePlaybackKey(PROBE_PROVIDER_A, 'owned-0'));
    });

    test('removing a song from a local playlist persists it and refreshes the library', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'local-playlist');
        await waitForScope(page, 6);
        await removeEntry(page, renderer, localKey(1));

        await waitForScope(page, 5);
        await expect.poll(() => calls(page, 'refreshLocalSongs')).not.toEqual([]);
        expect(await playFilteredIds(page)).not.toContain(localKey(1));
    });

    test('removing a song from a Navidrome playlist sends its index', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'navi-playlist');
        await waitForScope(page, 5);
        await removeEntry(page, renderer, 'navidrome:navi-song-11');

        await expect.poll(() => requests(page, 'updatePlaylist')).toHaveLength(1);
        expect((await requests(page, 'updatePlaylist'))[0]?.ids).toEqual(['0']);
        await waitForScope(page, 4);
    });

    // P2.2 之前網格按顯示下標刪，並用 `${playbackKey}-${顯示下標}` 藏卡片：刪過一首之後顯示下標與資源裡的
    // 原始下標錯開，第二次刪的卡藏不掉，第三次就把上游的另一首刪了。
    test('removing Navidrome entries one after another sends the current raw index each time', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'navi-playlist');
        await waitForScope(page, 5);

        const removeAndSettle = async (songId: string, remaining: number) => {
            await removeEntry(page, renderer, `navidrome:${songId}`);
            await waitForScope(page, remaining);
            await expect(page.locator(entrySelector(`navidrome:${songId}`))).toHaveCount(0);
        };
        await removeAndSettle('navi-song-11', 4);
        await removeAndSettle('navi-song-13', 3);
        await removeAndSettle('navi-song-14', 2);
        expect((await requests(page, 'updatePlaylist')).map(request => request.ids)).toEqual([['0'], ['1'], ['1']]);

        // 重新開啟從伺服器取：上游剩下的正是介面上剩下的。
        await backAndSettle(page);
        await open(page, 'navi-playlist');
        await waitForScope(page, 2);
        expect(await playFilteredIds(page)).toEqual(['navidrome:navi-song-12', 'navidrome:navi-song-15']);
    });

    // 重複條目：線上歌單上游按歌刪，同一首的兩個條目都沒了；Navidrome 按原始下標刪，只刪選中的那一個。
    test('removing one of two online duplicates removes every copy, upstream and on screen', async ({ mount, page }) => {
        const rule = fixture['online-owned-twice'];
        const songKey = onlinePlaybackKey(PROBE_PROVIDER_A, onlineSongId(rule.prefix, 1));
        await mountProbe(mount, page, renderer);
        await open(page, 'online-owned-twice');
        await waitForScope(page, 12);
        await expectEntryShown(page, renderer, songKey, 1);
        await clearLog(page);

        await removeEntry(page, renderer, songKey, 1);
        await expect.poll(() => requests(page, 'updatePlaylistTracks:del')).toHaveLength(1);
        expect((await requests(page, 'updatePlaylistTracks:del'))[0]?.ids).toEqual([onlineSongId(rule.prefix, 1)]);
        await waitForScope(page, 10);
        await expect(page.locator(`${entrySelector(songKey, 0)}, ${entrySelector(songKey, 1)}`)).toHaveCount(0);
        expect(await playFilteredIds(page)).toEqual(keysOf(PROBE_PROVIDER_A, rule.prefix, rule.rawIndexes.filter(index => index !== 1)));
    });

    test('removing the second of two Navidrome duplicates sends only its raw index and keeps the first', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'navi-playlist-dupes');
        await waitForScope(page, 4);
        await removeEntry(page, renderer, 'navidrome:navi-song-21', 1);

        await expect.poll(() => requests(page, 'updatePlaylist', 'navi-pl-2')).toHaveLength(1);
        expect((await requests(page, 'updatePlaylist', 'navi-pl-2'))[0]?.ids).toEqual(['2']);
        await waitForScope(page, 3);
        await expectEntryShown(page, renderer, 'navidrome:navi-song-21', 0);
        await expect(page.locator(entrySelector('navidrome:navi-song-21', 1))).toHaveCount(0);
        expect(await playFilteredIds(page)).toEqual(['navidrome:navi-song-21', 'navidrome:navi-song-22', 'navidrome:navi-song-23']);
    });

    test('a background page arriving right after the removal does not bring the removed song back', async ({ mount, page }) => {
        const rule = fixture['online-owned-dupes'];
        const target = 'probe-a:playlist:owned-dupes';
        const removedKey = onlinePlaybackKey(PROBE_PROVIDER_A, onlineSongId(rule.prefix, 0));
        const expectedAfter = expectedPlayableIndexes(expectedLoadedIndexes(rule.rawIndexes).filter(index => index !== 0));

        await mountProbe(mount, page, renderer);
        // 後臺分頁在刪除之前就按當時的上游生成（裡面還有第一首的重複條目），刪除之後才送達；
        // 賬戶重新整理也按住，免得線上集合因版本變化從第一頁重拉，掩蓋晚到的那一頁。
        await page.evaluate(() => window.__libraryProbe!.holdPages('online-owned-dupes'));
        await page.evaluate(() => window.__libraryProbe!.holdRefresh('refreshUser'));
        await open(page, 'online-owned-dupes');
        await waitForScope(page, expectedPlayableIndexes(rule.rawIndexes.slice(0, PROBE_FIRST_PAGE)).length);
        await expect.poll(async () => (await requests(page, 'playlistTracks', target)).some(request => request.offset === PROBE_FIRST_PAGE)).toBe(true);

        await removeEntry(page, renderer, removedKey);
        await expect.poll(() => requests(page, 'updatePlaylistTracks:del', target)).toHaveLength(1);
        // 網格：退出動畫還在播（展示被按住）時送達；TUI：刪除剛提交之後送達。
        await page.evaluate(() => window.__libraryProbe!.releasePages('online-owned-dupes'));

        await waitForScope(page, expectedAfter.length);
        await expect(page.locator(entrySelector(removedKey))).toHaveCount(0);
        expect(await playFilteredIds(page)).toEqual(keysOf(PROBE_PROVIDER_A, rule.prefix, expectedAfter));

        await page.evaluate(() => window.__libraryProbe!.releaseRefresh('refreshUser'));
        await expect.poll(() => calls(page, 'refreshUser')).not.toEqual([]);
        await page.waitForTimeout(500);
        await waitForScope(page, expectedAfter.length);
        expect(await playFilteredIds(page)).toEqual(keysOf(PROBE_PROVIDER_A, rule.prefix, expectedAfter));
    });

    // 晚到：刪除請求還沒回來，後臺分頁先到了。那一頁照常追加（這首此刻還在），刪除回來時同一首的全部條目一起刪掉。
    test('a slow removal with a background page landing meanwhile still ends without the removed song', async ({ mount, page }) => {
        const rule = fixture['online-owned-dupes'];
        const target = 'probe-a:playlist:owned-dupes';
        const removedKey = onlinePlaybackKey(PROBE_PROVIDER_A, onlineSongId(rule.prefix, 0));
        const expectedAfter = expectedPlayableIndexes(expectedLoadedIndexes(rule.rawIndexes).filter(index => index !== 0));

        await mountProbe(mount, page, renderer);
        await page.evaluate(() => window.__libraryProbe!.holdPages('online-owned-dupes'));
        await page.evaluate(() => window.__libraryProbe!.holdRefresh('refreshUser'));
        await page.evaluate(() => window.__libraryProbe!.holdMutations());
        await open(page, 'online-owned-dupes');
        await waitForScope(page, expectedPlayableIndexes(rule.rawIndexes.slice(0, PROBE_FIRST_PAGE)).length);
        await expect.poll(async () => (await requests(page, 'playlistTracks', target)).some(request => request.offset === PROBE_FIRST_PAGE)).toBe(true);

        await removeEntry(page, renderer, removedKey);
        await expect.poll(() => requests(page, 'updatePlaylistTracks:del', target)).toHaveLength(1);
        await page.evaluate(() => window.__libraryProbe!.releasePages('online-owned-dupes'));
        // 刪除還在路上。TUI 與 bravais 立即追加那一頁（這首此刻還在上游；bravais 只在展示層按住翻牌的舊幀，
        // core 不等動畫）；網格發起刪除時按住了展示，這一頁暫存，等刪除結束和刪除一起提交（最新的贏）。
        if (renderer !== 'grid') {
            await waitForScope(page, expectedPlayableIndexes(expectedLoadedIndexes(rule.rawIndexes)).length);
        } else {
            await page.waitForTimeout(500);
            expect(await scopeCount(page)).toBe(expectedPlayableIndexes(rule.rawIndexes.slice(0, PROBE_FIRST_PAGE)).length);
        }

        await page.evaluate(() => window.__libraryProbe!.releaseMutations());
        await waitForScope(page, expectedAfter.length);
        await expect(page.locator(entrySelector(removedKey))).toHaveCount(0);
        expect(await playFilteredIds(page)).toEqual(keysOf(PROBE_PROVIDER_A, rule.prefix, expectedAfter));
        await page.evaluate(() => window.__libraryProbe!.releaseRefresh('refreshUser'));
    });

    test('closing the collection before a slow removal returns raises no error, and reopening shows it removed', async ({ mount, page }) => {
        const errors: string[] = [];
        page.on('pageerror', error => errors.push(error.message));
        await mountProbe(mount, page, renderer);
        await page.evaluate(() => window.__libraryProbe!.holdMutations());
        await open(page, 'online-owned');
        await waitForScope(page, 12);
        await removeEntry(page, renderer, onlinePlaybackKey(PROBE_PROVIDER_A, 'owned-0'));
        await expect.poll(() => requests(page, 'updatePlaylistTracks:del')).toHaveLength(1);

        await backAndSettle(page);
        await page.evaluate(() => window.__libraryProbe!.releaseMutations());
        await expect.poll(() => calls(page, 'refreshUser')).not.toEqual([]);
        await page.waitForTimeout(500);

        await open(page, 'online-owned');
        await waitForScope(page, 11);
        expect(await playFilteredIds(page)).not.toContain(onlinePlaybackKey(PROBE_PROVIDER_A, 'owned-0'));
        expect(await requests(page, 'updatePlaylistTracks:del')).toHaveLength(1);
        expect(errors).toEqual([]);
    });

    test('submitting the same removal twice while it is in flight sends one request', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await page.evaluate(() => window.__libraryProbe!.holdMutations());
        await open(page, 'online-owned');
        await waitForScope(page, 12);
        const key = onlinePlaybackKey(PROBE_PROVIDER_A, 'owned-0');
        await removeEntry(page, renderer, key);
        await expect.poll(() => requests(page, 'updatePlaylistTracks:del')).toHaveLength(1);

        await removeAgain(page, renderer, key);
        await page.waitForTimeout(300);
        expect(await requests(page, 'updatePlaylistTracks:del')).toHaveLength(1);

        await page.evaluate(() => window.__libraryProbe!.releaseMutations());
        await waitForScope(page, 11);
        await page.waitForTimeout(300);
        expect(await requests(page, 'updatePlaylistTracks:del')).toHaveLength(1);
    });

    // 改名經變更控制器；宿主的集合描述（導航棧裡那份）不再被就地改寫，標題來自控制器記下的新名字。
    // 網格在資訊面板的編輯模式裡改，TUI 用狀態列的 [rename] 開啟行內提示。
    test('renaming a Navidrome playlist goes upstream once and shows the new title', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'navi-playlist');
        await waitForScope(page, 5);
        let input;
        if (renderer === 'grid') {
            expect(await runSurface(page, 'toggle-info-panel')).toBe(true);
            await expect.poll(async () => (await surface(page))?.availableActions.includes('toggle-edit-mode')).toBe(true);
            expect(await runSurface(page, 'toggle-edit-mode')).toBe(true);
            input = page.locator('.theme-glass-panel input');
        } else if (renderer === 'bravais') {
            // bravais：縫的「⋯ 更多 → 改名」，縫原地翻成表單態。
            await runBravaisSeamAction(page, 'rename');
            input = page.locator('[data-bravais-form="rename"] input');
        } else {
            await page.locator('[data-tui-action="rename"]').click();
            input = page.locator('[data-tui-prompt="rename"] input');
        }
        await clearLog(page);

        await expect(input).toHaveValue('Navi Playlist');
        await input.fill('Renamed Navi');
        await input.press('Enter');
        await expect.poll(() => requests(page, 'updatePlaylist')).toHaveLength(1);
        if (renderer === 'grid') {
            await expect.poll(async () => (await surface(page))?.isEditMode).toBe(false);
            await expect(page.locator('h2', { hasText: 'Renamed Navi' })).toBeVisible();
        } else if (renderer === 'bravais') {
            await expect(page.locator('[data-bravais-form]')).toHaveCount(0);
            await expect(page.locator('[data-bravais-seam-title]')).toHaveText('Renamed Navi');
        } else {
            await expect(page.locator('[data-tui-prompt]')).toHaveCount(0);
            await expect(page.locator('[data-tui-title]')).toHaveText('Renamed Navi');
        }
        expect(await stack(page)).toEqual(['Navi Playlist']);
    });

    test('deleting a Navidrome playlist goes upstream once and leaves the collection', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'navi-playlist');
        await waitForScope(page, 5);
        await clearLog(page);
        if (renderer === 'grid') {
            expect(await runSurface(page, 'toggle-info-panel')).toBe(true);
            // 探針視口裡 DEV 的 suite 切換浮層壓在資訊面板底部的按鈕上，直接派發點選。
            const deleteButton = page.getByRole('button', { name: 'Delete Playlist' });
            // grid：先問一句（ConfirmDialog，寫著歌單名）；Esc、取消都什麼也不做，確認了才刪。
            const confirm = page.getByRole('dialog').filter({ hasText: 'Delete “Navi Playlist”?' });
            await deleteButton.dispatchEvent('click');
            await expect(confirm).toBeVisible();
            await expect(confirm).toContainText('Only the playlist is deleted; its songs are not affected. This cannot be undone.');
            await page.keyboard.press('Escape');
            await expect(confirm).toHaveCount(0);
            await deleteButton.dispatchEvent('click');
            await confirm.getByRole('button', { name: 'Cancel' }).click();
            await expect(confirm).toHaveCount(0);
            expect(await requests(page, 'deletePlaylist', 'navi-pl-1')).toHaveLength(0);
            expect(await stack(page)).toEqual(['Navi Playlist']);
            await deleteButton.dispatchEvent('click');
            // 危險動作：焦點落在「取消」上，回車不會誤刪。
            await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();
            await confirm.getByRole('button', { name: 'Delete Playlist' }).click();
        } else if (renderer === 'bravais') {
            // bravais：「⋯ 更多 → 刪除」，縫翻成確認態，確認按鈕拿到焦點（Enter 確認）。
            await runBravaisSeamAction(page, 'delete-collection');
            await expect(page.locator('[data-bravais-form="confirm-delete"] [data-bravais-form-action="confirm"]')).toBeFocused();
            await page.keyboard.press('Enter');
        } else {
            await page.locator('[data-tui-action="delete-collection"]').click();
            // TUI 先確認（行內提示，Enter 確認）。
            await expect(page.locator('[data-tui-prompt="confirm-delete"]')).toBeFocused();
            await page.keyboard.press('Enter');
        }

        await expect.poll(() => stack(page)).toEqual([]);
        expect(await requests(page, 'deletePlaylist', 'navi-pl-1')).toHaveLength(1);
    });

    test('disliking a daily recommendation replaces it in place', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'online-daily');
        await waitForScope(page, 10);
        expect(await requests(page, 'dailySongs')).not.toEqual([]);
        await removeEntry(page, renderer, onlinePlaybackKey(PROBE_PROVIDER_A, 'daily-0'));

        await expect.poll(() => requests(page, 'dislikeSong')).toHaveLength(1);
        await expect.poll(async () => (await playFilteredIds(page))[0]).toBe(onlinePlaybackKey(PROBE_PROVIDER_A, 'daily-r-0'));
        expect(await scopeCount(page)).toBe(10);
    });

    test('subscribing to a public playlist goes upstream and refreshes the account', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'online-public');
        await waitForScope(page, expectedPlayableIndexes(fixture['online-public'].rawIndexes).length);
        await showSubscribeButton(page, renderer);

        await page.getByTitle('Subscribe Playlist').click();
        await expect.poll(() => requests(page, 'subscribePlaylist')).toHaveLength(1);
        await expect(page.getByTitle('Unsubscribe Playlist')).toBeVisible();
        await expect.poll(() => calls(page, 'refreshUser')).not.toEqual([]);
    });

    // 命令面板的 toggle-subscribe 與星標是同一個控制器動作：一次切換隻發一次上游請求，狀態隨之翻轉。
    test('toggle-subscribe from the command surface goes upstream once and flips the state', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'online-public');
        await waitForScope(page, expectedPlayableIndexes(fixture['online-public'].rawIndexes).length);
        await expect.poll(async () => (await surface(page))?.availableActions ?? []).toContain('toggle-subscribe');

        expect(await runSurface(page, 'toggle-subscribe')).toBe(true);
        await expect.poll(() => requests(page, 'subscribePlaylist')).toHaveLength(1);
        await showSubscribeButton(page, renderer);
        await expect(page.getByTitle('Unsubscribe Playlist')).toBeVisible();
        await expect.poll(() => calls(page, 'refreshUser')).not.toEqual([]);

        // 再切一次回到未訂閱：同樣只發一次，前一次的請求不重發。
        await expect.poll(async () => (await surface(page))?.availableActions ?? []).toContain('toggle-subscribe');
        expect(await runSurface(page, 'toggle-subscribe')).toBe(true);
        await expect.poll(() => requests(page, 'unsubscribePlaylist')).toHaveLength(1);
        await expect(page.getByTitle('Subscribe Playlist')).toBeVisible();
        expect(await requests(page, 'subscribePlaylist')).toHaveLength(1);
    });

    // 訂閱狀態在控制器裡（宿主持有，換 suite 不重建）：在一邊切換，另一邊立刻是同一個狀態，不再查詢。
    test('the subscription state carries across a suite switch without asking upstream again', async ({ mount, page }) => {
        const other: Renderer = renderer === 'grid' ? 'tui' : 'grid';
        await mountProbe(mount, page, renderer);
        await open(page, 'online-public');
        await waitForScope(page, expectedPlayableIndexes(fixture['online-public'].rawIndexes).length);
        await expect.poll(async () => (await surface(page))?.availableActions ?? []).toContain('toggle-subscribe');
        expect(await runSurface(page, 'toggle-subscribe')).toBe(true);
        await expect.poll(() => requests(page, 'subscribePlaylist')).toHaveLength(1);
        const statusQueries = (await requests(page, 'subscriptionStatus')).length;

        await setRenderer(page, other);
        await waitForRenderer(page, other);
        await showSubscribeButton(page, other);
        await expect(subscribeButton(page, other, 'Unsubscribe Playlist')).toBeVisible();
        expect(await requests(page, 'subscriptionStatus')).toHaveLength(statusQueries);

        // 在另一邊切回去：同一個控制器，只發一次取消訂閱。
        await subscribeButton(page, other, 'Unsubscribe Playlist').click();
        await expect.poll(() => requests(page, 'unsubscribePlaylist')).toHaveLength(1);
        await setRenderer(page, renderer);
        await waitForRenderer(page, renderer);
        await showSubscribeButton(page, renderer);
        await expect(subscribeButton(page, renderer, 'Subscribe Playlist')).toBeVisible();
        expect(await requests(page, 'subscribePlaylist')).toHaveLength(1);
    });
});
}

test.describe('cross-suite edits', () => {
    // P1 的已知缺口：網格刪本地歌單曲目之後，資源要等曲庫重新整理才變，TUI 在那之前還看得到它。
    test('a local playlist removal made in the grid shows in the TUI at once', async ({ mount, page }) => {
        await mountProbe(mount, page);
        await page.evaluate(() => window.__libraryProbe!.holdRefresh('refreshLocalSongs'));
        await open(page, 'local-playlist');
        await waitForScope(page, 6);
        await removeEntry(page, 'grid', localKey(1));
        // 刪除確認、提交給資源之後才去刷新曲庫；重新整理被按住，資源是唯一的來源。
        await expect.poll(() => calls(page, 'refreshLocalSongs')).not.toEqual([]);

        await setRenderer(page, 'tui');
        await waitForRenderer(page, 'tui');
        await waitForScope(page, 5, 2_000);
        await expect(page.locator(entrySelector(localKey(1)))).toHaveCount(0);
        expect(await playFilteredIds(page)).not.toContain(localKey(1));

        await page.evaluate(() => window.__libraryProbe!.releaseRefresh('refreshLocalSongs'));
        await page.waitForTimeout(300);
        expect(await scopeCount(page)).toBe(5);
        expect(await playFilteredIds(page)).not.toContain(localKey(1));
    });
});

test.describe('[tui] edits', () => {
    const focusedEntry = (page: Page) => page.locator('[data-library-entry][aria-selected="true"]');

    test('Delete moves the focus to the next row, or to the previous one when the last row went', async ({ mount, page }) => {
        await mountProbe(mount, page, 'tui');
        await open(page, 'local-playlist');
        await waitForScope(page, 6);

        await removeEntry(page, 'tui', localKey(2));
        await waitForScope(page, 5);
        await expect(focusedEntry(page)).toHaveAttribute('data-library-entry', `${localKey(3)}-0`);

        await pressOnGrid(page, 'End');
        await expect(focusedEntry(page)).toHaveAttribute('data-library-entry', `${localKey(6)}-0`);
        await pressOnGrid(page, 'Delete');
        await waitForScope(page, 4);
        await expect(focusedEntry(page)).toHaveAttribute('data-library-entry', `${localKey(5)}-0`);
    });

    test('the footer offers Delete only where the collection can remove entries', async ({ mount, page }) => {
        await mountProbe(mount, page, 'tui');
        await open(page, 'local-playlist');
        await waitForScope(page, 6);
        await expect(page.locator('footer')).toContainText('Del remove');

        await backAndSettle(page);
        await open(page, 'local-all');
        await waitForScope(page, 8);
        await expect(page.locator('footer')).not.toContainText('Del');
        // 不支援刪除的集合按 Delete 什麼都不做。
        await clearLog(page);
        await pressOnGrid(page, 'Delete');
        await page.waitForTimeout(300);
        expect(await scopeCount(page)).toBe(8);
        expect(await calls(page, 'refreshLocalSongs')).toEqual([]);
    });

    test('a daily recommendation date switches the list from the status bar', async ({ mount, page }) => {
        await mountProbe(mount, page, 'tui');
        await open(page, 'online-daily');
        await waitForScope(page, 10);
        const dates = page.locator('[data-tui-daily-date]');
        await expect(dates.getByRole('button', { name: '[2026-09-30]' })).toBeVisible();

        await dates.getByRole('button', { name: '[2026-09-30]' }).click();
        await expect.poll(() => requests(page, 'historySongs')).toHaveLength(1);
        await waitForScope(page, 3);
        await expect(dates.getByRole('button', { name: '[2026-09-30]' })).toHaveAttribute('aria-pressed', 'true');
    });

    // 宿主掛載的對話方塊（手動匹配、實體編輯）必須蓋在 TUI（fixed z-[110]）之上，並接管鍵盤。
    test('host dialogs opened from the TUI sit above it', async ({ mount, page }) => {
        const isOnTop = (selector: string) => page.evaluate((dialogSelector) => {
            const dialog = document.querySelector(dialogSelector);
            if (!dialog) return false;
            const rect = dialog.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
            return Boolean(hit && dialog.contains(hit));
        }, selector);

        await mountProbe(mount, page, 'tui');
        await open(page, 'local-all');
        await waitForScope(page, 8);
        await page.locator(`[data-library-entry="${localKey(1)}-0"] [data-tui-match]`).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        expect(await isOnTop('[role="dialog"]')).toBe(true);
        // 對話方塊開著時 TUI 不接鍵盤（hasBlockingWindow）：方向鍵不移動焦點。
        const focusedBefore = await page.locator('[data-library-entry][aria-selected="true"]').getAttribute('data-library-entry');
        await page.keyboard.press('ArrowDown');
        await expect(page.locator('[data-library-entry][aria-selected="true"]')).toHaveAttribute('data-library-entry', focusedBefore!);
        await page.getByRole('dialog').locator('button:has(svg.lucide-x)').first().click();
        await expect(page.getByRole('dialog')).toHaveCount(0);

        await backAndSettle(page);
        await open(page, 'local-album');
        await waitForScope(page, 4);
        await expect.poll(async () => (await surface(page))?.availableActions ?? []).toContain('edit-entity');
        expect(await runSurface(page, 'edit-entity')).toBe(true);
        await expect(page.getByRole('dialog')).toBeVisible();
        expect(await isOnTop('[role="dialog"]')).toBe(true);
    });
});

test.describe('navigation', () => {
    test('[grid] a nested album opens once, and going back restores the filter and the focused card', async ({ mount, page }) => {
        await mountProbe(mount, page);
        await open(page, 'online-big');
        await waitForScope(page, bigKeys().length);
        await setQuery(page, 'cedar');
        await waitForScope(page, bigKeys('cedar').length);
        await waitForFilteredGrid(page, onlinePlaybackKey(PROBE_PROVIDER_A, 'big-0'));

        // 先把焦點挪離第一張，恢復才有區分度。
        await pressOnGrid(page, 'ArrowRight');
        await page.waitForTimeout(400);
        await pressOnGrid(page, 'Enter');
        await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
        const focusedKey = (await lastCall(page, 'playSong'))!.ids[0];
        expect(focusedKey).not.toBe(bigKeys('cedar')[0]);

        await page.locator(cardSelector(focusedKey)).getByText(PROBE_ALBUM.name, { exact: true }).click();
        await expect.poll(() => stack(page)).toEqual(['Big Playlist', PROBE_ALBUM.name]);
        await waitForScope(page, PROBE_ALBUM.rawIndexes.length);

        // 專輯裡的曲目卡片指回同一張專輯：再點不壓棧。
        const albumCard = cardSelector(onlinePlaybackKey(PROBE_PROVIDER_A, `${PROBE_ALBUM.prefix}-0`));
        await page.locator(albumCard).getByText(PROBE_ALBUM.name, { exact: true }).click();
        await page.waitForTimeout(300);
        expect(await stack(page)).toEqual(['Big Playlist', PROBE_ALBUM.name]);

        await back(page);
        await expect.poll(() => stack(page)).toEqual(['Big Playlist']);
        await waitForScope(page, bigKeys('cedar').length);
        expect(await getQuery(page)).toBe('cedar');
        await page.waitForTimeout(400);
        await clearLog(page);
        await pressOnGrid(page, 'Enter');
        await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
        expect((await lastCall(page, 'playSong'))?.ids).toEqual([focusedKey]);
    });

    // N1（摺疊緊鄰往返）：要進入的正好是上一層時當作一次返回（X → Y → X 變回 X）；更早的層照常壓棧，
    // 棧裡可以有重複，返回沿完整路徑退回。走的是真實的連結點選（宿主的 onOpenAlbum / onOpenArtist → 壓棧判斷）。
    test('[grid] the layer right below the top folds into a back; a deeper layer still pushes', async ({ mount, page }) => {
        await mountProbe(mount, page);
        await open(page, 'online-public');
        await waitForScope(page, expectedPlayableIndexes(fixture['online-public'].rawIndexes).length);
        /** 當前那一層（轉場期間退場的層還在 DOM 裡）裡某張卡片上的歌手 / 專輯名（多位歌手時名字後面帶逗號）。 */
        const link = (surface: 'collection' | 'artist', cardId: string, name: string) => page
            .locator(`[data-library-surface="${surface}"]`).last()
            .locator(`[data-folia-grid-item-id="${cardId}"]`)
            .getByText(new RegExp(`^${name},?$`)).first();
        const songKey = (prefix: string, index: number) => `${onlinePlaybackKey(PROBE_PROVIDER_A, onlineSongId(prefix, index))}-0`;
        const settle = () => page.waitForTimeout(600);

        // A 歌單 → B 專輯（第 1 首的專輯）→ C 客座歌手（專輯第 7 首帶客座）→ D 主歌手（客座熱門第 1 首）。
        await link('collection', songKey('public', 1), PROBE_ALBUM.name).dispatchEvent('click');
        await expect.poll(() => stack(page)).toEqual(['Public Playlist', PROBE_ALBUM.name]);
        await waitForScope(page, PROBE_ALBUM.rawIndexes.length);
        await settle();
        await link('collection', songKey(PROBE_ALBUM.prefix, 7), 'Guest Singer').dispatchEvent('click');
        await expect.poll(() => stack(page)).toEqual(['Public Playlist', PROBE_ALBUM.name, 'Guest Singer']);
        await expect(link('artist', onlineSongId('gtop', 1), 'Probe Artist')).toBeVisible();
        await settle();
        await link('artist', onlineSongId('gtop', 1), 'Probe Artist').dispatchEvent('click');
        await expect.poll(() => stack(page)).toEqual(['Public Playlist', PROBE_ALBUM.name, 'Guest Singer', 'Probe Artist']);
        await expect(link('artist', onlineSongId('artop', 21), 'Guest Singer')).toBeVisible();
        await settle();

        // D 上點 C（上一層）：折成一次返回，不壓棧。
        await link('artist', onlineSongId('artop', 21), 'Guest Singer').dispatchEvent('click');
        await expect.poll(() => stack(page)).toEqual(['Public Playlist', PROBE_ALBUM.name, 'Guest Singer']);
        await expect(link('artist', onlineSongId('gtop', 1), 'Probe Artist')).toBeVisible();
        await settle();
        await link('artist', onlineSongId('gtop', 1), 'Probe Artist').dispatchEvent('click');
        await expect.poll(() => stack(page)).toEqual(['Public Playlist', PROBE_ALBUM.name, 'Guest Singer', 'Probe Artist']);
        await expect(link('artist', onlineSongId('artop', 21), PROBE_ALBUM.name)).toBeVisible();
        await settle();

        // D 上點 B（更早的一層）：照常壓棧，B 在棧裡出現兩次；返回回到 D。
        await link('artist', onlineSongId('artop', 21), PROBE_ALBUM.name).dispatchEvent('click');
        await expect.poll(() => stack(page)).toEqual(['Public Playlist', PROBE_ALBUM.name, 'Guest Singer', 'Probe Artist', PROBE_ALBUM.name]);
        await waitForScope(page, PROBE_ALBUM.rawIndexes.length);
        await settle();
        await back(page);
        await expect.poll(() => stack(page)).toEqual(['Public Playlist', PROBE_ALBUM.name, 'Guest Singer', 'Probe Artist']);
        await expect(page.locator('[data-library-surface="artist"]')).toHaveCount(1);
    });
});

// P4.4：集合裡曲目上的專輯 / 歌手鍊接（網格：卡片上的名字；TUI：行上的按鈕）。core 的規則同一份（core/shared/trackLinks），
// 開啟時壓入的描述由宿主解析；壓棧之前兩套都把焦點寫回會話，返回之後焦點回到那一項。
for (const renderer of RENDERERS) {
test.describe(`[${renderer}] nested opens from collection entries`, () => {
    /**
     * 一個條目上的歌手 / 專輯連結：網格是卡片上的名字（多位歌手時名字後面帶逗號），TUI 是那一行上的按鈕，
     * bravais 是聚焦卡上的文字連結。
     */
    const entryLink = (page: Page, entryKey: string, name: string) => (
        renderer === 'grid'
            ? page.locator(cardSelector(entryKey)).getByText(new RegExp(`^${name},?$`)).first()
            : renderer === 'bravais'
                ? page.locator(`[data-bravais-focus-card="${entryKey}-0"]`).getByRole('button', { name, exact: true })
                : page.locator(`[data-library-entry="${entryKey}-0"]`).getByRole('button', { name, exact: true })
    );
    /** 把焦點挪離第一項再播放它：返回這一項的條目鍵（同時把焦點寫進了會話）。 */
    const focusAwayFromFirst = async (page: Page) => {
        await pressOnGrid(page, renderer === 'tui' ? 'ArrowDown' : 'ArrowRight');
        await page.waitForTimeout(400);
        await clearLog(page);
        await playFocused(page, renderer);
        await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
        return (await lastCall(page, 'playSong'))!.ids[0];
    };
    /** 返回上一層並確認焦點回到了那一項：Enter 播放的就是它。 */
    const backToFocus = async (page: Page, rootName: string, scope: number, focusedKey: string) => {
        await back(page);
        await expect.poll(() => stack(page)).toEqual([rootName]);
        await waitForRenderer(page, renderer);
        await waitForScope(page, scope);
        await page.waitForTimeout(400);
        await clearLog(page);
        await playFocused(page, renderer);
        await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
        expect((await lastCall(page, 'playSong'))?.ids).toEqual([focusedKey]);
    };

    test('an online track opens its provider album and artist, and going back restores the focus', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'online-public');
        const scope = expectedPlayableIndexes(fixture['online-public'].rawIndexes).length;
        await waitForScope(page, scope);
        const focusedKey = await focusAwayFromFirst(page);
        const index = Number(focusedKey.split('-').at(-1));
        const album = hasSecondAlbum(index) ? PROBE_SECOND_ALBUM : PROBE_ALBUM;

        await entryLink(page, focusedKey, album.name).dispatchEvent('click');
        await expect.poll(() => stack(page)).toEqual(['Public Playlist', album.name]);
        expect(await topDescriptor(page)).toEqual({ source: 'online', providerId: PROBE_PROVIDER_A, type: 'album', id: album.id, name: album.name });
        await backToFocus(page, 'Public Playlist', scope, focusedKey);

        await entryLink(page, focusedKey, 'Probe Artist').dispatchEvent('click');
        await expect.poll(() => stack(page)).toEqual(['Public Playlist', 'Probe Artist']);
        expect(await topDescriptor(page)).toEqual({ source: 'online', providerId: PROBE_PROVIDER_A, type: 'artist', id: 'ar-1', name: 'Probe Artist' });
        // B8 起 bravais 自己渲染歌手頁（之前回退給網格）。
        await expect(page.locator(`[data-library-surface="artist"][data-library-renderer="${renderer}"]`)).toHaveCount(1);
        await backToFocus(page, 'Public Playlist', scope, focusedKey);
    });

    test('a local track opens its album and artist entities', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'local-all');
        await waitForScope(page, 8);
        const focusedKey = await focusAwayFromFirst(page);
        const index = Number(focusedKey.split('-').at(-1));
        const albumName = index <= 4 ? LOCAL_ALBUM_NAMES[0] : LOCAL_ALBUM_NAMES[1];

        await entryLink(page, focusedKey, albumName).dispatchEvent('click');
        await expect.poll(async () => (await topDescriptor(page))?.type).toBe('album');
        expect(await topDescriptor(page)).toMatchObject({ source: 'local', type: 'album', name: albumName, entityId: expect.any(String) });
        await expect.poll(() => scopeCount(page)).toBe(4);
        await backToFocus(page, 'All Songs', 8, focusedKey);

        await entryLink(page, focusedKey, LOCAL_ARTIST_NAME).dispatchEvent('click');
        await expect.poll(async () => (await topDescriptor(page))?.type).toBe('artist');
        expect(await topDescriptor(page)).toMatchObject({ source: 'local', type: 'artist', name: LOCAL_ARTIST_NAME, entityId: expect.any(String) });
        await backToFocus(page, 'All Songs', 8, focusedKey);
    });

    test('a Navidrome track opens the Navidrome album and artist', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await open(page, 'navi-playlist');
        await waitForScope(page, 5);
        const focusedKey = await focusAwayFromFirst(page);

        await entryLink(page, focusedKey, 'Navi Mixed').dispatchEvent('click');
        await expect.poll(() => stack(page)).toEqual(['Navi Playlist', 'Navi Mixed']);
        expect(await topDescriptor(page)).toEqual({ source: 'navidrome', type: 'album', id: 'navi-al-2', name: 'Navi Mixed' });
        await backToFocus(page, 'Navi Playlist', 5, focusedKey);

        await entryLink(page, focusedKey, 'Navi Artist').dispatchEvent('click');
        await expect.poll(() => stack(page)).toEqual(['Navi Playlist', 'Navi Artist']);
        expect(await topDescriptor(page)).toEqual({ source: 'navidrome', type: 'artist', id: 'navi-ar-1', name: 'Navi Artist' });
        await backToFocus(page, 'Navi Playlist', 5, focusedKey);
    });
});
}

// TUI 的鍵盤入口（P4.4）：Alt+Enter 開啟焦點行的專輯、Alt+Shift+Enter 開啟它的歌手（與歌手頁歌曲欄同一組鍵）。
// 只挪焦點、不播放：返回後焦點仍回到那一行，靠的是壓棧前與解除安裝時把焦點寫回會話。
test.describe('[tui-only] nested opens from the keyboard', () => {
    const focusedEntry = (page: Page) => page.locator('[data-library-entry][aria-selected="true"]');

    test('Alt+Enter opens the focused row\'s album, Alt+Shift+Enter its artist, and the focus survives both round trips', async ({ mount, page }) => {
        await mountProbe(mount, page, 'tui');
        await open(page, 'online-public');
        const scope = expectedPlayableIndexes(fixture['online-public'].rawIndexes).length;
        await waitForScope(page, scope);
        const focusedKey = onlinePlaybackKey(PROBE_PROVIDER_A, 'public-2');
        await pressOnGrid(page, 'ArrowDown');
        await pressOnGrid(page, 'ArrowDown');
        await expect(focusedEntry(page)).toHaveAttribute('data-library-entry', `${focusedKey}-0`);
        await expect(page.locator('[data-library-renderer="tui"] footer')).toContainText('Alt+Enter album');

        await pressOnGrid(page, 'Alt+Enter');
        await expect.poll(() => stack(page)).toEqual(['Public Playlist', PROBE_ALBUM.name]);
        expect(await topDescriptor(page)).toMatchObject({ source: 'online', type: 'album', id: PROBE_ALBUM.id });
        await back(page);
        await expect.poll(() => stack(page)).toEqual(['Public Playlist']);
        await expect(focusedEntry(page)).toHaveAttribute('data-library-entry', `${focusedKey}-0`);

        await pressOnGrid(page, 'Alt+Shift+Enter');
        await expect.poll(() => stack(page)).toEqual(['Public Playlist', 'Probe Artist']);
        expect(await topDescriptor(page)).toMatchObject({ source: 'online', type: 'artist', id: 'ar-1' });
        await back(page);
        await expect.poll(() => stack(page)).toEqual(['Public Playlist']);
        await expect(focusedEntry(page)).toHaveAttribute('data-library-entry', `${focusedKey}-0`);
        expect(await calls(page, 'playSong')).toEqual([]);
    });

    test('leaving without moving the focus leaves the session focus alone', async ({ mount, page }) => {
        await mountProbe(mount, page);
        await open(page, 'online-public');
        const scope = expectedPlayableIndexes(fixture['online-public'].rawIndexes).length;
        await waitForScope(page, scope);
        // 網格里播放第二張：會話記下它。
        await pressOnGrid(page, 'ArrowRight');
        await page.waitForTimeout(400);
        await pressOnGrid(page, 'Enter');
        await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
        const focusedKey = (await lastCall(page, 'playSong'))!.ids[0];
        const index = Number(focusedKey.split('-').at(-1));
        // 換到 TUI，篩掉那一首：TUI 的焦點落在第一行。不動焦點就離開——解除安裝時不寫回，會話裡還是網格記下的那首。
        await setRenderer(page, 'tui');
        await waitForRenderer(page, 'tui');
        await setQuery(page, PROBE_WORDS[(index + 1) % PROBE_WORDS.length].toLowerCase());
        await expect(page.locator(entrySelector(focusedKey))).toHaveCount(0);
        await expect(focusedEntry(page)).toHaveCount(1);
        await backAndSettle(page);

        await open(page, 'online-public');
        await waitForRenderer(page, 'tui');
        await setQuery(page, '');
        await waitForScope(page, scope);
        await expect(focusedEntry(page)).toHaveAttribute('data-library-entry', `${focusedKey}-0`);
    });
});

// P4.5：「完成」與「離開」由宿主統一，兩套 suite 同一個手勢同一個含義——返回按鈕 = 完成（清掉這一層的瀏覽會話，
// 每套 suite 忘掉這一層的佈局記錄）；Escape 與瀏覽器後退 = 離開但保留。
const PUBLIC_SESSION_KEY = `online:${PROBE_PROVIDER_A}:playlist:public`;
const browseSession = (page: Page, sessionKey = PUBLIC_SESSION_KEY) => (
    page.evaluate(key => window.__libraryProbe!.browseSession(key), sessionKey)
);
const gridLayoutRecord = (page: Page, sessionKey = PUBLIC_SESSION_KEY) => (
    page.evaluate(key => sessionStorage.getItem(`folia_gridview_state:v2:${key}`), sessionKey)
);
/** 顯式的返回按鈕：網格是左上角的圓形按鈕，TUI 是狀態列的 [← Back]，bravais 是縫麵包屑行的 ‹。 */
const pressBackButton = async (page: Page, renderer: Renderer) => {
    if (renderer === 'bravais') {
        await page.locator('[data-library-stage="bravais"] [data-bravais-seam-action="back"]').click();
    } else if (renderer === 'grid') {
        await page.locator('[data-library-renderer="grid"] button').filter({ has: page.locator('svg.lucide-chevron-left') }).first().click();
    } else {
        await page.locator('[data-library-renderer="tui"] [data-tui-back]').click();
    }
};

for (const renderer of RENDERERS) {
test.describe(`[${renderer}] done and leave`, () => {
    /** 開啟公開歌單、篩選、把焦點挪離第一項並播放它（焦點寫進會話）；返回焦點那一項的條目鍵。 */
    const openFilteredAndFocus = async (page: Page, query: string | null) => {
        await open(page, 'online-public');
        await waitForScope(page, expectedPlayableIndexes(fixture['online-public'].rawIndexes).length);
        if (query) {
            await setQuery(page, query);
            await waitForScope(page, expectedPlayableIndexes(fixture['online-public'].rawIndexes, query).length);
            await page.waitForTimeout(400);
        }
        await pressOnGrid(page, renderer === 'tui' ? 'ArrowDown' : 'ArrowRight');
        await page.waitForTimeout(400);
        await clearLog(page);
        await playFocused(page, renderer);
        await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
        const focusedKey = (await lastCall(page, 'playSong'))!.ids[0];
        await expect.poll(async () => (await browseSession(page))?.focusedEntryKey).toBe(`${focusedKey}-0`);
        return focusedKey;
    };

    test('browser back keeps the filter and the focus', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        const focusedKey = await openFilteredAndFocus(page, 'amber');
        await backAndSettle(page);
        expect(await browseSession(page)).toEqual({ query: 'amber', focusedEntryKey: `${focusedKey}-0` });

        await open(page, 'online-public');
        await expect.poll(() => getQuery(page)).toBe('amber');
        await waitForScope(page, expectedPlayableIndexes(fixture['online-public'].rawIndexes, 'amber').length);
    });

    test('Escape keeps the focus (the ladder only clears the filter first)', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        const focusedKey = await openFilteredAndFocus(page, null);
        // bravais 的 Esc 是逐級的階梯（聚焦卡 → 鍵盤焦點 → 返回），每按一次只處理一級。
        for (let press = 0; press < (renderer === 'bravais' ? 4 : 1); press += 1) {
            if ((await stack(page)).length === 0) break;
            await pressOnGrid(page, 'Escape');
        }
        await expect.poll(() => stack(page)).toEqual([]);
        await expect(page.locator('[data-library-renderer]')).toHaveCount(0);
        expect((await browseSession(page))?.focusedEntryKey).toBe(`${focusedKey}-0`);
    });

    test('the back button forgets the filter and the focus', async ({ mount, page }) => {
        await mountProbe(mount, page, renderer);
        await openFilteredAndFocus(page, 'amber');
        await pressBackButton(page, renderer);
        await expect.poll(() => stack(page)).toEqual([]);
        await expect(page.locator('[data-library-renderer]')).toHaveCount(0);
        // TUI 解除安裝時會想把動過的焦點寫回：會話的「代」擋住了它，清掉的會話不會被寫出來。
        expect(await browseSession(page)).toBeNull();
        expect(await gridLayoutRecord(page)).toBeNull();

        await open(page, 'online-public');
        await waitForScope(page, expectedPlayableIndexes(fixture['online-public'].rawIndexes).length);
        expect(await getQuery(page)).toBe('');
    });
});
}

test.describe('done clears every suite\'s layout records', () => {
    test('[grid] the grid back button drops the grid layout record of that collection', async ({ mount, page }) => {
        await mountProbe(mount, page);
        await open(page, 'online-public');
        await waitForScope(page, expectedPlayableIndexes(fixture['online-public'].rawIndexes).length);
        await pressOnGrid(page, 'ArrowRight');
        await page.waitForTimeout(400);
        await pressOnGrid(page, 'Enter');
        await expect.poll(() => gridLayoutRecord(page)).not.toBeNull();

        await pressBackButton(page, 'grid');
        await expect(page.locator('[data-library-renderer]')).toHaveCount(0);
        expect(await gridLayoutRecord(page)).toBeNull();
    });

    test('[tui] the TUI back button drops the grid record too, so the grid starts fresh next time', async ({ mount, page }) => {
        await mountProbe(mount, page);
        await open(page, 'online-public');
        await waitForScope(page, expectedPlayableIndexes(fixture['online-public'].rawIndexes).length);
        await pressOnGrid(page, 'ArrowRight');
        await page.waitForTimeout(400);
        await pressOnGrid(page, 'Enter');
        await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
        const focusedKey = (await lastCall(page, 'playSong'))!.ids[0];
        await expect.poll(() => gridLayoutRecord(page)).not.toBeNull();

        await setRenderer(page, 'tui');
        await waitForRenderer(page, 'tui');
        await pressBackButton(page, 'tui');
        await expect(page.locator('[data-library-renderer]')).toHaveCount(0);
        expect(await gridLayoutRecord(page)).toBeNull();
        expect(await browseSession(page)).toBeNull();

        // 回到網格再開啟：沒有記錄可恢復，焦點不再是上次那張。
        await setRenderer(page, 'grid');
        await open(page, 'online-public');
        await waitForRenderer(page, 'grid');
        await waitForScope(page, expectedPlayableIndexes(fixture['online-public'].rawIndexes).length);
        await page.waitForTimeout(600);
        await clearLog(page);
        await pressOnGrid(page, 'Enter');
        await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
        expect((await lastCall(page, 'playSong'))?.ids).not.toEqual([focusedKey]);
    });
});

// 瀏覽器後退（探針的 back() 就是 popstate 那條路：先通知「將要彈棧」，再改 store）與應用內返回一樣跑網格的 beforeBack：
// 巢狀返回時封面從正在離開的那一頁飛回上一頁（載體 data-folia-collection-morph="cover"，方向 out）。P4.5 之前 popstate
// 繞過宿主，這一層直接切走、沒有轉場。飛回去要量得到卡片上的封面圖（morphProbes 的 measureCard），探針的固定資料預設
// 不帶封面，所以這一組用 ?covers 的資料（withCovers）。
test.describe('suite backdrop', () => {
    test('the host follows grid motion settings and uses a neutral TUI backdrop', async ({ mount, page }) => {
        await mountProbe(mount, page);
        await open(page, 'online-public');
        await waitForScope(page, expectedPlayableIndexes(fixture['online-public'].rawIndexes).length);
        // 讀真實 motion 元素的 props，避免用測試專屬 data 屬性複述契約而漏掉宿主接線。
        const readBackdrop = () => page.evaluate(async () => {
            const modulePath = '/dev/probes/homeBehavior/reactFiberProbe.ts';
            const { currentRootFiber, findFibers } = await import(/* @vite-ignore */ modulePath);
            const props = findFibers(currentRootFiber(), (fiber: { memoizedProps?: Record<string, unknown> }) => (
                fiber.memoizedProps?.['data-library-backdrop'] === '' && Boolean(fiber.memoizedProps?.transition)
            ))[0]?.memoizedProps;
            return props ? { enter: props.transition, exit: props.exit } : null;
        });
        await expect.poll(readBackdrop).toEqual({
            enter: { duration: 0.62, ease: [0.22, 1, 0.36, 1] },
            exit: { opacity: 0, transition: { duration: 0.28, ease: [0.4, 0, 0.2, 1] } },
        });
        const setReduced = (enabled: boolean) => page.evaluate(async value => {
            const modulePath = '/src/stores/useMotionSettingsStore.ts';
            const { useMotionSettingsStore } = await import(/* @vite-ignore */ modulePath);
            useMotionSettingsStore.getState().handleToggleReducedMotionSurface('collectionMorph', value);
        }, enabled);
        const neutral = { enter: { duration: 0.18, ease: [0.16, 1, 0.3, 1] }, exit: { opacity: 0 } };
        await setReduced(true);
        await expect.poll(readBackdrop).toEqual(neutral);
        await setReduced(false);
        await expect.poll(async () => (await readBackdrop())?.enter).toEqual({ duration: 0.62, ease: [0.22, 1, 0.36, 1] });
        await setRenderer(page, 'tui');
        await waitForRenderer(page, 'tui');
        await expect.poll(readBackdrop).toEqual(neutral);
        await setReduced(true);
        await expect.poll(readBackdrop).toEqual(neutral);
        await setRenderer(page, 'grid');
        await waitForRenderer(page, 'grid');
        await expect.poll(readBackdrop).toEqual(neutral);
    });
});

test.describe('browser back and the suite transitions', () => {
    const watchExitLayer = (page: Page) => page.evaluate(() => {
        const flag = window as unknown as { __exitSeen?: number };
        flag.__exitSeen = 0;
        let present = false;
        new MutationObserver(() => {
            const now = Boolean(document.querySelector('[data-folia-collection-morph="cover"][data-folia-collection-morph-direction="out"]'));
            if (now && !present) flag.__exitSeen = (flag.__exitSeen ?? 0) + 1;
            present = now;
        }).observe(document.body, { childList: true, subtree: true });
    });
    const exitLayersSeen = (page: Page) => page.evaluate(() => (window as unknown as { __exitSeen?: number }).__exitSeen ?? 0);
    /** 探針按位址列的 ?covers 給歌配封面（fakeProviders 的 PROBE_COVERS，模組載入時讀），所以要在頁面指令碼之前改地址。 */
    const withCovers = (page: Page) => page.addInitScript(() => {
        if (!new URLSearchParams(window.location.search).has('covers')) {
            window.history.replaceState(window.history.state, '', `${window.location.pathname}?covers=1${window.location.hash}`);
        }
    });
    const openNestedAlbum = async (page: Page) => {
        await open(page, 'online-public');
        await waitForScope(page, expectedPlayableIndexes(fixture['online-public'].rawIndexes).length);
        const songKey = onlinePlaybackKey(PROBE_PROVIDER_A, 'public-1');
        await page.locator(cardSelector(songKey)).getByText(PROBE_ALBUM.name, { exact: true }).first().dispatchEvent('click');
        await expect.poll(() => stack(page)).toEqual(['Public Playlist', PROBE_ALBUM.name]);
        await waitForScope(page, PROBE_ALBUM.rawIndexes.length);
        // 等巢狀層的級聯入場落定，退場才有 hero 可量。
        await page.waitForTimeout(1500);
    };

    test('[grid] browser back from a nested album plays the reverse transition', async ({ mount, page }) => {
        await withCovers(page);
        await mountProbe(mount, page);
        await openNestedAlbum(page);
        await watchExitLayer(page);
        await back(page);
        await expect.poll(() => stack(page)).toEqual(['Public Playlist']);
        await expect.poll(() => exitLayersSeen(page)).toBe(1);
        await expect(page.locator('[data-folia-collection-morph="cover"][data-folia-collection-morph-direction="out"]')).toHaveCount(0, { timeout: 5_000 });
        await waitForScope(page, expectedPlayableIndexes(fixture['online-public'].rawIndexes).length);
    });

    // 應用內返回先跑 beforeBack 再彈棧；隨後的彈棧通知認出這次彈棧、不再跑第二遍。
    test('[grid] Escape from a nested album still plays it', async ({ mount, page }) => {
        await withCovers(page);
        await mountProbe(mount, page);
        await openNestedAlbum(page);
        await watchExitLayer(page);
        await pressOnGrid(page, 'Escape');
        await expect.poll(() => stack(page)).toEqual(['Public Playlist']);
        await expect.poll(() => exitLayersSeen(page)).toBe(1);
        await expect(page.locator('[data-folia-collection-morph="cover"][data-folia-collection-morph-direction="out"]')).toHaveCount(0, { timeout: 5_000 });
        await page.waitForTimeout(300);
        expect(await exitLayersSeen(page)).toBe(1);
    });
});

test.describe('renderer switch', () => {
    test('switching keeps the filter, the scope, the focused song and the play queue, and never refetches', async ({ mount, page }) => {
        await mountProbe(mount, page);
        await open(page, 'online-big');
        await waitForScope(page, bigKeys().length);
        await setQuery(page, 'cedar');
        await waitForScope(page, bigKeys('cedar').length);
        await waitForFilteredGrid(page, onlinePlaybackKey(PROBE_PROVIDER_A, 'big-0'));
        await pressOnGrid(page, 'ArrowRight');
        await page.waitForTimeout(400);
        await pressOnGrid(page, 'Enter');
        await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
        const focusedKey = (await lastCall(page, 'playSong'))!.ids[0];
        expect(focusedKey).not.toBe(bigKeys('cedar')[0]);
        await clearLog(page);

        await setRenderer(page, 'tui');
        await waitForRenderer(page, 'tui');
        expect(await getQuery(page)).toBe('cedar');
        await waitForScope(page, bigKeys('cedar').length);
        expect(await playFilteredIds(page)).toEqual(bigKeys('cedar'));
        await pressOnGrid(page, 'Enter');
        await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
        expect(await lastCall(page, 'playSong')).toMatchObject({ ids: [focusedKey], queueIds: bigKeys('cedar') });

        await setRenderer(page, 'grid');
        await waitForRenderer(page, 'grid');
        await expect(page.locator('[data-library-renderer="tui"]')).toHaveCount(0);
        await page.waitForTimeout(400);
        await pressOnGrid(page, 'Enter');
        await expect.poll(() => calls(page, 'playSong')).toHaveLength(2);
        expect((await lastCall(page, 'playSong'))?.ids).toEqual([focusedKey]);
        expect(await requests(page, 'playlistTracks')).toEqual([]);
    });

    test('a local sort chosen in one renderer orders the other', async ({ mount, page }) => {
        await mountProbe(mount, page);
        await open(page, 'local-all');
        await waitForScope(page, 8);
        await runSurface(page, 'sort-modified-date');
        await expect.poll(() => playFilteredIds(page)).toEqual(LOCAL_SORT_ORDERS.modifiedAsc.map(localKey));

        await setRenderer(page, 'tui');
        await waitForRenderer(page, 'tui');
        await expect.poll(() => playFilteredIds(page)).toEqual(LOCAL_SORT_ORDERS.modifiedAsc.map(localKey));
        await expect(page.locator('[data-tui-row="0"]')).toHaveAttribute('data-library-entry', `${localKey(8)}-0`);
    });

    test('[tui] Escape clears the filter first, then leaves without a reverse transition', async ({ mount, page }) => {
        await mountProbe(mount, page, 'tui');
        await open(page, 'online-big');
        await waitForScope(page, bigKeys().length);
        await setQuery(page, 'cedar');
        await waitForScope(page, bigKeys('cedar').length);

        await pressOnGrid(page, 'Escape');
        await expect.poll(() => getQuery(page)).toBe('');
        expect(await stack(page)).toEqual(['Big Playlist']);
        await pressOnGrid(page, 'Escape');
        await expect.poll(() => stack(page)).toEqual([]);
        await expect(page.locator('[data-folia-collection-morph]')).toHaveCount(0);
    });

    test('[tui] keeps the DOM bounded on a big playlist and End reaches the last row', async ({ mount, page }) => {
        await mountProbe(mount, page, 'tui');
        await open(page, 'online-slow');
        const total = fixture['online-slow'].rawIndexes.length;
        await waitForScope(page, expectedPlayableIndexes(fixture['online-slow'].rawIndexes).length, 20_000);
        expect(await page.locator('[data-tui-row]').count()).toBeLessThan(80);

        await pressOnGrid(page, 'End');
        await expect(page.locator(`[data-tui-row="${total - 1}"]`)).toHaveAttribute('aria-selected', 'true');
        expect(await page.locator('[data-tui-row]').count()).toBeLessThan(80);
    });
});

test.describe('suites', () => {
    test("the parameterised suite list is the registry's, and the old renderer names still work", async ({ mount, page }) => {
        await mountProbe(mount, page);
        const suites = await page.evaluate(() => window.__libraryProbe!.suites());
        expect([...suites].sort()).toEqual([...RENDERERS].sort());
        await open(page, 'local-all');
        await waitForRenderer(page, 'grid');
        await page.evaluate(() => window.__libraryProbe!.setRenderer('tui'));
        await waitForRenderer(page, 'tui');
        expect(await page.evaluate(() => window.__libraryProbe!.renderer())).toBe('tui');
        expect(await page.evaluate(() => window.__libraryProbe!.suite())).toBe('tui');
    });

    // P4.3 起 TUI 自己渲染歌手頁（回退規則本身由 test/unit/library/registry.test.ts 用一套沒有歌手頁的假 suite 守著）。
    test('[tui] the TUI renders the artist page itself, and going back returns to the TUI collection', async ({ mount, page }) => {
        await mountProbe(mount, page, 'tui');
        await open(page, 'local-all');
        await waitForRenderer(page, 'tui');
        await waitForScope(page, 8);
        expect(await page.evaluate(() => window.__libraryProbe!.resolveSurface('artist'))).toMatchObject({ suiteId: 'tui', isFallback: false });

        expect(await page.evaluate(() => window.__libraryProbe!.pushArtist())).toBe(true);
        await expect(page.locator('[data-library-surface="artist"][data-library-renderer="tui"]')).toHaveCount(1);
        await expect(page.locator('[data-library-surface="artist"][data-library-renderer="grid"]')).toHaveCount(0);
        await expect(page.locator('[data-library-surface="collection"]')).toHaveCount(0);
        expect(await page.evaluate(() => window.__libraryProbe!.suite())).toBe('tui');

        await back(page);
        await waitForRenderer(page, 'tui');
        await expect(page.locator('[data-library-surface="artist"]')).toHaveCount(0);
        await waitForScope(page, 8);
        expect(await playFilteredIds(page)).toHaveLength(8);
    });

    // 上一條用例自 R3 起偶發失敗（約 1/3）：返回之後歌手頁停在 0 透明度、計數仍為 1。根因與 P3.5 修掉的
    // 「開啟集合後馬上關掉」相同——本地歌手頁的專輯在退場開始之後才到，列表按鈕在退場中途掛上，宿主的
    // AnimatePresence 等不到它完成。這裡把時機固定下來：壓入歌手頁後不等它的資料，立刻返回。
    for (const renderer of RENDERERS) {
        test(`[${renderer}] going back from an artist page right after it opened leaves no artist layer behind`, async ({ mount, page }) => {
            await mountProbe(mount, page, renderer);
            await open(page, 'local-all');
            await waitForRenderer(page, renderer);
            await waitForScope(page, 8);
            for (let round = 0; round < 3; round += 1) {
                expect(await page.evaluate(() => window.__libraryProbe!.pushArtist())).toBe(true);
                await back(page);
                await expect(page.locator('[data-library-surface="artist"]'), `round ${round}`).toHaveCount(0);
                await waitForRenderer(page, renderer);
            }
            await waitForScope(page, 8);
            expect(await playFilteredIds(page)).toHaveLength(8);
        });
    }

    for (const renderer of RENDERERS) {
        test(`[${renderer}] the command surface offers only actions the suite declares`, async ({ mount, page }) => {
            await mountProbe(mount, page, renderer);
            await open(page, 'local-folder');
            await waitForRenderer(page, renderer);
            await expect.poll(async () => (await surface(page))?.availableActions.length ?? 0).toBeGreaterThan(0);

            const { declaredActions } = await page.evaluate(() => window.__libraryProbe!.resolveSurface('collection'));
            const available = (await surface(page))!.availableActions;
            const undeclared = available.filter(action => {
                const source = GRID_SURFACE_ACTION_SOURCES[action];
                return 'action' in source
                    ? !declaredActions.actions.includes(source.action)
                    : !declaredActions.extraActions.includes(source.extra);
            });
            expect(undeclared).toEqual([]);
            expect(available).toEqual(expect.arrayContaining(['play-filtered', 'enqueue-filtered', 'sort-file-name']));
            // 本地資料夾的重掃、整理是 core 動作，兩套 UI 都聲明瞭；兩個面板是網格的區域性動作，TUI 沒有。
            expect(available).toEqual(expect.arrayContaining(['resync-folder', 'organize-song-info']));
            const gridOnly: GridSurfaceActionId[] = ['toggle-info-panel', 'toggle-track-list'];
            if (renderer === 'grid') expect(available).toEqual(expect.arrayContaining(gridOnly));
            else expect(available.filter(action => gridOnly.includes(action))).toEqual([]);
        });
    }

    // 同一個控制器（宿主持有，換 suite 不重建）：TUI 自 P2.4 宣告 subscribe，命令面板在兩邊都發布 toggle-subscribe；
    // 只是開啟集合、換 suite 不會發出任何訂閱請求。
    test('[tui] toggle-subscribe is published on the TUI surface too, and switching suites sends nothing', async ({ mount, page }) => {
        await mountProbe(mount, page, 'tui');
        await open(page, 'online-public');
        await waitForRenderer(page, 'tui');
        await waitForScope(page, expectedPlayableIndexes(fixture['online-public'].rawIndexes).length);

        const { declaredActions } = await page.evaluate(() => window.__libraryProbe!.resolveSurface('collection'));
        expect(declaredActions.actions).toContain('subscribe');
        await expect.poll(async () => (await surface(page))?.availableActions ?? []).toContain('toggle-subscribe');
        await expect(page.locator('[data-tui-subscribe]')).toHaveAttribute('data-tui-subscribe', 'off');

        await setRenderer(page, 'grid');
        await waitForRenderer(page, 'grid');
        await expect.poll(async () => (await surface(page))?.availableActions ?? []).toContain('toggle-subscribe');
        expect(await requests(page, 'subscribePlaylist')).toEqual([]);
    });
});

// B7：bravais 集合頁自己的互動（雙模式、列表面板、表單態、日期步進、過濾框 ↓ 交給牆）。都經語義標記驅動：
// 磁貼的 data-bravais-slot / data-library-entry、面板的 data-bravais-list(-row)、縫的 data-bravais-seam-action / form。
test.describe('[bravais-only] collection page', () => {
    const PUBLIC = fixture['online-public'];
    const publicScope = () => expectedPlayableIndexes(PUBLIC.rawIndexes).length;
    const collectionAnchor = (page: Page) => page.locator('[data-library-surface="collection"][data-library-renderer="bravais"]');
    /** 此刻牆上每個有內容的 slot 顯示的條目鍵（翻牌放完之後讀）。 */
    const wallEntries = (page: Page) => page.evaluate(() => Object.fromEntries(
        [...document.querySelectorAll<HTMLElement>('.bravais-tile[data-library-entry]')]
            .map(tile => [tile.dataset.bravaisSlot ?? '', tile.dataset.libraryEntry ?? '']),
    ));
    const settleFlips = (page: Page) => page.waitForTimeout(1200);
    const openPublic = async (mount: (id: string) => Promise<unknown>, page: Page) => {
        await mountProbe(mount, page, 'bravais');
        await open(page, 'online-public');
        await waitForScope(page, publicScope());
        await settleFlips(page);
    };

    test('filtering degrades to a finite collage without repeats; clearing flips back with the start offset kept', async ({ mount, page }) => {
        await openPublic(mount, page);
        await expect(collectionAnchor(page)).toHaveAttribute('data-bravais-mode', 'infinite');
        const before = await wallEntries(page);
        // 無限拼貼：同一條目有好幾份。
        expect(new Set(Object.values(before)).size).toBeLessThan(Object.values(before).length);

        await setQuery(page, 'amber');
        await waitForScope(page, expectedPlayableIndexes(PUBLIC.rawIndexes, 'amber').length);
        await expect(collectionAnchor(page)).toHaveAttribute('data-bravais-mode', 'finite');
        await settleFlips(page);
        const filtered = Object.values(await wallEntries(page));
        expect(new Set(filtered).size).toBe(filtered.length);
        // 牆上放的是全部匹配項（不可播放的也在，灰顯），播放範圍才跳過它們。
        const matchIndexes = PUBLIC.rawIndexes.filter(index => onlineSearchText(index).includes('amber'));
        const matches = keysOf(PROBE_PROVIDER_A, PUBLIC.prefix, matchIndexes).map(key => `${key}-0`);
        expect(filtered.every(entry => matches.includes(entry))).toBe(true);
        await expect(page.locator('[data-bravais-seam-filter="active"]')).toBeVisible();

        await setQuery(page, '');
        await expect(collectionAnchor(page)).toHaveAttribute('data-bravais-mode', 'infinite');
        await settleFlips(page);
        const after = await wallEntries(page);
        const shared = Object.keys(before).filter(slot => slot in after);
        expect(shared.length).toBeGreaterThan(0);
        expect(shared.filter(slot => before[slot] !== after[slot])).toEqual([]);
    });

    test('the filter box hands the keyboard to rank 0 on arrow down and keeps the filter', async ({ mount, page }) => {
        await openPublic(mount, page);
        await setQuery(page, 'cedar');
        const matches = keysOf(PROBE_PROVIDER_A, PUBLIC.prefix, expectedPlayableIndexes(PUBLIC.rawIndexes, 'cedar'));
        await waitForScope(page, matches.length);
        await settleFlips(page);
        // 命令面板的過濾框（Ctrl/Cmd+F、列表裡的 filter-view，bravais 上是浮層）裡按 ↓ 走的就是這個註冊
        // （CommandFilterAnchor.focusResults）；縫裡輸入位的 ↓ 見下一條。
        const handled = await page.evaluate(async () => {
            const storePath = '/src/stores/useAppViewStore.ts';
            const { useAppViewStore } = await import(/* @vite-ignore */ storePath);
            return useAppViewStore.getState().commandFilter?.focusResults?.() ?? false;
        });
        expect(handled).toBe(true);
        await expect(page.locator('.bravais-tile[data-bravais-focused]')).toHaveAttribute('data-library-entry', `${matches[0]}-0`);
        expect(await getQuery(page)).toBe('cedar');
        await clearLog(page);
        await playFocused(page, 'bravais');
        await expect.poll(async () => (await lastCall(page, 'playSong'))?.ids).toEqual([matches[0]]);
    });

    // 設計稿 §7.6：每面牆的當前頁過濾是縫自己的輸入位——牆上直接打字（命令面板經 ownInput 交過來；元件探針裡是
    // paletteTypingStandIn），不是命令面板的內聯框。
    const filterInput = (page: Page) => page.locator('[data-library-stage="bravais"] [data-bravais-filter-input]');

    test('typing on the wall goes into the seam own filter input; arrow down hands the keyboard to rank 0 and keeps the filter', async ({ mount, page }) => {
        await openPublic(mount, page);
        await pressOnGrid(page, 'c');
        await expect(filterInput(page)).toBeFocused();
        await page.keyboard.type('edar');
        await expect(filterInput(page)).toHaveValue('cedar');
        expect(await getQuery(page)).toBe('cedar');
        // 不是命令面板的框：縫裡只有自己的輸入位（下劃線、「過濾當前頁」）。
        await expect(page.getByTestId('command-palette-filter')).toHaveCount(0);
        await expect(filterInput(page)).toHaveAttribute('placeholder', 'Filter this page');
        const matches = keysOf(PROBE_PROVIDER_A, PUBLIC.prefix, expectedPlayableIndexes(PUBLIC.rawIndexes, 'cedar'));
        await waitForScope(page, matches.length);
        await expect(collectionAnchor(page)).toHaveAttribute('data-bravais-mode', 'finite');
        // 匹配數在輸入位右邊（牆上放的是全部匹配項，不可播放的也在）。
        const matchCount = PUBLIC.rawIndexes.filter(index => onlineSearchText(index).includes('cedar')).length;
        await expect(page.locator('[data-bravais-filter-count]')).toHaveText(new RegExp(`^${matchCount} / \\d+$`));
        await settleFlips(page);
        await page.keyboard.press('ArrowDown');
        await expect(page.locator('.bravais-tile[data-bravais-focused]')).toHaveAttribute('data-library-entry', `${matches[0]}-0`);
        await expect(filterInput(page)).not.toBeFocused();
        expect(await getQuery(page)).toBe('cedar');
        await clearLog(page);
        await playFocused(page, 'bravais');
        await expect.poll(async () => (await lastCall(page, 'playSong'))?.ids).toEqual([matches[0]]);
    });

    test('Escape in the seam input clears the words first, then ends the input without leaving the collection', async ({ mount, page }) => {
        await openPublic(mount, page);
        await pressOnGrid(page, 'a');
        await page.keyboard.type('mber');
        await expect(filterInput(page)).toHaveValue('amber');
        await expect(collectionAnchor(page)).toHaveAttribute('data-bravais-mode', 'finite');
        await page.keyboard.press('Escape');
        await expect(filterInput(page)).toHaveValue('');
        await expect(filterInput(page)).toBeFocused();
        expect(await getQuery(page)).toBe('');
        await expect(collectionAnchor(page)).toHaveAttribute('data-bravais-mode', 'infinite');
        await page.keyboard.press('Escape');
        await expect(filterInput(page)).not.toBeFocused();
        expect(await stack(page)).toEqual(['Public Playlist']);
    });

    test('typing on the spine opens the seam to the full strip for the input, and it folds back once the input ends', async ({ mount, page }) => {
        await openPublic(mount, page);
        const seam = page.locator('[data-library-stage="bravais"] [data-bravais-seam]');
        // fb10：點標題區域收成書脊（原來是麵包屑行右側的「收起」）。
        await page.locator('[data-library-stage="bravais"] .bravais-seam-full .bravais-seam-title-area').click();
        await expect(seam).toHaveAttribute('data-bravais-seam', 'spine');
        await pressOnGrid(page, 'a');
        // 書脊上沒有輸入框：這一下先追加進過濾詞，縫臨時展開成完整資訊條，輸入位掛上後拿焦點（游標在末尾）。
        await expect(seam).toHaveAttribute('data-bravais-seam', 'full');
        await expect(seam).toHaveAttribute('data-bravais-seam-level', 'spine');
        await expect(filterInput(page)).toBeFocused();
        await page.keyboard.type('mber');
        await expect(filterInput(page)).toHaveValue('amber');
        // ↓ 交給牆：輸入結束，縫縮回書脊；過濾詞還在，書脊上是強調色的過濾圖示。
        await settleFlips(page);
        await page.keyboard.press('ArrowDown');
        await expect(seam).toHaveAttribute('data-bravais-seam', 'spine');
        expect(await getQuery(page)).toBe('amber');
        await expect(seam.locator('[data-bravais-seam-action="filter"]')).toBeVisible();
        // 點它重新展開、焦點回到輸入位；清空並結束輸入後縮回原等級。
        await seam.locator('[data-bravais-seam-action="filter"]').click();
        await expect(seam).toHaveAttribute('data-bravais-seam', 'full');
        await expect(filterInput(page)).toBeFocused();
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
        await expect(seam).toHaveAttribute('data-bravais-seam', 'spine');
        expect(await getQuery(page)).toBe('');
    });

    test('the list panel is a navigation step: the crumb gains "List", Escape and browser back close it before leaving', async ({ mount, page }) => {
        await openPublic(mount, page);
        await openBravaisList(page);
        await expect(page.locator('[data-bravais-list] .bravais-seam-crumb-trail')).toContainText('List');
        expect(await page.evaluate(() => (window.history.state as { bravaisPanel?: string } | null)?.bravaisPanel ?? null)).toBe(PUBLIC_SESSION_KEY);

        await pressOnGrid(page, 'Escape');
        await expect(page.locator('[data-bravais-list]')).toHaveCount(0);
        expect(await stack(page)).toEqual(['Public Playlist']);

        await openBravaisList(page);
        await page.goBack();
        await expect(page.locator('[data-bravais-list]')).toHaveCount(0);
        expect(await stack(page)).toEqual(['Public Playlist']);

        await pressOnGrid(page, 'Escape');
        await expect.poll(() => stack(page)).toEqual([]);
    });

    test('hovering a list row marks its copies on the wall; a click flies to the nearest copy and opens it', async ({ mount, page }) => {
        await openPublic(mount, page);
        await openBravaisList(page);
        const entryKey = `${onlinePlaybackKey(PROBE_PROVIDER_A, `${PUBLIC.prefix}-3`)}-0`;
        await page.locator(`[data-bravais-list-row="${entryKey}"]`).hover();
        const linked = page.locator('.bravais-tile[data-bravais-linked]');
        await expect(linked.first()).toBeAttached();
        const linkedEntries = await linked.evaluateAll(tiles => tiles.map(tile => (tile as HTMLElement).dataset.libraryEntry));
        expect(new Set(linkedEntries)).toEqual(new Set([entryKey]));

        await page.locator(`[data-bravais-list-row="${entryKey}"]`).click();
        const card = page.locator(`.bravais-tile[data-bravais-expanded][data-library-entry="${entryKey}"]`);
        await expect(card).toBeInViewport();
        await page.mouse.move(5, 5);
        await expect(page.locator('.bravais-tile[data-bravais-linked]')).toHaveCount(0);
    });

    test('rename backs out with Escape and sends nothing; the seam flips back to the strip', async ({ mount, page }) => {
        await mountProbe(mount, page, 'bravais');
        await open(page, 'navi-playlist');
        await waitForScope(page, 5);
        await clearLog(page);
        await runBravaisSeamAction(page, 'rename');
        const input = page.locator('[data-bravais-form="rename"] input');
        await expect(input).toBeFocused();
        await input.press('Escape');
        await expect(page.locator('[data-bravais-form]')).toHaveCount(0);
        await expect(page.locator('[data-bravais-seam-title]')).toHaveText('Navi Playlist');
        expect(await requests(page, 'updatePlaylist')).toEqual([]);
        expect(await stack(page)).toEqual(['Navi Playlist']);
    });

    test('the daily recommendation date steps back through history from the seam', async ({ mount, page }) => {
        await mountProbe(mount, page, 'bravais');
        await open(page, 'online-daily');
        await waitForScope(page, 10);
        const date = page.locator('[data-bravais-daily-date]');
        await expect(date).not.toHaveText('2026-09-30');
        await clearLog(page);
        await page.locator('[data-bravais-seam-action="daily-previous"]').click();
        await expect.poll(() => requests(page, 'historySongs')).not.toEqual([]);
        await expect(date).toHaveText('2026-09-30');
        expect(await stack(page)).toEqual(['Daily Picks']);
    });

    // 集合的描述（歌單簡介）在完整資訊條的標題下方，與歌手頁的簡介同一種截斷 + 展開；沒有描述不佔位，書脊上沒有。
    const description = (page: Page) => page.locator('[data-library-stage="bravais"] [data-bravais-collection-description]');
    const boxOf = async (page: Page, selector: string) => {
        const box = await page.locator(`[data-library-stage="bravais"] ${selector}`).first().boundingBox();
        expect(box, selector).not.toBeNull();
        return box!;
    };
    /**
     * 元素在沒傾斜的座標裡的矩形：把螢幕上的外接框按縫此刻的旋轉（縫自己的，補間中是軌道的）轉回去。
     * 集合頁整層傾斜著，boundingBox 給的是轉過之後的螢幕外接框；「同一行」「在它上方」「不超出紙條」這些排版關係按轉回去
     * 的座標比（各元素轉的是同一個角度，相對位置就是排版上的相對位置）。
     */
    /** 縫此刻轉了多少（弧度）：縫自己的旋轉，補間中是軌道的。 */
    const seamAngle = (page: Page) => page.locator('[data-library-stage="bravais"] .bravais-seam').first().evaluate((seam) => (
        [seam, seam.parentElement!].reduce((sum, node) => {
            const transform = getComputedStyle(node).transform;
            const matrix = new DOMMatrixReadOnly(transform === 'none' ? undefined : transform);
            return sum + Math.atan2(matrix.b, matrix.a);
        }, 0)
    ));
    /** 等整層轉到位（剛進歌單頁時還在轉過去）：轉的途中內容的縮排逐畫素在變，前後兩次量到的不是同一個樣子。 */
    const tiltSettled = (page: Page) => expect.poll(async () => {
        const before = await seamAngle(page);
        await page.waitForTimeout(150);
        return Math.abs(await seamAngle(page) - before) < 1e-6;
    }, { timeout: 10_000 }).toBe(true);
    const layoutBoxOf = async (page: Page, selector: string) => {
        const locator = page.locator(`[data-library-stage="bravais"] ${selector}`).first();
        await expect(locator, selector).toBeAttached();
        await tiltSettled(page);
        return locator.evaluate((element) => {
            const seam = element.closest('.bravais-seam')!;
            const angle = [seam, seam.parentElement!].reduce((sum, node) => {
                const transform = getComputedStyle(node).transform;
                const matrix = new DOMMatrixReadOnly(transform === 'none' ? undefined : transform);
                return sum + Math.atan2(matrix.b, matrix.a);
            }, 0);
            const rect = element.getBoundingClientRect();
            const [centerX, centerY] = [rect.left + rect.width / 2, rect.top + rect.height / 2];
            const [cos, sin] = [Math.cos(-angle), Math.sin(-angle)];
            // 外接框的寬高是 w·|cos| + h·|sin| 與 w·|sin| + h·|cos|，反解出沒轉時的寬高（角度遠小於 45°）。
            const [c, k] = [Math.abs(cos), Math.abs(sin)];
            const width = (rect.width * c - rect.height * k) / (c * c - k * k);
            const height = (rect.height * c - rect.width * k) / (c * c - k * k);
            return { x: centerX * cos - centerY * sin - width / 2, y: centerX * sin + centerY * cos - height / 2, width, height };
        });
    };
    /**
     * 縫裡的按鈕（播放全部、加入佇列、列表、更多）都在視口裡（螢幕上，傾斜算在內），也都在縫的紙條裡（排版上；整層傾斜時
     * 內容層底下讓出的那一截 --bravais-seam-tilt-bottom 仍是紙條）。
     */
    const expectSeamButtonsInView = async (page: Page) => {
        const viewport = page.viewportSize()!;
        const seam = await layoutBoxOf(page, '.bravais-seam-full');
        const tiltRoom = await page.locator('[data-library-stage="bravais"] .bravais-seam-content').first()
            .evaluate(element => parseFloat((element as HTMLElement).style.getPropertyValue('--bravais-seam-tilt-bottom')) || 0);
        for (const action of ['play-scope', 'enqueue-scope', 'list', 'more']) {
            const box = await boxOf(page, `.bravais-seam-full [data-bravais-seam-action="${action}"]`);
            expect(box.y, action).toBeGreaterThanOrEqual(0);
            expect(box.y + box.height, action).toBeLessThanOrEqual(viewport.height + 0.5);
            const laidOut = await layoutBoxOf(page, `.bravais-seam-full [data-bravais-seam-action="${action}"]`);
            expect(laidOut.y, action).toBeGreaterThanOrEqual(seam.y - 0.5);
            expect(laidOut.y + laidOut.height, action).toBeLessThanOrEqual(seam.y + seam.height + tiltRoom + 0.5);
        }
    };

    test('the seam shows the collection description under the title as plain text; the spine leaves it out', async ({ mount, page }) => {
        await mountProbe(mount, page, 'bravais');
        await open(page, 'online-dupes');
        await expect(description(page)).toHaveText(PROBE_SHORT_DESCRIPTION);
        await expect(description(page)).toHaveAttribute('data-bravais-collection-description', 'collapsed');
        const title = await boxOf(page, '.bravais-seam-full [data-bravais-seam-title]');
        const text = await boxOf(page, '[data-bravais-collection-description]');
        expect(text.y).toBeGreaterThan(title.y + title.height);
        // 豎排標題上下的引號成對角：上面那個靠右，下面那個靠左。
        const seam = await boxOf(page, '.bravais-seam-full');
        const quotes = await page.locator('[data-library-stage="bravais"] .bravais-seam-full .bravais-seam-quote').evaluateAll(elements => elements.map(element => {
            const range = document.createRange();
            range.selectNodeContents(element);
            const box = range.getBoundingClientRect();
            return { left: box.left, right: box.right };
        }));
        expect(quotes).toHaveLength(2);
        expect(quotes[0].left).toBeGreaterThan(seam.x + seam.width / 2);
        expect(quotes[1].right).toBeLessThan(seam.x + seam.width / 2);
        // 一行字：收起時就是全文，不截斷。
        expect(await description(page).evaluate(element => element.scrollHeight <= element.clientHeight)).toBe(true);
        await expectSeamButtonsInView(page);

        await page.locator('[data-library-stage="bravais"] .bravais-seam-full .bravais-seam-title-area').click();
        await expect(page.locator('[data-library-stage="bravais"] .bravais-seam-spine')).toBeVisible();
        await expect(description(page)).toHaveCount(0);
    });

    test('the grid shows the same description under its title (unchanged)', async ({ mount, page }) => {
        await mountProbe(mount, page, 'grid');
        await open(page, 'online-dupes');
        await expect(page.locator('h2', { hasText: fixture['online-dupes'].name }).locator('xpath=following-sibling::p'))
            .toHaveText(PROBE_SHORT_DESCRIPTION);
    });

    test('a collection without a description leaves no room for it', async ({ mount, page }) => {
        await openPublic(mount, page);
        await expect(page.locator('[data-library-stage="bravais"] .bravais-seam-full [data-bravais-seam-title]')).toHaveText(PUBLIC.name);
        await expect(description(page)).toHaveCount(0);
        await expect(page.locator('[data-library-stage="bravais"] .bravais-seam-blurb')).toHaveCount(0);
    });

    test('a long description is clamped, opens in place with its line breaks, scrolls inside, and closes again', async ({ mount, page }) => {
        // 矮一點的視口：展開的描述與豎排標題一起讓位，按鈕仍在縫裡、在視口裡。
        await page.setViewportSize({ width: 1440, height: 640 });
        await mountProbe(mount, page, 'bravais');
        await open(page, 'online-owned-twice');
        const text = description(page);
        await expect(text).toHaveAttribute('data-bravais-collection-description', 'collapsed');
        // 整層還在轉過去時內容的縮排逐畫素在變（描述跟著讓位）：轉到位再量高度，後面收起時才對得上。
        await tiltSettled(page);
        // 首尾空白去掉，段落之間的換行原樣保留（純文本，pre-wrap）。
        expect(await text.evaluate(element => element.textContent)).toBe(PROBE_LONG_DESCRIPTION.trim());
        await expect(text).toHaveCSS('white-space', 'pre-wrap');
        const collapsed = await text.evaluate(element => ({
            client: element.clientHeight,
            scroll: element.scrollHeight,
            lineHeight: parseFloat(getComputedStyle(element).lineHeight),
        }));
        expect(collapsed.scroll).toBeGreaterThan(collapsed.client);
        // 收起時 6 行（fb10：星標挪進按鈕行，讓出來的兩行給了描述）；矮視口裡與豎排標題一起讓位，可能更少。
        expect(collapsed.client).toBeLessThanOrEqual(Math.ceil(collapsed.lineHeight * 6) + 1);
        await expectSeamButtonsInView(page);

        await text.click();
        await expect(text).toHaveAttribute('data-bravais-collection-description', 'expanded');
        await expect(text).toHaveAttribute('aria-expanded', 'true');
        const expanded = await text.evaluate(element => ({
            client: element.clientHeight,
            scroll: element.scrollHeight,
            overflow: getComputedStyle(element).overflowY,
        }));
        expect(expanded.client).toBeGreaterThan(collapsed.client);
        // 比封頂還長：在這一塊裡滾動，不把按鈕擠出去。
        expect(expanded.overflow).toBe('auto');
        expect(expanded.scroll).toBeGreaterThan(expanded.client);
        await expectSeamButtonsInView(page);

        await text.click();
        await expect(text).toHaveAttribute('data-bravais-collection-description', 'collapsed');
        expect(await text.evaluate(element => element.clientHeight)).toBe(collapsed.client);
    });

    // fb10（使用者實測「麵包屑被截得很短」）：麵包屑行只剩 ‹ 與麵包屑，「收起」改成點標題區域、「摺疊」挪進「⋯ 更多」。
    const seamOf = (page: Page) => page.locator('[data-library-stage="bravais"] [data-bravais-seam]');
    const titleArea = (page: Page) => seamOf(page).locator('.bravais-seam-full .bravais-seam-title-area');
    const spineTitle = (page: Page) => seamOf(page).locator('.bravais-seam-spine [data-bravais-seam-title]');
    const noFlips = (page: Page) => expect(seamOf(page).locator('[data-bravais-seam-flip]')).toHaveCount(0);

    test('the crumb row keeps only back and the crumbs, which take the whole row', async ({ mount, page }) => {
        await openPublic(mount, page);
        const row = seamOf(page).locator('.bravais-seam-full .bravais-seam-crumbs');
        await expect(row.locator('[data-bravais-seam-action="spine"], [data-bravais-seam-action="hide"], .bravais-seam-level')).toHaveCount(0);
        const rowBox = await boxOf(page, '.bravais-seam-full .bravais-seam-crumbs');
        const back = await boxOf(page, '.bravais-seam-full .bravais-seam-crumbs [data-bravais-seam-action="back"]');
        const trail = await boxOf(page, '.bravais-seam-full [data-bravais-crumbs]');
        // ‹ 之後的整行都是麵包屑（間距 6px）；原來右側兩個文字按鈕佔掉近一半。
        expect(trail.width).toBeGreaterThanOrEqual(rowBox.width - back.width - 6 - 1);
        expect(trail.width).toBeGreaterThan(200);
        // 根（書庫）不截斷，當前層的名字完整放得下。
        const root = row.locator('[data-bravais-crumb="root"]');
        expect(await root.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
        const current = row.locator('[data-bravais-crumb="current"]');
        await expect(current).toHaveText(PUBLIC.name);
        expect(await current.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    });

    test('clicking the title area collapses the strip to the spine; clicking the spine title opens it again', async ({ mount, page }) => {
        await openPublic(mount, page);
        const seam = seamOf(page);
        const area = titleArea(page);
        // 可感知：原生按鈕、讀屏名與懸停提示是「收起資訊條」，標題文字作為描述讀得到；指標是手形，懸停有淺底。
        await expect(area).toHaveJSProperty('tagName', 'BUTTON');
        await expect(area).toHaveAccessibleName('Collapse the info strip');
        await expect(area).toHaveAttribute('title', 'Collapse the info strip');
        await expect(area).toHaveAccessibleDescription(PUBLIC.name);
        await expect(area).toHaveCSS('cursor', 'pointer');
        // 引號與豎排標題都在這個按鈕裡。
        await expect(area.locator('.bravais-seam-quote')).toHaveCount(2);
        await expect(area.locator('[data-bravais-seam-title]')).toHaveText(PUBLIC.name);
        const restBackground = await area.evaluate(node => getComputedStyle(node).backgroundColor);
        await area.hover();
        await expect.poll(() => area.evaluate(node => getComputedStyle(node).backgroundColor)).not.toBe(restBackground);

        // 點引號（標題區域的一角）也算。
        await area.locator('.bravais-seam-quote').first().click();
        await expect(seam).toHaveAttribute('data-bravais-seam-level', 'spine');
        await expect(seam).toHaveAttribute('data-bravais-seam', 'spine');
        await noFlips(page);
        await expect(spineTitle(page)).toHaveAccessibleName('Expand the info strip');
        await expect(spineTitle(page)).toHaveAccessibleDescription(PUBLIC.name);

        await spineTitle(page).click();
        await expect(seam).toHaveAttribute('data-bravais-seam-level', 'full');
        await expect(seam).toHaveAttribute('data-bravais-seam', 'full');
        await noFlips(page);
        expect(await stack(page)).toEqual(['Public Playlist']);
    });

    test('dragging across the title does not toggle the strip', async ({ mount, page }) => {
        await openPublic(mount, page);
        const seam = seamOf(page);
        const box = await boxOf(page, '.bravais-seam-full [data-bravais-seam-title]');
        const x = box.x + box.width / 2;
        await page.mouse.move(x, box.y + 10);
        await page.mouse.down();
        await page.mouse.move(x + 2, box.y + 30, { steps: 3 });
        await page.mouse.move(x + 6, box.y + 60, { steps: 4 });
        await page.mouse.up();
        await page.waitForTimeout(400);
        await expect(seam).toHaveAttribute('data-bravais-seam-level', 'full');
        await expect(seam).toHaveAttribute('data-bravais-seam', 'full');
        // 原地點一下照常收起。
        await page.mouse.click(x, box.y + 30);
        await expect(seam).toHaveAttribute('data-bravais-seam-level', 'spine');
    });

    test('folding moved into the more menu, last, and the edge tab brings the strip back', async ({ mount, page }) => {
        await openPublic(mount, page);
        const seam = seamOf(page);
        await seam.locator('.bravais-seam-full [data-bravais-seam-action="more"]').click();
        const menu = seam.locator('[data-bravais-seam-menu]');
        await expect(menu).toBeVisible();
        const fold = menu.locator('[data-bravais-seam-action="hide"]');
        await expect(fold).toHaveAccessibleName('Fold the info strip');
        await expect(fold).toHaveAttribute('role', 'menuitem');
        // 它是選單的最後一項；選單裡還有集合動作時（方案 C：動作格放不下的才留在選單裡）與它們之間一道分隔線。
        expect(await menu.locator('[role="menuitem"]').last().getAttribute('data-bravais-seam-action')).toBe('hide');
        const others = await menu.locator('[role="menuitem"]:not([data-bravais-seam-action="hide"])').count();
        await expect(menu.locator('[role="separator"]')).toHaveCount(others > 0 ? 1 : 0);
        await fold.click();
        await expect(seam).toHaveAttribute('data-bravais-seam-level', 'hidden');
        const tab = page.locator('.bravais-seam-tab[data-bravais-seam-tab="hidden"]');
        await expect(tab).toBeVisible();
        await tab.click();
        // 恢復到摺疊前的等級（完整資訊條）。
        await expect(seam).toHaveAttribute('data-bravais-seam-level', 'full');
        await expect(seam).toHaveAttribute('data-bravais-seam', 'full');
    });

    test('reloading is the track count itself, not an entry of the more menu', async ({ mount, page }) => {
        await openPublic(mount, page);
        const seam = seamOf(page);
        const count = seam.locator('.bravais-seam-full .bravais-seam-meta > button');
        await expect(count).toHaveAttribute('data-bravais-seam-action', 'reload');
        await expect(count).toHaveAttribute('title', 'Reload');
        await expect(count).toContainText(/\d/);
        await expect(count.locator('svg')).toHaveCount(1);
        await seam.locator('.bravais-seam-full [data-bravais-seam-action="more"]').click();
        await expect(seam.locator('[data-bravais-seam-menu]')).toBeVisible();
        await expect(seam.locator('[data-bravais-seam-menu] [data-bravais-seam-action="reload"]')).toHaveCount(0);
        await page.keyboard.press('Escape');

        await clearLog(page);
        await count.click();
        await expect.poll(async () => (await requests(page, 'playlistTracks')).some(request => request.offset === 0)).toBe(true);
        await waitForScope(page, publicScope());
    });

    test('play all is split in two: the left half plays the scope in order, the right half shuffle-plays it', async ({ mount, page }) => {
        await openPublic(mount, page);
        const seam = seamOf(page);
        const play = seam.locator('.bravais-seam-full [data-bravais-seam-action="play-scope"]').first();
        const shuffle = seam.locator('.bravais-seam-full [data-bravais-seam-action="shuffle-scope"]').first();
        await expect(shuffle).toHaveAccessibleName('Shuffle play');
        await clearLog(page);
        await play.click();
        await expect.poll(() => calls(page, 'playAll')).toHaveLength(1);
        expect((await lastCall(page, 'playAll'))?.shuffle).toBeUndefined();
        const ordered = (await lastCall(page, 'playAll'))?.ids;
        await clearLog(page);
        await shuffle.click();
        await expect.poll(() => calls(page, 'playAll')).toHaveLength(1);
        // 宿主收到的是同一批歌、帶著 shuffle（打亂由宿主做）；命令面板的 shuffle-play-filtered 是同一個動作。
        expect(await lastCall(page, 'playAll')).toMatchObject({ ids: ordered, shuffle: true });
        await clearLog(page);
        expect(await runSurface(page, 'shuffle-play-filtered')).toBe(true);
        expect(await lastCall(page, 'playAll')).toMatchObject({ ids: ordered, shuffle: true });
    });

    test('the more menu floats above the buttons: nothing in the strip moves, and a click elsewhere or Escape closes it', async ({ mount, page }) => {
        await openPublic(mount, page);
        const seam = seamOf(page);
        const more = seam.locator('.bravais-seam-full [data-bravais-seam-action="more"]');
        const play = seam.locator('.bravais-seam-full [data-bravais-seam-action="play-scope"]').first();
        const before = { more: await more.boundingBox(), play: await play.boundingBox() };
        await more.click();
        const menu = seam.locator('[data-bravais-seam-menu]');
        await expect(menu).toBeVisible();
        expect(await menu.evaluate(node => getComputedStyle(node).position)).toBe('absolute');
        // 開啟選單不推擠：按鈕行與上面的播放按鈕都沒動；選單在「⋯ 更多」上方。
        expect(await more.boundingBox()).toEqual(before.more);
        expect(await play.boundingBox()).toEqual(before.play);
        // 上下關係按排版座標比（整層傾斜著，螢幕外接框是轉過的）。
        const moreBox = await layoutBoxOf(page, '.bravais-seam-full [data-bravais-seam-action="more"]');
        await expect.poll(async () => {
            const menuBox = await layoutBoxOf(page, '[data-bravais-seam-menu]');
            return menuBox.y + menuBox.height;
        }).toBeLessThanOrEqual(moreBox.y);
        await page.keyboard.press('Escape');
        await expect(menu).toHaveCount(0);
        await expect(seam).toHaveAttribute('data-bravais-seam-level', 'full');
        await more.click();
        await expect(menu).toBeVisible();
        // 點別處（按下在選單與按鈕之外）收起。
        await page.locator('body').dispatchEvent('pointerdown');
        await expect(menu).toHaveCount(0);
    });

    test('the star leads the action cells under a play / enqueue row that stays on one line', async ({ mount, page }) => {
        await openPublic(mount, page);
        // 方案 C（2026-11-13）：播放全部｜隨機、加入佇列一行放得下；下面一排圖示動作格，收藏星標是第一格。
        const scope = '.bravais-seam-full .bravais-seam-actions.is-scope';
        const quick = '.bravais-seam-full .bravais-seam-actions.is-quick';
        const star = seamOf(page).locator(`${quick} [data-bravais-seam-action="subscribe"]`);
        await expect(star).toBeVisible();
        await expect(star).toHaveAccessibleName('Subscribe Playlist');
        await expect(star).toHaveAttribute('aria-pressed', 'false');
        await expect(seamOf(page).locator(`${quick} > *`).first()).toHaveAttribute('data-bravais-seam-action', 'subscribe');
        const play = await layoutBoxOf(page, `${scope} [data-bravais-seam-action="play-scope"]`);
        const enqueue = await layoutBoxOf(page, `${scope} [data-bravais-seam-action="enqueue-scope"]`);
        const starBox = await layoutBoxOf(page, `${quick} [data-bravais-seam-action="subscribe"]`);
        const quickBox = await layoutBoxOf(page, quick);
        // 播放與入隊同一行（豎直方向重疊），星標在下一行、貼著這一排的左端。
        expect(enqueue.y).toBeLessThan(play.y + play.height);
        expect(enqueue.y + enqueue.height).toBeGreaterThan(play.y);
        expect(starBox.y).toBeGreaterThanOrEqual(play.y + play.height - 1);
        expect(Math.abs(starBox.x - quickBox.x)).toBeLessThanOrEqual(1);
        // 這一排不折行，最後一格不超出這一排（按排版位置量，不受縫的傾斜影響）。
        const layout = await page.locator(`[data-library-stage="bravais"] ${quick}`).evaluate((strip) => {
            const cells = Array.from(strip.children) as HTMLElement[];
            const left = (strip as HTMLElement).offsetLeft;
            return {
                tops: cells.map(cell => cell.offsetTop),
                right: Math.max(...cells.map(cell => cell.offsetLeft + cell.offsetWidth)) - left,
                width: (strip as HTMLElement).clientWidth,
            };
        });
        expect(new Set(layout.tops).size).toBe(1);
        expect(layout.right).toBeLessThanOrEqual(layout.width + 1);
        // 行為不變：按下去發上遊請求，按下狀態翻轉。
        await clearLog(page);
        await star.click();
        await expect.poll(() => requests(page, 'subscribePlaylist')).toHaveLength(1);
        await expect(star).toHaveAttribute('aria-pressed', 'true');
        await expect(star).toHaveAccessibleName('Unsubscribe Playlist');
    });
});

test.describe('[bravais-only] collection page, more', () => {
    const collectionAnchor = (page: Page) => page.locator('[data-library-surface="collection"][data-library-renderer="bravais"]');

    test('an input method composition holds the wall until it ends', async ({ mount, page }) => {
        await mountProbe(mount, page, 'bravais');
        await open(page, 'online-public');
        await waitForScope(page, expectedPlayableIndexes(fixture['online-public'].rawIndexes).length);
        // 組詞發生在縫裡的輸入位上（它報告組詞狀態，牆用的過濾詞停在組詞開始前的那一個）。
        const host = page.locator('[data-library-stage="bravais"] [data-bravais-filter-input]');
        await host.dispatchEvent('compositionstart');
        await setQuery(page, 'amber');
        await page.waitForTimeout(500);
        await expect(collectionAnchor(page)).toHaveAttribute('data-bravais-mode', 'infinite');
        await host.dispatchEvent('compositionend');
        await expect(collectionAnchor(page)).toHaveAttribute('data-bravais-mode', 'finite');
    });

    test('sorting from the list panel reorders the wall and stays on the infinite collage', async ({ mount, page }) => {
        await mountProbe(mount, page, 'bravais');
        await open(page, 'local-all');
        await waitForScope(page, 8);
        await openBravaisList(page);
        await page.locator('[data-bravais-list-sort-field]').selectOption('fileLastModified');
        await expect.poll(() => playFilteredIds(page)).toEqual(LOCAL_SORT_ORDERS.modifiedAsc.map(localKey));
        await expect(page.locator('[data-bravais-list-row]').first()).toHaveAttribute('data-bravais-list-row', `${localKey(8)}-0`);
        await page.locator('[data-bravais-list-sort-direction]').click();
        await expect.poll(() => playFilteredIds(page)).toEqual(LOCAL_SORT_ORDERS.modifiedDesc.map(localKey));
        await expect(collectionAnchor(page)).toHaveAttribute('data-bravais-mode', 'infinite');
    });

    test('add to playlist flips the seam into a picker of Navidrome playlists; a new one is created from the same form', async ({ mount, page }) => {
        await mountProbe(mount, page, 'bravais');
        await open(page, 'navi-album');
        await waitForScope(page, 6);
        const openPicker = async () => {
            await runBravaisSeamAction(page, 'add-to-playlist');
            await expect(page.locator('[data-bravais-form="pick-playlist"]')).toBeVisible();
        };
        await clearLog(page);
        await openPicker();
        await page.locator('[data-bravais-form-playlist="navi-pl-1"]').click();
        await expect.poll(() => requests(page, 'updatePlaylist', 'navi-pl-1')).toHaveLength(1);
        await expect(page.locator('[data-bravais-form]')).toHaveCount(0);

        await openPicker();
        await page.locator('[data-bravais-form-action="create"]').click();
        const input = page.locator('[data-bravais-form="pick-playlist"] input');
        await expect(input).toBeFocused();
        await input.fill('Fresh Picks');
        await input.press('Enter');
        await expect.poll(() => requests(page, 'createPlaylist')).toHaveLength(1);
        await expect(page.locator('[data-bravais-form]')).toHaveCount(0);
        expect(await stack(page)).toEqual(['Navi Album']);
    });

    test('switching from the grid keeps the focused song: the wall puts the keyboard focus on it', async ({ mount, page }) => {
        await mountProbe(mount, page);
        await open(page, 'online-public');
        await waitForScope(page, expectedPlayableIndexes(fixture['online-public'].rawIndexes).length);
        await pressOnGrid(page, 'ArrowRight');
        await page.waitForTimeout(400);
        await pressOnGrid(page, 'Enter');
        await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
        const focusedKey = (await lastCall(page, 'playSong'))!.ids[0];

        await setRenderer(page, 'bravais');
        await waitForRenderer(page, 'bravais');
        await expect(page.locator('.bravais-tile[data-bravais-focused]')).toHaveAttribute('data-library-entry', `${focusedKey}-0`);
        await clearLog(page);
        await playFocused(page, 'bravais');
        await expect.poll(async () => (await lastCall(page, 'playSong'))?.ids).toEqual([focusedKey]);
        expect(await requests(page, 'playlistTracks')).toEqual([]);
    });
});

test.describe('[bravais-only] host dialogs', () => {
    test('match-song from the focus card and edit-entity from the seam open host dialogs above the wall', async ({ mount, page }) => {
        const isOnTop = (selector: string) => page.evaluate((dialogSelector) => {
            const dialog = document.querySelector(dialogSelector);
            if (!dialog) return false;
            const rect = dialog.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
            return Boolean(hit && dialog.contains(hit));
        }, selector);

        await mountProbe(mount, page, 'bravais');
        await open(page, 'local-all');
        await waitForScope(page, 8);
        const card = await focusBravaisEntry(page, localKey(1));
        await card.locator('[data-bravais-action="more"]').click();
        await card.locator('[data-bravais-action="match-song"]').click();
        await expect(page.getByRole('dialog')).toBeVisible();
        expect(await isOnTop('[role="dialog"]')).toBe(true);
        // 對話方塊開著時牆不接鍵盤（hasBlockingWindow）：Esc 不收起聚焦卡。
        await page.keyboard.press('Escape');
        await expect(page.locator(`.bravais-tile[data-bravais-expanded][data-library-entry="${localKey(1)}-0"]`)).toHaveCount(1);
        await page.getByRole('dialog').locator('button:has(svg.lucide-x)').first().click();
        await expect(page.getByRole('dialog')).toHaveCount(0);

        await backAndSettle(page);
        await open(page, 'local-album');
        await waitForScope(page, 4);
        await runBravaisSeamAction(page, 'edit-entity');
        await expect(page.getByRole('dialog')).toBeVisible();
        expect(await isOnTop('[role="dialog"]')).toBe(true);
    });
});

// N1（摺疊緊鄰往返）在 bravais 上：stage 按導航深度判斷換層種類，所以「要進入的正好是上一層」經宿主走返回之後，
// 牆看到的是深度變淺——按返回翻一次（相機 / 起點從佈局記憶恢復、離開的那一層不寫記憶），不是再 push 一次，也不翻兩次；
// 開啟時記下的起點（pendingOrigin）在這次換層裡被取走丟掉，不留給以後。曲目連結只通向專輯 / 歌手，兩個集合頁之間的
// 往返用探針的 push 構造（與宿主收到 onPushCollection 之後同一條路）。B8 起歌手頁也由 bravais 渲染：專輯 ↔ 歌手的
// 折回同樣是換層一次、反向翻一次（更多歌手頁的用例在 artistBehavior 的 [bravais-only]）。
test.describe('[bravais-only] N1 fold', () => {
    const stageRoot = (page: Page) => page.locator('[data-library-stage="bravais"]');
    const layerKey = (page: Page) => stageRoot(page).getAttribute('data-bravais-layer');
    const layoutMemory = (page: Page, key: string) => page.evaluate(
        sessionKey => window.sessionStorage.getItem(`folia_bravais_layout:v1:${sessionKey}`),
        key,
    );
    /** 從現在起數 stage 的翻牌次數（data-bravais-settling 出現一次算一次）與換過的層。 */
    const watchStage = (page: Page) => page.evaluate(() => {
        const root = document.querySelector('[data-library-stage="bravais"]')!;
        const record = { flips: 0, layers: [] as string[] };
        (window as unknown as { __bravaisStageWatch?: typeof record }).__bravaisStageWatch = record;
        let settling = root.hasAttribute('data-bravais-settling');
        let layer = root.getAttribute('data-bravais-layer');
        new MutationObserver(() => {
            const nextSettling = root.hasAttribute('data-bravais-settling');
            if (nextSettling && !settling) record.flips += 1;
            settling = nextSettling;
            const nextLayer = root.getAttribute('data-bravais-layer');
            if (nextLayer !== layer && nextLayer) record.layers.push(nextLayer);
            layer = nextLayer;
        }).observe(root, { attributes: true, attributeFilter: ['data-bravais-settling', 'data-bravais-layer'] });
    });
    const stageWatch = (page: Page) => page.evaluate(() => (
        (window as unknown as { __bravaisStageWatch?: { flips: number; layers: string[] } }).__bravaisStageWatch!
    ));
    const pendingOrigin = (page: Page) => page.evaluate(async () => {
        const modulePath = '/src/library/suites/bravais/bravaisStageStore.ts';
        const { useBravaisStageStore } = await import(/* @vite-ignore */ modulePath);
        return useBravaisStageStore.getState().pendingOrigin as unknown;
    });
    const push = (page: Page, id: ProbeFixtureId) => page.evaluate(fixtureId => window.__libraryProbe!.push(fixtureId), id);

    test('entering the collection right below folds into one back: one reverse flip, no push, no origin left over', async ({ mount, page }) => {
        await mountProbe(mount, page, 'bravais');
        await open(page, 'online-public');
        await waitForScope(page, expectedPlayableIndexes(fixture['online-public'].rawIndexes).length);
        await waitForBravaisWall(page);
        const playlist = (await layerKey(page))!;

        expect(await push(page, 'online-owned')).toBe(true);
        await expect.poll(() => stack(page)).toEqual(['Public Playlist', fixture['online-owned'].name]);
        await waitForScope(page, expectedPlayableIndexes(fixture['online-owned'].rawIndexes).length);
        await expect.poll(() => layerKey(page)).not.toBe(playlist);
        await waitForBravaisWall(page);
        const owned = (await layerKey(page))!;
        // push 離開歌單時記下了它的佈局；歌單之上的這一層還沒離開過。
        expect(await layoutMemory(page, playlist)).not.toBeNull();
        expect(await layoutMemory(page, owned)).toBeNull();
        // 在這一層上「開啟」時 stage 會先記起點（這裡模擬那一步）：摺疊成返回時它要被取走丟掉。
        await page.evaluate(async key => {
            const modulePath = '/src/library/suites/bravais/bravaisStageStore.ts';
            const { setBravaisPendingOrigin } = await import(/* @vite-ignore */ modulePath);
            setBravaisPendingOrigin({ fromLayerKey: key, slotKey: '0,0,0' });
        }, owned);

        await watchStage(page);
        expect(await push(page, 'online-public')).toBe(true);
        await expect.poll(() => stack(page)).toEqual(['Public Playlist']);
        await expect.poll(() => layerKey(page)).toBe(playlist);
        await waitForBravaisWall(page);
        await page.waitForTimeout(400);

        const watch = await stageWatch(page);
        expect(watch.layers).toEqual([playlist]);
        expect(watch.flips).toBe(1);
        // 返回不給離開的那一層寫佈局記憶（push 才寫）。
        expect(await layoutMemory(page, owned)).toBeNull();
        expect(await pendingOrigin(page)).toBeNull();

        // 之後照常壓棧：再進去是一次 push（這次離開歌單又寫一遍記憶），翻一次。
        await watchStage(page);
        expect(await push(page, 'online-owned')).toBe(true);
        await expect.poll(() => stack(page)).toEqual(['Public Playlist', fixture['online-owned'].name]);
        await expect.poll(() => layerKey(page)).toBe(owned);
        await waitForBravaisWall(page);
        await page.waitForTimeout(400);
        expect((await stageWatch(page)).flips).toBe(1);
    });

    test('folding back from the bravais artist page into the album below it is the same as a back', async ({ mount, page }) => {
        await mountProbe(mount, page, 'bravais');
        await open(page, 'online-public');
        await waitForScope(page, expectedPlayableIndexes(fixture['online-public'].rawIndexes).length);
        const focusCardLink = (itemKey: string, name: string) => page
            .locator(`[data-bravais-focus-card="${itemKey}-0"]`)
            .getByRole('button', { name, exact: true });
        const albumKey = onlinePlaybackKey(PROBE_PROVIDER_A, onlineSongId(PROBE_ALBUM.prefix, 1));
        const artistKey = 'online:probe-a:artist:ar-1';
        const artistAnchor = page.locator('[data-library-surface="artist"][data-library-renderer="bravais"]');
        /** 專輯（bravais）→ 歌手（聚焦卡上的歌手鍊接，也是 bravais）：換到歌手那一層。 */
        const openArtist = async () => {
            await focusBravaisEntry(page, albumKey);
            await focusCardLink(albumKey, 'Probe Artist').click();
            await expect.poll(() => stack(page)).toEqual(['Public Playlist', PROBE_ALBUM.name, 'Probe Artist']);
            await expect(artistAnchor).toHaveCount(1);
            await expect.poll(() => layerKey(page)).toBe(artistKey);
            await waitForBravaisWall(page);
            await page.waitForTimeout(400);
        };
        const expectAlbumBack = async (album: string) => {
            await expect.poll(() => stack(page)).toEqual(['Public Playlist', PROBE_ALBUM.name]);
            await expect(page.locator('[data-library-surface="collection"][data-library-renderer="bravais"]')).toHaveCount(1);
            await waitForScope(page, PROBE_ALBUM.rawIndexes.length);
            await waitForBravaisWall(page);
            await page.waitForTimeout(400);
            expect(await layerKey(page)).toBe(album);
            return stageWatch(page);
        };

        // 歌單 → 專輯（聚焦卡上的專輯連結）。
        const publicKey = onlinePlaybackKey(PROBE_PROVIDER_A, onlineSongId('public', 1));
        await focusBravaisEntry(page, publicKey);
        await focusCardLink(publicKey, PROBE_ALBUM.name).click();
        await expect.poll(() => stack(page)).toEqual(['Public Playlist', PROBE_ALBUM.name]);
        await waitForScope(page, PROBE_ALBUM.rawIndexes.length);
        await waitForBravaisWall(page);
        const album = (await layerKey(page))!;

        // 參照：歌手頁上普通返回一次——換回專輯那一層，反向翻一次。
        await openArtist();
        await watchStage(page);
        await back(page);
        const backWatch = await expectAlbumBack(album);
        expect(backWatch).toEqual({ flips: 1, layers: [album] });

        // 歌手頁上點熱門歌曲的這張專輯（正好是上一層）：折成一次返回，與上面的返回一樣——不按 push 翻、不翻兩次。
        await openArtist();
        const songEntry = `song:${onlinePlaybackKey(PROBE_PROVIDER_A, onlineSongId('artop', 22))}`;
        await openBravaisList(page);
        await page.locator(`[data-bravais-list-row="${songEntry}"]`).click();
        const songCard = page.locator(`[data-bravais-focus-card="${songEntry}"]`);
        await expect(songCard).toBeVisible();
        await waitForBravaisWall(page);
        await watchStage(page);
        await songCard.getByRole('button', { name: PROBE_ALBUM.name, exact: true }).dispatchEvent('click');
        const foldWatch = await expectAlbumBack(album);
        expect(foldWatch).toEqual(backWatch);
    });
});

// B11 導航與轉場收尾：麵包屑按位置跳層（棧裡有重複的集合、面板開著）、從搜尋頁開啟的整牆入場、降低動態效果的淡入淡出。
// stage 根節點的 data-bravais-shift(-seq) 記下每次換層的種類；探針沒有首頁層，回到深度 0 的出場在 bravaisHome 裡驗。
test.describe('[bravais-only] B11 navigation and transitions', () => {
    const stageRoot = (page: Page) => page.locator('[data-library-stage="bravais"]');
    const layerKey = (page: Page) => stageRoot(page).getAttribute('data-bravais-layer');
    const crumbs = (page: Page) => stageRoot(page).locator('[data-bravais-crumb]');
    const crumbKinds = (page: Page) => crumbs(page).evaluateAll(nodes => nodes.map(node => (
        `${node.getAttribute('data-bravais-crumb')}${node.getAttribute('data-bravais-crumb-depth') ?? ''}:${node.textContent ?? ''}`
    )));
    const push = (page: Page, id: ProbeFixtureId) => page.evaluate(fixtureId => window.__libraryProbe!.push(fixtureId), id);
    /** 從現在起記下每一次換層的種類（按序號認新的一次）。 */
    const watchShifts = (page: Page) => page.evaluate(() => {
        const root = document.querySelector('[data-library-stage="bravais"]')!;
        const record: string[] = [];
        (window as unknown as { __shifts?: string[] }).__shifts = record;
        let seq = root.getAttribute('data-bravais-shift-seq');
        new MutationObserver(() => {
            const next = root.getAttribute('data-bravais-shift-seq');
            if (next === seq || next === null) return;
            seq = next;
            record.push(root.getAttribute('data-bravais-shift') ?? '');
        }).observe(root, { attributes: true, attributeFilter: ['data-bravais-shift-seq'] });
    });
    const shifts = (page: Page) => page.evaluate(() => (window as unknown as { __shifts?: string[] }).__shifts ?? []);
    /** 此刻在磁貼內容層上跑著的動畫：關鍵幀裡有沒有繞 Y 軸轉、抬起、只改透明度。 */
    const tileAnimations = (page: Page) => page.evaluate(() => document.getAnimations()
        .filter(animation => {
            // 只看磁貼自己放的 WAAPI 動畫（CSS 的過渡 / 動畫也在 getAnimations 裡，例如懸停與日光切換的過渡）。
            if (animation instanceof CSSTransition || animation instanceof CSSAnimation) return false;
            const target = (animation.effect as KeyframeEffect | null)?.target;
            return target instanceof Element && target.classList.contains('bravais-tile-face');
        })
        .map(animation => {
            const effect = animation.effect as KeyframeEffect;
            const frames = effect.getKeyframes();
            const transforms = frames.map(frame => String(frame.transform ?? '')).join(' ');
            return {
                rotates: transforms.includes('rotateY'),
                lifts: transforms.includes('-90px'),
                fadesOnly: !frames.some(frame => frame.transform !== undefined) && frames.some(frame => frame.opacity !== undefined),
                duration: Number(effect.getTiming().duration),
                fill: effect.getTiming().fill,
            };
        }));
    const openFixture = async (page: Page, id: keyof typeof fixture) => {
        await open(page, id);
        await waitForScope(page, expectedPlayableIndexes(fixture[id].rawIndexes).length);
        await waitForBravaisWall(page);
    };
    const pushAndWait = async (page: Page, id: ProbeFixtureId, expected: string[]) => {
        const before = await layerKey(page);
        expect(await push(page, id)).toBe(true);
        await expect.poll(() => stack(page)).toEqual(expected);
        await expect.poll(() => layerKey(page)).not.toBe(before);
        await waitForBravaisWall(page);
    };
    const PUBLIC = fixture['online-public'].name;
    const OWNED = fixture['online-owned'].name;
    const DAILY = fixture['online-daily'].name;

    test('a stack that repeats a collection: crumbs fold, expand and jump by position; the repeated layer flips back once', async ({ mount, page }) => {
        await mountProbe(mount, page, 'bravais');
        await openFixture(page, 'online-public');
        const publicKey = (await layerKey(page))!;
        await expect.poll(() => crumbKinds(page)).toEqual(['root0:Library', `current:${PUBLIC}`]);

        await pushAndWait(page, 'online-owned', [PUBLIC, OWNED]);
        await expect.poll(() => crumbKinds(page)).toEqual(['root0:Library', `layer1:${PUBLIC}`, `current:${OWNED}`]);
        await pushAndWait(page, 'online-daily', [PUBLIC, OWNED, DAILY]);
        // 不是緊鄰的往返：照常壓棧，棧裡第二次出現 Public。
        expect(await push(page, 'online-public')).toBe(true);
        await expect.poll(() => stack(page)).toEqual([PUBLIC, OWNED, DAILY, PUBLIC]);
        await expect.poll(() => layerKey(page)).toBe(publicKey);
        await waitForBravaisWall(page);

        // 中間層多於 1 層：只留緊挨當前層的那一層，其餘折成「…」；點「…」展開，每一層都給它自己的位置。
        await expect.poll(() => crumbKinds(page)).toEqual(['root0:Library', 'more:…', `layer3:${DAILY}`, `current:${PUBLIC}`]);
        await expect(stageRoot(page).locator('[data-bravais-crumb="more"]')).toHaveAttribute('title', `${PUBLIC} › ${OWNED}`);
        await stageRoot(page).locator('[data-bravais-crumb="more"]').click();
        await expect.poll(() => crumbKinds(page)).toEqual([
            'root0:Library', `layer1:${PUBLIC}`, `layer2:${OWNED}`, `layer3:${DAILY}`, `current:${PUBLIC}`,
        ]);

        // 點第 1 層的 Public：同一個集合、深度從 4 變 1——是一次返回，翻一次，層還是 Public。
        await page.waitForTimeout(300);
        await watchShifts(page);
        await stageRoot(page).locator('[data-bravais-crumb="layer"][data-bravais-crumb-depth="1"]').click();
        await expect.poll(() => stack(page)).toEqual([PUBLIC]);
        await waitForBravaisWall(page);
        await page.waitForTimeout(400);
        expect(await shifts(page)).toEqual(['back']);
        await expect(stageRoot(page)).toHaveAttribute('data-bravais-layer', publicKey);
        await expect.poll(() => crumbKinds(page)).toEqual(['root0:Library', `current:${PUBLIC}`]);
    });

    test('with the list panel open the current crumb closes it, and a crumb jump leaves the panel behind', async ({ mount, page }) => {
        await mountProbe(mount, page, 'bravais');
        await openFixture(page, 'online-public');
        await pushAndWait(page, 'online-owned', [PUBLIC, OWNED]);
        await pushAndWait(page, 'online-daily', [PUBLIC, OWNED, DAILY]);

        await openBravaisList(page);
        await expect.poll(() => crumbKinds(page)).toEqual([
            'root0:Library', 'more:…', `layer2:${OWNED}`, `current:${DAILY}`, 'panel:List',
        ]);
        // 當前層（面板開著）= 關面板，不換層。
        await watchShifts(page);
        await stageRoot(page).locator('[data-bravais-crumb="current"]').click();
        await expect(page.locator('[data-bravais-list]')).toHaveCount(0);
        expect(await stack(page)).toEqual([PUBLIC, OWNED, DAILY]);

        // 再開面板，點上一層：呼叫方不先關面板，落地後面板不在了，翻一次。
        await openBravaisList(page);
        await page.waitForTimeout(300);
        await stageRoot(page).locator('[data-bravais-crumb="layer"][data-bravais-crumb-depth="2"]').click();
        await expect.poll(() => stack(page)).toEqual([PUBLIC, OWNED]);
        await expect(page.locator('[data-bravais-list]')).toHaveCount(0);
        await waitForBravaisWall(page);
        await page.waitForTimeout(400);
        expect(await shifts(page)).toEqual(['back']);
    });

    test('opening from the search enters the whole wall: no start tile, every tile lands from lifted', async ({ mount, page }) => {
        await mountProbe(mount, page, 'bravais');
        await page.evaluate(() => window.__libraryProbe!.open('online-public', 'search'));
        await expect(stageRoot(page)).toHaveAttribute('data-bravais-shift', 'enter');
        await expect.poll(async () => (await tileAnimations(page)).length).toBeGreaterThan(0);
        const animations = await tileAnimations(page);
        expect(animations.every(animation => animation.lifts && !animation.rotates && animation.fill === 'backwards')).toBe(true);
        await expect(stageRoot(page).locator('[data-bravais-crumb="root"]')).toHaveText('Search');
        await waitForScope(page, expectedPlayableIndexes(fixture['online-public'].rawIndexes).length);
        await waitForBravaisWall(page);
        // 落定後牆上是這一層的內容（入場途中到達的資料照樣落回），起點沒有留下。
        await expect(stageRoot(page).locator('.bravais-tile[data-library-entry]').first()).toBeAttached();
        expect(await page.evaluate(async () => {
            const modulePath = '/src/library/suites/bravais/bravaisStageStore.ts';
            const { useBravaisStageStore } = await import(/* @vite-ignore */ modulePath);
            return useBravaisStageStore.getState().pendingOrigin as unknown;
        })).toBeNull();
    });

    test('reduced motion fades the flips in 0.18s instead of turning them, both ways', async ({ mount, page }) => {
        await page.addInitScript(() => localStorage.setItem('reduce_motion_lattice', 'true'));
        await mountProbe(mount, page, 'bravais');
        await openFixture(page, 'online-public');
        await page.waitForTimeout(300);

        const settleStarted = Date.now();
        expect(await push(page, 'online-owned')).toBe(true);
        await expect.poll(async () => (await tileAnimations(page)).length).toBeGreaterThan(0);
        const pushed = await tileAnimations(page);
        expect(pushed.every(animation => animation.fadesOnly && animation.duration === 90)).toBe(true);
        await expect.poll(() => stack(page)).toEqual([PUBLIC, OWNED]);
        await waitForBravaisWall(page);
        // 落定按 0.18s 算（加上換層前後的餘量），不是翻牌的錯開上限。
        expect(Date.now() - settleStarted).toBeLessThan(2000);

        await page.waitForTimeout(300);
        await back(page);
        await expect.poll(async () => (await tileAnimations(page)).length).toBeGreaterThan(0);
        expect((await tileAnimations(page)).every(animation => animation.fadesOnly)).toBe(true);
        await expect.poll(() => stack(page)).toEqual([PUBLIC]);
        await waitForBravaisWall(page);
    });
});
