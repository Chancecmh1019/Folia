'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Distribution-owned namespace. Never use an upstream application or package
// name as a path, and never copy or migrate the upstream profile implicitly.
const LEGACY_PROFILE_DIRECTORY = 'folia-player';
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

function configureDesktopProfile(app) {
  if (app.isReady()) throw new Error('Folia desktop profile must be initialized before Electron is ready.');
  const appData = app.getPath('appData');
  if (!path.isAbsolute(appData)) throw new Error('Electron returned a non-absolute application data path.');
  fs.mkdirSync(appData, { recursive: true, mode: 0o700 });
  const root = fs.realpathSync(appData);
  // Keep an existing installation on its original Chromium and OS credential paths.
  // A fresh installation gets a publisher namespace, including on case-insensitive volumes.
  const legacy = fs.lstatSync(path.join(root, LEGACY_PROFILE_DIRECTORY), { throwIfNoEntry: false });
  const userData = legacy
    ? createOwnedChild(root, LEGACY_PROFILE_DIRECTORY)
    : createOwnedChild(createOwnedChild(root, 'chancecmh1019'), 'folia');
  const sessionData = createOwnedChild(userData, DESKTOP_SESSION_DIRECTORY);
  app.setPath('userData', userData);
  app.setPath('sessionData', sessionData);
  return { userData, sessionData };
}

module.exports = { configureDesktopProfile };
