'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawn, spawnSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { getFixtureIdentities, buildFixture, fixtureVersion } = require('./build.cjs');

const allowedRepo = 'Chancecmh1019/Folia';
const registryRoot = String.raw`Software\Microsoft\Windows\CurrentVersion\Uninstall`;
const views = ['/reg:64', '/reg:32'];

function guardHostedWindows(env = process.env, platform = process.platform, arch = process.arch) {
  assert(platform === 'win32' && arch === 'x64' && env.GITHUB_ACTIONS === 'true'
    && env.RUNNER_ENVIRONMENT === 'github-hosted'
    && env.GITHUB_REPOSITORY === allowedRepo, 'Refusing fixture installs outside the authorized GitHub-hosted Windows runner');
  for (const name of ['RUNNER_TEMP', 'APPDATA', 'LOCALAPPDATA', 'SystemRoot']) {
    assert(env[name] && path.win32.isAbsolute(env[name]), `Missing absolute runner directory: ${name}`);
  }
}

const equalPath = (first, second) => path.normalize(first).toLowerCase() === path.normalize(second).toLowerCase();

function registryKey(hive, appId, uninstall = true) {
  // The same version-5 namespace the pinned electron-builder uses for NSIS (no custom GUID).
  const { UUID } = require('builder-util-runtime');
  const ns = UUID.parse('50e065bc-3134-11e6-9bab-38c9862bdaf3');
  return [hive, uninstall ? registryRoot : 'Software', UUID.v5(appId, ns)].join('\\');
}

function readRegistry(hive, appId, view, uninstall = true) {
  try {
    return execFileSync(path.join(process.env.SystemRoot, 'System32', 'reg.exe'),
      ['query', registryKey(hive, appId, uninstall), view], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 10_000 });
  } catch (error) {
    // A documented missing-key query returns exit 1. Other failures must not look like absence.
    if (error.status === 1 && /unable to find the specified registry key or value/i.test(String(error.stderr))) return null;
    throw error;
  }
}

function registryValue(data, field) {
  const row = data.split(/\r?\n/).find(line => line.trimStart().startsWith(field + ' '));
  const result = row?.trim().split(/\s+REG_SZ\s+/)[1];
  assert(result, `Missing installer registry value: ${field}`);
  return result.trim();
}

function installLocation(identity) {
  return path.join(process.env.LOCALAPPDATA, 'Programs', identity.installDirectory ?? identity.executableName ?? identity.productName);
}

function expectedProfile(identity) {
  return path.join(fs.realpathSync(process.env.APPDATA), identity.independent ? 'folia.app/folia' : identity.productName);
}

function validateInstalled(identity, version = fixtureVersion) {
  const rows = views.map(view => readRegistry('HKCU', identity.appId, view)).filter(Boolean);
  assert(rows.length, 'No matching per-user uninstall record');
  assert(views.every(view => [false, true].every(uninstall => !readRegistry('HKLM', identity.appId, view, uninstall))),
    'Fixture unexpectedly installed for all users');
  const root = installLocation(identity);
  const installRows = views.map(view => readRegistry('HKCU', identity.appId, view, false)).filter(Boolean);
  assert(installRows.length && installRows.every(row => equalPath(registryValue(row, 'InstallLocation'), root)),
    'Registry points outside the intended fixture directory');
  let uninstall;
  for (const row of rows) {
    assert.equal(registryValue(row, 'DisplayName'), `${identity.productName} ${version}`);
    const command = registryValue(row, 'QuietUninstallString');
    const match = /^"([^"]+)"\s+\/currentuser\s+\/S$/i.exec(command);
    assert(match, 'Unexpected uninstall command; not executing it');
    assert(equalPath(path.dirname(match[1]), root) && fs.existsSync(match[1])
      && equalPath(fs.realpathSync(path.dirname(match[1])), fs.realpathSync(root))
      && fs.lstatSync(match[1]).isFile(), 'Uninstaller is not a regular file in the known fixture directory');
    uninstall = match[1];
  }
  const program = path.join(root, (identity.executableName ?? identity.productName) + '.exe');
  const shortcut = path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs',
    ...(identity.menuCategory ? [identity.menuCategory] : []), (identity.shortcutName ?? identity.productName) + '.lnk');
  assert(fs.existsSync(program) && fs.existsSync(shortcut), 'Missing fixture executable or Start menu shortcut');
  return { program, shortcut, uninstall };
}

async function until(predicate, message, maxMs = 60_000) {
  const end = Date.now() + maxMs;
  while (Date.now() < end) {
    if (predicate()) return;
    await delay(150);
  }
  throw new Error(message);
}

function launch(identity, program, result) {
  const child = spawn(program, [`--fixture-result=${result}`], { windowsHide: true, stdio: 'ignore' });
  let failure;
  child.on('error', error => { failure = error; });
  return {
    child,
    async ready() {
      await until(() => {
        if (failure) throw failure;
        assert(child.exitCode === null, `Fixture process exited early: ${child.exitCode}`);
        return fs.existsSync(result);
      }, 'Electron profile probe did not report ready');
      const status = JSON.parse(fs.readFileSync(result, 'utf8'));
      const profile = expectedProfile(identity);
      assert(equalPath(status.userData, profile), 'Unexpected Electron userData');
      assert(equalPath(status.sessionData, identity.independent ? path.join(profile, 'chromium-session') : profile), 'Unexpected Electron sessionData');
      assert.equal(status.appId, identity.appId);
      assert.equal(readMarker(identity), identity.appId);
    },
    async stop() {
      if (child.exitCode !== null || failure) return;
      fs.writeFileSync(result + '.stop', '');
      try {
        await until(() => child.exitCode !== null || !!failure, 'Fixture did not stop', 10_000);
        assert.equal(child.exitCode, 0);
      } catch (error) {
        child.kill();
        throw error;
      }
    },
  };
}

const readMarker = identity => fs.readFileSync(path.join(expectedProfile(identity), 'fixture-sentinel.txt'), 'utf8');
const runInstaller = (program, args) => execFileSync(program, args, { windowsHide: true, stdio: 'pipe', timeout: 120_000 });

async function verifyCoexistence() {
  guardHostedWindows();
  const [baseline, independent] = getFixtureIdentities();
  for (const identity of [baseline, independent]) {
    assert(!fs.existsSync(installLocation(identity)) && !fs.existsSync(expectedProfile(identity)), 'Existing app/profile found; refusing to touch it');
    assert(['HKCU', 'HKLM'].every(hive => views.every(view => [false, true].every(uninstall => !readRegistry(hive, identity.appId, view, uninstall)))),
      'Existing uninstall registration found; refusing to touch it');
  }
  const root = fs.mkdtempSync(path.join(fs.realpathSync(process.env.RUNNER_TEMP), 'folia-coexistence-'));
  const fixtures = [];
  try {
    const built = [];
    for (const identity of [baseline, independent]) built.push({ identity, installer: await buildFixture(root, identity) });
    for (const { identity, installer } of built) {
      runInstaller(installer, ['/S', '/currentuser']);
      const installed = validateInstalled(identity);
      const processProbe = launch(identity, installed.program, path.join(root, identity.label + '.json'));
      fixtures.push({ identity, installed, processProbe });
      await processProbe.ready();
      console.log(`PASS ${identity.label}: per-user registry, shortcut, Electron launch, userData/sessionData`);
    }
    const [older, newer] = fixtures;
    assert(older.processProbe.child.exitCode === null && newer.processProbe.child.exitCode === null,
      'Both profile fixtures must stay active simultaneously');
    // NSIS's ordinary launcher returns before its child finishes. A validated
    // copy with _?= supplies an actual return code and can delete the installed copy.
    const probePath = path.join(root, 'independent-uninstall-probe.exe');
    fs.copyFileSync(newer.installed.uninstall, probePath, fs.constants.COPYFILE_EXCL);
    const uninstallerStatus = () => {
      const result = spawnSync(probePath,
        ['/S', '/currentuser', '_?=' + path.dirname(newer.installed.program)], {
          argv0: '"' + probePath + '"',
          windowsVerbatimArguments: true, windowsHide: true, stdio: 'pipe', timeout: 45_000,
        });
      assert.ifError(result.error);
      return result.status;
    };
    assert.equal(uninstallerStatus(), 2, 'A running Folia installation must not be removed');
    assert(older.processProbe.child.exitCode === null && newer.processProbe.child.exitCode === null,
      'A blocked uninstall must leave both running editions intact');
    assert(fs.existsSync(newer.installed.program), 'A blocked uninstall must leave the executable intact');
    await newer.processProbe.stop();
    assert.equal(uninstallerStatus(), 0, 'Uninstall must succeed after the target closes, even while the other edition is open');
    await until(() => !fs.existsSync(newer.installed.program)
      && !fs.existsSync(newer.installed.shortcut)
      && views.every(view => [false, true].every(uninstall => !readRegistry('HKCU', independent.appId, view, uninstall))),
    'Independent fixture uninstall did not finish');
    assert(older.processProbe.child.exitCode === null, 'Uninstall interrupted baseline');
    assert(fs.existsSync(older.installed.program) && fs.existsSync(older.installed.shortcut));
    assert(views.some(view => readRegistry('HKCU', baseline.appId, view)));
    assert.equal(readMarker(baseline), baseline.appId);
    assert.equal(readMarker(independent), independent.appId);
    console.log('PASS removed the independent fixture only; both synthetic profiles retained');
  } finally {
    // This disposable runner cleans up its own synthetic installed fixtures and profiles.
    await Promise.all(fixtures.map(({ processProbe }) => processProbe.stop()));
  }
  // A separate CI step requires this receipt even if a build tool exits the process with code 0.
  fs.writeFileSync(path.join(process.env.RUNNER_TEMP, 'folia-windows-fixture-result.json'), JSON.stringify({
    runId: process.env.GITHUB_RUN_ID,
    sha: process.env.GITHUB_SHA,
    installedFixtures: fixtures.length,
    passed: true,
  }), { flag: 'wx' });
}

if (require.main === module) {
  verifyCoexistence().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { guardHostedWindows, validateInstalled, launch, runInstaller, until, readRegistry, views, installLocation, expectedProfile, readMarker };
