const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('@playwright/test');

const workflow = fs.readFileSync(path.join(__dirname, '../.github/workflows/distribution-checks.yml'), 'utf8');
const pinnedVersion = workflow.match(/mcr\.microsoft\.com\/playwright:v(\d+\.\d+\.\d+)-noble@sha256:[0-9a-f]{64}/)?.[1];
const installedVersion = require('@playwright/test/package.json').version;
assert.equal(installedVersion, pinnedVersion, 'Update the pinned Playwright CI image when upgrading Playwright');
assert.equal(process.env.PLAYWRIGHT_BROWSERS_PATH, '/ms-playwright', 'Only use the provisioned Chromium binaries in this job');
const executable = chromium.executablePath();
assert(executable.startsWith('/ms-playwright/'), 'Chromium must resolve to the official image browser directory');
fs.accessSync(executable, fs.constants.X_OK);
console.log(`Playwright ${installedVersion} matches the pinned image and Chromium is executable`);
