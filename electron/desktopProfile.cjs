'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Distribution-owned namespace. Never use an upstream application or package
// name as a path, and never copy or migrate the upstream profile implicitly.
const LEGACY_PROFILE_DIRECTORY = 'folia-player';
const PUBLIC_PROFILE_DIRECTORY = 'Folia';
const PROFILE_OWNER_MARKER = '.folia-profile-owner';
const PROFILE_OWNER = 'app.folia.player\n';
const DESKTOP_SESSION_DIRECTORY = 'chromium-session';

function createOwnedChild(parent, name) {
  const child = path.join(parent, name);
  try {
    fs.mkdirSync(child, { mode: 0o700 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  if (!fs.lstatSync(child).isDirectory() || fs.realpathSync(child) !== child) {
    throw new Error('Folia profile path is not a regular directory in its own namespace.');
  }
  return child;
}

function claimNamedProfile(root) {
  const dir = path.join(root, PUBLIC_PROFILE_DIRECTORY);
  const markerPath = path.join(dir, PROFILE_OWNER_MARKER);
  let created = false;
  try {
    fs.mkdirSync(dir, { mode: 0o700 });
    created = true;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  if (!fs.lstatSync(dir).isDirectory() || fs.realpathSync(dir) !== dir) return null;
  if (created) {
    fs.writeFileSync(markerPath, PROFILE_OWNER, { flag: 'wx', mode: 0o600 });
    return dir;
  }
  const marker = fs.lstatSync(markerPath, { throwIfNoEntry: false });
  return marker?.isFile() && marker.size === Buffer.byteLength(PROFILE_OWNER)
    && fs.readFileSync(markerPath, 'utf8') === PROFILE_OWNER ? dir : null;
}

function configureDesktopProfile(app) {
  if (app.isReady()) throw new Error('Folia desktop profile must be initialized before Electron is ready.');
  const appData = app.getPath('appData');
  if (!path.isAbsolute(appData)) throw new Error('Electron returned a non-absolute application data path.');
  fs.mkdirSync(appData, { recursive: true, mode: 0o700 });
  const root = fs.realpathSync(appData);
  // Keep existing installations on their original Chromium and credential paths.
  // Adopt the short name only when we created it or previously marked it as ours.
  const exists = (...segments) => fs.lstatSync(path.join(root, ...segments), { throwIfNoEntry: false });
  const legacy = exists(LEGACY_PROFILE_DIRECTORY);
  const namespace = exists('folia.app');
  const namespaced = namespace && (!namespace.isDirectory() || exists('folia.app', 'folia'));
  const userData = legacy
    ? createOwnedChild(root, LEGACY_PROFILE_DIRECTORY)
    : namespaced ? createOwnedChild(createOwnedChild(root, 'folia.app'), 'folia')
      : claimNamedProfile(root) ?? createOwnedChild(createOwnedChild(root, 'folia.app'), 'folia');
  const sessionData = createOwnedChild(userData, DESKTOP_SESSION_DIRECTORY);
  app.setPath('userData', userData);
  app.setPath('sessionData', sessionData);
  return { userData, sessionData };
}

module.exports = { configureDesktopProfile };
