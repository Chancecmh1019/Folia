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
const priorVersion = '0.0.0';
const priorSentry = 'upgrade-profile-sentinel.txt';
const priorText = 'Synthetic pre-upgrade independent profile';

function assertPriorData(profile) {
  assert.equal(fs.readFileSync(path.join(profile, priorSentry), 'utf8'), priorText, 'Independent upgrade lost user data');
  assert.equal(fs.readFileSync(path.join(profile, 'chromium-session', priorSentry), 'utf8'), priorText,
    'Independent upgrade lost session data');
}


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
  assert.equal(process.env.FOLIA_BUNDLED_SOURCES, '');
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
  assert(require('semver').gt(manifest.version, priorVersion), 'Candidate must be newer than the synthetic starting version');
  const priorInstaller = await buildFixture(root, { ...independent, label: 'independent-prior' }, priorVersion);
  const { build, Platform, Arch } = require('electron-builder');
  const files = await build({
    projectDir: realProject,
    targets: Platform.WINDOWS.createTarget('nsis', Arch.x64),
    publish: 'never',
    config: {
      directories: { output },
      publish: null,
      win: { artifactName: 'folia-player-qualification.exe', signAndEditExecutable: false },
      nsis: { runAfterFinish: false },
    },
  });
  const installer = path.join(output, 'folia-player-qualification.exe');
  assert(files.some(file => path.resolve(file) === installer) && fs.existsSync(installer), 'Expected real qualification installer');
  console.log('PASS actual Folia installer built without publishing');
  runInstaller(baselineInstaller, ['/S', '/currentuser']);
  const baselineInstalled = validateInstalled(baseline);
  const older = launch(baseline, baselineInstalled.program, path.join(root, 'baseline.json'));
  try {
    await older.ready();
    runInstaller(priorInstaller, ['/S', '/currentuser']);
    const prior = validateInstalled(independent, priorVersion);
    const priorProcess = launch(independent, prior.program, path.join(root, 'independent-prior.json'));
    const priorProfile = expectedProfile(independent);
    try {
      await priorProcess.ready();
      fs.writeFileSync(path.join(priorProfile, priorSentry), priorText, { flag: 'wx' });
      fs.writeFileSync(path.join(priorProfile, 'chromium-session', priorSentry), priorText, { flag: 'wx' });
    } finally {
      await priorProcess.stop();
    }
    runInstaller(installer, ['/S', '/currentuser']);
    const installed = validateInstalled(independent, manifest.version);
    assert.equal(installed.program, prior.program, 'Upgrade changed the executable location');
    assert.equal(installed.shortcut, prior.shortcut, 'Upgrade changed the shortcut location');
    assertPriorData(priorProfile);
    assert.equal(older.child.exitCode, null, 'Upgrade interrupted the upstream surrogate');
    assert.equal(readMarker(baseline), baseline.appId);
    console.log('PASS upgraded synthetic prior independent NSIS fixture into the real local-only player without losing app or session data');
    const { extractFile } = require('@electron/asar');
    const { createDesktopIdentity } = require('../../electron/desktopIdentity.cjs');
    const { createDistributionConfig } = require('../../electron/distribution.cjs');
    const archive = path.join(path.dirname(installed.program), 'resources', 'app.asar');
    const packaged = JSON.parse(extractFile(archive, 'package.json').toString('utf8'));
    assert.equal(createDesktopIdentity(packaged).appId, independent.appId);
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
      await exerciseOfflinePlayback(renderer, manifest.version);
      assertPriorData(profile);
      console.log('PASS installed player imported synthetic WAV/LRC, played, sought, updated the active lyric and paused');

    } finally {
      await app.close();
    }
    runInstaller(installed.uninstall, ['/S', '/currentuser']);
    await until(() => !fs.existsSync(installed.program) && !fs.existsSync(installed.shortcut)
      && views.every(view => [false, true].every(type => !readRegistry('HKCU', independent.appId, view, type))),
      'Packaged player uninstall did not finish');
    assert.equal(fs.readFileSync(path.join(expectedProfile(independent), sentry), 'utf8'), 'actual packaged-player data');
    assertPriorData(priorProfile);
    assert.equal(older.child.exitCode, null);
    assert.equal(readMarker(baseline), baseline.appId);
    assert(fs.existsSync(baselineInstalled.program) && fs.existsSync(baselineInstalled.shortcut)
      && views.some(view => readRegistry('HKCU', baseline.appId, view)));
    console.log('PASS real Folia removed; baseline stayed active and both profiles survived');
  } finally {
    await older.stop();
  }
  fs.writeFileSync(path.join(runnerTemp, receipt), JSON.stringify({
    runId: process.env.GITHUB_RUN_ID,
    sha: process.env.GITHUB_SHA,
    installedActualPlayer: true,
    upgradedFromSyntheticIndependent: true,
    offlinePlaybackPassed: true,
    passed: true,
  }), { flag: 'wx' });
}

qualifyPlayer().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
