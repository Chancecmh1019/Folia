'use strict';

// Real Electron with a disposable local page. This is not a packaged-player
// or distribution test. The caller must supply an isolated XDG configuration.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');
const { configureDesktopProfile } = require('../electron/desktopProfile.cjs');

const phase = process.env.FOLIA_LINUX_PROFILE_TEST_PHASE;
assert.ok(phase === 'write' || phase === 'read');
const config = process.env.XDG_CONFIG_HOME;
const testRoot = process.env.FOLIA_LINUX_PROFILE_TEST_ROOT;
assert.equal(process.platform, 'linux');
assert.ok(testRoot && path.isAbsolute(testRoot) && fs.realpathSync(testRoot) === testRoot);
assert.equal(config, path.join(testRoot, 'config'));
assert.equal(app.getPath('appData'), config);
const original = path.join(config, 'folia-major');
const originalMarker = path.join(original, 'preserve.txt');
assert.equal(fs.readFileSync(originalMarker, 'utf8'), 'upstream fixture\n');

const selected = configureDesktopProfile(app);
assert.equal(selected.userData, path.join(config, 'chancecmh1019-folia'));
assert.equal(selected.sessionData, path.join(selected.userData, 'chromium-session'));
assert.equal(app.getPath('userData'), selected.userData);
assert.equal(app.getPath('sessionData'), selected.sessionData);

setTimeout(() => {
  console.error('Timed out waiting for isolated Electron renderer');
  app.exit(1);
}, 30_000).unref();

app.whenReady().then(async () => {
  const window = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true },
  });
  await window.loadURL('data:text/html;charset=utf-8,<title>FoliaLinuxProfileFixture</title>');
  assert.equal(window.webContents.getTitle(), 'FoliaLinuxProfileFixture');
  const { session } = window.webContents;
  assert.equal(session.storagePath, selected.sessionData);

  // Purely synthetic Chromium state. The cookie APIs do not fetch this URL.
  const url = 'http://127.0.0.1/';
  const name = 'folia_linux_profile_fixture';
  const value = 'synthetic-persistence-marker';
  const previous = await session.cookies.get({ url, name });
  if (phase === 'write') {
    assert.deepEqual(previous, []);
    await session.cookies.set({ url, name, value, expirationDate: Date.now() / 1000 + 3600 });
    await session.cookies.flushStore();
  } else {
    assert.deepEqual(previous.map(cookie => cookie.value), [value]);
    await session.cookies.remove(url, name);
    await session.cookies.flushStore();
  }

  assert.deepEqual(fs.readdirSync(original), ['preserve.txt']);
  assert.equal(fs.readFileSync(originalMarker, 'utf8'), 'upstream fixture\n');
  window.destroy();
  console.log(`PASS Linux Electron (${phase}): offline window, isolated Chromium storage, original fixture unchanged`);
  app.quit();
}).catch(error => {
  console.error(error);
  app.exit(1);
});
