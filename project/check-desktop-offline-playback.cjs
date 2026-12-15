'use strict';

// Launch the built Folia source app, not an installer. All data is disposable.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { _electron } = require('@playwright/test');
const { exerciseOfflinePlayback } = require('./windows-fixtures/offline-playback.cjs');
const { version } = require('../package.json');

async function main() {
  assert.ok(['linux', 'darwin'].includes(process.platform));
  const root = process.env.FOLIA_LINUX_PROFILE_TEST_ROOT;
  assert.ok(root && path.isAbsolute(root) && fs.realpathSync(root) === root);
  assert.equal(process.env.HOME, path.join(root, 'home'));
  const config = process.platform === 'darwin'
    ? path.join(root, 'home', 'Library', 'Application Support')
    : path.join(root, 'config');
  if (process.platform === 'linux') assert.equal(process.env.XDG_CONFIG_HOME, config);
  const expectedPlatform = process.platform;
  const expectedArch = expectedPlatform === 'darwin' ? process.env.FOLIA_MACOS_EXPECTED_ARCH : process.arch;
  assert.ok(expectedArch);
  assert.equal(process.arch, expectedArch, 'Test runner must use the requested architecture');
  const upstreamFixture = path.join(config, 'folia-major');
  const marker = path.join(upstreamFixture, 'preserve.txt');
  assert.equal(fs.readFileSync(marker, 'utf8'), 'upstream fixture\n');
  const repo = path.resolve(__dirname, '..');
  const appDirectory = process.platform === 'darwin' ? path.join(root, 'source-app') : repo;
  const launchOptions = {
    cwd: repo,
    executablePath: require('electron'),
    args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost', appDirectory],
    chromiumSandbox: true,
    timeout: 90_000,
  };
  if (process.platform === 'darwin') {
    try {
      const probe = await _electron.launch({
        ...launchOptions, timeout: 20_000,
        env: { ...process.env, FOLIA_MACOS_CDP_PROBE: '1' },
      });
      try {
        const window = await probe.firstWindow({ timeout: 10_000 });
        await window.waitForURL('about:blank', { timeout: 10_000 });
        console.log('PASS macOS loopback: Playwright attached to sandboxed Electron without Folia');
      } finally {
        await probe.close();
      }
    } catch (error) {
      // Keep running the actual test: this diagnostic must not replace its result.
      console.warn('macOS loopback diagnostic did not connect:', error.message);
    }
  }
  const instance = await _electron.launch(launchOptions);
  try {
    const page = await instance.firstWindow({ timeout: 60_000 });
    await page.context().setOffline(true);
    await page.waitForFunction(platform => location.protocol === 'file:'
      && window.electron?.platform === platform
      && (document.getElementById('root')?.childElementCount ?? 0) > 0,
    expectedPlatform, { timeout: 60_000 });
    const observed = await instance.evaluate(({ app }) => ({
      arch: process.arch,
      sandboxDisabled: app.commandLine.hasSwitch('no-sandbox'),
      appDataPath: app.getPath('userData'),
      sessionPath: app.getPath('sessionData'),
    }));
    const own = path.join(config, 'chancecmh1019-folia');
    assert.deepEqual(observed, {
      arch: expectedArch,
      sandboxDisabled: false,
      appDataPath: own,
      sessionPath: path.join(own, 'chromium-session'),
    });
    await exerciseOfflinePlayback(page, version);
  } finally {
    await instance.close();
  }
  assert.deepEqual(fs.readdirSync(upstreamFixture), ['preserve.txt']);
  assert.equal(fs.readFileSync(marker, 'utf8'), 'upstream fixture\n');
  console.log(`PASS ${expectedPlatform}/${process.arch} Folia source app: sandbox, offline WAV/LRC import, playback, seek, active lyrics, pause, isolated profiles`);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
