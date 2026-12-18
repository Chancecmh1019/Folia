'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');
const manifest = require('./package.json');

async function main() {
  const arg = process.argv.find(value => value.startsWith('--fixture-result='));
  if (!arg) return app.exit(64);
  const result = arg.slice('--fixture-result='.length);
  if (!path.isAbsolute(result)) return app.exit(64);
  if (manifest.fixtureIndependent) {
    require('./desktopProfile.cjs').configureDesktopProfile(app);
  } else {
    // Fixture only: upstream using the same Folia profile is out of scope.
    // This separate synthetic profile still detects cross-installer data loss.
    const baseline = path.join(app.getPath('appData'), 'folia-major-fixture');
    fs.mkdirSync(baseline, { recursive: true });
    app.setPath('userData', baseline);
    app.setPath('sessionData', baseline);
  }
  app.setAppUserModelId(manifest.fixtureAppId);
  if (!app.requestSingleInstanceLock()) return app.exit(73);
  await app.whenReady();
  const userData = app.getPath('userData');
  const sessionData = app.getPath('sessionData');
  fs.writeFileSync(path.join(userData, 'fixture-sentinel.txt'), manifest.fixtureAppId);
  fs.writeFileSync(result + '.tmp', JSON.stringify({ userData, sessionData, appId: manifest.fixtureAppId }));
  fs.renameSync(result + '.tmp', result);
  const stop = setInterval(() => { if (fs.existsSync(result + '.stop')) app.quit(); }, 100);
  setTimeout(() => { clearInterval(stop); app.exit(75); }, 300_000).unref();
}

main().catch(error => {
  console.error('Windows fixture failed to initialize:', error.message);
  app.exit(74);
});
