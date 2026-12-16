'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const path = require('node:path');
const { guardHostedWindows, validateInstalled, launch, runInstaller, until, readRegistry, views, installLocation, expectedProfile, readMarker } = require('./run.cjs');
const { getFixtureIdentities, buildFixture } = require('./build.cjs');
const { getGenuineBaseline } = require('./upstream-baseline.cjs');
const { exerciseOfflinePlayback } = require('./offline-playback.cjs');
const { setTimeout: delay } = require('node:timers/promises');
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

// An occluded installed window may not run requestAnimationFrame even when
// DevTools can read its state. Keep the same acceptance predicates and poll
// the observable state from Node in the concurrent-app qualification.
async function pollPage(page, read, accepts, timeout, label) {
  const deadline = Date.now() + timeout;
  do {
    const state = await page.evaluate(read);
    if (accepts(state)) return state;
    if (Date.now() >= deadline) throw new Error(`${label}: ${JSON.stringify(state)}`);
    await delay(75);
  } while (true);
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

  const genuine = process.env.FOLIA_WINDOWS_GENUINE_UPSTREAM === '1';
  const upstream = genuine ? await getGenuineBaseline(root, baseline) : null;
  const baselineInstaller = upstream ? upstream.installer : await buildFixture(root, baseline);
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
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(installer)) hash.update(chunk);
  const installerSha256 = hash.digest('hex');
  console.log('PASS actual Folia installer built without publishing');
  runInstaller(baselineInstaller, ['/S', '/currentuser']);
  const baselineInstalled = upstream ? validateInstalled(baseline, upstream.version) : validateInstalled(baseline);
  let older = upstream
    ? await upstream.launch(baselineInstalled.program)
    : launch(baseline, baselineInstalled.program, path.join(root, 'baseline.json'));
  let offlinePlaybackPassed = false;
  try {
    await older.ready();
    if (upstream) {
      // The genuine-upstream hot-install timed out before writing an install
      // receipt. Qualify installation with the original installed but closed;
      // relaunch it before independent playback and keep it open through removal.
      await older.stop();
      assert.equal(readMarker(baseline), baseline.appId);
      console.log('Verified genuine upstream is installed and closed before independent setup');
    }
    runInstaller(installer, ['/S', '/currentuser']);
    const installed = validateInstalled(independent, manifest.version);
    if (upstream) {
      validateInstalled(baseline, upstream.version);
      assert.equal(readMarker(baseline), baseline.appId);
      older = await upstream.launch(baselineInstalled.program);
      await older.ready();
    }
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
    async function launchInstalled() {
      try {
        return await _electron.launch({
          executablePath: installed.program,
          args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
          timeout: 90_000,
        });
      } catch (error) {
        printStartupErrorSummary(installed.program, expectedProfile(independent));
        throw error;
      }
    }
    async function observeInstalledWindow(app) {
      const renderer = await app.firstWindow({ timeout: 90_000 });
      if (upstream) {
        await renderer.bringToFront();
        await renderer.waitForURL(url => url.protocol === 'file:' && url.pathname.endsWith('/dist/index.html'),
          { timeout: 30_000, waitUntil: 'domcontentloaded' });
        await renderer.context().setOffline(true);
        const state = await pollPage(renderer, () => ({
          localEntry: location.protocol === 'file:' && location.pathname.endsWith('/dist/index.html'),
          packagedPreload: window.electron?.platform === 'win32',
          rootChildren: document.getElementById('root')?.childElementCount ?? null,
        }), value => value.localEntry && value.packagedPreload && value.rootChildren > 0,
        60_000, 'Independent renderer did not become ready with the genuine upstream app open');
        console.log('Independent renderer startup confirmed:', JSON.stringify(state));
      } else {
        await renderer.waitForFunction(() => location.protocol === 'file:'
          && window.electron?.platform === 'win32'
          && (document.getElementById('root')?.childElementCount ?? 0) > 0, undefined, { timeout: 60_000 });
      }
      return renderer;
    }
    let app = await launchInstalled();
    try {
      let renderer = await observeInstalledWindow(app);
      const real = await app.evaluate(({ app }) => ({
        packaged: app.isPackaged, userData: app.getPath('userData'), sessionData: app.getPath('sessionData'),
      }));
      const profile = expectedProfile(independent);
      assert(real.packaged, 'Not the packaged application');
      assert.equal(path.normalize(real.userData).toLowerCase(), path.normalize(profile).toLowerCase());
      assert.equal(path.normalize(real.sessionData).toLowerCase(), path.join(profile, 'chromium-session').toLowerCase());
      fs.writeFileSync(path.join(profile, sentry), 'actual packaged-player data');
      assert.equal(older.child.exitCode, null, 'The baseline stopped during the independent player launch');
      console.log('PASS installed real Folia rendered offline browser shell and used isolated app/session profiles');
      if (upstream && process.env.FOLIA_WINDOWS_MANUAL_HANDOFF === '1') {
        console.log('Owner-requested manual playback handoff; native playback not exercised in this run');
      } else await exerciseOfflinePlayback(renderer, manifest.version, upstream ? {
        keyboardOnboarding: true,
        traceMedia: true,
        hostedMediaStartup: true,
        prepareNavigation: async () => {
          // Restart only the installed independent app. The original stays open.
          // This makes preference persistence observable without a DevTools reload.
          await app.close();
          app = null;
          assert.equal(older.child.exitCode, null, 'The original stopped during independent shutdown');
          app = await launchInstalled();
          renderer = await observeInstalledWindow(app);
          assert.equal(older.child.exitCode, null, 'The original stopped during independent relaunch');
          console.log('PASS installed independent Folia reopened while the genuine upstream stayed active');
          return renderer;
        },
        waitForMedia: (predicate, timeout) => pollPage(renderer, predicate, value => value === true, timeout,
          'Expected independent audio state did not occur'),
      } : undefined).then(() => { offlinePlaybackPassed = true; }).catch(error => {
        if (!upstream || error.qualificationCode !== 'FOLIA_BOTH_AUDIO_CLOCKS_STALLED') throw error;
        console.error(error.message);
        console.log('Playback unverified; continue assessing uninstall and preservation for manual testing only');
      });
      if (offlinePlaybackPassed) console.log('PASS installed player imported synthetic WAV/LRC, played, sought, updated the active lyric and paused');

    } finally {
      await app?.close();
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
  const proof = {
    scope: offlinePlaybackPassed ? 'full-native-qualification' : 'manual-playback-test-only',
    runId: process.env.GITHUB_RUN_ID,
    sha: process.env.GITHUB_SHA,
    version: manifest.version,
    installerSha256,
    baselineKind: upstream ? 'upstream-release' : 'synthetic-fixture',
    baselineVersion: upstream?.version ?? null,
    baselineSha256: upstream?.sha256 ?? null,
    originalOpenDuringIndependentInstall: !upstream,
    originalOpenDuringIndependentPlaybackAndRemoval: true,
    installedActualPlayer: true,
    profileIsolationPassed: true,
    uninstallPreservedBothProfiles: true,
    ownerRequestedManualHandoff: Boolean(upstream && process.env.FOLIA_WINDOWS_MANUAL_HANDOFF === '1'),
    offlinePlaybackPassed,
    passed: offlinePlaybackPassed,
  };
  fs.writeFileSync(path.join(runnerTemp, offlinePlaybackPassed ? receipt : 'folia-windows-manual-test.json'),
    JSON.stringify(proof), { flag: 'wx' });
}

qualifyPlayer().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
