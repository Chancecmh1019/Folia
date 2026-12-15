const path = require('node:path');
const { _electron } = require(process.env.FOLIA_PLAYWRIGHT_MODULE || '@playwright/test');
(async () => {
  if (process.platform !== 'win32') throw new Error('Use the disposable Windows acceptance runner');
  const app = await _electron.launch({ executablePath: process.env.FOLIA_ELECTRON_PATH || undefined, args: [path.join(__dirname, 'app.cjs')], timeout: 12000 });
  try {
    const target = await app.firstWindow();
    for (let i = 0; app.windows().length < 2 && i < 100; i++) await new Promise(r => setTimeout(r, 50));
    const cover = app.windows().find(p => p !== target);
    if (!cover) throw new Error('Second test window did not open');
    await cover.waitForLoadState();
    const result = [];
    for (const [focus, input] of [['cover', 'mouse'], ['target', 'mouse'], ['target', 'keyboard']]) {
      await (focus === 'cover' ? cover : target).bringToFront();
      const focusSnapshot = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(win => ({
        title: win.getTitle(), focused: win.isFocused(), visible: win.isVisible(),
      })));
      const state = await target.evaluate(() => ({ focus: document.hasFocus(), visibility: document.visibilityState }));
      const before = await target.evaluate(() => window.events.length);
      let error;
      try {
        const button = target.getByRole('button', { name: 'Import Folder', exact: true });
        if (input === 'mouse') await button.click({ timeout: 3500 });
        else {
          if (!await target.evaluate(() => { const b=document.querySelector('#import'); b.focus(); return document.activeElement === b; })) throw new Error('Focus did not reach button');
          await target.keyboard.press('Enter');
        }
      } catch (e) { error = String(e).split('\n')[0]; }
      result.push({ focus, input, ...state, windows: focusSnapshot, events: (await target.evaluate(() => window.events)).slice(before), error });
    }
    console.log(JSON.stringify(result, null, 2));
  } finally { await app.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
