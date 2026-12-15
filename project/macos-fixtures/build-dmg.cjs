'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { isIsolatedMacQualification, macQualificationDirectoryName } = require('../../build/desktopIdentityGate.cjs');

async function main() {
  const output = path.join(process.env.RUNNER_TEMP, macQualificationDirectoryName);
  const publish = 'never';
  assert(['arm64', 'x64'].includes(process.arch), 'Expected a native macOS builder');
  const { build, Platform, Arch } = require('electron-builder');
  const arch = Arch[process.arch];
  const config = {
    directories: { output },
    publish: null,
    mac: { artifactName: 'folia-dmg-qualification.dmg', identity: '-', notarize: false, publish: null },
  };
  assert(isIsolatedMacQualification({
    outDir: output, arch, electronPlatformName: 'darwin', targets: [{ name: 'dmg' }],
    packager: { config, info: { options: { publish } } },
  }, process.env), 'macOS qualification requires its exact hosted workflow and target');
  assert(!fs.existsSync(output), 'Expected clean qualification output');

  const results = await build({
    projectDir: path.resolve(__dirname, '../..'),
    targets: Platform.MAC.createTarget('dmg', arch),
    publish,
    config,
  });
  const artifact = path.join(output, 'folia-dmg-qualification.dmg');
  assert(results.includes(artifact) && fs.statSync(artifact).size > 0, 'Expected a real internal DMG');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
