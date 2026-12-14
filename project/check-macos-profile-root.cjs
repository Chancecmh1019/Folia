'use strict';

// The source-app smoke test must refuse to start on a non-disposable profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');
try {
  const root = process.env.FOLIA_LINUX_PROFILE_TEST_ROOT;
  assert.equal(process.platform, 'darwin');
  assert.ok(root && path.isAbsolute(root) && fs.realpathSync(root) === root);
  const home = path.join(root, 'home');
  assert.equal(process.env.HOME, home);
  const expected = path.join(home, 'Library', 'Application Support');
  assert.equal(app.getPath('appData'), expected, 'Electron appData does not match the disposable macOS home');
  console.log('PASS macOS profile preflight stayed within the disposable home');
  app.exit(0);
} catch (error) {
  console.error(error.message);
  app.exit(1);
}
