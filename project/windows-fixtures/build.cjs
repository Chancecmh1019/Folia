'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { assertIndependentDesktopIdentity } = require('../../build/desktopIdentityGate.cjs');

const repository = path.resolve(__dirname, '../..');
const product = require('../../package.json');
const fixtureVersion = '0.0.1';

function getFixtureIdentities() {
  assertIndependentDesktopIdentity(product);
  return [
    { name: 'folia-major', productName: 'Folia', executableName: 'folia-major-fixture', appId: 'top.izuna.foliamajor', label: 'baseline', independent: false },
    { name: product.name, productName: product.productName, executableName: product.build.win.executableName, shortcutName: product.build.nsis.shortcutName, menuCategory: product.build.nsis.menuCategory, appId: product.build.appId, label: 'independent', independent: true },
  ];
}

function configureFixture(root, identity) {
  const fixture = path.join(root, identity.label);
  fs.mkdirSync(fixture);
  // This is an isolated synthetic app, not Folia with its product packaging gate disabled.
  // Copy only the reviewed profile initializer and NSIS include used by the production project.
  fs.copyFileSync(path.join(__dirname, 'probe.cjs'), path.join(fixture, 'main.cjs'));
  fs.copyFileSync(path.join(repository, 'electron/desktopProfile.cjs'), path.join(fixture, 'desktopProfile.cjs'));
  if (identity.independent) fs.copyFileSync(path.join(repository, 'build/installer.nsh'), path.join(fixture, 'installer.nsh'));
  fs.writeFileSync(path.join(fixture, 'package.json'), JSON.stringify({
    name: identity.name,
    productName: identity.productName,
    version: fixtureVersion,
    description: 'Local Windows installer acceptance fixture. Not for distribution.',
    private: true,
    main: 'main.cjs',
    fixtureAppId: identity.appId,
    fixtureIndependent: identity.independent,
  }, null, 2));
  return fixture;
}

async function buildFixture(root, identity) {
  const fixture = configureFixture(root, identity);
  const { build, Platform, Arch } = require('electron-builder');
  const isolated = identity.independent;
  const nsis = isolated ? product.build.nsis : {};
  const files = await build({
    projectDir: fixture,
    targets: Platform.WINDOWS.createTarget('nsis', Arch.x64),
    publish: 'never',
    config: {
      appId: identity.appId, productName: identity.productName,
      electronVersion: require('electron/package.json').version, npmRebuild: false,
      directories: { output: 'output' },
      files: ['main.cjs', 'desktopProfile.cjs', 'package.json'],
      win: { artifactName: 'coexistence-fixture.exe', signAndEditExecutable: false,
        ...(identity.executableName ? { executableName: identity.executableName } : {}) },
      nsis: {
        oneClick: nsis.oneClick ?? false, perMachine: false,
        createDesktopShortcut: nsis.createDesktopShortcut ?? false, createStartMenuShortcut: true,
        shortcutName: nsis.shortcutName ?? identity.productName,
        ...(identity.menuCategory ? { menuCategory: identity.menuCategory } : {}),
        allowToChangeInstallationDirectory: nsis.allowToChangeInstallationDirectory ?? false,
        deleteAppDataOnUninstall: nsis.deleteAppDataOnUninstall ?? false,
        installerLanguages: nsis.installerLanguages ?? ['en_US'],
        runAfterFinish: false,
        ...(isolated ? { include: 'installer.nsh' } : {}),
      },
    },
  });
  const installer = path.join(fixture, 'output', 'coexistence-fixture.exe');
  assert(files.some(file => path.resolve(file) === installer), 'Expected synthetic NSIS installer not built');
  return installer;
}

module.exports = { getFixtureIdentities, buildFixture, fixtureVersion };
