'use strict';

const { verifyInstalledSourceInventory } = require('../installed-source-inventory.cjs');

// Launch the installed Folia binary with disposable music and profiles.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { _electron } = require('@playwright/test');
const { exerciseOfflinePlayback } = require('../windows-fixtures/offline-playback.cjs');
const { version } = require('../../package.json');

async function main() {
  assert.equal(process.platform, 'linux');
  const root = process.env.FOLIA_LINUX_PROFILE_TEST_ROOT;
  assert.ok(root && path.isAbsolute(root) && fs.realpathSync(root) === root);
  const config = path.join(root, 'config');
  assert.equal(process.env.XDG_CONFIG_HOME, config);
  const upstreamFixture = path.join(config, 'folia-major');
  const marker = path.join(upstreamFixture, 'preserve.txt');
  assert.equal(fs.readFileSync(marker, 'utf8'), 'upstream fixture\n');
  const executable = process.argv[2];
  assert.equal(path.basename(executable), 'folia-player');
  assert(executable.startsWith('/opt/'));
  assert(fs.statSync(executable).isFile());
  const sources = verifyInstalledSourceInventory(path.join(path.dirname(executable), 'resources'),
    (process.env.FOLIA_BUNDLED_SOURCES ?? '').split(',').filter(Boolean));
  console.log('Linux installed source inventory:', JSON.stringify(sources));
  const targetProfile = path.join(config, 'Folia Player');
  const priorProfile = path.join(path.dirname(targetProfile), 'folia-player');
  fs.mkdirSync(priorProfile);
  fs.writeFileSync(path.join(priorProfile, 'dev-one-sentinel.txt'), 'dev.1 data');
  const instance = await _electron.launch({
    cwd: root,
    executablePath: executable,
    args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
    chromiumSandbox: true,
    timeout: 90_000,
  });
  try {
    const page = await instance.firstWindow({ timeout: 60_000 });
    await page.context().setOffline(true);
    await page.waitForFunction(() => location.protocol === 'file:'
      && window.electron?.platform === 'linux'
      && (document.getElementById('root')?.childElementCount ?? 0) > 0,
    undefined, { timeout: 60_000 });
    const observed = await instance.evaluate(({ app }) => ({
      packaged: app.isPackaged,
      version: app.getVersion(),
      sandboxDisabled: app.commandLine.hasSwitch('no-sandbox'),
      appDataPath: app.getPath('userData'),
      sessionPath: app.getPath('sessionData'),
    }));
    const own = path.join(config, 'Folia Player');
    assert.deepEqual(observed, {
      packaged: true,
      version,
      sandboxDisabled: false,
      appDataPath: own,
      sessionPath: path.join(own, 'chromium-session'),
    });
    assert.equal(fs.existsSync(priorProfile), false);
    assert.equal(fs.readFileSync(path.join(targetProfile, 'dev-one-sentinel.txt'), 'utf8'), 'dev.1 data');
    await exerciseOfflinePlayback(page, version);
  } finally {
    await instance.close();
  }
  assert.deepEqual(fs.readdirSync(upstreamFixture), ['preserve.txt']);
  assert.equal(fs.readFileSync(marker, 'utf8'), 'upstream fixture\n');
  console.log('PASS Linux installed Folia: sandbox, offline WAV/LRC import, playback, seek, active lyrics, pause, isolated profiles');
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
