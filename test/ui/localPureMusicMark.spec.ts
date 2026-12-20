import { expect, test, type Page } from '@playwright/test';
import { installBaseState, localImportFixture, mockKugouApi, openApp, relayTarget } from './helpers/appFixtures';
import { waitForAppMounted } from '../helpers/appState';

// test/ui/localPureMusicMark.spec.ts
// 本地歌曲的「標記為純音樂」在真實應用裡的三條入口與它的後果：
// - 播放頁右側面板 → 本地頁籤 → 線上匹配（LyricMatchModal）裡的開關：關窗、不重新播放、當前歌詞就地清空，
//   本地頁籤「歌詞」一行的來源讀作「純音樂」，再開啟視窗按鈕變成「取消純音樂標記」；在同一個窗口裡選中並儲存一個
//   酷狗判定為純音樂（沒有歌詞行）的候選，也按純音樂標記儲存；
// - 資料庫網格聚焦卡上的鉛筆（LocalSongMetadataMatchDialog）：同一個開關，徽標「純音樂」，取消後本地歌詞就地回來；
// - 命令面板的 playback-toggle-pure-music：只在當前是本地歌曲時出現，執行一次標記、再執行一次取消。
// 標記要落進 IndexedDB 的歌曲記錄（過載後仍在），並且被標記的歌重新播放時不再自動搜尋歌詞——用「線上歌詞優先」
// 的設定做對照：沒標記時播放會發出酷狗的匿名搜尋（經歌詞代理），標記後同樣的播放一個都沒有，取消標記後又恢復。
// 資料是匯入的本地曲庫（一首「Test Artist - Midnight Train」，帶一份本地 .lrc）。介面語言是 en。

test.use({ screenshot: 'only-on-failure' });

const SONG_FILE = 'Test Artist - Midnight Train.mp3';
// 酷狗不登入時搜歌走它的匿名搜尋（kugouRequests.ts），網頁版經歌詞代理去問這個主機。
const KUGOU_SEARCH_HOST = 'complexsearch.kugou.com';
const LOCAL_LYRIC_LINE = 'Leaves the station';
const MARKED_TOAST = 'Marked as instrumental; lyrics will no longer be matched automatically';
const UNMARKED_TOAST = 'Instrumental mark removed; lyrics will be matched automatically next time it plays';

type AppModuleWindow = Window & { __appModule: (path: string) => Promise<Record<string, any>> };

/**
 * 匯入韌體曲庫並停在網格首頁。onlineFirst 開啟「線上歌詞優先」（並關掉跨平臺最佳歌詞，讓自動匹配只走酷狗
 * 的 mock）：只有這樣，帶本地 .lrc 的這首歌在播放時才會去自動匹配，「不再自動匹配」才有對照可看。
 */
const boot = async (page: Page, { onlineFirst = false } = {}) => {
    await installBaseState(page, { kugouMode: 'guest', localImportFixture });
    // 排在 installBaseState 之後：它的種子指令碼會先 localStorage.clear()。
    await page.addInitScript((online) => {
        localStorage.setItem('playback_entry_view', 'player');
        localStorage.setItem('playback_entry_view_chosen', 'true');
        // 韌體的資料夾控制程式碼是普通物件，存不進 IndexedDB（DataCloneError）：過載後這個資料夾讀作找不到，啟動流程
        // 末尾會彈「重新選擇本地資料夾」（localFolderAccessCheck.ts）擋住頁面。真實的控制程式碼存得下，這裡當作已檢查過。
        localStorage.setItem('folia_local_folder_access_checked', 'true');
        if (online) {
            localStorage.setItem('local_lyrics_priority', 'online');
            localStorage.setItem('auto_use_best_lyric', 'false');
        }
        // 與其他 spec 一樣按裸路徑取應用模組（拿到的是應用正在用的同一份 store）。
        (window as unknown as AppModuleWindow).__appModule = (path: string) => import(/* @vite-ignore */ path);
    }, onlineFirst);
    await mockKugouApi(page);
    await openApp(page);
    await page.getByRole('button', { name: 'Folder' }).last().click();
    await page.getByRole('button', { name: 'Import Folder' }).last().click();
    await expect(page.getByText('All Songs').first()).toBeVisible();
};

/** 記下歌詞自動匹配發出的酷狗搜尋（經歌詞代理的匿名搜尋，mock 應答）與對應的日誌。 */
const trackLyricSearches = (page: Page) => {
    const searches: string[] = [];
    page.on('request', (request) => {
        if (relayTarget(request.url())?.hostname === KUGOU_SEARCH_HOST) searches.push(request.url());
    });
    page.on('console', (message) => {
        if (message.text().startsWith('[LocalMusic] Searching lyrics for')) searches.push(message.text());
    });
    return searches;
};

const playbackSnapshot = (page: Page) => page.evaluate(async () => {
    const load = (window as unknown as AppModuleWindow).__appModule;
    const [{ usePlaybackStore }, { useAppViewStore }] = await Promise.all([
        load('/src/stores/usePlaybackStore.ts'),
        load('/src/stores/useAppViewStore.ts'),
    ]);
    const state = usePlaybackStore.getState();
    return {
        song: (state.currentSong?.name ?? null) as string | null,
        isPureMusic: Boolean(state.currentSong?.isPureMusic),
        lines: (state.lyrics?.lines.map((line: { fullText: string }) => line.fullText) ?? null) as string[] | null,
        lyricSource: (state.activeLocalLyricsSource ?? null) as string | null,
        // 重新播放會鑄一個新的 blob URL 換進 <audio>：它不變就是沒有重新播放。
        audioSrc: [...document.querySelectorAll('audio')].map(node => node.getAttribute('src')).filter(Boolean).join(' '),
        view: useAppViewStore.getState().view as string,
    };
});

/** IndexedDB 裡這首歌的記錄（經應用自己的 db 模組讀）。 */
const storedSong = (page: Page) => page.evaluate(async (fileName) => {
    const { getLocalSongs } = await (window as unknown as AppModuleWindow).__appModule('/src/services/db.ts');
    const song = (await getLocalSongs()).find((item: { fileName: string }) => item.fileName === fileName);
    return song ? {
        markedPureMusic: Boolean(song.markedPureMusic),
        matchedIsPureMusic: Boolean(song.matchedIsPureMusic),
        lyricsSource: (song.lyricsSource ?? null) as string | null,
    } : null;
}, SONG_FILE);

/** 開啟「全部歌曲」，用網格卡片上的播放鍵開始播放，進入播放頁，當前歌詞是本地 .lrc。 */
const playFromGrid = async (page: Page) => {
    await page.getByRole('heading', { name: 'All Songs' }).first().click();
    await expect(page.getByText('Midnight Train').first()).toBeVisible();
    await page.locator('[data-library-renderer="grid"] [data-grid-card-play="play"]').first().dispatchEvent('click');
    await expect.poll(async () => (await playbackSnapshot(page)).song).toBe('Midnight Train');
    await expect.poll(async () => (await playbackSnapshot(page)).view).toBe('player');
    await expectLocalLyricsShown(page);
};

/**
 * 當前歌詞以播放 store 為準：螢幕上的字幕層只在音訊真的在走時才重算當前行，假音訊放不出聲，
 * 它畫不畫本地 .lrc 取決於時序（實測時有時無），就地換歌詞後（setCurrentLineIndex(-1)）更是一直空著，
 * 拿它判斷「歌詞在 / 歌詞回來了」不可靠。清空時仍順帶確認螢幕上沒有那一行。
 */
const expectLocalLyricsShown = async (page: Page) => {
    await expect.poll(async () => {
        const state = await playbackSnapshot(page);
        return { lines: state.lines, lyricSource: state.lyricSource, isPureMusic: state.isPureMusic };
    }).toEqual({ lines: ['Midnight Train', LOCAL_LYRIC_LINE], lyricSource: 'local', isPureMusic: false });
};

const expectLyricsCleared = async (page: Page) => {
    await expect.poll(async () => {
        const state = await playbackSnapshot(page);
        return { lines: state.lines, lyricSource: state.lyricSource, isPureMusic: state.isPureMusic };
    }).toEqual({ lines: null, lyricSource: 'online', isPureMusic: true });
    await expect(page.getByText(LOCAL_LYRIC_LINE, { exact: true })).toHaveCount(0);
};

const panel = (page: Page) => page.getByTestId('unified-panel-surface');

/**
 * 本地頁籤「歌詞」一行寫的來源：這首歌只有一份本地 .lrc，沒有可選的幾種來源，這一行只寫正在用的歌詞從哪來
 * （「歌詞檔案」或者「純音樂」），不出分段選擇。
 */
const expectLyricOrigin = async (page: Page, origin: 'Lyric file' | 'Instrumental') => {
    const row = panel(page).getByRole('group', { name: 'Lyrics', exact: true });
    await expect(row.getByText(origin, { exact: true })).toBeVisible();
    await expect(row.getByRole('button')).toHaveCount(0);
};

/** 用面板開關開啟播放頁右側面板，切到本地頁籤。 */
const openLocalTab = async (page: Page) => {
    if (await panel(page).count() === 0) await page.getByTestId('panel-toggle').click();
    await expect(panel(page)).toBeVisible();
    await panel(page).locator('[data-ponder-panel-tab-button="local"]').click();
    await expect(panel(page).getByRole('button', { name: 'Match lyrics' })).toBeVisible();
};

const lyricMatchModal = (page: Page) => page.locator('[data-folia-keyboard-window]')
    .filter({ has: page.getByRole('heading', { name: 'Match Data', exact: true }) });

const metadataDialog = (page: Page) => page.getByRole('dialog')
    .filter({ has: page.getByRole('heading', { name: 'Match metadata', exact: true }) });

/** 網格「全部歌曲」裡聚焦卡上的鉛筆（歌名懸停時出現），開啟 LocalSongMetadataMatchDialog。 */
const openMetadataDialog = async (page: Page) => {
    await expect(page.getByText('Midnight Train').first()).toBeVisible();
    await page.locator('[data-library-renderer="grid"] [data-ponder="local-metadata-match"]').click();
    await expect(metadataDialog(page)).toBeVisible();
};

const palette = (page: Page) => page.getByTestId('command-palette-panel');
const paletteRow = (page: Page) => palette(page).getByText('Mark or unmark as instrumental', { exact: true });

const searchPalette = async (page: Page, query: string) => {
    await expect.poll(async () => {
        await page.keyboard.press('ControlOrMeta+k');
        return palette(page).count();
    }).toBeGreaterThan(0);
    await palette(page).getByRole('combobox').fill(query);
};

const runPaletteToggle = async (page: Page) => {
    await searchPalette(page, '纯音乐');
    await expect(paletteRow(page).first()).toBeVisible();
    await paletteRow(page).first().click();
    await expect(palette(page)).toHaveCount(0);
};

/**
 * 回到網格，用篩選框的 --play 重新播放這首（它已是當前歌曲，卡片上的播放鍵只會暫停 / 繼續）。
 * 返回時自動匹配那一段已經跑完：播放先換一次 currentSong，匹配流程收尾時再換一次。
 */
const replayFromGrid = async (page: Page) => {
    const before = (await playbackSnapshot(page)).audioSrc;
    await page.goBack();
    await expect(page.locator('[data-library-renderer="grid"]')).toHaveCount(1);
    await expect(page.getByText('Midnight Train').first()).toBeVisible();
    const filterBox = page.getByTestId('command-palette-filter');
    await expect.poll(async () => {
        await page.keyboard.press('m');
        return filterBox.count();
    }).toBeGreaterThan(0);
    await page.evaluate(async () => {
        const { usePlaybackStore } = await (window as unknown as AppModuleWindow).__appModule('/src/stores/usePlaybackStore.ts');
        const w = window as unknown as { __songUpdates: number; __stopSongUpdates?: () => void };
        w.__stopSongUpdates?.();
        w.__songUpdates = 0;
        w.__stopSongUpdates = usePlaybackStore.subscribe((state: { currentSong: unknown }, previous: { currentSong: unknown }) => {
            if (state.currentSong !== previous.currentSong) w.__songUpdates += 1;
        });
    });
    await filterBox.getByRole('combobox').fill('midnight --play');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await playbackSnapshot(page)).audioSrc).not.toBe(before);
    await expect.poll(() => page.evaluate(() => (window as unknown as { __songUpdates: number }).__songUpdates)).toBeGreaterThanOrEqual(2);
    expect((await playbackSnapshot(page)).song).toBe('Midnight Train');
};

test('the player lyric match window marks the playing song as instrumental in place and unmarks it again', async ({ page }) => {
    await boot(page);
    await playFromGrid(page);
    await openLocalTab(page);
    await expectLyricOrigin(page, 'Lyric file');
    const playing = await playbackSnapshot(page);

    await panel(page).getByRole('button', { name: 'Match lyrics' }).click();
    await expect(lyricMatchModal(page)).toBeVisible();
    const markButton = lyricMatchModal(page).getByRole('button', { name: 'Mark as instrumental', exact: true });
    await expect(markButton).toHaveAttribute('aria-pressed', 'false');
    await markButton.click();

    // 關窗，不重新播放（同一首、同一個音訊 URL、還在播放頁），當前歌詞就地清空。
    await expect(lyricMatchModal(page)).toHaveCount(0);
    await expect(page.getByText(MARKED_TOAST)).toBeVisible();
    await expectLyricsCleared(page);
    const marked = await playbackSnapshot(page);
    expect({ song: marked.song, audioSrc: marked.audioSrc, view: marked.view })
        .toEqual({ song: playing.song, audioSrc: playing.audioSrc, view: 'player' });
    expect(await storedSong(page)).toEqual({ markedPureMusic: true, matchedIsPureMusic: true, lyricsSource: 'online' });

    // 本地頁籤：歌詞來源讀作「純音樂」。
    await openLocalTab(page);
    await expectLyricOrigin(page, 'Instrumental');

    // 再開啟視窗：按鈕變成取消，歌詞來源標籤讀作「純音樂」。
    await panel(page).getByRole('button', { name: 'Match lyrics' }).click();
    await expect(lyricMatchModal(page)).toBeVisible();
    const unmarkButton = lyricMatchModal(page).getByRole('button', { name: 'Unmark instrumental', exact: true });
    await expect(unmarkButton).toHaveAttribute('aria-pressed', 'true');
    await expect(lyricMatchModal(page).getByText('Instrumental', { exact: true })).toBeVisible();
    await unmarkButton.click();

    await expect(lyricMatchModal(page)).toHaveCount(0);
    await expect(page.getByText(UNMARKED_TOAST)).toBeVisible();
    await expectLocalLyricsShown(page);
    expect((await playbackSnapshot(page)).audioSrc).toBe(playing.audioSrc);
    expect(await storedSong(page)).toEqual({ markedPureMusic: false, matchedIsPureMusic: false, lyricsSource: null });
    await openLocalTab(page);
    await expectLyricOrigin(page, 'Lyric file');
});

test('a marked song is not auto-matched when replayed, and the mark survives a reload', async ({ page }) => {
    await boot(page, { onlineFirst: true });
    const searches = trackLyricSearches(page);

    // 對照：沒標記時，線上優先下播放會自動搜尋歌詞（mock 沒有結果，本地 .lrc 照常顯示）。
    await playFromGrid(page);
    await expect.poll(() => searches.length).toBeGreaterThan(0);

    // 用命令面板標記：匹配視窗一開啟就會自己搜一次，那次搜尋會和下面要數的混在一起。
    await runPaletteToggle(page);
    await expectLyricsCleared(page);

    // 重新播放：匹配流程跑完了，一次搜尋都沒有，歌詞仍是空的，本地頁籤仍讀作「純音樂」。
    searches.length = 0;
    await replayFromGrid(page);
    await page.waitForTimeout(1000);
    expect(searches).toEqual([]);
    await expectLyricsCleared(page);
    await openLocalTab(page);
    await expectLyricOrigin(page, 'Instrumental');

    // 過載：記錄還在 IndexedDB 裡，資料庫裡的匹配視窗照樣認出它。
    await page.reload();
    await waitForAppMounted(page);
    expect(await storedSong(page)).toEqual({ markedPureMusic: true, matchedIsPureMusic: true, lyricsSource: 'online' });
    await page.getByRole('button', { name: 'Folder' }).last().click();
    await page.getByRole('heading', { name: 'All Songs' }).first().click();
    await openMetadataDialog(page);
    await expect(metadataDialog(page).getByText('Instrumental', { exact: true })).toBeVisible();
    await expect(metadataDialog(page).getByRole('button', { name: 'Unmark instrumental', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('the library match dialog toggles the mark and the playing song follows in place', async ({ page }) => {
    await boot(page);
    await playFromGrid(page);
    const playing = await playbackSnapshot(page);
    await page.goBack();
    await expect(page.locator('[data-library-renderer="grid"]')).toHaveCount(1);

    await openMetadataDialog(page);
    await expect(metadataDialog(page).getByText('Instrumental', { exact: true })).toHaveCount(0);
    const markButton = metadataDialog(page).getByRole('button', { name: 'Mark as instrumental', exact: true });
    await expect(markButton).toHaveAttribute('aria-pressed', 'false');
    await markButton.click();
    await expect(metadataDialog(page)).toHaveCount(0);
    await expect.poll(() => storedSong(page)).toEqual({ markedPureMusic: true, matchedIsPureMusic: true, lyricsSource: 'online' });
    await expect.poll(async () => {
        const state = await playbackSnapshot(page);
        return { song: state.song, lines: state.lines, lyricSource: state.lyricSource, audioSrc: state.audioSrc };
    }).toEqual({ song: 'Midnight Train', lines: null, lyricSource: 'online', audioSrc: playing.audioSrc });

    await openMetadataDialog(page);
    await expect(metadataDialog(page).getByText('Instrumental', { exact: true })).toBeVisible();
    const unmarkButton = metadataDialog(page).getByRole('button', { name: 'Unmark instrumental', exact: true });
    await expect(unmarkButton).toHaveAttribute('aria-pressed', 'true');
    await unmarkButton.click();
    await expect(metadataDialog(page)).toHaveCount(0);
    await expect.poll(() => storedSong(page)).toEqual({ markedPureMusic: false, matchedIsPureMusic: false, lyricsSource: null });

    // 本地歌詞就地回來：同一首、沒有重新播放；回到播放頁，本地頁籤不再讀作「純音樂」。
    await expect.poll(async () => {
        const state = await playbackSnapshot(page);
        return { song: state.song, lines: state.lines, lyricSource: state.lyricSource, audioSrc: state.audioSrc };
    }).toEqual({ song: 'Midnight Train', lines: ['Midnight Train', LOCAL_LYRIC_LINE], lyricSource: 'local', audioSrc: playing.audioSrc });
    await page.goForward();
    await expect.poll(async () => (await playbackSnapshot(page)).view).toBe('player');
    await openLocalTab(page);
    await expectLyricOrigin(page, 'Lyric file');
});

test('the command palette toggles the mark for the current local song only', async ({ page }) => {
    await boot(page, { onlineFirst: true });
    const searches = trackLyricSearches(page);

    // 沒有本地歌曲在放時，命令不出現。
    await searchPalette(page, '纯音乐');
    await page.waitForTimeout(400);
    await expect(paletteRow(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(palette(page)).toHaveCount(0);

    await playFromGrid(page);
    await expect.poll(() => searches.length).toBeGreaterThan(0);
    const playing = await playbackSnapshot(page);

    await runPaletteToggle(page);
    await expect(page.getByText(MARKED_TOAST)).toBeVisible();
    await expectLyricsCleared(page);
    expect((await playbackSnapshot(page)).audioSrc).toBe(playing.audioSrc);
    expect(await storedSong(page)).toEqual({ markedPureMusic: true, matchedIsPureMusic: true, lyricsSource: 'online' });

    await runPaletteToggle(page);
    await expect(page.getByText(UNMARKED_TOAST)).toBeVisible();
    await expectLocalLyricsShown(page);
    expect((await playbackSnapshot(page)).audioSrc).toBe(playing.audioSrc);
    expect(await storedSong(page)).toEqual({ markedPureMusic: false, matchedIsPureMusic: false, lyricsSource: null });

    // 取消標記後自動匹配恢復：再播一次又會去搜索。
    searches.length = 0;
    await replayFromGrid(page);
    await expect.poll(() => searches.length).toBeGreaterThan(0);
});

test('saving a provider result that is pure music in the player window marks the song too', async ({ page }) => {
    await boot(page);
    // 搜尋給出一首酷狗標成純音樂的候選（歌詞只有提示語）；以前選它儲存，歌詞上什麼都不記。
    await page.route(url => relayTarget(url.href)?.hostname === KUGOU_SEARCH_HOST, route => route.fulfill({
        json: {
            status: 1,
            error_code: 0,
            data: {
                total: 1,
                lists: [{
                    FileHash: 'FIXTUREPUREMUSIC',
                    SongName: 'Midnight Train',
                    SingerName: 'Test Artist',
                    AlbumID: '2',
                    AlbumName: 'Night Instrumentals',
                    Duration: 126,
                }],
            },
        },
    }));
    await page.route('**/__mock_kugou__/search/lyric?*', route => route.fulfill({
        json: { status: 200, candidates: [{ id: '424242', accesskey: 'fixture-access-key' }] },
    }));
    await page.route('**/__mock_kugou__/lyric?*', route => route.fulfill({
        json: { status: 200, decodeContent: '[00:00.00]纯音乐，请欣赏' },
    }));
    await playFromGrid(page);

    await openLocalTab(page);
    await panel(page).getByRole('button', { name: 'Match lyrics' }).click();
    await expect(lyricMatchModal(page)).toBeVisible();
    // 網頁版沒有網易雲之後，視窗預設停在 AMLLDB；切到酷狗再挑候選。
    await lyricMatchModal(page).getByRole('button', { name: 'Kugou Music', exact: true }).click();
    await lyricMatchModal(page).getByText('Test Artist · Night Instrumentals', { exact: true }).click();
    await lyricMatchModal(page).getByRole('button', { name: 'Save', exact: true }).click();

    await expect(lyricMatchModal(page)).toHaveCount(0);
    await expect.poll(() => storedSong(page)).toEqual({ markedPureMusic: true, matchedIsPureMusic: true, lyricsSource: 'online' });
    await expectLyricsCleared(page);
    expect((await playbackSnapshot(page)).song).toBe('Midnight Train');
    await openLocalTab(page);
    await expectLyricOrigin(page, 'Instrumental');
});
