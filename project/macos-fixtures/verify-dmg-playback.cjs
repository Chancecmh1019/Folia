'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { _electron } = require('@playwright/test');
const { exerciseOfflinePlayback } = require('../windows-fixtures/offline-playback.cjs');
const { version } = require('../../package.json');

async function main() {
  assert.equal(process.platform, 'darwin');
  assert.equal(process.arch, 'arm64');
  assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted');
  const executable = fs.realpathSync(process.argv[2]);
  const temp = fs.realpathSync(process.env.RUNNER_TEMP);
  assert(executable.startsWith(temp + path.sep) && executable.includes('.app/Contents/MacOS/'));
  const profile = path.join(fs.realpathSync(process.env.HOME), 'Library', 'Application Support', 'chancecmh1019-folia');
  assert(!fs.existsSync(profile), 'Refusing to use an existing Folia profile');
  const instance = await _electron.launch({
    cwd: temp,
    executablePath: executable,
    args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
    chromiumSandbox: true,
    timeout: 90_000,
  });
  try {
    const page = await instance.firstWindow({ timeout: 60_000 });
    await page.context().setOffline(true);
    await page.waitForFunction(() => location.protocol === 'file'
      && window.electron?.platform === 'darwin'
      && (document.getElementById('root')?.childElementCount ?? 0) > 0,
    undefined, { timeout: 60_000 });
    const actual = await instance.evaluate(({ app }) => ({
      packaged: app.isPackaged,
      arch: process.arch,
      sandboxDisabled: app.commandLine.hasSwitch('no-sandbox'),
      userData: app.getPath('userData'),
      sessionData: app.getPath('sessionData'),
    }));
    assert.deepEqual(actual, {
      packaged: true, arch: 'arm64', sandboxDisabled: false,
      userData: profile, sessionData: path.join(profile, 'chromium-session'),
    });
    await exerciseOfflinePlayback(page, version);
  } finally {
    await instance.close();
  }
  console.log('PASS installed macOS arm64 app: sandbox, profile isolation, offline import/play/seek/lyrics/pause');
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
