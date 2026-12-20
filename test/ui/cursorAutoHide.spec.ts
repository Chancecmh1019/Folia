import { expect, test, type Page } from '@playwright/test';
import { APP_VERSION, GUIDE_VERSION_STORAGE_KEY, waitForAppMounted } from '../helpers/appState';

// test/ui/cursorAutoHide.spec.ts
// 播放頁空閒時的指標隱藏。它沒有自己的計時器，跟著控制欄的自動隱藏狀態走，所以這裡驗的是
// 三件事：跟隨是否成立、作用域有沒有溢位到命令面板、以及附加開關能不能只關指標不關控制欄。
// 單測環境是 node、也沒有 React 測試庫，這些只能在真實瀏覽器裡看。

const QUEUE_FIXTURE = [
    { id: 1, name: 'Current', artists: [{ id: 10, name: 'Alpha' }], album: { id: 20, name: 'Shared Album' }, durationMs: 180_000 },
    { id: 2, name: 'Next', artists: [{ id: 11, name: 'Beta' }], album: { id: 21, name: 'Other Album' }, durationMs: 180_000 },
];

const surface = (page: Page) => page.getByTestId('player-visual-surface');

const readCursor = (page: Page, locator: ReturnType<typeof surface>) => locator.evaluate(
    element => getComputedStyle(element).cursor,
);

/** 播放頁 + 控制欄自動隱藏模式；`cursorEnabled` 為 false 時預置附加開關為關。 */
const openPlayerPage = async (page: Page, cursorEnabled: boolean) => {
    await page.addInitScript(([version, guideKey, cursor]) => {
        localStorage.clear();
        localStorage.setItem('library_suite_prompt_seen', 'true');
        localStorage.setItem('folia_app_language', 'zh-CN');
        localStorage.setItem('open_player_on_launch', 'true');
        localStorage.setItem('visualizer_mode', 'classic');
        localStorage.setItem('static_mode', 'true');
        localStorage.setItem(guideKey, version);
        localStorage.setItem('auto_hide_player_chrome', 'true');
        localStorage.setItem('player_chrome_visibility_mode', 'auto-hide');
        localStorage.setItem('auto_hide_cursor_with_player_chrome', String(cursor));
    }, [APP_VERSION, GUIDE_VERSION_STORAGE_KEY, cursorEnabled] as const);
    await page.route('**/__mock_kugou__/**', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });

    await page.goto('/');
    await waitForAppMounted(page);
    // 種資料要等模組圖和 IndexedDB 都就緒，輪詢到真的寫進去為止再過載。
    await expect.poll(async () => page.evaluate(async (songs) => {
        try {
            // 動態 import 的路徑走變數：tsc 不會把瀏覽器裡的 vite 路徑當模組去解析。
            const dbModulePath = '/src/services/db.ts';
            const { saveToCache } = await import(dbModulePath) as { saveToCache: (key: string, value: unknown) => Promise<unknown> };
            await saveToCache('last_song', songs[0]);
            await saveToCache('last_queue', songs);
            return true;
        } catch {
            return false;
        }
    }, QUEUE_FIXTURE)).toBe(true);
    await page.reload();
    await waitForAppMounted(page);
    await expect(surface(page)).toBeAttached();
};

/** 控制欄的空閒延時是 3 秒，指標跟著它走，所以這裡等的是同一個時鐘。 */
const expectCursorHidden = async (page: Page) => {
    await expect.poll(async () => readCursor(page, surface(page)), { timeout: 10_000 }).toBe('none');
};

test('hides the cursor with the player chrome and brings it back on mouse move', async ({ page }) => {
    await openPlayerPage(page, true);

    await expectCursorHidden(page);

    // 後代裡那些帶 Tailwind `cursor-*` 工具類的元素也必須被壓過去，否則隱藏只是看起來生效。
    const visibleCursors = await surface(page).evaluate(element => Array.from(
        element.querySelectorAll('*'),
    ).filter(node => getComputedStyle(node).cursor !== 'none').length);
    expect(visibleCursors).toBe(0);

    // 壓制靠的是那條規則不在任何 @layer 裡，而不是特異性——作用域內真實存在 disabled:
    // cursor-not-allowed 這類特異性更高的工具類（visualizer 下 18 處），只是這個夾具頁面上
    // 沒有處於 disabled 態的。臨時塞一個進去，把「別把規則挪進 @layer」這條約束釘住。
    const injectedCursor = await surface(page).evaluate(element => {
        const probe = document.createElement('button');
        probe.className = 'cursor-pointer disabled:cursor-not-allowed';
        probe.disabled = true;
        element.appendChild(probe);
        const cursor = getComputedStyle(probe).cursor;
        probe.remove();
        return cursor;
    });
    expect(injectedCursor).toBe('none');

    await page.mouse.move(720, 560);
    await expect.poll(async () => readCursor(page, surface(page))).not.toBe('none');
});

test('reveals both the player chrome and cursor on pointer interaction', async ({ page }) => {
    await openPlayerPage(page, true);
    await expectCursorHidden(page);

    // Dispatch directly so this assertion cannot pass because Playwright moved the mouse first.
    await surface(page).dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'mouse', buttons: 1 });
    await expect.poll(async () => page.evaluate(async () => {
        const chromeStorePath = '/src/stores/useAppChromeStore.ts';
        const { useAppChromeStore } = await import(chromeStorePath) as {
            useAppChromeStore: { getState: () => { isPlayerChromeHidden: boolean } };
        };
        return useAppChromeStore.getState().isPlayerChromeHidden;
    })).toBe(false);
    expect(await readCursor(page, surface(page))).not.toBe('none');

    await surface(page).dispatchEvent('pointerup', { pointerId: 1, pointerType: 'mouse', buttons: 0 });
});

test('keeps the cursor on the command palette while the player surface hides it', async ({ page }) => {
    await openPlayerPage(page, true);
    await expectCursorHidden(page);

    // 鍵盤不參與喚回（控制欄也不因按鍵重新出現），所以面板開啟時播放頁仍是隱藏態——
    // 正好用來驗證作用域：面板是那個容器的兄弟節點，不該繼承 cursor: none。
    await expect.poll(async () => {
        await page.keyboard.press('ControlOrMeta+k');
        return page.getByTestId('command-palette-panel').count();
    }).toBeGreaterThan(0);

    const input = page.getByTestId('command-palette-panel').getByRole('combobox');
    await expect(input).toBeVisible();
    expect(await readCursor(page, surface(page))).toBe('none');
    expect(await readCursor(page, input)).not.toBe('none');
});

test('auto-hides the chrome without the cursor when the add-on is off', async ({ page }) => {
    await openPlayerPage(page, false);

    // 控制欄照常收起，指標不受影響：這就是這個附加開關存在的理由。
    await expect.poll(async () => page.evaluate(async () => {
        const chromeStorePath = '/src/stores/useAppChromeStore.ts';
        const { useAppChromeStore } = await import(chromeStorePath) as {
            useAppChromeStore: { getState: () => Record<string, unknown> };
        };
        return useAppChromeStore.getState().isPlayerChromeHidden;
    }), { timeout: 10_000 }).toBe(true);

    expect(await readCursor(page, surface(page))).not.toBe('none');
});
