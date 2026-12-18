'use strict';

const fs = require('node:fs');
const path = require('node:path');

// The desktop data directory is the same on all three desktop platforms.
// Migrate only the known dev.1 profile; never merge two populated directories.
const DESKTOP_PROFILE_DIRECTORY = 'Folia';
const LEGACY_PROFILE_DIRECTORY = 'folia-player';
const DESKTOP_SESSION_DIRECTORY = 'chromium-session';

function assertOwnedDirectory(directory, stat = fs.lstatSync(directory)) {
  if (!stat.isDirectory() || fs.realpathSync(directory) !== directory) {
    throw new Error('Folia profile path is not a regular directory in its own namespace.');
  }
}

function migrateDevOneProfile(root) {
  const oldPath = path.join(root, LEGACY_PROFILE_DIRECTORY);
  const newPath = path.join(root, DESKTOP_PROFILE_DIRECTORY);
  const existing = fs.lstatSync(newPath, { throwIfNoEntry: false });
  if (existing) {
    assertOwnedDirectory(newPath, existing);
    return;
  }
  const old = fs.lstatSync(oldPath, { throwIfNoEntry: false });
  if (!old) return;
  assertOwnedDirectory(oldPath, old);
  const oldSession = path.join(oldPath, DESKTOP_SESSION_DIRECTORY);
  const session = fs.lstatSync(oldSession, { throwIfNoEntry: false });
  if (session) assertOwnedDirectory(oldSession, session);

  // Rename on the same volume preserves files and avoids partial copies. An
  // existing Folia directory always takes precedence; no files are combined.
  try {
    fs.renameSync(oldPath, newPath);
  } catch (error) {
    const concurrent = fs.lstatSync(newPath, { throwIfNoEntry: false });
    if (!concurrent) throw error;
    assertOwnedDirectory(newPath, concurrent);
  }
}

function createOwnedChild(parent, name) {
  const child = path.join(parent, name);
  try {
    fs.mkdirSync(child, { mode: 0o700 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  assertOwnedDirectory(child);
  return child;
}

function configureDesktopProfile(app) {
  if (app.isReady()) throw new Error('Folia desktop profile must be initialized before Electron is ready.');
  const appData = app.getPath('appData');
  if (!path.isAbsolute(appData)) throw new Error('Electron returned a non-absolute application data path.');
  fs.mkdirSync(appData, { recursive: true, mode: 0o700 });
  const root = fs.realpathSync(appData);
  migrateDevOneProfile(root);
  const userData = createOwnedChild(root, DESKTOP_PROFILE_DIRECTORY);
  const sessionData = createOwnedChild(userData, DESKTOP_SESSION_DIRECTORY);
  app.setPath('userData', userData);
  app.setPath('sessionData', sessionData);
  return { userData, sessionData };
}

module.exports = { configureDesktopProfile };
