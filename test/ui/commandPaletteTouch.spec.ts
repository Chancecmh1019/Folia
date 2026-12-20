import { expect, test } from '@playwright/test';
import { APP_VERSION, GUIDE_VERSION_STORAGE_KEY, waitForAppMounted } from '../helpers/appState';

// test/ui/commandPaletteTouch.spec.ts
// 觸屏上開啟命令面板不拿輸入框的焦點：拿了會先彈出輸入法，入場動畫一結束又被 blurInputOnTouch
// 收起（CommandPalette.tsx），輸入法閃一下。在桌面上開發時看不出來，所以釘在這裡；點輸入框照樣聚焦。

test.use({ hasTouch: true, viewport: { width: 390, height: 844 }, screenshot: 'only-on-failure' });

const twoFrames = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

test('a touch screen opens the palette with its input unfocused, and a tap on the input focuses it', async ({ page }) => {
    await page.addInitScript(([version, guideKey]) => {
        localStorage.clear();
        localStorage.setItem('library_suite_prompt_seen', 'true');
        localStorage.setItem('folia_app_language', 'zh-CN');
        localStorage.setItem(guideKey, version);
    }, [APP_VERSION, GUIDE_VERSION_STORAGE_KEY] as const);
    await page.goto('/');
    await waitForAppMounted(page);

    // Counts every focus the palette's input takes, so a focus that is dropped again a moment later still shows.
    await page.evaluate(() => {
        const counted = window as Window & { __paletteInputFocuses?: number };
        counted.__paletteInputFocuses = 0;
        document.addEventListener('focusin', (event) => {
            const target = event.target as Element;
            if (target.tagName === 'INPUT' && target.closest('[data-folia-keyboard-window]')) {
                counted.__paletteInputFocuses = (counted.__paletteInputFocuses ?? 0) + 1;
            }
        }, true);
    });
    // The module path goes in as an argument: it is the dev server's URL, which TypeScript does not resolve.
    await page.evaluate(async (storePath) => {
        const { openCommandPalette } = await import(storePath) as { openCommandPalette: () => void };
        openCommandPalette();
    }, '/src/stores/useAppViewStore.ts');
    const input = page.locator('[data-folia-keyboard-window] input').first();
    await expect(input).toBeVisible();
    // The palette took the focus a frame after it opened; two frames on, any such focus has happened.
    await page.evaluate(twoFrames);

    expect(await page.evaluate(() => (window as Window & { __paletteInputFocuses?: number }).__paletteInputFocuses)).toBe(0);
    await expect(input).not.toBeFocused();

    await input.tap();
    await expect(input).toBeFocused();
});
