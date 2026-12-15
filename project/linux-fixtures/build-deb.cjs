'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { linuxQualificationDirectoryName, isIsolatedLinuxQualification } = require('../../build/desktopIdentityGate.cjs');

async function buildDeb() {
  const output = path.join(process.env.RUNNER_TEMP, linuxQualificationDirectoryName);
  const publish = 'never';
  const config = {
    directories: { output },
    publish: null,
    // FPM needs a project URL. Preserve the upstream author in package.json.
    extraMetadata: { homepage: 'https://github.com/Chancecmh1019/Folia' },
    linux: { artifactName: 'folia-deb-qualification.deb', publish: null },
  };
  assert(isIsolatedLinuxQualification({
    outDir: output, arch: 1, electronPlatformName: 'linux', targets: [{ name: 'deb' }],
    packager: { config, info: { options: { publish } } },
  }, process.env), 'Linux qualification requires its exact hosted workflow and target');
  assert(!fs.existsSync(output), 'Expected clean qualification output');

  const { build, Platform, Arch } = require('electron-builder');
  const results = await build({
    projectDir: path.resolve(__dirname, '../..'),
    targets: Platform.LINUX.createTarget('deb', Arch.x64),
    publish,
    config,
  });
  const artifact = path.join(output, 'folia-deb-qualification.deb');
  assert(results.includes(artifact) && fs.statSync(artifact).size > 0, 'Expected built Folia .deb');
}

buildDeb().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
