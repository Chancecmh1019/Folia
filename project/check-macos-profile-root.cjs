'use strict';

// Only the disposable CI app entry uses this shim. Production Folia discovers
// its default appData normally. macOS may ignore a process HOME override.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');

try {
  const root = process.env.FOLIA_LINUX_PROFILE_TEST_ROOT;
  assert.equal(process.platform, 'darwin');
  assert.ok(root && path.isAbsolute(root) && fs.realpathSync(root) === root);
  const home = path.join(root, 'home');
  const stage = path.join(root, 'source-app');
  assert.equal(process.env.HOME, home);
  assert.equal(app.getAppPath(), stage);
  assert.equal(app.isReady(), false);
  const config = path.join(home, 'Library', 'Application Support');
  const logDirectory = path.join(root, 'logs');
  for (const directory of [home, config, logDirectory]) {
    assert.equal(fs.realpathSync(directory), directory);
    assert(fs.statSync(directory).isDirectory());
  }
  app.setPath('home', home);
  app.setPath('appData', config);
  app.setAppLogsPath(logDirectory);
  assert.equal(app.getPath('appData'), config);
  assert.equal(app.getPath('logs'), logDirectory);
  assert.equal(fs.readFileSync(path.join(config, 'folia-major', 'preserve.txt'), 'utf8'), 'upstream fixture\n');

  console.log('PASS macOS preflight: test app and data paths are disposable');
  if (process.env.FOLIA_MACOS_CDP_PROBE === '1') {
    // A separate, disposable Electron process distinguishes runner/DevTools
    // connectivity from loading Folia. It never starts Folia or its providers.
    app.setPath('userData', path.join(root, 'probe-user-data'));
    app.setPath('sessionData', path.join(root, 'probe-session-data'));
    const { BrowserWindow } = require('electron');
    app.whenReady().then(async () => {
      const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
      await window.loadURL('about:blank');
    }).catch(error => { console.error(error.message); app.exit(1); });
  } else {
    require('../electron/main.cjs');
  }
} catch (error) {
  console.error(error.message);
  app.exit(1);
}
