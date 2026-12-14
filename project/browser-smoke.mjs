import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

const base = process.env.FOLIA_SMOKE_URL || 'http://127.0.0.1:4173';
const browser = await chromium.launch({
  executablePath: process.env.FOLIA_CHROMIUM_PATH || undefined,
  args: ['--no-sandbox'],
});
try {
  for (const [width, height, touch] of [[320, 640, true], [390, 844, true], [834, 1194, true], [1440, 900, false]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, serviceWorkers: 'block' });
    // Local product test only: no requests to music accounts, providers or external fonts.
    await context.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin
      ? route.continue() : route.abort());
    const page = await context.newPage();
    const response = await page.goto(new URL('/guide/', base).href);
    assert.equal(response?.status(), 200);
    await page.getByRole('heading', { level: 1 }).waitFor();
    if (width === 390) {
      for (const [label, code] of [['English', 'en'], ['日本語', 'ja'], ['한국어', 'ko'], ['繁體中文', 'zh-TW']]) {
        await page.getByRole('link', { name: label, exact: true }).click();
        assert.equal(await page.locator('html').getAttribute('lang'), code);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      }
    }
    await page.getByRole('link', { name: '平台' }).click();
    await page.waitForURL(url => url.hash === '#platform');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    assert.equal(await page.getByRole('link', { name: '開啟網頁播放器' }).evaluate(el => el.offsetHeight >= 44), true);
    await page.getByRole('link', { name: '開啟網頁播放器' }).click();
    await page.locator('.folia-web-shell').waitFor({ timeout: 45_000 });
    const box = await page.locator('.folia-web-shell').boundingBox();
    assert(box && box.x >= 0 && box.width <= width && box.height <= height);
    console.log(`PASS ${width}×${height}: guide, touch target, player navigation, app shell`);
    await context.close();
  }
} finally {
  await browser.close();
}
