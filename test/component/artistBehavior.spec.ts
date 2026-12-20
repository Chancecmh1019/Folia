import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import type { ProbeCallKind } from '../../dev/probes/libraryBehavior/probeLog';
import type { ArtistFixtureId } from '../../dev/probes/libraryBehavior/fixtureRules';
import type { ProbeFault } from '../../dev/probes/libraryBehavior/fakeProviders';
import {
    ARTIST_ALBUM_PAGE_SIZE,
    artistAlbumIds,
    artistAlbumIdsMatching,
    artistAlbumName,
    isProbeUnavailable,
    LOCAL_ALBUM_NAMES,
    LOCAL_ARTIST_NAME,
    localSongId,
    NAVIDROME_ALBUM_TRACKS,
    NAVIDROME_ARTIST_ALBUMS,
    NAVIDROME_HOME_ARTISTS,
    ONLINE_ARTISTS,
    onlineArtistTarget,
    onlinePlaybackKey,
    onlineSongId,
    PROBE_ALBUM,
    PROBE_PROVIDER_A,
    range,
} from '../../dev/probes/libraryBehavior/fixtureRules';
import '../../dev/probes/libraryBehavior/probeApi';

// test/component/artistBehavior.spec.ts
// 歌手頁與它的巢狀入口的行為基線（P4.0 建立；P4.1 把歌手資料挪進宿主按 collectionKey 持有的 core 歌手資源，
// 這批用例就是驗收）。
//
// 用的是 libraryBehavior 探針頁（同一個假宿主、假 provider、Navidrome 墊片、本地 fixture），驅動介面是
// window.__libraryProbe 上的歌手頁部分：openArtist / artist() / openArtistAlbum / openArtistPanel / reloadArtist /
// artistSurface / runArtistSurface，以及故障、延遲、按住應答。artist() 讀在場歌手頁 surface（任何一套 suite）收到的
// 歌手資源的快照與瀏覽會話裡的篩選詞（見 dev/probes/libraryBehavior/artistProbeView.ts），斷言只用它給出的語義欄位。
//
// P4.3 起 TUI 也實現了歌手頁：與渲染形態無關的場景在 `for (const suite of SUITES)` 裡對 grid / tui 各跑一遍
// （點卡片 / 行上的連結、Enter 播放這類入口按 suite 換成各自的 DOM 或按鍵）；只屬於網格的 DOM（卡片上的按鈕、
// 專輯側欄與資訊面板）標 [grid-only]，只屬於 TUI 的按鍵標 [tui-only]；[switch] 是兩套之間切換
// （篩選與焦點保留、零新請求——歌手資源由宿主持有）。
// P4.5 起「返回按鈕 = 完成（清會話與每套 suite 的佈局記錄）、Escape / 瀏覽器後退 = 離開但保留」由宿主統一，兩套都跑。
// B8 起 bravais 也在引數化的列表裡（[bravais]）：它的畫面在常駐的 stage 裡（surface 只是不可見的錨點），牆是虛擬化的
// 無限拼貼，所以熱門歌曲經列表面板定位、聚焦卡上的按鈕與連結操作；「加入熱門歌曲」的條數提示顯示在縫底（不走 toast）。
// P4.0 記下的三個缺陷（Navidrome 晚到寫回、本地 catalog 未就緒閃空態、載入失敗無錯誤態）P4.1 已轉正。
//
// 資源複用（P4.1）：離開的線上 / Navidrome 歌手留在一個有界的 LRU 裡，詳情已到、沒有失敗就直接複用——
// 從專輯返回歌手頁不重新請求詳情與熱門歌曲，被暫停的專輯分頁從停下的 offset 續上；首屏沒載入完就離開的
// 不復用（重開時從頭載入）。
//
// 探針頁開著 StrictMode：同一個請求理論上可能出現多次，分頁斷言看「去重後的 offset 序列」。

const SUITES = ['grid', 'tui', 'bravais'] as const;
type Suite = typeof SUITES[number];

const main = ONLINE_ARTISTS['artist-main'];
const guest = ONLINE_ARTISTS['artist-guest'];
const mainTarget = onlineArtistTarget(main);
/** 以根層開啟的線上歌手頁的瀏覽會話鍵（= 導航棧那一層的 collectionKey）。 */
const mainSessionKey = `online:${main.providerId}:artist:${main.artistId}`;
const guestTarget = onlineArtistTarget(guest);

const topKeys = (rule: typeof main, playableOnly = false) => rule.topSongIndexes
    .filter(index => !playableOnly || !isProbeUnavailable(index))
    .map(index => onlinePlaybackKey(rule.providerId, onlineSongId(rule.topSongPrefix, index)));
const naviKey = (songId: string) => `navidrome:${songId}`;
const naviTopKeys = (artistId: string) => NAVIDROME_ARTIST_ALBUMS[artistId]
    .slice(0, 5)
    .flatMap(albumId => NAVIDROME_ALBUM_TRACKS[albumId])
    .slice(0, 10)
    .map(naviKey);
const localKey = (index: number) => `local:${localSongId(index)}`;

const mountProbe = async (mount: (id: string) => Promise<unknown>, page: Page, suite: Suite = 'grid') => {
    await mount('libraryBehavior');
    await expect.poll(() => page.evaluate(() => window.__libraryProbe?.ready() ?? false)).toBe(true);
    if (suite !== 'grid') {
        await page.evaluate(id => window.__libraryProbe!.setSuite(id), suite);
    }
};

const openArtist = async (page: Page, id: ArtistFixtureId) => {
    expect(await page.evaluate(fixtureId => window.__libraryProbe!.openArtist(fixtureId), id)).toBe(true);
};
const artist = (page: Page) => page.evaluate(() => window.__libraryProbe!.artist());
const back = (page: Page) => page.evaluate(() => window.__libraryProbe!.back());
const stack = (page: Page) => page.evaluate(() => window.__libraryProbe!.stack());
const topDescriptor = async (page: Page) => (await page.evaluate(() => window.__libraryProbe!.stackDescriptors())).at(-1);
const setQuery = (page: Page, query: string) => page.evaluate(value => window.__libraryProbe!.setQuery(value), query);
const getQuery = (page: Page) => page.evaluate(() => window.__libraryProbe!.getQuery());
const setSuite = (page: Page, suite: Suite) => page.evaluate(id => window.__libraryProbe!.setSuite(id), suite);
const clearLog = (page: Page) => page.evaluate(() => window.__libraryProbe!.clearLog());
const addFault = (page: Page, fault: ProbeFault) => page.evaluate(value => window.__libraryProbe!.addFault(value), fault);
const clearFaults = (page: Page, target?: string) => page.evaluate(value => window.__libraryProbe!.clearFaults(value), target);
const calls = (page: Page, kind: ProbeCallKind) => (
    page.evaluate(callKind => window.__libraryProbe!.calls().filter(call => call.kind === callKind), kind)
);
const lastCall = async (page: Page, kind: ProbeCallKind) => (await calls(page, kind)).at(-1);
const requests = (page: Page, op: string, target?: string) => page.evaluate(([requestOp, requestTarget]) => (
    window.__libraryProbe!.requests().filter(request => (
        request.op === requestOp && (requestTarget === undefined || request.target === requestTarget)
    ))
), [op, target] as const);
const allRequests = (page: Page) => page.evaluate(() => window.__libraryProbe!.requests());
const distinctAlbumOffsets = async (page: Page, target: string) => (
    [...new Set((await requests(page, 'artistAlbums', target)).map(request => `${request.offset}+${request.limit}`))]
);
const scopeCount = async (page: Page) => (await page.evaluate(() => window.__libraryProbe!.surface()))?.filteredTrackCount ?? -1;
const artistSurface = (page: Page) => page.evaluate(() => window.__libraryProbe!.artistSurface());
const runArtistSurface = (page: Page, action: Parameters<NonNullable<typeof window.__libraryProbe>['runArtistSurface']>[0]) => (
    page.evaluate(value => window.__libraryProbe!.runArtistSurface(value), action)
);
const artistFocus = (page: Page) => page.evaluate(() => window.__libraryProbe!.artistFocus());

/** 等歌手頁落定：狀態是 ready、專輯數到達期望值。 */
const waitForArtist = async (page: Page, albumCount: number, timeout = 15_000) => {
    await expect.poll(async () => {
        const view = await artist(page);
        return view ? `${view.status}:${view.albumIds.length}` : 'none';
    }, { timeout }).toBe(`ready:${albumCount}`);
};

/** 鍵盤事件要落在 body 上：兩套歌手頁的鍵盤處理都忽略按鈕、輸入框裡的按鍵。 */
const pressOnPage = async (page: Page, key: string) => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press(key);
};

const artistLayer = (page: Page) => page.locator('[data-library-surface="artist"]');
/** 歌手頁的畫面：網格與 TUI 在 surface 自己裡面，bravais 在 stage 裡（surface 只渲染不可見的錨點）。 */
const artistScreen = (page: Page, suite: Suite) => (
    suite === 'bravais' ? page.locator('[data-library-stage="bravais"]') : artistLayer(page)
);
/** 切換期間舊層仍在退場：先等它解除安裝，再對唯一的在場層校驗 suite。單元素斷言遇到雙層會立即拋 strict mode。 */
const waitForSuite = async (page: Page, suite: Suite) => {
    // lazy 的目標層還沒揭示時舊層也只有一個；先等目標出現，避免把舊層誤當成已經落定。
    await expect(page.locator(`[data-library-surface="artist"][data-library-renderer="${suite}"]`)).toHaveCount(1);
    await expect(artistLayer(page)).toHaveCount(1);
    await expect(artistLayer(page)).toHaveAttribute('data-library-renderer', suite);
};

/** 記下歌手頁上是否出現過空態文案（「No content」）：MutationObserver 能看到只存在一幀的狀態。 */
const watchEmptyState = (page: Page) => page.evaluate(() => {
    const flag = window as unknown as { __artistEmptySeen?: boolean };
    flag.__artistEmptySeen = false;
    new MutationObserver(() => {
        const screens = [
            document.querySelector('[data-library-surface="artist"]'),
            document.querySelector('[data-library-stage="bravais"]'),
        ];
        if (screens.some(screen => screen?.textContent?.includes('No content'))) {
            flag.__artistEmptySeen = true;
        }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
});
const emptyStateSeen = (page: Page) => page.evaluate(() => Boolean((window as unknown as { __artistEmptySeen?: boolean }).__artistEmptySeen));
const songCard = (page: Page, songId: string) => artistLayer(page).locator(`[data-folia-grid-item-id="${songId}"]`);
/** TUI 的熱門歌曲行（條目鍵 song:<playback key>，與網格寫進會話的同一個鍵）。 */
const tuiSongRow = (page: Page, playbackKey: string) => artistLayer(page).locator(`[data-library-entry="song:${playbackKey}"]`);

/** 一首線上熱門歌曲上的歌手 / 專輯連結：網格是卡片上的名字，TUI 是那一行上的按鈕。 */
const songLink = (page: Page, suite: Suite, songId: string, name: string): Locator => (
    suite === 'grid'
        ? songCard(page, songId).getByText(name, { exact: true })
        : tuiSongRow(page, onlinePlaybackKey(PROBE_PROVIDER_A, songId)).getByRole('button', { name, exact: true })
);

/** bravais：等牆上的翻牌放完（換層、資料到達、過濾）——翻牌期間聚焦卡會被收起。 */
const waitForBravaisWall = (page: Page) => (
    expect(page.locator('[data-library-stage="bravais"][data-bravais-settling]')).toHaveCount(0)
);

/** bravais：經列表面板定位一項（熱門歌曲展開聚焦卡；專輯只聚焦），返回它所在的磁貼。 */
const focusBravaisArtistEntry = async (page: Page, entryKey: string) => {
    const layerKey = await page.locator('[data-library-stage="bravais"]').getAttribute('data-bravais-layer');
    const panel = page.locator(`[data-bravais-list="${layerKey}"]`);
    // 開發版的 suite 浮層蓋在縫底部的按鈕上：派發點選。
    if (await panel.count() === 0) await page.locator('[data-bravais-seam-action="list"]').dispatchEvent('click');
    await expect(panel).toBeVisible();
    await waitForBravaisWall(page);
    await panel.locator(`[data-bravais-list-row="${entryKey}"]`).click();
    const attribute = entryKey.startsWith('song:') ? 'data-library-entry' : 'data-library-card';
    const tile = page.locator(`.bravais-tile[data-bravais-focused][${attribute}="${entryKey}"]`);
    await expect(tile).toBeVisible();
    return tile;
};

/**
 * 一首線上熱門歌曲上的歌手 / 專輯連結，先讓它出現：網格與 TUI 本來就在 DOM 裡；bravais 經列表面板展開那首的聚焦卡，
 * 連結是卡上的文字按鈕。
 */
const revealSongLink = async (page: Page, suite: Suite, songId: string, name: string): Promise<Locator> => {
    if (suite !== 'bravais') return songLink(page, suite, songId, name);
    const entryKey = `song:${onlinePlaybackKey(PROBE_PROVIDER_A, songId)}`;
    await focusBravaisArtistEntry(page, entryKey);
    return page.locator(`[data-bravais-focus-card="${entryKey}"]`).getByRole('button', { name, exact: true });
};

/** 「加入熱門歌曲」的條數提示：網格與 TUI 走應用的 toast；bravais 顯示在縫底（設計稿 §10.4），不走 toast。 */
const expectTopSongsReport = async (page: Page, suite: Suite, text: string) => {
    if (suite === 'bravais') {
        await expect(page.locator('[data-library-stage="bravais"] [data-bravais-seam-notice]')).toHaveText(text);
        expect(await calls(page, 'toast')).toEqual([]);
        return;
    }
    await expect.poll(async () => (await calls(page, 'toast')).map(call => call.text)).toEqual([text]);
};

/** 顯式的返回按鈕（= 完成）：網格是頁頭最左邊那個，TUI 是狀態列的 [← Back]，bravais 是縫麵包屑行的 ‹。 */
const pressArtistBackButton = async (page: Page, suite: Suite) => {
    if (suite === 'grid') await artistLayer(page).locator('button').first().click();
    else if (suite === 'tui') await artistLayer(page).locator('[data-tui-back]').click();
    else await page.locator('[data-library-stage="bravais"] [data-bravais-seam-action="back"]').click();
};

/**
 * 「播放焦點那首熱門歌曲」：網格先把相機從簡介卡移到歌曲上，TUI 的焦點一開始就在第一首；bravais 經列表面板展開
 * 第一首的聚焦卡，Enter 立即播放。
 */
const playFocusedTopSong = async (page: Page, suite: Suite) => {
    if (suite === 'bravais') {
        await focusBravaisArtistEntry(page, `song:${topKeys(main)[0]}`);
        await expect(page.locator('.bravais-tile[data-bravais-focused][data-bravais-expanded]')).toHaveCount(1);
        await pressOnPage(page, 'Enter');
        return;
    }
    if (suite === 'grid') {
        await page.waitForTimeout(400);
        await pressOnPage(page, 'ArrowUp');
        await page.waitForTimeout(400);
    }
    await pressOnPage(page, 'Enter');
};

for (const suite of SUITES) {
    test.describe(`[${suite}] online artist`, () => {
        test('loads the detail, the top songs and every album page', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await openArtist(page, 'artist-main');
            await waitForArtist(page, main.albumCount);
            await waitForSuite(page, suite);

            const view = (await artist(page))!;
            expect(view.detail).toEqual({ name: main.name, cover: main.coverUrl, hasBio: true });
            expect(view.topSongIds).toEqual(topKeys(main));
            expect(view.playableTopSongIds).toEqual(topKeys(main, true));
            expect(view.albumIds).toEqual(artistAlbumIds(main));
            expect(await distinctAlbumOffsets(page, mainTarget)).toEqual(
                range(Math.ceil(main.albumCount / ARTIST_ALBUM_PAGE_SIZE)).map(index => `${index * ARTIST_ALBUM_PAGE_SIZE}+${ARTIST_ALBUM_PAGE_SIZE}`),
            );
            expect((await requests(page, 'artistSongs', mainTarget)).every(request => request.offset === 0 && request.limit === 10)).toBe(true);
            expect(await stack(page)).toEqual([main.name]);
        });

        test('an album page that fails shows a retry that resumes from the failed offset', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await addFault(page, { op: 'artistAlbums', target: mainTarget, offset: ARTIST_ALBUM_PAGE_SIZE, remaining: 99 });
            await openArtist(page, 'artist-main');
            await expect.poll(async () => {
                const view = await artist(page);
                return view ? `${view.status}:${view.albumIds.length}` : 'none';
            }).toBe(`interrupted:${ARTIST_ALBUM_PAGE_SIZE}`);

            await clearFaults(page, mainTarget);
            await clearLog(page);
            await artistScreen(page, suite).getByRole('button', { name: 'Retry' }).click();
            await waitForArtist(page, main.albumCount);
            expect(await distinctAlbumOffsets(page, mainTarget)).toEqual([`${ARTIST_ALBUM_PAGE_SIZE}+50`, `${ARTIST_ALBUM_PAGE_SIZE * 2}+50`]);
            expect((await artist(page))!.albumIds).toEqual(artistAlbumIds(main));
            // 重試只續專輯：詳情與熱門歌曲不重新請求。
            expect(await requests(page, 'artistDetail')).toEqual([]);
            expect(await requests(page, 'artistSongs')).toEqual([]);
        });

        test('a slow artist that was left never lands in the next one', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await page.evaluate(target => window.__libraryProbe!.setLatency(target, { first: 1500, rest: 1500 }), mainTarget);
            await openArtist(page, 'artist-main');
            await page.waitForTimeout(100);
            await openArtist(page, 'artist-guest');
            await waitForArtist(page, guest.albumCount);

            // 等 A 的應答真的回來（請求在延遲之後才記賬），再看 B 有沒有被它改寫。
            await expect.poll(() => requests(page, 'artistDetail', mainTarget), { timeout: 10_000 }).not.toEqual([]);
            await page.waitForTimeout(500);
            const view = (await artist(page))!;
            expect(view.detail?.name).toBe(guest.name);
            expect(view.topSongIds).toEqual(topKeys(guest));
            expect(view.albumIds).toEqual(artistAlbumIds(guest));
            expect(await stack(page)).toEqual([guest.name]);
            // 離開的歌手不再翻專輯頁：它的資源在離開時被暫停，晚到的應答被丟掉，沒有續頁。
            expect((await requests(page, 'artistAlbums', mainTarget)).filter(request => (request.offset ?? 0) > 0)).toEqual([]);

            // 重開 A：被暫停時首屏還沒到，宿主不復用那個資源，從頭載入，內容完整且是 A 的。
            await clearLog(page);
            await openArtist(page, 'artist-main');
            await waitForArtist(page, main.albumCount, 30_000);
            const reopened = (await artist(page))!;
            expect(reopened.detail?.name).toBe(main.name);
            expect(reopened.topSongIds).toEqual(topKeys(main));
            expect(reopened.albumIds).toEqual(artistAlbumIds(main));
            expect(await requests(page, 'artistDetail', mainTarget)).not.toEqual([]);
            expect(await distinctAlbumOffsets(page, mainTarget)).toEqual(
                range(Math.ceil(main.albumCount / ARTIST_ALBUM_PAGE_SIZE)).map(index => `${index * ARTIST_ALBUM_PAGE_SIZE}+${ARTIST_ALBUM_PAGE_SIZE}`),
            );
        });

        test('album pages of an artist left for a nested one never land in it', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await page.evaluate(target => window.__libraryProbe!.holdPagesOf(target), mainTarget);
            await openArtist(page, 'artist-main');
            await expect.poll(async () => {
                const view = await artist(page);
                return view ? `${view.status}:${view.albumIds.length}` : 'none';
            }).toBe(`syncing:${ARTIST_ALBUM_PAGE_SIZE}`);

            // 熱門歌曲 21 帶著客座歌手：點它上面的歌手名壓入它的歌手頁。
            await (await revealSongLink(page, suite, onlineSongId(main.topSongPrefix, 21), guest.name)).dispatchEvent('click');
            await expect.poll(() => stack(page)).toEqual([main.name, guest.name]);
            expect(await topDescriptor(page)).toEqual({ source: 'online', providerId: PROBE_PROVIDER_A, type: 'artist', id: guest.artistId, name: guest.name });
            await waitForArtist(page, guest.albumCount);

            await page.evaluate(target => window.__libraryProbe!.releasePagesOf(target), mainTarget);
            await page.waitForTimeout(800);
            const view = (await artist(page))!;
            expect(view.detail?.name).toBe(guest.name);
            expect(view.albumIds).toEqual(artistAlbumIds(guest));

            // 返回落回 A：宿主複用 A 的資源（詳情已到），不重新請求詳情與熱門歌曲；離開時被暫停的專輯分頁
            // 從停下的那一頁（第二頁）續上，放行之後晚到的那一頁沒有被記進去（不重複、不缺）。
            await clearLog(page);
            await back(page);
            await expect.poll(() => stack(page)).toEqual([main.name]);
            await waitForArtist(page, main.albumCount);
            const resumed = (await artist(page))!;
            expect(resumed.detail?.name).toBe(main.name);
            expect(resumed.topSongIds).toEqual(topKeys(main));
            expect(resumed.albumIds).toEqual(artistAlbumIds(main));
            expect(await requests(page, 'artistDetail', mainTarget)).toEqual([]);
            expect(await requests(page, 'artistSongs', mainTarget)).toEqual([]);
            expect(await distinctAlbumOffsets(page, mainTarget)).toEqual(
                range(Math.ceil(main.albumCount / ARTIST_ALBUM_PAGE_SIZE)).slice(1).map(index => `${index * ARTIST_ALBUM_PAGE_SIZE}+${ARTIST_ALBUM_PAGE_SIZE}`),
            );
        });
    });

    test.describe(`[${suite}] Navidrome and local artists`, () => {
        test('a Navidrome artist loads its albums and the first albums\' songs as top songs', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await openArtist(page, 'navi-artist');
            await waitForArtist(page, NAVIDROME_ARTIST_ALBUMS['navi-ar-1'].length);
            const first = (await artist(page))!;
            expect(first.detail).toMatchObject({ name: NAVIDROME_HOME_ARTISTS[0].name });
            expect(first.albumIds).toEqual(NAVIDROME_ARTIST_ALBUMS['navi-ar-1']);
            expect(first.topSongIds).toEqual(naviTopKeys('navi-ar-1'));
            expect(first.albums.every(album => album.link.source === 'navidrome' && album.link.type === 'album')).toBe(true);

            await back(page);
            await expect(artistLayer(page)).toHaveCount(0);
            await openArtist(page, 'navi-artist-2');
            await waitForArtist(page, NAVIDROME_ARTIST_ALBUMS['navi-ar-2'].length);
            const second = (await artist(page))!;
            expect(second.detail).toMatchObject({ name: NAVIDROME_HOME_ARTISTS[1].name });
            expect(second.albumIds).toEqual(NAVIDROME_ARTIST_ALBUMS['navi-ar-2']);
            expect(second.topSongIds).toEqual(naviTopKeys('navi-ar-2'));
        });

        test('a local artist loads its own songs and albums from the catalog', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await openArtist(page, 'local-artist');
            await waitForArtist(page, LOCAL_ALBUM_NAMES.length);
            const view = (await artist(page))!;
            expect(view.detail).toMatchObject({ name: LOCAL_ARTIST_NAME, hasBio: true });
            expect(view.albums.map(album => album.name)).toEqual([...LOCAL_ALBUM_NAMES]);
            expect(view.albums.every(album => album.link.source === 'local' && album.link.type === 'album')).toBe(true);
            expect(view.topSongIds).toEqual(range(8, 1).map(localKey));
        });

        // 載入期間不出現空態（本地歌手的同一條在 former defects 裡）。
        for (const [id, albums] of [['artist-main', main.albumCount], ['navi-artist', NAVIDROME_ARTIST_ALBUMS['navi-ar-1'].length]] as const) {
            test(`${id} never shows the empty state while it loads`, async ({ mount, page }) => {
                await mountProbe(mount, page, suite);
                await watchEmptyState(page);
                await openArtist(page, id);
                await waitForArtist(page, albums);
                expect(await emptyStateSeen(page)).toBe(false);
            });
        }
    });

    test.describe(`[${suite}] filter, play and enqueue`, () => {
        test('the filter narrows the albums by name and leaves the top songs alone', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await openArtist(page, 'artist-main');
            await waitForArtist(page, main.albumCount);

            expect(await setQuery(page, 'cedar')).toBe(true);
            await expect.poll(async () => (await artist(page))?.albumIds).toEqual(artistAlbumIdsMatching(main, 'cedar'));
            const view = (await artist(page))!;
            expect(view.query).toBe('cedar');
            expect(view.topSongIds).toEqual(topKeys(main));
            // 篩選只看專輯名：一個只出現在歌名裡的詞篩不出專輯，熱門歌曲也不受影響。
            expect(await setQuery(page, 'track')).toBe(true);
            await expect.poll(async () => (await artist(page))?.albumIds).toEqual([]);
            expect((await artist(page))!.topSongIds).toEqual(topKeys(main));
            expect(await setQuery(page, artistAlbumName(7))).toBe(true);
            await expect.poll(async () => (await artist(page))?.albumIds).toEqual([`${main.albumPrefix}-7`]);
        });

        test('Enter on a top song plays it with the playable top songs as the queue', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await openArtist(page, 'artist-main');
            await waitForArtist(page, main.albumCount);

            await playFocusedTopSong(page, suite);
            await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
            const played = (await lastCall(page, 'playSong'))!;
            expect(topKeys(main)).toContain(played.ids[0]);
            expect(played.queueIds).toEqual(topKeys(main, true));
        });

        // 正確行為（main 369c34e6：歌手頁直接拿應用的 addAllToQueue）：歌手頁要求靜默，佇列不彈自己的提示；
        // 歌手頁的提示報的是佇列真正收下的條數（佇列裡已有的不算）。b0bea643 起播放埠的 enqueueAll 丟了
        // { suppressToast: true } 和返回的數量，P4.0 的修復提交把它們接了回來。TUI 狀態列上有同名的按鈕。
        test('queueing the top songs asks the queue to stay quiet and reports how many it took', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await openArtist(page, 'artist-main');
            await waitForArtist(page, main.albumCount);
            const playable = topKeys(main, true);
            await page.evaluate(keys => window.__libraryProbe!.seedQueue(keys), playable.slice(0, 2));
            await clearLog(page);

            await artistScreen(page, suite).getByRole('button', { name: 'Queue top songs' }).click();
            await expect.poll(() => calls(page, 'addAllToQueue')).toHaveLength(1);
            expect(await lastCall(page, 'addAllToQueue')).toMatchObject({ ids: playable, suppressToast: true, accepted: playable.length - 2 });
            await expectTopSongsReport(page, suite, `Added ${playable.length - 2} top songs to the play queue`);
        });
    });

    test.describe(`[${suite}] nested opens`, () => {
        test('an album opens the provider album, and going back returns to the artist', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await openArtist(page, 'artist-main');
            await waitForArtist(page, main.albumCount);
            const album = (await artist(page))!.albums[3];
            expect(album.link).toEqual({ source: 'online', providerId: PROBE_PROVIDER_A, type: 'album' });

            expect(await page.evaluate(id => window.__libraryProbe!.openArtistAlbum(id), album.id)).toBe(true);
            await expect.poll(() => stack(page)).toEqual([main.name, artistAlbumName(3)]);
            expect(await topDescriptor(page)).toEqual({ source: 'online', providerId: PROBE_PROVIDER_A, type: 'album', id: album.id, name: album.name });
            await expect(artistLayer(page)).toHaveCount(0);
            await expect.poll(() => requests(page, 'albumTracks', `${PROBE_PROVIDER_A}:album:${album.id}`)).not.toEqual([]);

            // 返回歌手頁：複用宿主持有的資源，不重新請求。
            await clearLog(page);
            await back(page);
            await expect.poll(() => stack(page)).toEqual([main.name]);
            await waitForArtist(page, main.albumCount);
            expect((await artist(page))!.detail?.name).toBe(main.name);
            expect(await requests(page, 'artistDetail', mainTarget)).toEqual([]);
            expect(await requests(page, 'artistAlbums', mainTarget)).toEqual([]);
        });

        test('a song\'s album link opens that album with its tracks', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await openArtist(page, 'artist-main');
            await waitForArtist(page, main.albumCount);

            await (await revealSongLink(page, suite, onlineSongId(main.topSongPrefix, 22), PROBE_ALBUM.name)).dispatchEvent('click');
            await expect.poll(() => stack(page)).toEqual([main.name, PROBE_ALBUM.name]);
            expect(await topDescriptor(page)).toMatchObject({ source: 'online', providerId: PROBE_PROVIDER_A, type: 'album', id: PROBE_ALBUM.id });
            await expect.poll(() => scopeCount(page)).toBe(PROBE_ALBUM.rawIndexes.length);

            await back(page);
            await waitForArtist(page, main.albumCount);
        });

        test('a Navidrome album opens the Navidrome album', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await openArtist(page, 'navi-artist');
            await waitForArtist(page, NAVIDROME_ARTIST_ALBUMS['navi-ar-1'].length);

            expect(await page.evaluate(() => window.__libraryProbe!.openArtistAlbum('navi-al-3'))).toBe(true);
            await expect.poll(async () => (await topDescriptor(page))?.id).toBe('navi-al-3');
            expect(await topDescriptor(page)).toMatchObject({ source: 'navidrome', type: 'album', id: 'navi-al-3' });
            await expect.poll(() => scopeCount(page)).toBe(NAVIDROME_ALBUM_TRACKS['navi-al-3'].length);

            await back(page);
            await waitForArtist(page, NAVIDROME_ARTIST_ALBUMS['navi-ar-1'].length);
        });

        test('a local album opens the album entity with its songs', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await openArtist(page, 'local-artist');
            await waitForArtist(page, LOCAL_ALBUM_NAMES.length);
            const beta = (await artist(page))!.albums.find(album => album.name === 'Beta Album')!;

            expect(await page.evaluate(id => window.__libraryProbe!.openArtistAlbum(id), beta.id)).toBe(true);
            await expect.poll(() => stack(page)).toEqual([LOCAL_ARTIST_NAME, 'Beta Album']);
            expect(await topDescriptor(page)).toMatchObject({ source: 'local', type: 'album', id: beta.id, entityId: beta.id });
            await expect.poll(() => scopeCount(page)).toBe(4);

            await back(page);
            await waitForArtist(page, LOCAL_ALBUM_NAMES.length);
        });
    });

    // P4.2：歌手頁的篩選詞與「看到哪一項」在瀏覽會話裡（鍵是宿主那一層的 collectionKey），動作經 artist surface 釋出到
    // 命令面板（core 能力 ∩ suite 宣告）。
    test.describe(`[${suite}] artist session and command surface`, () => {
        test('the filter lives in the browse session: an album opened and closed comes back filtered', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await openArtist(page, 'artist-main');
            await waitForArtist(page, main.albumCount);
            expect(await setQuery(page, 'cedar')).toBe(true);
            const filtered = artistAlbumIdsMatching(main, 'cedar');
            await expect.poll(async () => (await artist(page))?.albumIds).toEqual(filtered);

            expect(await page.evaluate(id => window.__libraryProbe!.openArtistAlbum(id), filtered[0])).toBe(true);
            await expect.poll(() => stack(page)).toHaveLength(2);
            await back(page);
            await expect.poll(() => stack(page)).toEqual([main.name]);
            await expect.poll(async () => (await artist(page))?.albumIds).toEqual(filtered);
            expect((await artist(page))!.query).toBe('cedar');
            await expect.poll(() => getQuery(page)).toBe('cedar');
        });

        test('browser back keeps the session', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await openArtist(page, 'artist-main');
            await waitForArtist(page, main.albumCount);
            expect(await setQuery(page, 'cedar')).toBe(true);
            await expect.poll(async () => (await artist(page))?.query).toBe('cedar');

            await back(page);
            await expect(artistLayer(page)).toHaveCount(0);
            await openArtist(page, 'artist-main');
            await expect.poll(async () => (await artist(page))?.query).toBe('cedar');
            await expect.poll(async () => (await artist(page))?.albumIds).toEqual(artistAlbumIdsMatching(main, 'cedar'));
        });

        // P4.5：返回按鈕 = 完成，由宿主執行（清會話、每套 suite 忘掉佈局記錄），兩套 suite 同一個含義。
        test('the back button clears the session', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await openArtist(page, 'artist-main');
            await waitForArtist(page, main.albumCount);
            expect(await setQuery(page, 'cedar')).toBe(true);
            await expect.poll(async () => (await artist(page))?.query).toBe('cedar');
            if (suite === 'tui') await pressOnPage(page, 'ArrowDown');

            // 返回按鈕（網格：頁頭最左邊那個；TUI：狀態列的 [← Back]）表示看完了：篩選與焦點隨會話一起清掉。
            await pressArtistBackButton(page, suite);
            await expect(artistLayer(page)).toHaveCount(0);
            expect(await page.evaluate(key => window.__libraryProbe!.browseSession(key), mainSessionKey)).toBeNull();
            await openArtist(page, 'artist-main');
            await waitForArtist(page, main.albumCount);
            expect((await artist(page))!.query).toBe('');
            expect((await artist(page))!.albumIds).toEqual(artistAlbumIds(main));
        });

        // Escape 階梯的最後一步是「離開但保留」：會話裡的焦點還在，回來時回到那一項（篩選在階梯裡先被撤掉）。
        test('Escape keeps the session', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await openArtist(page, 'artist-main');
            await waitForArtist(page, main.albumCount);
            await playFocusedTopSong(page, suite);
            await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
            const focusedSong = (await lastCall(page, 'playSong'))!.ids[0];
            expect(await artistFocus(page)).toBe(`song:${focusedSong}`);

            // bravais 的 Esc 是逐級的階梯（聚焦卡 → 鍵盤焦點 → 列表面板 → 返回），每按一次只處理一級。
            for (let press = 0; press < (suite === 'bravais' ? 6 : 1) && (await stack(page)).length > 0; press += 1) {
                await pressOnPage(page, 'Escape');
                if (suite === 'bravais') await page.waitForTimeout(150);
            }
            await expect.poll(() => stack(page)).toEqual([]);
            await expect(artistLayer(page)).toHaveCount(0);
            expect((await page.evaluate(key => window.__libraryProbe!.browseSession(key), mainSessionKey))?.focusedEntryKey)
                .toBe(`song:${focusedSong}`);
            await openArtist(page, 'artist-main');
            await waitForArtist(page, main.albumCount);
            expect(await artistFocus(page)).toBe(`song:${focusedSong}`);
        });

        test('the command surface publishes the top-song actions; queueing reports the accepted count', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await openArtist(page, 'artist-main');
            await waitForArtist(page, main.albumCount);
            const playable = topKeys(main, true);
            // 隨機播放熱門歌曲只有 grid / bravais 宣告（TUI 已凍結）。
            const shuffles = suite !== 'tui';
            await expect.poll(async () => (await artistSurface(page))?.availableActions)
                .toEqual(shuffles ? ['play-top-songs', 'shuffle-top-songs', 'enqueue-top-songs', 'reload'] : ['play-top-songs', 'enqueue-top-songs', 'reload']);
            expect(await artistSurface(page)).toMatchObject({ playableTopSongCount: playable.length, albumCount: main.albumCount, isFilterActive: false });

            await clearLog(page);
            expect(await runArtistSurface(page, 'play-top-songs')).toBe(true);
            await expect.poll(() => calls(page, 'playAll')).toHaveLength(1);
            expect((await lastCall(page, 'playAll'))?.ids).toEqual(playable);
            expect((await lastCall(page, 'playAll'))?.shuffle).toBeUndefined();
            if (shuffles) {
                await clearLog(page);
                expect(await runArtistSurface(page, 'shuffle-top-songs')).toBe(true);
                await expect.poll(() => calls(page, 'playAll')).toHaveLength(1);
                expect(await lastCall(page, 'playAll')).toMatchObject({ ids: playable, shuffle: true });
            }

            await page.evaluate(keys => window.__libraryProbe!.seedQueue(keys), playable.slice(0, 3));
            await clearLog(page);
            expect(await runArtistSurface(page, 'enqueue-top-songs')).toBe(true);
            await expect.poll(() => calls(page, 'addAllToQueue')).toHaveLength(1);
            expect(await lastCall(page, 'addAllToQueue')).toMatchObject({ ids: playable, suppressToast: true, accepted: playable.length - 3 });
            await expectTopSongsReport(page, suite, `Added ${playable.length - 3} top songs to the play queue`);
            // 不在 availableActions 裡的動作被拒絕（線上歌手沒有實體可編輯）。
            expect(await runArtistSurface(page, 'edit-entity')).toBe(false);

            await back(page);
            await expect.poll(() => artistSurface(page)).toBeNull();
        });

        test('a local artist publishes entity editing (not reload), and running it opens the host dialog', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await openArtist(page, 'local-artist');
            await waitForArtist(page, LOCAL_ALBUM_NAMES.length);
            await expect.poll(async () => (await artistSurface(page))?.availableActions).toEqual(suite === 'tui'
                ? ['play-top-songs', 'enqueue-top-songs', 'edit-entity']
                : ['play-top-songs', 'shuffle-top-songs', 'enqueue-top-songs', 'edit-entity']);
            expect(await runArtistSurface(page, 'edit-entity')).toBe(true);
            await expect(page.getByRole('dialog')).toBeVisible();
        });

        test('a failed album page publishes the album retry, and running it resumes from the failed offset', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await addFault(page, { op: 'artistAlbums', target: mainTarget, offset: ARTIST_ALBUM_PAGE_SIZE, remaining: 99 });
            await openArtist(page, 'artist-main');
            await expect.poll(async () => (await artistSurface(page))?.availableActions ?? []).toContain('retry-albums');
            await clearFaults(page, mainTarget);
            await clearLog(page);
            expect(await runArtistSurface(page, 'retry-albums')).toBe(true);
            await waitForArtist(page, main.albumCount);
            expect(await distinctAlbumOffsets(page, mainTarget)).toEqual([`${ARTIST_ALBUM_PAGE_SIZE}+50`, `${ARTIST_ALBUM_PAGE_SIZE * 2}+50`]);
            expect((await artistSurface(page))?.availableActions).not.toContain('retry-albums');
        });
    });

    // P4.0 記下的已知缺陷（P4 現狀速記），P4.1 的 core 歌手資源修掉之後轉正。
    test.describe(`[${suite}] former artist page defects`, () => {
        // 原先 ArtistGridView 的 Navidrome 分支在 getArtist 回來之後直接 setArtistInfo，沒有比對 generation：
        // 同一個歌手頁重新載入時，先發出、晚回來的那次會把舊的詳情寫回來。P4.0 靠本地曲庫重新整理讓歌手頁自己的 catalog
        // 過載來觸發重新載入；P4.1 起歌手頁不再自帶 catalog（Navidrome 歌手也不隨本地曲庫過載），改用資源的 reload
        // （錯誤態「重試」的同一個入口）。資源每次載入領一張票，被取代的載入不寫快照。
        test('a late Navidrome artist response from a superseded load does not overwrite the current detail', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await openArtist(page, 'navi-artist');
            await waitForArtist(page, NAVIDROME_ARTIST_ALBUMS['navi-ar-1'].length);
            const renamed = 'Navi Artist Renamed';

            await page.evaluate(() => window.__libraryProbe!.holdNavidrome('getArtist'));
            await clearLog(page);
            // 第一次過載：請求按改名前的上游生成，被按住。
            expect(await page.evaluate(() => window.__libraryProbe!.reloadArtist())).toBe(true);
            await expect.poll(() => page.evaluate(() => window.__libraryProbe!.heldNavidrome('getArtist'))).toBeGreaterThan(0);
            const staleCount = await page.evaluate(() => window.__libraryProbe!.heldNavidrome('getArtist'));
            // 上游改名，第二次過載：它的應答先放行。
            await page.evaluate(name => window.__libraryProbe!.renameNavidromeArtist('navi-ar-1', name), renamed);
            expect(await page.evaluate(() => window.__libraryProbe!.reloadArtist())).toBe(true);
            await expect.poll(() => page.evaluate(() => window.__libraryProbe!.heldNavidrome('getArtist'))).toBeGreaterThan(staleCount);
            await page.evaluate(() => window.__libraryProbe!.releaseNavidrome('getArtist', 'newest'));
            await expect.poll(async () => (await artist(page))?.detail?.name).toBe(renamed);
            await waitForArtist(page, NAVIDROME_ARTIST_ALBUMS['navi-ar-1'].length);

            // 先發出的那次晚到。
            await page.evaluate(() => window.__libraryProbe!.releaseNavidrome('getArtist', 'all'));
            await page.waitForTimeout(500);
            expect((await artist(page))?.detail?.name).toBe(renamed);
        });

        // 原先本地歌手頁用自己的 catalog 例項，catalog 就緒之前那次載入直接返回，頁面先顯示空態（「No content」），
        // 就緒後才出內容。P4.1 起本地歌手由宿主的 catalog 派生，未就緒時資源保持 loading（單測覆蓋未就緒的分支）。
        test('a local artist never shows the empty state while its catalog is still loading', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await watchEmptyState(page);
            await openArtist(page, 'local-artist');
            await waitForArtist(page, LOCAL_ALBUM_NAMES.length);
            expect(await emptyStateSeen(page)).toBe(false);
        });

        // 原先詳情請求失敗時只打 console，頁面落到空態（「No content」，即 home.loadingLibrary），沒有錯誤態，也沒有重試。
        // P4.1 起資源記為 error：頁面顯示集合頁同一句失敗文案與一個「重試」，從頭重新載入（TUI 同一句、同一個入口）。
        test('a failed artist load shows an error state with a retry instead of the empty text', async ({ mount, page }) => {
            await mountProbe(mount, page, suite);
            await addFault(page, { op: 'artistDetail', target: mainTarget, remaining: 99 });
            await openArtist(page, 'artist-main');
            await expect.poll(async () => (await artist(page))?.status, { timeout: 10_000 }).toBe('error');
            await expect(artistScreen(page, suite).getByText('No content')).toHaveCount(0);
            await expect(artistScreen(page, suite).getByText(`Failed to load: ${main.name}`)).toBeVisible();
            await expect(artistScreen(page, suite).getByRole('button', { name: 'Retry' })).toBeVisible();

            // 故障清掉之後重試：完整載入。
            await clearFaults(page, mainTarget);
            await artistScreen(page, suite).getByRole('button', { name: 'Retry' }).click();
            await waitForArtist(page, main.albumCount);
            expect((await artist(page))!.detail?.name).toBe(main.name);
        });
    });

    // 守住探針本身：artist() 讀到的是在場的那一層（退場中的歌手頁不算）。
    test(`[${suite}] the artist view follows the top of the stack`, async ({ mount, page }) => {
        await mountProbe(mount, page, suite);
        expect(await artist(page)).toBeNull();
        await openArtist(page, 'artist-guest');
        await waitForArtist(page, guest.albumCount);
        expect((await artist(page))!.name).toBe(guest.name);
        await back(page);
        await expect.poll(() => artist(page)).toBeNull();
        expect(await requests(page, 'artistDetail', guestTarget)).not.toEqual([]);
    });
}

// B8：bravais 歌手頁自己的牆（設計稿 §10.4）。都經語義標記驅動：磁貼的 data-bravais-slot / data-library-entry（熱門歌曲）
// / data-library-card（專輯）、列表面板的 data-bravais-list-row、縫的 data-bravais-seam-action，stage 的 data-bravais-layer
// 與翻牌期間的 data-bravais-settling。
test.describe('[bravais-only] artist page wall', () => {
    const stageRoot = (page: Page) => page.locator('[data-library-stage="bravais"]');
    const layerKey = (page: Page) => stageRoot(page).getAttribute('data-bravais-layer');
    const artistAnchor = (page: Page) => page.locator('[data-library-surface="artist"][data-library-renderer="bravais"]');
    /** 牆上此刻有內容的磁貼：slot → 條目鍵（熱門歌曲是 data-library-entry，專輯是 data-library-card）。 */
    const wallContent = (page: Page) => page.evaluate(() => Object.fromEntries(
        [...document.querySelectorAll<HTMLElement>('.bravais-tile')]
            .map(tile => [tile.dataset.bravaisSlot ?? '', tile.dataset.libraryEntry ?? tile.dataset.libraryCard ?? ''])
            .filter(([, entry]) => entry),
    ));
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
    /** 等牆落定：翻牌放完，再多等一拍（落定後不該再有資料更新的翻牌）。 */
    const settle = async (page: Page) => {
        await waitForBravaisWall(page);
        await page.waitForTimeout(500);
        await waitForBravaisWall(page);
    };
    const openMain = async (mount: (id: string) => Promise<unknown>, page: Page) => {
        await mountProbe(mount, page, 'bravais');
        await openArtist(page, 'artist-main');
        await waitForArtist(page, main.albumCount);
        await waitForSuite(page, 'bravais');
        await settle(page);
    };
    const songEntry = (index: number) => `song:${onlinePlaybackKey(PROBE_PROVIDER_A, onlineSongId(main.topSongPrefix, index))}`;
    const albumTrackEntry = (index: number) => `${onlinePlaybackKey(PROBE_PROVIDER_A, onlineSongId(PROBE_ALBUM.prefix, index))}-0`;

    test('top songs come first and albums after them; the filter narrows only the albums into a finite tiling', async ({ mount, page }) => {
        await openMain(mount, page);
        await expect(artistAnchor(page)).toHaveAttribute('data-bravais-mode', 'infinite');
        // 列表面板按牆上的順序：熱門歌曲在前，專輯在後。
        await page.locator('[data-bravais-seam-action="list"]').dispatchEvent('click');
        const rows = page.locator('[data-bravais-list-row]');
        await expect(rows.first()).toHaveAttribute('data-bravais-list-row', `song:${topKeys(main)[0]}`);
        // 虛擬列表的行是面板翻進來、量完高度之後才補齊的（從海報翻成面板時相機同時在讓位）：等它補齊再讀。
        const firstRows = () => rows.evaluateAll(elements => elements.slice(0, 12).map(element => element.getAttribute('data-bravais-list-row')));
        await expect.poll(async () => (await firstRows()).slice(0, 10)).toEqual(topKeys(main).map(key => `song:${key}`));
        expect((await firstRows()).slice(10).every(key => key?.startsWith('album:'))).toBe(true);
        // 無限拼貼：Home 落在起點磁貼，它是第 1 首熱門歌曲。
        await pressOnPage(page, 'Home');
        await expect(page.locator('.bravais-tile[data-bravais-focused]')).toHaveAttribute('data-library-entry', `song:${topKeys(main)[0]}`);

        expect(await setQuery(page, 'cedar')).toBe(true);
        await expect(artistAnchor(page)).toHaveAttribute('data-bravais-mode', 'finite');
        const filtered = artistAlbumIdsMatching(main, 'cedar');
        await expect.poll(async () => (await artist(page))?.albumIds).toEqual(filtered);
        // 縫裡的過濾位顯示過濾詞（Home / End 讓相機移動之前看：縫可能隨牆移出螢幕而收起）。
        await expect(stageRoot(page).locator('[data-bravais-seam-filter="active"]')).toBeVisible();
        // 列表面板只列匹配的專輯（虛擬列表，只看前幾行）：熱門歌曲仍在前面。
        await expect.poll(() => rows.evaluateAll(elements => elements.slice(0, 11).map(element => element.getAttribute('data-bravais-list-row'))))
            .toEqual([...topKeys(main).map(key => `song:${key}`), `album:${filtered[0]}`]);
        await settle(page);
        // 有限拼貼：rank 0 是第 1 首熱門歌曲（離縫最近），最後一項是最後一張匹配的專輯；熱門歌曲全在。
        await pressOnPage(page, 'Home');
        await expect(page.locator('.bravais-tile[data-bravais-focused]')).toHaveAttribute('data-library-entry', `song:${topKeys(main)[0]}`);
        await pressOnPage(page, 'End');
        await expect(page.locator('.bravais-tile[data-bravais-focused]')).toHaveAttribute('data-library-card', `album:${filtered.at(-1)}`);
        expect((await artist(page))!.topSongIds).toEqual(topKeys(main));
    });

    test('typing on the artist wall filters the albums through the seam input; the words are the browse session query', async ({ mount, page }) => {
        await openMain(mount, page);
        await clearLog(page);
        const before = await page.evaluate(() => window.__libraryProbe!.requests().length);
        // 牆上直接打字：進縫裡的過濾輸入位（佔位照實說「過濾專輯」：歌手頁只篩專輯名）。
        await pressOnPage(page, 'c');
        const input = stageRoot(page).locator('[data-bravais-filter-input]');
        await expect(input).toBeFocused();
        await expect(input).toHaveAttribute('placeholder', 'Filter albums');
        await page.keyboard.type('edar');
        await expect(input).toHaveValue('cedar');
        expect(await getQuery(page)).toBe('cedar');
        await expect(artistAnchor(page)).toHaveAttribute('data-bravais-mode', 'finite');
        await expect.poll(async () => (await artist(page))?.albumIds).toEqual(artistAlbumIdsMatching(main, 'cedar'));
        expect((await artist(page))!.topSongIds).toEqual(topKeys(main));
        // 過濾不發請求：只收窄牆上已有的專輯。
        expect(await page.evaluate(() => window.__libraryProbe!.requests().length)).toBe(before);
        // Esc：先清空（翻回無限拼貼），再結束輸入。
        await page.keyboard.press('Escape');
        await expect(artistAnchor(page)).toHaveAttribute('data-bravais-mode', 'infinite');
        await page.keyboard.press('Escape');
        await expect(input).not.toBeFocused();
    });

    test('a new album page only fills slots that were empty: tiles already showing something keep it', async ({ mount, page }) => {
        await mountProbe(mount, page, 'bravais');
        await page.evaluate(target => window.__libraryProbe!.holdPagesOf(target), mainTarget);
        await openArtist(page, 'artist-main');
        await expect.poll(async () => {
            const view = await artist(page);
            return view ? `${view.status}:${view.albumIds.length}` : 'none';
        }).toBe(`syncing:${ARTIST_ALBUM_PAGE_SIZE}`);
        await settle(page);
        // 分頁中：後設資料行顯示已到 / 總數。
        await expect(stageRoot(page).locator('[data-bravais-sync="syncing"]')).toContainText(`${ARTIST_ALBUM_PAGE_SIZE} / ${main.albumCount}`);
        const before = await wallContent(page);
        expect(Object.keys(before).length).toBeGreaterThan(0);

        await page.evaluate(target => window.__libraryProbe!.releasePagesOf(target), mainTarget);
        await waitForArtist(page, main.albumCount);
        await settle(page);
        const after = await wallContent(page);
        for (const [slot, entry] of Object.entries(before)) {
            if (slot in after) expect(after[slot], slot).toBe(entry);
        }
        // 確實有空著的 slot 被新頁填上了。
        expect(Object.keys(after).filter(slot => !(slot in before)).length).toBeGreaterThan(0);
        await expect(stageRoot(page).locator('[data-bravais-sync]')).toHaveCount(0);
    });

    test('clicking an album tile opens it with that tile as the start tile; back flips once and restores the wall', async ({ mount, page }) => {
        // Navidrome 歌手：它的專輯有曲目，起點磁貼能看出是專輯的第 1 首。
        await mountProbe(mount, page, 'bravais');
        await openArtist(page, 'navi-artist');
        await waitForArtist(page, NAVIDROME_ARTIST_ALBUMS['navi-ar-1'].length);
        await settle(page);
        const naviLayer = (await layerKey(page))!;
        const before = await wallContent(page);
        const albumId = 'navi-al-3';
        const tile = await focusBravaisArtistEntry(page, `album:${albumId}`);
        const slot = (await tile.getAttribute('data-bravais-slot'))!;
        await settle(page);

        await watchStage(page);
        await page.locator(`.bravais-tile[data-bravais-slot="${slot}"] article`).dispatchEvent('click');
        await expect.poll(async () => (await topDescriptor(page))?.id).toBe(albumId);
        await expect.poll(() => layerKey(page)).not.toBe(naviLayer);
        await expect.poll(() => scopeCount(page)).toBe(NAVIDROME_ALBUM_TRACKS[albumId].length);
        await settle(page);
        expect((await stageWatch(page)).flips).toBe(1);
        // 起點磁貼：被點的那張原地成為專輯的第 1 首（Home 回到起點磁貼，落在同一個 slot 上）。
        await expect.poll(async () => (await wallContent(page))[slot]).toMatch(/-0$/);
        await pressOnPage(page, 'Home');
        await expect(page.locator('.bravais-tile[data-bravais-focused]')).toHaveAttribute('data-bravais-slot', slot);

        await watchStage(page);
        await back(page);
        await expect.poll(() => layerKey(page)).toBe(naviLayer);
        await waitForArtist(page, NAVIDROME_ARTIST_ALBUMS['navi-ar-1'].length);
        await settle(page);
        const watch = await stageWatch(page);
        expect(watch.layers).toEqual([naviLayer]);
        expect(watch.flips).toBe(1);
        // 牆回到離開時的樣子（相機、起點都從佈局記憶恢復）。
        const after = await wallContent(page);
        for (const [key, entry] of Object.entries(before)) {
            if (key in after) expect(after[key], key).toBe(entry);
        }
    });

    test('artist ↔ album: push flips once from the clicked tile; back and the folded round trip both flip once in reverse', async ({ mount, page }) => {
        await openMain(mount, page);
        const artistWall = await wallContent(page);
        const songLink22 = () => revealSongLink(page, 'bravais', onlineSongId(main.topSongPrefix, 22), PROBE_ALBUM.name);
        /** 歌手（bravais）→ 專輯（熱門歌曲聚焦卡上的專輯連結，bravais）。 */
        const openAlbum = async () => {
            await (await songLink22()).dispatchEvent('click');
            await expect.poll(() => stack(page)).toEqual([main.name, PROBE_ALBUM.name]);
            await expect.poll(() => layerKey(page)).not.toBe(mainSessionKey);
            await expect.poll(() => scopeCount(page)).toBe(PROBE_ALBUM.rawIndexes.length);
            await settle(page);
            return (await layerKey(page))!;
        };
        const expectArtistBack = async () => {
            await expect.poll(() => stack(page)).toEqual([main.name]);
            await expect.poll(() => layerKey(page)).toBe(mainSessionKey);
            await waitForArtist(page, main.albumCount);
            await settle(page);
            const after = await wallContent(page);
            for (const [key, entry] of Object.entries(artistWall)) {
                if (key in after) expect(after[key], key).toBe(entry);
            }
            return stageWatch(page);
        };

        await watchStage(page);
        const album = await openAlbum();
        expect(await stageWatch(page)).toEqual({ flips: 1, layers: [album] });

        // 參照：專輯上普通返回一次。
        await watchStage(page);
        await back(page);
        const backWatch = await expectArtistBack();
        expect(backWatch).toEqual({ flips: 1, layers: [mainSessionKey] });

        // 專輯上點曲目的歌手（正好是上一層）：N1 折成一次返回，與上面的返回一樣——反向翻一次，不按 push 翻。
        await openAlbum();
        await page.locator('[data-bravais-seam-action="list"]').dispatchEvent('click');
        await page.locator(`[data-bravais-list-row="${albumTrackEntry(1)}"]`).click();
        const card = page.locator(`[data-bravais-focus-card="${albumTrackEntry(1)}"]`);
        await expect(card).toBeVisible();
        await settle(page);
        await watchStage(page);
        await card.getByRole('button', { name: main.name, exact: true }).dispatchEvent('click');
        const foldWatch = await expectArtistBack();
        expect(foldWatch).toEqual(backWatch);
        expect(await stack(page)).toEqual([main.name]);
    });

    test('album ↔ artist: the artist page folds back into the album below it with one reverse flip', async ({ mount, page }) => {
        // 歌單（根）→ 專輯（曲目聚焦卡上的專輯連結）→ 歌手（專輯曲目上的歌手鍊接）→ 熱門歌曲上點這張專輯（正好是上一層）。
        await mountProbe(mount, page, 'bravais');
        await page.evaluate(() => window.__libraryProbe!.open('online-public'));
        await expect.poll(() => stack(page)).toEqual(['Public Playlist']);
        await settle(page);
        const publicEntry = `${onlinePlaybackKey(PROBE_PROVIDER_A, onlineSongId('public', 1))}-0`;
        await page.locator('[data-bravais-seam-action="list"]').dispatchEvent('click');
        await page.locator(`[data-bravais-list-row="${publicEntry}"]`).click();
        await page.locator(`[data-bravais-focus-card="${publicEntry}"]`).getByRole('button', { name: PROBE_ALBUM.name, exact: true }).dispatchEvent('click');
        await expect.poll(() => stack(page)).toEqual(['Public Playlist', PROBE_ALBUM.name]);
        await expect.poll(() => scopeCount(page)).toBe(PROBE_ALBUM.rawIndexes.length);
        await settle(page);
        const album = (await layerKey(page))!;
        const albumWall = await wallContent(page);

        // 專輯 → 歌手：push 翻一次，換到 bravais 的歌手頁（不再回退 grid）。
        await page.locator('[data-bravais-seam-action="list"]').dispatchEvent('click');
        await page.locator(`[data-bravais-list-row="${albumTrackEntry(1)}"]`).click();
        await expect(page.locator(`[data-bravais-focus-card="${albumTrackEntry(1)}"]`)).toBeVisible();
        await settle(page);
        await watchStage(page);
        await page.locator(`[data-bravais-focus-card="${albumTrackEntry(1)}"]`)
            .getByRole('button', { name: main.name, exact: true }).dispatchEvent('click');
        await expect.poll(() => stack(page)).toEqual(['Public Playlist', PROBE_ALBUM.name, main.name]);
        await expect(artistAnchor(page)).toHaveCount(1);
        await waitForArtist(page, main.albumCount);
        await settle(page);
        expect(await stageWatch(page)).toEqual({ flips: 1, layers: [mainSessionKey] });

        // 歌手頁上點這張專輯：折成一次返回——換回專輯那一層、反向翻一次，牆回到離開專輯時的佈局。
        const link = await revealSongLink(page, 'bravais', onlineSongId(main.topSongPrefix, 22), PROBE_ALBUM.name);
        await settle(page);
        await watchStage(page);
        await link.dispatchEvent('click');
        await expect.poll(() => stack(page)).toEqual(['Public Playlist', PROBE_ALBUM.name]);
        await expect.poll(() => layerKey(page)).toBe(album);
        await expect.poll(() => scopeCount(page)).toBe(PROBE_ALBUM.rawIndexes.length);
        await settle(page);
        expect(await stageWatch(page)).toEqual({ flips: 1, layers: [album] });
        const after = await wallContent(page);
        for (const [key, entry] of Object.entries(albumWall)) {
            if (key in after) expect(after[key], key).toBe(entry);
        }
    });

    test('the seam carries the artist info, and a local artist edits its entity from "More"', async ({ mount, page }) => {
        await mountProbe(mount, page, 'bravais');
        await openArtist(page, 'artist-main');
        await waitForArtist(page, main.albumCount);
        // 完整等級的歌手頁是海報（BravaisSeamPoster）：名字是縫的標題，定妝照墊底，簡介與統計是「關於藝術家」。
        await expect(stageRoot(page).locator('[data-bravais-seam="poster"] [data-bravais-poster]')).toHaveCount(1);
        await expect(stageRoot(page).locator('[data-bravais-seam-title]')).toHaveText(main.name);
        await expect(stageRoot(page).locator('[data-bravais-artist-bio]')).toHaveText(main.description);
        await expect(stageRoot(page).locator('[data-bravais-poster-portrait] img')).toHaveCount(1);
        // 統計只有一行（詳情的歌曲數 · 專輯數），是「關於藝術家」的附註；後設資料行不再重複它，也沒有「N 首熱門」。
        const stats = `${main.topSongIndexes.length} songs · ${main.albumCount} albums`;
        await expect(stageRoot(page).locator('[data-bravais-artist-stats]')).toHaveText(stats);
        await expect(stageRoot(page).locator('[data-bravais-poster] .bravais-poster-meta')).toHaveCount(0);
        await expect(stageRoot(page).locator('[data-bravais-poster]')).not.toContainText('top songs ·');
        // 線上歌手沒有實體可編輯：只有重新拉取（方案 C：海報的動作格放得下，它直接成一格，不在「⋯ 更多」裡）。
        const quick = stageRoot(page).locator('.bravais-seam-actions.is-quick');
        await expect(quick.locator('[data-bravais-seam-action="reload"]')).toBeVisible();
        await expect(stageRoot(page).locator('[data-bravais-seam-action="edit-entity"]')).toHaveCount(0);
        await back(page);
        await expect(artistLayer(page)).toHaveCount(0);

        await openArtist(page, 'local-artist');
        await waitForArtist(page, LOCAL_ALBUM_NAMES.length);
        await expect(stageRoot(page).locator('[data-bravais-seam-title]')).toHaveText(LOCAL_ARTIST_NAME);
        // 本地歌手：實體資訊直接成一格，沒有重新拉取。
        await expect(quick.locator('[data-bravais-seam-action="edit-entity"]')).toBeVisible();
        await expect(stageRoot(page).locator('[data-bravais-seam-action="reload"]')).toHaveCount(0);
        await quick.locator('[data-bravais-seam-action="edit-entity"]').dispatchEvent('click');
        await expect(page.getByRole('dialog')).toBeVisible();
    });
});

test.describe('[grid-only] song cards and panels', () => {
    test('a song card\'s play button plays with the playable top songs; its queue button enqueues through the port', async ({ mount, page }) => {
        await mountProbe(mount, page);
        await openArtist(page, 'artist-main');
        await waitForArtist(page, main.albumCount);
        const songId = onlineSongId(main.topSongPrefix, 22);

        await songCard(page, songId).getByTitle('Play', { exact: true }).dispatchEvent('click');
        await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
        expect(await lastCall(page, 'playSong')).toMatchObject({
            ids: [onlinePlaybackKey(PROBE_PROVIDER_A, songId)],
            queueIds: topKeys(main, true),
        });

        await songCard(page, songId).getByTitle('Add to Queue', { exact: true }).dispatchEvent('click');
        await expect.poll(() => calls(page, 'addSongToQueue')).toHaveLength(1);
        expect((await lastCall(page, 'addSongToQueue'))?.ids).toEqual([onlinePlaybackKey(PROBE_PROVIDER_A, songId)]);
    });

    test('editing a local artist opens the host entity dialog', async ({ mount, page }) => {
        await mountProbe(mount, page);
        await openArtist(page, 'local-artist');
        await waitForArtist(page, LOCAL_ALBUM_NAMES.length);

        expect(await page.evaluate(() => window.__libraryProbe!.openArtistPanel('cut-in'))).toBe(true);
        await expect.poll(async () => (await artist(page))?.panels.cutIn).toBe(true);
        await artistLayer(page).getByRole('button', { name: 'Artist Info' }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await expect.poll(async () => (await artist(page))?.panels.cutIn).toBe(false);
    });

    test('an online artist offers no entity editing', async ({ mount, page }) => {
        await mountProbe(mount, page);
        await openArtist(page, 'artist-main');
        await waitForArtist(page, main.albumCount);
        expect(await page.evaluate(() => window.__libraryProbe!.openArtistPanel('cut-in'))).toBe(true);
        await expect.poll(async () => (await artist(page))?.panels.cutIn).toBe(true);
        await expect(artistLayer(page).getByRole('button', { name: 'Artist Info' })).toHaveCount(0);
    });

    test('Escape clears the filter, then closes the album list, then the info panel, then leaves', async ({ mount, page }) => {
        await mountProbe(mount, page);
        await openArtist(page, 'artist-main');
        await waitForArtist(page, main.albumCount);
        expect(await setQuery(page, 'cedar')).toBe(true);
        await expect.poll(async () => (await artist(page))?.albumIds.length).toBe(artistAlbumIdsMatching(main, 'cedar').length);
        expect(await page.evaluate(() => window.__libraryProbe!.openArtistPanel('side'))).toBe(true);
        await expect.poll(async () => (await artist(page))?.panels.sidePanel).toBe(true);

        await pressOnPage(page, 'Escape');
        await expect.poll(() => getQuery(page)).toBe('');
        expect((await artist(page))!.panels.sidePanel).toBe(true);

        await pressOnPage(page, 'Escape');
        await expect.poll(async () => (await artist(page))?.panels.sidePanel).toBe(false);

        expect(await page.evaluate(() => window.__libraryProbe!.openArtistPanel('cut-in'))).toBe(true);
        await expect.poll(async () => (await artist(page))?.panels.cutIn).toBe(true);
        await pressOnPage(page, 'Escape');
        await expect.poll(async () => (await artist(page))?.panels.cutIn).toBe(false);
        expect(await stack(page)).toEqual([main.name]);

        await pressOnPage(page, 'Escape');
        await expect.poll(() => stack(page)).toEqual([]);
        await expect(artistLayer(page)).toHaveCount(0);
    });

});

// TUI 的歌手頁（P4.3）：只用不可列印鍵——Tab 切熱門歌曲 / 專輯兩欄，Enter 播放 / 開啟，Shift+Enter 入隊焦點歌曲，
// Ctrl+Enter 播放全部熱門歌曲，Ctrl+Shift+Enter 加入熱門歌曲；Esc：收起簡介 → 撤掉篩選 → 離開。
test.describe('[tui-only] artist page keys and header', () => {
    test('Shift+Enter queues the focused song, Ctrl+Enter plays every playable top song, Ctrl+Shift+Enter queues them quietly', async ({ mount, page }) => {
        await mountProbe(mount, page, 'tui');
        await openArtist(page, 'artist-main');
        await waitForArtist(page, main.albumCount);
        const playable = topKeys(main, true);
        await expect(tuiSongRow(page, topKeys(main)[0])).toHaveAttribute('aria-selected', 'true');

        await pressOnPage(page, 'ArrowDown');
        await expect(tuiSongRow(page, topKeys(main)[1])).toHaveAttribute('aria-selected', 'true');
        await pressOnPage(page, 'Shift+Enter');
        await expect.poll(() => calls(page, 'addSongToQueue')).toHaveLength(1);
        expect((await lastCall(page, 'addSongToQueue'))?.ids).toEqual([topKeys(main)[1]]);

        await pressOnPage(page, 'Control+Enter');
        await expect.poll(() => calls(page, 'playAll')).toHaveLength(1);
        expect((await lastCall(page, 'playAll'))?.ids).toEqual(playable);

        await page.evaluate(keys => window.__libraryProbe!.seedQueue(keys), playable.slice(0, 4));
        await clearLog(page);
        await pressOnPage(page, 'Control+Shift+Enter');
        await expect.poll(() => calls(page, 'addAllToQueue')).toHaveLength(1);
        expect(await lastCall(page, 'addAllToQueue')).toMatchObject({ ids: playable, suppressToast: true, accepted: playable.length - 4 });
        await expect.poll(async () => (await calls(page, 'toast')).map(call => call.text)).toEqual([
            `Added ${playable.length - 4} top songs to the play queue`,
        ]);
    });

    test('Tab moves to the albums, Enter opens the focused album, and going back restores the focus', async ({ mount, page }) => {
        await mountProbe(mount, page, 'tui');
        await openArtist(page, 'artist-main');
        await waitForArtist(page, main.albumCount);

        await pressOnPage(page, 'Tab');
        await expect(artistLayer(page).locator('[data-tui-pane="albums"]')).toHaveAttribute('aria-current', 'true');
        await pressOnPage(page, 'ArrowDown');
        await pressOnPage(page, 'ArrowDown');
        const albumId = `${main.albumPrefix}-2`;
        await expect(artistLayer(page).locator(`[data-library-entry="album:${albumId}"]`)).toHaveAttribute('aria-selected', 'true');
        await pressOnPage(page, 'Enter');
        await expect.poll(() => stack(page)).toEqual([main.name, artistAlbumName(2)]);
        expect(await topDescriptor(page)).toEqual({ source: 'online', providerId: PROBE_PROVIDER_A, type: 'album', id: albumId, name: artistAlbumName(2) });

        // 壓棧前寫回了會話：返回時 TUI 按條目鍵回到這張專輯，焦點仍在專輯欄。
        await back(page);
        await waitForArtist(page, main.albumCount);
        expect(await artistFocus(page)).toBe(`album:${albumId}`);
        await expect(artistLayer(page).locator(`[data-library-entry="album:${albumId}"]`)).toHaveAttribute('aria-selected', 'true');
        await expect(artistLayer(page).locator('[data-tui-pane="albums"]')).toHaveAttribute('aria-current', 'true');
    });

    // P4.4：與集合檢視同一組鍵。歌曲欄裡 Alt+Enter 開啟焦點歌曲的專輯；Alt+Shift+Enter 開啟它的第一個歌手——
    // 這裡每首都是本歌手的歌，開啟的就是當前這一層，宿主不再壓棧。
    test("Alt+Enter opens the focused song's album; Alt+Shift+Enter on this artist's own song stays put", async ({ mount, page }) => {
        await mountProbe(mount, page, 'tui');
        await openArtist(page, 'artist-main');
        await waitForArtist(page, main.albumCount);
        await pressOnPage(page, 'ArrowDown');
        await pressOnPage(page, 'ArrowDown');
        await expect(tuiSongRow(page, topKeys(main)[2])).toHaveAttribute('aria-selected', 'true');
        await expect(artistLayer(page).locator('footer')).toContainText('Alt+Enter album');

        await pressOnPage(page, 'Alt+Shift+Enter');
        await page.waitForTimeout(300);
        expect(await stack(page)).toEqual([main.name]);

        await pressOnPage(page, 'Alt+Enter');
        await expect.poll(() => stack(page)).toEqual([main.name, PROBE_ALBUM.name]);
        expect(await topDescriptor(page)).toMatchObject({ source: 'online', providerId: PROBE_PROVIDER_A, type: 'album', id: PROBE_ALBUM.id });
        await back(page);
        await waitForArtist(page, main.albumCount);
        await expect(tuiSongRow(page, topKeys(main)[2])).toHaveAttribute('aria-selected', 'true');
    });

    test('Escape collapses the biography, then clears the filter, then leaves', async ({ mount, page }) => {
        await mountProbe(mount, page, 'tui');
        await openArtist(page, 'artist-main');
        await waitForArtist(page, main.albumCount);
        await artistLayer(page).locator('[data-tui-bio-toggle]').click();
        await expect(artistLayer(page).locator('[data-tui-bio]')).toHaveAttribute('data-tui-bio', 'expanded');
        expect(await setQuery(page, 'cedar')).toBe(true);
        await expect.poll(async () => (await artist(page))?.albumIds).toEqual(artistAlbumIdsMatching(main, 'cedar'));

        await pressOnPage(page, 'Escape');
        await expect(artistLayer(page).locator('[data-tui-bio]')).toHaveAttribute('data-tui-bio', 'collapsed');
        expect(await getQuery(page)).toBe('cedar');
        await pressOnPage(page, 'Escape');
        await expect.poll(() => getQuery(page)).toBe('');
        expect(await stack(page)).toEqual([main.name]);
        await pressOnPage(page, 'Escape');
        await expect.poll(() => stack(page)).toEqual([]);
        await expect(artistLayer(page)).toHaveCount(0);
    });

    test('the header offers editing only for a local artist, above the TUI', async ({ mount, page }) => {
        await mountProbe(mount, page, 'tui');
        await openArtist(page, 'artist-main');
        await waitForArtist(page, main.albumCount);
        await expect(artistLayer(page).locator('[data-tui-action="edit-entity"]')).toHaveCount(0);
        await expect(artistLayer(page).locator('[data-tui-action="reload"]')).toBeEnabled();
        await back(page);
        await expect(artistLayer(page)).toHaveCount(0);

        await openArtist(page, 'local-artist');
        await waitForArtist(page, LOCAL_ALBUM_NAMES.length);
        await expect(artistLayer(page).locator('[data-tui-action="reload"]')).toHaveCount(0);
        await artistLayer(page).locator('[data-tui-action="edit-entity"]').click();
        await expect(page.getByRole('dialog')).toBeVisible();
    });
});

// 換 suite：歌手資源由宿主持有，兩套訂閱同一個；篩選詞與焦點在瀏覽會話裡，所以換過去都還在，而且不發任何新請求。
test.describe('[switch] artist page between suites', () => {
    test('the grid exits when switching just as a filtered album action enters', async ({ mount, page }) => {
        await mountProbe(mount, page);
        await openArtist(page, 'artist-main');
        await waitForArtist(page, main.albumCount);
        // 通過真實切換預熱 lazy surface：再次切到 TUI 時無需等待首次 Suspense 揭示，兩個層會短暫重疊。
        await setSuite(page, 'tui');
        await waitForSuite(page, 'tui');
        await setSuite(page, 'grid');
        await waitForSuite(page, 'grid');
        expect(await setQuery(page, 'track')).toBe(true);
        await expect(artistLayer(page).getByTestId('grid-list-search-button')).toHaveCount(0);

        // 在按鈕剛掛到 DOM 的提交中切換：不要等它的入場動畫落定，覆蓋篩選/分頁晚一幀提交的真即時序。
        const overlaps = await page.evaluate(() => new Promise<boolean>(resolve => {
            let switched = false;
            const observer = new MutationObserver(() => {
                if (!switched && document.querySelector('[data-library-renderer="grid"] [data-testid="grid-list-search-button"]')) {
                    switched = true;
                    window.__libraryProbe!.setSuite('tui');
                }
                if (document.querySelector('[data-library-surface="artist"][data-library-renderer="tui"]')) {
                    observer.disconnect();
                    resolve(Boolean(document.querySelector('[data-library-surface="artist"][data-library-renderer="grid"]')));
                }
            });
            observer.observe(document.body, { childList: true, subtree: true });
            window.__libraryProbe!.setQuery('cedar');
        }));
        expect(overlaps).toBe(true);
        await waitForSuite(page, 'tui');
        await expect(page.locator('[data-library-surface="artist"][data-library-renderer="tui"]')).toHaveCount(1);
        await expect(page.locator('[data-library-surface="artist"][data-library-renderer="grid"]')).toHaveCount(0);
        expect((await artist(page))!.query).toBe('cedar');
    });

    // P4.5：在 TUI 裡點了返回（完成），網格那份歌手頁佈局記錄也一起忘掉——下次在網格里開啟從頭開始。
    test('the TUI back button also drops the grid artist layout record', async ({ mount, page }) => {
        const record = () => page.evaluate(key => sessionStorage.getItem(`folia_artist_grid_state:v2:${key}`), mainSessionKey);
        await mountProbe(mount, page);
        await openArtist(page, 'artist-main');
        await waitForArtist(page, main.albumCount);
        await playFocusedTopSong(page, 'grid');
        await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
        await expect.poll(record).not.toBeNull();

        await setSuite(page, 'tui');
        await waitForSuite(page, 'tui');
        await artistLayer(page).locator('[data-tui-back]').click();
        await expect(artistLayer(page)).toHaveCount(0);
        expect(await record()).toBeNull();
        expect(await page.evaluate(key => window.__libraryProbe!.browseSession(key), mainSessionKey)).toBeNull();
    });

    test('a filter and a focused song in the grid survive the switch to the TUI, with no new requests', async ({ mount, page }) => {
        await mountProbe(mount, page);
        await openArtist(page, 'artist-main');
        await waitForArtist(page, main.albumCount);
        expect(await setQuery(page, 'cedar')).toBe(true);
        const filtered = artistAlbumIdsMatching(main, 'cedar');
        await expect.poll(async () => (await artist(page))?.albumIds).toEqual(filtered);
        await playFocusedTopSong(page, 'grid');
        await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
        const focusedSong = (await lastCall(page, 'playSong'))!.ids[0];
        expect(await artistFocus(page)).toBe(`song:${focusedSong}`);

        // 開發版浮層在歌手頁上也出現（P4.3），切換走它的按鈕（與探針的 setSuite 同一條路徑：先沖刷會話）。
        await clearLog(page);
        const devSwitch = page.getByTestId('dev-library-renderer-switch');
        await expect(devSwitch).toHaveAttribute('data-placement', 'artist');
        await devSwitch.locator('[data-suite="tui"]').click();
        await waitForSuite(page, 'tui');
        await waitForArtist(page, filtered.length);
        expect((await artist(page))!.query).toBe('cedar');
        await expect(tuiSongRow(page, focusedSong)).toHaveAttribute('aria-selected', 'true');
        await expect(artistLayer(page).locator('[data-tui-filter]')).toContainText('cedar');
        expect(await allRequests(page)).toEqual([]);
    });

    test('a focused album and a filter in the TUI survive the switch to the grid, with no new requests', async ({ mount, page }) => {
        await mountProbe(mount, page, 'tui');
        await openArtist(page, 'artist-main');
        await waitForArtist(page, main.albumCount);
        expect(await setQuery(page, 'cedar')).toBe(true);
        const filtered = artistAlbumIdsMatching(main, 'cedar');
        await expect.poll(async () => (await artist(page))?.albumIds).toEqual(filtered);
        await pressOnPage(page, 'Tab');
        await pressOnPage(page, 'ArrowDown');
        await expect(artistLayer(page).locator(`[data-library-entry="album:${filtered[1]}"]`)).toHaveAttribute('aria-selected', 'true');

        await clearLog(page);
        await setSuite(page, 'grid');
        await waitForSuite(page, 'grid');
        await waitForArtist(page, filtered.length);
        expect((await artist(page))!.query).toBe('cedar');
        expect(await getQuery(page)).toBe('cedar');
        // 切換時 TUI 把焦點寫回會話，網格掛載時按條目鍵恢復到那張專輯卡。
        expect(await artistFocus(page)).toBe(`album:${filtered[1]}`);
        await expect.poll(() => page.evaluate(() => window.__libraryProbe!.artistGridFocus())).toBe(`album:${filtered[1]}`);
        expect(await allRequests(page)).toEqual([]);
    });

    // B8：換到 bravais 時同樣不重新請求；過濾生效的歌手牆是有限拼貼，鍵盤焦點落在會話記著的那首歌上。
    test('a filter and a focused song in the grid survive the switch to bravais, with no new requests', async ({ mount, page }) => {
        await mountProbe(mount, page);
        await openArtist(page, 'artist-main');
        await waitForArtist(page, main.albumCount);
        expect(await setQuery(page, 'cedar')).toBe(true);
        const filtered = artistAlbumIdsMatching(main, 'cedar');
        await expect.poll(async () => (await artist(page))?.albumIds).toEqual(filtered);
        await playFocusedTopSong(page, 'grid');
        await expect.poll(() => calls(page, 'playSong')).toHaveLength(1);
        const focusedSong = (await lastCall(page, 'playSong'))!.ids[0];

        await clearLog(page);
        await setSuite(page, 'bravais');
        await waitForSuite(page, 'bravais');
        await waitForArtist(page, filtered.length);
        expect((await artist(page))!.query).toBe('cedar');
        expect(await getQuery(page)).toBe('cedar');
        await expect(artistLayer(page)).toHaveAttribute('data-bravais-mode', 'finite');
        await expect(page.locator('.bravais-tile[data-bravais-focused]')).toHaveAttribute('data-library-entry', `song:${focusedSong}`);
        expect(await artistFocus(page)).toBe(`song:${focusedSong}`);
        expect(await allRequests(page)).toEqual([]);
    });
});
