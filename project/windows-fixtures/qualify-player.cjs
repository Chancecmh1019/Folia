'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { guardHostedWindows, validateInstalled, launch, runInstaller, until, readRegistry, views, installLocation, expectedProfile, readMarker } = require('./run.cjs');
const { getFixtureIdentities, buildFixture } = require('./build.cjs');
const { qualificationDirectoryName } = require('../../build/desktopIdentityGate.cjs');
const manifest = require('../../package.json');

const realProject = path.resolve(__dirname, '../..');
const receipt = 'folia-windows-player-result.json';
const sentry = 'qualification-sentinel.txt';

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
    runInstaller(installer, ['/S', '/currentuser']);
    const installed = validateInstalled(independent, manifest.version);

    const { _electron } = require('@playwright/test');
    const app = await _electron.launch({
      executablePath: installed.program,
      args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
      timeout: 90_000,
    });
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
  fs.writeFileSync(path.join(runnerTemp, receipt), JSON.stringify({
    runId: process.env.GITHUB_RUN_ID,
    sha: process.env.GITHUB_SHA,
    installedActualPlayer: true,
    passed: true,
  }), { flag: 'wx' });
}

qualifyPlayer().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
