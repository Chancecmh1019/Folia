'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { _electron } = require('@playwright/test');
const { statFile } = require('@electron/asar');
const { exerciseOfflinePlayback } = require('../windows-fixtures/offline-playback.cjs');
const { version } = require('../../package.json');

// The hosted app window can be occluded while DevTools is still responsive.
// Poll from Node instead of tying acceptance to Chromium's animation frame scheduler.
async function pollRenderer(page, read, accepts, timeout, description) {
  const deadline = Date.now() + timeout;
  do {
    const snapshot = await page.evaluate(read);
    if (accepts(snapshot)) return snapshot;
    if (Date.now() >= deadline) throw new Error(`Timed out waiting for ${description}: ${JSON.stringify(snapshot)}`);
    await delay(75);
  } while (true);
}

const readStartup = () => ({
  localEntry: location.protocol === 'file:' && location.pathname.endsWith('/dist/index.html'),
  ready: document.readyState,
  preloadDarwin: window.electron?.platform === 'darwin',
  splash: Boolean(document.getElementById('app-splash')),
  rootChildren: document.getElementById('root')?.childElementCount ?? null,
});

async function main() {
  assert.equal(process.platform, 'darwin');
  const architecture = process.env.PACKAGE_ARCH ?? 'arm64';
  assert(['arm64', 'x64'].includes(architecture));
  assert.equal(process.arch, architecture);
  assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted');
  const executable = fs.realpathSync(process.argv[2]);
  const temp = fs.realpathSync(process.env.RUNNER_TEMP);
  assert(executable.startsWith(temp + path.sep) && executable.includes('.app/Contents/MacOS/'));
  const bundle = executable.split('/Contents/MacOS/')[0];
  const archive = path.join(bundle, 'Contents', 'Resources', 'app.asar');
  for (const name of ['dist/index.html', 'electron/preload.cjs', 'electron/main.cjs']) {
    assert(statFile(archive, name).size > 0, `missing packaged entry: ${name}`);
  }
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
    const signals = new Set();
    const known = /ERR_[A-Z_]+|ReferenceError|TypeError|SyntaxError|Unable to load preload script|Cannot find module/g;
    const record = (input) => {
      for (const match of String(input).match(known) ?? []) {
        if (signals.size < 18) signals.add(match);
      }
    };
    page.on('pageerror', error => { record(error.name); record(error.message); });
    page.on('console', message => { if (message.type() === 'error') record(message.text()); });
    page.on('requestfailed', request => record(request.failure()?.errorText));
    try {
      // Let the already DNS-isolated file document commit before disabling the
      // renderer network; all playback assertions still run with offline mode.
      await page.waitForURL(url => url.protocol === 'file:' && url.pathname.endsWith('/dist/index.html'),
        { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await page.context().setOffline(true);
      const state = await pollRenderer(page, readStartup,
        value => value.localEntry === true && value.preloadDarwin === true && value.rootChildren > 0,
        60_000, 'the bundled Folia renderer');
      console.log('Packaged macOS startup confirmed:', JSON.stringify(state));
    } catch (error) {
      const state = await page.evaluate(readStartup).catch(() => null);
      const packagedState = await instance.evaluate(({ app, BrowserWindow }) => ({
        packaged: app.isPackaged,
        ready: app.isReady(),
        windows: BrowserWindow.getAllWindows().length,
      })).catch(() => null);
      console.error('Packaged macOS startup evidence:', JSON.stringify({ state, packagedState, signals: [...signals] }));
      throw error;
    }
    const actual = await instance.evaluate(({ app }) => ({
      packaged: app.isPackaged,
      arch: process.arch,
      sandboxDisabled: app.commandLine.hasSwitch('no-sandbox'),
      userData: app.getPath('userData'),
      sessionData: app.getPath('sessionData'),
    }));
    assert.deepEqual(actual, {
      packaged: true, arch: architecture, sandboxDisabled: false,
      userData: profile, sessionData: path.join(profile, 'chromium-session'),
    });
    const isHostedIntel = architecture === 'x64';
    if (isHostedIntel) await page.bringToFront();
    await exerciseOfflinePlayback(page, version, {
      // The Intel job reached the packaged renderer but Locator clicks did
      // not reach the library. Read actual visible controls and use verified
      // keyboard activation instead of relying on animation-frame polling.
      keyboardOnboarding: isHostedIntel,
      traceMedia: isHostedIntel,
      waitForMedia: (predicate, timeout) => pollRenderer(page, predicate, value => value === true, timeout, 'the expected audio state'),
    });
  } finally {
    await instance.close();
  }
  console.log(`PASS installed macOS ${architecture} app: sandbox, profile isolation, offline import/play/seek/lyrics/pause`);
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
