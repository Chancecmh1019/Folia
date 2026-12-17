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
  const upstream = path.join(root, 'Folia');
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
  const oldSettings = path.join(oldProfile, 'config.json');
  fs.writeFileSync(oldSettings, '{"oldTestBuild":true}');
  const result = configureDesktopProfile(app);
  const userData = path.join(root, 'folia.app', 'folia');
  const sessionData = path.join(userData, 'chromium-session');
  assert.deepEqual(result, { userData, sessionData });
  assert.deepEqual(calls, [['userData', userData], ['sessionData', sessionData]]);
  const config = path.join(userData, 'config.json');
  fs.writeFileSync(config, '{"independent":true}');
  assert.deepEqual(configureDesktopProfile(app), result);
  assert.equal(fs.readFileSync(config, 'utf8'), '{"independent":true}');
  assert.equal(fs.readFileSync(preserved, 'utf8'), '{"upstream":true}');
  assert.equal(fs.readFileSync(oldSettings, 'utf8'), '{"oldTestBuild":true}');
});

test('fresh profiles use Folia and reopen only the profile we created', (t) => {
  const { root, upstream, preserved, app } = fixture(t);
  fs.unlinkSync(preserved);
  fs.rmdirSync(upstream);
  const first = configureDesktopProfile(app);
  assert.equal(first.userData, path.join(root, 'Folia'));
  assert.equal(first.sessionData, path.join(root, 'Folia', 'chromium-session'));
  assert.deepEqual(configureDesktopProfile(app), first);
});

test('an existing namespaced profile stays in place even on a machine without an upstream install', (t) => {
  const { root, upstream, preserved, app } = fixture(t);
  fs.unlinkSync(preserved);
  fs.rmdirSync(upstream);
  const previous = path.join(root, 'folia.app', 'folia');
  fs.mkdirSync(previous, { recursive: true });
  fs.writeFileSync(path.join(previous, 'config.json'), 'existing data');
  assert.equal(configureDesktopProfile(app).userData, previous);
  assert.equal(fs.readFileSync(path.join(previous, 'config.json'), 'utf8'), 'existing data');
  assert.equal(fs.existsSync(upstream), false);
});

test('keeps existing credential and library paths when both independent profiles exist', t => {
  const { root, app } = fixture(t);
  const next = configureDesktopProfile(app);
  fs.writeFileSync(path.join(next.userData, 'config.json'), 'new settings');
  const legacy = path.join(root, 'folia-player');
  fs.mkdirSync(legacy);
  fs.writeFileSync(path.join(legacy, 'config.json'), 'old settings');
  assert.equal(configureDesktopProfile(app).userData, legacy);
  assert.equal(fs.readFileSync(path.join(legacy, 'config.json'), 'utf8'), 'old settings');
  assert.equal(fs.readFileSync(path.join(next.userData, 'config.json'), 'utf8'), 'new settings');
});

test('rejects a linked profile or linked session directory before accepting either path', (t) => {
  const { root, upstream, preserved, calls, app } = fixture(t);
  const userData = path.join(root, 'folia-player');
  fs.symlinkSync(upstream, userData, 'junction');
  assert.throws(() => configureDesktopProfile(app), /not a regular directory/);
  fs.unlinkSync(userData);
  fs.mkdirSync(userData);
  fs.symlinkSync(upstream, path.join(userData, 'chromium-session'), 'junction');
  assert.throws(() => configureDesktopProfile(app), /not a regular directory/);
  assert.deepEqual(calls, []);
  assert.equal(fs.readFileSync(preserved, 'utf8'), '{"upstream":true}');
});

test('rejects profile changes after Electron ready', (t) => {
  const { app, calls } = fixture(t, true);
  assert.throws(() => configureDesktopProfile(app), /before Electron is ready/);
  assert.deepEqual(calls, []);
});

test('main process sets paths before constructing app integrations; uninstall retains app data', () => {
  const main = fs.readFileSync(path.join(__dirname, '../electron/main.cjs'), 'utf8');
  const configure = main.indexOf("require('./desktopProfile.cjs').configureDesktopProfile(app)");
  assert(configure >= 0 && configure < main.indexOf("require('electron-store')"));
  assert.equal(manifest.build.nsis.deleteAppDataOnUninstall, false);
  const nsis = fs.readFileSync(path.join(__dirname, '../build/installer.nsh'), 'utf8');
  assert.doesNotMatch(nsis, /!macro\s+customUnInstall|RMDir\b[^\r\n]*\$APPDATA/i);
});
