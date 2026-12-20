import { expect, test, type Page } from '@playwright/test';
import { installBaseState, mockKugouApi, openApp } from './helpers/appFixtures';
import { APP_VERSION, GUIDE_VERSION_STORAGE_KEY, readExactEnglishReleaseIntro } from '../helpers/appState';

// test/ui/startupOnboarding.spec.ts
// 首啟引導的兩頁提問（2026-10-10）：第 1 頁選資料庫介面（只有 Grid / Bravais，測試建置裡可用的 TUI 不出現），
// 第 2 頁是原來的「播放後進入的檢視」。覆蓋：前進 / 後退不丟選擇、點下即寫進現有儲存（`library_suite` 與
// `playback_entry_view`）、關閉後記為已回答（關掉時把生效的介面記成選擇）；新安裝由啟動順序自動彈出。
// 「資料庫介面」那一頁每個安裝都問一次（自己的標記 `library_suite_prompt_seen`，不看版本——發版說明的版本號每版都變）：
// 回答過舊版單頁提問、這一版的啟動順序也走完了的安裝，同樣會被問一次，只有這一頁。基礎狀態把它種成問過，用例按需去掉。

/** 與 useStartupExperienceGate 的 LAST_SEEN_RELEASE_NOTES_VERSION_STORAGE_KEY 一致。 */
const RELEASE_NOTES_SEEN_KEY = 'folia_last_seen_guide_version';

const prompt = (page: Page) => page.getByTestId('playback-entry-view-prompt');
const suiteCard = (page: Page, id: string) => prompt(page).locator(`[data-onboarding-library-suite="${id}"]`);
const entryCard = (page: Page, id: string) => prompt(page).locator(`[data-playback-entry-view="${id}"]`);
const storageOf = (page: Page, key: string) => page.evaluate(storageKey => localStorage.getItem(storageKey), key);

const requestPrompt = (page: Page) => page.evaluate(async () => {
    const modulePath = '/src/stores/usePlaybackEntryViewStore.ts';
    const { requestPlaybackEntryViewPrompt } = await import(/* @vite-ignore */ modulePath);
    return requestPlaybackEntryViewPrompt({ withLibrarySuite: true }) as boolean;
});

/** 這個建置會不會自動跑啟動順序（只有當前版本有獨立的釋出說明時才跑）。 */
const runsStartupSequence = (page: Page) => page.evaluate(async (appVersion) => {
    const modulePath = '/src/components/modal/newFeaturesRelease.ts';
    const { getReleaseNotes } = await import(/* @vite-ignore */ modulePath);
    return Boolean(getReleaseNotes(appVersion));
}, APP_VERSION);

/** 起應用；`seed` 在基礎狀態之後再改 localStorage（基礎狀態把思索引導記成當前版本已看過，啟動順序因此不動）。 */
const boot = async (page: Page, seed?: (keys: { guideKey: string; releaseKey: string; appVersion: string }) => void) => {
    await installBaseState(page, { kugouMode: 'guest' });
    if (seed) {
        await page.addInitScript(seed, { guideKey: GUIDE_VERSION_STORAGE_KEY, releaseKey: RELEASE_NOTES_SEEN_KEY, appVersion: APP_VERSION, readExactEnglishReleaseIntro });
    }
    await mockKugouApi(page);
    await openApp(page);
};

test('the two-page prompt moves back and forth and writes each pick as it is made', async ({ page }) => {
    // 基礎狀態裡這一版的啟動順序已經走完；只去掉「問過介面」的標記，提問照樣彈出（不看版本），兩頁都在（播放檢視也沒答過）。
    await boot(page, () => localStorage.removeItem('library_suite_prompt_seen'));

    // 第 1 頁：資料庫介面，只有 Grid 與 Bravais；測試建置的初始選擇釘在 grid，所以 Grid 是選中的。
    await expect(prompt(page)).toHaveAttribute('data-onboarding-page', 'library-suite');
    await expect(prompt(page).locator('[data-onboarding-step]')).toHaveAttribute('data-onboarding-step', '1');
    await expect(prompt(page).locator('[data-onboarding-library-suite]')).toHaveCount(2);
    await expect(suiteCard(page, 'tui')).toHaveCount(0);
    await expect(suiteCard(page, 'grid')).toHaveAttribute('aria-pressed', 'true');
    await expect(suiteCard(page, 'grid')).toContainText('Grid');
    await expect(suiteCard(page, 'grid')).toContainText('Classic');
    await expect(suiteCard(page, 'bravais')).toContainText('Infinite');
    await expect(page.getByTestId('playback-entry-view-prompt-back')).toHaveCount(0);

    await suiteCard(page, 'bravais').click();
    await expect(suiteCard(page, 'bravais')).toHaveAttribute('aria-pressed', 'true');
    await expect(suiteCard(page, 'grid')).toHaveAttribute('aria-pressed', 'false');
    expect(await storageOf(page, 'library_suite')).toBe('bravais');
    await expect(page.locator('[data-library-stage="bravais"]')).toBeAttached();

    // 第 2 頁：播放後進入的檢視。
    await page.getByTestId('playback-entry-view-prompt-next').click();
    await expect(prompt(page)).toHaveAttribute('data-onboarding-page', 'playback-entry-view');
    await expect(prompt(page).locator('[data-onboarding-step]')).toHaveAttribute('data-onboarding-step', '2');
    await expect(prompt(page).locator('[data-playback-entry-view]')).toHaveCount(3);
    await expect(entryCard(page, 'player')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('playback-entry-view-prompt-next')).toHaveCount(0);
    await entryCard(page, 'lattice').click();
    await expect(entryCard(page, 'lattice')).toHaveAttribute('aria-pressed', 'true');
    expect(await storageOf(page, 'playback_entry_view')).toBe('lattice');

    // 後退再前進：兩頁的選擇都還在。
    await page.getByTestId('playback-entry-view-prompt-back').click();
    await expect(prompt(page)).toHaveAttribute('data-onboarding-page', 'library-suite');
    await expect(suiteCard(page, 'bravais')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('playback-entry-view-prompt-next').click();
    await expect(entryCard(page, 'lattice')).toHaveAttribute('aria-pressed', 'true');

    await page.getByTestId('playback-entry-view-prompt-confirm').click();
    await expect(prompt(page)).toHaveCount(0);
    expect(await storageOf(page, 'playback_entry_view_chosen')).toBe('true');
    expect(await storageOf(page, 'library_suite_prompt_seen')).toBe('true');
    expect(await storageOf(page, 'library_suite')).toBe('bravais');
    expect(await storageOf(page, 'playback_entry_view')).toBe('lattice');
    // 回答過就不再開啟。
    expect(await requestPrompt(page)).toBe(false);
});

test('startup displays notes for the installed release and marks that exact version seen', async ({ page }) => {
    await boot(page, ({ guideKey, releaseKey }) => {
        localStorage.removeItem(guideKey);
        localStorage.setItem(releaseKey, '0.0.0');
    });
    const dialog = page.getByTestId('release-notes-dialog');
    await expect(dialog).toBeVisible();
    await expect(page.getByRole('dialog').filter({ has: dialog })).toContainText(`v${APP_VERSION}`);
    await expect(dialog).toContainText(readExactEnglishReleaseIntro());
    await page.getByTestId('release-notes-close').click();
    await expect.poll(() => storageOf(page, RELEASE_NOTES_SEEN_KEY)).toBe(APP_VERSION);
});

test('a fresh install is asked after the release notes, and the sequence moves on to Ponder', async ({ page }) => {
    await boot(page, ({ guideKey, releaseKey, appVersion }) => {
        localStorage.removeItem(guideKey);
        localStorage.removeItem('library_suite_prompt_seen');
        localStorage.setItem(releaseKey, appVersion);
    });
    test.skip(!(await runsStartupSequence(page)), 'this build does not run the startup sequence');

    await expect(prompt(page)).toBeVisible();
    await expect(prompt(page)).toHaveAttribute('data-onboarding-page', 'library-suite');
    // 背景點掉也算回答過：兩項都有可用的預設值。
    await prompt(page).locator('..').click({ position: { x: 8, y: 550 } });
    await expect(prompt(page)).toHaveCount(0);
    expect(await storageOf(page, 'playback_entry_view_chosen')).toBe('true');
    // 沒點過卡片也算選了：關掉時把生效的介面（測試建置釘在 grid）記下來，之後改初始選擇不會把人帶走。
    expect(await storageOf(page, 'library_suite')).toBe('grid');
    await expect(page.getByTestId('ponder-onboarding')).toBeVisible();
});

test('an install that answered the old single-page prompt is asked for the library interface once, whatever the release', async ({ page }) => {
    await boot(page, () => {
        // 「播放後進入的檢視」早就答過、這一版的啟動順序也走完了（基礎狀態）——但從沒見過資料庫介面那一頁。
        localStorage.removeItem('library_suite_prompt_seen');
        localStorage.setItem('playback_entry_view', 'stay');
        localStorage.setItem('playback_entry_view_chosen', 'true');
    });

    // 只有資料庫介面這一頁：沒有步數點、沒有「下一步」，直接確認。
    await expect(prompt(page)).toBeVisible();
    await expect(prompt(page)).toHaveAttribute('data-onboarding-page', 'library-suite');
    await expect(prompt(page).locator('[data-onboarding-step]')).toHaveCount(0);
    await expect(page.getByTestId('playback-entry-view-prompt-next')).toHaveCount(0);
    await page.getByTestId('playback-entry-view-prompt-confirm').click();
    await expect(prompt(page)).toHaveCount(0);
    expect(await storageOf(page, 'library_suite_prompt_seen')).toBe('true');
    expect(await storageOf(page, 'library_suite')).toBe('grid');
    expect(await storageOf(page, 'playback_entry_view')).toBe('stay');
    await expect(page.getByTestId('ponder-onboarding')).toHaveCount(0);
    expect(await requestPrompt(page)).toBe(false);
});

test('Ponder can be skipped and first run can open the full desktop performance tool without applying a preset', async ({ page }) => {
    await installBaseState(page, { kugouMode: 'guest', mockDesktopPerformanceCheck: true });
    await page.addInitScript(({ guideKey, releaseKey, version }) => {
        localStorage.removeItem(guideKey);
        localStorage.setItem(releaseKey, version);
        localStorage.setItem('playback_entry_view_chosen', 'true');
    }, { guideKey: GUIDE_VERSION_STORAGE_KEY, releaseKey: RELEASE_NOTES_SEEN_KEY, version: APP_VERSION });
    await mockKugouApi(page);
    await openApp(page);

    const guide = page.getByTestId('ponder-onboarding');
    await expect(guide).toBeVisible();
    const original = await storageOf(page, 'lyric_render_quality');
    expect(await storageOf(page, 'fixture_perf_check_open_count')).toBeNull();
    await guide.getByTestId('ponder-onboarding-perf-check').click();
    await expect.poll(() => storageOf(page, 'fixture_perf_check_open_count')).toBe('1');
    await expect(guide).toBeVisible();
    expect(await storageOf(page, 'lyric_render_quality')).toBe(original);

    await guide.getByTestId('ponder-onboarding-skip-button').click();
    await expect(guide).toHaveCount(0);
    expect(await storageOf(page, GUIDE_VERSION_STORAGE_KEY)).toBe(APP_VERSION);
    expect(await storageOf(page, 'lyric_render_quality')).toBe(original);
});
