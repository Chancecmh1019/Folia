'use strict';

// Offline public-release preflight. Never creates a tag, pushes, or publishes.
// CI candidates do not need to satisfy this gate. Evidence links still require human or API review.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { createReadStream, lstatSync, readFileSync } = require('node:fs');
const path = require('node:path');

const REQUIRED_TARGETS = Object.freeze(['web', 'windows', 'macos', 'linux']);
const DELIVERY = Object.freeze({
  web: { method: "served-production-build", suffix: /\.tar\.gz$/ },
  windows: { method: "windows-installer-ui", suffix: /\.exe$/ },
  macos: { method: "downloaded-dmg-first-launch", suffix: /\.dmg$/ },
  linux: { method: "system-package-installer", suffix: /\.(?:deb|rpm)$/ },
});
const SHA = /^[a-f0-9]{40}$/;
const SHA256 = /^[a-f0-9]{64}$/;
const PUBLIC_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const DEV_VERSION = /^((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))-dev\.([1-9]\d*)$/;
const RUN = /^https:\/\/github\.com\/Chancecmh1019\/Folia\/actions\/runs\/[1-9]\d*(?:\/job\/[1-9]\d*)?$/;

function checkManifest(plan, { source, version }) {
  const dev = DEV_VERSION.exec(version);
  assert(PUBLIC_VERSION.test(version) || dev, 'Expected X.Y.Z or X.Y.Z-dev.N');
  assert.equal(plan.channel, dev ? 'prerelease' : 'stable', 'Channel must match the version');
  assert(SHA.test(source), 'Expected the full verified source SHA');
  assert.equal(plan.version, version, 'Release manifest version differs from package.json');
  assert.equal(plan.source, source, 'Release source differs from the checked-out revision');
  assert.deepEqual(Object.keys(plan.targets ?? {}).sort(), [...REQUIRED_TARGETS].sort(), 'Exactly four public targets are required: Web, Windows, macOS, Linux');
  const files = new Set();
  for (const target of REQUIRED_TARGETS) {
    const item = plan.targets[target];
    assert.equal(item.source, source, target + ': source mismatch');
    assert.equal(item.version, version, target + ': version mismatch');
    assert.equal(item.acceptance, 'passed', target + ': acceptance not passed');
    assert.equal(item.publicDistribution, 'verified', target + ': public delivery not verified');
    assert(RUN.test(item.evidence), target + ': GitHub Actions evidence link required');
    assert(Array.isArray(item.files) && item.files.length > 0, target + ': no verified file receipts');
    for (const { name, sha256, directInstall } of item.files) {
      assert(typeof name === 'string' && /^[A-Za-z0-9_.-]+$/.test(name) && name.startsWith(`Folia-${version}-${target}`)
        && ['-', '.'].includes(name[`Folia-${version}-${target}`.length])
        && !/(?:^|[-.])(?:debug|unsigned|simulator)(?:[-.]|$)/i.test(name)
        && !/\.(?:ipa|xcarchive)(?:\.|$)/i.test(name), target + ': invalid public file name');
      assert(SHA256.test(sha256), target + ': invalid checksum for ' + name);
      const { method, suffix } = DELIVERY[target];
      assert(suffix.test(name), target + ": unexpected format for direct delivery");
      // Validate the receipt contract, not the truth of its remote assertions.
      // Release reviewers still read the underlying run and verify exact assets.
      assert(directInstall?.method === method && directInstall.result === "passed"
        && directInstall.sha256 === sha256 && RUN.test(directInstall.evidence)
        && typeof directInstall.environment === "string" && directInstall.environment.trim(),
      target + ": exact downloadable artifact needs a passing native installer or served-build receipt");
      assert(directInstall.userBuildTools === false && directInstall.systemProtectionDisabled === false,
        target + ": delivery cannot require development tools or weakened system protections");
      assert(!files.has(name), target + ': duplicate file ' + name);
      files.add(name);
    }
  }
}

async function verifyCoordinatedRelease(plan, { source, version, directory }) {
  checkManifest(plan, { source, version });
  for (const target of REQUIRED_TARGETS) {
    for (const { name, sha256 } of plan.targets[target].files) {
      const file = path.join(directory, name);
      assert(lstatSync(file).isFile(), target + ': package must be a regular file');
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(file)) hash.update(chunk);
      assert.equal(hash.digest('hex'), sha256, target + ': checksum mismatch for ' + name);
    }
  }
}

if (require.main === module) {
  const [planFile, directory] = process.argv.slice(2);
  Promise.resolve().then(async () => {
    assert(planFile && directory, 'Usage: node project/verify-coordinated-release.cjs <manifest.json> <candidate-directory>');
    const plan = JSON.parse(readFileSync(planFile, 'utf8'));
    const version = require('../package.json').version;
    const source = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: __dirname, encoding: 'utf8' }).trim();
    await verifyCoordinatedRelease(plan, { source, version, directory });
    console.log('Four-platform receipt structure and exact file checksums verified. Check platform acceptance evidence before publication.');
  }).catch(error => { console.error(error.message); process.exitCode = 1; });
}

module.exports = { REQUIRED_TARGETS, checkManifest, verifyCoordinatedRelease };
