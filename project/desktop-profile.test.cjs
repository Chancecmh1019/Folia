const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { configureDesktopProfile } = require('../electron/desktopProfile.cjs');
const manifest = require('../package.json');

function fixture(t, ready = false) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'folia-profile-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const upstream = path.join(root, 'folia-major');
  fs.mkdirSync(upstream);
  const preserved = path.join(upstream, 'config.json');
  fs.writeFileSync(preserved, '{"upstream":true}');
  const calls = [];
  const app = {
    isReady: () => ready,
    getPath: (name) => {
      assert.equal(name, 'appData');
      return root;
    },
    setPath: (...args) => calls.push(args),
  };
  return { root, upstream, preserved, calls, app };
}

test('sets separate settings and Chromium directories without reading or replacing upstream settings', (t) => {
  const { root, preserved, calls, app } = fixture(t);
  const oldProfile = path.join(root, 'chancecmh1019-folia');
  fs.mkdirSync(oldProfile);
  const sameName = path.join(root, 'Folia');
  fs.mkdirSync(sameName);
  fs.writeFileSync(path.join(sameName, 'upstream.txt'), 'same display name');
  const oldSettings = path.join(oldProfile, 'config.json');
  fs.writeFileSync(oldSettings, '{"oldTestBuild":true}');
  const result = configureDesktopProfile(app);
  const userData = path.join(root, 'Folia Player');
  const sessionData = path.join(userData, 'chromium-session');
  assert.deepEqual(result, { userData, sessionData });
  assert.deepEqual(calls, [['userData', userData], ['sessionData', sessionData]]);
  const config = path.join(userData, 'config.json');
  fs.writeFileSync(config, '{"independent":true}');
  assert.deepEqual(configureDesktopProfile(app), result);
  assert.equal(fs.readFileSync(config, 'utf8'), '{"independent":true}');
  assert.equal(fs.readFileSync(preserved, 'utf8'), '{"upstream":true}');
  assert.equal(fs.readFileSync(oldSettings, 'utf8'), '{"oldTestBuild":true}');
  assert.equal(fs.readFileSync(path.join(sameName, 'upstream.txt'), 'utf8'), 'same display name');
});

test('rejects a linked profile or linked session directory before accepting either path', (t) => {
  const { root, upstream, preserved, calls, app } = fixture(t);
  const userData = path.join(root, 'Folia Player');
  fs.symlinkSync(upstream, userData, 'junction');
  assert.throws(() => configureDesktopProfile(app), /not a regular directory/);
  fs.unlinkSync(userData);
  fs.mkdirSync(userData);
  fs.symlinkSync(upstream, path.join(userData, 'chromium-session'), 'junction');
  assert.throws(() => configureDesktopProfile(app), /not a regular directory/);
  assert.deepEqual(calls, []);
  assert.equal(fs.readFileSync(preserved, 'utf8'), '{"upstream":true}');
});

for (const [version, directory] of [['dev.1', 'folia-player'], ['dev.2', 'Folia']]) {
test('moves ' + version + ' settings, cache and the Chromium session together exactly once', (t) => {
  const { root, app } = fixture(t);
  const legacy = path.join(root, directory);
  for (const folder of ['media-cache', 'chromium-session']) fs.mkdirSync(path.join(legacy, folder), { recursive: true });
  for (const file of ['config.json', 'media-cache/fixture', 'chromium-session/fixture']) fs.writeFileSync(path.join(legacy, file), file);
  const migrated = configureDesktopProfile(app);
  assert.equal(migrated.userData, path.join(root, 'Folia Player'));
  assert.equal(fs.existsSync(legacy), false);
  for (const file of ['config.json', 'media-cache/fixture', 'chromium-session/fixture']) {
    assert.equal(fs.readFileSync(path.join(migrated.userData, file), 'utf8'), file);
  }
  assert.deepEqual(configureDesktopProfile(app), migrated);
});
}

test('keeps distinct profiles intact when both directory names already exist', (t) => {
  const { root, app } = fixture(t);
  const profiles = ['Folia Player', 'Folia', 'folia-player'];
  for (const name of profiles) {
    fs.mkdirSync(path.join(root, name));
    fs.writeFileSync(path.join(root, name, 'config.json'), name);
  }
  assert.equal(configureDesktopProfile(app).userData, path.join(root, 'Folia Player'));
  for (const name of profiles) assert.equal(fs.readFileSync(path.join(root, name, 'config.json'), 'utf8'), name);
});

test('does not adopt a linked legacy profile or move a linked legacy session', (t) => {
  const { root, app, upstream, calls } = fixture(t);
  const legacy = path.join(root, 'folia-player');
  fs.symlinkSync(upstream, legacy, 'junction');
  assert.throws(() => configureDesktopProfile(app), /not a regular directory/);
  fs.unlinkSync(legacy);
  fs.mkdirSync(legacy);
  fs.symlinkSync(upstream, path.join(legacy, 'chromium-session'), 'junction');
  assert.throws(() => configureDesktopProfile(app), /not a regular directory/);
  assert.equal(fs.existsSync(path.join(root, 'Folia Player')), false);
  assert.deepEqual(calls, []);
});

test('rejects profile changes after Electron ready', (t) => {
  const { app, calls } = fixture(t, true);
  assert.throws(() => configureDesktopProfile(app), /before Electron is ready/);
  assert.deepEqual(calls, []);
});

test('main process sets paths before constructing app integrations; uninstall removes the current profile', () => {
  const main = fs.readFileSync(path.join(__dirname, '../electron/main.cjs'), 'utf8');
  const configure = main.indexOf("require('./desktopProfile.cjs').configureDesktopProfile(app)");
  assert(configure >= 0 && configure < main.indexOf("require('electron-store')"));
  assert.equal(manifest.build.nsis.deleteAppDataOnUninstall, true);
  const nsis = fs.readFileSync(path.join(__dirname, '../build/installer.nsh'), 'utf8');
  assert.doesNotMatch(nsis, /!macro\s+customUnInstall|RMDir\b[^\r\n]*\$APPDATA/i);
});

test('Windows installer qualification rejects two fixtures sharing any destination', (t) => {
  const { root } = fixture(t);
  const { getFixtureIdentities } = require('./windows-fixtures/build.cjs');
  const { assertDistinctFixtureDestinations } = require('./windows-fixtures/run.cjs');
  const saved = [process.env.APPDATA, process.env.LOCALAPPDATA];
  t.after(() => {
    for (const [index, key] of ['APPDATA', 'LOCALAPPDATA'].entries()) {
      if (saved[index] === undefined) delete process.env[key];
      else process.env[key] = saved[index];
    }
  });
  process.env.APPDATA = root;
  process.env.LOCALAPPDATA = root;
  const [baseline, independent] = getFixtureIdentities();
  assert.doesNotThrow(() => assertDistinctFixtureDestinations(baseline, independent));
  assert.throws(() => assertDistinctFixtureDestinations({ ...baseline, executableName: 'Folia Player' }, independent), /overwrite the same installation/);
  assert.throws(() => assertDistinctFixtureDestinations({ ...baseline, independent: true }, independent), /share one profile/);
});
