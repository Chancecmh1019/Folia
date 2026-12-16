'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { guardHostedWindows, expectedProfile } = require('./run.cjs');
const { windowsCurrentCandidateRef, firstStableQualificationRef } = require('../../build/desktopIdentityGate.cjs');

// Pin a single official upstream asset. Do not use "latest", fetch setup scripts,
// or run any command from release notes. This runs only on an isolated CI runner.
const upstreamPin = Object.freeze({
  version: '0.8.4',
  url: 'https://github.com/chthollyphile/folia-major/releases/download/v0.8.4/Folia-Setup-0.8.4.exe',
  bytes: 249295691,
  sha256: '7246d370add35219510ac1dd9dc79e9e532d486f9e8cee0762c6cb0e321b5d22',
});

function requireGenuineBaselineRef(env) {
  const ref = env.GITHUB_REF;
  assert(ref === windowsCurrentCandidateRef || ref === firstStableQualificationRef, 'Unexpected Windows qualification ref');
  assert.equal(env.GITHUB_WORKFLOW_REF, 'Chancecmh1019/Folia/.github/workflows/windows-coexistence.yml@' + ref);
  assert.equal(env.GITHUB_EVENT_NAME, 'push');
}

async function getGenuineBaseline(root, identity) {
  guardHostedWindows();
  requireGenuineBaselineRef(process.env);
  const installer = path.join(root, 'Folia-upstream-' + upstreamPin.version + '.exe');
  execFileSync(path.join(process.env.SystemRoot, 'System32', 'curl.exe'), [
    '--fail', '--silent', '--show-error', '--location', '--proto', '=https', '--proto-redir', '=https',
    '--max-time', '240', '--max-filesize', String(upstreamPin.bytes), '--output', installer, upstreamPin.url,
  ], { timeout: 250_000, stdio: 'inherit' });
  assert.equal(fs.statSync(installer).size, upstreamPin.bytes);
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(installer)) hash.update(chunk);
  assert.equal(hash.digest('hex'), upstreamPin.sha256, 'Upstream installer checksum mismatch; refusing to execute');
  console.log('Verified the pinned GitHub upstream installer before execution');
  return {
    installer, version: upstreamPin.version, sha256: upstreamPin.sha256,
    async launch(program) {
      const { _electron } = require('@playwright/test');
      const app = await _electron.launch({
        executablePath: program,
        args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
        chromiumSandbox: true,
        timeout: 90_000,
      });
      return {
        child: app.process(),
        async ready() {
          const page = await app.firstWindow({ timeout: 60_000 });
          await page.waitForURL(url => url.protocol === 'file:' && url.pathname.endsWith('/dist/index.html'),
            { timeout: 60_000, waitUntil: 'domcontentloaded' });
          await page.context().setOffline(true);
          const original = await app.evaluate(({ app }) => ({
            packaged: app.isPackaged, version: app.getVersion(), userData: app.getPath('userData'),
          }));
          const profile = expectedProfile(identity);
          assert(original.packaged, 'Original baseline must be a genuine packaged app');
          assert.equal(original.version, upstreamPin.version);
          assert.equal(path.normalize(original.userData).toLowerCase(), profile.toLowerCase());
          const marker = path.join(profile, 'fixture-sentinel.txt');
          try { fs.writeFileSync(marker, identity.appId, { flag: 'wx' }); }
          catch (error) {
            if (error.code !== 'EEXIST') throw error;
            assert.equal(fs.readFileSync(marker, 'utf8'), identity.appId);
          }
          console.log('PASS genuine upstream entry launched and isolated baseline marker created');
        },
        async stop() { if (app.process().exitCode === null) await app.close(); },
      };
    },
  };
}

module.exports = { getGenuineBaseline, requireGenuineBaselineRef, upstreamPin };
