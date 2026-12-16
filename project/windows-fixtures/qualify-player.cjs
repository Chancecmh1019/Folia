'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { guardHostedWindows, validateInstalled, launch, runInstaller, until, readRegistry, views, installLocation, expectedProfile, readMarker } = require('./run.cjs');
const { getFixtureIdentities, buildFixture } = require('./build.cjs');
const { exerciseOfflinePlayback } = require('./offline-playback.cjs');
const { qualificationDirectoryName } = require('../../build/desktopIdentityGate.cjs');
const manifest = require('../../package.json');

const realProject = path.resolve(__dirname, '../..');
const receipt = 'folia-windows-player-result.json';
const sentry = 'qualification-sentinel.txt';

function printStartupErrorSummary(program, profile) {
  for (const directory of [path.join(path.dirname(program), 'logs'), path.join(profile, 'logs')]) {
    try {
      const latest = fs.readdirSync(directory, { withFileTypes: true })
        .filter(entry => entry.isFile() && /^crash-.*\.log$/.test(entry.name))
        .map(entry => entry.name).sort().at(-1);
      if (!latest) continue;
      const fd = fs.openSync(path.join(directory, latest), 'r');
      const buffer = Buffer.alloc(4096);
      let size;
      try { size = fs.readSync(fd, buffer, 0, buffer.length, 0); }
      finally { fs.closeSync(fd); }
      const summary = buffer.subarray(0, size).toString('utf8').split(/\r?\n/)
        .filter(line => /(?:TypeError|ReferenceError|Unhandled|Cannot find module|ERR_[A-Z_]+|^Reason:)/.test(line))
        .slice(0, 8).map(line => line.slice(0, 260));
      for (const line of summary) console.error('Packaged startup diagnostic:', line);
    } catch { /* diagnostics must not mask the original failure */ }
  }
}

async function qualifyPlayer() {
  guardHostedWindows();
  assert.equal(process.env.FOLIA_WINDOWS_QUALIFICATION, '1');
  const round2 = process.env.GITHUB_REF === 'refs/heads/engineering/0.0.1-round2-manual';
  assert.equal(process.env.FOLIA_WINDOWS_ROUND2_MANUAL ?? '0', round2 ? '1' : '0');
  if (round2) assert.equal(manifest.version, '0.0.1');
  const onlineSmoke = ['refs/heads/engineering/0.0.1-round2-manual', 'refs/heads/engineering/windows-upstream-parity',
    'refs/heads/engineering/store-traditional-and-identity'].includes(process.env.GITHUB_REF);
  assert.equal(process.env.FOLIA_WINDOWS_SOURCE_PROFILE ?? 'local-only', onlineSmoke ? 'online-smoke' : 'local-only');
  assert.equal(process.env.FOLIA_BUNDLED_SOURCES, onlineSmoke ? 'qq,kugou,ytm' : '');
  assert.equal(process.env.FOLIA_LYRIC_FALLBACK_PLATFORMS, onlineSmoke ? 'qq,kugou,netease' : '');
  const [baseline, independent] = getFixtureIdentities();

  for (const identity of [baseline, independent]) {
    assert(!fs.existsSync(installLocation(identity)) && !fs.existsSync(expectedProfile(identity)), 'Existing profile or app; refusing the test');
    assert(['HKCU', 'HKLM'].every(hive => views.every(view => [false, true].every(type => !readRegistry(hive, identity.appId, view, type)))),
      'Existing installer registration; refusing the test');
  }
  const runnerTemp = process.env.RUNNER_TEMP;
  const root = fs.mkdtempSync(path.join(runnerTemp, 'folia-player-baseline-'));
  const output = path.join(runnerTemp, qualificationDirectoryName);
  assert(!fs.existsSync(output), 'Expected clean player build output directory');

  const baselineInstaller = await buildFixture(root, baseline);
  const { build, Platform, Arch } = require('electron-builder');
  const files = await build({
    projectDir: realProject,
    targets: Platform.WINDOWS.createTarget('nsis', Arch.x64),
    publish: 'never',
    config: {
      directories: { output },
      publish: null,
      win: { artifactName: 'folia-player-qualification.exe', signExecutable: false },
      nsis: { runAfterFinish: false },
    },
  });
  const installer = path.join(output, 'folia-player-qualification.exe');
  assert(files.some(file => path.resolve(file) === installer) && fs.existsSync(installer), 'Expected real qualification installer');
  console.log('PASS actual Folia installer built without publishing');
  runInstaller(baselineInstaller, ['/S', '/currentuser']);
  const baselineInstalled = validateInstalled(baseline);
  const older = launch(baseline, baselineInstalled.program, path.join(root, 'baseline.json'));
  let offlinePlaybackPassed = false;
  try {
    await older.ready();
    runInstaller(installer, ['/S', '/currentuser']);
    const installed = validateInstalled(independent, manifest.version);
    const { extractFile } = require('@electron/asar');
    const { createDesktopIdentity } = require('../../electron/desktopIdentity.cjs');
    const { createDistributionConfig } = require('../../electron/distribution.cjs');
    const archive = path.join(path.dirname(installed.program), 'resources', 'app.asar');
    const packaged = JSON.parse(extractFile(archive, 'package.json').toString('utf8'));
    assert.equal(createDesktopIdentity(packaged).appId, independent.appId);
    const builtins = onlineSmoke ? ['kugou', 'qq', 'ytm'] : [];
    assert.deepEqual(packaged.foliaBundledSources.slice().sort(), builtins);
    assert.deepEqual(packaged.foliaLyricFallbackPlatforms.slice().sort(),
      onlineSmoke ? ['kugou', 'netease', 'qq'] : []);
    if (onlineSmoke) {
      const builtinsPath = path.join(path.dirname(archive), 'builtin-mods');
      for (const id of builtins) {
        assert(fs.existsSync(path.join(builtinsPath, id, 'build.json')), 'Missing installed built-in module: ' + id);
      }
      console.log('PASS installed provider resources and lyric fallback allowlist match the online-smoke profile; no live service tested');
    }
    const runtime = createDistributionConfig(packaged);
    assert.deepEqual(runtime.repository, { owner: 'Chancecmh1019', repo: 'Folia' });
    assert.equal(runtime.releaseChannel('limo'), 'internal');
    console.log('PASS installed archive contains valid runtime metadata, updater disabled');

    const { _electron } = require('@playwright/test');
    let app;
    try {
      app = await _electron.launch({
        executablePath: installed.program,
        args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
        timeout: 90_000,
      });
    } catch (error) {
      // Keep the original test failure. On this fresh disposable runner, report only a
      // bounded startup error summary from the two app-owned synthetic log folders.
      printStartupErrorSummary(installed.program, expectedProfile(independent));
      throw error;
    }
    try {
      const renderer = await app.firstWindow({ timeout: 90_000 });
      await renderer.waitForFunction(() => location.protocol === 'file:'
        && window.electron?.platform === 'win32'
        && (document.getElementById('root')?.childElementCount ?? 0) > 0, undefined, { timeout: 60_000 });
      if (onlineSmoke) {
        await renderer.waitForFunction(() => document.documentElement.lang === 'zh-TW', undefined, { timeout: 20_000 });
        console.log('PASS fresh Windows profile renders Traditional Chinese');
      }
      const real = await app.evaluate(({ app }) => ({
        packaged: app.isPackaged, userData: app.getPath('userData'), sessionData: app.getPath('sessionData'),
      }));
      const profile = expectedProfile(independent);
      assert(real.packaged, 'Not the packaged application');
      assert.equal(path.normalize(real.userData).toLowerCase(), path.normalize(profile).toLowerCase());
      assert.equal(path.normalize(real.sessionData).toLowerCase(), path.join(profile, 'chromium-session').toLowerCase());
      fs.writeFileSync(path.join(profile, sentry), 'actual packaged-player data');
      assert.equal(older.child.exitCode, null, 'The baseline fixture stopped during the real launch');
      console.log('PASS installed real Folia rendered offline browser shell and used isolated app/session profiles');
      try {
        await exerciseOfflinePlayback(renderer, manifest.version);
        offlinePlaybackPassed = true;
        console.log('PASS installed player imported synthetic WAV/LRC, played, sought, updated the active lyric and paused');
      } catch (error) {
        if (!round2 || error?.name !== 'TimeoutError') throw error;
        console.error('Automated playback interaction timed out. Check playback on your device:', String(error.message).slice(0, 1400));
      }

    } finally {
      await app.close();
    }
    runInstaller(installed.uninstall, ['/S', '/currentuser']);
    await until(() => !fs.existsSync(installed.program) && !fs.existsSync(installed.shortcut)
      && views.every(view => [false, true].every(type => !readRegistry('HKCU', independent.appId, view, type))),
      'Packaged player uninstall did not finish');
    assert.equal(fs.readFileSync(path.join(expectedProfile(independent), sentry), 'utf8'), 'actual packaged-player data');
    assert.equal(older.child.exitCode, null);
    assert.equal(readMarker(baseline), baseline.appId);
    assert(fs.existsSync(baselineInstalled.program) && fs.existsSync(baselineInstalled.shortcut)
      && views.some(view => readRegistry('HKCU', baseline.appId, view)));
    console.log('PASS real Folia removed; baseline stayed active and both profiles survived');
  } finally {
    await older.stop();
  }
  if (round2) {
    const installerSha256 = require('node:crypto').createHash('sha256').update(fs.readFileSync(installer)).digest('hex');
    fs.writeFileSync(path.join(runnerTemp, 'folia-windows-round2-manual.json'), JSON.stringify({
      runId: process.env.GITHUB_RUN_ID, sha: process.env.GITHUB_SHA, version: manifest.version,
      scope: 'manual-test-only', baselineKind: 'synthetic-fixture', installedActualPlayer: true,
      preservedBothProfiles: true, offlinePlaybackPassed, installerSha256,
    }), { flag: 'wx' });
  }
  if (!offlinePlaybackPassed) return;
  fs.writeFileSync(path.join(runnerTemp, receipt), JSON.stringify({
    runId: process.env.GITHUB_RUN_ID,
    sha: process.env.GITHUB_SHA,
    installedActualPlayer: true,
    offlinePlaybackPassed: true,
    passed: true,
  }), { flag: 'wx' });
}

qualifyPlayer().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
