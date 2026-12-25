'use strict';

const { verifyInstalledSourceInventory } = require('../installed-source-inventory.cjs');

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const path = require('node:path');
const { assertDistinctFixtureDestinations, guardHostedWindows, validateInstalled, launch, runInstaller, until, readRegistry, views, installLocation, expectedProfile, readMarker } = require('./run.cjs');
const { getFixtureIdentities, buildFixture } = require('./build.cjs');
const { exerciseOfflinePlayback } = require('./offline-playback.cjs');
const { sourceProfile } = require('./source-profile.cjs');
const { qualificationDirectoryName } = require('../../build/desktopIdentityGate.cjs');
const manifest = require('../../package.json');

const realProject = path.resolve(__dirname, '../..');
const receipt = 'folia-windows-player-result.json';
const sentry = 'qualification-sentinel.txt';

async function sha256(file) {
  const digest = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) digest.update(chunk);
  return digest.digest('hex');
}

// Stage only the exact installer exercised above, after it passes. No Release or tag.
async function stageVerifiedInstaller(installer, runnerTemp, proof, installerSha256) {
  assert.match(proof.sha, /^[a-f0-9]{40}$/);
  assert.match(proof.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
  assert.match(installerSha256, /^[a-f0-9]{64}$/);
  const stage = path.join(runnerTemp, 'folia-windows-branding-manual');
  fs.mkdirSync(stage);
  const name = `Folia-${proof.version}-windows-x64-manual.exe`;
  const copy = path.join(stage, name);
  fs.copyFileSync(installer, copy, fs.constants.COPYFILE_EXCL);
  assert.equal(await sha256(copy), installerSha256, 'Staged installer differs from tested bytes');
  fs.writeFileSync(path.join(stage, 'SHA256SUMS.txt'), `${installerSha256}  ${name}\n`, { flag: 'wx' });
  fs.writeFileSync(path.join(stage, 'SOURCE_COMMIT'), `${proof.sha}\n`, { flag: 'wx' });
  fs.writeFileSync(path.join(stage, 'DISTRIBUTION_VERSION'), `${proof.version}\n`, { flag: 'wx' });
  fs.writeFileSync(path.join(stage, 'folia-windows-manual.json'), JSON.stringify({
    ...proof, scope: 'manual-test-only', baselineKind: 'synthetic-fixture', installerSha256,
  }, null, 2) + '\n', { flag: 'wx' });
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
  const { expandedSmoke, onlineSmoke, profile: sourceMode, sources, fallback } = sourceProfile(process.env.GITHUB_REF);
  assert.equal(process.env.FOLIA_WINDOWS_SOURCE_PROFILE ?? 'local-only', sourceMode);
  assert.equal(process.env.FOLIA_BUNDLED_SOURCES, sources);
  assert.equal(process.env.FOLIA_LYRIC_FALLBACK_PLATFORMS, fallback);
  const [baseline, independent] = getFixtureIdentities();
  assertDistinctFixtureDestinations(baseline, independent);

  for (const identity of [baseline, independent]) {
    assert(!fs.existsSync(installLocation(identity)) && !fs.existsSync(expectedProfile(identity)), 'Existing profile or app; refusing the test');
    assert(['HKCU', 'HKLM'].every(hive => views.every(view => [false, true].every(type => !readRegistry(hive, identity.appId, view, type)))),
      'Existing installer registration; refusing the test');
  }
  const runnerTemp = process.env.RUNNER_TEMP;
  const root = fs.mkdtempSync(path.join(runnerTemp, 'folia-player-baseline-'));
  const legacy = path.join(path.dirname(expectedProfile(independent)), 'folia-player');
  assert(!fs.existsSync(legacy), 'Existing legacy profile; refusing qualification');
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
  const installerSha256 = expandedSmoke ? await sha256(installer) : null;
  console.log('PASS actual Folia installer built without publishing');
  runInstaller(baselineInstaller, ['/S', '/currentuser']);
  const baselineInstalled = validateInstalled(baseline);
  const older = launch(baseline, baselineInstalled.program, path.join(root, 'baseline.json'));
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
    assert.equal(packaged.version, manifest.version);
    assert.equal(packaged.productName, 'Folia Player');
    const desktop = execFileSync('powershell.exe', ['-NoProfile', '-Command', "[Environment]::GetFolderPath('DesktopDirectory')"], { encoding: 'utf8' }).trim();
    const desktopShortcut = path.join(desktop, 'Folia Player.lnk');
    assert(fs.existsSync(desktopShortcut), 'Missing Folia Player desktop shortcut');
    const builtins = sources.split(',').filter(Boolean).sort();
    assert.deepEqual(packaged.foliaBundledSources.slice().sort(), builtins);
    assert.deepEqual(packaged.foliaLyricFallbackPlatforms.slice().sort(),
      onlineSmoke ? ['kugou', 'netease', 'qq'] : []);
    if (onlineSmoke) {
      const builtinsPath = path.join(path.dirname(archive), 'builtin-mods');
      for (const id of builtins) {
        assert(fs.existsSync(path.join(builtinsPath, id, 'build.json')), 'Missing installed built-in module: ' + id);
      }
      console.log('PASS installed provider resources and lyric fallback allowlist match the selected offline fixture profile; no live service tested');
    }
    const inventory = verifyInstalledSourceInventory(path.dirname(archive), builtins);
    console.log('Windows installed source inventory:', JSON.stringify(inventory));
    const runtime = createDistributionConfig(packaged);
    assert.deepEqual(runtime.repository, { owner: 'Chancecmh1019', repo: 'Folia' });
    assert.equal(runtime.releaseChannel('limo'), 'internal');
    console.log('PASS installed archive contains valid runtime metadata, updater disabled');

    fs.mkdirSync(legacy);
    fs.writeFileSync(path.join(legacy, 'dev-one-sentinel.txt'), 'dev.1 data');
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
        // A new desktop profile follows the runner's browser language. Verify that
        // before checking that a saved Traditional Chinese choice overrides it.
        const fresh = await renderer.evaluate(() => ({
          requested: navigator.languages?.[0] ?? navigator.language,
          preference: localStorage.getItem('folia_app_language'),
          rendered: document.documentElement.lang,
        }));
        const primary = fresh.requested?.trim().toLowerCase().split(/[-_]/)[0];
        const expected = primary === 'zh' ? 'zh-TW' : primary === 'ja' || primary === 'ko' ? primary : 'en';
        assert(fresh.preference === null || fresh.preference === 'system',
          'Expected an unconfigured language preference on the fresh Windows profile');
        assert.equal(fresh.rendered, expected, 'Fresh Windows profile must follow the system language');
        console.log(`PASS fresh Windows profile follows the system language (${fresh.rendered})`);

        await renderer.evaluate(() => localStorage.setItem('folia_app_language', 'zh-TW'));
        await renderer.reload({ waitUntil: 'domcontentloaded' });
        await renderer.waitForFunction(() => document.documentElement.lang === 'zh-TW'
          && (document.getElementById('root')?.childElementCount ?? 0) > 0, undefined, { timeout: 20_000 });
        console.log('PASS saved Traditional Chinese preference renders after reload');
      }
      const real = await app.evaluate(({ app }) => ({
        packaged: app.isPackaged, version: app.getVersion(), userData: app.getPath('userData'), sessionData: app.getPath('sessionData'),
      }));
      const profile = expectedProfile(independent);
      assert(real.packaged, 'Not the packaged application');
      assert.equal(real.version, manifest.version);
      assert.equal(path.normalize(real.userData).toLowerCase(), path.normalize(profile).toLowerCase());
      assert.equal(path.normalize(real.sessionData).toLowerCase(), path.join(profile, 'chromium-session').toLowerCase());
      assert.equal(fs.existsSync(legacy), false);
      assert.equal(fs.readFileSync(path.join(profile, 'dev-one-sentinel.txt'), 'utf8'), 'dev.1 data');
      fs.writeFileSync(path.join(profile, sentry), 'actual packaged-player data');
      assert.equal(older.child.exitCode, null, 'The baseline fixture stopped during the real launch');
      console.log('PASS installed real Folia rendered offline browser shell and used isolated app/session profiles');
      await exerciseOfflinePlayback(renderer, manifest.version, {
        checkBackgroundPlayback: async () => {
          const prefs = await renderer.evaluate(() => window.electron.getSettings());
          assert.equal(prefs.CLOSE_TO_TRAY, true, 'Windows fresh profile should keep playing on close');
          const native = await app.browserWindow(renderer);
          const audioPosition = () => renderer.evaluate(() => {
            const audio = [...document.querySelectorAll('audio[data-playback-deck]')]
              .find(deck => !deck.paused && deck.currentTime > 0);
            return audio && { src: audio.currentSrc, time: audio.currentTime };
          });
          for (const method of ['app close control', 'native window close']) {
            const start = await audioPosition();
            assert(start?.src, 'Synthetic track was not playing before close');
            if (method === 'app close control') {
              assert(await renderer.evaluate(() => window.electron.closeWindow()));
            } else {
              await native.evaluate(win => { win.close(); });
            }
            await until(() => native.evaluate(win => !win.isDestroyed() && (!win.isVisible() || win.isMinimized())),
              'Close did not hide/minimize the existing window', 5_000);
            await renderer.waitForFunction(({ src, time }) => [...document.querySelectorAll('audio[data-playback-deck]')]
              .some(audio => audio.currentSrc === src && !audio.paused && audio.currentTime > time + 0.25),
            start, { timeout: 5_000, polling: 150 });
            await native.evaluate(win => { if (win.isMinimized()) win.restore(); win.show(); win.focus(); });
            console.log(`PASS Windows ${method} kept the same audio deck playing while hidden`);
          }
          await native.dispose();
        },
      });
      console.log('PASS installed player imported synthetic WAV/LRC, played, sought, updated the active lyric and paused');

    } finally {
      await app.close();
    }
    runInstaller(installed.uninstall, ['/S', '/currentuser']);
    await until(() => !fs.existsSync(installed.program) && !fs.existsSync(installed.shortcut) && !fs.existsSync(desktopShortcut)
      && views.every(view => [false, true].every(type => !readRegistry('HKCU', independent.appId, view, type))),
      'Packaged player uninstall did not finish');
    assert(!fs.existsSync(expectedProfile(independent)), 'Uninstall left the Folia Player profile');
    assert.equal(older.child.exitCode, null);
    assert.equal(readMarker(baseline), baseline.appId);
    assert(fs.existsSync(baselineInstalled.program) && fs.existsSync(baselineInstalled.shortcut)
      && views.some(view => readRegistry('HKCU', baseline.appId, view)));
    console.log('PASS real Folia removed; baseline stayed active and the Folia Player profile was removed');
  } finally {
    await older.stop();
  }
  const proof = {
    runId: process.env.GITHUB_RUN_ID,
    sha: process.env.GITHUB_SHA,
    version: manifest.version,
    installedActualPlayer: true,
    offlinePlaybackPassed: true,
    backgroundPlaybackPassed: true,
    preservedBaselineProfile: true,
    removedPlayerProfile: true,
    passed: true,
  };
  if (expandedSmoke) await stageVerifiedInstaller(installer, runnerTemp, proof, installerSha256);
  fs.writeFileSync(path.join(runnerTemp, receipt), JSON.stringify(proof), { flag: 'wx' });
}

qualifyPlayer().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
